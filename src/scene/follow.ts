// 料理人を追いかける視点
import * as THREE from 'three';
import type { CookFigure } from './cook';

export type ViewMode = 'back' | 'eye' | 'top';
export const VIEW_LABELS: Record<ViewMode, string> = { back: '後ろから', eye: 'コックの目線', top: '全体' };
export const nextView = (mode: ViewMode): ViewMode => (mode === 'back' ? 'eye' : mode === 'eye' ? 'top' : 'back');

const EYE = 2.75; // 目の高さ
const PITCH_LIMIT = [-1.45, 1.2]; // ほぼ真下から天井近くまで
const TILT_LIMIT = 1.5;
/** 全体の視点で、カメラを動かさずに見える範囲 */
const OVERVIEW = { minX: -7, maxX: 8, minZ: -6, maxZ: 5 };

export type LookSettings = { vertical: number; horizontal: number; invert: boolean };
export const DEFAULT_LOOK: LookSettings = { vertical: 1, horizontal: 1, invert: false };

export class FollowCamera {
  mode: ViewMode = 'back';
  /** ドラッグで見回すときの感度(1 が標準) */
  settings: LookSettings = { ...DEFAULT_LOOK };
  /** ドラッグで足した見上げ・見下ろし */
  private tilt = 0;
  private pitch = -0.4;
  private readonly position = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private snap = true;
  private readonly pan = new THREE.Vector3();

  constructor(private readonly cook: CookFigure, private readonly wall: number) {}

  /** 料理人を追う視点になっているか */
  get active() {
    return this.mode !== 'top' && this.cook.group.visible;
  }

  look(dx: number, dy: number) {
    const { vertical, horizontal, invert } = this.settings;
    this.cook.group.rotation.y -= dx * 0.005 * horizontal;
    this.tilt = THREE.MathUtils.clamp(this.tilt - dy * 0.004 * vertical * (invert ? -1 : 1), -TILT_LIMIT, TILT_LIMIT);
  }

  /** 次の update では、なめらかに動かさずにその場へ移る */
  reset() {
    this.tilt = 0;
    this.snap = true;
  }

  update(camera: THREE.PerspectiveCamera, delta: number) {
    this.cook.setFirstPerson(this.active && this.mode === 'eye');
    if (!this.active) {
      this.followOverview(camera, delta);
      this.snap = true;
      return;
    }
    const { position, rotation } = this.cook.group;
    const forward = new THREE.Vector3(Math.sin(rotation.y), 0, Math.cos(rotation.y));
    const ease = this.snap ? 1 : 1 - Math.exp(-delta * 10);

    if (this.mode === 'eye') {
      // 棚の近くでは正面を、それ以外では手元と台の上を見る
      const base = position.z < -5.2 ? -0.05 : -0.5;
      this.pitch += (base - this.pitch) * ease;
      const pitch = THREE.MathUtils.clamp(this.pitch + this.tilt, PITCH_LIMIT[0], PITCH_LIMIT[1]);
      this.position.set(position.x, EYE, position.z).addScaledVector(forward, 0.25);
      this.target.copy(forward).multiplyScalar(Math.cos(pitch)).setY(Math.sin(pitch)).add(this.position);
      camera.position.copy(this.position);
      camera.fov = 70;
    } else {
      const wanted = new THREE.Vector3(position.x, 6.2, position.z).addScaledVector(forward, -5.2);
      wanted.z = Math.max(wanted.z, this.wall + 0.8); // 壁の向こうへ出ない
      this.position.lerp(wanted, ease);
      this.target.lerp(new THREE.Vector3(position.x, 1.4 + this.tilt * 4, position.z).addScaledVector(forward, 2.2), ease);
      camera.position.copy(this.position);
      camera.fov = 58;
    }
    camera.lookAt(this.target);
    camera.updateProjectionMatrix();
    this.snap = false;
  }

  /** 全体の視点では、料理人が端へ行った分だけカメラを平行にずらす */
  private followOverview(camera: THREE.PerspectiveCamera, delta: number) {
    if (!this.cook.group.visible) return void this.pan.set(0, 0, 0);
    const { x, z } = this.cook.position;
    const wanted = new THREE.Vector3(
      x - THREE.MathUtils.clamp(x, OVERVIEW.minX, OVERVIEW.maxX),
      0,
      z - THREE.MathUtils.clamp(z, OVERVIEW.minZ, OVERVIEW.maxZ),
    );
    this.pan.lerp(wanted, this.snap ? 1 : 1 - Math.exp(-delta * 8));
    camera.position.add(this.pan);
  }
}
