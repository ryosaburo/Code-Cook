// 奥の壁ぎわの冷蔵庫。Take で扉が開き、Refrigerate でしまう
import gsap from 'gsap';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createFood } from './foods';

/** 冷蔵庫の中心(床の上の x, z) */
export const FRIDGE = { x: -7.5, z: -8.15, width: 2.6, depth: 1.5 };
const FLOOR = -3;

export class Fridge {
  readonly group = new THREE.Group();
  /** 中の棚の位置。取り出した材料はここから出てくる */
  readonly inside = new THREE.Vector3(FRIDGE.x, FLOOR + 5, FRIDGE.z + 0.3);
  private readonly door = new THREE.Group();
  /** 中に並んでいる材料 */
  private readonly foods = new Map<string, { object: THREE.Group; liquid: boolean }>();

  constructor() {
    const { width, depth } = FRIDGE;
    const paint = (color: number, roughness = 0.3, metalness = 0.25) =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const shell = paint(0x9ed3cf);
    const lining = paint(0xf4f9fa, 0.5, 0);
    const chrome = paint(0xd9dde2, 0.2, 0.9);
    const add = (parent: THREE.Object3D, w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, radius = 0.04) => {
      const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, radius), material);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    this.group.position.set(FRIDGE.x, FLOOR, FRIDGE.z);
    // 上の段は扉の中が見える箱、下の段は冷凍室の引き出し
    add(this.group, width, 2.6, depth, shell, 0, 1.5, 0, 0.14);
    add(this.group, width - 0.2, 0.22, depth - 0.2, paint(0x3a4a4a, 0.7), 0, 0.11, 0);
    add(this.group, width, 5.6, 0.14, shell, 0, 5.6, -depth / 2 + 0.07);
    for (const side of [-1, 1]) add(this.group, 0.14, 5.6, depth, shell, side * (width / 2 - 0.07), 5.6, 0);
    add(this.group, width, 0.3, depth, shell, 0, 8.4, 0, 0.12);
    add(this.group, width - 0.28, 5.45, 0.04, lining, 0, 5.53, -depth / 2 + 0.16, 0.01);
    for (const y of [4.5, 6.2]) add(this.group, width - 0.3, 0.07, depth - 0.25, chrome, 0, y, 0, 0.02);
    add(this.group, 0.9, 0.09, 0.09, chrome, 0, 2.35, depth / 2 + 0.1);

    // 扉は左端を軸に開く
    this.door.position.set(-width / 2, 0, depth / 2);
    add(this.door, width, 5.6, 0.22, shell, width / 2, 5.6, 0.11, 0.1);
    add(this.door, width - 0.3, 5.3, 0.05, lining, width / 2, 5.6, -0.02, 0.01);
    add(this.door, 0.14, 1.8, 0.14, chrome, width - 0.35, 5.4, 0.32, 0.06);
    // 扉のメモ
    add(this.door, 0.7, 0.85, 0.03, paint(0xfff3c4, 0.9, 0), 0.85, 6.6, 0.23, 0.01).rotation.z = 0.06;
    add(this.door, 0.16, 0.16, 0.08, paint(0xd1495b, 0.4), 0.85, 6.98, 0.26);
    this.group.add(this.door);
    this.stock(['milk', 'eggs', 'butter', 'melon', 'strawberry', 'oil'].map((name) => ({ name, liquid: false })));
  }

  /** 中の材料を入れ替える。目線に入る上の段から順に並べる */
  stock(items: { name: string; liquid: boolean }[]) {
    for (const { object } of this.foods.values()) object.removeFromParent();
    this.foods.clear();
    const columns = Math.max(2, Math.ceil(items.length / 3));
    const spacing = 2.2 / columns;
    const scale = Math.min(0.6, spacing / 1.9);
    items.forEach(({ name, liquid }, i) => {
      const surface = [6.25, 4.55, 2.82][Math.floor(i / columns)];
      const object = createFood(name, liquid);
      object.scale.setScalar(scale);
      object.position.set(((i % columns) - (columns - 1) / 2) * spacing, surface + 0.9 * scale, 0.1);
      this.group.add(object);
      this.foods.set(name, { object, liquid });
    });
  }

  /** まだ入っていない材料なら並べ直す(お手本の再生用) */
  ensure(name: string, liquid: boolean) {
    if (this.foods.has(name)) return;
    const items = [...this.foods].map(([key, food]) => ({ name: key, liquid: food.liquid }));
    this.stock([{ name, liquid }, ...items].slice(0, 9));
  }

  /** 扉を開けて、中の材料を手元(world 座標)へ出す。届いたら arrive を呼ぶ */
  take(name: string, to: THREE.Vector3, arrive: () => void) {
    const food = this.foods.get(name);
    this.open();
    if (!food) return arrive();
    const item = food.object.clone();
    item.position.add(this.group.position);
    item.visible = false;
    this.group.parent!.add(item);
    gsap.timeline({ delay: 0.35 })
      .call(() => {
        item.visible = true;
        food.object.visible = false;
      })
      .to(item.position, { x: to.x, y: to.y, z: to.z, duration: 0.5, ease: 'power2.inOut' })
      .call(() => {
        item.removeFromParent();
        arrive();
      })
      .call(() => void (food.object.visible = true), [], '+=0.6'); // 扉が閉まるころに補充する
  }

  /** 開けて、少し待って閉める */
  open(): gsap.core.Timeline {
    return gsap.timeline()
      .to(this.door.rotation, { y: -1.75, duration: 0.45, ease: 'power2.out', overwrite: 'auto' })
      .to(this.door.rotation, { y: 0, duration: 0.4, ease: 'power2.in', overwrite: 'auto' }, '+=0.7');
  }
}
