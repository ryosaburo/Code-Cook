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

const EDGE = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide, toneMapped: false });
const EDGE_WIDTH = 0.06;
/** 立っているときと、材料を持っているときの腕の角度 */
const ARM_DOWN = -0.1;
const ARM_HOLD = -1.25;

/** 単色の形と、その外側の白いふち(法線の向きに少し膨らませた裏面) */
function shape(geometry: THREE.BufferGeometry, material: THREE.Material) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  const edge = geometry.clone();
  const { position, normal } = edge.attributes;
  for (let i = 0; i < position.count; i++) {
    position.setXYZ(
      i,
      position.getX(i) + normal.getX(i) * EDGE_WIDTH,
      position.getY(i) + normal.getY(i) * EDGE_WIDTH,
      position.getZ(i) + normal.getZ(i) * EDGE_WIDTH,
    );
  }
  mesh.add(new THREE.Mesh(edge, EDGE));
  return mesh;
}

/** 付け根を原点にして下へ伸びる、丸い手足 */
function limb(radius: number, length: number, material: THREE.Material) {
  const pivot = new THREE.Group();
  const mesh = shape(new THREE.CapsuleGeometry(radius, length - radius * 2, 8, 20), material);
  mesh.position.y = -length / 2;
  pivot.add(mesh);
  return pivot;
}

/** 調理台の奥を左右に歩く料理人 */
export class CookFigure {
  readonly group = new THREE.Group();
  private readonly ink = new THREE.MeshBasicMaterial({ toneMapped: false });
  private readonly arms: THREE.Group[] = [];
  private readonly legs: THREE.Group[] = [];
  private readonly label = createLabel('', { height: 0.34 });
  private held?: IngredientView;
  private walked = 0;
  /** 進みたい向き(x, z)。長さは1以下 */
  readonly direction = new THREE.Vector2();
  private readonly body: THREE.Object3D[];

  constructor() {
    const add = (geometry: THREE.BufferGeometry, y: number) => {
      const mesh = shape(geometry, this.ink);
      mesh.position.y = y;
      this.group.add(mesh);
      return mesh;
    };
    for (const side of [-1, 1]) {
      const leg = limb(0.27, 2.7, this.ink);
      leg.position.set(side * 0.31, 2.7, 0);
      this.legs.push(leg);
      const arm = limb(0.2, 1.9, this.ink);
      arm.position.set(side * 0.86, 4.75, 0);
      arm.rotation.set(ARM_DOWN, 0, side * 0.12);
      this.arms.push(arm);
      this.group.add(leg, arm);
    }
    // 肩が丸く、腰へ少し細くなる胴
    const outline = [[0, 2.45], [0.4, 2.5], [0.48, 2.75], [0.64, 4.45], [0.56, 4.82], [0.34, 4.98], [0, 5.02]];
    add(new THREE.LatheGeometry(outline.map(([x, y]) => new THREE.Vector2(x, y)), 32), 0).scale.z = 0.75;
    add(new THREE.SphereGeometry(0.56, 32, 24), 5.75); // 胴から離した丸い頭
    add(new THREE.CylinderGeometry(0.42, 0.4, 0.34, 32), 6.55); // コック帽
    add(new THREE.SphereGeometry(0.56, 32, 20), 6.93).scale.y = 0.6;
    // 目線の視点では、腕と手に持った材料だけを残して隠す
    this.body = this.group.children.filter((child) => !this.arms.includes(child as THREE.Group));
    this.label.position.set(0, 7.75, 0);
    this.group.add(this.label);
    this.group.visible = false;
  }

  appear(name: string, color: string) {
    this.ink.color.set(color);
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
    this.held?.position.set(on ? -0.75 : 0, on ? 2.3 - FLOOR : 4.3, on ? 1.6 : 1.45);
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
    this.poseArms(item ? ARM_HOLD : ARM_DOWN);
    if (!item) return;
    this.held = new IngredientView({ name: item.name, value: item.value, kind: item.liquid ? 'liquid' : 'dry' });
    this.held.position.set(0, 4.3, 1.45);
    this.group.add(this.held);
  }

  face(x: number, z: number) {
    this.group.rotation.y = Math.atan2(x - this.position.x, z - this.position.z);
  }

  private poseArms(angle: number) {
    for (const arm of this.arms) gsap.to(arm.rotation, { x: angle, duration: 0.2, overwrite: true });
  }

  /** 腕を振り上げる */
  work() {
    const rest = this.held ? ARM_HOLD : ARM_DOWN;
    for (const arm of this.arms) {
      gsap.to(arm.rotation, { keyframes: [{ x: -2.2, duration: 0.25 }, { x: rest, duration: 0.25 }], overwrite: true });
    }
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
    this.legs.forEach((leg, i) => (leg.rotation.x = this.walked ? Math.sin(this.walked + i * Math.PI) * 0.4 : 0));
  }
}
