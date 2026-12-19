import * as THREE from 'three';
import { IngredientView } from './ingredient';
import { createLabel } from './label';
import { FRIDGE } from './fridge';
import { STATION_X } from './kitchen';

const FLOOR = -3;
const SPEED = 7; // ふだんは駆け足
const DASH = 11; // Shift を押している間
const STRIDE = 1.35; // 位相が1ラジアン進むのに必要な距離
const WORK_SECONDS = 0.55;
/** 歩ける床の範囲 */
const AREA = { minX: -15, maxX: 31, minZ: -7.8, maxZ: 13 }; // 部屋の壁ぎわまで
/** 調理台(体の太さの分を足した大きさ)。中には入れない */
const COUNTER = { x: 5.8, z: 2.65 };
/** 調理台と冷蔵庫の中には入れない */
const blocked = (x: number, z: number) =>
  STATION_X.some((center) => Math.abs(x - center) < COUNTER.x && Math.abs(z) < COUNTER.z) ||
  (Math.abs(x - FRIDGE.x) < FRIDGE.width / 2 + 0.5 && z < FRIDGE.z + FRIDGE.depth / 2 + 1.9); // 手前で止まって、庫内が見えるようにする

const EDGE = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide, toneMapped: false });
const EDGE_WIDTH = 0.06;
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

/** 付け根を原点にして下へ伸びる、途中で曲がる手足。joint は肘・膝 */
type Limb = { root: THREE.Group; joint: THREE.Group };

function limb(radius: number, length: number, material: THREE.Material): Limb {
  const half = length / 2;
  const segment = () => {
    const pivot = new THREE.Group();
    const mesh = shape(new THREE.CapsuleGeometry(radius, half, 8, 20), material);
    mesh.position.y = -half / 2;
    pivot.add(mesh);
    return pivot;
  };
  const root = segment();
  const joint = segment();
  joint.position.y = -half;
  root.add(joint);
  return { root, joint };
}

/** 調理台の奥を左右に歩く料理人 */
export class CookFigure {
  readonly group = new THREE.Group();
  private readonly ink = new THREE.MeshBasicMaterial({ toneMapped: false });
  private readonly arms: Limb[] = [];
  private readonly legs: Limb[] = [];
  private readonly label = createLabel('', { height: 0.34 });
  private held?: IngredientView;
  private phase = 0; // 足の運びの進み具合
  private stride = 0; // 0 = 立っている、1 以上 = 走っている
  private time = 0;
  private working = 0; // 腕を振る残り時間
  private firstPerson = false;
  private readonly velocity = new THREE.Vector2();
  dashing = false;
  /** 進みたい向き(x, z)。長さは1以下 */
  readonly direction = new THREE.Vector2();
  private readonly body: THREE.Object3D[];

  constructor(ghost = false) {
    const add = (geometry: THREE.BufferGeometry, y: number) => {
      const mesh = shape(geometry, this.ink);
      mesh.position.y = y;
      this.group.add(mesh);
      return mesh;
    };
    this.group.rotation.order = 'YXZ'; // 向きを変えたあとで前に傾ける
    for (const side of [-1, 1]) {
      const leg = limb(0.26, 2.45, this.ink);
      leg.root.position.set(side * 0.31, 2.65, 0);
      this.legs.push(leg);
      const arm = limb(0.2, 1.9, this.ink);
      arm.root.position.set(side * 0.86, 4.75, 0);
      arm.root.rotation.z = side * 0.14;
      this.arms.push(arm);
      this.group.add(leg.root, arm.root);
    }
    // 肩が丸く、腰へ少し細くなる胴
    const outline = [[0, 2.45], [0.4, 2.5], [0.48, 2.75], [0.64, 4.45], [0.56, 4.82], [0.34, 4.98], [0, 5.02]];
    add(new THREE.LatheGeometry(outline.map(([x, y]) => new THREE.Vector2(x, y)), 32), 0).scale.z = 0.75;
    add(new THREE.SphereGeometry(0.56, 32, 24), 5.75); // 胴から離した丸い頭
    add(new THREE.CylinderGeometry(0.42, 0.4, 0.34, 32), 6.55); // コック帽
    add(new THREE.SphereGeometry(0.56, 32, 20), 6.93).scale.y = 0.6;
    // 目線の視点では、腕と手に持った材料だけを残して隠す
    this.body = this.group.children.filter((child) => !this.arms.some((arm) => arm.root === child));
    this.label.position.set(0, 7.75, 0);
    this.group.userData.hideWhileReading = true;
    // 対戦相手は半透明にして、自分と見分ける
    if (ghost) {
      Object.assign(this.ink, { transparent: true, opacity: 0.5, depthWrite: false });
      const edges: THREE.Object3D[] = [];
      this.group.traverse((o) => o instanceof THREE.Mesh && o.material === EDGE && edges.push(o));
      for (const edge of edges) edge.removeFromParent();
    }
    this.group.add(this.label);
    this.group.visible = false;
  }

  appear(name: string, color: string) {
    this.ink.color.set(color);
    this.label.setText(name);
    this.group.position.set(-7, FLOOR, 3);
    this.group.rotation.y = Math.PI; // 奥の壁を向いて始める
    this.group.visible = true;
    this.velocity.set(0, 0);
    this.stride = this.working = 0;
    this.hold();
  }

  leave() {
    this.direction.set(0, 0);
    this.velocity.set(0, 0);
    this.dashing = false;
    this.hold();
    this.group.visible = false;
  }

  setFirstPerson(on: boolean) {
    this.firstPerson = on;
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
    if (!item) return;
    this.held = new IngredientView({ name: item.name, value: item.value, kind: item.liquid ? 'liquid' : 'dry' });
    this.held.position.set(0, 4.3, 1.45);
    this.group.add(this.held);
  }

  face(x: number, z: number) {
    this.group.rotation.y = Math.atan2(x - this.position.x, z - this.position.z);
  }

  /** 腕を振り上げる */
  work() {
    this.working = WORK_SECONDS;
  }

  /** turn が false のときは、進む向きに体を回さない(後ずさりできる) */
  tick(delta: number, turn = true) {
    const { position, direction, velocity, group } = this;
    this.time += delta;

    const speed = this.dashing ? DASH : SPEED;
    velocity.lerp(direction.clone().multiplyScalar(speed), 1 - Math.exp(-delta * 12));
    if (velocity.lengthSq() < 0.01) velocity.set(0, 0);
    const before = position.clone();
    // 軸ごとに動かすと、調理台にぶつかっても沿って進める
    const x = THREE.MathUtils.clamp(position.x + velocity.x * delta, AREA.minX, AREA.maxX);
    if (!blocked(x, position.z)) position.x = x;
    const z = THREE.MathUtils.clamp(position.z + velocity.y * delta, AREA.minZ, AREA.maxZ);
    if (!blocked(position.x, z)) position.z = z;

    if (turn && direction.lengthSq() > 0) {
      // 近い方向へ、なめらかに向きを変える
      const difference = Math.atan2(direction.x, direction.y) - group.rotation.y;
      group.rotation.y += Math.atan2(Math.sin(difference), Math.cos(difference)) * (1 - Math.exp(-delta * 14));
    }

    this.step(delta, position.x - before.x, position.z - before.z, velocity.x, velocity.y);
  }

  /** 通信で届いた位置へ寄せながら、同じように手足を動かす(対戦相手) */
  shadow(target: { x: number; z: number; turn: number }, delta: number) {
    const { position, group } = this;
    this.time += delta;
    const ease = 1 - Math.exp(-delta * 14);
    const dx = (target.x - position.x) * ease;
    const dz = (target.z - position.z) * ease;
    position.x += dx;
    position.z += dz;
    const difference = target.turn - group.rotation.y;
    group.rotation.y += Math.atan2(Math.sin(difference), Math.cos(difference)) * ease;
    this.step(delta, dx, dz, dx, dz);
  }

  /** 実際に進んだ距離で足を運ぶので、壁に向かって足踏みしない */
  private step(delta: number, dx: number, dz: number, vx: number, vz: number) {
    const moved = Math.hypot(dx, dz);
    const angle = this.group.rotation.y;
    const backward = vx * Math.sin(angle) + vz * Math.cos(angle) < -0.1 * Math.hypot(vx, vz);
    this.phase += (moved / STRIDE) * (backward ? -1 : 1);
    const pace = delta > 0 ? Math.min(moved / delta / SPEED, DASH / SPEED) : 0;
    this.stride += (pace - this.stride) * (1 - Math.exp(-delta * 10));
    this.working = Math.max(this.working - delta, 0);
    this.pose();
  }

  private pose() {
    const { stride, phase } = this;
    const run = Math.min(stride, 1);
    const extra = Math.max(stride - 1, 0); // 全力疾走の分
    const idle = Math.sin(this.time * 2.2) * (1 - run);
    const work = this.working > 0 ? Math.sin((1 - this.working / WORK_SECONDS) * Math.PI) : 0;

    this.legs.forEach(({ root, joint }, i) => {
      const step = phase + i * Math.PI;
      root.rotation.x = -Math.sin(step) * (0.8 + extra * 0.4) * run;
      joint.rotation.x = 0.04 + Math.max(Math.cos(step), 0) * 1.5 * run; // 前へ運ぶ脚は膝を曲げる
    });
    this.arms.forEach(({ root, joint }, i) => {
      const swing = Math.sin(phase + i * Math.PI); // 同じ側の脚と逆に振る
      let shoulder = swing * (1.15 + extra * 0.5) * run + idle * 0.05;
      let elbow = -0.2 - 1.2 * run - idle * 0.05;
      if (this.held) {
        shoulder = -0.7;
        elbow = -0.9;
      }
      // 作業中は両腕を振り上げて、小刻みに動かす
      shoulder = THREE.MathUtils.lerp(shoulder, -1.9 + Math.sin(this.time * 28 + i * Math.PI) * 0.35, work);
      root.rotation.x = shoulder;
      joint.rotation.x = THREE.MathUtils.lerp(elbow, -0.9, work);
    });

    this.group.rotation.x = this.firstPerson ? 0 : 0.14 * run + 0.1 * extra;
    this.group.rotation.z = this.firstPerson ? 0 : Math.sin(phase) * 0.05 * run;
    this.group.position.y = FLOOR + Math.abs(Math.cos(phase)) * (0.28 + extra * 0.12) * run + idle * 0.02;
  }
}
