import * as THREE from 'three';
import type { Item, Kind } from '../chef/types';
import { createLabel, disposeLabel, type Label } from './label';

// 形と色は共通化して、材料が増えても負荷が上がりにくいようにする
const BOX = new THREE.BoxGeometry(1.6, 1.6, 1.6);
const BALL = new THREE.SphereGeometry(1, 24, 16);
const CUP = new THREE.CylinderGeometry(0.95, 0.75, 1.8, 20, 1, true);
const DRINK = new THREE.CylinderGeometry(0.86, 0.7, 1.4, 20);
const COLORS = [0xf2b134, 0xe4572e, 0x76b041, 0x8e5ac8, 0x2e86ab, 0xd1495b, 0xc08457, 0x3bb273];
const solids = COLORS.map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
const liquids = COLORS.map(
  (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.15, transparent: true, opacity: 0.85 }),
);
const GLASS = new THREE.MeshStandardMaterial({
  color: 0xdff4ff, transparent: true, opacity: 0.28, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false,
});

const hash = (name: string) => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** UI の色見本を、3D の材料と同じ色にする */
export const colorOf = (name: string) => `#${COLORS[hash(name) % COLORS.length].toString(16).padStart(6, '0')}`;

/** 値が大きいほど大きく(対数で縮尺) */
export const sizeOf = (value: number) => Math.min(0.16 + 0.07 * Math.log10(1 + Math.abs(value)), 0.38);

export function textOf(value: number, kind: Kind): string {
  if (kind === 'dry') return String(value);
  const printable = value >= 32 && value <= 0x10ffff;
  return printable ? `'${value === 32 ? '␣' : String.fromCodePoint(value)}' ${value}` : String(value);
}

export class IngredientView extends THREE.Group {
  readonly body = new THREE.Group();
  private readonly label: Label = createLabel();
  private kind?: Kind;
  private title = '';

  constructor(item: Pick<Item, 'name' | 'value' | 'kind'>) {
    super();
    this.add(this.body, this.label);
    this.update(item);
  }

  update({ name, value, kind }: Pick<Item, 'name' | 'value' | 'kind'>) {
    if (kind !== this.kind || name !== this.title) {
      this.kind = kind;
      this.title = name;
      this.body.clear();
      const index = hash(name) % COLORS.length;
      if (kind === 'liquid') {
        this.body.add(new THREE.Mesh(DRINK, liquids[index]), new THREE.Mesh(CUP, GLASS));
      } else {
        const mesh = new THREE.Mesh(hash(name) % 2 ? BOX : BALL, solids[index]);
        mesh.castShadow = true;
        this.body.add(mesh);
      }
    }
    const size = sizeOf(value);
    this.body.scale.setScalar(size);
    this.label.setText(`${name}  ${textOf(value, kind)}`);
    this.label.position.set(size + 0.15 + this.label.scale.x / 2, 0, 0.1);
  }

  hideLabel() {
    this.label.visible = false;
  }

  dispose() {
    this.removeFromParent();
    disposeLabel(this.label);
  }
}
