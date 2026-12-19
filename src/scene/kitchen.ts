import gsap from 'gsap';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { COUNTER_TOP } from './bowl';
import type { CookFigure } from './cook';
import { FollowCamera } from './follow';
import { Fridge } from './fridge';
import { createLabel, type Label } from './label';
import { RecipeBook } from './recipeBook';
import { tiles, wood } from './textures';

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
const BOOK = new THREE.Vector3(4.45, COUNTER_TOP, 1.25); // 台の右端

export class Kitchen {
  readonly scene = new THREE.Scene();
  readonly stationTitles: Label[] = [];
  readonly book = new RecipeBook();
  readonly fridge = new Fridge();
  private readonly camera = new THREE.PerspectiveCamera(46, 1, 0.1, 100);
  /** 実際に描画するカメラ。本を開くと this.camera から本の真上へ寄る */
  private readonly view = new THREE.PerspectiveCamera();
  private readonly renderer = new THREE.WebGLRenderer({ antialias: true });
  private readonly controls: OrbitControls;
  private station = 0;
  follow?: FollowCamera;
  private delta = 0;
  private reading = false; // レシピ本を開いている
  private inset = 0; // 左側がパネルで隠れている幅(px)
  private readonly resize: () => void;

  constructor(container: HTMLElement, onFrame: (delta: number) => void) {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    container.append(this.renderer.domElement);

    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.scene.background = new THREE.Color(0x231a14);
    // 金属や陶器に、部屋の映り込みを足す
    this.scene.environment = new THREE.PMREMGenerator(this.renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.35;
    this.scene.add(new THREE.HemisphereLight(0xfff0d6, 0x4a3426, 0.9));
    const sun = new THREE.DirectionalLight(0xffe4bd, 2.1);
    sun.position.set(6, 13, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 4;
    sun.shadow.bias = -0.0004;
    Object.assign(sun.shadow.camera, { left: -14, right: 26, top: 14, bottom: -14 });
    this.scene.add(sun);
    // 調理台の上だけを温かく照らす
    for (const x of STATION_X) {
      const lamp = new THREE.PointLight(0xffb45e, 14, 14, 1.8);
      lamp.position.set(x, 5.6, 1);
      this.scene.add(lamp);
    }

    this.buildRoom();
    this.scene.add(this.fridge.group);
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
      const inset = this.reading ? 0 : this.inset; // 本を読むときは画面全体を使う
      // 縦長の画面でも調理台が切れないようにする
      const aspect = (width - inset) / height;
      this.camera.fov = aspect < 1.4 ? Math.min(46 * (1.4 / aspect), 85) : 46;
      // パネルの分だけ、見える範囲の中心を右へずらす
      this.camera.setViewOffset(width, height, -inset / 2, 0, width, height);
    };
    addEventListener('resize', this.resize);
    this.resize();

    const timer = new THREE.Timer();
    this.renderer.setAnimationLoop((time) => {
      timer.update(time);
      this.delta = timer.getDelta();
      onFrame(this.delta);
      this.controls.enabled = !this.book.isOpen && !this.follow?.active;
      this.controls.update();
      if (this.reading !== this.book.isOpen) {
        this.reading = this.book.isOpen;
        document.body.classList.toggle('reading', this.reading); // 画面の表示を消す
        this.resize();
      }
      this.updateView();
      this.render();
    });
    this.listenPointer();
  }

  /** 本を読んでいる間は、名札・料理人・目印を消して描く */
  private render() {
    const hidden: THREE.Object3D[] = [];
    if (this.book.progress > 0.2) {
      this.scene.traverseVisible((object) => {
        if (object instanceof THREE.Sprite || object.userData.hideWhileReading) hidden.push(object);
      });
    }
    for (const object of hidden) object.visible = false;
    this.renderer.render(this.scene, this.view);
    for (const object of hidden) object.visible = true;
  }

  private updateView() {
    this.camera.updateMatrixWorld();
    this.view.copy(this.camera);
    // 補助レシピの台を映している間は、料理人を追わない
    if (this.station === 0) this.follow?.update(this.view, this.delta);
    const t = this.book.progress;
    if (t === 0) return;
    // 目線などの広い画角で開いても、本は同じ見え方にする
    this.view.fov = THREE.MathUtils.lerp(this.view.fov, this.camera.fov, t);
    this.view.updateProjectionMatrix();
    // 見開きが画面に収まる距離(上下の操作パネルと字幕の分を空ける)
    const tan = Math.tan(THREE.MathUtils.degToRad(this.view.fov / 2));
    const { clientWidth, clientHeight } = this.renderer.domElement;
    const distance = Math.max(1.5 / 0.74, 2.3 / 0.94 / (clientWidth / clientHeight)) / (2 * tan);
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
    canvas.addEventListener('pointermove', (event) => {
      if (event.buttons === 1 && this.follow?.active && !this.book.isOpen) this.follow.look(event.movementX, event.movementY);
    });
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
    const paint = (color: number, roughness = 0.8, metalness = 0) =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const textured = (map: THREE.Texture, roughness: number) => new THREE.MeshStandardMaterial({ map, roughness });
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      return mesh;
    };
    const box = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, radius = 0) =>
      add(radius ? new RoundedBoxGeometry(w, h, d, 3, radius) : new THREE.BoxGeometry(w, h, d), material, x, y, z);

    const brass = paint(0xd9a648, 0.3, 0.8);
    const steel = paint(0xb9c2c8, 0.3, 0.85);
    const dark = paint(0x4a2f1c, 0.7);
    const front = WALL + 0.16;

    box(90, 0.2, 40, textured(wood([24, 42, 33], 8, 9, 5), 0.6), 8, -3.1, 0); // 床
    box(90, 16, 0.3, paint(0xe9d3ae), 8, 4.5, WALL); // 壁
    box(90, 6.4, 0.1, textured(tiles(30, 2.2), 0.35), 8, 0.2, front); // 腰壁のタイル
    box(90, 0.22, 0.3, dark, 8, 3.5, front);

    // 手前と左右の壁。内側からだけ見える板なので、引いた視点の邪魔にならない
    for (const [width, x, z, turn] of [[48, 8, 14, Math.PI], [23, -16, 2.5, Math.PI / 2], [23, 32, 2.5, -Math.PI / 2]]) {
      const wall = add(new THREE.PlaneGeometry(width, 16), paint(0xe9d3ae), x, 4.5, z);
      wall.rotation.y = turn;
      const lower = add(new THREE.PlaneGeometry(width, 6.4), textured(tiles(width / 3, 2.2), 0.35), x, 0.2, z);
      lower.rotation.y = turn;
      lower.translateZ(0.02);
    }

    STATION_X.forEach((x, index) => {
      // 調理台: 木の天板、扉のついた収納、真鍮の取っ手
      const top = box(10.5, 0.34, 4.2, textured(wood(index ? [32, 28, 58] : [30, 36, 50], 7, 1, 1), 0.45), x, COUNTER_TOP - 0.17, 0, 0.09);
      top.castShadow = true;
      const body = paint(index ? 0x3f6350 : 0x22574b, 0.55);
      box(10, 3.66, 3.8, body, x, -1.17, 0, 0.08).castShadow = true;
      box(10.1, 0.3, 3.9, dark, x, -2.86, 0);
      for (let i = 0; i < 4; i++) {
        const doorX = x - 3.6 + i * 2.4;
        for (const side of [1, -1]) {
          box(2.1, 2.5, 0.08, body, doorX, -1.25, side * 1.93, 0.04);
          box(2.1, 0.5, 0.08, body, doorX, 0.34, side * 1.93, 0.04);
          box(0.7, 0.08, 0.08, brass, doorX, 0.34, side * 2.02, 0.03);
          box(0.08, 0.6, 0.08, brass, doorX + (i % 2 ? -0.8 : 0.8), -0.5, side * 2.02, 0.03);
        }
      }

      // 棚と、ふた付きの瓶
      const shelfX = x + SHELF.x;
      box(3.8, 0.14, 0.95, dark, shelfX, SHELF.y - 0.45, SHELF.z - 0.5, 0.04).castShadow = true;
      for (let i = 0; i < 6; i++) {
        const jx = shelfX - 1.4 + i * 0.56;
        add(new THREE.CylinderGeometry(0.2, 0.2, 0.5, 20), paint([0xe2a22e, 0xc8452f, 0x6a9a3c][i % 3], 0.18), jx, SHELF.y - 0.13, SHELF.z - 0.6).castShadow = true;
        add(new THREE.CylinderGeometry(0.21, 0.21, 0.09, 20), brass, jx, SHELF.y + 0.16, SHELF.z - 0.6);
      }
      box(3.6, 0.05, 1.8, paint(0x9c3a28, 0.95), shelfX, -2.98, SHELF.z + 1.2, 0.02); // 棚の前の敷物
      box(3, 0.06, 1.3, paint(0xd9a648, 0.95), shelfX, -2.975, SHELF.z + 1.2, 0.02);
      box(2.8, 0.07, 1.1, paint(0x9c3a28, 0.95), shelfX, -2.97, SHELF.z + 1.2, 0.02);

      // 奥の窓
      const windowX = x + 2.6;
      add(new THREE.PlaneGeometry(3.4, 2.6), new THREE.MeshBasicMaterial({ color: 0x9fd0e8 }), windowX, 5.6, front);
      for (const [w, h, dx, dy] of [[3.7, 0.18, 0, 1.35], [3.9, 0.26, 0, -1.38], [0.18, 2.8, -1.75, 0], [0.18, 2.8, 1.75, 0], [0.09, 2.6, 0, 0], [3.4, 0.09, 0, 0]]) {
        box(w, h, 0.22, dark, windowX + dx, 5.6 + dy, front + 0.08, 0.03);
      }

      // 吊り下げた鍋
      const rail = add(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 10), brass, x + 7, 5.4, front + 0.2);
      rail.rotation.z = Math.PI / 2;
      [0.55, 0.42, 0.5].forEach((radius, i) => {
        const px = x + 5.9 + i * 1.1;
        box(0.08, 0.8, 0.05, dark, px, 5, front + 0.2);
        const pan = add(new THREE.CylinderGeometry(radius, radius * 0.85, 0.2, 28), i === 1 ? brass : steel, px, 4.6 - radius, front + 0.22);
        pan.rotation.x = Math.PI / 2;
        pan.castShadow = true;
      });

      const title = createLabel('', { height: 0.46 });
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

  /** 料理人を追う視点を使えるようにする */
  watch(cook: CookFigure) {
    this.scene.add(cook.group);
    this.follow = new FollowCamera(cook, WALL);
  }

  overview() {
    this.follow?.reset();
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
