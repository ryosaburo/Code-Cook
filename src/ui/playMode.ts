import * as THREE from 'three';
import { run } from '../chef/interpreter';
import { explain } from '../chef/annotate';
import { parse, type Recipe } from '../chef/parser';
import { matches, needsItem, taskOf, type Choice, type Station, type Task } from '../chef/tasks';
import type { ChefEvent, Kind } from '../chef/types';
import type { Animator } from '../scene/animator';
import { SHELF, type Kitchen } from '../scene/kitchen';
import { describe } from './caption';
import { hudButton, TARGETS, type Spot, type Walker } from './walker';

const PLACE: Record<Station, string> = { shelf: '奥の棚', bowl: 'ボウル(台の左側)', dish: '焼き皿(台の右側)' };
const MARK: Record<Station, [number, number, number]> = {
  shelf: [SHELF.x, 5.2, SHELF.z + 0.8],
  bowl: [TARGETS.bowl[0], 3.4, TARGETS.bowl[1]],
  dish: [TARGETS.dish[0], 3, TARGETS.dish[1]],
};
const AUTO_SPEED = 3;

type Options = {
  hud: HTMLElement;
  walker: Walker;
  animator: Animator;
  kitchen: Kitchen;
  caption: HTMLElement;
  highlight: (line: number) => void;
  onExit: () => void;
};

/** レシピの命令を、料理人を操作して1つずつ再現する */
export class PlayMode {
  active = false;
  private recipe?: Recipe;
  private events: ChefEvent[] = [];
  private index = 0;
  private easy = true;
  private held?: string;
  private busy = false;
  private auto = false;
  private spot: Spot = 'none';
  private mistakes = 0;
  private startedAt = 0;
  private finishedAt = 0;
  private session = 0;
  private output = '';
  /** 一度自分でこなした行は「おまかせ」にできる */
  private readonly done = new Set<number>();
  private readonly values = new Map<string, { value?: number; kind: Kind }>();
  private readonly marker = new THREE.Mesh(
    new THREE.ConeGeometry(0.35, 0.8, 16),
    new THREE.MeshBasicMaterial({ color: 0xffd23f }),
  );

  constructor(private readonly options: Options) {
    this.marker.rotation.x = Math.PI;
    this.marker.visible = false;
    options.kitchen.scene.add(this.marker);
  }

  /** レシピに誤りがあるときは例外を投げる(状態は変えない) */
  static cook(source: string, inputs: number[]) {
    const program = parse(source);
    const events: ChefEvent[] = [];
    run(program, (event) => events.push(event), { inputs });
    return { recipe: program.main, events };
  }

  start({ recipe, events }: ReturnType<typeof PlayMode.cook>, easy: boolean) {
    this.active = true;
    this.session++;
    Object.assign(this, { recipe, events, easy, index: 0, held: undefined, busy: false, auto: false, spot: 'none' });
    Object.assign(this, { mistakes: 0, startedAt: Date.now(), finishedAt: 0, output: '' });
    this.done.clear();
    this.values.clear();
    for (const { name, value, kind } of recipe.ingredients.values()) this.values.set(name, { value, kind });
    this.options.hud.hidden = false;
    this.options.caption.textContent = 'WASD か矢印キーで歩きます。光っている行の命令をこなそう';
    this.advance();
  }

  stop() {
    this.active = false;
    this.session++;
    this.marker.visible = false;
    this.options.hud.hidden = true;
  }

  tick(delta: number) {
    if (!this.active) return;
    const spot = this.options.walker.tick(delta);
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
    const event = this.events[this.index];
    if (!event) {
      this.auto = false;
      this.finishedAt = Date.now();
      this.render();
      return;
    }
    const task = taskOf(event);
    if (!task) return this.play();
    if (this.auto && this.done.has(event.line)) return this.play();
    this.auto = false;
    this.options.highlight(event.line);
    this.render();
  }

  private play() {
    const event = this.events[this.index];
    const { animator, walker, caption } = this.options;
    const { cook } = walker;
    this.busy = true;
    this.held = undefined;
    cook.hold();
    const task = taskOf(event);
    if (task && this.auto) cook.face(...TARGETS[task.station]);
    animator.origin = event.depth ? undefined : cook.hands;
    if (task) cook.work();
    this.options.highlight(event.line);
    caption.textContent = describe(event);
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
    if (this.busy || !task) return;
    if (!matches(task, choice)) {
      this.mistakes++;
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

  private hint() {
    const line = this.events[this.index].line;
    const instruction = this.recipe!.method.find((ins) => ins.line === line);
    return instruction ? explain(instruction) : '焼き皿で盛り付ける';
  }

  private hold(name: string) {
    const { value, kind } = this.values.get(name)!;
    this.held = name;
    this.options.walker.cook.hold({ name, value: value ?? 0, liquid: kind === 'liquid' });
    this.options.caption.textContent = `${name} を持ちました`;
    this.render();
  }

  private menu(): HTMLElement[] {
    const recipe = this.recipe!;
    const has = (op: string) => recipe.method.some((ins) => ins.op === op);
    const names = [...recipe.ingredients.keys()];
    const act = (label: string, choice: Choice) => hudButton(label, () => this.choose(choice), this.busy);

    if (this.spot === 'shelf') {
      return [
        ...names.map((name) => {
          const value = this.values.get(name)?.value;
          return hudButton(`${name}(${value ?? '?'})を持つ`, () => this.hold(name), this.busy);
        }),
        ...(has('take') ? names.map((name) => act(`冷蔵庫から ${name} を出す`, { op: 'take', ingredient: name })) : []),
        ...(has('refrigerate') ? [act('冷蔵庫にしまって終える', { op: 'refrigerate' })] : []),
      ];
    }
    if (this.spot === 'dish') return [act('盛り付ける', { op: 'serves' })];
    if (this.spot !== 'bowl') return [];

    const ingredient = this.held;
    if (ingredient) {
      const verbs: [string, Choice['op']][] = [
        ['入れる', 'put'], ['足す', 'add'], ['引く', 'remove'], ['掛ける', 'combine'], ['割る', 'divide'],
        [`取り出して ${ingredient} にする`, 'fold'], ['液体にする', 'liquefy'], [`${ingredient} を1減らす`, 'loopEnd'],
      ];
      return [
        ...verbs.map(([label, op]) => act(label, { op, ingredient })),
        hudButton('手を空ける', () => {
          this.held = undefined;
          this.options.walker.cook.hold();
          this.render();
        }, this.busy),
      ];
    }
    const counts = [...new Set(this.events.flatMap((e) => (e.op === 'stir' && !e.depth ? [e.count!] : [])))];
    return [
      act('中身を液体にする', { op: 'liquefy' }),
      ...counts.map((count) => act(`${count}段沈める`, { op: 'stir', count })),
      act('よく混ぜる', { op: 'mix' }),
      act('空にする', { op: 'clean' }),
      act('焼き皿に注ぐ', { op: 'pour' }),
      ...(has('addDry') ? [act('乾いた材料の合計を入れる', { op: 'addDry' })] : []),
      ...(has('setAside') ? [act('繰り返しを抜ける', { op: 'setAside' })] : []),
      ...(recipe.method.some((ins) => ins.op === 'loopEnd' && !ins.ingredient)
        ? [act('繰り返しの先頭に戻る', { op: 'loopEnd' })]
        : []),
      ...(has('serveWith') ? [act('補助レシピを頼む', { op: 'serveWith' })] : []),
    ];
  }

  private render() {
    const task = this.busy ? null : this.task;
    const title = document.createElement('strong');
    const status = document.createElement('span');
    const seconds = Math.floor(((this.finishedAt || Date.now()) - this.startedAt) / 1000);
    const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    const finished = this.finishedAt > 0;

    // 矢印は、次に行く場所を指す
    const station = task && (needsItem(task) && this.held !== task.ingredient ? 'shelf' : task.station);
    this.marker.visible = this.easy && !!station;
    if (station) this.marker.position.set(...MARK[station]);

    if (finished) {
      title.textContent = `できあがり!${this.output ? ` 出力: ${this.output}` : ''}`;
      status.textContent = `ミス ${this.mistakes}回・タイム ${clock}`;
      this.options.hud.replaceChildren(title, status, hudButton('メニューに戻る', () => this.options.onExit()));
      return;
    }
    title.textContent = this.easy && station ? `次は${PLACE[station]}へ` : this.busy ? '調理中…' : '今の行の命令をこなそう';
    status.textContent = `ミス ${this.mistakes}回`;
    const line = this.events[this.index]?.line;
    const delegate = task && this.done.has(line)
      ? [hudButton('おまかせ(こなした行は自動で)', () => {
          this.auto = true;
          this.play();
        })]
      : [];
    this.options.hud.replaceChildren(
      title, ...this.menu(), ...delegate, status, hudButton('やめる', () => this.options.onExit()),
    );
  }
}
