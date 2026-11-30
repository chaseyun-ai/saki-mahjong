import './harvestCut.css';
import type { Kind, TileId } from '../engine/tiles';
import { tileHtml } from './tile';
import { faceSvg } from './tileArt';
import {
  HARVEST_STILL,
  type HarvestCue,
  type HarvestTimes,
  type Pt,
  type VineLayout,
  type VinePath,
  harvestBunches,
  harvestCues,
  harvestRng,
  pathFront,
  pathLength,
  plainTile,
  pointAt,
  spanT,
  vineLayout,
} from './harvestPlan';

// 涉谷尧深「收获时期」的那一层（分镜见 harvestPlan.ts），三种视角共用：
// 葡萄藤（canvas：主干、枝、叶子、卷须、花、绿提）、挂在葡萄串里的牌和最后摊开的那一排（DOM 牌，和 2D 牌桌上的牌一样画），
// 2D 牌桌还在这里画染绿的桌布、牌河里浮出来又溶掉的种子（3D、2.5D 的这两样画在牌桌里，见 ui3d/harvestFx.ts，跟着 onTime 走）。
// 3D、2.5D 盖在整个画面上（.stage3d）；2D 放在牌桌里面（.stage .table），用牌桌自己的坐标，跟着牌桌一起缩放。
// 点一下：还没摊牌就直接跳到摊牌，摊着的时候再点就收场。

export interface HarvestCutOpts {
  host: HTMLElement;
  flat: boolean; // 2D 牌桌：桌布、种子也画在这一层
  pos: string; // 她在画面上坐哪（bottom / right / top / left），2D 的牌河照这个摆
  seeds: Kind[]; // 种下的牌，按种下的顺序（连庄再收获时是空的：不再溶一遍）
  fruit: TileId[]; // 收回来的牌：挂在葡萄串里
  hand: TileId[]; // 她现在的手牌：摊开给大家看
  name: string;
  color: string;
  times: HarvestTimes;
  seed: number;
  root?: () => Pt | null; // 藤从哪里长出来（她牌河中间，host 里的像素）；2D 不给，照牌河算
  handAt?: () => Pt | null; // 她手牌的中心：摊开的那一排最后收回这里
  wait?: () => number; // 还要等多少毫秒才开演（3D 牌桌的发牌动画、别人的切入）；等的时候演出停在开头（机器慢、动画走得慢也对得上）
  onTime?: (ms: number) => void; // 每一帧：演出走到第几毫秒（3D 牌桌跟着走）
  onCue?: (cue: HarvestCue) => void;
  onDone?: () => void; // 开始收场：牌局可以接着走（只叫一次）
  onEnd?: () => void; // 整个收掉了
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};
const backOut = (x: number) => {
  const k = clamp01(x) - 1;
  return 1 + 2.7 * k * k * k + 1.7 * k * k;
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

// 等牌桌：动画还剩这么久就开演（桌布在这段里开始染）；最多等这么久（牌桌一直说忙也照样开演）
const WAIT_SLACK = 250;
const WAIT_MAX = 15000;

// ---------- 画好备用的小图 ----------

interface Sprites {
  leaves: HTMLCanvasElement[]; // 三种深浅的葡萄叶（叶柄在上沿正中，叶尖朝下）
  grape: HTMLCanvasElement;
  bud: HTMLCanvasElement;
  flower: HTMLCanvasElement;
  glow: HTMLCanvasElement; // 嫩绿的光
  white: HTMLCanvasElement; // 白光
  spark: HTMLCanvasElement;
}

let SPRITES: Sprites | null = null;

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

// 葡萄叶的外形（右半边，从叶尖到叶柄那个缺口；单位是叶柄到叶尖的长度，y 朝叶尖）
const LEAF_HALF: [number, number][] = [
  [0, 1],
  [0.2, 0.71],
  [0.62, 0.8],
  [0.44, 0.48],
  [0.86, 0.32],
  [0.47, 0.16],
  [0.56, -0.07],
  [0.12, 0.02],
];
// 叶脉：从叶柄伸到各个裂片的尖
const LEAF_VEINS: [number, number][] = [
  [0, 0.92],
  [0.55, 0.74],
  [0.76, 0.32],
  [0.48, -0.02],
];

const LEAF_W = 128;
const LEAF_H = 100;
const LEAF_STALK = 16; // 叶柄多长（像素）
const LEAF_UNIT = 64; // 叶柄到叶尖多长（像素）
export const LEAF_REACH = LEAF_STALK + LEAF_UNIT; // 叶柄的头到叶尖

function leafSprite(dark: string, light: string, vein: string): HTMLCanvasElement {
  const [c, x] = canvas(LEAF_W, LEAF_H);
  const cx = LEAF_W / 2;
  const at = ([u, v]: [number, number]): [number, number] => [cx + u * LEAF_UNIT, LEAF_STALK + v * LEAF_UNIT];
  const pts = [...LEAF_HALF, ...LEAF_HALF.slice(1).reverse().map(([u, v]) => [-u, v] as [number, number])].map(at);
  // 叶柄
  x.strokeStyle = '#4c6b28';
  x.lineWidth = 3;
  x.lineCap = 'round';
  x.beginPath();
  x.moveTo(cx, 1);
  x.lineTo(cx, LEAF_STALK + 4);
  x.stroke();
  // 叶片：裂片尖一点、裂口圆一点（过每两个点的中点画二次曲线）
  x.beginPath();
  const mid = (a: [number, number], b: [number, number]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const first = mid(pts[pts.length - 1], pts[0]);
  x.moveTo(first[0], first[1]);
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const m = mid(p, pts[(i + 1) % pts.length]);
    x.quadraticCurveTo(p[0], p[1], m[0], m[1]);
  }
  x.closePath();
  const g = x.createLinearGradient(cx - 40, LEAF_STALK, cx + 30, LEAF_STALK + LEAF_UNIT);
  g.addColorStop(0, light);
  g.addColorStop(1, dark);
  x.fillStyle = g;
  x.fill();
  x.lineWidth = 1.6;
  x.strokeStyle = 'rgba(24, 52, 16, 0.75)';
  x.stroke();
  // 叶脉
  x.save();
  x.clip();
  x.strokeStyle = vein;
  x.lineWidth = 1.5;
  const base = at([0, 0.03]);
  for (const [u, v] of LEAF_VEINS) {
    for (const s of u === 0 ? [1] : [1, -1]) {
      const tip = at([u * s, v]);
      x.beginPath();
      x.moveTo(base[0], base[1]);
      x.quadraticCurveTo((base[0] + tip[0]) / 2 + s * 3, (base[1] + tip[1]) / 2 - 4, tip[0], tip[1]);
      x.stroke();
    }
  }
  // 左上角一点高光
  const hl = x.createRadialGradient(cx - 22, LEAF_STALK + 18, 2, cx - 22, LEAF_STALK + 18, 46);
  hl.addColorStop(0, 'rgba(255, 255, 230, 0.28)');
  hl.addColorStop(1, 'rgba(255, 255, 230, 0)');
  x.fillStyle = hl;
  x.fillRect(0, 0, LEAF_W, LEAF_H);
  x.restore();
  return c;
}

// 一颗绿提：透亮的黄绿，左上角一点高光，底下透一点光
function grapeSprite(): HTMLCanvasElement {
  const [c, x] = canvas(64, 64);
  const g = x.createRadialGradient(24, 22, 2, 30, 30, 32);
  g.addColorStop(0, '#f8ffdc');
  g.addColorStop(0.32, '#d6ec8e');
  g.addColorStop(0.72, '#a4cc58');
  g.addColorStop(1, '#628f2e');
  x.fillStyle = g;
  x.beginPath();
  x.arc(32, 32, 28, 0, Math.PI * 2);
  x.fill();
  x.save();
  x.clip();
  const rim = x.createRadialGradient(40, 46, 2, 40, 46, 18);
  rim.addColorStop(0, 'rgba(244, 255, 196, 0.4)');
  rim.addColorStop(1, 'rgba(244, 255, 196, 0)');
  x.fillStyle = rim;
  x.fillRect(0, 0, 64, 64);
  x.restore();
  x.lineWidth = 2;
  x.strokeStyle = 'rgba(46, 78, 22, 0.6)';
  x.beginPath();
  x.arc(32, 32, 28, 0, Math.PI * 2);
  x.stroke();
  x.fillStyle = 'rgba(255, 255, 255, 0.85)';
  x.beginPath();
  x.ellipse(22, 19, 7.5, 4.5, -0.6, 0, Math.PI * 2);
  x.fill();
  return c;
}

function budSprite(): HTMLCanvasElement {
  const [c, x] = canvas(32, 32);
  const g = x.createRadialGradient(12, 11, 1, 16, 16, 14);
  g.addColorStop(0, '#e6f6a8');
  g.addColorStop(1, '#6f9c36');
  x.fillStyle = g;
  x.beginPath();
  x.arc(16, 16, 12, 0, Math.PI * 2);
  x.fill();
  return c;
}

// 小小的五瓣花：奶白的花瓣，黄绿的花心
function flowerSprite(): HTMLCanvasElement {
  const [c, x] = canvas(64, 64);
  const halo = x.createRadialGradient(32, 32, 4, 32, 32, 32);
  halo.addColorStop(0, 'rgba(255, 255, 220, 0.55)');
  halo.addColorStop(1, 'rgba(255, 255, 220, 0)');
  x.fillStyle = halo;
  x.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 5; i++) {
    x.save();
    x.translate(32, 32);
    x.rotate((i * Math.PI * 2) / 5);
    const g = x.createLinearGradient(0, 0, 0, -20);
    g.addColorStop(0, '#f3f7d2');
    g.addColorStop(1, '#fffef4');
    x.fillStyle = g;
    x.beginPath();
    x.ellipse(0, -11, 7, 11, 0, 0, Math.PI * 2);
    x.fill();
    x.strokeStyle = 'rgba(170, 190, 110, 0.6)';
    x.lineWidth = 1;
    x.stroke();
    x.restore();
  }
  x.fillStyle = '#e4ee86';
  x.beginPath();
  x.arc(32, 32, 6, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = '#b9cb52';
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6;
    x.beginPath();
    x.arc(32 + Math.cos(a) * 4, 32 + Math.sin(a) * 4, 1.2, 0, Math.PI * 2);
    x.fill();
  }
  return c;
}

function glowSprite(color: string): HTMLCanvasElement {
  const [c, x] = canvas(64, 64);
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, color);
  g.addColorStop(0.3, color.replace(/[\d.]+\)$/, '0.45)'));
  g.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return c;
}

function sparkSprite(): HTMLCanvasElement {
  const [c, x] = canvas(32, 32);
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 32, 32);
  x.fillStyle = 'rgba(255,255,255,0.95)';
  x.beginPath();
  x.moveTo(16, 1);
  x.quadraticCurveTo(17.5, 14.5, 31, 16);
  x.quadraticCurveTo(17.5, 17.5, 16, 31);
  x.quadraticCurveTo(14.5, 17.5, 1, 16);
  x.quadraticCurveTo(14.5, 14.5, 16, 1);
  x.fill();
  return c;
}

function sprites(): Sprites {
  SPRITES ??= {
    leaves: [leafSprite('#2f6a26', '#6fae45', 'rgba(196, 228, 130, 0.65)'), leafSprite('#3d7a2c', '#86c152', 'rgba(214, 240, 150, 0.6)'), leafSprite('#28581f', '#5b9a3a', 'rgba(180, 214, 120, 0.6)')],
    grape: grapeSprite(),
    bud: budSprite(),
    flower: flowerSprite(),
    glow: glowSprite('rgba(196, 255, 120, 1)'),
    white: glowSprite('rgba(255, 255, 236, 1)'),
    spark: sparkSprite(),
  };
  return SPRITES;
}

// ---------- 2D：牌河里的种子一点点碎掉 ----------

const DIS_PAD = 4; // 画碎掉的牌那张 canvas 比牌大一圈（像素，牌桌坐标）

class SeedDissolve {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private src: ImageData | null = null;
  private noise: Float32Array;
  private out: ImageData;
  private shown = -1;
  private img = new Image();

  constructor(
    readonly tile: HTMLElement,
    kind: Kind,
    private scale: number, // 牌桌坐标一像素是几个画布像素
    seed: number,
  ) {
    const w = tile.offsetWidth + DIS_PAD * 2;
    const h = tile.offsetHeight + DIS_PAD * 2;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'hv-dis-canvas';
    this.canvas.width = Math.max(4, Math.round(w * scale));
    this.canvas.height = Math.max(4, Math.round(h * scale));
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
    this.out = this.ctx.createImageData(this.canvas.width, this.canvas.height);
    // 噪声：两层值噪声，边上先碎
    const W = this.canvas.width;
    const H = this.canvas.height;
    const rnd = harvestRng(seed);
    const grid = (cell: number) => {
      const gw = Math.ceil(W / cell) + 2;
      const gh = Math.ceil(H / cell) + 2;
      const v = Float32Array.from({ length: gw * gh }, () => rnd());
      return (x: number, y: number) => {
        const fx = x / cell;
        const fy = y / cell;
        const ix = Math.floor(fx);
        const iy = Math.floor(fy);
        const tx = fx - ix;
        const ty = fy - iy;
        const sx = tx * tx * (3 - 2 * tx);
        const sy = ty * ty * (3 - 2 * ty);
        const a = v[iy * gw + ix];
        const b = v[iy * gw + ix + 1];
        const c = v[(iy + 1) * gw + ix];
        const d = v[(iy + 1) * gw + ix + 1];
        return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
      };
    };
    const n1 = grid(Math.max(3, 5 * scale));
    const n2 = grid(Math.max(1.5, 2 * scale));
    this.noise = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const r = Math.min(1, Math.hypot((x - W / 2) / (W / 2), (y - H / 2) / (H / 2)));
        this.noise[y * W + x] = n1(x, y) * 0.68 + n2(x, y) * 0.17 + 0.15 * (1 - r);
      }
    }
    this.img.onload = () => this.paint();
    this.img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(faceSvg(kind, false))}`;
    this.paint();
  }

  // 照着 2D 的牌画一张：牌身、底下一道牌边、牌面
  private paint(): void {
    const x = this.ctx;
    const s = this.scale;
    const w = this.tile.offsetWidth;
    const h = this.tile.offsetHeight;
    const cs = getComputedStyle(this.tile);
    x.clearRect(0, 0, this.canvas.width, this.canvas.height);
    x.save();
    x.scale(s, s);
    x.translate(DIS_PAD, DIS_PAD);
    const r = parseFloat(cs.borderTopLeftRadius) || 3;
    x.fillStyle = cs.getPropertyValue('--tile-edge').trim() || '#d9ceb4';
    x.beginPath();
    x.roundRect(0, 2, w, h, r);
    x.fill();
    x.fillStyle = cs.backgroundColor || '#f8f4e9';
    x.beginPath();
    x.roundRect(0, 0, w, h, r);
    x.fill();
    if (this.img.complete && this.img.naturalWidth) {
      // 牌面照 .face 的 padding（8% 6%，都按牌宽算）摆，等比放进去
      const px = w * 0.06;
      const py = w * 0.08;
      const bw = w - px * 2;
      const bh = h - py * 2;
      const k = Math.min(bw / this.img.naturalWidth, bh / this.img.naturalHeight);
      const dw = this.img.naturalWidth * k;
      const dh = this.img.naturalHeight * k;
      x.drawImage(this.img, px + (bw - dw) / 2, py + (bh - dh) / 2, dw, dh);
    }
    x.restore();
    this.src = x.getImageData(0, 0, this.canvas.width, this.canvas.height);
    this.shown = -1;
  }

  // 碎到 p（0 完整，1 全没了）：噪声比 p 小的地方没了，碎口那一圈发嫩绿的光
  draw(p: number): void {
    const src = this.src;
    if (!src) return;
    const q = Math.round(p * 400);
    if (q === this.shown) return;
    this.shown = q;
    const a = src.data;
    const o = this.out.data;
    const n = this.noise;
    const cut = -0.02 + p * 1.07;
    for (let i = 0, j = 0; i < n.length; i++, j += 4) {
      const alpha = a[j + 3];
      if (!alpha || n[i] < cut) {
        o[j + 3] = 0;
        continue;
      }
      const edge = p > 0 ? 1 - Math.min(1, (n[i] - cut) / 0.07) : 0;
      o[j] = a[j] + (200 - a[j]) * edge;
      o[j + 1] = a[j + 1] + (255 - a[j + 1]) * edge;
      o[j + 2] = a[j + 2] + (120 - a[j + 2]) * edge;
      o[j + 3] = alpha;
    }
    this.ctx.putImageData(this.out, 0, 0);
  }
}

// ---------- 那一层 ----------

interface FruitEl {
  el: HTMLElement;
  id: TileId;
  bunch: number; // 挂在第几串（-1：不是收回来的牌，摊牌时才从手里出来）
  slot: number; // 在那一串里的第几张
  row: number; // 摊开时排第几
  order: number; // 收回来的牌里排第几（摘的先后）
}

interface Layout {
  w: number;
  h: number;
  k: number; // 2D：牌桌缩放了多少
  vine: VineLayout;
  hand: Pt;
  row: { x: number[]; y: number; tw: number; th: number };
  seedAt: Pt[]; // 2D：种子在牌桌上的位置（冒光点用）
}

class HarvestCut {
  private el: HTMLDivElement;
  private dim: HTMLDivElement;
  private spot: HTMLDivElement;
  private felt: HTMLDivElement | null = null;
  private wave: HTMLDivElement | null = null;
  private pond: HTMLDivElement | null = null;
  private seedEls: HTMLElement[] = [];
  private dissolves: (SeedDissolve | null)[] = [];
  private cv: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private tilesEl: HTMLDivElement;
  private plate: HTMLDivElement;
  private title: HTMLDivElement;
  private catcher: HTMLDivElement;
  private fruits: FruitEl[] = [];
  private lay: Layout | null = null;
  private start = performance.now();
  private born = this.start;
  private held: boolean; // 还在等牌桌（时间停在 0）
  private raf = 0;
  private timer = 0;
  private over = false;
  private released = false;
  private cues: { at: number; cue: HarvestCue }[];
  private cueAt = 0;
  private still = reduced();
  private dpr = 1;
  private motes: { path: number; s: number; dx: number; rise: number; speed: number; phase: number; size: number }[] = [];

  constructor(private o: HarvestCutOpts) {
    this.held = !!o.wait;
    this.cues = harvestCues(o.times);
    this.el = document.createElement('div');
    this.el.className = `hv-cut${o.flat ? ' flat' : ''}`;
    this.el.style.setProperty('--hv-c', o.color);
    this.dim = document.createElement('div');
    this.dim.className = 'hv-dim';
    this.spot = document.createElement('div');
    this.spot.className = 'hv-spot';
    this.cv = document.createElement('canvas');
    this.cv.className = 'hv-vine';
    this.ctx = this.cv.getContext('2d')!;
    this.tilesEl = document.createElement('div');
    this.tilesEl.className = 'hv-tiles';
    this.plate = document.createElement('div');
    this.plate.className = 'hv-plate';
    this.title = document.createElement('div');
    this.title.className = 'hv-title';
    this.title.innerHTML = `<small>HARVEST TIME</small><b>收获时期</b><span>${o.name} · 收回 ${o.fruit.length} 张</span>`;
    this.el.append(this.spot, this.dim, this.cv, this.plate, this.tilesEl, this.title);
    o.host.appendChild(this.el);
    if (o.flat) {
      // 染绿的桌布垫在牌桌最底下（牌、牌河都在它上面）
      this.felt = document.createElement('div');
      this.felt.className = 'hv-felt';
      this.wave = document.createElement('div');
      this.wave.className = 'hv-wave';
      this.felt.appendChild(this.wave);
      o.host.insertBefore(this.felt, o.host.firstChild);
    }
    // 点一下跳过（盖住整个画面，演出的时候也点不到牌桌上的东西）
    this.catcher = document.createElement('div');
    this.catcher.className = 'hv-catch';
    this.catcher.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.skip();
    });
    document.body.appendChild(this.catcher);
    const rnd = harvestRng(o.seed ^ 0x51ed);
    this.motes = Array.from({ length: 46 }, () => ({ path: rnd(), s: rnd(), dx: (rnd() - 0.5) * 0.09, rise: 0.05 + rnd() * 0.1, speed: 0.25 + rnd() * 0.4, phase: rnd(), size: 0.5 + rnd() * 0.9 }));
    window.addEventListener('resize', this.onResize);
    this.arm(this.length + (o.wait?.() ?? 0));
    this.raf = requestAnimationFrame(this.frame);
  }

  // 页面在后台时不出帧：到点了照样收场，牌局不会卡住
  private arm(left: number): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.finish(), Math.max(0, left) + 120);
  }

  // ---------- 时间 ----------

  private get lead(): number {
    const t = this.o.times;
    return t.seedsIn >= 0 ? t.seedsIn : t.sprout[0];
  }

  private stillTotal(): number {
    return this.lead + HARVEST_STILL.vine + HARVEST_STILL.reveal + HARVEST_STILL.out;
  }

  // 从开演到收完一共多久
  private get length(): number {
    return this.still ? this.stillTotal() : this.o.times.total;
  }

  // 现在演到第几毫秒（减少动态效果时：长满的藤定住、摊开的手牌定住）
  private now(real: number): number {
    const t = this.o.times;
    const ms = real - this.start;
    if (!this.still) return ms;
    const a = this.lead;
    if (ms < a) return Math.min(ms, t.tint[1]);
    if (ms < a + HARVEST_STILL.vine) return t.ripe[0] + 1;
    if (ms < a + HARVEST_STILL.vine + HARVEST_STILL.reveal) return (t.reveal[0] + t.reveal[1]) / 2;
    return t.out[0] + ((ms - a - HARVEST_STILL.vine - HARVEST_STILL.reveal) / HARVEST_STILL.out) * (t.out[1] - t.out[0]);
  }

  private skip(): void {
    if (this.over || !this.lay) return;
    const t = this.o.times;
    const real = performance.now();
    const ms = this.now(real);
    let to: number;
    if (ms < t.pick[1]) to = t.pick[1];
    else if (ms < t.out[0]) to = t.out[0];
    else return;
    if (this.still) {
      const a = this.lead;
      this.start = real - (to >= t.out[0] ? a + HARVEST_STILL.vine + HARVEST_STILL.reveal : a + HARVEST_STILL.vine);
    } else this.start = real - to;
    // 跳过去的那几下不再响（摊牌那一下照响）
    while (this.cueAt < this.cues.length && this.cues[this.cueAt].at < to - 1) this.cueAt++;
    this.arm(this.length - (real - this.start));
  }

  // 开始收场：牌局接着走，点得到牌桌了
  private release(): void {
    if (this.released) return;
    this.released = true;
    this.catcher.remove();
    this.o.onDone?.();
  }

  private finish(): void {
    if (this.over) return;
    this.cancel();
    this.release();
    this.o.onEnd?.();
  }

  // 提前收掉（离开牌桌、换了视角）：不调 onDone、onEnd
  cancel(): void {
    this.over = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.timer);
    window.removeEventListener('resize', this.onResize);
    this.el.remove();
    this.felt?.remove();
    this.catcher.remove();
  }

  private onResize = (): void => {
    if (this.lay) this.layout();
  };

  private frame = (real: number): void => {
    if (this.over) return;
    // 牌桌被换掉了（换视角、离开）：直接收场，牌局接着走
    if (!this.o.host.isConnected) {
      this.finish();
      return;
    }
    // 牌桌还在发牌、别人的切入还在放：时间停在开头
    if (this.held) {
      const left = this.o.wait!();
      if (left > WAIT_SLACK && real - this.born < WAIT_MAX) {
        this.start = real;
        this.arm(this.length + left);
        this.raf = requestAnimationFrame(this.frame);
        return;
      }
      this.held = false;
      this.start = real;
      this.arm(this.length);
    }
    const t = this.o.times;
    const ms = this.now(real);
    if (!this.lay && ms >= this.lead - 1) this.layout();
    this.o.onTime?.(ms);
    while (this.cueAt < this.cues.length && this.cues[this.cueAt].at <= ms) {
      const c = this.cues[this.cueAt++];
      // 减少动态效果时一下子跳过去的，只响摊牌那一下
      if (!this.still || c.cue === 'reveal' || c.cue === 'tint') this.o.onCue?.(c.cue);
    }
    if (ms >= t.out[0]) this.release();
    this.draw(ms);
    if (ms >= t.total) {
      this.finish();
      return;
    }
    this.raf = requestAnimationFrame(this.frame);
  };

  // ---------- 摆位置 ----------

  // 这一层在 host 里多大；2D 是牌桌自己的坐标（1040×800），k 是牌桌缩放了多少
  private size(): { w: number; h: number; k: number } {
    const host = this.o.host;
    if (this.o.flat) {
      const w = host.offsetWidth || 1040;
      const h = host.offsetHeight || 800;
      const box = host.getBoundingClientRect();
      return { w, h, k: box.width ? box.width / w : 1 };
    }
    return { w: host.clientWidth || window.innerWidth, h: host.clientHeight || window.innerHeight, k: 1 };
  }

  // 页面上的一个框在这一层里的中心
  private local(r: DOMRect): Pt {
    const box = this.o.host.getBoundingClientRect();
    const { k } = this.size();
    return { x: (r.left + r.width / 2 - box.left) / k, y: (r.top + r.height / 2 - box.top) / k };
  }

  private layout(): void {
    const o = this.o;
    const { w, h, k } = this.size();
    const u = Math.min(w, h);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2_600_000 / (w * k * h * k)));
    this.cv.width = Math.round(w * k * this.dpr);
    this.cv.height = Math.round(h * k * this.dpr);
    this.cv.style.width = `${w}px`;
    this.cv.style.height = `${h}px`;
    // 2D：她的牌河里摆出种下的牌（和牌河一样的位置、朝向）
    let seedAt: Pt[] = [];
    if (o.flat && o.seeds.length && !this.pond) {
      this.pond = document.createElement('div');
      this.pond.className = `pond ${o.pos} hv-pond`;
      this.pond.innerHTML = o.seeds.map((kd) => tileHtml(plainTile(kd), { size: 'pond', classes: ['hv-seed'] })).join('');
      this.el.insertBefore(this.pond, this.cv);
      this.seedEls = [...this.pond.querySelectorAll<HTMLElement>('.hv-seed')];
      // 每张底下一个往下陷的暗涡：碎掉的地方透出来，像是被桌面吞下去
      for (const el of this.seedEls) el.insertAdjacentHTML('afterbegin', '<i class="hv-hole"></i>');
      this.dissolves = this.seedEls.map(() => null);
    }
    if (this.pond) seedAt = this.seedEls.map((s) => this.local(s.getBoundingClientRect()));
    let root: Pt | null = o.root?.() ?? null;
    if (!root && seedAt.length) root = { x: seedAt.reduce((a, p) => a + p.x, 0) / seedAt.length, y: seedAt.reduce((a, p) => a + p.y, 0) / seedAt.length };
    if (!root && o.flat) {
      const p = o.host.querySelector<HTMLElement>(`#table .pond.${o.pos}`);
      if (p) root = { x: p.offsetLeft + p.offsetWidth / 2, y: p.offsetTop + p.offsetHeight / 3 };
    }
    root ??= { x: w / 2, y: h * 0.62 };
    root = { x: Math.min(w * 0.94, Math.max(w * 0.06, root.x)), y: Math.min(h * 0.94, Math.max(h * 0.06, root.y)) };
    let hand: Pt | null = o.handAt?.() ?? null;
    if (!hand && o.flat) {
      const el = o.host.querySelector<HTMLElement>(o.pos === 'bottom' ? '.me .hand' : `.opponent.${o.pos} .ohand`);
      if (el) hand = this.local(el.getBoundingClientRect());
    }
    hand ??= { x: w / 2, y: h * 0.9 };
    const bunches = harvestBunches(o.fruit);
    const vine = vineLayout(w, h, root, bunches, o.seed);
    // 摊开的那一排：画面正中，放得下就用手牌大小
    const n = Math.max(1, o.hand.length);
    const rtw = Math.min(o.flat ? 50 : 56, Math.max(14, u * 0.078), (w * 0.88) / (n * 1.06));
    const rth = rtw * 1.38;
    const rowY = h * 0.5;
    const row = { x: o.hand.map((_, i) => w / 2 + (i - (n - 1) / 2) * rtw * 1.06), y: rowY, tw: rtw, th: rth };
    this.lay = { w, h, k, vine, hand, row, seedAt };
    this.spot.style.setProperty('--sx', `${root.x.toFixed(1)}px`);
    this.spot.style.setProperty('--sy', `${root.y.toFixed(1)}px`);
    this.spot.style.setProperty('--sr', `${(u * 0.3).toFixed(1)}px`);
    // 牌：先挂在葡萄串里的（收回来的），再是她手里其余的
    if (!this.fruits.length) {
      const order = new Map<TileId, number>();
      o.fruit.forEach((t, i) => order.set(t, i));
      const hung = new Map<TileId, { bunch: number; slot: number }>();
      vine.bunches.forEach((b, bi) => b.tiles.forEach((t, si) => hung.set(t, { bunch: bi, slot: si })));
      this.tilesEl.innerHTML = o.hand.map((t) => `<div class="hv-tile${hung.has(t) ? ' fruit' : ''}">${tileHtml(t, { size: 'hand' })}</div>`).join('');
      const els = [...this.tilesEl.querySelectorAll<HTMLElement>('.hv-tile')];
      this.fruits = o.hand.map((t, i) => ({ el: els[i], id: t, bunch: hung.get(t)?.bunch ?? -1, slot: hung.get(t)?.slot ?? 0, row: i, order: order.get(t) ?? 0 }));
    }
    this.el.style.setProperty('--rw', `${rtw.toFixed(1)}px`);
    this.el.style.setProperty('--rh', `${rth.toFixed(1)}px`);
    const plateW = n * rtw * 1.06 + rtw * 0.9;
    const s = this.plate.style;
    s.left = `${(w - plateW) / 2}px`;
    s.top = `${rowY - rth / 2 - rtw * 0.45}px`;
    s.width = `${plateW}px`;
    s.height = `${rth + rtw * 0.9}px`;
    const ts = this.title.style;
    ts.left = `${w / 2}px`;
    ts.top = `${rowY - rth / 2 - rtw * 0.45}px`;
    this.title.style.setProperty('--u', `${u}px`);
  }

  // ---------- 每一帧 ----------

  private draw(ms: number): void {
    const t = this.o.times;
    const lay = this.lay;
    // 2D：桌布染绿、喝下去的那一圈光
    if (this.felt) {
      const tint = 0.92 * spanT(t.tint, ms) * (1 - spanT([t.out[0] + (t.out[1] - t.out[0]) * 0.2, t.out[1]], ms));
      this.felt.style.opacity = tint.toFixed(3);
      const wk = spanT(t.swallow, ms);
      if (this.wave && lay) {
        const r = lay.vine.root;
        const on = t.sinks.length > 0 && wk > 0 && wk < 1;
        this.wave.style.opacity = on ? (Math.sin(Math.PI * wk) * 0.9).toFixed(3) : '0';
        this.wave.style.transform = `translate(${r.x}px, ${r.y}px) translate(-50%, -50%) scale(${(0.1 + wk * 2.4).toFixed(3)})`;
      }
    }
    if (!lay) return;
    // 种子浮出来、溶掉的时候：她牌河四周暗一点，只亮着那一片
    // （3D、2.5D 的牌溶进桌面时自己发光，用不着暗那么多：桌布要看得出是荧绿的）
    const spotA = t.seedsIn < 0 ? 0 : Math.min(spanT([t.seedsIn, t.seedsIn + 450], ms), 1 - spanT([t.swallow[0], t.grow[0] + 300], ms));
    this.spot.style.opacity = (spotA * (this.o.flat ? 1 : 0.5)).toFixed(3);
    // 罩一层暗绿：藤、葡萄在荧绿的桌面上看得清
    const dimA = Math.min(spanT([t.swallow[0], t.grow[0] + 500], ms), 1 - spanT(t.out, ms));
    this.dim.style.opacity = (dimA * 0.95).toFixed(3);
    this.seeds2d(ms);
    this.paint(ms);
    this.placeTiles(ms);
    const show = smooth(spanT([t.reveal[0], t.reveal[0] + 420], ms)) * (1 - spanT([t.out[0], t.out[0] + (t.out[1] - t.out[0]) * 0.6], ms));
    this.plate.style.opacity = show.toFixed(3);
    this.title.style.opacity = show.toFixed(3);
    this.title.style.transform = `translate(-50%, -100%) scale(${(0.92 + 0.08 * smooth(spanT([t.reveal[0], t.reveal[0] + 500], ms))).toFixed(3)})`;
  }

  // 2D：牌河里的种子浮出来，第一张亮一下，一张张碎掉、沉下去
  private seeds2d(ms: number): void {
    const t = this.o.times;
    this.seedEls.forEach((el, i) => {
      const sink = t.sinks[i];
      const appear = spanT([t.seedsIn + i * 40, t.seedsIn + i * 40 + 380], ms);
      const p = sink ? spanT(sink, ms) : 1;
      const gone = p >= 1;
      el.style.visibility = appear <= 0 || gone ? 'hidden' : 'visible';
      if (gone || appear <= 0) return;
      const glow = i === 0 ? Math.sin(Math.PI * spanT(t.glow, ms)) * (0.7 + 0.3 * Math.sin(ms / 55)) : 0;
      const g = Math.max(glow, p > 0 ? 0.9 * (1 - p * 0.6) : 0);
      el.style.opacity = appear.toFixed(3);
      el.style.filter = g > 0.01 ? `drop-shadow(0 0 ${(2 + g * 6).toFixed(1)}px rgba(196, 255, 110, ${(0.4 + g * 0.6).toFixed(2)})) brightness(${(1 + g * 0.18).toFixed(3)})` : '';
      el.style.transform = `scale(${(0.94 + 0.06 * appear - 0.14 * Math.pow(p, 1.5)).toFixed(3)})`;
      const hole = el.firstElementChild as HTMLElement | null;
      if (hole) {
        hole.style.opacity = (Math.sin(Math.PI * Math.min(1, p * 1.15)) * 0.95).toFixed(3);
        hole.style.transform = `translate(-50%, -50%) scale(${(0.55 + 0.75 * p).toFixed(3)})`;
      }
      if (p > 0) {
        let d = this.dissolves[i];
        if (!d) {
          const k = (this.lay?.k ?? 1) * Math.min(window.devicePixelRatio || 1, 2);
          d = new SeedDissolve(el, this.o.seeds[i], k, this.o.seed + i * 977);
          this.dissolves[i] = d;
          el.appendChild(d.canvas);
          el.classList.add('hv-dis');
        }
        d.draw(p * p * (3 - 2 * p));
      }
    });
  }

  // 藤、叶子、花、葡萄、光点（canvas）
  private paint(ms: number): void {
    const lay = this.lay!;
    const t = this.o.times;
    const x = this.ctx;
    const S = sprites();
    const v = lay.vine;
    const u = v.unit;
    const sec = ms / 1000;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, this.cv.width, this.cv.height);
    const k = lay.k * this.dpr;
    x.setTransform(k, 0, 0, k, 0, 0);
    const fade = (1 - 0.55 * spanT([t.pick[0], t.reveal[0] + 300], ms)) * (1 - spanT(t.out, ms));
    if (fade <= 0.001) return;
    // 长大那一段的钟：0–1 是长大那一段，之后接着往上走（叶子、卷须展开得晚的还要接着展开）
    const G = (ms - t.grow[0]) / Math.max(1, t.grow[1] - t.grow[0]);
    const g = clamp01(G);
    const sprout = spanT(t.sprout, ms);
    const thick = 0.32 + 0.68 * smooth(spanT([t.grow[0], t.grow[1] + 500], ms));
    x.globalAlpha = fade;

    // 根上那团光：喝下去时亮起来，抽芽时最亮，长大以后留一点
    const rootGlow = (t.sinks.length ? spanT(t.swallow, ms) : sprout) * (1 - 0.6 * spanT(t.grow, ms)) + 0.25 * spanT(t.grow, ms);
    if (rootGlow > 0.01) {
      x.globalCompositeOperation = 'lighter';
      const r = u * (0.07 + 0.05 * sprout) * (1 + 0.08 * Math.sin(sec * 5));
      x.globalAlpha = fade * rootGlow * 0.9;
      x.drawImage(S.glow, v.root.x - r, v.root.y - r, r * 2, r * 2);
      x.globalCompositeOperation = 'source-over';
      x.globalAlpha = fade;
    }
    // 2D：碎掉的种子冒上来的光点（荧绿的桌面上加亮看不出来，照常叠上去）
    if (lay.seedAt.length) {
      lay.seedAt.forEach((p, i) => {
        const sink = t.sinks[i];
        if (!sink) return;
        for (let j = 0; j < 10; j++) {
          const from = sink[0] + (sink[1] - sink[0]) * (j / 14);
          const age = (ms - from) / 1000;
          if (age <= 0 || age > 1.1) continue;
          const a = Math.sin((Math.PI * age) / 1.1);
          const r = u * 0.008 * (0.7 + ((j * 37) % 10) / 12);
          const dx = (((j * 53 + i * 17) % 21) / 10 - 1) * u * 0.018 + Math.sin(age * 4 + j) * u * 0.006;
          x.globalAlpha = a * 0.95;
          x.drawImage(S.white, p.x + dx - r, p.y - age * u * 0.09 - r, r * 2, r * 2);
        }
      });
    }
    x.globalAlpha = fade;
    if (ms < t.sprout[0]) return;

    // 主干先冒出一小截芽，长大那一段再接着往上长
    const stemLen = pathLength(v.paths[0]);
    const sproutLen = Math.min(stemLen, 0.06 * u);
    const fronts = v.paths.map((p, i) => (i === 0 ? Math.max((backOut(sprout) * sproutLen) / stemLen, pathFront(p, g)) : pathFront(p, g)));
    const sway = this.swayOf(ms);
    // 先画枝（挂葡萄的小梗跟着那一串一起晃），再画主干，主干压在枝上面
    v.paths.forEach((p, i) => {
      if (i === 0) return;
      const b = p.kind === 'twig' ? v.bunches.findIndex((bb) => bb.twig === i) : -1;
      if (b >= 0) {
        x.save();
        this.rotateAbout(x, v.bunches[b].hang, sway[b]);
        this.stroke(p, fronts[i], thick, u);
        x.restore();
      } else this.stroke(p, fronts[i], thick, u);
    });
    this.stroke(v.paths[0], fronts[0], thick, u);
    // 抽芽时的两片子叶
    const cot = pointAt(v.paths[0], sproutLen * 0.85);
    const ck = backOut(spanT([t.sprout[0] + (t.sprout[1] - t.sprout[0]) * 0.35, t.sprout[1] + 150], ms));
    if (ck > 0) {
      for (const side of [1, -1]) {
        x.save();
        x.translate(cot.x, cot.y);
        x.rotate(cot.angle + side * 1.15);
        const s = u * 0.024 * ck;
        const gr = x.createLinearGradient(0, 0, s * 1.8, 0);
        gr.addColorStop(0, '#5f9a35');
        gr.addColorStop(1, '#a9d866');
        x.fillStyle = gr;
        x.beginPath();
        x.ellipse(s * 0.9, 0, s, s * 0.55, 0, 0, Math.PI * 2);
        x.fill();
        x.strokeStyle = 'rgba(30, 60, 18, 0.6)';
        x.lineWidth = 1;
        x.stroke();
        x.restore();
      }
    }
    // 卷须
    x.lineCap = 'round';
    for (const c of v.curls) {
      const ck2 = clamp01((G - c.at) / 0.22);
      if (ck2 <= 0) continue;
      this.curl(c.x, c.y, c.angle, c.size, c.turns * smooth(ck2), c.dir, u, ck2);
    }
    // 叶子：藤长过去以后展开（先张开、再舒展），轻轻地晃
    v.leaves.forEach((lf, i) => {
      const lk = clamp01((G - lf.at) / 0.2);
      if (lk <= 0) return;
      const sprite = S.leaves[Math.min(2, Math.floor(lf.tone * 3))];
      const sc = (lf.size / LEAF_REACH) * backOut(lk);
      const open = 0.25 + 0.75 * smooth(lk * 1.4 - 0.15);
      x.save();
      x.translate(lf.x, lf.y);
      x.rotate(lf.angle - Math.PI / 2 + Math.sin(sec * 1.3 + i * 1.7) * 0.04 * lk);
      x.scale(sc * open * (lf.flip ? -1 : 1), sc);
      x.drawImage(sprite, -LEAF_W / 2, 0);
      x.restore();
    });
    // 花、葡萄
    const bloomK = spanT(t.bloom, ms);
    const fruitK = spanT(t.fruit, ms);
    const pickK = spanT(t.pick, ms);
    v.bunches.forEach((b, bi) => {
      x.save();
      this.rotateAbout(x, b.hang, sway[bi]);
      // 一串葡萄的梗：从串顶分到每张牌的上沿
      const twigK = clamp01((G - (v.paths[b.twig]?.from ?? 0)) / 0.2);
      if (twigK > 0 && fruitK > 0) {
        x.strokeStyle = 'rgba(92, 120, 46, 0.95)';
        x.lineWidth = Math.max(1, u * 0.0035);
        for (const s of b.slots) {
          x.beginPath();
          x.moveTo(b.top.x, b.top.y);
          x.quadraticCurveTo(b.top.x + (s.x - b.top.x) * 0.2, (b.top.y + s.y - lay.vine.th / 2) / 2, s.x, s.y - lay.vine.th / 2 + 2);
          x.globalAlpha = fade * smooth(fruitK * 3);
          x.stroke();
        }
        x.globalAlpha = fade;
      }
      // 花：先是一粒粒花苞，再张开；结果时一瓣瓣落掉
      const bk = clamp01((bloomK - b.at * 0.4) / 0.6);
      const wither = clamp01((fruitK - 0.05) / 0.45);
      if (bk > 0 && wither < 1) {
        b.flowers.forEach((f, fi) => {
          const fk = clamp01(bk * 1.25 - (fi % 4) * 0.08);
          if (fk <= 0) return;
          const bud = fk < 0.4;
          const sz = lay.vine.tw * (bud ? 0.28 * backOut(fk / 0.4) : 0.3 + 0.42 * backOut((fk - 0.4) / 0.6));
          const drop = wither * u * 0.04;
          x.globalAlpha = fade * (1 - wither);
          x.save();
          x.translate(f.x, f.y + drop);
          x.rotate(fi * 1.3 + wither * 1.6);
          x.drawImage(bud ? S.bud : S.flower, -sz, -sz, sz * 2, sz * 2);
          x.restore();
        });
        x.globalAlpha = fade;
      }
      // 葡萄：从上往下一颗颗鼓起来；摘完牌以后淡一点
      if (fruitK > 0) {
        for (const gp of b.grapes) {
          const gk = clamp01((fruitK - b.at * 0.25 - gp.at * 0.55) / 0.32);
          if (gk <= 0) continue;
          const r = gp.r * backOut(gk) * (1 - 0.15 * pickK);
          x.globalAlpha = fade * smooth(gk * 2) * (1 - 0.35 * pickK);
          x.drawImage(S.grape, gp.x - r, gp.y - r, r * 2, r * 2);
        }
        x.globalAlpha = fade;
        // 熟了：几颗葡萄上闪一下
        const rk = spanT(t.ripe, ms);
        if (rk > 0 && rk < 1) {
          x.globalCompositeOperation = 'lighter';
          b.grapes.forEach((gp, gi) => {
            if (gi % 4 !== bi % 4) return;
            const tw = Math.sin(Math.PI * clamp01(rk * 1.6 - (gi % 7) * 0.08));
            if (tw <= 0) return;
            const s = gp.r * 1.1 * tw;
            x.globalAlpha = fade * tw * 0.9;
            x.drawImage(S.spark, gp.x - gp.r * 0.45 - s, gp.y - gp.r * 0.5 - s, s * 2, s * 2);
          });
          x.globalCompositeOperation = 'source-over';
          x.globalAlpha = fade;
        }
      }
      x.restore();
    });
    // 长着的梢头一点光
    x.globalCompositeOperation = 'lighter';
    v.paths.forEach((p, i) => {
      const f = fronts[i];
      if (f <= 0.02 || f >= 0.999 || p.kind === 'twig') return;
      const at = pointAt(p, pathLength(p) * f);
      const r = u * (p.kind === 'stem' ? 0.03 : 0.022);
      x.globalAlpha = fade * 0.85;
      x.drawImage(S.glow, at.x - r, at.y - r, r * 2, r * 2);
    });
    // 飘着的光点（花粉）：藤长到哪里，哪里就有
    const env = spanT([t.grow[0], t.grow[0] + 600], ms) * (1 - spanT([t.ripe[1], t.reveal[0] + 400], ms));
    if (env > 0) {
      const live = v.paths.filter((p) => p.kind !== 'twig');
      for (const m of this.motes) {
        const p = live[Math.floor(m.path * live.length) % live.length];
        const idx = v.paths.indexOf(p);
        if (m.s > fronts[idx]) continue;
        const at = pointAt(p, pathLength(p) * m.s);
        const cyc = (sec * m.speed + m.phase) % 1;
        const a = Math.sin(Math.PI * cyc) * env;
        const r = u * 0.012 * m.size;
        x.globalAlpha = fade * a * 0.85;
        x.drawImage(S.glow, at.x + m.dx * u + Math.sin(sec * 1.7 + m.phase * 9) * u * 0.01 - r, at.y - cyc * m.rise * u - r, r * 2, r * 2);
      }
    }
    x.globalCompositeOperation = 'source-over';
    x.globalAlpha = 1;
  }

  // 每一串现在晃到多少（弧度）
  private swayOf(ms: number): number[] {
    const t = this.o.times;
    const amp = 0.05 * smooth(spanT(t.fruit, ms)) * (1 - spanT(t.pick, ms)) + 0.03 * Math.sin(Math.PI * spanT(t.ripe, ms));
    return this.lay!.vine.bunches.map((b) => amp * Math.sin(ms / 620 + b.sway));
  }

  private rotateAbout(x: CanvasRenderingContext2D, p: Pt, a: number): void {
    x.translate(p.x, p.y);
    x.rotate(a);
    x.translate(-p.x, -p.y);
  }

  // 一根藤长到 front（0–1）：根上粗、梢上细，深色的边、一侧一道高光
  private stroke(p: VinePath, front: number, thick: number, u: number): void {
    const total = pathLength(p);
    const L = total * front;
    if (L < 0.5) return;
    const x = this.ctx;
    const step = Math.max(1.5, u * 0.004);
    const left: Pt[] = [];
    const right: Pt[] = [];
    const tipLen = u * 0.05;
    for (let s = 0; ; s = Math.min(L, s + step)) {
      const at = pointAt(p, s);
      const wd = (p.width * thick * (1 - 0.5 * (s / total)) * (0.22 + 0.78 * Math.min(1, (L - s) / tipLen))) / 2;
      const nx = -Math.sin(at.angle);
      const ny = Math.cos(at.angle);
      left.push({ x: at.x + nx * wd, y: at.y + ny * wd });
      right.push({ x: at.x - nx * wd, y: at.y - ny * wd });
      if (s >= L) break;
    }
    x.beginPath();
    x.moveTo(left[0].x, left[0].y);
    for (const q of left) x.lineTo(q.x, q.y);
    for (let i = right.length - 1; i >= 0; i--) x.lineTo(right[i].x, right[i].y);
    x.closePath();
    x.fillStyle = p.kind === 'stem' ? '#6b5232' : p.kind === 'arm' ? '#5d6e2e' : '#6f9a3c';
    x.fill();
    x.lineWidth = Math.max(1, u * 0.0022);
    x.strokeStyle = 'rgba(22, 30, 10, 0.7)';
    x.stroke();
    // 一侧的高光
    x.beginPath();
    left.forEach((q, i) => {
      const r = right[i];
      const hx = q.x + (r.x - q.x) * 0.28;
      const hy = q.y + (r.y - q.y) * 0.28;
      if (i === 0) x.moveTo(hx, hy);
      else x.lineTo(hx, hy);
    });
    x.lineWidth = Math.max(0.8, p.width * thick * 0.16);
    x.lineCap = 'round';
    x.strokeStyle = p.kind === 'stem' ? 'rgba(214, 190, 130, 0.55)' : 'rgba(214, 240, 150, 0.5)';
    x.stroke();
  }

  // 卷须：一根细线朝 angle 伸出去，越往梢越卷
  private curl(x0: number, y0: number, angle: number, size: number, turns: number, dir: 1 | -1, u: number, k: number): void {
    const x = this.ctx;
    const n = 28;
    let px = x0;
    let py = y0;
    x.beginPath();
    x.moveTo(px, py);
    for (let i = 1; i <= n; i++) {
      const s = i / n;
      const a = angle + dir * turns * Math.PI * 2 * Math.pow(s, 1.8);
      const ds = (size * (1 - 0.65 * s)) / n * 1.6;
      px += Math.cos(a) * ds;
      py += Math.sin(a) * ds;
      x.lineTo(px, py);
    }
    x.lineWidth = Math.max(0.8, u * 0.0028) * (0.6 + 0.4 * k);
    x.strokeStyle = 'rgba(126, 170, 66, 0.95)';
    x.stroke();
  }

  // 牌：挂在葡萄串里（跟着晃）→ 摘下来飞成一排 → 摊着 → 收回她手里
  private placeTiles(ms: number): void {
    const lay = this.lay!;
    const t = this.o.times;
    const v = lay.vine;
    const { row } = lay;
    const sway = this.swayOf(ms);
    const fruitK = spanT(t.fruit, ms);
    const pickLen = t.pick[1] - t.pick[0];
    const outK = spanT(t.out, ms);
    const u = v.unit;
    const hangScale = v.tw / row.tw;
    for (const f of this.fruits) {
      const slot = { x: row.x[f.row], y: row.y };
      let x = slot.x;
      let y = slot.y;
      let rot = 0;
      let sc = 1;
      let op = 1;
      let skin = 0.3;
      let glow = 0;
      if (f.bunch >= 0) {
        const b = v.bunches[f.bunch];
        // 挂着：串里的位置绕挂的那一点转
        const a = sway[f.bunch];
        const p = b.slots[f.slot];
        const dx = p.x - b.hang.x;
        const dy = p.y - b.hang.y;
        const hx = b.hang.x + dx * Math.cos(a) - dy * Math.sin(a);
        const hy = b.hang.y + dx * Math.sin(a) + dy * Math.cos(a);
        const grow = clamp01((fruitK - b.at * 0.25 - 0.22 - f.slot * 0.07) / 0.42);
        const pk = clamp01(((ms - t.pick[0]) / pickLen - f.order * 0.035) / 0.72);
        const e = smooth(pk);
        // 摘下来先往上一跳，再划一道弧飞到那一排里自己的位置
        const cx = (hx + slot.x) / 2;
        const cy = Math.min(hy, slot.y) - u * 0.14;
        x = (1 - e) * (1 - e) * hx + 2 * (1 - e) * e * cx + e * e * slot.x;
        y = (1 - e) * (1 - e) * hy + 2 * (1 - e) * e * cy + e * e * slot.y;
        rot = a * (1 - e);
        sc = lerp(hangScale * (0.35 + 0.65 * backOut(grow)), 1, e);
        op = pk > 0 ? 1 : smooth(grow * 1.8);
        // 刚结出来时整张牌罩着一层绿（像一颗绿提），熟了褪下去一点，摊开时只剩一点
        skin = lerp(1 - 0.45 * spanT(t.ripe, ms), 0.32, e);
        glow = 0.5 + 0.35 * Math.sin(ms / 240 + f.order);
        if (grow <= 0 && pk <= 0) op = 0;
      } else {
        // 她手里其余的牌：摘果子的时候从她手里飞出来
        const ek = clamp01((ms - (t.pick[0] + pickLen * 0.35)) / (pickLen * 0.65 + 300));
        const e = smooth(ek);
        const h = lay.hand;
        const cx = (h.x + slot.x) / 2;
        const cy = Math.min(h.y, slot.y) - u * 0.08;
        x = (1 - e) * (1 - e) * h.x + 2 * (1 - e) * e * cx + e * e * slot.x;
        y = (1 - e) * (1 - e) * h.y + 2 * (1 - e) * e * cy + e * e * slot.y;
        sc = lerp(0.5, 1, e);
        op = smooth(ek * 1.6);
        skin = 0;
      }
      // 摊开以后从左到右一张张跳一下
      const hop = spanT([t.reveal[0] + 250 + f.row * 55, t.reveal[0] + 250 + f.row * 55 + 320], ms);
      y -= Math.sin(Math.PI * hop) * row.th * 0.16;
      // 收场：收回她手里
      if (outK > 0) {
        const e = smooth(clamp01(outK * 1.25 - f.row * 0.012));
        x = lerp(x, lay.hand.x, e);
        y = lerp(y, lay.hand.y, e);
        sc *= 1 - 0.6 * e;
        op *= 1 - e;
      }
      const s = f.el.style;
      s.opacity = op.toFixed(3);
      s.transform = `translate(${(x - row.tw / 2).toFixed(1)}px, ${(y - row.th / 2).toFixed(1)}px) rotate(${rot.toFixed(4)}rad) scale(${sc.toFixed(4)})`;
      if (f.bunch >= 0) {
        s.setProperty('--skin', skin.toFixed(3));
        s.setProperty('--glow', glow.toFixed(3));
      }
    }
  }
}

// 放一段收获时期的演出；返回收掉它的函数（收掉时不调 onDone、onEnd）
export function playHarvestCut(o: HarvestCutOpts): () => void {
  const cut = new HarvestCut(o);
  return () => cut.cancel();
}
