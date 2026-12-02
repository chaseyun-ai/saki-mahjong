import { HARVEST_RIPE, type Pt, type TreeBranch, type TreeLayout, branchAt, branchFront, branchLength, harvestRng, treeCamera } from './harvestPlan';

// 涉谷尧深「收获时期」的画（分镜见 harvestPlan.ts）：发光的水面、涟漪、扭着长粗的藤、仰看的大树和粉色的天、
// 树冠上抽穗结果、绿提的特写。全是现画的：先画好几张备用的小图（水面和树皮的纹理、云、叶子、葡萄），
// 每一帧照着演到哪里拼起来。画面按「设计单位」摆：画面长的那一边是 16 个单位，原点在正中——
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
export const backOut = (x: number): number => {
  const k = clamp01(x) - 1;
  return 1 + 2.7 * k * k * k + 1.7 * k * k;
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

// 发光的水面：水色的底，一团团发白的云
function seaTex(): HTMLCanvasElement {
  const N = 256;
  const a = fbm(N, 11, 3, 4);
  const b = fbm(N, 29, 7, 3);
  const lo: Rgb = [108, 233, 227];
  const hi: Rgb = [228, 255, 251];
  return texture(N, (i) => mix(lo, hi, smooth((a[i] * 0.72 + b[i] * 0.28 - 0.37) / 0.4)));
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

// 一朵云：一堆圆叠出来，底下带一点淡紫的影子
function cloudSprite(seed: number): HTMLCanvasElement {
  const W = 520;
  const H = 300;
  const [raw, x] = canvas(W, H);
  const rnd = harvestRng(seed);
  x.fillStyle = '#fff';
  const n = 26;
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1);
    const mid = 1 - Math.abs(f - 0.5) * 2;
    const r = 30 + mid * 46 + rnd() * 22;
    const cx = 70 + f * (W - 140) + (rnd() - 0.5) * 30;
    const cy = 215 - mid * 70 * rnd() - r * 0.35;
    x.beginPath();
    x.arc(cx, cy, r, 0, TAU);
    x.fill();
  }
  x.fillRect(70, 190, W - 140, 40);
  // 影子：只染在云上
  x.globalCompositeOperation = 'source-atop';
  const g = x.createLinearGradient(0, 110, 0, 250);
  g.addColorStop(0, 'rgba(214, 170, 232, 0)');
  g.addColorStop(1, 'rgba(206, 160, 228, 0.85)');
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  for (let i = 0; i < 9; i++) {
    x.fillStyle = `rgba(222, 184, 236, ${0.2 + rnd() * 0.25})`;
    x.beginPath();
    x.arc(90 + rnd() * (W - 180), 150 + rnd() * 80, 26 + rnd() * 40, 0, TAU);
    x.fill();
  }
  // 底边虚掉
  x.globalCompositeOperation = 'destination-out';
  const cut = x.createLinearGradient(0, 205, 0, 250);
  cut.addColorStop(0, 'rgba(0,0,0,0)');
  cut.addColorStop(1, 'rgba(0,0,0,1)');
  x.fillStyle = cut;
  x.fillRect(0, 200, W, 100);
  const [out, o] = canvas(W, H);
  if (canBlur(o)) o.filter = 'blur(2.5px)';
  o.drawImage(raw, 0, 0);
  return out;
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
  flat?: boolean; // 平涂的两色叶子（大树上远远的那种）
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

// ---------- 备用的小图 ----------

export interface Art {
  sea: HTMLCanvasElement;
  bark: HTMLCanvasElement;
  clouds: HTMLCanvasElement[];
  leaf: HTMLCanvasElement[]; // 大树上的叶子（平涂，三种深浅）
  ivy: HTMLCanvasElement[]; // 树冠里一层层的小叶子（深）
  vine: HTMLCanvasElement[]; // 大片的葡萄叶（亮）
  grapeG: HTMLCanvasElement; // 青的
  grapeY: HTMLCanvasElement; // 熟了：透亮的黄绿
  grapeD: HTMLCanvasElement; // 熟了，深一点的
  bunch: HTMLCanvasElement[];
  glow: HTMLCanvasElement;
  white: HTMLCanvasElement;
  spark: HTMLCanvasElement;
}

let ART: Art | null = null;

export function harvestArt(): Art {
  if (ART) return ART;
  const grapeY = grapeSprite('#fffee6', '#f5f094', '#cbc654', 'rgba(126, 120, 34, 0.7)');
  const grapeD = grapeSprite('#fbf8c0', '#e4dc72', '#aeaa40', 'rgba(112, 108, 30, 0.75)');
  const flat = (light: string, dark: string): HTMLCanvasElement => leafSprite({ r: 44, light, dark, vein: 'rgba(50, 108, 26, 0.55)', edge: 'rgba(46, 98, 24, 0.75)', plump: 0.06, teeth: 0, flat: true });
  const ivy = (light: string, dark: string): HTMLCanvasElement => leafSprite({ r: 44, light, dark, vein: 'rgba(160, 208, 100, 0.5)', edge: 'rgba(14, 42, 12, 0.8)', plump: 0.16, teeth: 0.035 });
  ART = {
    sea: seaTex(),
    bark: barkTex(),
    clouds: [cloudSprite(3), cloudSprite(8), cloudSprite(21)],
    leaf: [flat('#86c843', '#68ac32'), flat('#79bd3c', '#5c9e2d'), flat('#95d44e', '#76ba39')],
    ivy: [ivy('#559c36', '#2b6423'), ivy('#43862f', '#215020'), ivy('#6eb23e', '#3a7a28')],
    vine: [
      leafSprite({ r: 200, light: '#c9ec56', dark: '#4c9623', vein: 'rgba(238, 251, 156, 0.92)', edge: 'rgba(40, 92, 18, 0.85)', plump: 0.2, teeth: 0.05 }),
      leafSprite({ r: 200, light: '#b4e04a', dark: '#40891f', vein: 'rgba(228, 246, 144, 0.92)', edge: 'rgba(34, 82, 16, 0.85)', plump: 0.17, teeth: 0.055 }),
    ],
    grapeG: grapeSprite('#d6ec92', '#9cc456', '#5d8c2c', 'rgba(40, 74, 20, 0.6)'),
    grapeY,
    grapeD,
    bunch: [bunchSprite({ grapeY, grapeD }, 5, 3.2, 12), bunchSprite({ grapeY, grapeD }, 9, 2.6, 13), bunchSprite({ grapeY, grapeD }, 14, 3.6, 10)],
    glow: glowSprite('255, 255, 190'),
    white: glowSprite('255, 255, 255'),
    spark: sparkSprite(),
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

// ---------- 镜头一到四：发光的水面 ----------

// 水面：两层云慢慢地朝两边流，中间亮一点
export function paintSea(x: Ctx, v: View, sec: number, A: Art, alpha = 1): void {
  if (alpha <= 0.002) return;
  const s = (Math.max(v.w, v.h) * 0.85) / A.sea.width;
  x.save();
  x.globalAlpha = alpha;
  x.fillStyle = patternOf(x, A.sea, s, sec * 9, sec * 5);
  x.fillRect(0, 0, v.w, v.h);
  x.globalAlpha = alpha * 0.45;
  x.fillStyle = patternOf(x, A.sea, s * 1.7, -sec * 14 + 300, sec * 3 + 120);
  x.fillRect(0, 0, v.w, v.h);
  x.globalAlpha = alpha;
  const g = x.createRadialGradient(v.w / 2, v.h * 0.48, 0, v.w / 2, v.h * 0.48, Math.max(v.w, v.h) * 0.62);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
  g.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
  g.addColorStop(1, 'rgba(60, 196, 196, 0.2)');
  x.fillStyle = g;
  x.fillRect(0, 0, v.w, v.h);
  x.restore();
}

// 第一张化成的那道光：从牌那里（box：牌面在画面上的框）往上散开的几道白光，k 是这一段走了多少
export function paintBeam(x: Ctx, v: View, box: { x: number; y: number; w: number; h: number }, k: number, sec: number, A: Art): void {
  if (k <= 0 || k >= 1) return;
  const cx = box.x + box.w / 2;
  const base = box.y + box.h * 0.92;
  const up = smooth(k / 0.2); // 光往上冲
  const thin = smooth((k - 0.48) / 0.4); // 后半段收窄
  const fade = 1 - smooth((k - 0.68) / 0.32);
  const top = base - (base + v.h * 0.15) * up;
  const fan = lerp(5, 1, thin); // 上面比脚下宽几倍
  const bw = box.w * lerp(1.1, 0.55, thin);
  // 整道光往左偏一点；牌贴着画面左边（竖屏）就往右偏，不然光散到画面外面去了
  const lean = box.w * up * (cx < v.w * 0.2 ? 0.9 : -0.25);
  x.save();
  // 底下垫一片淡淡的青：亮的水面上衬得出白光
  const body = (alpha: string, wide: number): void => {
    const g = x.createLinearGradient(0, base, 0, top);
    g.addColorStop(0, alpha);
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    x.fillStyle = g;
    x.beginPath();
    x.moveTo(cx - (bw / 2) * wide, base);
    x.lineTo(cx + (bw / 2) * wide, base);
    x.lineTo(cx + lean + (bw / 2) * fan * wide, top);
    x.lineTo(cx + lean - (bw / 2) * fan * wide, top);
    x.closePath();
    x.fill();
  };
  body(`rgba(40, 176, 186, ${(0.3 * fade).toFixed(3)})`, 1.16);
  body(`rgba(255, 255, 255, ${(0.5 * fade).toFixed(3)})`, 1);
  // 光脚下一团白：牌化掉的地方
  const r = box.w * (1.7 + 0.4 * Math.sin(sec * 9)) * (1 - 0.4 * thin);
  x.globalAlpha = fade;
  x.drawImage(A.white, cx - r, base - box.h * 0.45 - r, r * 2, r * 2);
  // 一道道光：下面窄、上面散开
  const n = 11;
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1) - 0.5;
    const wob = Math.sin(sec * 5 + i * 1.9) * 0.04;
    const x0 = cx + f * bw;
    const x1 = cx + lean + (f + wob) * bw * fan;
    const w0 = (bw / n) * 0.7;
    const w1 = w0 * fan * (0.55 + 0.6 * Math.abs(Math.sin(i * 2.3)));
    const a = fade * (0.6 + 0.4 * Math.abs(Math.sin(i * 1.7 + sec * 3)));
    // 最右边那两道带一点绿
    const tint = i >= n - 2 ? '176, 255, 140' : '255, 255, 255';
    const g = x.createLinearGradient(0, base, 0, top);
    g.addColorStop(0, `rgba(${tint}, ${a})`);
    g.addColorStop(0.6, `rgba(${tint}, ${a * 0.7})`);
    g.addColorStop(1, `rgba(${tint}, 0)`);
    x.globalAlpha = 1;
    x.fillStyle = g;
    x.beginPath();
    x.moveTo(x0 - w0 / 2, base);
    x.lineTo(x0 + w0 / 2, base);
    x.lineTo(x1 + w1 / 2, top);
    x.lineTo(x1 - w1 / 2, top);
    x.closePath();
    x.fill();
    // 光的边上压一道青：看得出一道一道
    const e = x.createLinearGradient(0, base, 0, top);
    e.addColorStop(0, `rgba(30, 160, 170, ${a * 0.5})`);
    e.addColorStop(1, 'rgba(30, 160, 170, 0)');
    x.strokeStyle = e;
    x.lineWidth = 1.2;
    x.beginPath();
    x.moveTo(x0 - w0 / 2, base);
    x.lineTo(x1 - w1 / 2, top);
    x.stroke();
  }
  // 往上飘的光点
  for (let i = 0; i < 16; i++) {
    const ph = (sec * (0.5 + (i % 5) * 0.12) + i * 0.37) % 1;
    const px = cx + lean * ph + (((i * 53) % 17) / 17 - 0.5) * bw * lerp(1, fan, ph);
    const py = base - ph * (base - top) * 0.8;
    const pr = box.w * 0.14 * (1 - ph * 0.5);
    x.globalAlpha = fade * up * Math.sin(Math.PI * ph);
    x.drawImage(A.white, px - pr, py - pr, pr * 2, pr * 2);
  }
  x.restore();
}

// 涟漪：从 (cx, cy) 一圈圈荡开的白弧
export function paintRipples(x: Ctx, v: View, cx: number, cy: number, k: number): void {
  if (k <= 0) return;
  x.save();
  x.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const p = clamp01(k * 1.5 - i * 0.2);
    if (p <= 0 || p >= 1) continue;
    const r = v.u * (0.05 + 0.5 * p + i * 0.02);
    x.strokeStyle = `rgba(255, 255, 255, ${(Math.sin(Math.PI * p) * 0.75).toFixed(3)})`;
    x.lineWidth = Math.max(1.5, v.u * 0.006 * (1 - p * 0.5));
    // 每一圈只有几段弧：像水面上断断续续的波纹
    for (let j = 0; j < 3; j++) {
      const a0 = i * 1.3 + j * 2.1 + p * 0.4;
      x.beginPath();
      x.ellipse(cx, cy, r, r * 0.86, 0, a0, a0 + 1.1 + 0.3 * j);
      x.stroke();
    }
  }
  x.restore();
}

// ---------- 镜头五：抽芽，扭着长粗，迎面长过来 ----------

// 藤的走向：一个越卷越紧的螺线（单位圆里），从左下冒出来，绕过顶上，到右边往里卷成一个圈
function sproutPt(s: number): Pt {
  const th = ((214 - 250 * s - 190 * s * s * s) * Math.PI) / 180;
  const r = (1 - 0.48 * Math.pow(s, 1.1) - 0.28 * Math.pow(s, 5)) * (1 + 0.09 * Math.sin(s * 8 + 0.8) + 0.04 * Math.sin(s * 19 + 2));
  return { x: Math.cos(th) * r, y: -Math.sin(th) * r };
}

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

// g：抽芽那一段走了多少；wipe：迎面长过来那一段走了多少。画在水面上（水面另外画）
export function paintSprout(x: Ctx, v: View, g: number, wipe: number, sec: number, A: Art): void {
  if (g <= 0) return;
  const cx = v.w / 2 + v.u * 0.02;
  const cy = v.h * 0.5;
  // 整棵藤多大（螺线的半径）：先是一点点的小钩，越长越快，最后迎面扑过来
  const grow = 0.034 + 0.46 * Math.pow(g, 2.2);
  const R = v.u * grow * (1 + 9 * Math.pow(wipe, 1.5));
  // 藤多粗（按半径算）：开头细细一根，后来又粗又壮
  const thick = (0.075 + 0.25 * smooth((g - 0.3) / 0.7)) * (1 + 1.2 * wipe);
  const front = clamp01(g / 0.2); // 最开始是从水里冒出来的
  x.save();
  x.translate(cx, cy);
  x.rotate(-0.2 * wipe + 0.12 * Math.sin(g * 2.6));
  x.scale(R, R);
  const N = 180;
  const upto = Math.max(3, Math.round(N * (0.34 + 0.66 * front)));
  const pts: Pt[] = [];
  for (let i = 0; i <= upto; i++) pts.push(sproutPt(i / N));
  // 中段最粗，根上略细，梢上收成细细的一卷
  const wAt = (i: number): number => {
    const s = i / N;
    const tip = Math.min(1, (upto - i) / 10);
    return thick * (0.72 + 0.5 * Math.sin(Math.PI * Math.min(1, s / 0.7))) * (1 - 0.94 * smooth((s - 0.5) / 0.5)) * (0.15 + 0.85 * tip) * (1 + 0.09 * Math.sin(s * 26 + 1));
  };
  const px = 1 / R; // 一个像素
  x.lineJoin = 'round';
  x.lineCap = 'round';
  const dark = '#30241a';
  const rb = ribbonOf(pts, wAt);
  // 还小的时候就是一根深褐的线，长粗了才看得出树皮
  const barkK = smooth((thick * R - 5) / 16);
  const paintStrand = (L: Pt[], Rr: Pt[], w: number, shadeK: number): void => {
    tracePoly(x, L, Rr);
    x.lineWidth = Math.min(5 * px, Math.max(2.2 * px, w * 0.1));
    x.strokeStyle = dark;
    x.stroke();
    x.fillStyle = '#4b3927';
    x.fill();
    if (barkK > 0) {
      x.globalAlpha = barkK;
      x.fillStyle = patternOf(x, A.bark, 1.5 / A.bark.width);
      x.fill();
      if (shadeK > 0) {
        x.fillStyle = `rgba(20, 12, 4, ${shadeK})`;
        x.fill();
      }
      x.globalAlpha = 1;
    }
  };
  // 绕着主藤扭的第二股：一会儿绕到后面、一会儿绕到前面
  const twistK = smooth((g - 0.26) / 0.4);
  const phase = (i: number): number => (i / N) * 15 + 0.9;
  const twist: Pt[] = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const off = Math.sin(phase(i)) * wAt(i) * 0.78 * twistK;
    return { x: p.x - ((b.y - a.y) / len) * off, y: p.y + ((b.x - a.x) / len) * off };
  });
  // 一段一段画：dir 是 -1 画绕到后面的那几段，1 画绕到前面的；每段两头收尖，像是钻到主藤底下去了
  const strands = (dir: number, shadeK: number): void => {
    let from = -1;
    for (let i = 0; i <= pts.length; i++) {
      const on = i < pts.length && Math.cos(phase(i)) * dir > -0.15;
      if (on && from < 0) from = i;
      if (!on && from >= 0) {
        const n = i - from;
        if (n > 3) {
          const seg = twist.slice(from, i);
          const f0 = from;
          const r2 = ribbonOf(seg, (j) => wAt(f0 + j) * 0.46 * Math.pow(Math.sin((Math.PI * (j + 0.5)) / n), 0.6));
          paintStrand(r2.L, r2.R, thick * 0.46, shadeK);
        }
        from = -1;
      }
    }
  };
  if (twistK > 0) strands(-1, 0.34);
  paintStrand(rb.L, rb.R, thick, 0);
  if (barkK > 0) {
    // 一侧暗一点：看得出是圆的（只画在藤自己身上）
    x.save();
    tracePoly(x, rb.L, rb.R);
    x.clip();
    x.beginPath();
    pts.forEach((p, i) => {
      const q = rb.R[i];
      const bx = p.x + (q.x - p.x) * 0.6;
      const by = p.y + (q.y - p.y) * 0.6;
      if (i) x.lineTo(bx, by);
      else x.moveTo(bx, by);
    });
    x.lineWidth = thick * 0.36;
    x.strokeStyle = `rgba(22, 13, 5, ${0.3 * barkK})`;
    x.stroke();
    x.restore();
  }
  if (twistK > 0) strands(1, 0.12);
  // 卷须：藤长到哪里，哪里就甩出一根，梢上卷起来
  const shoots: [number, number, number, number, number][] = [
    // 长在藤的哪里、朝哪边偏、多长、卷几圈、往哪边卷
    [0.05, 2.2, 0.34, 1.3, 1],
    [0.24, -1.5, 0.62, 1.7, -1],
    [0.4, -1.2, 0.5, 1.5, 1],
    [0.6, -1.4, 0.42, 1.8, -1],
    [0.3, 1.4, 0.3, 1.4, 1],
  ];
  x.strokeStyle = '#3a2a1b';
  shoots.forEach(([s, da, size, turns, dir], i) => {
    const k = smooth((g - 0.3 - i * 0.07) / 0.34);
    const idx = Math.round(s * N);
    if (k <= 0 || idx >= pts.length - 1) return;
    const p = pts[idx];
    const q = pts[idx + 1];
    const a = Math.atan2(q.y - p.y, q.x - p.x) + da;
    x.lineWidth = Math.max(1.5 * px, thick * 0.11 * k);
    curl(x, p.x, p.y, a, size * k, turns * (0.4 + 0.6 * k), dir);
  });
  // 迎面长过来的时候，圈里已经看得到嫩枝和叶子
  const leafK = smooth((g - 0.8) / 0.2);
  if (leafK > 0) {
    const rnd = harvestRng(77);
    for (let i = 0; i < 12; i++) {
      const s = 0.18 + rnd() * 0.5;
      const p = sproutPt(s);
      const inward = 0.3 + rnd() * 0.4;
      const lx = p.x * (1 - inward) + (rnd() - 0.5) * 0.12;
      const ly = p.y * (1 - inward) + (rnd() - 0.5) * 0.12;
      x.strokeStyle = '#4a3a22';
      x.lineWidth = Math.max(1.2 * px, 0.008);
      x.beginPath();
      x.moveTo(p.x * 0.95, p.y * 0.95);
      x.quadraticCurveTo((p.x + lx) / 2 + 0.03, (p.y + ly) / 2, lx, ly);
      x.stroke();
      drawLeaf(x, A.leaf[i % 3], lx, ly, rnd() * TAU, ((0.09 + rnd() * 0.06) * backOut(leafK)) / (1 + 2.5 * wipe));
    }
  }
  x.restore();
  // 最后树皮占满画面
  const full = smooth((wipe - 0.4) / 0.5);
  if (full > 0) paintBark(x, v, A, full, sec);
}

// 整个画面都是树皮（两个镜头之间）
export function paintBark(x: Ctx, v: View, A: Art, alpha: number, sec: number): void {
  if (alpha <= 0.002) return;
  x.save();
  x.globalAlpha = alpha;
  const s = (Math.max(v.w, v.h) * 1.1) / A.bark.width;
  x.fillStyle = patternOf(x, A.bark, s, -sec * 260, sec * 150);
  x.fillRect(0, 0, v.w, v.h);
  // 一道斜着的暗影扫过去
  const g = x.createLinearGradient(0, v.h, v.w, 0);
  g.addColorStop(0, 'rgba(20, 12, 4, 0.1)');
  g.addColorStop(0.5, 'rgba(20, 12, 4, 0.42)');
  g.addColorStop(1, 'rgba(20, 12, 4, 0.15)');
  x.fillStyle = g;
  x.fillRect(0, 0, v.w, v.h);
  x.restore();
}

// ---------- 镜头六：仰看大树 ----------

const SKY_CLOUDS: [number, number, number, number][] = [
  // 相对画面正中（单位是短边）、多大、用哪一朵
  [-0.62, -0.3, 0.95, 0],
  [0.55, 0.28, 1.1, 1],
  [0.2, -0.62, 0.8, 2],
  [-0.3, 0.55, 1.0, 1],
  [0.95, -0.35, 0.9, 0],
  [-1.0, 0.2, 1.05, 2],
  [0.75, 0.85, 0.85, 0],
  [-0.75, -0.9, 0.9, 1],
];

function paintSky(x: Ctx, v: View, rot: number, e: number, sec: number, A: Art): void {
  const g = x.createLinearGradient(0, 0, v.w * 0.3, v.h);
  g.addColorStop(0, '#f6a6e6');
  g.addColorStop(0.55, '#f094dc');
  g.addColorStop(1, '#ec8ad2');
  x.fillStyle = g;
  x.fillRect(0, 0, v.w, v.h);
  x.save();
  x.translate(v.w / 2, v.h / 2);
  x.rotate(rot * 0.9);
  const m = Math.max(v.w, v.h);
  // 镜头往后拉：云慢慢缩小一点
  const far = 1.45 - 0.4 * e;
  for (const [ax, ay, size, which] of SKY_CLOUDS) {
    const sp = A.clouds[which];
    const w = size * m * 0.5 * far;
    const h = (w * sp.height) / sp.width;
    const px = (ax + sec * 0.012) * m * 0.62 * far;
    const py = ay * m * 0.62 * far;
    x.drawImage(sp, px - w / 2, py - h / 2, w, h);
  }
  x.restore();
}

// 一根枝长到 f（0–1）：中线上的点、每一点多宽
function branchRibbon(b: TreeBranch, f: number): { pts: Pt[]; w: number[] } | null {
  const total = branchLength(b);
  const len = total * f;
  if (len < 0.02) return null;
  const tip = Math.max(b.w0 * 1.3, 0.25);
  const pts: Pt[] = [];
  const w: number[] = [];
  const push = (p: Pt, s: number) => {
    const grown = f >= 1 ? 1 : Math.min(1, (len - s) / tip);
    const flare = b.depth === 0 ? 1 + 0.4 * Math.pow(1 - s / total, 3) : 1;
    pts.push(p);
    w.push((b.w0 + (b.w1 - b.w0) * (s / total)) * flare * (0.15 + 0.85 * grown));
  };
  for (let i = 0; i < b.pts.length; i++) {
    if (b.acc[i] >= len) {
      push(branchAt(b, len), len);
      break;
    }
    push(b.pts[i], b.acc[i]);
  }
  return pts.length >= 2 ? { pts, w } : null;
}

// k：这一段走了多少
export function paintTree(x: Ctx, v: View, k: number, sec: number, tree: TreeLayout, A: Art): void {
  const cam = treeCamera(k);
  const e = 1 - Math.pow(1 - clamp01(k), 2.4);
  paintSky(x, v, cam.rot, e, sec, A);
  const px = Math.max(v.w, v.h) / cam.span; // 树的一个单位多少像素
  x.save();
  x.translate(v.w / 2, v.h / 2);
  x.rotate(cam.rot);
  x.scale(px, px);
  x.translate(-cam.x, -cam.y);
  x.lineJoin = 'round';
  x.lineCap = 'round';
  const bark = patternOf(x, A.bark, 3.6 / A.bark.width);
  const edge = '#2b1f13';
  const ribs = tree.branches.map((b) => {
    const f = branchFront(b, k);
    return f > 0 ? branchRibbon(b, f) : null;
  });
  const thin: number[] = [];
  const thickIdx: number[] = [];
  ribs.forEach((r, i) => {
    if (!r) return;
    if (r.w[0] * px < 3.2) thin.push(i);
    else thickIdx.push(i);
  });
  // 细枝：一根线
  x.strokeStyle = '#3d2d1c';
  for (const i of thin) {
    const r = ribs[i]!;
    x.lineWidth = Math.max(1.1 / px, r.w[0]);
    x.beginPath();
    r.pts.forEach((p, j) => (j ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y)));
    x.stroke();
  }
  // 粗的：先全部描一遍深色的边，再全部填树皮——接头的地方连成一片，没有缝。两头各垫一个圆，分叉的地方是圆的
  const polys = thickIdx.map((i) => {
    const r = ribs[i]!;
    return { i, r, rb: ribbonOf(r.pts, (j) => r.w[j]) };
  });
  // 枝身和两头的圆分开画：放在一条路径里，绕的方向相反的地方会被掏空
  const shape = (p: (typeof polys)[number], fill: boolean): void => {
    const n = p.r.pts.length - 1;
    tracePoly(x, p.rb.L, p.rb.R);
    if (fill) x.fill();
    else x.stroke();
    for (const j of [0, n]) {
      // 树干顶上那个圆大一圈：四根大枝从这里分出去，中间不露缝
      const r = (p.r.w[j] / 2) * (j === n && tree.branches[p.i].depth === 0 ? 1.5 : 1);
      x.beginPath();
      x.arc(p.r.pts[j].x, p.r.pts[j].y, r, 0, TAU);
      if (fill) x.fill();
      else x.stroke();
    }
  };
  x.strokeStyle = edge;
  for (const p of polys) {
    x.lineWidth = Math.max(2.2 / px, Math.min(0.11, p.r.w[0] * 0.14));
    shape(p, false);
  }
  x.fillStyle = bark;
  for (const p of polys) shape(p, true);
  // 背光的一侧暗一点（粗枝才看得出）：只画在这根枝自己身上，分叉的那一截不画（压在母枝上会露出一块一块的）
  x.lineCap = 'butt';
  for (const p of polys) {
    if (p.r.w[0] * px < 8) continue;
    const { pts, w } = p.r;
    const b = tree.branches[p.i];
    const from = b.depth === 0 ? 0 : Math.max(1, Math.ceil(pts.length * 0.22));
    if (pts.length - from < 2) continue;
    x.beginPath();
    for (let j = from; j < pts.length; j++) {
      const p0 = pts[Math.max(0, j - 1)];
      const p1 = pts[Math.min(pts.length - 1, j + 1)];
      const len = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
      // 光从左上来：法线朝右下的那一边是暗的
      let nx = -(p1.y - p0.y) / len;
      let ny = (p1.x - p0.x) / len;
      if (nx * 0.6 + ny * 0.8 < 0) {
        nx = -nx;
        ny = -ny;
      }
      const qx = pts[j].x + nx * w[j] * 0.3;
      const qy = pts[j].y + ny * w[j] * 0.3;
      if (j === from) x.moveTo(qx, qy);
      else x.lineTo(qx, qy);
    }
    x.lineWidth = w[from] * 0.36;
    x.strokeStyle = 'rgba(18, 10, 3, 0.3)';
    x.stroke();
  }
  x.lineCap = 'round';
  // 叶子：枝长过去以后一片片展开，轻轻地晃
  tree.leaves.forEach((lf, i) => {
    const lk = clamp01((k - lf.at) / 0.1);
    if (lk <= 0) return;
    drawLeaf(x, A.leaf[Math.min(2, Math.floor(lf.tone * 3))], lf.x, lf.y, lf.angle + Math.sin(sec * 1.6 + i * 1.3) * 0.08, lf.size * backOut(lk), 0.5 + 0.5 * smooth(lk * 1.5));
  });
  x.restore();
}

// ---------- 镜头七：树冠，抽穗结果 ----------

export interface CanopyBunch {
  x: number; // 挂在枝上的那一点（设计单位）
  y: number;
  len: number; // 整串多长
  gr: number; // 一颗葡萄的半径
  grapes: BunchGrape[];
  at: number; // 比别的晚多少开始（0–0.2）
  lean: number;
}

export interface Canopy {
  back: HTMLCanvasElement;
  front: HTMLCanvasElement;
  bunches: CanopyBunch[];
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

// 一根老枝：树皮、深色的边、底下一道暗影。pts 是中线，w0、w1 两头多粗，knots 让它疙疙瘩瘩的
function oldBranch(x: Ctx, A: Art, pts: Pt[], w0: number, w1: number, seed: number, dim = 0): void {
  const n = pts.length - 1;
  const rb = ribbonOf(pts, (i) => lerp(w0, w1, i / n) * (1 + 0.13 * Math.sin((i / n) * 11 + seed) + 0.07 * Math.sin((i / n) * 29 + seed * 2)));
  tracePoly(x, rb.L, rb.R);
  x.lineJoin = 'round';
  x.lineWidth = 0.09;
  x.strokeStyle = '#1f150c';
  x.stroke();
  x.fillStyle = patternOf(x, A.bark, 2.4 / A.bark.width, seed * 0.37, seed * 0.11);
  x.fill();
  x.save();
  x.clip();
  // 底下背光
  x.beginPath();
  pts.forEach((p, i) => {
    const w = lerp(w0, w1, i / n);
    if (i) x.lineTo(p.x, p.y + w * 0.3);
    else x.moveTo(p.x, p.y + w * 0.3);
  });
  x.lineWidth = Math.max(w0, w1) * 0.5;
  x.strokeStyle = 'rgba(14, 8, 3, 0.5)';
  x.stroke();
  x.beginPath();
  pts.forEach((p, i) => {
    const w = lerp(w0, w1, i / n);
    if (i) x.lineTo(p.x, p.y - w * 0.3);
    else x.moveTo(p.x, p.y - w * 0.3);
  });
  x.lineWidth = Math.max(w0, w1) * 0.22;
  x.strokeStyle = 'rgba(255, 220, 160, 0.12)';
  x.stroke();
  if (dim > 0) {
    x.fillStyle = `rgba(30, 16, 30, ${dim})`;
    x.fillRect(-20, -20, 40, 40);
  }
  x.restore();
}

// 在设计坐标里画：原点在画面正中，一个单位 v.d 像素
function designCanvas(v: View, dpr: number): [HTMLCanvasElement, Ctx] {
  const [c, x] = canvas(v.w * dpr, v.h * dpr);
  x.setTransform(dpr * v.d, 0, 0, dpr * v.d, (dpr * v.w) / 2, (dpr * v.h) / 2);
  return [c, x];
}

export function buildCanopy(v: View, dpr: number, A: Art, seed: number): Canopy {
  const rnd = harvestRng(seed ^ 0x2c1b);
  const [back, x] = designCanvas(v, dpr);
  // 底：粉色的天光，底下偏橘
  const bg = x.createLinearGradient(0, -8, 0, 8);
  bg.addColorStop(0, '#dfb0ea');
  bg.addColorStop(0.42, '#f2a4cc');
  bg.addColorStop(0.75, '#f093ac');
  bg.addColorStop(1, '#ee989e');
  x.fillStyle = bg;
  x.fillRect(-9, -9, 18, 18);
  // 漏下来的光斑
  for (let i = 0; i < 22; i++) {
    const r = 0.5 + rnd() * 1.2;
    const px = (rnd() - 0.5) * 17;
    const py = (rnd() - 0.5) * 17;
    const sp = rnd() < 0.5 ? A.glow : A.white;
    x.globalAlpha = 0.2 + rnd() * 0.3;
    x.drawImage(sp, px - r, py - r, r * 2, r * 2);
  }
  x.globalAlpha = 1;
  // 最远一层叶子：糊的、暗的
  if (canBlur(x)) x.filter = `blur(${(v.d * dpr * 0.045).toFixed(1)}px)`;
  for (let i = 0; i < 80; i++) {
    const px = (rnd() - 0.5) * 18;
    const band = [-6.6, -3.9, -1.0, 2.2, 4.8, 7.0][i % 6];
    const py = band + (rnd() - 0.5) * 2.2;
    x.globalAlpha = 0.8;
    drawLeaf(x, A.ivy[1], px, py, rnd() * TAU, 1.0 + rnd() * 0.9);
  }
  x.filter = 'none';
  x.globalAlpha = 1;
  // 后面两根斜着的粗干
  oldBranch(x, A, bezierPts([[3.6, -9], [5.2, -4], [7.2, 0.5], [9.6, 5]], 30), 1.5, 1.7, 4, 0.3);
  oldBranch(x, A, bezierPts([[-9.6, -6], [-7.6, -2], [-7.0, 2], [-8.8, 8.5]], 30), 1.4, 1.5, 9, 0.3);
  // 横着的老枝，各有各的斜法：最上、上、最下、下、中间最粗的那根
  const limbs: [[number, number][], number, number, number][] = [
    [[[-9, -5.0], [-3, -6.6], [3, -5.2], [9, -6.9]], 0.7, 0.6, 2],
    [[[-9, -1.5], [-4, -3.0], [2, -1.7], [9, -3.3]], 0.86, 0.72, 5],
    [[[-9, 5.4], [-2, 6.9], [4, 5.8], [9, 7.3]], 0.8, 0.7, 7],
    [[[-9, 4.6], [-3, 2.9], [3, 4.3], [9, 2.6]], 0.72, 0.64, 3],
    [[[-9, -0.3], [-3, 1.9], [3, 0.1], [9, 2.2]], 1.16, 0.96, 1],
  ];
  const limbPts = limbs.map(([p]) => bezierPts(p, 40));
  // 两根斜着搭在老枝之间的：不是一格一格的架子
  oldBranch(x, A, bezierPts([[-1.7, 1.3], [-0.7, -0.2], [-1.1, -1.3], [0.3, -2.3]], 24), 0.52, 0.44, 11, 0.12);
  oldBranch(x, A, bezierPts([[3.0, 0.6], [4.5, 1.7], [4.3, 2.9], [5.9, 3.8]], 24), 0.48, 0.4, 13, 0.12);
  // 枝之间挂着的小叶子（中间一层）
  const scatter = (count: number, sprites: HTMLCanvasElement[], size: number): void => {
    for (let i = 0; i < count; i++) {
      const lp = limbPts[i % limbPts.length];
      const at = lp[Math.floor(rnd() * lp.length)];
      const below = rnd() < 0.7 ? 1 : -1;
      drawLeaf(x, sprites[Math.floor(rnd() * sprites.length)], at.x + (rnd() - 0.5) * 0.6, at.y + below * (0.1 + rnd() * 0.4), Math.PI / 2 + (below < 0 ? Math.PI : 0) + (rnd() - 0.5) * 1.6, size * (0.7 + rnd() * 0.6));
    }
  };
  scatter(36, [A.ivy[1], A.ivy[0]], 1.05);
  limbs.forEach(([, w0, w1, sd], i) => oldBranch(x, A, limbPts[i], w0, w1, sd, i < 3 ? 0.14 : 0));
  // 从枝上伸出来的细枝，梢上一片叶子
  x.lineCap = 'round';
  for (let i = 0; i < 18; i++) {
    const lp = limbPts[i % limbPts.length];
    const at = lp[4 + Math.floor(rnd() * (lp.length - 8))];
    const dir = rnd() < 0.5 ? -1 : 1;
    const ex = at.x + (rnd() - 0.5) * 2.4;
    const ey = at.y + dir * (0.7 + rnd() * 1.1);
    x.strokeStyle = '#3a2a1a';
    x.lineWidth = 0.07 + rnd() * 0.06;
    x.beginPath();
    x.moveTo(at.x, at.y);
    x.quadraticCurveTo((at.x + ex) / 2 + 0.3, (at.y + ey) / 2 - 0.2, ex, ey);
    x.stroke();
    drawLeaf(x, A.ivy[i % 3], ex, ey, Math.PI / 2 + (rnd() - 0.5) * 1.6, 0.85 + rnd() * 0.5);
  }
  scatter(22, A.ivy, 0.95);

  // 葡萄串挂在哪：上面那根枝挂三串，中间那根挂三串（竖屏看得到中间三串）
  const hang = (limb: number, px: number): Pt => {
    const lp = limbPts[limb];
    let best = lp[0];
    for (const q of lp) if (Math.abs(q.x - px) < Math.abs(best.x - px)) best = q;
    return { x: best.x, y: best.y + limbs[limb][1] * 0.3 };
  };
  const spots: [number, number, number, number][] = [
    // 哪根枝、挂在 x、多长、最宽半宽几颗
    [1, -5.8, 3.1, 2.3],
    [1, -0.9, 2.8, 2.1],
    [1, 4.6, 3.2, 2.5],
    [4, -2.7, 2.9, 2.3],
    [4, 2.2, 3.2, 2.5],
    [4, 6.6, 2.8, 2.1],
  ];
  const bunches: CanopyBunch[] = spots.map(([limb, px, len, half], i) => {
    const at = hang(limb, px);
    const gr = 0.15;
    const rows = Math.max(6, Math.round((len * 0.88) / (gr * 1.7 * 0.84)));
    return { x: at.x, y: at.y, len, gr, grapes: packBunch(rnd, half, rows), at: ((i * 5) % 6) * 0.035, lean: (rnd() - 0.5) * 0.14 };
  });

  // 最前面：从上面垂下来的两大片葡萄叶（竖屏时上下还各有几片）
  const [front, f] = designCanvas(v, dpr);
  const bigs: [number, number, number, number, number][] = [
    // 叶柄在哪、朝哪（0 是正下）、多长、哪一片
    [-3.7, -5.2, 0.1, 4.2, 0],
    [3.0, -5.1, -0.12, 3.7, 1],
    [8.3, -6.2, 0.34, 2.6, 0],
    [-8.6, -6.0, -0.3, 2.4, 1],
    [0.1, -9.4, 0.05, 3.4, 1],
    [-5.6, 8.9, Math.PI + 0.3, 2.9, 0],
    [4.8, 9.2, Math.PI - 0.25, 3.0, 1],
  ];
  for (const [px, py, tilt, size, which] of bigs) {
    // 叶柄
    f.strokeStyle = '#5e8a2c';
    f.lineWidth = 0.1;
    f.lineCap = 'round';
    f.beginPath();
    f.moveTo(px, py + 0.1);
    f.quadraticCurveTo(px + 0.3, py - 0.6, px + 0.1, py - 1.4);
    f.stroke();
    f.save();
    f.shadowColor = 'rgba(20, 40, 10, 0.5)';
    f.shadowBlur = v.d * dpr * 0.2;
    f.shadowOffsetY = v.d * dpr * 0.09;
    drawLeaf(f, A.vine[which], px, py, Math.PI / 2 + tilt, size);
    f.restore();
  }
  return { back, front, bunches };
}

// 一串：先抽出一根带小叶的穗，再从上到下鼓出一颗颗青果，熟的时候变成透亮的黄绿
function paintBunch(x: Ctx, b: CanopyBunch, k: number, sec: number, A: Art): void {
  const kk = clamp01((k - b.at) / 0.8);
  if (kk <= 0) return;
  const stem = smooth(kk / 0.34);
  const swell = clamp01((kk - 0.26) / 0.44);
  const ripe = smooth((k - HARVEST_RIPE - b.at * 0.4) / 0.12);
  x.save();
  x.translate(b.x, b.y);
  x.rotate(b.lean + Math.sin(sec * 1.4 + b.x) * 0.025 * swell);
  // 穗：一根梗，两边一对对小叶（果子鼓起来以后收掉）
  const L = b.len * stem;
  x.strokeStyle = '#5b8f34';
  x.lineCap = 'round';
  x.lineWidth = 0.07;
  x.beginPath();
  x.moveTo(0, 0);
  x.quadraticCurveTo(0.12 * stem, L * 0.5, 0, L);
  x.stroke();
  const leafA = 1 - smooth((swell - 0.25) / 0.5);
  if (leafA > 0) {
    x.fillStyle = '#6dab3c';
    x.globalAlpha = leafA;
    for (let s = 0.25; s < L; s += 0.27) {
      const pop = backOut(clamp01((L - s) / 0.5));
      for (const side of [1, -1]) {
        x.save();
        x.translate(0.06, s);
        x.rotate(side * 0.95 + 0.25 * side * Math.sin(s * 3));
        x.beginPath();
        x.ellipse(side * 0.2 * pop, 0, 0.2 * pop, 0.075 * pop, 0, 0, TAU);
        x.fill();
        x.restore();
      }
    }
    x.globalAlpha = 1;
  }
  if (swell > 0) {
    const gr = b.gr;
    for (const g of b.grapes) {
      const gk = clamp01((swell - g.o * 0.62) / 0.38);
      if (gk <= 0) continue;
      const r = g.r * gr * backOut(gk);
      const gx = g.x * gr;
      const gy = g.y * gr;
      if (ripe < 1) {
        x.globalAlpha = 1;
        x.drawImage(A.grapeG, gx - r, gy - r, r * 2, r * 2);
      }
      if (ripe > 0) {
        x.globalAlpha = ripe;
        x.drawImage(g.deep ? A.grapeD : A.grapeY, gx - r, gy - r, r * 2, r * 2);
      }
    }
    x.globalAlpha = 1;
    // 熟的那一下亮一亮，熟了以后一直透着一点光
    const flash = Math.sin(Math.PI * clamp01((k - HARVEST_RIPE - b.at * 0.4) / 0.2));
    const lit = Math.max(flash * 0.9, ripe * (0.22 + 0.08 * Math.sin(sec * 3 + b.x)));
    if (lit > 0.01) {
      x.globalCompositeOperation = 'lighter';
      x.globalAlpha = lit;
      const rr = b.len * 0.75;
      x.drawImage(A.glow, -rr, b.len * 0.5 - rr, rr * 2, rr * 2);
      x.globalCompositeOperation = 'source-over';
      x.globalAlpha = 1;
    }
  }
  x.restore();
}

export function paintCanopy(x: Ctx, v: View, k: number, sec: number, c: Canopy, A: Art): void {
  const z = 1.02 + 0.07 * k; // 镜头慢慢推近
  x.save();
  x.translate(v.w / 2, v.h / 2);
  x.scale(z, z);
  x.drawImage(c.back, -v.w / 2, -v.h / 2, v.w, v.h);
  x.save();
  x.scale(v.d, v.d);
  for (const b of c.bunches) paintBunch(x, b, k, sec, A);
  x.restore();
  x.drawImage(c.front, -v.w / 2, -v.h / 2, v.w, v.h);
  x.restore();
}

// ---------- 镜头八：绿提的特写 ----------

export function buildGrapes(v: View, dpr: number, A: Art, seed: number): HTMLCanvasElement {
  const rnd = harvestRng(seed ^ 0x77a1);
  const [c, x] = designCanvas(v, dpr);
  // 底：紫里透粉
  const bg = x.createLinearGradient(-8, -8, 8, 8);
  bg.addColorStop(0, '#a583cb');
  bg.addColorStop(0.4, '#cba4de');
  bg.addColorStop(0.7, '#dcb6e4');
  bg.addColorStop(1, '#b08ad0');
  x.fillStyle = bg;
  x.fillRect(-9, -9, 18, 18);
  // 后面虚掉的枝干、光斑
  if (canBlur(x)) x.filter = `blur(${(v.d * dpr * 0.1).toFixed(1)}px)`;
  x.lineCap = 'round';
  const far: [number, number, number, number, number][] = [
    [-2, -9, 3.5, 9, 1.2],
    [3, -9, 6.5, 9, 0.9],
    [-9, 2, 9, -3.5, 0.8],
    [-7, -9, -4.5, 9, 0.7],
    [8, -9, 5, 9, 0.6],
    [-9, 7, 9, 4, 0.7],
  ];
  for (const [x0, y0, x1, y1, w] of far) {
    x.strokeStyle = 'rgba(104, 66, 122, 0.6)';
    x.lineWidth = w;
    x.beginPath();
    x.moveTo(x0, y0);
    x.quadraticCurveTo((x0 + x1) / 2 + 1.2, (y0 + y1) / 2, x1, y1);
    x.stroke();
  }
  for (let i = 0; i < 12; i++) {
    const r = 0.8 + rnd() * 1.5;
    x.globalAlpha = 0.14 + rnd() * 0.2;
    x.drawImage(A.white, (rnd() - 0.5) * 17 - r, (rnd() - 0.5) * 17 - r, r * 2, r * 2);
  }
  x.filter = 'none';
  x.globalAlpha = 1;

  // 一串：串顶在 (px, py)，整串 size 那么长
  const bunch = (px: number, py: number, size: number, which: number, tilt: number): void => {
    const sp = A.bunch[which % A.bunch.length];
    const w = (size * sp.width) / sp.height;
    x.save();
    x.translate(px, py);
    x.rotate(tilt);
    // 背后透出来的一圈光
    x.globalAlpha = 0.34;
    x.drawImage(A.glow, -size * 0.7, -size * 0.2, size * 1.4, size * 1.4);
    x.globalAlpha = 1;
    x.shadowColor = 'rgba(70, 40, 100, 0.35)';
    x.shadowBlur = v.d * dpr * 0.16;
    x.shadowOffsetY = v.d * dpr * 0.06;
    x.drawImage(sp, -w / 2, 0, w, size);
    x.restore();
  };
  const leaf = (px: number, py: number, tilt: number, size: number, which: number): void => {
    x.save();
    x.shadowColor = 'rgba(40, 24, 70, 0.45)';
    x.shadowBlur = v.d * dpr * 0.2;
    x.shadowOffsetY = v.d * dpr * 0.07;
    drawLeaf(x, A.vine[which], px, py, Math.PI / 2 + tilt, size);
    x.restore();
  };
  const stem = (x0: number, y0: number, x1: number, y1: number): void => {
    x.strokeStyle = '#6a8a3a';
    x.lineWidth = 0.08;
    x.beginPath();
    x.moveTo(x0, y0);
    x.quadraticCurveTo((x0 + x1) / 2 + 0.4, (y0 + y1) / 2, x1, y1);
    x.stroke();
  };
  // 竖屏时上面、下面才看得到的几串
  bunch(-2.4, -9.2, 3.6, 1, 0.1);
  bunch(3.4, -8.8, 3.2, 0, -0.08);
  bunch(6.8, 5.2, 3.6, 1, 0.1);
  bunch(-3.2, 5.6, 3.8, 0, -0.06);
  bunch(2.0, 6.0, 3.4, 2, 0.05);
  // 远一点的几串
  bunch(-5.6, -6.2, 3.8, 2, 0.06);
  bunch(5.6, -5.6, 3.4, 1, -0.05);
  // 左上横过来的一根老枝，右上还有一根
  oldBranch(x, A, bezierPts([[-9.5, -2.3], [-5.5, -3.3], [-2.5, -4.4], [0.6, -6.6]], 30), 0.95, 0.6, 6);
  oldBranch(x, A, bezierPts([[2.5, -9], [3.6, -5.8], [5.6, -3.9], [9.5, -3.2]], 30), 0.6, 0.5, 11, 0.2);
  stem(-1.4, -5.0, -0.9, -4.4);
  stem(1.0, -6.2, 1.3, -3.4);
  stem(5.6, -3.9, 6.6, -1.6);
  stem(-6.2, -3.0, -6.4, 0.6);
  // 中间一层：叶子和葡萄串一层压一层
  leaf(7.2, -5.9, 0.2, 2.8, 1);
  bunch(-0.9, -4.6, 3.9, 0, 0.04);
  bunch(1.3, -3.4, 3.3, 1, -0.1);
  leaf(0.5, -4.2, 0.35, 2.2, 0);
  bunch(6.8, -1.6, 4.4, 2, 0.06);
  bunch(-6.6, 0.6, 5.0, 2, 0.05);
  leaf(3.5, -2.4, -0.3, 2.5, 1);
  bunch(-2.6, 1.0, 4.2, 1, 0.03);
  bunch(1.7, 1.4, 4.0, 0, -0.05);
  bunch(5.0, 2.2, 3.8, 1, 0.08);
  leaf(-0.5, 0.2, 0.6, 2.0, 1);
  leaf(4.3, 0.4, -0.5, 2.1, 0);
  // 最前面：左边一大片叶子
  stem(-4.6, -3.6, -5.0, -3.0);
  leaf(-5.0, -3.0, 0.14, 5.3, 0);
  leaf(-7.9, 5.0, -0.5, 3.2, 1);
  leaf(8.0, 5.8, 0.6, 3.0, 0);
  // 整幅罩一层很淡的暖光
  x.globalCompositeOperation = 'lighter';
  const lg = x.createRadialGradient(-1, -1, 0, 0, 0, 10);
  lg.addColorStop(0, 'rgba(255, 244, 190, 0.07)');
  lg.addColorStop(1, 'rgba(255, 244, 190, 0)');
  x.fillStyle = lg;
  x.fillRect(-9, -9, 18, 18);
  x.globalCompositeOperation = 'source-over';
  return c;
}

const GLINTS: [number, number][] = [
  [-6.4, 2.6],
  [-0.9, -2.9],
  [1.9, 3.2],
  [5.2, 3.8],
  [6.9, 0.2],
  [1.4, -2.0],
  [-2.5, 2.8],
  [-6.9, 4.2],
  [5.7, -3.9],
  [-5.5, -4.6],
];

// k：从切到这一幕起走了多少（0–1，慢慢推近）；dim：手牌摊开时背后压暗一点
export function paintGrapes(x: Ctx, v: View, k: number, sec: number, layer: HTMLCanvasElement, A: Art, dim = 0): void {
  const z = 1.1 - 0.07 * smooth(k);
  x.save();
  x.translate(v.w / 2 + v.d * 0.25 * (1 - smooth(k)), v.h / 2);
  x.scale(z, z);
  x.drawImage(layer, -v.w / 2, -v.h / 2, v.w, v.h);
  // 葡萄上一闪一闪的
  x.globalCompositeOperation = 'lighter';
  GLINTS.forEach(([gx, gy], i) => {
    const tw = Math.sin(sec * 2.3 + i * 1.9);
    if (tw <= 0.2) return;
    const r = v.d * 0.32 * tw;
    x.globalAlpha = (tw - 0.2) * 0.9;
    x.drawImage(A.spark, gx * v.d - r, gy * v.d - r, r * 2, r * 2);
  });
  x.restore();
  if (dim > 0.002) {
    x.save();
    x.fillStyle = `rgba(30, 18, 52, ${(dim * 0.46).toFixed(3)})`;
    x.fillRect(0, 0, v.w, v.h);
    x.restore();
  }
}
