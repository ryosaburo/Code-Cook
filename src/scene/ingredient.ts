import * as THREE from 'three';
import type { Item, Kind } from '../chef/types';
import { createFood } from './foods';
import { createLabel, disposeLabel, type Label } from './label';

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
      this.body.add(createFood(name, kind === 'liquid'));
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
