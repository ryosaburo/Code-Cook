import gsap from 'gsap';
import * as THREE from 'three';
import { annotate, split, type Annotation, type Style } from '../chef/annotate';
import { paginate, type Row } from './pages';

const W = 1.1; // 1ページの幅
const H = 1.5; // 奥行き
const CANVAS = { width: 770, height: 1050 };
const COLUMNS = 36;
const ROWS = 21;
const LINE = 44;
const NOTE_COLUMNS = 44; // 説明は文字が小さいので多く入る
/** 紙の上での色 */
const INK: Record<Style, string> = {
  title: '#7b2d26', heading: '#7b2d26', move: '#1f5f99', calc: '#b0360f',
  shuffle: '#6d3a9c', loop: '#1c7a4a', serve: '#8a5a00', ingredient: '#8c2f5e',
};

const LEATHER = new THREE.MeshStandardMaterial({ color: 0x7b2d26, roughness: 0.6 });
const PAPER = new THREE.MeshStandardMaterial({ color: 0xf6ecd4, roughness: 0.9 });

function canvasTexture(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { ctx: canvas.getContext('2d')!, texture };
}

/** 上を向いた長方形の面 */
function face(width: number, depth: number, material: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

/** 調理台に置くレシピ本。原点は背表紙の下 */
export class RecipeBook {
  /** 調理台上の置き場所(補助レシピへ移るときはこのグループが動く) */
  readonly group = new THREE.Group();
  /** 0 = 閉じて置いてある、1 = 開いて読んでいる */
  progress = 0;
  isOpen = false;

  private readonly body = new THREE.Group();
  private readonly cover = new THREE.Group(); // 背表紙を軸に開く表紙
  private readonly leaf = new THREE.Group(); // めくれるページ
  private readonly left = canvasTexture(CANVAS.width, CANVAS.height);
  private readonly right = canvasTexture(CANVAS.width, CANVAS.height);
  private readonly front = canvasTexture(512, 700);
  private readonly pageFaces: THREE.Mesh[];
  private pages: Row[][] = [];
  private annotations: Annotation[] = [];
  private spread = 0;
  private line = 0;
  private error = false;

  constructor() {
    const box = (w: number, h: number, material: THREE.Material, x: number, y: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, H), material);
      mesh.position.set(x, y, 0);
      mesh.castShadow = true;
      return mesh;
    };
    // 開いたページは、ほかの名札より手前に描く
    const pageMaterial = (map: THREE.Texture) =>
      new THREE.MeshBasicMaterial({ map, transparent: true, depthTest: false, toneMapped: false });
    const page = (map: THREE.Texture, x: number, y: number) => {
      const mesh = face(W - 0.02, H - 0.04, pageMaterial(map));
      mesh.position.set(x, y, 0);
      mesh.renderOrder = 20;
      return mesh;
    };

    const rightPage = page(this.right.texture, W / 2, 0.124);
    this.body.add(box(W + 0.05, 0.04, LEATHER, W / 2, 0.02), box(W - 0.02, 0.08, PAPER, W / 2, 0.08), rightPage);

    // 表紙は閉じているときに上へ重なり、開くと左側に倒れる
    this.cover.position.y = 0.12;
    const title = face(W, H, new THREE.MeshBasicMaterial({ map: this.front.texture, toneMapped: false }));
    title.position.set(W / 2, 0.042, 0);
    const leftPage = page(this.left.texture, W / 2, -0.004);
    leftPage.rotation.set(Math.PI / 2, 0, Math.PI); // 裏返したときに正しく読める向き
    this.cover.add(box(W + 0.05, 0.04, LEATHER, W / 2, 0.02), title, leftPage);

    const sheet = face(W - 0.02, H - 0.04, new THREE.MeshBasicMaterial({
      color: 0xfdf6e3, side: THREE.DoubleSide, transparent: true, depthTest: false, toneMapped: false,
    }));
    sheet.position.x = W / 2;
    sheet.renderOrder = 21;
    this.leaf.add(sheet);
    this.leaf.position.y = 0.13;
    this.leaf.visible = false;

    this.pageFaces = [leftPage, rightPage];
    this.body.add(this.cover, this.leaf);
    this.group.add(this.body);
    this.apply();
  }

  load(source: string, title: string, notes = true) {
    this.annotations = annotate(source);
    this.pages = paginate(source, COLUMNS, ROWS, this.annotations.map((a) => (notes ? a.note : undefined)), NOTE_COLUMNS);
    this.spread = 0;
    this.line = 0;
    this.error = false;
    this.drawCover(title);
    this.draw();
  }

  /** 実行中の行を目立たせて、その見開きまでめくる */
  highlight(line: number, error = false) {
    this.line = line;
    this.error = error;
    const page = this.pages.findIndex((rows) => rows.some((row) => row.no === line));
    const spread = page < 0 ? this.spread : Math.floor(page / 2);
    if (spread === this.spread) this.draw();
    else this.turnTo(spread);
  }

  open() {
    this.setOpen(true);
  }

  close() {
    this.setOpen(false);
  }

  toggle() {
    this.setOpen(!this.isOpen);
  }

  /** クリックされた場所に応じて開く・めくる */
  click(point: THREE.Vector3) {
    if (!this.isOpen) return this.open();
    const x = this.body.worldToLocal(point.clone()).x;
    this.turnTo(this.spread + (x < 0 ? -1 : 1));
  }

  private setOpen(open: boolean) {
    this.isOpen = open;
    gsap.to(this, {
      progress: open ? 1 : 0, duration: 0.9, ease: 'power2.inOut', overwrite: true, onUpdate: () => this.apply(),
    });
  }

  private apply() {
    const t = this.progress;
    this.body.position.set((-W / 2) * (1 - t), 0.9 * t, 0); // 開くと少し浮かせて中央に
    this.cover.rotation.z = Math.PI * t;
    this.cover.position.y = 0.12 - 0.075 * t;
    this.body.rotation.y = 0.22 * (1 - t);
    for (const mesh of this.pageFaces) mesh.visible = t > 0.6;
  }

  private turnTo(spread: number) {
    const last = Math.max(Math.ceil(this.pages.length / 2) - 1, 0);
    const next = THREE.MathUtils.clamp(spread, 0, last);
    if (next === this.spread) return;
    const forward = next > this.spread;
    this.spread = next;
    this.draw();
    if (!this.isOpen) return;
    this.leaf.visible = true;
    gsap.fromTo(
      this.leaf.rotation,
      { z: forward ? 0 : Math.PI },
      { z: forward ? Math.PI : 0, duration: 0.35, overwrite: true, onComplete: () => void (this.leaf.visible = false) },
    );
  }

  private drawCover(title: string) {
    const { ctx, texture } = this.front;
    ctx.fillStyle = '#7b2d26';
    ctx.fillRect(0, 0, 512, 700);
    ctx.strokeStyle = '#e8c372';
    ctx.lineWidth = 8;
    ctx.strokeRect(34, 34, 444, 632);
    ctx.fillStyle = '#f7e3b0';
    ctx.textAlign = 'center';
    ctx.font = 'bold 84px Georgia, serif';
    ctx.fillText('RECIPE', 256, 240);
    ctx.font = '36px Georgia, serif';
    paginate(title, 20, 4)[0]?.forEach((row, i) => ctx.fillText(row.text, 256, 360 + i * 48));
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText('クリックで開く', 256, 610);
    texture.needsUpdate = true;
  }

  private draw() {
    const total = Math.max(this.pages.length, 1);
    [this.left, this.right].forEach(({ ctx, texture }, side) => {
      const number = this.spread * 2 + side;
      const rows = this.pages[number] ?? [];
      ctx.fillStyle = '#fbf3dd';
      ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
      // 綴じ目の影
      const shade = ctx.createLinearGradient(side ? 0 : CANVAS.width, 0, side ? 70 : CANVAS.width - 70, 0);
      shade.addColorStop(0, 'rgba(90,60,30,0.28)');
      shade.addColorStop(1, 'rgba(90,60,30,0)');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);

      ctx.textBaseline = 'middle';
      rows.forEach((row, i) => {
        const y = 60 + i * LINE;
        const current = row.no === this.line;
        if (current) {
          ctx.fillStyle = this.error ? '#c0392b' : '#f2b134';
          ctx.fillRect(24, y - LINE / 2, CANVAS.width - 48, LINE);
        }
        const plain = current && this.error ? '#fff' : '#3b2a1a';
        ctx.textAlign = 'left';
        if (row.note) {
          ctx.fillStyle = current ? plain : '#6b523a';
          ctx.font = '25px system-ui, sans-serif';
          ctx.fillText(row.text, 108, y - 4);
          return;
        }
        ctx.fillStyle = plain;
        ctx.font = '22px ui-monospace, Menlo, monospace';
        ctx.textAlign = 'right';
        ctx.globalAlpha = 0.45;
        if (row.first) ctx.fillText(String(row.no), 70, y);
        ctx.globalAlpha = 1;
        ctx.textAlign = 'left';
        let x = 86;
        for (const part of split(row.text, this.annotations[row.no - 1]?.spans ?? [], row.start)) {
          ctx.font = `${part.style && part.style !== 'ingredient' ? 'bold ' : ''}30px ui-monospace, Menlo, monospace`;
          // 目立たせている行は、読みやすさを優先して1色にする
          ctx.fillStyle = current || !part.style ? plain : INK[part.style];
          ctx.fillText(part.text, x, y);
          x += ctx.measureText(part.text).width;
        }
      });

      ctx.fillStyle = '#9a7b55';
      ctx.font = '26px Georgia, serif';
      ctx.textAlign = 'center';
      if (number < total) ctx.fillText(`${number + 1} / ${total}`, CANVAS.width / 2, CANVAS.height - 36);
      texture.needsUpdate = true;
    });
  }
}
