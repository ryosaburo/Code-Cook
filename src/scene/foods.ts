// 材料の造形。名前ごとに原型を1つだけ作り、複製して使う(形と素材は共有される)
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const cache = new Map<string, THREE.MeshStandardMaterial>();
export function paint(color: number, roughness = 0.6, extra: THREE.MeshStandardMaterialParameters = {}) {
  const key = `${color}-${roughness}-${JSON.stringify(extra)}`;
  let material = cache.get(key);
  if (!material) cache.set(key, (material = new THREE.MeshStandardMaterial({ color, roughness, ...extra })));
  return material;
}
const metal = (color: number) => paint(color, 0.3, { metalness: 0.8 });
const glass = () => paint(0xe4f6ff, 0.05, { transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false });
const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

export function add(
  parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0,
) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = !material.transparent;
  parent.add(mesh);
  return mesh;
}
export const lathe = (points: [number, number][], segments = 32) =>
  new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segments);
export const cylinder = (top: number, bottom: number, height: number, segments = 28) =>
  new THREE.CylinderGeometry(top, bottom, height, segments);
export const ball = (radius: number) => new THREE.SphereGeometry(radius, 24, 18);

function canvasMaterial(draw: (ctx: CanvasRenderingContext2D) => void, width = 256, height = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.7 });
}

/** 文字の入った帯(袋や瓶のラベル) */
function band(parent: THREE.Object3D, text: string, color: number, radius: number, height: number, y: number) {
  // 巻いたときに文字が伸びないよう、筒の周と高さに合わせた横長の絵にする
  const width = Math.round((2 * Math.PI * radius * 128) / height);
  const material = canvasMaterial((ctx) => {
    ctx.fillStyle = hex(color);
    ctx.fillRect(0, 0, width, 128);
    ctx.fillStyle = '#fff7e6';
    ctx.fillRect(0, 10, width, 7);
    ctx.fillRect(0, 111, width, 7);
    ctx.font = 'bold 72px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // 正面と裏に1つずつ
    for (const x of [0.25, 0.75]) ctx.fillText(text, width * x, 66, width * 0.3);
  }, width, 128);
  add(parent, new THREE.CylinderGeometry(radius, radius, height, 32, 1, true), material, 0, y).rotation.y = -Math.PI / 2;
}

const BUILDERS = {
  flour(group: THREE.Group) {
    const cloth = paint(0xe8d5ad, 0.95);
    add(group, lathe([[0, -0.9], [0.62, -0.88], [0.8, -0.55], [0.76, 0], [0.55, 0.42], [0.3, 0.58], [0.45, 0.9], [0.4, 0.92]]), cloth);
    add(group, new THREE.TorusGeometry(0.32, 0.07, 10, 28), paint(0x9c5a2c), 0, 0.57).rotation.x = Math.PI / 2;
    add(group, ball(0.3), paint(0xfffaf0, 0.9), 0, 0.72).scale.y = 0.6; // のぞいている粉
    band(group, 'FLOUR', 0xb5522f, 0.805, 0.45, -0.3);
  },
  sugar(group: THREE.Group) {
    const cube = new RoundedBoxGeometry(0.75, 0.75, 0.75, 3, 0.09);
    const white = paint(0xfdfdfb, 0.45);
    for (const [x, y, z, turn] of [[-0.42, -0.5, 0.05, 0.2], [0.42, -0.5, -0.05, -0.15], [0, 0.26, 0, 0.6]]) {
      add(group, cube, white, x, y, z).rotation.y = turn;
    }
    for (let i = 0; i < 14; i++) {
      add(group, new THREE.OctahedronGeometry(0.06), paint(0xffffff, 0.1), Math.cos(i * 2.4) * 0.8, -0.85 + (i % 3) * 0.03, Math.sin(i * 2.4) * 0.55);
    }
  },
  egg(group: THREE.Group) {
    const shape = lathe([[0, -0.62], [0.33, -0.55], [0.5, -0.25], [0.47, 0.08], [0.33, 0.42], [0.17, 0.6], [0, 0.66]]);
    const straw = paint(0xc99a45, 0.9);
    for (let i = 0; i < 3; i++) {
      const ring = add(group, new THREE.TorusGeometry(0.72 - i * 0.05, 0.07, 8, 26), straw, 0, -0.78 + i * 0.07);
      ring.rotation.set(Math.PI / 2 + (i - 1) * 0.08, 0, i);
    }
    add(group, shape, paint(0xf6dcb4, 0.45), -0.27, -0.14, 0.05).rotation.z = 0.28;
    add(group, shape, paint(0xfbf0dc, 0.45), 0.34, -0.22, -0.1).rotation.z = -0.4;
  },
  butter(group: THREE.Group) {
    const butter = paint(0xffd95c, 0.35);
    add(group, new RoundedBoxGeometry(1.7, 0.75, 0.95, 3, 0.1), butter, -0.05, -0.2);
    add(group, new THREE.BoxGeometry(0.95, 0.79, 0.99), metal(0xd9dde2), -0.45, -0.2);
    add(group, new THREE.BoxGeometry(0.3, 0.8, 1), paint(0x2f6fb0), -0.45, -0.2);
    add(group, new RoundedBoxGeometry(0.2, 0.7, 0.9, 2, 0.05), butter, 1.05, -0.3).rotation.z = -0.35; // 切り分けた一切れ
    add(group, cylinder(0.95, 0.95, 0.08, 36), paint(0xf4f1ea, 0.3), 0.05, -0.64);
  },
  milk(group: THREE.Group) {
    add(group, lathe([[0, -0.9], [0.55, -0.88], [0.6, -0.75], [0.6, 0.1], [0.5, 0.35], [0.26, 0.55], [0.26, 0.82], [0.3, 0.86]]), paint(0xfdfcf7, 0.25));
    add(group, cylinder(0.31, 0.31, 0.14), paint(0x2e74c0, 0.4), 0, 0.92);
    band(group, 'MILK', 0x2e74c0, 0.61, 0.55, -0.32);
  },
  oil(group: THREE.Group) {
    add(group, lathe([[0, -0.86], [0.48, -0.84], [0.5, 0.05], [0.4, 0.22], [0, 0.22]]), paint(0xd9a514, 0.15));
    add(group, lathe([[0, -0.9], [0.52, -0.88], [0.55, 0.1], [0.45, 0.32], [0.18, 0.52], [0.18, 0.82], [0.22, 0.86]]), glass());
    add(group, cylinder(0.19, 0.15, 0.22), paint(0x9a6b3c, 0.9), 0, 0.94);
    band(group, 'OIL', 0x4f7a2a, 0.56, 0.42, -0.35);
  },
  lard(group: THREE.Group) {
    add(group, lathe([[0, -0.75], [0.68, -0.73], [0.8, 0.1], [0.85, 0.16]]), paint(0xb8ccd8, 0.35, { metalness: 0.5, side: THREE.DoubleSide }));
    add(group, cylinder(0.77, 0.77, 0.1), paint(0xfff6e2, 0.4), 0, 0.05);
    for (let i = 0; i < 3; i++) {
      add(group, new THREE.TorusGeometry(0.5 - i * 0.17, 0.14 - i * 0.02, 10, 28), paint(0xfffaf0, 0.4), 0, 0.14 + i * 0.16).rotation.x = Math.PI / 2;
    }
    add(group, new THREE.ConeGeometry(0.13, 0.3, 14), paint(0xfffaf0, 0.4), 0, 0.68);
    band(group, 'LARD', 0x6d4a8e, 0.79, 0.4, -0.3);
  },
  bean(group: THREE.Group) {
    // 木の器に盛った豆
    add(group, lathe([[0, -0.85], [0.5, -0.83], [0.85, -0.4], [0.95, -0.12], [0.86, -0.1], [0.72, -0.4]]), paint(0x8a5a2c, 0.6, { side: THREE.DoubleSide }));
    add(group, cylinder(0.76, 0.6, 0.2), paint(0x6e4420, 0.8), 0, -0.4);
    const shape = ball(0.17);
    for (let i = 0; i < 34; i++) {
      const radius = 0.72 * Math.sqrt(i / 34);
      const bean = add(group, shape, paint([0xf4e6c6, 0xc25b3a, 0xe8cfa0][i % 3], 0.3), Math.cos(i * 2.4) * radius, 0.02 - radius * 0.3 + (i % 3) * 0.05, Math.sin(i * 2.4) * radius);
      bean.scale.set(1.35, 0.75, 0.9);
      bean.rotation.set(i * 0.4, i * 1.3, i * 0.2);
    }
  },
  strawberry(group: THREE.Group) {
    const profile: [number, number][] = [[0, -0.9], [0.25, -0.75], [0.6, -0.3], [0.76, 0.15], [0.62, 0.5], [0.3, 0.62], [0, 0.58]];
    add(group, lathe(profile), paint(0xd9293a, 0.3));
    const seed = ball(0.045);
    for (let i = 0; i < 26; i++) {
      const y = -0.6 + (i % 5) * 0.23;
      const next = profile.findIndex((p) => p[1] > y);
      const [[x0, y0], [x1, y1]] = [profile[next - 1], profile[next]];
      const radius = x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
      add(group, seed, paint(0xffd766, 0.4), Math.cos(i * 2.4) * radius, y, Math.sin(i * 2.4) * radius);
    }
    const leaf = new THREE.ConeGeometry(0.17, 0.62, 8);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const mesh = add(group, leaf, paint(0x3f8f3a), Math.cos(angle) * 0.34, 0.66, Math.sin(angle) * 0.34);
      mesh.rotation.set(Math.sin(angle) * 1.35, 0, -Math.cos(angle) * 1.35);
      mesh.scale.z = 0.35;
    }
    add(group, cylinder(0.06, 0.08, 0.32), paint(0x3f8f3a), 0.04, 0.8).rotation.z = -0.3;
  },
  banana(group: THREE.Group) {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-1.05, 0.35, 0), new THREE.Vector3(0, -0.85, 0), new THREE.Vector3(1.05, 0.45, 0),
    );
    const geometry = new THREE.TubeGeometry(curve, 40, 0.33, 7);
    // 両端へ向かって細くする
    const { position } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const t = Math.floor(i / 8) / 40;
      const center = curve.getPointAt(t);
      const thin = 0.25 + 0.75 * Math.sin(Math.PI * (0.06 + t * 0.88)) ** 0.6;
      const point = new THREE.Vector3().fromBufferAttribute(position, i).sub(center).multiplyScalar(thin).add(center);
      position.setXYZ(i, point.x, point.y, point.z);
    }
    geometry.computeVertexNormals();
    for (const [z, y, turn] of [[0.22, -0.15, 0.18], [-0.25, -0.05, -0.2]]) {
      const banana = new THREE.Group();
      add(banana, geometry, paint(0xffd633, 0.45, { flatShading: true }));
      add(banana, cylinder(0.09, 0.12, 0.3, 8), paint(0x6b4a1e), 1.08, 0.5).rotation.z = -0.75;
      add(banana, ball(0.1), paint(0x4a3318), -1.05, 0.34);
      banana.position.set(0, y, z);
      banana.rotation.y = turn;
      group.add(banana);
    }
  },
  melon(group: THREE.Group) {
    const net = canvasMaterial((ctx) => {
      ctx.fillStyle = '#8fbf6a';
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = '#e6efc8';
      ctx.lineWidth = 3;
      for (let i = 0; i < 90; i++) {
        const x = (i * 97) % 256;
        const y = (i * 53) % 256;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + 18, y - 14 + (i % 5) * 7, x + 34, y + (i % 3) * 14 - 10);
        ctx.stroke();
      }
    });
    add(group, ball(0.85), net, 0, -0.08);
    add(group, cylinder(0.07, 0.09, 0.35, 10), paint(0x9a8a4a), 0, 0.88);
    add(group, cylinder(0.06, 0.06, 0.55, 10), paint(0x9a8a4a), 0, 1.05).rotation.z = Math.PI / 2;
  },
  honey(group: THREE.Group) {
    add(group, lathe([[0, -0.86], [0.62, -0.84], [0.68, -0.4], [0.62, 0.25], [0, 0.25]], 8), paint(0xe8960c, 0.12));
    add(group, lathe([[0, -0.9], [0.68, -0.88], [0.75, -0.4], [0.68, 0.28], [0.45, 0.45], [0.45, 0.55]], 8), glass());
    const cloth = canvasMaterial((ctx) => {
      for (let x = 0; x < 8; x++) {
        for (let y = 0; y < 8; y++) {
          ctx.fillStyle = (x + y) % 2 ? '#c8452f' : '#fff1e0';
          ctx.fillRect(x * 32, y * 32, 32, 32);
        }
      }
    });
    add(group, lathe([[0, 0.78], [0.45, 0.74], [0.52, 0.6], [0.66, 0.42]]), cloth).material.side = THREE.DoubleSide;
    add(group, new THREE.TorusGeometry(0.5, 0.04, 8, 28), paint(0x9c5a2c), 0, 0.6).rotation.x = Math.PI / 2;
    band(group, 'HONEY', 0x8a5a12, 0.73, 0.38, -0.35);
  },
  mix(group: THREE.Group) {
    add(group, lathe([[0, -0.8], [0.45, -0.78], [0.82, -0.3], [0.92, 0.05], [0.84, 0.08]]), paint(0xa86f3c, 0.6, { side: THREE.DoubleSide }));
    add(group, ball(0.8), paint(0xf3e3c0, 0.95), 0, -0.05).scale.y = 0.55;
    const crumb = new THREE.DodecahedronGeometry(0.13);
    for (let i = 0; i < 12; i++) {
      add(group, crumb, paint([0xd9a648, 0x8a5a2c, 0xfdf6e6][i % 3], 0.8), Math.cos(i * 2.4) * (0.15 + i * 0.04), 0.4 - i * 0.022, Math.sin(i * 2.4) * (0.15 + i * 0.04));
    }
  },
};

type FoodKind = keyof typeof BUILDERS | 'bag';

const MATCH: [RegExp, FoodKind, number][] = [
  [/dry ingredients/, 'mix', 0xf3e3c0], [/flour/, 'flour', 0xe8d5ad], [/sugar/, 'sugar', 0xfdfdfb],
  [/egg/, 'egg', 0xf6dcb4], [/butter/, 'butter', 0xffd95c], [/milk/, 'milk', 0xfdfcf7], [/oil/, 'oil', 0xd9a514],
  [/lard/, 'lard', 0xfff6e2], [/bean/, 'bean', 0xd9b98a], [/strawberr/, 'strawberry', 0xd9293a],
  [/banana/, 'banana', 0xffd633], [/melon/, 'melon', 0x8fbf6a], [/honey/, 'honey', 0xe8960c],
];
const BAG_COLORS = [0x2e86ab, 0x8e5ac8, 0x3bb273, 0xd1495b, 0xc08457];

const hash = (name: string) => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

function identify(name: string): { kind: FoodKind; color: number } {
  const found = MATCH.find(([pattern]) => pattern.test(name.toLowerCase()));
  return found ? { kind: found[1], color: found[2] } : { kind: 'bag', color: BAG_COLORS[hash(name) % BAG_COLORS.length] };
}

/** 材料の代表色。UI の色見本にも使う */
export const colorOf = (name: string) => hex(identify(name).color);

const prototypes = new Map<string, THREE.Group>();
function prototype(key: string, build: (group: THREE.Group) => void) {
  let group = prototypes.get(key);
  if (!group) {
    group = new THREE.Group();
    build(group);
    prototypes.set(key, group);
  }
  return group.clone();
}

function solid(name: string): THREE.Group {
  const { kind, color } = identify(name);
  if (kind !== 'bag') return prototype(kind, BUILDERS[kind]);
  // 知らない材料は、色つきの紙袋
  return prototype(`bag-${color}`, (group) => {
    const paper = paint(0xc79a63, 0.95);
    add(group, new RoundedBoxGeometry(1.25, 1.45, 0.85, 3, 0.1), paper, 0, -0.17);
    add(group, new THREE.BoxGeometry(1.15, 0.26, 0.35), paper, 0, 0.66);
    add(group, new THREE.BoxGeometry(1.29, 0.55, 0.89), paint(color), 0, -0.2);
    add(group, cylinder(0.2, 0.2, 0.05), paint(0xfdf6e6), 0, -0.2, 0.46).rotation.x = Math.PI / 2;
  });
}

/** 材料の形。液体は、その色のグラスに小さな実物を浮かべる */
export function createFood(name: string, liquid: boolean): THREE.Group {
  const { kind, color } = identify(name);
  // 瓶に入った物は、そのままの形で液体だと分かる
  if (!liquid || kind === 'milk' || kind === 'oil' || kind === 'honey') return solid(name);
  const glassful = prototype(`glass-${color}`, (group) => {
    const drink = paint(color, 0.1, { transparent: true, opacity: 0.88 });
    add(group, cylinder(0.72, 0.6, 1.2), drink, 0, -0.22);
    add(group, new THREE.TorusGeometry(0.66, 0.05, 8, 32), paint(0xffffff, 0.2), 0, 0.38).rotation.x = Math.PI / 2;
    add(group, new THREE.CylinderGeometry(0.85, 0.66, 1.75, 28, 1, true), glass(), 0, 0);
    add(group, cylinder(0.66, 0.66, 0.1), glass(), 0, -0.87);
    add(group, cylinder(0.05, 0.05, 1.9, 10), paint(0xc8452f, 0.4), 0.3, 0.35).rotation.z = -0.3;
  });
  const garnish = solid(name);
  garnish.scale.setScalar(0.38);
  garnish.position.set(-0.3, 0.68, 0);
  glassful.add(garnish);
  return glassful;
}
