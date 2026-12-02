import { BUNCH_TILE_W, type Pt, harvestRng } from './harvestPlan';

// 涉谷尧深「收获时期」的画（分镜见 harvestPlan.ts）：粉色天空下的葡萄园（远近几串葡萄、叶子、老枝，远的近的都虚着），
// 正中间一根枝上抽芽、挂出一串葡萄，一颗颗化成牌。全是现画的：先画好几张备用的小图（树皮的纹理、叶子、葡萄），
// 景一次画好分成远、中、近三层（buildVineyard），每一帧只拼正中那一串（节、梗、葡萄、牌）。景按「设计单位」摆：画面长的那一边是 16 个单位，原点在正中——
// 横屏看到中间一条横的，竖屏看到中间一条竖的，中间 9×9 两边都看得到，要紧的东西都摆在那里面。

export interface View {
  w: number; // 画面多大（CSS 像素）
  h: number;
  u: number; // 短边
  d: number; // 一个设计单位多少像素
}

export const viewOf = (w: number, h: number): View => ({ w, h, u: Math.min(w, h), d: Math.max(w, h) / 16 });

const TAU = Math.PI * 2;
export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
export const smooth = (x: number): number => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

type Ctx = CanvasRenderingContext2D;

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return [c, c.getContext('2d')!];
}

// 能不能用 ctx.filter 糊一下（Safari 不行：不糊，照样画）
const canBlur = (x: Ctx): boolean => 'filter' in x;

// ---------- 纹理 ----------

// 首尾相接的值噪声，几层叠起来（0–1）
function fbm(size: number, seed: number, base: number, oct: number): Float32Array {
  const rnd = harvestRng(seed);
  const out = new Float32Array(size * size);
  let amp = 1;
  let tot = 0;
  for (let o = 0; o < oct; o++) {
    const cells = base << o;
    const g = Float32Array.from({ length: cells * cells }, () => rnd());
    const cs = size / cells;
    for (let y = 0; y < size; y++) {
      const fy = y / cs;
      const iy = Math.floor(fy);
      const ty = fy - iy;
      const sy = ty * ty * (3 - 2 * ty);
      const y0 = (iy % cells) * cells;
      const y1 = ((iy + 1) % cells) * cells;
      for (let x = 0; x < size; x++) {
        const fx = x / cs;
        const ix = Math.floor(fx);
        const tx = fx - ix;
        const sx = tx * tx * (3 - 2 * tx);
        const x0 = ix % cells;
        const x1 = (ix + 1) % cells;
        const a = g[y0 + x0];
        const b = g[y0 + x1];
        const c = g[y1 + x0];
        const d = g[y1 + x1];
        out[y * size + x] += amp * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
      }
    }
    tot += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

type Rgb = [number, number, number];
const mix = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

function texture(size: number, color: (i: number) => Rgb): HTMLCanvasElement {
  const [c, x] = canvas(size, size);
  const img = x.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const [r, g, b] = color(i);
    img.data[i * 4] = r;
    img.data[i * 4 + 1] = g;
    img.data[i * 4 + 2] = b;
    img.data[i * 4 + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return c;
}

// 树皮：橄榄褐的底，深一块浅一块，上面一道道弯弯曲曲的裂纹
function barkTex(): HTMLCanvasElement {
  const N = 512;
  const a = fbm(N, 5, 5, 4);
  const b = fbm(N, 17, 22, 3);
  const c = fbm(N, 41, 3, 2);
  const dark: Rgb = [42, 30, 19];
  const mid: Rgb = [100, 80, 49];
  const light: Rgb = [152, 128, 84];
  const groove: Rgb = [30, 21, 13];
  return texture(N, (i) => {
    const n = clamp01((a[i] * 0.5 + b[i] * 0.28 + c[i] * 0.22 - 0.5) * 2.5 + 0.5);
    const col = n < 0.5 ? mix(dark, mid, n / 0.5) : mix(mid, light, (n - 0.5) / 0.5);
    // 裂纹：细噪声过半的那条线上压一道深色
    const crack = 1 - smooth(Math.abs(b[i] - 0.5) / 0.022);
    return mix(col, groove, crack * 0.3);
  });
}

// ---------- 叶子 ----------

interface LeafLook {
  r: number; // 一个单位多少像素（从叶柄到叶尖是 LEAF_REACH 个单位）
  light: string;
  dark: string;
  vein: string;
  edge: string;
  plump: number; // 裂片的边往外鼓多少（0 是直边的尖叶子）
  teeth: number; // 锯齿多深（0 是没有）
  flat?: boolean; // 平涂的两色叶子（芽上的那种）
}

// 一片五裂的叶子（葡萄叶、槭叶那种）。坐标：叶柄接在 (0, 0)，叶尖朝下在 (0, LEAF_REACH)，一个单位差不多是半个叶宽。
// 画出来的小图里叶柄在 (w / 2, LEAF_PAD + LEAF_TOP × r)
const LEAF_PAD = 6;
export const LEAF_REACH = 1.3;
const LEAF_TOP = 0.26; // 底下两片裂片翘过叶柄多少
// 右半边的轮廓，从叶尖绕回叶柄：裂片的尖、裂口交替
const LEAF_HALF: [number, number][] = [
  [0, 1.3],
  [0.25, 0.8],
  [0.96, 0.92],
  [0.4, 0.46],
  [0.92, 0.04],
  [0.3, -0.22],
  [0, 0.06],
];
const LEAF_TIPS: [number, number][] = [
  [0, 1.3],
  [0.96, 0.92],
  [-0.96, 0.92],
  [0.92, 0.04],
  [-0.92, 0.04],
];
const LEAF_FOLDS: [number, number][] = [
  [0.25, 0.8],
  [-0.25, 0.8],
  [0.4, 0.46],
  [-0.4, 0.46],
];

function leafOutline(o: LeafLook): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < LEAF_HALF.length - 1; i++) {
    const [x0, y0] = LEAF_HALF[i];
    const [x1, y1] = LEAF_HALF[i + 1];
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    const len = Math.hypot(x1 - x0, y1 - y0);
    // 往外：离叶心远的那一边
    let nx = -(y1 - y0) / len;
    let ny = (x1 - x0) / len;
    if (nx * mx + ny * (my - 0.5) < 0) {
      nx = -nx;
      ny = -ny;
    }
    const last = i === LEAF_HALF.length - 2;
    const bulge = (last ? -0.12 : o.plump) * len;
    const qx = mx + nx * bulge;
    const qy = my + ny * bulge;
    const n = Math.max(6, Math.round(len * 26));
    const teeth = o.teeth > 0 && !last ? Math.max(2, Math.round(len * 8)) : 0;
    for (let j = 0; j < n; j++) {
      const t = j / n;
      const u = 1 - t;
      let px = u * u * x0 + 2 * u * t * qx + t * t * x1;
      let py = u * u * y0 + 2 * u * t * qy + t * t * y1;
      if (teeth) {
        // 一个个小尖：两头（裂片的尖、裂口）不加
        const k = o.teeth * (1 - Math.abs(((t * teeth) % 1) - 0.5) * 2) * Math.sin(Math.PI * t);
        px += nx * k;
        py += ny * k;
      }
      pts.push([px, py]);
    }
  }
  pts.push([0, 0.06]);
  return [...pts, ...pts.slice(1, -1).reverse().map(([x, y]) => [-x, y] as [number, number])];
}

function leafSprite(o: LeafLook): HTMLCanvasElement {
  const R = o.r;
  const W = R * 2 + LEAF_PAD * 2;
  const H = R * (LEAF_TOP + LEAF_REACH) + LEAF_PAD * 2;
  const [c, x] = canvas(W, H);
  const at = (ux: number, uy: number): [number, number] => [W / 2 + ux * R, LEAF_PAD + (LEAF_TOP + uy) * R];
  x.beginPath();
  leafOutline(o).forEach(([ux, uy], i) => {
    const [px, py] = at(ux, uy);
    if (i) x.lineTo(px, py);
    else x.moveTo(px, py);
  });
  x.closePath();
  x.lineJoin = 'round';
  const [ax, ay] = at(0, 0.03);
  if (o.flat) {
    x.fillStyle = o.light;
    x.fill();
    x.save();
    x.clip();
    x.fillStyle = o.dark;
    x.fillRect(W / 2, 0, W, H);
    x.restore();
    x.lineWidth = Math.max(1, R * 0.035);
    x.strokeStyle = o.edge;
    x.stroke();
    x.strokeStyle = o.vein;
    x.lineWidth = Math.max(1, R * 0.03);
    x.lineCap = 'round';
    for (const [tx, ty] of LEAF_TIPS) {
      const [px, py] = at(tx * 0.8, ty * 0.84);
      x.beginPath();
      x.moveTo(ax, ay);
      x.lineTo(px, py);
      x.stroke();
    }
    return c;
  }
  const [gx, gy] = at(0, 0.42);
  const g = x.createRadialGradient(gx, gy, R * 0.05, gx, gy + R * 0.1, R * 1.08);
  g.addColorStop(0, o.light);
  g.addColorStop(0.42, o.light);
  g.addColorStop(1, o.dark);
  x.fillStyle = g;
  x.fill();
  x.save();
  x.clip();
  x.lineCap = 'round';
  // 裂片之间压一道暗的：叶面是一褶一褶的
  for (const [fx, fy] of LEAF_FOLDS) {
    const [tx, ty] = at(fx, fy);
    const fold = x.createLinearGradient(ax, ay, tx, ty);
    fold.addColorStop(0, 'rgba(24, 76, 10, 0)');
    fold.addColorStop(1, 'rgba(24, 76, 10, 0.42)');
    x.strokeStyle = fold;
    x.lineWidth = R * 0.2;
    x.beginPath();
    x.moveTo(ax, ay);
    x.lineTo(tx, ty);
    x.stroke();
  }
  // 叶脉：从叶柄伸到每个裂片的尖，两边再分小脉
  x.strokeStyle = o.vein;
  for (const [ux, uy] of LEAF_TIPS) {
    const [tx, ty] = at(ux * 0.97, uy * 0.97);
    const side = Math.sign(ux);
    x.lineWidth = Math.max(1, R * (ux === 0 ? 0.034 : 0.026));
    x.beginPath();
    x.moveTo(ax, ay);
    x.quadraticCurveTo((ax + tx) / 2 + side * R * 0.04, (ay + ty) / 2 - R * 0.05, tx, ty);
    x.stroke();
    x.lineWidth = Math.max(0.8, R * 0.013);
    const dx = tx - ax;
    const dy = ty - ay;
    for (const f of [0.3, 0.46, 0.62, 0.78]) {
      for (const sd of [1, -1]) {
        const bx = ax + dx * f;
        const by = ay + dy * f;
        const a = Math.atan2(dy, dx) + sd * 0.62;
        const l = R * 0.3 * (1.1 - f);
        x.beginPath();
        x.moveTo(bx, by);
        x.lineTo(bx + Math.cos(a) * l, by + Math.sin(a) * l);
        x.stroke();
      }
    }
  }
  // 左上角一点光
  const [hx, hy] = at(-0.4, 0.3);
  const hl = x.createRadialGradient(hx, hy, 0, hx, hy, R * 0.8);
  hl.addColorStop(0, 'rgba(255, 255, 200, 0.26)');
  hl.addColorStop(1, 'rgba(255, 255, 200, 0)');
  x.fillStyle = hl;
  x.fillRect(0, 0, W, H);
  x.restore();
  x.lineWidth = Math.max(1, R * 0.016);
  x.strokeStyle = o.edge;
  x.stroke();
  return c;
}

// 把叶子画到 (px, py)：叶柄在那里，叶尖朝 angle（0 朝右，往下是正），从叶柄到叶尖 size 那么长
function drawLeaf(x: Ctx, sp: HTMLCanvasElement, px: number, py: number, angle: number, size: number, squash = 1): void {
  const R = (sp.width - LEAF_PAD * 2) / 2;
  const k = size / (R * LEAF_REACH);
  x.save();
  x.translate(px, py);
  x.rotate(angle - Math.PI / 2);
  x.scale(k * squash, k);
  x.drawImage(sp, -sp.width / 2, -(LEAF_PAD + LEAF_TOP * R));
  x.restore();
}

// ---------- 葡萄 ----------

function grapeSprite(core: string, body: string, rim: string, line: string): HTMLCanvasElement {
  const [c, x] = canvas(64, 64);
  const g = x.createRadialGradient(26, 24, 2, 31, 31, 30);
  g.addColorStop(0, core);
  g.addColorStop(0.5, body);
  g.addColorStop(1, rim);
  x.fillStyle = g;
  x.beginPath();
  x.arc(32, 32, 29, 0, TAU);
  x.fill();
  x.lineWidth = 2;
  x.strokeStyle = line;
  x.stroke();
  x.fillStyle = 'rgba(255, 255, 255, 0.9)';
  x.beginPath();
  x.ellipse(23, 20, 7, 4.2, -0.6, 0, TAU);
  x.fill();
  return c;
}

export interface BunchGrape {
  x: number; // 相对串顶，单位是葡萄的半径
  y: number;
  r: number;
  o: number; // 从上到下排第几（0–1）：先鼓起来的在上面
  deep: boolean; // 靠边、靠里的颜色深一点
}

// 一串葡萄怎么排：蜂窝那样挤着，上面圆圆的肩，往下收成一个尖。half：最宽的地方半宽几颗；rows：多少行
export function packBunch(rnd: () => number, half: number, rows: number): BunchGrape[] {
  const out: BunchGrape[] = [];
  const step = 1.7;
  for (let j = 0; j < rows; j++) {
    const f = j / Math.max(1, rows - 1);
    const wide = f < 0.24 ? 0.55 + 0.45 * Math.sin((f / 0.24) * (Math.PI / 2)) : Math.pow(1 - (f - 0.24) / 0.76, 0.8);
    const hw = Math.max(0.2, half * wide) * step;
    for (let gx = -hw + ((j % 2) * step) / 2; gx <= hw + 0.01; gx += step) {
      const edge = Math.abs(gx) / (hw + 0.5);
      out.push({ x: gx + (rnd() - 0.5) * 0.5, y: 1 + j * step * 0.84 + (rnd() - 0.5) * 0.4, r: 0.94 + rnd() * 0.3, o: f * 0.85 + rnd() * 0.15, deep: edge > 0.62 || rnd() < 0.22 });
    }
  }
  // 画的时候靠边的先画，中间的压在上面
  return out.sort((a, b) => Math.abs(b.x) * 0.6 - b.y * 0.1 - (Math.abs(a.x) * 0.6 - a.y * 0.1));
}

// 一整串熟了的绿提（特写那一幕用）
function bunchSprite(A: { grapeY: HTMLCanvasElement; grapeD: HTMLCanvasElement }, seed: number, half: number, rows: number): HTMLCanvasElement {
  const rnd = harvestRng(seed);
  const gr = 21;
  const grapes = packBunch(rnd, half, rows);
  const W = (half * 1.7 * 2 + 4) * gr;
  const H = (rows * 1.7 * 0.84 + 4) * gr;
  const [c, x] = canvas(W, H);
  for (const g of grapes) {
    const r = g.r * gr;
    x.drawImage(g.deep ? A.grapeD : A.grapeY, W / 2 + g.x * gr - r, gr + g.y * gr - r, r * 2, r * 2);
  }
  // 整串透着光
  x.globalCompositeOperation = 'source-atop';
  const g = x.createRadialGradient(W * 0.42, H * 0.3, 0, W * 0.45, H * 0.4, H * 0.62);
  g.addColorStop(0, 'rgba(255, 255, 226, 0.22)');
  g.addColorStop(0.55, 'rgba(255, 255, 226, 0)');
  g.addColorStop(1, 'rgba(110, 104, 20, 0.3)');
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  return c;
}

function glowSprite(rgb: string): HTMLCanvasElement {
  const [c, x] = canvas(96, 96);
  const g = x.createRadialGradient(48, 48, 0, 48, 48, 48);
  g.addColorStop(0, `rgba(${rgb}, 1)`);
  g.addColorStop(0.3, `rgba(${rgb}, 0.45)`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  x.fillStyle = g;
  x.fillRect(0, 0, 96, 96);
  return c;
}

function sparkSprite(): HTMLCanvasElement {
  const [c, x] = canvas(48, 48);
  const g = x.createRadialGradient(24, 24, 0, 24, 24, 24);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 48, 48);
  x.fillStyle = 'rgba(255,255,255,0.96)';
  x.beginPath();
  x.moveTo(24, 1);
  x.quadraticCurveTo(26, 22, 47, 24);
  x.quadraticCurveTo(26, 26, 24, 47);
  x.quadraticCurveTo(22, 26, 1, 24);
  x.quadraticCurveTo(22, 22, 24, 1);
  x.fill();
  return c;
}

// 一张牌底下那一团虚的影子：牌在 (24, 24) 起 48×72 那一块
function shadeSprite(): HTMLCanvasElement {
  const [c, x] = canvas(96, 120);
  x.shadowColor = 'rgba(64, 22, 54, 1)';
  x.shadowBlur = 12;
  x.shadowOffsetX = 1000;
  x.fillStyle = '#000';
  x.beginPath();
  x.roundRect(24 - 1000, 24, 48, 72, 7);
  x.fill();
  return c;
}

// ---------- 备用的小图 ----------

export interface Art {
  bark: HTMLCanvasElement;
  ivy: HTMLCanvasElement[]; // 远处一片片的小叶子（深）
  vine: HTMLCanvasElement[]; // 大片的葡萄叶（亮）
  grapeY: HTMLCanvasElement; // 熟了：透亮的黄绿
  grapeD: HTMLCanvasElement; // 熟了，深一点的
  bunch: HTMLCanvasElement[];
  glow: HTMLCanvasElement;
  white: HTMLCanvasElement;
  spark: HTMLCanvasElement;
  shade: HTMLCanvasElement; // 牌底下的影子
}

let ART: Art | null = null;

export function harvestArt(): Art {
  if (ART) return ART;
  const grapeY = grapeSprite('#fffee6', '#f5f094', '#cbc654', 'rgba(126, 120, 34, 0.7)');
  const grapeD = grapeSprite('#fbf8c0', '#e4dc72', '#aeaa40', 'rgba(112, 108, 30, 0.75)');
  const ivy = (light: string, dark: string): HTMLCanvasElement => leafSprite({ r: 44, light, dark, vein: 'rgba(160, 208, 100, 0.5)', edge: 'rgba(14, 42, 12, 0.8)', plump: 0.16, teeth: 0.035 });
  ART = {
    bark: barkTex(),
    ivy: [ivy('#559c36', '#2b6423'), ivy('#43862f', '#215020'), ivy('#6eb23e', '#3a7a28')],
    vine: [
      leafSprite({ r: 200, light: '#c9ec56', dark: '#4c9623', vein: 'rgba(238, 251, 156, 0.92)', edge: 'rgba(40, 92, 18, 0.85)', plump: 0.2, teeth: 0.05 }),
      leafSprite({ r: 200, light: '#b4e04a', dark: '#40891f', vein: 'rgba(228, 246, 144, 0.92)', edge: 'rgba(34, 82, 16, 0.85)', plump: 0.17, teeth: 0.055 }),
    ],
    grapeY,
    grapeD,
    bunch: [bunchSprite({ grapeY, grapeD }, 5, 3.2, 12), bunchSprite({ grapeY, grapeD }, 9, 2.6, 13), bunchSprite({ grapeY, grapeD }, 14, 3.6, 10)],
    glow: glowSprite('255, 255, 190'),
    white: glowSprite('255, 255, 255'),
    spark: sparkSprite(),
    shade: shadeSprite(),
  };
  return ART;
}

// 一张纹理铺满：按 scale 放大，挪 (ox, oy)（都是当前坐标系里的量）
const patterns = new WeakMap<Ctx, Map<HTMLCanvasElement, CanvasPattern>>();
function patternOf(x: Ctx, tex: HTMLCanvasElement, scale: number, ox = 0, oy = 0): CanvasPattern {
  let m = patterns.get(x);
  if (!m) patterns.set(x, (m = new Map()));
  let p = m.get(tex);
  if (!p) m.set(tex, (p = x.createPattern(tex, 'repeat')!));
  p.setTransform(new DOMMatrix([scale, 0, 0, scale, ox, oy]));
  return p;
}

// ---------- 枝、卷须 ----------

// 沿着一串点画一条两头粗细不一样的带子（树干、枝、藤）。width(i) 是那一点多宽；返回左右两边的点
function ribbonOf(pts: Pt[], width: (i: number) => number): { L: Pt[]; R: Pt[] } {
  const L: Pt[] = [];
  const R: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    const w = width(i) / 2;
    L.push({ x: pts[i].x + nx * w, y: pts[i].y + ny * w });
    R.push({ x: pts[i].x - nx * w, y: pts[i].y - ny * w });
  }
  return { L, R };
}

function tracePoly(x: Ctx, L: Pt[], R: Pt[]): void {
  x.beginPath();
  x.moveTo(L[0].x, L[0].y);
  for (let i = 1; i < L.length; i++) x.lineTo(L[i].x, L[i].y);
  for (let i = R.length - 1; i >= 0; i--) x.lineTo(R[i].x, R[i].y);
  x.closePath();
}

// 卷须：一根细线朝 angle 伸出去，越往梢越卷
function curl(x: Ctx, x0: number, y0: number, angle: number, size: number, turns: number, dir: number): void {
  const n = 26;
  let px = x0;
  let py = y0;
  x.beginPath();
  x.moveTo(px, py);
  for (let i = 1; i <= n; i++) {
    const s = i / n;
    const a = angle + dir * turns * TAU * Math.pow(s, 1.7);
    const ds = ((size * (1 - 0.6 * s)) / n) * 1.6;
    px += Math.cos(a) * ds;
    py += Math.sin(a) * ds;
    x.lineTo(px, py);
  }
  x.stroke();
}

function bezierPts(p: [number, number][], n: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push({
      x: u * u * u * p[0][0] + 3 * u * u * t * p[1][0] + 3 * u * t * t * p[2][0] + t * t * t * p[3][0],
      y: u * u * u * p[0][1] + 3 * u * u * t * p[1][1] + 3 * u * t * t * p[2][1] + t * t * t * p[3][1],
    });
  }
  return out;
}

// 一根老枝：树皮、深色的边、底下一道暗影。pts 是中线，w0、w1 两头多粗，疙疙瘩瘩的
function oldBranch(x: Ctx, A: Art, pts: Pt[], w0: number, w1: number, seed: number): void {
  const n = pts.length - 1;
  const plain = (i: number): number => lerp(w0, w1, i / n);
  const rb = ribbonOf(pts, (i) => plain(i) * (1 + 0.13 * Math.sin((i / n) * 11 + seed) + 0.07 * Math.sin((i / n) * 29 + seed * 2)));
  tracePoly(x, rb.L, rb.R);
  x.lineJoin = 'round';
  x.lineWidth = 0.09;
  x.strokeStyle = '#1f150c';
  x.stroke();
  x.fillStyle = patternOf(x, A.bark, 2.4 / A.bark.width, seed * 0.37, seed * 0.11);
  x.fill();
  x.save();
  x.clip();
  // 底下背光，上沿一道亮
  for (const [off, w, color] of [
    [0.3, 0.5, 'rgba(14, 8, 3, 0.5)'],
    [-0.3, 0.22, 'rgba(255, 220, 160, 0.12)'],
  ] as const) {
    x.beginPath();
    pts.forEach((p, i) => {
      const y = p.y + plain(i) * off;
      if (i) x.lineTo(p.x, y);
      else x.moveTo(p.x, y);
    });
    x.lineWidth = Math.max(w0, w1) * w;
    x.strokeStyle = color;
    x.stroke();
  }
  x.restore();
}

// 在设计坐标里画：原点在画面正中，一个单位 v.d 像素。四边各多画 pad 像素（镜头晃的时候不露边），分辨率是 scale 倍
function designCanvas(v: View, scale: number, pad: number): [HTMLCanvasElement, Ctx] {
  const [c, x] = canvas((v.w + pad * 2) * scale, (v.h + pad * 2) * scale);
  x.setTransform(scale * v.d, 0, 0, scale * v.d, scale * (v.w / 2 + pad), scale * (v.h / 2 + pad));
  return [c, x];
}

// ---------- 葡萄园：一层盖上来时已经铺好的景 ----------

// 正中那一串挂在哪（画面上的像素，左上角是原点）：cx 串的正中，top 串顶（穗轴挂在枝上的地方），th 一张牌多高
export interface BunchFrame {
  cx: number;
  top: number;
  th: number;
}

const hexRgb = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const rgbCss = (c: Rgb, a = 1): string => `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${a.toFixed(3)})`;
// 两个颜色（#rrggbb）之间
export const mixHex = (a: string, b: string, k: number, alpha = 1): string => rgbCss(mix(hexRgb(a), hexRgb(b), clamp01(k)), alpha);

// 景分三层，镜头晃的时候错开着动（远的动得少，近的动得多）：
// back 天空、远处、中间一层（都虚着，半分辨率就够）；mid 正中那根老枝、枝上的叶子、同一根枝上挂着的几串（清楚的，正中那一串挂在这一层上）；
// front 最前面虚着的大叶子、一串大葡萄（半分辨率）。三张都比画面大一圈：四边各多 pad 像素
export interface Vineyard {
  back: HTMLCanvasElement;
  mid: HTMLCanvasElement;
  front: HTMLCanvasElement;
  pad: number;
}

// 整幅景。f：正中那一串挂在哪
export function buildVineyard(v: View, dpr: number, A: Art, seed: number, f: BunchFrame): Vineyard {
  const rnd = harvestRng(seed ^ 0x51c3);
  const pad = Math.ceil(Math.max(v.w, v.h) * 0.03);
  const lo = Math.max(0.5, dpr * 0.5);
  const [back, bx] = designCanvas(v, lo, pad);
  const [mid, mx] = designCanvas(v, dpr, pad);
  const [front, fx] = designCanvas(v, lo, pad);
  // 现在画在哪一张上、那一张的分辨率
  let x = bx;
  let sc = lo;
  // 看得到的半宽、半高（摆东西照这个），连多画的那一圈（铺满照这个）
  const ew = v.w / 2 / v.d;
  const eh = v.h / 2 / v.d;
  const hw = ew + pad / v.d;
  const hh = eh + pad / v.d;
  // 串顶在设计坐标里的位置
  const H = { x: (f.cx - v.w / 2) / v.d, y: (f.top - v.h / 2) / v.d };
  const thU = f.th / v.d;
  const blur = (px: number): void => {
    if (canBlur(x)) x.filter = px > 0 ? `blur(${(px * v.d * sc).toFixed(1)}px)` : 'none';
  };
  const fill = (style: string | CanvasGradient): void => {
    x.fillStyle = style;
    x.fillRect(-hw - 1, -hh - 1, hw * 2 + 2, hh * 2 + 2);
  };

  // 天空：上面淡粉，往下粉里透一点紫；串背后亮一团暖光
  const sky = x.createLinearGradient(0, -eh, 0, eh);
  sky.addColorStop(0, '#fbd8e5');
  sky.addColorStop(0.45, '#f5bdd5');
  sky.addColorStop(1, '#e6a8d6');
  fill(sky);
  const sun = x.createRadialGradient(H.x, H.y + thU * 1.8, 0, H.x, H.y + thU * 1.8, 7.5);
  sun.addColorStop(0, 'rgba(255, 246, 232, 0.85)');
  sun.addColorStop(0.45, 'rgba(255, 236, 236, 0.35)');
  sun.addColorStop(1, 'rgba(255, 236, 236, 0)');
  fill(sun);

  // 很远的光斑
  blur(0.12);
  for (let i = 0; i < 18; i++) {
    const r = 0.5 + rnd() * 1.3;
    x.globalAlpha = 0.12 + rnd() * 0.22;
    x.drawImage(A.white, (rnd() - 0.5) * hw * 2 - r, (rnd() - 0.5) * hh * 2 - r, r * 2, r * 2);
  }
  x.globalAlpha = 1;

  const bunch = (px: number, py: number, size: number, which: number, tilt: number, glow = 0.3): void => {
    const sp = A.bunch[which % A.bunch.length];
    const w = (size * sp.width) / sp.height;
    x.save();
    x.translate(px, py);
    x.rotate(tilt);
    if (glow > 0) {
      x.globalAlpha = glow;
      x.drawImage(A.glow, -size * 0.7, -size * 0.15, size * 1.4, size * 1.4);
      x.globalAlpha = 1;
    }
    x.drawImage(sp, -w / 2, 0, w, size);
    x.restore();
  };
  const leaf = (px: number, py: number, angle: number, size: number, sp: HTMLCanvasElement): void => drawLeaf(x, sp, px, py, angle, size);
  const vine = (pts: [number, number][], w: number, color: string): void => {
    x.strokeStyle = color;
    x.lineWidth = w;
    x.lineCap = 'round';
    x.beginPath();
    x.moveTo(pts[0][0], pts[0][1]);
    x.bezierCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1], pts[3][0], pts[3][1]);
    x.stroke();
  };
  // 离正中那一串远一点的地方（远处的小串别挡在它背后）
  const aside = (): [number, number] => {
    for (let i = 0; i < 20; i++) {
      const px = (rnd() - 0.5) * (hw * 2 + 1);
      const py = -hh - 0.6 + rnd() * (hh * 2 - 1);
      if (Math.abs(px - H.x) > 2.6 + thU || py > H.y + thU * 5) return [px, py];
    }
    return [H.x + (rnd() < 0.5 ? -1 : 1) * (3 + thU), -hh];
  };
  const haze = (a: number): void => {
    x.filter = 'none';
    fill(`rgba(246, 200, 222, ${a})`);
  };

  // 远处：细细的藤、一串串小葡萄、几片小叶子，糊得最厉害，蒙一层粉
  blur(0.1);
  vine([[-hw - 1, -eh * 0.55], [-hw * 0.3, -eh * 0.2], [hw * 0.3, -eh * 0.75], [hw + 1, -eh * 0.4]], 0.18, 'rgba(110, 72, 92, 0.7)');
  vine([[-hw - 1, eh * 0.35], [-hw * 0.2, eh * 0.1], [hw * 0.4, eh * 0.55], [hw + 1, eh * 0.2]], 0.14, 'rgba(110, 72, 92, 0.6)');
  for (let i = 0; i < 9; i++) {
    const [px, py] = aside();
    leaf(px + 0.3, py - 0.1, Math.PI * (0.2 + rnd() * 0.6), 0.9 + rnd() * 0.6, A.ivy[i % A.ivy.length]);
  }
  for (let i = 0; i < 10; i++) {
    const [px, py] = aside();
    bunch(px, py, 1.3 + rnd() * 0.9, i, (rnd() - 0.5) * 0.2, 0.2);
  }
  // 下半截远处那根藤上挂着的一排小串
  for (let i = 0; i < 7; i++) {
    const px = -ew + ((i + 0.5) / 7) * ew * 2 + (rnd() - 0.5) * 0.8;
    if (Math.abs(px - H.x) < 1.6 + thU) continue;
    const py = eh * (0.18 + 0.3 * Math.sin((px / ew) * 1.4 + 0.6) * 0.5) + (rnd() - 0.5) * 0.4;
    bunch(px, py, 1.1 + rnd() * 0.7, i + 1, (rnd() - 0.5) * 0.2, 0.2);
  }
  haze(0.4);

  // 中间一层：两边几串大一点的、几片叶子，糊得轻一点
  blur(0.045);
  const side = Math.max(2.8 + thU * 1.6, Math.min(ew - 0.6, 5.2));
  const mids: [number, number, number, number][] = [
    [-side, -eh * 0.35, 2.8, 0],
    [side + 0.3, -eh * 0.15, 2.5, 1],
    [-side - 1.4, eh * 0.25, 2.3, 2],
    [side + 1.6, eh * 0.3, 2.6, 0],
  ];
  for (const [px, py, size, which] of mids) {
    leaf(px + 0.5, py - 0.2, -Math.PI * (0.25 + rnd() * 0.5), 1.6 + rnd() * 0.5, A.vine[which % 2]);
    bunch(px, py, size, which, (rnd() - 0.5) * 0.16);
  }
  haze(0.12);
  blur(0);

  // ---- 中间那一张：正中那根老枝，清楚的，从左边横过来，正好从串顶上面过 ----
  x = mx;
  sc = dpr;
  const pts = bezierPts(
    [
      [-hw - 1.5, H.y - 1.6],
      [-hw * 0.4, H.y - 0.3],
      [hw * 0.35, H.y + 0.2],
      [hw + 1.5, H.y - 1.4],
    ],
    40,
  );
  let near = 0;
  pts.forEach((p, i) => {
    if (Math.abs(p.x - H.x) < Math.abs(pts[near].x - H.x)) near = i;
  });
  const lift = H.y - pts[near].y - 0.12;
  for (const p of pts) p.y += lift;
  x.save();
  x.shadowColor = 'rgba(70, 30, 60, 0.35)';
  x.shadowBlur = v.d * sc * 0.18;
  x.shadowOffsetY = v.d * sc * 0.08;
  oldBranch(x, A, pts, 0.5, 0.36, 7);
  x.restore();
  // 枝上几片叶子往上翻着，不挡串；一根卷须
  const at = (dx: number): Pt => {
    let best = pts[0];
    for (const p of pts) if (Math.abs(p.x - (H.x + dx)) < Math.abs(best.x - (H.x + dx))) best = p;
    return best;
  };
  x.save();
  x.shadowColor = 'rgba(60, 24, 60, 0.35)';
  x.shadowBlur = v.d * sc * 0.14;
  x.shadowOffsetY = v.d * sc * 0.05;
  for (const [dx, ang, size, which] of [
    [-2.1 - thU * 0.4, -Math.PI * 0.78, 2.0, 0],
    [2.0 + thU * 0.4, -Math.PI * 0.2, 1.8, 1],
    [-3.6 - thU * 0.4, -Math.PI * 0.6, 1.5, 1],
  ] as const) {
    const p = at(dx);
    leaf(p.x, p.y - 0.15, ang, size, A.vine[which]);
  }
  x.restore();
  x.strokeStyle = '#7d9b3c';
  x.lineWidth = 0.045;
  const tp = at(1.6 + thU * 0.3);
  curl(x, tp.x, tp.y + 0.1, Math.PI * 0.35, 0.9, 1.6, -1);

  // 同一根枝上左右挂着的几串小一点的，比正中那串远一点、稍稍虚着
  blur(0.03);
  for (const [dx, size, which, tilt] of [
    [-3.3 - thU * 0.9, 2.3, 1, 0.05],
    [3.2 + thU * 0.9, 2.0, 0, -0.06],
    [-5.4 - thU * 0.9, 1.7, 2, 0.08],
    [5.3 + thU * 0.9, 2.4, 1, -0.04],
  ] as const) {
    const p = at(dx);
    x.strokeStyle = '#6f8f36';
    x.lineWidth = 0.06;
    x.beginPath();
    x.moveTo(p.x, p.y);
    x.lineTo(p.x + 0.05, p.y + 0.35);
    x.stroke();
    bunch(p.x + 0.05, p.y + 0.3, size, which, tilt, 0.25);
  }
  blur(0);

  // ---- 最前面那一张：几片大叶子、一串大葡萄，糊得最厉害（景深） ----
  x = fx;
  sc = lo;
  blur(0.16);
  x.globalAlpha = 0.96;
  leaf(-ew + 0.4, eh + 0.6, -Math.PI * 0.32, 4.4, A.vine[0]);
  leaf(ew - 0.2, -eh - 0.8, Math.PI * 0.72, 3.8, A.vine[1]);
  bunch(ew - 0.6, eh - 2.6, 4.6, 2, -0.12, 0.15);
  leaf(ew + 0.6, eh + 0.2, -Math.PI * 0.75, 3.6, A.vine[0]);
  x.globalAlpha = 1;
  blur(0);
  return { back, mid, front, pad };
}

// 景上飘着的光点（每一帧画）：慢慢往上飘，一闪一闪
export function paintMotes(x: Ctx, v: View, sec: number, A: Art, alpha: number): void {
  if (alpha <= 0.01) return;
  x.save();
  x.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 22; i++) {
    const fx = ((i * 0.618 + 0.13) % 1) * v.w + Math.sin(sec * 0.6 + i * 1.7) * v.d * 0.4;
    const fy = v.h - (((sec * (0.03 + (i % 5) * 0.008) + i * 0.377) % 1) * (v.h + v.d) - v.d * 0.5);
    const tw = 0.5 + 0.5 * Math.sin(sec * 2.1 + i * 2.3);
    const r = v.d * (0.08 + (i % 4) * 0.035) * (0.6 + tw * 0.6);
    x.globalAlpha = alpha * (0.25 + tw * 0.5);
    x.drawImage(A.spark, fx - r, fy - r, r * 2, r * 2);
  }
  x.restore();
}

// ---------- 正中那一串：节、梗 ----------

// 穗轴的中线（牌高为单位，串顶在 (0, 0)，y 往下）：弯弯的，稍稍往右斜
export const rachisX = (y: number): number => 0.045 * (Math.sin(1.5 * y + 0.5) - Math.sin(0.5)) + 0.035 * y;

// 一根果梗从穗轴上哪里分出去（tip：果梗接到的那一颗的顶上，牌高为单位）。离穗轴越远分得越高，
// 果梗斜斜地伸出去再垂下来（不是一根横杠）
export function stemFork(tip: Pt): Pt {
  const y = Math.max(0.1, tip.y - 0.16 - 0.42 * Math.abs(tip.x - rachisX(tip.y)));
  return { x: rachisX(y), y };
}

// 果梗接到哪（这一颗、这一张的顶上，牌高为单位）、长出来多少（0–1）
export interface StemTip extends Pt {
  grow: number;
}

// 穗轴和果梗（已经挪到串顶、转好了；一个单位 th 像素）。grow 穗轴长出来多少；ripe 熟了多少（梗也老一点）；
// cut 果梗断开了多少（往下掉的时候缩回穗轴上）
export function paintStems(x: Ctx, th: number, tips: StemTip[], grow: number, ripe: number, cut: number, alpha: number): void {
  if (grow <= 0.01 || alpha <= 0.01 || !tips.length) return;
  const forks = tips.map(stemFork);
  const len = Math.max(0.35, ...forks.map((f) => f.y + 0.1));
  const L = len * grow;
  x.save();
  x.globalAlpha = alpha;
  x.lineCap = 'round';
  x.lineJoin = 'round';
  // 果梗：画在穗轴后面，从穗轴里伸出来；斜着出去、弯下来接到顶上（二次曲线，还在长的只画到 k）
  x.lineWidth = Math.max(1, th * 0.026);
  x.strokeStyle = mixHex('#7cae42', '#94a646', ripe);
  x.beginPath();
  tips.forEach((t, i) => {
    const J = forks[i];
    const k = t.grow * (1 - cut);
    if (k <= 0.01 || J.y > L) return;
    const C = { x: t.x, y: J.y + (t.y - J.y) * 0.3 };
    const c1 = { x: lerp(J.x, C.x, k), y: lerp(J.y, C.y, k) };
    const c2 = { x: lerp(C.x, t.x, k), y: lerp(C.y, t.y, k) };
    x.moveTo(J.x * th, J.y * th);
    x.quadraticCurveTo(c1.x * th, c1.y * th, lerp(c1.x, c2.x, k) * th, lerp(c1.y, c2.y, k) * th);
  });
  x.stroke();
  // 穗轴：上粗下细，上面一截老一点（褐绿），往下嫩绿；还在长的那一头收成一个尖
  const n = 18;
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const y = (i / n) * L;
    pts.push({ x: rachisX(y) * th, y: y * th });
  }
  const taper = (i: number): number => (grow < 1 ? Math.min(1, 0.2 + 0.8 * Math.sqrt((n - i) / 3)) : 1);
  const rb = ribbonOf(pts, (i) => th * lerp(0.085, 0.036, i / n) * taper(i));
  tracePoly(x, rb.L, rb.R);
  const lg = x.createLinearGradient(0, 0, 0, Math.max(1, L * th));
  lg.addColorStop(0, mixHex('#7f8c3c', '#7a6c38', ripe));
  lg.addColorStop(Math.min(0.9, 0.3 / Math.max(0.3, L)), '#7aa53f');
  lg.addColorStop(1, '#93c451');
  x.fillStyle = lg;
  x.fill();
  x.lineWidth = Math.max(0.8, th * 0.01);
  x.strokeStyle = 'rgba(40, 70, 20, 0.6)';
  x.stroke();
  x.restore();
}

// 节：枝上鼓出来的芽（穗轴从这里长出来）、展开的一片小叶子、卷出去的一根卷须（画面像素；at 串顶，th 牌高）。
// 都是 0–1：bud 芽鼓出来多少，leaf 叶子展开多少，tendril 卷须长出来多少
export function paintNode(x: Ctx, at: Pt, th: number, bud: number, leaf: number, tendril: number, A: Art, alpha: number): void {
  if (alpha <= 0.01) return;
  x.save();
  x.globalAlpha = alpha;
  x.translate(at.x, at.y);
  if (tendril > 0.01) {
    x.strokeStyle = '#8fb64a';
    x.lineWidth = Math.max(1, th * 0.022);
    x.lineCap = 'round';
    curl(x, th * 0.06, th * 0.01, 0.15 + 0.25 * tendril, th * 1.05 * tendril, 1.9 * smooth(tendril), 1);
  }
  // 叶子：先是卷着的一小片朝下，慢慢转上来、摊开
  if (leaf > 0.01) {
    const s = smooth(leaf);
    drawLeaf(x, A.vine[1], -th * 0.05, -th * 0.03, lerp(Math.PI * 0.7, Math.PI * 1.1, s), th * lerp(0.1, 0.95, s), lerp(0.22, 1, s));
  }
  if (bud > 0.01) {
    const r = th * 0.085 * bud;
    const g = x.createRadialGradient(-r * 0.3, -r * 0.3, 0, 0, 0, r * 1.1);
    g.addColorStop(0, '#c7e27a');
    g.addColorStop(1, '#6d9a34');
    x.fillStyle = g;
    x.beginPath();
    x.ellipse(0, th * 0.01, r * 0.9, r, 0, 0, TAU);
    x.fill();
  }
  x.restore();
}

// ---------- 葡萄、牌 ----------

// 葡萄的颜色（青的 → 熟的）：亮的那一点、果肉、边上
const G_CORE: [Rgb, Rgb] = [
  [214, 234, 168],
  [253, 254, 226],
];
const G_BODY: [Rgb, Rgb] = [
  [112, 166, 62],
  [201, 226, 119],
];
const G_RIM: [Rgb, Rgb] = [
  [54, 98, 30],
  [122, 150, 44],
];
const G_GOLD: Rgb = [228, 216, 104]; // 偏黄的那几颗
const G_COOL: Rgb = [150, 212, 112]; // 偏绿的那几颗
const G_DEEP: Rgb = [38, 68, 28]; // 在后面、背光的

// 一颗葡萄这时候的三个颜色：ripe 熟了多少，hue 偏黄偏绿（-1–1），deep 在后面暗多少（0–1）
function grapeTones(ripe: number, hue: number, deep: number): { core: Rgb; body: Rgb; rim: Rgb } {
  const tint = (c: Rgb): Rgb => mix(mix(c, hue > 0 ? G_GOLD : G_COOL, Math.abs(hue) * 0.2 * ripe), G_DEEP, deep * 0.32);
  return { core: tint(mix(G_CORE[0], G_CORE[1], ripe)), body: tint(mix(G_BODY[0], G_BODY[1], ripe)), rim: tint(mix(G_RIM[0], G_RIM[1], ripe)) };
}

// 一颗葡萄（画面像素）：(cx, cy) 正中，r 半径。熟透了透着光、青的时候蒙一层白霜；顶上一点果蒂（cap 0–1）
export function paintBerry(x: Ctx, cx: number, cy: number, r: number, ripe: number, hue: number, deep: number, cap: number, alpha: number): void {
  if (r < 0.4 || alpha <= 0.01) return;
  const c = grapeTones(ripe, hue, deep);
  x.save();
  x.globalAlpha = alpha;
  // 果皮：光从左上来
  const g = x.createRadialGradient(cx - r * 0.32, cy - r * 0.38, r * 0.05, cx, cy, r * 1.05);
  g.addColorStop(0, rgbCss(c.core));
  g.addColorStop(0.5, rgbCss(c.body));
  g.addColorStop(1, rgbCss(c.rim));
  x.fillStyle = g;
  x.beginPath();
  x.arc(cx, cy, r, 0, TAU);
  x.fill();
  // 熟了：光从果肉里透过来，背光的右下那一边亮起来
  if (ripe > 0.05) {
    const t = x.createRadialGradient(cx + r * 0.22, cy + r * 0.42, 0, cx + r * 0.22, cy + r * 0.42, r * 0.62);
    t.addColorStop(0, `rgba(255, 255, 214, ${(0.42 * ripe * (1 - deep * 0.5)).toFixed(3)})`);
    t.addColorStop(1, 'rgba(255, 255, 214, 0)');
    x.fillStyle = t;
    x.fill();
  }
  // 还青的时候蒙一层白霜（哑哑的）
  if (ripe < 0.95) {
    x.fillStyle = `rgba(226, 238, 214, ${(0.2 * (1 - ripe)).toFixed(3)})`;
    x.fill();
  }
  x.lineWidth = Math.max(0.6, r * 0.045);
  x.strokeStyle = rgbCss(mix(c.rim, [20, 40, 10], 0.4), 0.55);
  x.stroke();
  // 高光：熟了才亮
  x.fillStyle = `rgba(255, 255, 255, ${(0.45 + 0.4 * ripe - deep * 0.3).toFixed(3)})`;
  x.beginPath();
  x.ellipse(cx - r * 0.36, cy - r * 0.42, r * 0.2, r * 0.11, -0.65, 0, TAU);
  x.fill();
  // 果蒂：果梗接上来的那一点
  if (cap > 0.01) {
    x.globalAlpha = alpha * cap;
    x.fillStyle = mixHex('#5f8a2c', '#7f8a36', ripe);
    x.beginPath();
    x.ellipse(cx, cy - r * 0.93, r * 0.17, r * 0.09, 0, 0, TAU);
    x.fill();
  }
  x.restore();
}

// 超椭圆：|x/a|^n + |y/b|^n = 1。n = 2 是椭圆（葡萄），越大越方，12 上下就是牌的圆角
function squircle(x: Ctx, a: number, b: number, n: number): void {
  const N = 56;
  x.beginPath();
  for (let i = 0; i < N; i++) {
    const t = (i / N) * TAU;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const px = a * Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
    const py = b * Math.sign(s) * Math.pow(Math.abs(s), 2 / n);
    if (i) x.lineTo(px, py);
    else x.moveTo(px, py);
  }
  x.closePath();
}

// 一颗葡萄化成一张牌的样子（k 化到哪了）：
export interface TileLook {
  k: number; // 0 还是一颗葡萄，1 是一张牌
  r: number; // 还是葡萄时的半径（牌高为单位）
  ripe: number;
  hue: number;
  deep: number;
  shine: number; // 刚化成牌那一下亮一闪（0–1）
  rot: number;
  squash: number; // 落进手牌那一下压扁一点（0–1）
  cap: number; // 顶上的果蒂还在多少（0–1：挂着时有，掉下去就没了）
}

// 正在化成牌的一颗、化好了的一张牌（画面像素）：(cx, cy) 正中，th 牌高。圆的果皮慢慢方起来，颜色褪成牌面的颜色，
// 底下长出一道牌的厚度；牌面上的字先隐在果皮底下、虚着，慢慢透出来、变清楚。
// face：这张牌的牌面（还没载好时 null）；faceColor、edgeColor：牌面、牌边（底下那道厚度）的颜色
export function paintTile(x: Ctx, cx: number, cy: number, th: number, o: TileLook, face: CanvasImageSource | null, faceColor: string, edgeColor: string, A: Art, alpha = 1): void {
  if (alpha <= 0.01) return;
  const k = clamp01(o.k);
  // 先褪色（像一颗白玉，字隐隐透出来），再方起来；方起来的时候稍稍鼓过头再回来
  const pop = 1 + 0.05 * Math.sin(Math.PI * clamp01((k - 0.55) / 0.45));
  const a = lerp(o.r, BUNCH_TILE_W / 2, k) * th * pop;
  const b = lerp(o.r, 0.5, k) * th * pop;
  const n = 2 + 10 * Math.pow(smooth((k - 0.22) / 0.78), 1.2);
  const f = smooth((k - 0.05) / 0.55);
  const w = a * 2;
  const h = b * 2;
  const c = grapeTones(o.ripe, o.hue, o.deep * (1 - k));
  x.save();
  x.globalAlpha = alpha;
  x.translate(cx, cy);
  if (o.squash > 0) {
    // 压扁：底边不动
    x.translate(0, b);
    x.scale(1 + o.squash * 0.07, 1 - o.squash * 0.1);
    x.translate(0, -b);
  }
  x.rotate(o.rot);
  // 影子、厚度：方起来才有
  const sq = smooth((k - 0.25) / 0.75);
  if (sq > 0.01) {
    const sx = w / 48;
    const sy = h / 72;
    x.globalAlpha = alpha * 0.45 * sq;
    x.drawImage(A.shade, -w / 2 - 24 * sx, -h / 2 - 24 * sy + th * 0.06, 96 * sx, 120 * sy);
    x.globalAlpha = alpha;
    const d = th * 0.047 * sq;
    if (d > 0.3) {
      x.save();
      x.translate(0, d);
      squircle(x, a, b, n);
      x.fillStyle = rgbCss(mix(c.rim, hexRgb(edgeColor), f));
      x.fill();
      x.restore();
    }
  }
  squircle(x, a, b, n);
  // 果皮
  const g = x.createRadialGradient(-a * 0.32, -b * 0.38, Math.min(a, b) * 0.05, 0, 0, Math.max(a, b) * 1.05);
  g.addColorStop(0, rgbCss(c.core));
  g.addColorStop(0.5, rgbCss(c.body));
  g.addColorStop(1, rgbCss(c.rim));
  x.fillStyle = g;
  x.fill();
  // 褪成牌面的颜色
  if (f > 0.005) {
    x.globalAlpha = alpha * f;
    x.fillStyle = faceColor;
    x.fill();
    x.globalAlpha = alpha;
  }
  x.save();
  x.clip();
  // 字：先隐在果皮底下、虚着，慢慢透出来、变清楚
  const gk = smooth((k - 0.12) / 0.6);
  if (face && gk > 0.01) {
    const soft = (1 - gk) * th * 0.07;
    if (soft > 0.3 && canBlur(x)) x.filter = `blur(${soft.toFixed(1)}px)`;
    x.globalAlpha = alpha * gk;
    x.drawImage(face, -w / 2 + w * 0.06, -h / 2 + w * 0.08, w * 0.88, h - w * 0.16);
    x.filter = 'none';
    x.globalAlpha = alpha;
  }
  // 还没褪完的果皮蒙在字上面（字是从果肉里透出来的）
  if (f < 0.995) {
    x.globalAlpha = alpha * (1 - f) * 0.6;
    x.fillStyle = rgbCss(c.body);
    x.fillRect(-w, -h, w * 2, h * 2);
    x.globalAlpha = alpha;
  }
  // 熟了透着光（还是葡萄的时候）
  if (o.ripe > 0.05 && f < 0.95) {
    const t = x.createRadialGradient(a * 0.22, b * 0.42, 0, a * 0.22, b * 0.42, Math.max(a, b) * 0.62);
    t.addColorStop(0, `rgba(255, 255, 214, ${(0.42 * o.ripe * (1 - f)).toFixed(3)})`);
    t.addColorStop(1, 'rgba(255, 255, 214, 0)');
    x.fillStyle = t;
    x.fillRect(-w, -h, w * 2, h * 2);
  }
  // 牌上的一层釉光：上面亮、往下没了
  if (k > 0.02) {
    const gl = x.createLinearGradient(0, -b, 0, b);
    gl.addColorStop(0, `rgba(255, 255, 255, ${(0.32 * k).toFixed(3)})`);
    gl.addColorStop(0.38, 'rgba(255, 255, 255, 0)');
    x.fillStyle = gl;
    x.fillRect(-w, -h, w * 2, h * 2);
  }
  x.restore();
  // 边：果皮那一圈深的 → 牌边一道淡淡的线
  x.lineWidth = Math.max(0.7, th * lerp(0.016, 0.012, k));
  x.strokeStyle = k < 0.5 ? rgbCss(mix(c.rim, [20, 40, 10], 0.4), lerp(0.55, 0.3, k * 2)) : `rgba(70, 60, 40, ${lerp(0.3, 0.25, (k - 0.5) * 2).toFixed(3)})`;
  x.stroke();
  // 果皮上的高光（褪色时淡掉）
  if (f < 0.98) {
    x.fillStyle = `rgba(255, 255, 255, ${(0.85 * (1 - f)).toFixed(3)})`;
    x.beginPath();
    x.ellipse(-a * 0.36, -b * 0.42, a * 0.2, b * 0.11, -0.65, 0, TAU);
    x.fill();
  }
  // 果蒂
  if (o.cap > 0.01) {
    x.globalAlpha = alpha * o.cap;
    x.fillStyle = mixHex('#5f8a2c', '#7f8a36', o.ripe);
    x.beginPath();
    x.ellipse(0, -b * 0.97, Math.min(a, b) * 0.17, Math.min(a, b) * 0.09, 0, 0, TAU);
    x.fill();
    x.globalAlpha = alpha;
  }
  // 刚化好那一下：左上角一颗星
  if (o.shine > 0.02) {
    const s = th * 0.55 * o.shine;
    x.globalCompositeOperation = 'lighter';
    x.globalAlpha = alpha * o.shine;
    x.drawImage(A.spark, -a * 0.55 - s / 2, -b * 0.7 - s / 2, s, s);
  }
  x.restore();
}
