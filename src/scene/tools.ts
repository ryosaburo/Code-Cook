// 調理台の道具。ふだんは定位置にあり、命令に合わせてボウルまで来て働く
import gsap from 'gsap';
import * as THREE from 'three';

const material = (color: number, roughness = 0.5, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });
const WIRE = material(0xd8dde2, 0.25, 0.85);
const BLADE = material(0xe6eaee, 0.18, 0.9);
const GRIP = material(0x2f6f6a);
const WOOD = material(0xc08a4e, 0.6);
const DARK_WOOD = material(0x6b4327, 0.6);
const CERAMIC = material(0xe9dcc3, 0.35);
const IRON = material(0x2b2b2e, 0.55, 0.6);
const COPPER = material(0xc87b4a, 0.3, 0.8);
const RUBBER = material(0xc8452f, 0.6);
const FLAME = new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.85 });

function part(
  parent: THREE.Object3D, geometry: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0,
) {
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
const cylinder = (top: number, bottom: number, height: number) => new THREE.CylinderGeometry(top, bottom, height, 24);

// どの道具も、原点は働く側の端(または中心)
function whisk() {
  const tool = new THREE.Group();
  const loop = new THREE.TorusGeometry(0.2, 0.014, 8, 32);
  for (let i = 0; i < 4; i++) {
    const wire = part(tool, loop, WIRE, 0, 0.36);
    wire.scale.y = 1.8;
    wire.rotation.y = (i * Math.PI) / 4;
  }
  part(tool, cylinder(0.075, 0.065, 0.75), GRIP, 0, 1.05);
  return tool;
}

function spoon() {
  const tool = new THREE.Group();
  part(tool, new THREE.SphereGeometry(0.22, 20, 14), WOOD, 0, 0.26).scale.set(1, 1.35, 0.35);
  part(tool, cylinder(0.055, 0.05, 1.15), WOOD, 0, 1.05);
  return tool;
}

function spatula() {
  const tool = new THREE.Group();
  part(tool, new THREE.BoxGeometry(0.42, 0.45, 0.07), RUBBER, 0, 0.24);
  part(tool, cylinder(0.05, 0.05, 1.1), DARK_WOOD, 0, 0.98);
  return tool;
}

function ladle() {
  const tool = new THREE.Group();
  const bowl = new THREE.SphereGeometry(0.24, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const cup = part(tool, bowl, WIRE, 0, 0.24);
  cup.material = WIRE.clone();
  (cup.material as THREE.Material).side = THREE.DoubleSide;
  part(tool, cylinder(0.035, 0.035, 1.2), WIRE, 0.2, 0.8).rotation.z = -0.05;
  return tool;
}

function knife() {
  const tool = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-0.75, 0.02);
  shape.quadraticCurveTo(-0.45, -0.2, 0.2, -0.18);
  shape.lineTo(0.2, 0.09);
  shape.lineTo(-0.3, 0.09);
  shape.closePath();
  part(tool, new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false }), BLADE, 0, 0, -0.015);
  part(tool, new THREE.BoxGeometry(0.55, 0.14, 0.1), DARK_WOOD, 0.47, 0.02);
  return tool;
}

function rollingPin() {
  const tool = new THREE.Group();
  part(tool, cylinder(0.17, 0.17, 1.2), WOOD).rotation.z = Math.PI / 2;
  for (const side of [-1, 1]) part(tool, cylinder(0.065, 0.065, 0.32), DARK_WOOD, side * 0.75).rotation.z = Math.PI / 2;
  return tool;
}

function saucepan() {
  const tool = new THREE.Group();
  const wall = new THREE.CylinderGeometry(0.46, 0.4, 0.42, 28, 1, true);
  const inner = COPPER.clone();
  inner.side = THREE.DoubleSide;
  part(tool, wall, inner, 0, 0.21);
  part(tool, cylinder(0.4, 0.4, 0.04), inner, 0, 0.02);
  part(tool, new THREE.BoxGeometry(0.75, 0.09, 0.12), IRON, -0.82, 0.34);
  return tool;
}

export type ToolName = 'whisk' | 'spoon' | 'spatula' | 'ladle' | 'knife' | 'pin' | 'pan';

/** 定位置の位置と向き(調理台の中心からの相対座標、y は天板の上) */
const REST: Record<ToolName, { at: [number, number, number]; turn: [number, number, number] }> = {
  whisk: { at: [-4.62, 0.12, 0.3], turn: [-0.12, 0, 0.22] },
  spoon: { at: [-4.36, 0.12, 0.25], turn: [-0.2, 0, -0.18] },
  spatula: { at: [-4.48, 0.12, 0.45], turn: [0.2, 0.3, -0.05] },
  ladle: { at: [-4.48, 0.12, 0.22], turn: [-0.05, 0, -0.14] },
  knife: { at: [-4.3, 0.16, 1.2], turn: [-Math.PI / 2, 0, 0] },
  pin: { at: [-4.35, 0.27, 1.65], turn: [0, 0, 0] },
  pan: { at: [-4.45, 0.24, -0.9], turn: [0, -Math.PI / 2, 0] }, // 持ち手は奥へ
};

export class Toolset {
  readonly group = new THREE.Group();
  private readonly tools: Record<ToolName, THREE.Group> = {
    whisk: whisk(), spoon: spoon(), spatula: spatula(), ladle: ladle(), knife: knife(), pin: rollingPin(), pan: saucepan(),
  };
  private readonly flame = new THREE.Group();

  constructor() {
    this.group.add(...Object.values(this.tools));
    // 道具立て
    const crock = CERAMIC.clone();
    crock.side = THREE.DoubleSide;
    part(this.group, new THREE.CylinderGeometry(0.42, 0.36, 0.62, 28, 1, true), crock, -4.48, 0.31, 0.32);
    part(this.group, cylinder(0.36, 0.36, 0.04), CERAMIC, -4.48, 0.02, 0.32);
    part(this.group, new THREE.TorusGeometry(0.42, 0.03, 8, 36), GRIP, -4.48, 0.62, 0.32).rotation.x = Math.PI / 2;
    // まな板とコンロ
    part(this.group, new THREE.BoxGeometry(1.6, 0.1, 0.95), WOOD, -4.35, 0.05, 1.42);
    part(this.group, new THREE.BoxGeometry(1.2, 0.14, 1.1), IRON, -4.45, 0.07, -0.9);
    part(this.group, new THREE.TorusGeometry(0.34, 0.045, 8, 32), BLADE, -4.45, 0.17, -0.9).rotation.x = Math.PI / 2;
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      part(this.flame, new THREE.ConeGeometry(0.07, 0.18, 8), FLAME, Math.cos(angle) * 0.3, 0, Math.sin(angle) * 0.3);
    }
    this.flame.position.set(-4.45, 0.24, -0.9);
    this.group.add(this.flame);
    this.reset();
  }

  /** すべて定位置へ戻す */
  reset() {
    this.flame.visible = false;
    for (const name of Object.keys(this.tools) as ToolName[]) {
      this.tools[name].position.set(...REST[name].at);
      this.tools[name].rotation.set(...REST[name].turn);
    }
  }

  /** 道具がボウルまで行って働き、戻る動きを tl に足す。bowl はボウルの位置 */
  use(name: ToolName, tl: gsap.core.Timeline, bowl: THREE.Vector3, start = 0) {
    const tool = this.tools[name];
    const rest = REST[name];
    const step = gsap.timeline();
    const move = (x: number, y: number, z: number, turn: [number, number, number], duration = 0.3) => {
      step.to(tool.position, { x, z, duration, ease: 'power1.inOut' });
      step.to(tool.position, { y, duration, ease: 'back.in(1.4)' }, '<');
      step.to(tool.rotation, { x: turn[0], y: turn[1], z: turn[2], duration }, '<');
    };
    /** ボウルの中で円を描く */
    const circle = (radius: number, y: number, turns: number, duration: number, spin = 0) => {
      const angle = { value: 0 };
      step.to(angle, {
        value: Math.PI * 2 * turns, duration, ease: 'none',
        onUpdate: () => {
          tool.position.set(bowl.x + Math.cos(angle.value) * radius, y, bowl.z + Math.sin(angle.value) * radius);
          tool.rotation.y = angle.value * spin;
        },
      });
    };
    const { x, z } = bowl;

    switch (name) {
      case 'whisk':
        move(x + 0.4, 0.35, z, [0, 0, -0.35]);
        circle(0.4, 0.35, 3, 0.55, 3);
        break;
      case 'spoon':
        move(x + 0.55, 0.4, z, [0, 0, -0.45]);
        circle(0.55, 0.4, 2, 0.8);
        break;
      case 'spatula':
        move(x + 0.6, 0.55, z + 0.3, [0, 0, -0.6]);
        move(x - 0.3, 0.45, z + 0.4, [0, 0, -0.9], 0.35);
        break;
      case 'ladle':
        move(x + 0.75, 1.5, z, [0, 0, 0.25]);
        step.to(tool.rotation, { z: 1.25, duration: 0.3, yoyo: true, repeat: 1 });
        break;
      case 'knife':
        move(x + 0.25, 1.55, z + 0.35, [0, 0, 0]);
        step.to(tool.position, { y: 0.85, duration: 0.1, yoyo: true, repeat: 5, ease: 'power2.in' });
        break;
      case 'pin':
        move(x - 0.55, 1.15, z, [0, Math.PI / 2, 0]);
        step.to(tool.position, { x: x + 0.55, duration: 0.25, yoyo: true, repeat: 1 });
        step.to(tool.rotation, { x: Math.PI * 2, duration: 0.25, yoyo: true, repeat: 1 }, '<');
        break;
      case 'pan':
        step.call(() => void (this.flame.visible = true));
        step.to(this.flame.scale, { y: 1.8, duration: 0.09, yoyo: true, repeat: 5 });
        move(x - 1.1, 1.6, z, [0, 0, 0], 0.35);
        step.to(tool.rotation, { z: -1.15, duration: 0.35, yoyo: true, repeat: 1 });
        step.call(() => void (this.flame.visible = false));
        break;
    }
    move(...rest.at, rest.turn);
    tl.add(step, start);
  }
}
