// 完成品の料理。レシピ名で形を選ぶ(原点は皿の底)
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { add, ball, createFood, cylinder, lathe, paint } from './foods';

const cream = () => paint(0xfffaf0, 0.45);
const torus = (radius: number, tube: number) => new THREE.TorusGeometry(radius, tube, 12, 36);

/** 横に寝かせた輪 */
function ring(group: THREE.Object3D, radius: number, tube: number, material: THREE.Material, y: number) {
  add(group, torus(radius, tube), material, 0, y).rotation.x = Math.PI / 2;
}

/** 絞ったクリーム */
function swirl(group: THREE.Object3D, x: number, y: number, z: number, size = 1) {
  for (let i = 0; i < 3; i++) {
    const layer = add(group, torus((0.13 - i * 0.04) * size, (0.07 - i * 0.012) * size), cream(), x, y + i * 0.08 * size, z);
    layer.rotation.x = Math.PI / 2;
  }
  add(group, new THREE.ConeGeometry(0.05 * size, 0.13 * size, 12), cream(), x, y + 0.27 * size, z);
}

function fruit(group: THREE.Object3D, name: string, scale: number, x: number, y: number, z: number) {
  const food = createFood(name, false);
  food.scale.setScalar(scale);
  food.position.set(x, y, z);
  group.add(food);
}

/** 縁から垂れるソース */
function drips(group: THREE.Object3D, material: THREE.Material, radius: number, y: number) {
  for (let i = 0; i < 11; i++) {
    const angle = (i / 11) * Math.PI * 2;
    const length = 0.06 + (i % 3) * 0.06;
    add(group, new THREE.CapsuleGeometry(0.045, length, 6, 10), material, Math.cos(angle) * radius, y - length / 2, Math.sin(angle) * radius);
  }
}

const DISHES: [RegExp, (group: THREE.Group) => void][] = [
  [/(?<!pan)cake/i, (g) => {
    const chocolate = paint(0x5a2f1d, 0.7);
    const glaze = paint(0x35180e, 0.15);
    add(g, cylinder(0.72, 0.72, 0.05, 40), paint(0xf6f1e6, 0.3), 0, 0.03);
    add(g, cylinder(0.56, 0.58, 0.46, 40), chocolate, 0, 0.29);
    ring(g, 0.565, 0.025, cream(), 0.27);
    add(g, cylinder(0.575, 0.575, 0.09, 40), glaze, 0, 0.55);
    drips(g, glaze, 0.56, 0.55);
    for (let i = 0; i < 6; i++) swirl(g, Math.cos(i * 1.047) * 0.4, 0.62, Math.sin(i * 1.047) * 0.4, 0.6);
    fruit(g, 'strawberry', 0.24, 0, 0.82, 0);
  }],
  [/financier/i, (g) => {
    const bar = new RoundedBoxGeometry(0.85, 0.24, 0.4, 3, 0.1);
    const gold = paint(0xd99b3c, 0.5);
    const brown = paint(0x9c5a22, 0.55);
    for (const [x, y, z, turn] of [[-0.4, 0.13, 0.26, 0.15], [0.42, 0.13, -0.05, -0.3], [-0.3, 0.13, -0.3, -0.1], [0, 0.38, 0, 0.5]]) {
      add(g, bar, brown, x, y, z).rotation.y = turn;
      const top = add(g, bar, gold, x, y + 0.04, z);
      top.rotation.y = turn;
      top.scale.set(0.9, 0.9, 0.85);
    }
  }],
  [/souffl/i, (g) => {
    const white = paint(0xf7f4ec, 0.2);
    add(g, cylinder(0.55, 0.48, 0.5, 40), white, 0, 0.26);
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2;
      add(g, cylinder(0.025, 0.022, 0.42, 8), white, Math.cos(angle) * 0.52, 0.24, Math.sin(angle) * 0.52);
    }
    ring(g, 0.55, 0.035, white, 0.51);
    add(g, cylinder(0.5, 0.5, 0.2, 40), paint(0xf2c14e, 0.65), 0, 0.58);
    add(g, ball(0.52), paint(0xd98a2b, 0.6), 0, 0.66).scale.y = 0.6;
    for (let i = 0; i < 30; i++) {
      const radius = 0.34 * Math.sqrt(i / 30);
      const y = 0.66 + 0.312 * Math.sqrt(1 - (radius / 0.52) ** 2);
      add(g, ball(0.015), cream(), Math.cos(i * 2.4) * radius, y, Math.sin(i * 2.4) * radius);
    }
  }],
  [/pudding/i, (g) => {
    const caramel = paint(0x8a3f0c, 0.12);
    add(g, lathe([[0, 0], [0.82, 0.02], [0.9, 0.1], [0.86, 0.11], [0.78, 0.05], [0, 0.05]], 40), paint(0xdfeaf2, 0.15), 0, 0);
    add(g, cylinder(0.42, 0.6, 0.66, 40), paint(0xf8d36a, 0.3), 0, 0.38);
    add(g, cylinder(0.43, 0.44, 0.1, 40), caramel, 0, 0.74);
    drips(g, caramel, 0.43, 0.74);
    ring(g, 0.66, 0.035, caramel, 0.07);
    swirl(g, 0, 0.82, 0, 1.1);
    add(g, ball(0.11), paint(0xc81e32, 0.15), 0, 1.17);
    add(g, cylinder(0.012, 0.012, 0.24, 6), paint(0x4f7a2a), 0.05, 1.34).rotation.z = -0.4;
  }],
  [/pancake/i, (g) => {
    const honey = paint(0xe8960c, 0.1);
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * 0.04;
      add(g, cylinder(0.66, 0.66, 0.13, 40), paint(0xf0c060, 0.7), x, 0.09 + i * 0.2);
      ring(g, 0.66, 0.065, paint(0xf0c060, 0.7), 0.09 + i * 0.2);
      add(g, cylinder(0.6, 0.6, 0.02, 40), paint(0xbd7426, 0.55), x, 0.165 + i * 0.2);
    }
    add(g, cylinder(0.46, 0.46, 0.03, 40), honey, 0.04, 0.59);
    for (let i = 0; i < 5; i++) add(g, new THREE.CapsuleGeometry(0.05, 0.14 + (i % 2) * 0.18, 6, 10), honey, Math.cos(i * 1.3) * 0.7, 0.45 - (i % 2) * 0.08, Math.sin(i * 1.3) * 0.7);
    add(g, new RoundedBoxGeometry(0.24, 0.11, 0.24, 3, 0.03), paint(0xffe27a, 0.3), 0.04, 0.66).rotation.y = 0.5;
  }],
  [/parfait/i, (g) => {
    const glass = paint(0xe4f6ff, 0.05, { transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false });
    add(g, cylinder(0.3, 0.34, 0.05), glass, 0, 0.03);
    add(g, cylinder(0.06, 0.06, 0.32), glass, 0, 0.2);
    const layers: [number, number][] = [[0xc81e32, 0.17], [0xfff3dc, 0.22], [0xd99b3c, 0.27], [0x6a3a22, 0.31], [0xffc2cc, 0.35]];
    layers.forEach(([color, radius], i) => add(g, cylinder(radius + 0.035, radius, 0.18), paint(color, 0.5), 0, 0.45 + i * 0.18));
    add(g, lathe([[0, 0.34], [0.18, 0.36], [0.42, 1.3], [0.46, 1.4]]), glass, 0, 0);
    swirl(g, 0, 1.33, 0, 1.9);
    fruit(g, 'strawberry', 0.24, 0.24, 1.55, 0.1);
    add(g, cylinder(0.045, 0.045, 0.8, 10), paint(0xd99b3c, 0.6), -0.24, 1.6).rotation.z = 0.4;
    fruit(g, 'banana', 0.2, -0.05, 1.45, 0.34);
  }],
  [/omelette/i, omelette],
  [/mystery/i, mystery],
  [/cookie/i, (g) => {
    const dough = paint(0xd9a45c, 0.85);
    const chip = paint(0x3d1f10, 0.4);
    for (const [x, y, z, tilt] of [[-0.45, 0.08, 0.18, 0], [0.45, 0.08, 0.15, 0], [0, 0.08, -0.28, 0], [-0.1, 0.24, 0, 0.12], [0.08, 0.4, -0.02, -0.15]]) {
      const cookie = new THREE.Group();
      add(cookie, cylinder(0.34, 0.36, 0.12), dough);
      ring(cookie, 0.34, 0.055, dough, 0);
      for (let i = 0; i < 7; i++) add(cookie, ball(0.05), chip, Math.cos(i * 2.4) * (0.06 + i * 0.035), 0.06, Math.sin(i * 2.4) * (0.06 + i * 0.035));
      cookie.position.set(x, y, z);
      cookie.rotation.z = tilt;
      g.add(cookie);
    }
  }],
];

/** 名前の分からないレシピは、オムライス */
function omelette(g: THREE.Group) {
  add(g, cylinder(0.85, 0.75, 0.07, 40), paint(0xf6f1e6, 0.25), 0, 0.04);
  const egg = add(g, ball(0.5), paint(0xffd23f, 0.35), 0, 0.27);
  egg.scale.set(1.35, 0.62, 0.9);
  const points = Array.from({ length: 9 }, (_, i) => {
    const x = -0.44 + i * 0.11;
    const z = i % 2 ? 0.13 : -0.13;
    const y = 0.27 + 0.31 * Math.sqrt(Math.max(1 - (x / 0.675) ** 2 - (z / 0.45) ** 2, 0));
    return new THREE.Vector3(x, y + 0.02, z);
  });
  add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 64, 0.035, 8), paint(0xc8281e, 0.2));
  for (let i = 0; i < 5; i++) add(g, ball(0.07), paint(0x3f8f3a, 0.8), 0.6 + Math.cos(i * 2.4) * 0.08, 0.14, 0.32 + Math.sin(i * 2.4) * 0.08);
}

/** どの料理にもならなかった組み合わせ */
function mystery(g: THREE.Group) {
  add(g, cylinder(0.85, 0.75, 0.07, 40), paint(0xf6f1e6, 0.25), 0, 0.04);
  const goo = paint(0x6b4a7a, 0.35);
  add(g, ball(0.45), goo, 0, 0.26).scale.set(1.2, 0.65, 1);
  for (let i = 0; i < 6; i++) add(g, ball(0.17), goo, Math.cos(i * 1.1) * 0.42, 0.18, Math.sin(i * 1.1) * 0.32);
  for (let i = 0; i < 5; i++) add(g, ball(0.06 + (i % 2) * 0.03), paint(0x8fd14f, 0.2), Math.cos(i * 2.4) * 0.22, 0.55 + (i % 3) * 0.04, Math.sin(i * 2.4) * 0.18);
  add(g, cylinder(0.035, 0.035, 0.6, 8), paint(0x3a2a20, 0.8), 0.18, 0.72).rotation.z = -0.5;
}

export function createDish(title: string): THREE.Group {
  const group = new THREE.Group();
  // 料理人の名前に料理名が入っていても、末尾の料理名を優先する
  const match = DISHES.find(([pattern]) => new RegExp(`(?:${pattern.source})[a-z]*$`, 'i').test(title))
    ?? DISHES.find(([pattern]) => pattern.test(title));
  (match?.[1] ?? omelette)(group);
  return group;
}

/** 皿の内側(幅と奥行き)に収まる倍率。大きくしすぎない */
export function fitScale(dish: THREE.Object3D, width: number, depth: number): number {
  const box = new THREE.Box3().setFromObject(dish);
  // 中心(原点)からいちばん遠い端で比べる
  const half = (axis: 'x' | 'z') => Math.max(Math.abs(box.min[axis]), Math.abs(box.max[axis]));
  return Math.min(1.3, width / 2 / half('x'), depth / 2 / half('z'));
}

const images = new Map<string, string>();
let studio: { renderer: THREE.WebGLRenderer; environment: THREE.Texture } | undefined;

/** 結果画面に載せる、料理の絵 */
export function dishImage(title: string): HTMLImageElement {
  let url = images.get(title);
  if (!url) {
    if (!studio) {
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setSize(480, 360);
      renderer.toneMapping = THREE.NeutralToneMapping;
      const environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
      studio = { renderer, environment };
    }
    const scene = new THREE.Scene();
    scene.environment = studio.environment;
    scene.environmentIntensity = 0.35;
    scene.add(new THREE.HemisphereLight(0xfff0d6, 0x4a3426, 0.9));
    const sun = new THREE.DirectionalLight(0xffe4bd, 2.1);
    sun.position.set(4, 8, 6);
    const dish = createDish(title);
    scene.add(sun, dish);
    // 料理の大きさに合わせて、全体が入る位置から撮る
    const sphere = new THREE.Box3().setFromObject(dish).getBoundingSphere(new THREE.Sphere());
    const camera = new THREE.PerspectiveCamera(28, 4 / 3, 0.1, 50);
    const distance = (sphere.radius * 0.95) / Math.sin(THREE.MathUtils.degToRad(14));
    camera.position.copy(sphere.center).add(new THREE.Vector3(0, 0.6, 1).normalize().multiplyScalar(distance));
    camera.lookAt(sphere.center);
    studio.renderer.render(scene, camera);
    url = studio.renderer.domElement.toDataURL();
    images.set(title, url);
  }
  return Object.assign(new Image(), { src: url, alt: `${title} の完成品`, className: 'dish-image' });
}
