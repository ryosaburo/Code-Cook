import * as THREE from 'three';
import type { Station } from '../chef/tasks';
import type { CookFigure } from '../scene/cook';
import { FRIDGE } from '../scene/fridge';
import type { Kitchen } from '../scene/kitchen';

export type Spot = Station | 'none';

/** 作業するときに向く先(床の上の x, z) */
export const TARGETS: Record<Station, [number, number]> = {
  fridge: [FRIDGE.x, FRIDGE.z],
  bowl: [-2.3, 0.2],
  dish: [2.3, 0.5],
};

/** 冷蔵庫の前、または調理台のまわり(左側はボウル、右側は焼き皿) */
function spotAt({ x, z }: THREE.Vector3): Spot {
  if (Math.hypot(x - FRIDGE.x, z - (FRIDGE.z + 2)) < 2.2) return 'fridge';
  if (Math.abs(x) > 7.6 || Math.abs(z) > 4.6) return 'none';
  return x < 0.3 ? 'bowl' : 'dish';
}

const KEYS: Record<string, 'left' | 'right' | 'up' | 'down' | 'dash'> = {
  ShiftLeft: 'dash', ShiftRight: 'dash', Shift: 'dash',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
};

const TURN = 3.2; // 向きを変える速さ(ラジアン/秒)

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
  // 全体の視点では画面の上下左右へ、追いかける視点では前後移動と向きの回転

  tick(delta: number): Spot {
    const held = (key: string) => Number(this.keys.has(key));
    this.cook.dashing = this.keys.has('dash');
    const follow = this.kitchen.follow!.active;
    if (follow) {
      const angle = (this.cook.group.rotation.y += (held('left') - held('right')) * TURN * delta);
      this.cook.direction.set(Math.sin(angle), Math.cos(angle)).multiplyScalar(held('up') - held('down') * 0.6);
    } else {
      this.cook.direction
        .set(held('right') - held('left'), held('down') - held('up'))
        .normalize()
        .rotateAround(new THREE.Vector2(), -this.kitchen.azimuth);
    }
    this.cook.tick(delta, !follow);
    return spotAt(this.cook.position);
  }
}
