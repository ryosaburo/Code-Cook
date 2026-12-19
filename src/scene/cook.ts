import gsap from 'gsap';
import * as THREE from 'three';
import { IngredientView } from './ingredient';
import { createLabel } from './label';

const FLOOR = -3;
const SPEED = 5;
/** 歩ける床の範囲 */
const AREA = { minX: -9, maxX: 9, minZ: -7, maxZ: 5 };
/** 調理台(体の太さの分を足した大きさ)。中には入れない */
const COUNTER = { x: 5.8, z: 2.65 };
const inCounter = (x: number, z: number) => Math.abs(x) < COUNTER.x && Math.abs(z) < COUNTER.z;

const SKIN = new THREE.MeshStandardMaterial({ color: 0xf1c9a5, roughness: 0.8 });
const WHITE = new THREE.MeshStandardMaterial({ color: 0xfdfbf6, roughness: 0.7 });
const DARK = new THREE.MeshStandardMaterial({ color: 0x3b2a1a, roughness: 0.8 });

/** 調理台の奥を左右に歩く料理人 */
export class CookFigure {
  readonly group = new THREE.Group();
  private readonly coat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
  private readonly arms: THREE.Group[] = [];
  private readonly legs: THREE.Mesh[] = [];
  private readonly label = createLabel('', { height: 0.34 });
  private held?: IngredientView;
  private walked = 0;
  /** 進みたい向き(x, z)。長さは1以下 */
  readonly direction = new THREE.Vector2();

  constructor() {
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z = 0) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    for (const x of [-0.22, 0.22]) this.legs.push(add(new THREE.CylinderGeometry(0.16, 0.16, 3.6, 12), DARK, x, 1.8));
    add(new THREE.CylinderGeometry(0.42, 0.55, 1.6, 20), this.coat, 0, 4.4);
    add(new THREE.SphereGeometry(0.42, 24, 16), SKIN, 0, 5.62);
    for (const x of [-0.15, 0.15]) add(new THREE.SphereGeometry(0.05, 8, 8), DARK, x, 5.68, 0.39);
    add(new THREE.CylinderGeometry(0.34, 0.34, 0.45, 20), WHITE, 0, 6.14);
    add(new THREE.SphereGeometry(0.44, 20, 12), WHITE, 0, 6.44).scale.y = 0.65;
    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(side * 0.55, 5.0, 0);
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 1.1, 12), this.coat);
      sleeve.position.y = -0.5;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), SKIN);
      hand.position.y = -1.1;
      arm.add(sleeve, hand);
      arm.rotation.x = -0.5;
      this.arms.push(arm);
      this.group.add(arm);
    }
    this.label.position.set(0, 7.1, 0);
    this.group.add(this.label);
    this.group.visible = false;
  }

  appear(name: string, color: string) {
    this.coat.color.set(color);
    this.label.setText(name);
    this.group.position.set(-7, FLOOR, 1.5);
    this.group.rotation.y = 0;
    this.group.visible = true;
    this.hold();
  }

  leave() {
    this.direction.set(0, 0);
    this.hold();
    this.group.visible = false;
  }

  get position() {
    return this.group.position;
  }

  /** 手に持っている材料の位置(ワールド座標) */
  get hands() {
    const angle = this.group.rotation.y;
    return new THREE.Vector3(this.position.x + Math.sin(angle) * 0.75, 2, this.position.z + Math.cos(angle) * 0.75);
  }

  hold(item?: { name: string; value: number; liquid: boolean }) {
    this.held?.dispose();
    this.held = undefined;
    if (!item) return;
    this.held = new IngredientView({ name: item.name, value: item.value, kind: item.liquid ? 'liquid' : 'dry' });
    this.held.position.set(0, 2 - FLOOR, 0.75);
    this.group.add(this.held);
  }

  face(x: number, z: number) {
    this.group.rotation.y = Math.atan2(x - this.position.x, z - this.position.z);
  }

  /** 腕を振り上げる */
  work() {
    for (const arm of this.arms) gsap.to(arm.rotation, { x: -2, duration: 0.25, yoyo: true, repeat: 1, overwrite: true });
  }

  tick(delta: number) {
    const { position, direction } = this;
    const before = position.clone();
    // 軸ごとに動かすと、調理台にぶつかっても沿って進める
    const x = THREE.MathUtils.clamp(position.x + direction.x * SPEED * delta, AREA.minX, AREA.maxX);
    if (!inCounter(x, position.z)) position.x = x;
    const z = THREE.MathUtils.clamp(position.z + direction.y * SPEED * delta, AREA.minZ, AREA.maxZ);
    if (!inCounter(position.x, z)) position.z = z;

    const moving = direction.lengthSq() > 0;
    if (moving) this.group.rotation.y = Math.atan2(direction.x, direction.y);
    this.walked = moving && (position.x !== before.x || position.z !== before.z) ? this.walked + delta * 10 : 0;
    position.y = FLOOR + Math.abs(Math.sin(this.walked)) * 0.12;
    this.legs.forEach((leg, i) => (leg.rotation.x = Math.sin(this.walked + i * Math.PI) * 0.2));
  }
}
