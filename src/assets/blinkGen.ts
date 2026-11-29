// 照着一张头像做眨眼用的图（blinkMaker.ts 用）：框住眼睛，算出「眼皮合到 p」时盖在头像上的那一块。
// 出来的是和头像一样大的透明图，只有眼睛那里有东西（眼皮的肤色、一道眼线），叠在头像上就是半闭、闭眼的样子；
// 别的地方一个像素都不动，所以眨的时候只有眼睛在变。
// 做法：
//   1. 肤色：眼睛四周取一圈点，以眼睛下面（脸颊）为准，把颜色差得远的（头发、眉毛、睫毛）去掉，
//      剩下的照远近加权铺进眼睛里（四周是什么颜色，里面就接着什么颜色，脸上的明暗接得上）；
//   2. 眼皮的边：两个眼角不动，中间从上眼睑（睁着）落到下眼睑（闭上），p 走到哪边就盖到哪；
//   3. 眼线：沿着眼皮的边画一道，颜色取框里上面那一截最深的（原来的上睫毛），中间粗、内眼角细；
//      闭上的那张在原来上眼睑的地方留一道淡淡的褶；
//   4. 挡在眼睛前面的头发留着：从框外伸进来、颜色和头发一样的那几绺不盖（发色和睫毛分不开时不管）；
//      框外面只在皮肤上淡出去，不往头发上抹。
// 只做像素运算，不碰页面，好测（tests/blink-gen.test.ts）

export interface Pixels {
  data: Uint8ClampedArray; // RGBA，一行一行
  width: number;
  height: number;
}

// 眼睛的框（头像的像素坐标）：上睫毛到下眼睑、内眼角到外眼角
export interface EyeBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

// 可以调的三样，都是 -1～1，0 是默认
export interface BlinkTune {
  line: number; // 闭上以后眼线的高低：负的往上，正的往下
  bow: number; // 眼线的弧度：正的往下弯（平常闭眼），负的往上弯（笑眼）
  thick: number; // 眼线的粗细：负的细，正的粗
}

export const DEFAULT_TUNE: BlinkTune = { line: 0, bow: 0, thick: 0 };

// 眨眼中间那一张合到多少
export const HALF_AT = 0.55;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

// 眼睛这一块的形状：框里面全盖住，四个角收圆，往外一点点淡掉。s 是「离中心多远」（1 正好在框边的中点）
const SHAPE_N = 4;
const FEATHER = 0.3;
const shapeAt = (u: number, v: number): number => (Math.abs(2 * u - 1) ** SHAPE_N + Math.abs(2 * v - 1) ** SHAPE_N) ** (1 / SHAPE_N);
// 取肤色的那一圈画在多远
const RING = 1 + FEATHER + 0.14;
const RING_POINTS = 72;
// 和脸颊的颜色差多少以内算皮肤（RGB 的距离）
const SKIN_NEAR = 46;
// 头发：和发色差多少以内算头发；发色要和肤色、睫毛差这么多才分得开
const HAIR_NEAR = 44;
const HAIR_FAR = 62;
// 发色和睫毛分不开时：框外面这么远（框高、框宽的几分之几）已经是头发，才算头发伸进来
const OUTSIDE = 0.12;

type RGB = [number, number, number];
const dist3 = (a: ArrayLike<number>, b: ArrayLike<number>): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// 两个眼角在框里多高、闭上以后眼线中间比眼角低多少（都是框高的几分之几）
export function lidShape(tune: BlinkTune): { corner: number; bow: number } {
  const corner = clamp(0.62 + tune.line * 0.26, 0.2, 0.95);
  const bow = 0.13 + tune.bow * 0.3;
  return { corner, bow: clamp(bow, -0.3, 1.02 - corner) };
}

// 眼皮的边在横向 u（0～1）处多高（框高的几分之几，0 是框顶）：一条两头落在眼角上的弧。
// p=0 睁着：弧顶在框顶上面一点，什么都不盖；p=1 闭上：往下弯，贴着下眼睑
export function lidEdge(u: number, p: number, tune: BlinkTune): number {
  const { corner, bow } = lidShape(tune);
  const s = Math.min(1, 4 * u * (1 - u));
  return corner + s * lerp(-(corner + 0.08), bow, clamp(p, 0, 1));
}

// 眼线在 o 处多粗（o：0 内眼角，1 外眼角；返回最粗处的几分之几）：内眼角细，过了中间最粗，到外眼角收一点
export function lashTaper(o: number): number {
  return lerp(0.34, 1, smooth(0, 0.55, o)) * lerp(1, 0.62, smooth(0.78, 1, o));
}

function at(src: Pixels, x: number, y: number): [number, number, number, number] {
  const xi = clamp(Math.round(x), 0, src.width - 1);
  const yi = clamp(Math.round(y), 0, src.height - 1);
  const i = (yi * src.width + xi) * 4;
  return [src.data[i], src.data[i + 1], src.data[i + 2], src.data[i + 3]];
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[s.length >> 1] : 0;
};

interface Sample {
  x: number;
  y: number;
  c: RGB;
}

// 眼睛四周一圈里是皮肤的点（铺眼皮用）。以眼睛下面那半圈的中间色为准；一个都挑不出来就只用那个中间色。
// hair：上面和两边那大半圈里不是皮肤的点的中间色（多半是刘海、鬓角），太少、或者和肤色差不多就是 null
export function skinRing(src: Pixels, eye: EyeBox): { ref: RGB; samples: Sample[]; hair: RGB | null } {
  const cx = eye.x + eye.w / 2;
  const cy = eye.y + eye.h / 2;
  const all: (Sample & { below: boolean; above: boolean })[] = [];
  for (let k = 0; k < RING_POINTS; k++) {
    const th = (k / RING_POINTS) * Math.PI * 2;
    const c = Math.cos(th);
    const s = Math.sin(th);
    const x = cx + (eye.w / 2) * RING * Math.sign(c) * Math.abs(c) ** (2 / SHAPE_N);
    const y = cy + (eye.h / 2) * RING * Math.sign(s) * Math.abs(s) ** (2 / SHAPE_N);
    if (x < 0 || y < 0 || x > src.width - 1 || y > src.height - 1) continue;
    // 这一点周围 3×3 的平均（躲开一两个像素的噪点）；透明的地方（头像抠过图）不算
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const px = at(src, x + dx, y + dy);
        if (px[3] < 200) continue;
        r += px[0];
        g += px[1];
        b += px[2];
        n++;
      }
    }
    if (n < 5) continue;
    all.push({ x, y, c: [r / n, g / n, b / n], below: s > 0.25, above: s <= 0.25 });
  }
  const mid = (ps: Sample[]): RGB => [median(ps.map((p) => p.c[0])), median(ps.map((p) => p.c[1])), median(ps.map((p) => p.c[2]))];
  const base = all.filter((p) => p.below).length >= 6 ? all.filter((p) => p.below) : all;
  const ref: RGB = base.length ? mid(base) : [236, 214, 200];
  const near = (p: Sample) => dist3(p.c, ref) <= SKIN_NEAR;
  const over = all.filter((p) => p.above && !near(p));
  const hair = over.length >= 5 ? mid(over) : null;
  return { ref, samples: all.filter(near).map(({ x, y, c }) => ({ x, y, c })), hair: hair && dist3(hair, ref) > HAIR_FAR ? hair : null };
}

// 眼线的颜色：框里上面那一截（上睫毛在那里）最深的四分之一
export function lashColor(src: Pixels, eye: EyeBox): RGB {
  const px: { l: number; c: RGB }[] = [];
  const x0 = clamp(Math.floor(eye.x), 0, src.width - 1);
  const x1 = clamp(Math.ceil(eye.x + eye.w), 0, src.width);
  const y0 = clamp(Math.floor(eye.y), 0, src.height - 1);
  const y1 = clamp(Math.ceil(eye.y + eye.h * 0.42), 0, src.height);
  // 大图隔几个像素取一个，够用了
  const step = Math.max(1, Math.floor(Math.sqrt(((x1 - x0) * (y1 - y0)) / 4000)));
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const i = (y * src.width + x) * 4;
      if (src.data[i + 3] < 200) continue;
      const c: RGB = [src.data[i], src.data[i + 1], src.data[i + 2]];
      px.push({ l: 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2], c });
    }
  }
  if (!px.length) return [40, 30, 34];
  px.sort((a, b) => a.l - b.l);
  const dark = px.slice(0, Math.max(1, Math.round(px.length * 0.25)));
  return [0, 1, 2].map((k) => dark.reduce((a, p) => a + p.c[k], 0) / dark.length) as RGB;
}

// 挡在眼睛前面的头发：这一块里不该盖的像素（1 是头发，0 不是；边上糊一圈好接）。
//   发色和睫毛分得开：颜色像头发、又从这一块的边上一路连进来的都算。眼睛里面碰巧和头发一个颜色的（金发金瞳）连不到外面，不算；
//   分不开（黑发黑睫毛）：只认从框外面笔直伸进来的——框顶上面、框左右两边外面已经是头发，顺着往里还是头发的那一截
//   （框画大了把刘海、鬓角框进来就是这样）。睫毛是从框里面起的，不算；刘海真压在睫毛上时那几列的睫毛留着，总比刘海缺一块好
function hairMask(src: Pixels, eye: EyeBox, x0: number, y0: number, W: number, H: number, hair: RGB | null, skin: RGB, lash: RGB): Float32Array {
  const soft = new Float32Array(W * H);
  if (!hair) return soft;
  const apart = dist3(hair, lash) >= HAIR_FAR;
  const like = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = ((y0 + y) * src.width + x0 + x) * 4;
      const c: RGB = [src.data[i], src.data[i + 1], src.data[i + 2]];
      const d = dist3(c, hair);
      if (src.data[i + 3] >= 200 && d < HAIR_NEAR && d < dist3(c, skin) && (!apart || d < dist3(c, lash))) like[y * W + x] = 1;
    }
  }
  const seen = new Uint8Array(W * H);
  if (apart) {
    // 从四条边往里漫：只走像头发的像素
    const stack: number[] = [];
    const push = (x: number, y: number) => {
      const k = y * W + x;
      if (x < 0 || y < 0 || x >= W || y >= H || seen[k] || !like[k]) return;
      seen[k] = 1;
      stack.push(k);
    };
    for (let x = 0; x < W; x++) {
      push(x, 0);
      push(x, H - 1);
    }
    for (let y = 0; y < H; y++) {
      push(0, y);
      push(W - 1, y);
    }
    while (stack.length) {
      const k = stack.pop()!;
      const x = k % W;
      const y = (k - x) / W;
      push(x + 1, y);
      push(x - 1, y);
      push(x, y + 1);
      push(x, y - 1);
    }
  } else {
    // 框在这一块里的位置
    const bx0 = Math.round(eye.x - x0);
    const bx1 = Math.round(eye.x + eye.w - x0);
    const by0 = Math.round(eye.y - y0);
    const my = Math.max(2, Math.round(eye.h * OUTSIDE));
    const mx = Math.max(2, Math.round(eye.w * OUTSIDE));
    // 从上面：框顶上面 my 个像素那里已经是头发，往下一直是头发的那一截（最多到框的一半高）
    for (let x = Math.max(0, bx0 - mx); x < Math.min(W, bx1 + mx); x++) {
      const top = by0 - my;
      if (top < 0 || !like[top * W + x]) continue;
      for (let y = top; y < Math.min(H, by0 + eye.h * 0.5) && like[y * W + x]; y++) seen[y * W + x] = 1;
    }
    // 从左右：框边外面 mx 个像素那里已经是头发，往里一直是头发的那一截（最多到框宽的三分之一）
    for (let y = 0; y < H; y++) {
      const l = bx0 - mx;
      if (l >= 0 && like[y * W + l]) for (let x = l; x < Math.min(W, bx0 + eye.w * 0.34) && like[y * W + x]; x++) seen[y * W + x] = 1;
      const r = bx1 - 1 + mx;
      if (r < W && like[y * W + r]) for (let x = r; x >= Math.max(0, bx1 - eye.w * 0.34) && like[y * W + x]; x--) seen[y * W + x] = 1;
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let a = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) a += seen[clamp(y + dy, 0, H - 1) * W + clamp(x + dx, 0, W - 1)];
      soft[y * W + x] = a / 9;
    }
  }
  return soft;
}

// 点 (px, py) 到线段 a-b 的距离，和落在线段上多远（0～1）
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): [number, number] {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? clamp(((px - ax) * dx + (py - ay) * dy) / len, 0, 1) : 0;
  return [Math.hypot(px - (ax + dx * t), py - (ay + dy * t)), t];
}

export interface LidPatch {
  x: number; // 这一块左上角在头像上的位置
  y: number;
  width: number;
  height: number;
  data: Uint8ClampedArray; // RGBA，没有预乘
}

// 一只眼睛合到 p 时盖上去的那一块。outer：外眼角在哪边（-1 左，1 右），眼线往那边粗
export function lidPatch(src: Pixels, eye: EyeBox, p: number, tune: BlinkTune = DEFAULT_TUNE, outer: -1 | 1 = 1): LidPatch {
  const pad = Math.ceil(Math.max(eye.w, eye.h) * (RING - 1) * 0.5) + 2;
  const x0 = clamp(Math.floor(eye.x) - pad, 0, src.width);
  const y0 = clamp(Math.floor(eye.y) - pad, 0, src.height);
  const x1 = clamp(Math.ceil(eye.x + eye.w) + pad, 0, src.width);
  const y1 = clamp(Math.ceil(eye.y + eye.h) + pad, 0, src.height);
  const W = Math.max(0, x1 - x0);
  const H = Math.max(0, y1 - y0);
  const out = new Uint8ClampedArray(W * H * 4);
  const patch: LidPatch = { x: x0, y: y0, width: W, height: H, data: out };
  if (!W || !H || eye.w < 2 || eye.h < 2 || p <= 0) return patch;

  const { ref, samples, hair } = skinRing(src, eye);
  const lash = lashColor(src, eye);
  const keep = hairMask(src, eye, x0, y0, W, H, hair, ref, lash);
  const shut = p >= 0.999;
  // 眼线：沿着眼皮的边取一串点，两头各伸出去一点
  const N = 40;
  const EXT = 0.03;
  const line = (edge: (u: number) => number, thick: number, taper: (o: number) => number): [number, number, number][] => {
    const pts: [number, number, number][] = []; // x, y, 这一点多粗
    for (let i = 0; i <= N; i++) {
      const u = lerp(-EXT, 1 + EXT, i / N);
      const o = clamp(outer > 0 ? u : 1 - u, 0, 1);
      pts.push([eye.x + u * eye.w, eye.y + edge(u) * eye.h, thick * taper(o)]);
    }
    return pts;
  };
  // 离这串点多远（减掉那一处的半个粗细）：负的在线里面
  const off = (pts: [number, number, number][], X: number, Y: number): number => {
    let best = Infinity;
    let half = 0;
    for (let i = 0; i < N; i++) {
      const [d, t] = segDist(X, Y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      if (d < best) {
        best = d;
        half = lerp(pts[i][2], pts[i + 1][2], t) / 2;
      }
    }
    return best - half;
  };
  // 框越扁眼线越细不下去：最细 1.3 个像素。闭上的那张眼线粗一点（上下睫毛合在一起）
  const thick = Math.max(1.3, eye.h * 0.14 * (shut ? 1.12 : 1) * 2 ** (tune.thick * 1.1));
  const lashPts = line((u) => lidEdge(u, p, tune), thick, lashTaper);
  // 闭上以后原来上眼睑那里的一道褶：比肤色深一点、偏红，两头淡掉
  const { corner } = lidShape(tune);
  const creasePts = shut ? line((u) => corner - (corner - 0.16) * Math.min(1, 4 * u * (1 - u)), Math.max(1, eye.h * 0.03), (o) => Math.sin(Math.PI * clamp((o - 0.18) / 0.64, 0, 1))) : null;

  // 肤色：四周的皮肤照远近加权（越近越算数）。铺出来很平缓，隔几个像素算一个点，中间插值
  const G = Math.max(1, Math.round(Math.min(eye.w, eye.h) / 20));
  const GW = Math.ceil(W / G) + 1;
  const GH = Math.ceil(H / G) + 1;
  const grid = new Float32Array(GW * GH * 3);
  for (let gy = 0; gy < GH; gy++) {
    for (let gx = 0; gx < GW; gx++) {
      const X = x0 + gx * G + 0.5;
      const Y = y0 + gy * G + 0.5;
      let sw = 0;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      for (const s of samples) {
        const dx = (s.x - X) / eye.w;
        const dy = (s.y - Y) / eye.h;
        const w = 1 / (dx * dx + dy * dy + 0.004) ** 1.5;
        sw += w;
        sr += w * s.c[0];
        sg += w * s.c[1];
        sb += w * s.c[2];
      }
      const k = (gy * GW + gx) * 3;
      grid[k] = sw ? sr / sw : ref[0];
      grid[k + 1] = sw ? sg / sw : ref[1];
      grid[k + 2] = sw ? sb / sw : ref[2];
    }
  }
  // 眼线两头最陡的地方，竖着量的距离是垂直距离的两倍多：离眼皮的边这么远以外不用细算
  const reach = thick * 3 + 3;

  for (let yy = 0; yy < H; yy++) {
    for (let xx = 0; xx < W; xx++) {
      const X = x0 + xx + 0.5;
      const Y = y0 + yy + 0.5;
      const u = (X - eye.x) / eye.w;
      const v = (Y - eye.y) / eye.h;
      let region = 1 - smooth(1, 1 + FEATHER, shapeAt(u, v));
      if (region <= 0) continue;
      // 挡在前面的头发不盖
      region *= 1 - keep[yy * W + xx];
      const fx = xx / G;
      const fy = yy / G;
      const gx = Math.floor(fx);
      const gy = Math.floor(fy);
      const tx = fx - gx;
      const ty = fy - gy;
      const k00 = (gy * GW + gx) * 3;
      const k10 = k00 + 3;
      const k01 = k00 + GW * 3;
      const k11 = k01 + 3;
      const mix = (c: number) => lerp(lerp(grid[k00 + c], grid[k10 + c], tx), lerp(grid[k01 + c], grid[k11 + c], tx), ty);
      let r = mix(0);
      let g = mix(1);
      let b = mix(2);
      // 框外面那一圈只在皮肤上淡出去：底下是头发、眉毛就不抹
      if (u < 0 || u > 1 || v < 0 || v > 1) {
        const i = ((y0 + yy) * src.width + x0 + xx) * 4;
        region *= 1 - smooth(30, 70, Math.hypot(src.data[i] - r, src.data[i + 1] - g, src.data[i + 2] - b));
        if (region <= 0) continue;
      }
      // 眼皮盖到哪：闭上的那张整块都盖；半闭的只盖眼皮的边以上（边上留一个像素的过渡）
      const edge = eye.y + lidEdge(clamp(u, 0, 1), p, tune) * eye.h;
      const cover = region * (shut ? 1 : clamp(edge - Y + 0.5, 0, 1));
      // 眼线（两头伸出去的那一点跟着这一块一起淡掉）
      const la = Math.abs(Y - (eye.y + lidEdge(clamp(u, -EXT, 1 + EXT), p, tune) * eye.h)) < reach ? clamp(0.5 - off(lashPts, X, Y), 0, 1) * Math.min(1, region * 1.6) : 0;
      const a = cover + la * (1 - cover);
      if (a <= 0.003) continue;
      if (creasePts && cover > 0) {
        const ca = Math.abs(Y - (eye.y + (corner - (corner - 0.16) * Math.min(1, 4 * u * (1 - u))) * eye.h)) < reach ? clamp(0.5 - off(creasePts, X, Y), 0, 1) * 0.34 : 0;
        r = lerp(r, r * 0.9, ca);
        g = lerp(g, g * 0.74, ca);
        b = lerp(b, b * 0.72, ca);
      }
      const o = (yy * W + xx) * 4;
      // 眼线压在眼皮上面
      out[o] = (lash[0] * la + r * cover * (1 - la)) / a;
      out[o + 1] = (lash[1] * la + g * cover * (1 - la)) / a;
      out[o + 2] = (lash[2] * la + b * cover * (1 - la)) / a;
      out[o + 3] = Math.round(a * 255);
    }
  }
  return patch;
}

// 两只眼睛的外眼角各在哪边：左边那只的在左，右边那只的在右；只有一只就看它在脸的哪一半
export function outerSides(eyes: EyeBox[], width: number): (-1 | 1)[] {
  if (eyes.length < 2) return eyes.map((e) => (e.x + e.w / 2 < width / 2 ? -1 : 1));
  const mid = eyes.reduce((a, e) => a + e.x + e.w / 2, 0) / eyes.length;
  return eyes.map((e) => (e.x + e.w / 2 < mid ? -1 : 1));
}

// 整张：和头像一样大的透明图，上面只有合到 p 的眼皮。叠在头像上就是这一帧
export function blinkFrame(src: Pixels, eyes: EyeBox[], p: number, tune: BlinkTune = DEFAULT_TUNE): Pixels {
  const data = new Uint8ClampedArray(src.width * src.height * 4);
  const sides = outerSides(eyes, src.width);
  eyes.forEach((eye, k) => {
    const patch = lidPatch(src, eye, p, tune, sides[k]);
    for (let y = 0; y < patch.height; y++) {
      for (let x = 0; x < patch.width; x++) {
        const s = (y * patch.width + x) * 4;
        const a = patch.data[s + 3];
        if (!a) continue;
        const d = ((patch.y + y) * src.width + patch.x + x) * 4;
        // 两只眼睛的框叠到一起时，后面的压在前面的上面
        const da = data[d + 3];
        const sa = a / 255;
        const oa = sa + (da / 255) * (1 - sa);
        for (let c = 0; c < 3; c++) data[d + c] = (patch.data[s + c] * sa + data[d + c] * (da / 255) * (1 - sa)) / oa;
        data[d + 3] = Math.round(oa * 255);
      }
    }
  });
  return { data, width: src.width, height: src.height };
}

// 一开始把框放哪：头像一般是框住脸、头顶留一点的竖图，两只眼睛在中间偏上、左右对称。只是个起点，人再挪
export function guessEyes(width: number, height: number): EyeBox[] {
  const w = width * 0.2;
  const h = Math.min(height * 0.085, w * 0.62);
  const y = height * 0.44 - h / 2;
  return [
    { x: width * 0.33 - w / 2, y, w, h },
    { x: width * 0.67 - w / 2, y, w, h },
  ];
}
