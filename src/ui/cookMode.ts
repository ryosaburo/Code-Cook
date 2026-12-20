import { compose, titleOf, type Action, type Held } from '../chef/composer';
import { judgeDish } from '../chef/dishRules';
import { run } from '../chef/interpreter';
import { parse } from '../chef/parser';
import type { ChefEvent } from '../chef/types';
import type { Animator } from '../scene/animator';
import type { Kitchen } from '../scene/kitchen';
import type { Versus } from './versus';
import { describe } from './caption';
import { colorOf } from '../scene/foods';
import { dishImage } from '../scene/dishes';
import { actionBar, el, hideModal, hudButton, showModal } from './hud';
import { TARGETS, type Spot, type Walker } from './walker';
import { discover, showZukan } from './zukan';

const FRIDGE_ITEMS = [
  { base: 'flour', label: '小麦粉', liquid: false },
  { base: 'sugar', label: '砂糖', liquid: false },
  { base: 'eggs', label: '卵', liquid: false },
  { base: 'butter', label: 'バター', liquid: false },
  { base: 'milk', label: '牛乳(液体)', liquid: true },
];

type Options = {
  hud: HTMLElement;
  walker: Walker;
  animator: Animator;
  kitchen: Kitchen;
  caption: HTMLElement;
  /** レシピ本文が変わったので、本とパネルを書き直す */
  onRecipe: (source: string, title: string) => void;
  onExit: (source?: string) => void;
  status: HTMLElement;
  versus: Versus;
};

type Step = { event: ChefEvent; source: string; title: string; mine: boolean; dish?: ReturnType<typeof judgeDish> };

/** 料理人を歩かせて、操作を Chef のレシピに書き足していく */
export class CookMode {
  active = false;
  private name = '';
  private actions: Action[] = [];
  private served = false;
  private dish?: ReturnType<typeof judgeDish>;
  private events = 0;
  private held?: Held;
  private fetching = false;
  private playing = false;
  /** 送った操作の順番が決まるのを待っている */
  private waiting = false;
  private together = false;
  private queue: Step[] = [];
  private team = '';
  private spot?: Spot;
  private session = 0;
  private readonly value = Object.assign(document.createElement('input'), {
    type: 'number', min: '0', max: '999', value: '3', ariaLabel: '材料の数',
  });

  constructor(private readonly options: Options) {}

  /** team は、2人で作るときのレシピ名に使う */
  start(cookName: string, color: string, team?: string) {
    const label = cookName.trim() || 'ななし';
    this.active = true;
    this.name = team ?? label;
    this.team = team ?? '';
    this.session++;
    this.actions = [];
    this.served = false;
    this.dish = undefined;
    this.events = 0;
    this.held = undefined;
    this.fetching = this.playing = this.waiting = false;
    this.queue = [];
    this.spot = undefined;
    this.options.animator.reset(titleOf(this.name));
    this.options.kitchen.overview();
    this.options.walker.cook.appear(label, color);
    this.options.onRecipe(compose(this.name, [], false), titleOf(this.name));
    this.options.caption.textContent = 'WASD か矢印キーで歩きます。まずは左奥の冷蔵庫へ';
    this.options.kitchen.fridge.stock(FRIDGE_ITEMS.map(({ base, liquid }) => ({ name: base, liquid })));
    this.options.hud.hidden = false;
  }

  stop() {
    this.active = false;
    this.session++;
    this.options.walker.cook.leave();
    this.options.animator.origin = undefined;
    this.options.hud.hidden = true;
    this.options.status.hidden = true;
    hideModal();
  }

  tick(delta: number) {
    if (!this.active) return;
    const spot = this.options.walker.tick(delta);
    // 2人プレイが途中で終わったら、返事を待つのをやめて1人で続ける
    const together = this.options.versus.free;
    const changed = together !== this.together;
    if (changed && !together) this.waiting = false;
    this.together = together;
    if (spot !== this.spot || changed) {
      this.spot = spot;
      this.render();
    }
  }

  private get source() {
    return compose(this.name, this.actions, this.served, this.dish?.title);
  }

  private get busy() {
    return this.fetching || this.playing || this.waiting;
  }

  /** 相棒に送る、今の様子 */
  get snapshot() {
    const { x, z } = this.options.walker.cook.position;
    const { held } = this;
    return {
      x, z,
      turn: this.options.walker.cook.group.rotation.y,
      progress: 0,
      mistakes: 0,
      held: held ? { name: held.base, value: held.value, liquid: held.liquid } : null,
    };
  }

  /** 自分の操作。2人のときは、順番を決めてもらってから反映する */
  private act(action: Action | 'serve') {
    if (this.busy || this.served) return;
    const { versus } = this.options;
    if (!versus.free) return this.apply(action, true);
    this.waiting = !versus.isHost;
    versus.submit(action);
    this.render();
  }

  /** 操作を1つレシピに足して、増えた分のイベントを再生の列に並べる */
  apply(action: Action | 'serve', mine: boolean) {
    if (!this.active) return;
    if (mine) this.waiting = false;
    if (this.served) return this.render();
    const actions = action === 'serve' ? this.actions : [...this.actions, action];
    const dish = action === 'serve' ? judgeDish(actions) : undefined;
    const source = compose(this.name, actions, action === 'serve', dish?.title);
    const events: ChefEvent[] = [];
    let seed = 1; // Mix の結果が、やり直すたびに変わらないようにする
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    try {
      run(parse(source), (event) => events.push(event), { random });
    } catch (error) {
      // できない操作はレシピに書かない
      if (mine) this.options.caption.textContent = error instanceof Error ? error.message : String(error);
      return this.render();
    }
    this.actions = actions;
    this.served = action === 'serve';
    this.dish = dish;
    const event = events.slice(this.events).at(-1)!;
    this.events = events.length;
    if (mine && action !== 'serve' && 'item' in action) {
      this.held = undefined;
      this.options.walker.cook.hold();
    }
    this.queue.push({ event, source, title: titleOf(this.name, dish?.title), mine, dish });
    if (!this.playing) this.playNext();
    this.render();
  }

  private playNext() {
    const step = this.queue.shift();
    this.playing = !!step;
    if (!step) return;
    const { animator, versus, walker: { cook }, caption } = this.options;
    const { event, source, title, mine, dish } = step;
    this.options.onRecipe(source, title);
    caption.textContent = `${mine ? '' : '相棒: '}${describe(event)}`;
    if (mine) {
      if (this.spot && this.spot !== 'none') cook.face(...TARGETS[this.spot]);
      cook.work();
    } else versus.partnerWork();
    animator.origin = mine ? cook.hands : versus.partnerHands;
    const session = this.session;
    animator.animate(event).eventCallback('onComplete', () => {
      if (session !== this.session) return;
      this.playNext();
      this.render();
      if (dish) this.celebrate(dish);
    });
  }

  /** できた料理を図鑑に載せて見せる */
  private celebrate({ id, label, title }: ReturnType<typeof judgeDish>) {
    const fresh = discover(id);
    this.options.walker.release();
    showModal(
      el('h2', '', `${label}ができた!`),
      dishImage(titleOf(this.name, title)),
      el('p', 'note', id === 'mystery' ? 'どの料理にもならない組み合わせでした' : fresh ? '新しい料理を図鑑に登録しました' : '図鑑に登録済みの料理です'),
      hudButton('図鑑を見る', showZukan),
      ...this.againButton(),
      hudButton('閉じる', hideModal, { className: 'primary' }),
    );
  }

  private againButton() {
    const { versus } = this.options;
    if (!versus.free || !versus.isHost) return [];
    return [hudButton('もう一度2人で作る', () => versus.again(), { icon: 'restart' })];
  }

  private render() {
    const { hud, status, walker: { cook }, caption } = this.options;
    const disabled = this.busy;
    let title = '冷蔵庫から材料を出して、調理台で料理しよう';
    let actions: HTMLButtonElement[] = [];
    let extra: HTMLElement | undefined;

    if (this.served) {
      title = `${this.dish!.label}ができた!`;
      actions = [hudButton('このレシピを再生する', () => this.options.onExit(this.source), { disabled, icon: 'play', className: 'primary' }), ...this.againButton()];
    } else if (this.spot === 'fridge') {
      title = '数を決めて、材料を手に持つ';
      extra = this.value;
      actions = FRIDGE_ITEMS.map(({ base, label, liquid }) =>
        hudButton(label, () => {
          const value = Number(this.value.value);
          if (!Number.isInteger(value) || value < 0 || value > 999) {
            caption.textContent = '数は 0〜999 の整数にしてください';
            return;
          }
          this.value.blur();
          const session = this.session;
          this.fetching = true;
          this.held = undefined;
          cook.hold();
          cook.face(...TARGETS.fridge);
          caption.textContent = `冷蔵庫から${label}を取り出しています…`;
          this.render();
          this.options.kitchen.fridge.take(base, cook.hands, () => {
            if (session !== this.session) return;
            this.fetching = false;
            this.held = { base, value, liquid };
            cook.hold({ name: base, value, liquid });
            caption.textContent = `${label}(${value})を持ちました。ボウルの前へ`;
            this.render();
          });
        }, { swatch: colorOf(base), disabled }),
      );
    } else if (this.spot === 'bowl') {
      const item = this.held;
      title = item ? `${item.base}(${item.value})をどうする?` : 'ボウルの中身をどうする?';
      const choices: [string, Action][] = item
        ? [['入れる', { op: 'put', item }], ['足す', { op: 'add', item }], ['引く', { op: 'remove', item }],
          ['掛ける', { op: 'combine', item }], ['割る', { op: 'divide', item }]]
        : [['液体にする', { op: 'liquefy' }], ['1段沈める', { op: 'stir' }], ['よく混ぜる', { op: 'mix' }],
          ['空にする', { op: 'clean' }], ['焼き皿に注ぐ', { op: 'pour' }]];
      actions = choices.map(([label, action]) => hudButton(label, () => this.act(action), { disabled }));
    } else if (this.spot === 'dish') {
      title = '焼き皿の前';
      const poured = this.actions.some((a) => a.op === 'pour');
      actions = [hudButton(poured ? '盛り付けて完成' : '先にボウルから注ぐ', () => this.act('serve'), { disabled: disabled || !poured })];
    }

    status.replaceChildren(
      hudButton('図鑑', () => {
        this.options.walker.release();
        showZukan();
      }, { icon: 'book' }),
      hudButton('やめる', () => this.options.onExit(), { icon: 'menu' }),
    );
    status.hidden = false;
    const parts = actionBar(title, actions, this.options.versus.free ? `2人で自由に作る(${this.team})` : '自由に作る');
    if (extra) parts.splice(1, 0, extra);
    hud.replaceChildren(...parts);
  }
}
