import * as THREE from 'three';
import type { Item } from '../chef/types';
import { IngredientView, sizeOf } from './ingredient';
import { createLabel } from './label';

export const COUNTER_TOP = 1;
/** 焼き皿の外寸と、縁の厚み */
export const DISH = { width: 2.4, depth: 2.2, edge: 0.08 };
const VISIBLE = 14; // これより下の材料は隠して「+N」と出す

const BOWL_SHAPE = new THREE.LatheGeometry(
  [[0, 0], [0.5, 0.02], [0.82, 0.25], [1, 0.62], [1.06, 0.66]].map(([x, y]) => new THREE.Vector2(x, y)),
  36,
);
const STEEL = new THREE.MeshStandardMaterial({ color: 0xc9d3da, metalness: 0.65, roughness: 0.3, side: THREE.DoubleSide });
const CERAMIC = new THREE.MeshStandardMaterial({ color: 0xb5573b, roughness: 0.5 });

/** ミキシングボウル、または焼き皿。中身は [0] が一番上 */
export class Vessel {
  readonly group = new THREE.Group(); // 置き場所
  readonly shell = new THREE.Group(); // 傾けたり揺らしたりする器
  readonly contents = new THREE.Group();
  readonly views = new Map<number, IngredientView>();
  private readonly more = createLabel('', { height: 0.28 });
  private plated?: THREE.Object3D;

  constructor(readonly type: 'bowl' | 'dish', readonly number: number) {
    if (type === 'bowl') {
      const mesh = new THREE.Mesh(BOWL_SHAPE, STEEL);
      mesh.receiveShadow = true;
      this.shell.add(mesh);
    } else {
      const base = new THREE.Mesh(new THREE.BoxGeometry(DISH.width, 0.12, DISH.depth), CERAMIC);
      base.position.y = 0.06;
      this.shell.add(base);
      const { width, depth, edge } = DISH;
      for (const [w, d, x, z] of [[width, edge, 0, depth / 2], [width, edge, 0, -depth / 2], [edge, depth, width / 2, 0], [edge, depth, -width / 2, 0]]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d), CERAMIC);
        wall.position.set(x, 0.18, z);
        this.shell.add(wall);
      }
    }
    const name = createLabel(`${type === 'bowl' ? 'ボウル' : '焼き皿'}${number}`, { height: 0.26 });
    name.position.set(0, 0.05, type === 'dish' ? DISH.depth / 2 + 0.3 : 1.25);
    this.group.add(this.shell, this.contents, name, this.more);
  }

  /** 上から index 番目の材料を置く位置(器からの相対座標) */
  slot(index: number, items: Item[]): THREE.Vector3 {
    const shown = Math.min(items.length, VISIBLE);
    const spacing = Math.min(0.52, 3.4 / Math.max(shown, 1));
    const fromBottom = Math.max(shown - 1 - index, 0);
    return new THREE.Vector3(0, 0.3 + fromBottom * spacing + sizeOf(items[index]?.value ?? 0) * 0.5, 0);
  }

  view(item: Item): IngredientView {
    let view = this.views.get(item.id);
    if (!view) {
      view = new IngredientView(item);
      this.views.set(item.id, view);
      this.contents.add(view);
    }
    return view;
  }

  remove(id: number) {
    this.views.get(id)?.dispose();
    this.views.delete(id);
  }

  /** 中身の代わりに完成品を盛る。引数なしで片付ける */
  plate(dish?: THREE.Object3D) {
    this.plated?.removeFromParent();
    this.plated = dish;
    this.contents.visible = !dish;
    if (!dish) return;
    dish.position.y = 0.12;
    this.shell.add(dish);
  }

  /** 状態に合わせて中身を置き直す */
  sync(items: Item[]) {
    const ids = new Set(items.map((item) => item.id));
    for (const id of [...this.views.keys()]) if (!ids.has(id)) this.remove(id);
    items.forEach((item, index) => {
      const view = this.view(item);
      view.update(item);
      view.position.copy(this.slot(index, items));
      view.rotation.set(0, 0, 0);
      view.scale.setScalar(1);
      view.visible = index < VISIBLE;
    });
    this.shell.rotation.set(0, 0, 0);
    this.shell.position.set(0, 0, 0);
    this.contents.position.set(0, 0, 0);
    this.more.setText(items.length > VISIBLE ? `下に +${items.length - VISIBLE}` : '');
    this.more.position.set(-1.1, 0.5, 0.6);
  }
}
