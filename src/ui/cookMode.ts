import { compose, titleOf, type Action, type Held } from '../chef/composer';
import { run } from '../chef/interpreter';
import { parse } from '../chef/parser';
import type { ChefEvent } from '../chef/types';
import * as THREE from 'three';
import type { Animator } from '../scene/animator';
import type { CookFigure } from '../scene/cook';
import { SHELF, type Kitchen } from '../scene/kitchen';
import { describe } from './caption';

const SHELF_ITEMS = [
  { base: 'flour', label: '小麦粉', liquid: false },
  { base: 'sugar', label: '砂糖', liquid: false },
  { base: 'eggs', label: '卵', liquid: false },
  { base: 'butter', label: 'バター', liquid: false },
  { base: 'milk', label: '牛乳(液体)', liquid: true },
];

type Spot = 'shelf' | 'bowl' | 'dish' | 'none';
/** 作業するときに向く先(床の上の x, z) */
const TARGETS: Record<Exclude<Spot, 'none'>, [number, number]> = {
  shelf: [SHELF.x, SHELF.z],
  bowl: [-2.3, 0.2],
  dish: [2.7, 0.5],
};

/** 棚の前、または調理台のまわり(左側はボウル、右側は焼き皿) */
function spotAt({ x, z }: THREE.Vector3): Spot {
  if (Math.hypot(x - SHELF.x, z - (SHELF.z + 0.8)) < 2.4) return 'shelf';
  if (Math.abs(x) > 7.6 || Math.abs(z) > 4.6) return 'none';
  return x < 0.3 ? 'bowl' : 'dish';
}

const KEYS: Record<string, 'left' | 'right' | 'up' | 'down'> = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
};

type Options = {
  hud: HTMLElement;
  cook: CookFigure;
  animator: Animator;
  kitchen: Kitchen;
  caption: HTMLElement;
  /** レシピ本文が変わったので、本とパネルを書き直す */
  onRecipe: (source: string, title: string) => void;
  onExit: (source?: string) => void;
};

/** 料理人を歩かせて、操作を Chef のレシピに書き足していく */
export class CookMode {
  active = false;
  private name = '';
  private actions: Action[] = [];
  private served = false;
  private events = 0;
  private held?: Held;
  private busy = false;
  private spot?: Spot;
  private session = 0;
  private readonly keys = new Set<string>();
  private readonly value = Object.assign(document.createElement('input'), {
    type: 'number', min: '0', max: '999', value: '3', ariaLabel: '材料の数',
  });

  constructor(private readonly options: Options) {}

  start(name: string, color: string) {
    this.active = true;
    this.name = name.trim() || 'ななし';
    this.session++;
    this.actions = [];
    this.served = false;
    this.events = 0;
    this.held = undefined;
    this.busy = false;
    this.spot = undefined;
    this.keys.clear();
    this.options.animator.reset(titleOf(this.name));
    this.options.kitchen.overview();
    this.options.cook.appear(this.name, color);
    this.options.onRecipe(compose(this.name, [], false), titleOf(this.name));
    this.options.caption.textContent = 'WASD か矢印キーで歩きます。まずは奥の棚へ';
    this.options.hud.hidden = false;
  }

  stop() {
    this.active = false;
    this.session++;
    this.options.cook.leave();
    this.options.animator.origin = undefined;
    this.options.hud.hidden = true;
  }

  /** 歩くキーなら true */
  key(event: KeyboardEvent, down: boolean): boolean {
    const direction = KEYS[event.code] ?? KEYS[event.key];
    if (!direction) return false;
    if (down) this.keys.add(direction);
    else this.keys.delete(direction);
    return true;
  }

  release() {
    this.keys.clear();
  }

  tick(delta: number) {
    if (!this.active) return;
    const { cook, kitchen } = this.options;
    const held = (key: string) => Number(this.keys.has(key));
    cook.direction
      .set(held('right') - held('left'), held('down') - held('up'))
      .normalize()
      .rotateAround(new THREE.Vector2(), -kitchen.azimuth);
    cook.tick(delta);
    const spot = spotAt(cook.position);
    if (spot !== this.spot) {
      this.spot = spot;
      this.render();
    }
  }

  private get source() {
    return compose(this.name, this.actions, this.served);
  }

  /** 操作を1つ足して、増えた分のイベントを再生する */
  private act(action: Action | 'serve') {
    if (this.busy || this.served) return;
    const { animator, cook, caption } = this.options;
    const actions = action === 'serve' ? this.actions : [...this.actions, action];
    const source = compose(this.name, actions, action === 'serve');
    const events: ChefEvent[] = [];
    let seed = 1; // Mix の結果が、やり直すたびに変わらないようにする
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    try {
      run(parse(source), (event) => events.push(event), { random });
    } catch (error) {
      // できない操作はレシピに書かない
      caption.textContent = error instanceof Error ? error.message : String(error);
      return;
    }
    this.actions = actions;
    this.served = action === 'serve';
    const event = events.slice(this.events).at(-1)!;
    this.events = events.length;
    this.options.onRecipe(source, titleOf(this.name));
    caption.textContent = describe(event);

    if (this.spot && this.spot !== 'none') cook.face(...TARGETS[this.spot]);
    animator.origin = cook.hands;
    if (action !== 'serve' && 'item' in action) {
      this.held = undefined;
      cook.hold();
    }
    cook.work();
    this.busy = true;
    const session = this.session;
    animator.animate(event).eventCallback('onComplete', () => {
      if (session !== this.session) return;
      this.busy = false;
      this.render();
    });
    this.render();
  }

  private button(label: string, onClick: () => void, disabled = false) {
    const button = document.createElement('button');
    button.textContent = label;
    button.disabled = disabled;
    button.onclick = () => {
      button.blur(); // Space や矢印キーがボタンに効かないように
      onClick();
    };
    return button;
  }

  private render() {
    const { hud, cook, caption } = this.options;
    const title = document.createElement('strong');
    const items: HTMLElement[] = [title];
    const busy = this.busy;

    if (this.served) {
      title.textContent = 'できあがり!';
      items.push(this.button('このレシピを再生する', () => this.options.onExit(this.source), busy));
    } else if (this.spot === 'shelf') {
      title.textContent = '棚の前: 数を決めて、材料を手に持つ';
      items.push(this.value, ...SHELF_ITEMS.map(({ base, label, liquid }) =>
        this.button(label, () => {
          const value = Number(this.value.value);
          if (!Number.isInteger(value) || value < 0 || value > 999) {
            caption.textContent = '数は 0〜999 の整数にしてください';
            return;
          }
          this.value.blur();
          this.held = { base, value, liquid };
          cook.hold({ name: base, value, liquid });
          caption.textContent = `${label}(${value})を持ちました。ボウルの前へ`;
          this.render();
        }),
      ));
    } else if (this.spot === 'bowl') {
      const item = this.held;
      title.textContent = item ? `ボウルの前: ${item.base}(${item.value})をどうする?` : 'ボウルの前: 中身をどうする?';
      const choices: [string, Action][] = item
        ? [['入れる', { op: 'put', item }], ['足す', { op: 'add', item }], ['引く', { op: 'remove', item }],
          ['掛ける', { op: 'combine', item }], ['割る', { op: 'divide', item }]]
        : [['液体にする', { op: 'liquefy' }], ['1段沈める', { op: 'stir' }], ['よく混ぜる', { op: 'mix' }],
          ['空にする', { op: 'clean' }], ['焼き皿に注ぐ', { op: 'pour' }]];
      items.push(...choices.map(([label, action]) => this.button(label, () => this.act(action), busy)));
    } else if (this.spot === 'dish') {
      title.textContent = '焼き皿の前';
      const poured = this.actions.some((a) => a.op === 'pour');
      items.push(this.button(poured ? '盛り付けて完成' : '先にボウルから注いでください', () => this.act('serve'), busy || !poured));
    } else {
      title.textContent = '奥の赤い敷物が棚。ボウルと焼き皿には台の近くまで行きます';
    }

    items.push(this.button('やめる', () => this.options.onExit()));
    hud.replaceChildren(...items);
  }
}
