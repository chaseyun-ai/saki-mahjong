import { HARVEST } from '../abilities/takami';
import { type Kind, type TileId, isRed, kindOf } from '../engine/tiles';

// 涉谷尧深「收获时期」的演出（照原作那一段的分镜）：最后一局发完牌——
//   1. 桌布染成浅浅的荧绿
//   2. 她的牌河里浮出整场种下的牌（每局第一巡打的那张），第一张先亮一下、慢慢溶进桌面，其余的一张接一张溶进去
//   3. 桌面把它们喝下去（一圈光从她的牌河荡开），那里抽出一棵芽：葡萄藤长大、分枝、展叶，开花，结出一串串绿提
//   4. 收回来的牌就挂在葡萄串里，熟了摘下来，和她手里其余的牌摊成一排给四家看（她自己也看得到）
//   5. 那一排收回她手里，藤淡掉，桌布褪回原色，牌局接着打
// 这里只算时间表、挂哪几张、藤怎么长（都是纯计算）；画在 harvestCut.ts（三种视角共用的那一层，2D 的桌布、溶解也在那里），
// 3D、2.5D 的桌布和溶进桌面的牌在 ui3d/harvestFx.ts。

// 各段多少毫秒
export const HARVEST_CUT = {
  tint: 900, // 桌布染绿
  seedIn: 380, // 种下的牌浮出来
  firstGlow: 520, // 第一张先亮一下
  firstSink: 1150, // 第一张溶进去
  sinkGap: 140, // 其余的一张接一张，隔这么久
  sink: 760, // 其余的每张溶多久
  swallow: 650, // 桌面喝下去：一圈光从牌河荡开
  sprout: 650, // 抽芽
  grow: 2100, // 长大、分枝、展叶
  bloom: 1000, // 开花
  fruit: 1400, // 结果：葡萄一颗颗鼓起来，牌挂在串里
  ripe: 550, // 熟了，晃一晃
  pick: 900, // 摘下来，飞成一排
  reveal: 2600, // 摊着给大家看
  out: 700, // 收回手里，藤淡掉、桌布褪色
} as const;

// 连庄（或者东风战南入）又收获一次：不再溶一遍种子，藤长得快一些
export const HARVEST_SHORT = { tint: 600, sprout: 350, grow: 1100, bloom: 550, fruit: 800, ripe: 250, pick: 700, reveal: 2000, out: 600 } as const;

// 系统设了“减少动态效果”：长好、结满的藤定住放一会儿，再定住摊开的手牌
export const HARVEST_STILL = { vine: 1400, reveal: 2400, out: 320 } as const;

export type Span = [number, number];

export interface HarvestTimes {
  tint: Span;
  seedsIn: number; // 种下的牌开始浮出来（没有就是 -1）
  glow: Span; // 第一张亮一下
  sinks: Span[]; // 每张溶进去的那一段（按种下的顺序）
  swallow: Span;
  sprout: Span;
  grow: Span;
  bloom: Span;
  fruit: Span;
  ripe: Span;
  pick: Span;
  reveal: Span;
  out: Span; // 从这里起牌局可以接着走
  total: number;
}

// lead：开头先等多久（3D 牌桌的发牌动画）；桌布在等的最后半秒就开始染
export function harvestTimes(seeds: number, opts: { lead?: number; short?: boolean } = {}): HarvestTimes {
  const lead = Math.max(0, opts.lead ?? 0);
  const C = HARVEST_CUT;
  const S = HARVEST_SHORT;
  const short = !!opts.short || seeds <= 0;
  const tintLen = short ? S.tint : C.tint;
  const tint0 = Math.max(0, lead - 500);
  const tint: Span = [tint0, tint0 + tintLen];
  let seedsIn = -1;
  let glow: Span = [tint[1], tint[1]];
  const sinks: Span[] = [];
  let end = Math.max(lead, tint0 + tintLen * 0.7);
  if (!short) {
    seedsIn = end;
    glow = [seedsIn + C.seedIn, seedsIn + C.seedIn + C.firstGlow];
    sinks.push([glow[1], glow[1] + C.firstSink]);
    for (let i = 1; i < seeds; i++) {
      const at = glow[1] + C.firstSink * 0.75 + (i - 1) * C.sinkGap;
      sinks.push([at, at + C.sink]);
    }
    end = Math.max(...sinks.map((s) => s[1]));
  }
  const swallow: Span = [end, end + (short ? 0 : C.swallow)];
  const len = short ? S : C;
  const sprout: Span = [end + (short ? 0 : 150), end + (short ? 0 : 150) + len.sprout];
  const grow: Span = [sprout[0] + len.sprout * 0.7, sprout[0] + len.sprout * 0.7 + len.grow];
  const bloom: Span = [grow[1] - len.bloom * 0.35, grow[1] + len.bloom * 0.65];
  const fruit: Span = [bloom[1] - len.fruit * 0.18, bloom[1] + len.fruit * 0.82];
  const ripe: Span = [fruit[1], fruit[1] + len.ripe];
  const pick: Span = [ripe[1], ripe[1] + len.pick];
  const reveal: Span = [pick[1] - 150, pick[1] - 150 + len.reveal];
  const out: Span = [reveal[1], reveal[1] + len.out];
  return { tint, seedsIn, glow, sinks, swallow, sprout, grow, bloom, fruit, ripe, pick, reveal, out, total: out[1] };
}

// 走到这一段的多少（0–1）
export function spanT(s: Span, t: number): number {
  if (s[1] <= s[0]) return t >= s[0] ? 1 : 0;
  return Math.min(1, Math.max(0, (t - s[0]) / (s[1] - s[0])));
}

// 配音、音效跟着走的那几下（时间、哪一下）
export type HarvestCue = 'tint' | 'first' | 'sink' | 'swallow' | 'sprout' | 'grow' | 'bloom' | 'fruit' | 'pick' | 'reveal' | 'out';

export function harvestCues(t: HarvestTimes): { at: number; cue: HarvestCue }[] {
  const out: { at: number; cue: HarvestCue }[] = [{ at: t.tint[0], cue: 'tint' }];
  t.sinks.forEach((s, i) => out.push({ at: s[0], cue: i === 0 ? 'first' : 'sink' }));
  if (t.sinks.length) out.push({ at: t.swallow[0], cue: 'swallow' });
  out.push(
    { at: t.sprout[0], cue: 'sprout' },
    { at: t.grow[0], cue: 'grow' },
    { at: t.bloom[0], cue: 'bloom' },
    { at: t.fruit[0], cue: 'fruit' },
    { at: t.pick[0], cue: 'pick' },
    { at: t.reveal[0], cue: 'reveal' },
    { at: t.out[0], cue: 'out' },
  );
  return out.sort((a, b) => a.at - b.at);
}

// 收回来的牌：她手里种下的那几种牌，每种最多种下的张数（同种最多 4 张），一共最多 HARVEST.max 张——
// 和 takami.ts 的 beforeDeal 收的一样多（种得多的先收）。按牌排好
export function harvestFruit(hand: TileId[], seeds: Kind[]): TileId[] {
  const want = new Map<Kind, number>();
  for (const k of seeds) want.set(k, Math.min(4, (want.get(k) ?? 0) + 1));
  const out: TileId[] = [];
  for (const [k, n] of [...want].sort((a, b) => b[1] - a[1])) {
    const have = hand.filter((t) => kindOf(t) === k).sort((a, b) => a - b);
    out.push(...have.slice(0, Math.min(n, HARVEST.max - out.length)));
  }
  return out.sort((a, b) => a - b);
}

// 种下的是一种牌：画哪一张（不画成赤牌）
export function plainTile(k: Kind): TileId {
  for (let i = 0; i < 4; i++) if (!isRed(k * 4 + i)) return k * 4 + i;
  return k * 4;
}

// 一串葡萄挂哪几张：同一种牌挂一串；串太多（超过 most）就把相邻、加起来最少的两串并成一串
export function harvestBunches(fruit: TileId[], most = 5): TileId[][] {
  const groups: TileId[][] = [];
  for (const t of [...fruit].sort((a, b) => a - b)) {
    const last = groups.at(-1);
    if (last && kindOf(last[0]) === kindOf(t)) last.push(t);
    else groups.push([t]);
  }
  while (groups.length > Math.max(1, most)) {
    let best = 0;
    for (let i = 1; i < groups.length - 1; i++) if (groups[i].length + groups[i + 1].length < groups[best].length + groups[best + 1].length) best = i;
    groups.splice(best, 2, [...groups[best], ...groups[best + 1]]);
  }
  return groups;
}

// 一串里的牌一行摆几张：上宽下窄，像一串葡萄
export function bunchRows(n: number): number[] {
  if (n <= 1) return [1];
  if (n === 2) return [2];
  if (n === 3) return [2, 1];
  if (n === 4) return [2, 2];
  if (n === 5) return [3, 2];
  const rows: number[] = [];
  let left = n;
  while (left > 0) {
    const k = Math.min(3, left);
    rows.push(k);
    left -= k;
  }
  return rows;
}

// ---------- 葡萄藤怎么长 ----------

export interface Pt {
  x: number;
  y: number;
}

// 一根藤（主干、枝、挂葡萄的小梗）：一串点，从根往梢；width 是根上多粗；
// 在长大那一段的 from 开始长、长 dur（都是 0–1，按长大那一段算）
export interface VinePath {
  pts: Pt[];
  acc: number[]; // 到每个点累计多长
  width: number;
  from: number;
  dur: number;
  kind: 'stem' | 'arm' | 'twig' | 'shoot';
}

// 一片叶子：叶柄长在 (x, y)，叶尖朝 angle（弧度，0 是朝右，往下是正），size 是叶子多长；at 是什么时候开始展开（按长大那一段算）
export interface VineLeaf {
  x: number;
  y: number;
  angle: number;
  size: number;
  at: number;
  tone: number; // 0–1：叶子深浅
  flip: boolean;
}

// 一根卷须：从 (x, y) 朝 angle 伸出去，卷 turns 圈
export interface VineCurl {
  x: number;
  y: number;
  angle: number;
  size: number;
  turns: number;
  dir: 1 | -1;
  at: number;
}

export interface VineGrape {
  x: number;
  y: number;
  r: number;
  at: number; // 结果那一段走到多少时开始鼓起来（0–1）
}

export interface VineBunch {
  tiles: TileId[];
  twig: number; // 挂它的那根小梗是 paths 里的第几根
  hang: Pt; // 挂在枝上的那一点
  top: Pt; // 葡萄串的顶（小梗的下端）
  slots: Pt[]; // 每张牌的中心
  grapes: VineGrape[];
  flowers: Pt[];
  at: number; // 这一串排第几个熟（0–1）
  sway: number; // 晃的相位
  box: { x0: number; y0: number; x1: number; y1: number };
}

export interface VineLayout {
  w: number;
  h: number;
  unit: number; // 画面短边
  root: Pt;
  crown: Pt;
  paths: VinePath[];
  leaves: VineLeaf[];
  curls: VineCurl[];
  bunches: VineBunch[];
  tw: number; // 挂着的牌多宽、多高
  th: number;
}

// 固定种子的随机数：同一局每次放都是同一棵藤
export function harvestRng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function bezier(p0: Pt, p1: Pt, p2: Pt, p3: Pt, n: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push({
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    });
  }
  return out;
}

function pathOf(pts: Pt[], width: number, from: number, dur: number, kind: VinePath['kind']): VinePath {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  return { pts, acc, width, from, dur, kind };
}

// 藤上离根 s 那一点、那里的走向（弧度）
export function pointAt(p: VinePath, s: number): { x: number; y: number; angle: number } {
  const total = p.acc[p.acc.length - 1];
  const d = Math.min(total, Math.max(0, s));
  let i = 1;
  while (i < p.acc.length - 1 && p.acc[i] < d) i++;
  const a = p.pts[i - 1];
  const b = p.pts[i];
  const seg = p.acc[i] - p.acc[i - 1] || 1;
  const k = (d - p.acc[i - 1]) / seg;
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, angle: Math.atan2(b.y - a.y, b.x - a.x) };
}

export const pathLength = (p: VinePath): number => p.acc[p.acc.length - 1];

// 长大那一段走到 g（0–1）时，这根藤长到了多长（0–1）：先快后慢
export function pathFront(p: VinePath, g: number): number {
  const k = Math.min(1, Math.max(0, (g - p.from) / p.dur));
  return 1 - (1 - k) * (1 - k) * (1 - k * 0.35);
}

// 这一点在藤长到这里以后多久（按长大那一段算）。front 是 0–1 的反函数：pathFront 到 frac 的 g
export function reachAt(p: VinePath, frac: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    const f = Math.min(1, Math.max(0, mid));
    const front = 1 - (1 - f) * (1 - f) * (1 - f * 0.35);
    if (front < frac) lo = mid;
    else hi = mid;
  }
  return p.from + hi * p.dur;
}

// w、h：画面（或 2D 牌桌）多大；root：藤从哪里长出来（她牌河的中心）；bunches：每串挂哪几张
export function vineLayout(w: number, h: number, root: Pt, bunches: TileId[][], seed = 11): VineLayout {
  const rnd = harvestRng(seed);
  const u = Math.min(w, h);
  const wide = w / h;
  // 葡萄架横在画面上半截：根在下面就往上爬；根已经在很上面（2D 的对家）就往下垂到桌子中间再分枝
  let cy = Math.min(h * 0.3, root.y - 0.16 * u);
  if (cy < h * 0.13) cy = Math.max(h * 0.3, root.y + 0.13 * u);
  const crown: Pt = { x: w * 0.5 * 0.72 + root.x * 0.28, y: cy };
  const side = root.x <= crown.x ? 1 : -1;
  const dy = crown.y - root.y;
  // 主干：S 形往上爬，到架子那里
  const stem = bezier(
    root,
    { x: root.x + side * 0.15 * u, y: root.y + dy * 0.32 },
    { x: crown.x - side * 0.13 * u, y: root.y + dy * 0.72 },
    crown,
    48,
  );
  const paths: VinePath[] = [pathOf(stem, 0.024 * u, 0, 0.5, 'stem')];
  // 两条臂：从架子中间往左右伸，中间拱起一点、两头垂下来
  const span = Math.min(w * 0.4, u * (wide > 1.2 ? 0.74 : 0.56));
  const arm = (dir: 1 | -1, lift: number) =>
    bezier(
      crown,
      { x: crown.x + dir * span * 0.3, y: crown.y - lift * u },
      { x: crown.x + dir * span * 0.72, y: crown.y - (lift - 0.03) * u },
      { x: crown.x + dir * span, y: crown.y + 0.05 * u },
      40,
    );
  const left = pathOf(arm(-1, 0.075 + rnd() * 0.02), 0.014 * u, 0.42, 0.52, 'arm');
  const right = pathOf(arm(1, 0.07 + rnd() * 0.02), 0.014 * u, 0.44, 0.5, 'arm');
  paths.push(left, right);
  // 架子上往上冒的一根嫩梢（梢头卷起来）
  const shootDir = -side as 1 | -1;
  paths.push(
    pathOf(
      bezier(crown, { x: crown.x + shootDir * 0.02 * u, y: crown.y - 0.06 * u }, { x: crown.x + shootDir * 0.09 * u, y: crown.y - 0.11 * u }, { x: crown.x + shootDir * 0.13 * u, y: crown.y - 0.1 * u }, 18),
      0.008 * u,
      0.5,
      0.4,
      'shoot',
    ),
  );

  // 挂着的牌多大：画面越小越小；串多、架子短放不下就再缩一点（一高一低错开着挂，可以挤一些）
  const k = Math.max(1, bunches.length);
  // 一串多宽（按牌宽算）：牌那一排，加两边各一圈葡萄
  const widths = bunches.map((b) => Math.max(...bunchRows(b.length)) * 1.06 + 1.62);
  const fit = (span * 2 * 0.94 * 1.6) / Math.max(1, widths.reduce((a, b) => a + b, 0));
  const tw = Math.max(14, Math.min(44, Math.max(18, u * 0.052), fit));
  const th = tw * 1.36;
  const gr = tw * 0.36;

  // 每串挂在哪：沿着架子从左到右排开，躲开主干上来的那一截
  const xs = Array.from({ length: k }, (_, i) => crown.x + span * (-0.84 + (1.68 * (i + 0.5)) / k));
  const gap = 0.1 * u;
  // （主干从 -side 那边爬上来，贴着中间的那一串挪到另一边）
  for (let i = 0; i < k; i++) if (Math.abs(xs[i] - crown.x) < gap) xs[i] = crown.x + (k === 1 ? side : Math.sign(xs[i] - crown.x) || side) * gap;
  const spacing = k > 1 ? Math.abs(xs[1] - xs[0]) : Infinity;
  const onArm = (x: number): Pt => {
    const p = x < crown.x ? left : right;
    let best = p.pts[0];
    for (const q of p.pts) if (Math.abs(q.x - x) < Math.abs(best.x - x)) best = q;
    return { x: best.x, y: best.y };
  };
  const out: VineBunch[] = [];
  const twigs: VinePath[] = [];
  bunches.forEach((tiles, i) => {
    const rows = bunchRows(tiles.length);
    const cols = Math.max(...rows);
    const bw = cols * tw * 1.06 + gr * 4.5;
    // 左右挤的时候一串高一串低
    const deep = spacing < bw * 1.04 && i % 2 === 1 ? (rows.length * th + gr * 2) * 0.62 : 0;
    const hang = onArm(xs[i]);
    const arm = xs[i] < crown.x ? left : right;
    // 挂的那一点离架子中间多远（0–1）：藤长到那里，小梗才往下长
    const reach = Math.min(1, Math.abs(hang.x - crown.x) / span);
    const top: Pt = { x: hang.x + (rnd() - 0.5) * 0.01 * u, y: hang.y + 0.035 * u + deep };
    const twigFrom = reachAt(arm, reach * 0.98);
    twigs.push(pathOf(bezier(hang, { x: hang.x + 0.01 * u, y: hang.y + (top.y - hang.y) * 0.35 }, { x: top.x - 0.008 * u, y: top.y - (top.y - hang.y) * 0.3 }, top, 10), 0.007 * u, Math.min(0.92, twigFrom), 0.14, 'twig'));
    // 牌：嵌在葡萄串里，上面先有一排葡萄，一行行往下，上宽下窄
    const slots: Pt[] = [];
    const blockTop = top.y + gr * 1.55;
    const rowSpans: [number, number, number][] = []; // 每一行牌：上沿、下沿、半宽
    let y = blockTop + th / 2;
    for (const n of rows) {
      for (let j = 0; j < n; j++) slots.push({ x: top.x + (j - (n - 1) / 2) * tw * 1.06, y });
      rowSpans.push([y - th / 2, y + th / 2, (n * tw * 1.06) / 2]);
      y += th * 1.02;
    }
    const blockBottom = rowSpans[rowSpans.length - 1][1];
    const tip = blockBottom + gr * 3.4;
    // 葡萄：蜂窝那样排满一串——顶上圆圆的肩，裹着每一行牌（两边各露出一圈），底下收成一个尖；
    // 整颗压在牌底下看不见的不要，露出一半的留着（牌像是嵌在葡萄串里）
    const ring = gr * 1.25;
    const halfAt = (gy: number): number => {
      if (gy < blockTop) return (rowSpans[0][2] + ring) * (0.62 + 0.38 * Math.sqrt(Math.max(0, (gy - top.y) / (blockTop - top.y))));
      const r = rowSpans.find(([a, b]) => gy >= a - gr * 0.5 && gy <= b + gr * 0.5);
      if (r) return r[2] + ring;
      const last = rowSpans[rowSpans.length - 1][2] + ring;
      const f = Math.min(1, (gy - blockBottom) / (tip - blockBottom));
      return last * (1 - f) + gr * 0.45 * f;
    };
    const grapes: VineGrape[] = [];
    const step = gr * 1.78;
    for (let gy = top.y + gr * 0.55, row = 0; gy <= tip; gy += step * 0.866, row++) {
      const f = (gy - top.y) / Math.max(1, tip - top.y);
      const half = halfAt(gy);
      for (let gx = -half + ((row % 2) * step) / 2; gx <= half + 0.01; gx += step) {
        const x = top.x + gx + (rnd() - 0.5) * gr * 0.3;
        const yy = gy + (rnd() - 0.5) * gr * 0.3;
        const r = gr * (0.86 + rnd() * 0.24);
        const hidden = slots.some((s) => Math.abs(x - s.x) < tw / 2 - r * 0.9 && Math.abs(yy - s.y) < th / 2 - r * 0.9);
        if (hidden) continue;
        grapes.push({ x, y: yy, r, at: Math.min(0.78, f * 0.55 + rnd() * 0.22) });
      }
    }
    // 花开在几颗葡萄的位置上
    const flowers = grapes.filter((_, j) => j % 3 === 0).map((g) => ({ x: g.x, y: g.y }));
    const xs0 = [...grapes.map((g) => g.x - g.r), ...slots.map((s) => s.x - tw / 2)];
    const xs1 = [...grapes.map((g) => g.x + g.r), ...slots.map((s) => s.x + tw / 2)];
    const ys1 = [...grapes.map((g) => g.y + g.r), ...slots.map((s) => s.y + th / 2)];
    out.push({
      tiles,
      twig: paths.length + twigs.length - 1,
      hang,
      top,
      slots,
      grapes,
      flowers,
      at: k > 1 ? (Math.abs(i - (k - 1) / 2) / ((k - 1) / 2)) * 0.35 : 0,
      sway: rnd() * Math.PI * 2,
      box: { x0: Math.min(...xs0), y0: hang.y, x1: Math.max(...xs1), y1: Math.max(...ys1) },
    });
  });
  paths.push(...twigs);

  // 叶子、卷须：沿着主干和两条臂，左右交替；叶子挡住葡萄串的不要
  const leaves: VineLeaf[] = [];
  const curls: VineCurl[] = [];
  const inBunch = (x: number, y: number) => out.some((b) => x > b.box.x0 - gr && x < b.box.x1 + gr && y > b.box.y0 + 0.01 * u && y < b.box.y1 + gr);
  for (const p of paths) {
    if (p.kind === 'twig') continue;
    const len = pathLength(p);
    const every = (p.kind === 'stem' ? 0.06 : 0.07) * u;
    let flip = rnd() < 0.5;
    for (let s = every * (0.6 + rnd() * 0.4); s < len - every * 0.25; s += every * (0.8 + rnd() * 0.45)) {
      const at = pointAt(p, s);
      const dir = flip ? 1 : -1;
      flip = !flip;
      // 叶子朝藤的一侧伸出去，再往下耷拉一点
      let angle = at.angle + dir * (1.05 + rnd() * 0.45);
      const down = Math.PI / 2;
      angle += (Math.atan2(Math.sin(down - angle), Math.cos(down - angle))) * 0.28;
      const near = 1 - Math.min(1, Math.hypot(at.x - crown.x, at.y - crown.y) / (0.6 * u));
      const size = u * (p.kind === 'stem' ? 0.06 : p.kind === 'shoot' ? 0.038 : 0.05) * (0.78 + rnd() * 0.42 + near * 0.22);
      const tipX = at.x + Math.cos(angle) * size;
      const tipY = at.y + Math.sin(angle) * size;
      const when = reachAt(p, s / len) + 0.03;
      if (!inBunch(tipX, tipY) && !inBunch((at.x + tipX) / 2, (at.y + tipY) / 2)) leaves.push({ x: at.x, y: at.y, angle, size, at: when, tone: rnd(), flip: rnd() < 0.5 });
      // 每隔两三片叶子，对面长一根卷须
      if (rnd() < 0.42) {
        const ca = at.angle - dir * (0.7 + rnd() * 0.5);
        curls.push({ x: at.x, y: at.y, angle: ca, size: u * (0.026 + rnd() * 0.014), turns: 1.4 + rnd() * 1.1, dir: rnd() < 0.5 ? 1 : -1, at: when + 0.02 });
      }
    }
  }
  return { w, h, unit: u, root, crown, paths, leaves, curls, bunches: out, tw, th };
}
