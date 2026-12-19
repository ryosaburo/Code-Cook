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
const DARK = new THREE.MeshStandardMaterial({ color: 0x33251b, roughness: 0.8 });
const PANTS = new THREE.MeshStandardMaterial({ color: 0x3d4658, roughness: 0.85 });
const BRASS = new THREE.MeshStandardMaterial({ color: 0xd9a648, roughness: 0.3, metalness: 0.8 });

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
  private readonly body: THREE.Object3D[];

  constructor() {
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z = 0) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    for (const x of [-0.28, 0.28]) {
      const leg = add(new THREE.CapsuleGeometry(0.23, 3.1, 4, 14), PANTS, x, 1.95);
      const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), DARK);
      shoe.scale.set(1, 0.65, 1.5);
      shoe.position.set(0, -1.77, 0.12);
      shoe.castShadow = true;
      leg.add(shoe);
      this.legs.push(leg);
    }
    add(new THREE.CapsuleGeometry(0.58, 0.95, 6, 24), this.coat, 0, 4.3).scale.z = 0.82;
    add(new THREE.BoxGeometry(0.82, 1.5, 0.06), WHITE, 0, 3.85, 0.48); // 前掛け
    add(new THREE.BoxGeometry(0.9, 0.12, 0.08), DARK, 0, 4.4, 0.49);
    for (const y of [4.7, 4.95]) add(new THREE.SphereGeometry(0.06, 10, 8), BRASS, 0.14, y, 0.46);
    add(new THREE.ConeGeometry(0.3, 0.3, 4), BRASS, 0, 5.18, 0.34).rotation.x = Math.PI; // 首のスカーフ
    add(new THREE.SphereGeometry(0.47, 32, 24), SKIN, 0, 5.66);
    for (const x of [-0.17, 0.17]) add(new THREE.SphereGeometry(0.06, 10, 10), DARK, x, 5.72, 0.43);
    const smile = add(new THREE.TorusGeometry(0.12, 0.022, 8, 20, Math.PI), DARK, 0, 5.54, 0.44);
    smile.rotation.z = Math.PI;
    add(new THREE.CylinderGeometry(0.4, 0.38, 0.4, 28), WHITE, 0, 6.18);
    for (const [x, z] of [[0, 0], [-0.27, 0], [0.27, 0], [0, 0.23], [0, -0.23]]) {
      add(new THREE.SphereGeometry(0.33, 18, 14), WHITE, x, 6.5, z).scale.y = 0.85;
    }
    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(side * 0.66, 4.9, 0);
      const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.85, 4, 12), this.coat);
      sleeve.position.y = -0.5;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), SKIN);
      hand.position.y = -1.1;
      arm.add(sleeve, hand);
      arm.rotation.x = -0.5;
      this.arms.push(arm);
      this.group.add(arm);
    }
    // 目線の視点では、腕と手に持った材料だけを残して隠す
    this.body = this.group.children.filter((child) => !this.arms.includes(child as THREE.Group));
    this.label.position.set(0, 7.3, 0);
    this.group.add(this.label);
    this.group.visible = false;
  }

  appear(name: string, color: string) {
    this.coat.color.set(color);
    this.label.setText(name);
    this.group.position.set(-7, FLOOR, 3);
    this.group.rotation.y = Math.PI; // 奥の壁を向いて始める
    this.group.visible = true;
    this.hold();
  }

  leave() {
    this.direction.set(0, 0);
    this.hold();
    this.group.visible = false;
  }

  setFirstPerson(on: boolean) {
    for (const part of this.body) part.visible = !on;
    // 目線では、持っている材料が視界に入るように少し前へ掲げる
    this.held?.position.set(on ? -0.75 : 0, (on ? 2.3 : 2) - FLOOR, on ? 1.6 : 0.75);
    this.held?.scale.setScalar(on ? 0.5 : 1);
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

  /** turn が false のときは、進む向きに体を回さない(後ずさりできる) */
  tick(delta: number, turn = true) {
    const { position, direction } = this;
    const before = position.clone();
    // 軸ごとに動かすと、調理台にぶつかっても沿って進める
    const x = THREE.MathUtils.clamp(position.x + direction.x * SPEED * delta, AREA.minX, AREA.maxX);
    if (!inCounter(x, position.z)) position.x = x;
    const z = THREE.MathUtils.clamp(position.z + direction.y * SPEED * delta, AREA.minZ, AREA.maxZ);
    if (!inCounter(position.x, z)) position.z = z;

    const moving = direction.lengthSq() > 0;
    if (moving && turn) this.group.rotation.y = Math.atan2(direction.x, direction.y);
    this.walked = moving && (position.x !== before.x || position.z !== before.z) ? this.walked + delta * 10 : 0;
    position.y = FLOOR + Math.abs(Math.sin(this.walked)) * 0.12;
    this.legs.forEach((leg, i) => (leg.rotation.x = Math.sin(this.walked + i * Math.PI) * 0.2));
  }
}
