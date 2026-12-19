import * as THREE from 'three';
import { run } from '../chef/interpreter';
import { explain } from '../chef/annotate';
import { parse, type Recipe } from '../chef/parser';
import { matches, needsItem, taskOf, type Choice, type Station, type Task } from '../chef/tasks';
import type { ChefEvent, Kind } from '../chef/types';
import type { Animator } from '../scene/animator';
import { FRIDGE } from '../scene/fridge';
import type { Kitchen } from '../scene/kitchen';
import { dishImage } from '../scene/dishes';
import { colorOf } from '../scene/foods';
import { describe } from './caption';
import { actionBar, clock, el, hideModal, hudButton, modalOpen, showModal, stat } from './hud';
import { icon } from './icons';
import { TARGETS, type Spot, type Walker } from './walker';

const PLACE: Record<Station, string> = { fridge: '冷蔵庫', bowl: 'ボウル(台の左側)', dish: '焼き皿(台の右側)' };
const MARK: Record<Station, [number, number, number]> = {
  fridge: [FRIDGE.x, 5.2, FRIDGE.z + 1.2],
  bowl: [TARGETS.bowl[0], 3.4, TARGETS.bowl[1]],
  dish: [TARGETS.dish[0], 3, TARGETS.dish[1]],
};
/** 行き先の床(料理人が立つ所) */
const FLOOR_MARK: Record<Station, [number, number]> = {
  fridge: [FRIDGE.x, FRIDGE.z + 2.4],
  bowl: [TARGETS.bowl[0], 3.6],
  dish: [TARGETS.dish[0], 3.6],
};
const AUTO_SPEED = 3;
const HINT_AFTER = 3; // 同じ行でこの回数まちがえたら、行き先とボタンを光らせる

type Options = {
  hud: HTMLElement;
  walker: Walker;
  animator: Animator;
  kitchen: Kitchen;
  caption: HTMLElement;
  highlight: (line: number) => void;
  onExit: () => void;
  onRetry: () => void;
  status: HTMLElement;
  /** 2人で遊んでいる間の相手とのやりとり */
  versus: {
    playing: boolean;
    coop: boolean;
    partnerHands: THREE.Vector3;
    step: (index: number) => void;
    finish: (result: { time: number; mistakes: number }) => void;
  };
};

/** レシピの命令を、料理人を操作して1つずつ再現する */
export class PlayMode {
  active = false;
  private recipe?: Recipe;
  private lines: string[] = [];
  private events: ChefEvent[] = [];
  private index = 0;
  private easy = true;
  private held?: string;
  private busy = false;
  private auto = false;
  private spot: Spot = 'none';
  private mistakes = 0;
  private stepMisses = 0; // 今の行でのミス
  private elapsed = 0;
  private finished = false;
  private startedAt = 0;
  private fetching = false; // 冷蔵庫から取り出している
  /** 協力: 相棒がこなした命令の番号 */
  private readonly partnerSteps = new Set<number>();
  private paused = false;
  private time?: HTMLElement;
  private session = 0;
  private output = '';
  /** 一度自分でこなした行は「おまかせ」にできる */
  private readonly done = new Set<number>();
  private readonly values = new Map<string, { value?: number; kind: Kind }>();
  private readonly marker = new THREE.Mesh(
    new THREE.ConeGeometry(0.35, 0.8, 16),
    new THREE.MeshBasicMaterial({ color: 0xffd23f }),
  );

  private readonly ring = new THREE.Mesh(
    new THREE.RingGeometry(0.85, 1.3, 40),
    new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.85 }),
  );

  constructor(private readonly options: Options) {
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    this.ring.userData.hideWhileReading = true;
    options.kitchen.scene.add(this.ring);
    this.marker.rotation.x = Math.PI;
    this.marker.visible = false;
    this.marker.userData.hideWhileReading = true;
    options.kitchen.scene.add(this.marker);
  }

  /** レシピに誤りがあるときは例外を投げる(状態は変えない) */
  static cook(source: string, inputs: number[], random?: () => number) {
    const program = parse(source);
    const events: ChefEvent[] = [];
    run(program, (event) => events.push(event), { inputs, random });
    return { recipe: program.main, events, lines: source.split(/\r?\n/) };
  }

  start({ recipe, events, lines }: ReturnType<typeof PlayMode.cook>, easy: boolean) {
    this.active = true;
    this.session++;
    Object.assign(this, { recipe, events, lines, easy, index: 0, held: undefined, busy: false, auto: false, spot: 'none' });
    Object.assign(this, { mistakes: 0, elapsed: 0, finished: false, paused: false, output: '' });
    hideModal();
    this.startedAt = performance.now();
    this.done.clear();
    this.partnerSteps.clear();
    this.fetching = false;
    this.values.clear();
    this.options.kitchen.fridge.stock(
      [...recipe.ingredients.values()].map(({ name, kind }) => ({ name, liquid: kind === 'liquid' })),
    );
    for (const { name, value, kind } of recipe.ingredients.values()) this.values.set(name, { value, kind });
    this.options.hud.hidden = false;
    this.options.caption.textContent = 'WASD か矢印キーで歩きます。光っている行の命令をこなそう';
    this.advance();
  }

  stop() {
    this.active = false;
    this.session++;
    this.marker.visible = this.ring.visible = false;
    this.options.hud.hidden = true;
    this.options.status.hidden = true;
    hideModal();
  }

  /** 一時停止と再開を切り替える */
  togglePause() {
    if (this.finished) return;
    if (this.options.versus.playing) {
      // 2人で遊んでいる間は、時間を止められない
      if (modalOpen()) return hideModal();
      this.options.walker.release();
      showModal(
        el('h2', '', '2人プレイ中'),
        hudButton('料理を続ける', () => hideModal(), { icon: 'play', className: 'primary' }),
        hudButton('やめる', () => this.options.onExit(), { icon: 'menu' }),
      );
      return;
    }
    this.paused = !this.paused;
    if (!this.paused) return hideModal();
    this.options.walker.release();
    showModal(
      el('h2', '', '一時停止'),
      hudButton('料理を続ける', () => this.togglePause(), { icon: 'play', className: 'primary' }),
      hudButton('最初からやり直す', () => this.options.onRetry(), { icon: 'restart' }),
      hudButton('メニューに戻る', () => this.options.onExit(), { icon: 'menu' }),
    );
  }

  tick(delta: number) {
    if (!this.active || this.paused) return;
    if (!this.finished) {
      // 対戦では実際の経過時間を使う(タブを隠しても止まらない)
      this.elapsed = this.options.versus.playing ? performance.now() - this.startedAt : this.elapsed + delta * 1000;
      if (this.time) this.time.textContent = clock(this.elapsed);
    }
    const spot = this.options.walker.tick(delta);
    this.ring.scale.setScalar(1 + Math.sin(Date.now() / 200) * 0.15);
    this.marker.rotation.y += delta * 3;
    this.marker.position.y += Math.sin(Date.now() / 200) * 0.01;
    if (spot !== this.spot) {
      this.spot = spot;
      this.render();
    }
  }

  private get task(): Task | null {
    const event = this.events[this.index];
    return event ? taskOf(event) : null;
  }

  /** 操作の要らないイベントは自動で流し、次のお題で止まる */
  private advance() {
    this.stepMisses = 0;
    const event = this.events[this.index];
    if (!event) {
      this.auto = false;
      this.finished = true;
      this.render();
      this.showResult();
      return;
    }
    const task = taskOf(event);
    if (!task) return this.play();
    if (this.partnerSteps.has(this.index)) return this.play(true);
    if (this.auto && this.done.has(event.line)) return this.play();
    this.auto = false;
    this.options.highlight(event.line);
    this.render();
  }

  /** 相棒が index 番目の命令をこなした。自分がまだ前の行なら、追いついてから再生する */
  partnerStep(index: number) {
    if (!this.active || index < this.index) return;
    this.partnerSteps.add(index);
    if (!this.busy && index === this.index) this.play(true);
  }

  private play(partner = false) {
    const event = this.events[this.index];
    const { animator, walker, caption } = this.options;
    const { cook } = walker;
    this.busy = true;
    const task = taskOf(event);
    // 相棒の操作では、自分が手に持っている材料はそのままにする
    if (task && !partner) {
      this.held = undefined;
      cook.hold();
      if (this.auto) cook.face(...TARGETS[task.station]);
      cook.work();
      if (this.options.versus.coop) this.options.versus.step(this.index);
    }
    animator.origin = event.depth ? undefined : partner ? this.options.versus.partnerHands : cook.hands;
    this.options.highlight(event.line);
    caption.textContent = `${partner ? '相棒: ' : ''}${describe(event)}`;
    if (event.ingredient && event.value !== undefined && !event.depth) {
      this.values.set(event.ingredient, { value: event.value, kind: event.kind! });
    }
    if (event.op === 'serves') this.output = event.output ?? '';
    this.render();
    const session = this.session;
    animator
      .animate(event)
      .timeScale(this.auto || event.depth ? AUTO_SPEED : 1)
      .eventCallback('onComplete', () => {
        if (session !== this.session) return;
        this.busy = false;
        this.index++;
        this.advance();
      });
  }

  private choose(choice: Choice) {
    const task = this.task;
    if (this.busy || this.fetching || !task) return;
    if (!matches(task, choice)) {
      this.mistakes++;
      this.stepMisses++;
      this.options.caption.textContent = this.easy
        ? `ちがいます。今の行は「${this.hint()}」`
        : 'ちがいます。今の行を読み直そう';
      this.render();
      return;
    }
    this.done.add(this.events[this.index].line);
    this.options.walker.cook.face(...TARGETS[task.station]);
    this.play();
  }

  private get guiding() {
    return this.easy && this.stepMisses >= HINT_AFTER;
  }

  private hint() {
    const line = this.events[this.index].line;
    const instruction = this.recipe!.method.find((ins) => ins.line === line);
    return instruction ? explain(instruction) : '焼き皿で盛り付ける';
  }

  private hold(name: string) {
    const { value, kind } = this.values.get(name)!;
    const { walker: { cook }, kitchen, caption } = this.options;
    const session = this.session;
    this.fetching = true;
    this.held = undefined;
    cook.hold();
    cook.face(...TARGETS.fridge);
    caption.textContent = `冷蔵庫から ${name} を取り出しています…`;
    this.render();
    kitchen.fridge.take(name, cook.hands, () => {
      if (session !== this.session) return;
      this.fetching = false;
      this.held = name;
      cook.hold({ name, value: value ?? 0, liquid: kind === 'liquid' });
      caption.textContent = `${name} を持ちました`;
      this.render();
    });
  }

  private menu(): HTMLButtonElement[] {
    const recipe = this.recipe!;
    const has = (op: string) => recipe.method.some((ins) => ins.op === op);
    const names = [...recipe.ingredients.keys()];
    const disabled = this.busy || this.fetching;
    // かんたんで何度もまちがえたら、次に押すボタンを光らせる
    const guide = this.guiding && !disabled ? this.task : null;
    const carry = !!guide && needsItem(guide) && this.held !== guide.ingredient; // 先に材料を取る
    const glow = (button: HTMLButtonElement, on: boolean) => {
      button.classList.toggle('hint', on);
      return button;
    };
    const act = (label: string, choice: Choice) =>
      glow(hudButton(label, () => this.choose(choice), { disabled }), !!guide && !carry && matches(guide, choice));

    if (this.spot === 'fridge') {
      return [
        ...names.map((name) => {
          const value = this.values.get(name)?.value;
          const button = hudButton(`${name} ${value ?? '?'}`, () => this.hold(name), { disabled, swatch: colorOf(name) });
          return glow(button, carry && guide!.ingredient === name);
        }),
        ...(has('take') ? names.map((name) => act(`冷蔵庫から ${name}`, { op: 'take', ingredient: name })) : []),
        ...names
          .filter((name) => recipe.method.some((ins) => ins.op === 'loopEnd' && ins.ingredient === name))
          .map((name) => act(`${name} を1減らす`, { op: 'loopEnd', ingredient: name })),
        ...(has('refrigerate') ? [act('しまって終える', { op: 'refrigerate' })] : []),
      ];
    }
    if (this.spot === 'dish') return [act('盛り付ける', { op: 'serves' })];
    if (this.spot !== 'bowl') return [];

    const ingredient = this.held;
    if (ingredient) {
      const verbs: [string, Choice['op']][] = [
        ['入れる', 'put'], ['足す', 'add'], ['引く', 'remove'], ['掛ける', 'combine'], ['割る', 'divide'],
        ['取り出して移す', 'fold'], ['液体にする', 'liquefy'],
      ];
      return [
        ...verbs.map(([label, op]) => act(label, { op, ingredient })),
        glow(hudButton('手を空ける', () => {
          this.held = undefined;
          this.options.walker.cook.hold();
          this.render();
        }, { disabled, className: 'quiet' }), !!guide && guide.station === 'bowl' && !needsItem(guide)),
      ];
    }
    const counts = [...new Set(this.events.flatMap((e) => (e.op === 'stir' && !e.depth ? [e.count!] : [])))];
    return [
      act('液体にする', { op: 'liquefy' }),
      ...counts.map((count) => act(`${count}段沈める`, { op: 'stir', count })),
      act('よく混ぜる', { op: 'mix' }),
      act('空にする', { op: 'clean' }),
      act('焼き皿に注ぐ', { op: 'pour' }),
      ...(has('addDry') ? [act('乾いた材料を合計', { op: 'addDry' })] : []),
      ...(has('setAside') ? [act('繰り返しを抜ける', { op: 'setAside' })] : []),
      ...(recipe.method.some((ins) => ins.op === 'loopEnd' && !ins.ingredient)
        ? [act('先頭に戻る', { op: 'loopEnd' })]
        : []),
      ...(has('serveWith') ? [act('補助レシピを頼む', { op: 'serveWith' })] : []),
    ];
  }

  /** 右上のミス・時間と一時停止 */
  private renderStatus() {
    const { status } = this.options;
    const miss = stat('miss', 'ミス', String(this.mistakes));
    const time = stat('clock', 'タイム', clock(this.elapsed));
    this.time = time.output;
    status.replaceChildren(miss.element, time.element,
      hudButton('一時停止', () => this.togglePause(), { icon: 'pause', className: 'icon-only' }));
    status.hidden = false;
  }

  /** 完成品の絵 */
  get picture() {
    return dishImage(this.recipe!.title);
  }

  /** 対戦相手に送る、今の様子 */
  get snapshot() {
    const { x, z } = this.options.walker.cook.position;
    const item = this.held === undefined ? undefined : this.values.get(this.held);
    return {
      x, z,
      turn: this.options.walker.cook.group.rotation.y,
      progress: this.events.length ? this.index / this.events.length : 0,
      mistakes: this.mistakes,
      held: item ? { name: this.held!, value: item.value ?? 0, liquid: item.kind === 'liquid' } : null,
    };
  }

  private showResult() {
    if (this.options.versus.playing) {
      this.options.versus.finish({ time: this.elapsed, mistakes: this.mistakes });
      return;
    }
    const rank = this.mistakes === 0 ? 3 : this.mistakes <= 3 ? 2 : 1;
    const stars = el('div', 'stars');
    for (let i = 0; i < 3; i++) stars.append(el('span', i < rank ? 'on' : '', icon('star')));
    showModal(
      el('h2', '', 'できあがり!'),
      this.picture,
      stars,
      el('div', 'output', el('small', '', '盛り付けた出力'), el('b', '', this.output || '(なし)')),
      el('div', 'results', stat('miss', 'ミス', String(this.mistakes)).element, stat('clock', 'タイム', clock(this.elapsed)).element),
      hudButton('もう一度作る', () => this.options.onRetry(), { icon: 'restart', className: 'primary' }),
      hudButton('メニューに戻る', () => this.options.onExit(), { icon: 'menu' }),
    );
  }

  private render() {
    const task = this.busy ? null : this.task;
    // 矢印は、次に行く場所を指す
    const station = task && (needsItem(task) && this.held !== task.ingredient ? 'fridge' : task.station);
    this.marker.visible = this.easy && !!station;
    this.ring.visible = this.guiding && !!station;
    if (station) {
      this.marker.position.set(...MARK[station]);
      this.ring.position.set(FLOOR_MARK[station][0], -2.95, FLOOR_MARK[station][1]);
    }

    this.renderStatus();
    this.options.hud.hidden = this.finished;
    if (this.finished) return;
    const title = this.busy || this.fetching ? '調理中…' : this.easy && station
      ? !this.guiding ? `次は${PLACE[station]}へ`
        : station === this.spot ? '光っているボタンを押そう' : `次は${PLACE[station]}へ(床の光る輪)`
      : '光っている行をこなそう';
    const actions = this.menu();
    if (task && this.done.has(this.events[this.index].line)) {
      actions.push(hudButton('おまかせ', () => {
        this.auto = true;
        this.play();
      }, { icon: 'auto', className: 'special' }));
    }
    const note = this.held ? `手に持っている材料: ${this.held}` : '';
    const parts = actionBar(title, actions, note, this.index / this.events.length);
    // レシピを閉じていても、次の命令は分かるようにする
    const line = this.events[this.index].line;
    const order = el('div', 'order', el('code', '', this.lines[line - 1]?.trim() ?? ''));
    if (this.easy) order.append(el('small', '', this.hint()));
    parts.splice(1, 0, order);
    this.options.hud.replaceChildren(...parts);
  }
}
