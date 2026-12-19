import * as THREE from 'three';

export type Label = THREE.Sprite & { setText(text: string): void };

/** キャンバスに文字を描いて、常にカメラを向く板にする */
export function createLabel(text = '', options: { height?: number; color?: string; bg?: string } = {}): Label {
  const { height = 0.34, color = '#fdf6e6', bg = 'rgba(18,40,35,0.92)' } = options;
  const canvas = document.createElement('canvas');
  const material = new THREE.SpriteMaterial({ transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material) as unknown as Label;
  sprite.renderOrder = 10;
  let current: string | undefined;

  sprite.setText = (next: string) => {
    if (next === current) return;
    current = next;
    const ctx = canvas.getContext('2d')!;
    const font = 'bold 44px system-ui, sans-serif';
    ctx.font = font;
    canvas.width = Math.ceil(ctx.measureText(next).width) + 36;
    canvas.height = 68;
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(2, 2, canvas.width - 4, canvas.height - 4, 10);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#d9a648';
    ctx.stroke();
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(next, canvas.width / 2, canvas.height / 2 + 2);
    material.map?.dispose();
    material.map = new THREE.CanvasTexture(canvas);
    material.map.colorSpace = THREE.SRGBColorSpace;
    material.needsUpdate = true;
    sprite.scale.set((height * canvas.width) / canvas.height, height, 1);
    sprite.visible = next !== '';
  };
  sprite.setText(text);
  return sprite;
}

export function disposeLabel(label: Label) {
  label.material.map?.dispose();
  label.material.dispose();
}
