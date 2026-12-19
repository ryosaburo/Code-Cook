// 画像ファイルを使わず、キャンバスに描いて作る質感
import * as THREE from 'three';

/** 毎回同じ模様になる乱数 */
function seeded(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

function make(size: number, repeatX: number, repeatY: number, draw: (ctx: CanvasRenderingContext2D, random: () => number) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d')!, seeded(20261219));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 8;
  return texture;
}

/** 板を並べた木目。rows は板の枚数 */
export function wood(base: [number, number, number], rows: number, repeatX: number, repeatY: number) {
  const [h, s, l] = base;
  return make(512, repeatX, repeatY, (ctx, random) => {
    const height = 512 / rows;
    for (let row = 0; row < rows; row++) {
      ctx.fillStyle = `hsl(${h} ${s}% ${l + (random() - 0.5) * 9}%)`;
      ctx.fillRect(0, row * height, 512, height);
      for (let i = 0; i < 26; i++) {
        ctx.fillStyle = `hsla(${h} ${s}% ${l - 16}% / ${0.08 + random() * 0.14})`;
        ctx.fillRect(random() * 512, row * height + random() * height, 40 + random() * 220, 1 + random() * 2);
      }
      ctx.fillStyle = 'rgba(40,20,5,0.45)';
      ctx.fillRect(0, row * height, 512, 2);
      ctx.fillRect(random() * 512, row * height, 2, height);
    }
  });
}

/** 目地のある、少しずつ色の違うタイル */
export function tiles(repeatX: number, repeatY: number) {
  return make(512, repeatX, repeatY, (ctx, random) => {
    ctx.fillStyle = '#a89c86';
    ctx.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 8; row++) {
      for (let col = -1; col < 4; col++) {
        const x = col * 128 + (row % 2) * 64;
        ctx.fillStyle = `hsl(${162 + random() * 8} 22% ${56 + random() * 7}%)`;
        ctx.fillRect(x + 3, row * 64 + 3, 122, 58);
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(x + 8, row * 64 + 7, 112, 6);
      }
    }
  });
}
