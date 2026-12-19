import * as THREE from 'three';
import type { Station } from '../chef/tasks';
import type { CookFigure } from '../scene/cook';
import { SHELF, type Kitchen } from '../scene/kitchen';

export type Spot = Station | 'none';

/** 作業するときに向く先(床の上の x, z) */
export const TARGETS: Record<Station, [number, number]> = {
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

/** キー入力で料理人を歩かせる */
export class Walker {
  private readonly keys = new Set<string>();

  constructor(readonly cook: CookFigure, private readonly kitchen: Kitchen) {}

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

  /** 進めて、今いる作業場所を返す */
  tick(delta: number): Spot {
    const held = (key: string) => Number(this.keys.has(key));
    this.cook.direction
      .set(held('right') - held('left'), held('down') - held('up'))
      .normalize()
      .rotateAround(new THREE.Vector2(), -this.kitchen.azimuth);
    this.cook.tick(delta);
    return spotAt(this.cook.position);
  }
}

/** HUD 用のボタン。Space や矢印キーが効かないように、押したらフォーカスを外す */
export function hudButton(label: string, onClick: () => void, disabled = false) {
  const button = document.createElement('button');
  button.textContent = label;
  button.disabled = disabled;
  button.onclick = () => {
    button.blur();
    onClick();
  };
  return button;
}
