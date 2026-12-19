import gsap from 'gsap';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { COUNTER_TOP } from './bowl';
import { createLabel, type Label } from './label';
import { RecipeBook } from './recipeBook';

/** 調理台の中心X。0 = メイン、1 = 補助レシピ */
export const STATION_X = [0, 16];
/** 棚の位置(調理台の中心からの相対座標) */
export const SHELF = new THREE.Vector3(-2.6, 3.6, -7.9);
const WALL = -9;

const CAMERA = new THREE.Vector3(0.6, 5.4, 9.4);
const TARGET = new THREE.Vector3(0.4, 2, 0);
// 料理人モードは、歩ける範囲が見渡せるように高い位置から見下ろす
const COOK_CAMERA = new THREE.Vector3(0.4, 15.5, 16.5);
const COOK_TARGET = new THREE.Vector3(0.4, -1, 0.9);
/** レシピ本の置き場所(調理台の中心からの相対座標) */
const BOOK = new THREE.Vector3(0.4, COUNTER_TOP, 1.15);

export class Kitchen {
  readonly scene = new THREE.Scene();
  readonly stationTitles: Label[] = [];
  readonly book = new RecipeBook();
  private readonly camera = new THREE.PerspectiveCamera(46, 1, 0.1, 100);
  /** 実際に描画するカメラ。本を開くと this.camera から本の真上へ寄る */
  private readonly view = new THREE.PerspectiveCamera();
  private readonly renderer = new THREE.WebGLRenderer({ antialias: true });
  private readonly controls: OrbitControls;
  private station = 0;
  private inset = 0; // 左側がパネルで隠れている幅(px)
  private readonly resize: () => void;

  constructor(container: HTMLElement, onFrame: (delta: number) => void) {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    container.append(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x2b211c);
    this.scene.add(new THREE.HemisphereLight(0xfff3dd, 0x5a4030, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(6, 12, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -12, right: 24, top: 12, bottom: -12 });
    this.scene.add(sun);

    this.buildRoom();
    this.book.group.position.copy(BOOK);
    this.scene.add(this.book.group);
    this.camera.position.copy(CAMERA);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(TARGET);
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minDistance = 3;
    this.controls.maxDistance = 30;

    this.resize = () => {
      const { clientWidth: width, clientHeight: height } = container;
      this.renderer.setSize(width, height);
      this.camera.aspect = width / height;
      // 縦長の画面でも調理台が切れないようにする
      const aspect = (width - this.inset) / height;
      this.camera.fov = aspect < 1.4 ? Math.min(46 * (1.4 / aspect), 85) : 46;
      // パネルの分だけ、見える範囲の中心を右へずらす
      this.camera.setViewOffset(width, height, -this.inset / 2, 0, width, height);
    };
    addEventListener('resize', this.resize);
    this.resize();

    const timer = new THREE.Timer();
    this.renderer.setAnimationLoop((time) => {
      timer.update(time);
      onFrame(timer.getDelta());
      this.controls.enabled = !this.book.isOpen;
      this.controls.update();
      this.updateView();
      this.renderer.render(this.scene, this.view);
    });
    this.listenPointer();
  }

  private updateView() {
    this.camera.updateMatrixWorld();
    this.view.copy(this.camera);
    const t = this.book.progress;
    if (t === 0) return;
    // 見開きが画面に収まる距離(上下の操作パネルと字幕の分を空ける)
    const tan = Math.tan(THREE.MathUtils.degToRad(this.view.fov / 2));
    const { clientWidth, clientHeight } = this.renderer.domElement;
    const distance = Math.max(1.5 / 0.74, 2.3 / 0.94 / ((clientWidth - this.inset) / clientHeight)) / (2 * tan);
    const focus = this.book.group.position.clone().add(new THREE.Vector3(0, 0.95, 0));
    const position = focus.clone().add(new THREE.Vector3(0, 0.95, 0.31).normalize().multiplyScalar(distance));
    const rotation = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().lookAt(position, focus, this.view.up),
    );
    this.view.position.lerp(position, t);
    this.view.quaternion.slerp(rotation, t);
  }

  /** ドラッグ(視点の回転)と区別して、本へのクリックを拾う */
  private listenPointer() {
    const raycaster = new THREE.Raycaster();
    const canvas = this.renderer.domElement;
    const hit = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const pointer = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );
      this.view.updateMatrixWorld();
      raycaster.setFromCamera(pointer, this.view);
      return raycaster.intersectObject(this.book.group)[0];
    };
    let down = new THREE.Vector2();
    canvas.addEventListener('pointerdown', (event) => (down = new THREE.Vector2(event.clientX, event.clientY)));
    canvas.addEventListener('pointerup', (event) => {
      if (event.button !== 0 || down.distanceTo(new THREE.Vector2(event.clientX, event.clientY)) > 5) return;
      const found = hit(event);
      if (found) this.book.click(found.point);
      else this.book.close();
    });
    canvas.addEventListener('pointermove', (event) => (canvas.style.cursor = hit(event) ? 'pointer' : ''));
  }

  setInset(pixels: number) {
    // 画面が狭いときは、ずらさずに重ねる
    this.inset = pixels < innerWidth / 2 ? pixels : 0;
    this.resize();
  }

  private buildRoom() {
    const material = (color: number, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness });
    const box = (w: number, h: number, d: number, color: number, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material(color));
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      return mesh;
    };
    box(90, 0.2, 40, 0x7a5a40, 8, -3.1, 0); // 床
    box(90, 16, 0.3, 0xe8d8bd, 8, 4.5, WALL); // 壁
    for (let x = -36; x <= 52; x += 1.6) box(0.04, 6, 0.02, 0xd3bf9e, x, 2.6, WALL + 0.17); // タイルの目地

    STATION_X.forEach((x, index) => {
      box(10.5, 0.3, 4.2, index ? 0xb9c9b0 : 0xd9b38c, x, COUNTER_TOP - 0.15, 0);
      box(10, 3.7, 3.8, index ? 0x54705c : 0x8a5a3b, x, -1.15, 0);
      box(3.6, 0.12, 0.9, 0x8a5a3b, x + SHELF.x, SHELF.y - 0.45, SHELF.z - 0.5); // 棚
      for (let i = 0; i < 6; i++) {
        const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.55, 16), material([0xf2b134, 0xe4572e, 0x76b041][i % 3], 0.3));
        jar.position.set(x + SHELF.x - 1.4 + i * 0.56, SHELF.y - 0.12, SHELF.z - 0.6);
        this.scene.add(jar);
      }
      box(3.6, 0.04, 1.8, 0xb5573b, x + SHELF.x, -2.98, SHELF.z + 1.2); // 棚の前の敷物
      const title = createLabel('', { height: 0.46, bg: 'rgba(60,40,25,0.85)', color: '#fff6e5' });
      title.position.set(x + 0.6, 5.1, -2.8);
      this.scene.add(title);
      this.stationTitles.push(title);
    });
  }

  moveTo(station: number, duration = 0.8): gsap.core.Timeline {
    const shift = STATION_X[station] - STATION_X[this.station];
    this.station = station;
    const timeline = gsap.timeline();
    if (shift === 0) return timeline;
    const move = { duration, ease: 'power2.inOut', x: `+=${shift}` };
    return timeline
      .to(this.camera.position, move, 0)
      .to(this.controls.target, move, 0)
      .to(this.book.group.position, move, 0);
  }

  overview() {
    this.camera.position.copy(COOK_CAMERA);
    this.controls.target.copy(COOK_TARGET);
  }

  /** カメラの水平方向の向き。歩くキーを画面の上下左右に合わせる */
  get azimuth() {
    return this.controls.getAzimuthalAngle();
  }

  resetCamera() {
    this.station = 0;
    this.camera.position.copy(CAMERA);
    this.controls.target.copy(TARGET);
    this.book.group.position.copy(BOOK);
  }
}
