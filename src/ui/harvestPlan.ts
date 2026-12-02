import { HARVEST } from '../abilities/takami';
import { type Kind, type TileId, isRed, kindOf } from '../engine/tiles';

// 涉谷尧深「收获时期」的演出，照原作动画那一段的分镜，一个镜头一个镜头来（全屏）：
//   1. 桌面泛出荧光：牌桌亮成一片发白的水色
//   2. 种下的牌排成一排的特写：镜头从贴着桌面升到俯视，其余的牌暗下去，只有第一张亮着
//   3. 第一张化成一道往上的光
//   4. 其余的牌变成发白的影子，缩成几粒光点，沉进水面（「播撒向大地的种子」）
//   5. 水面荡开涟漪，冒出一根卷着的芽，扭着长粗，迎面长过来，树皮占满画面
//   6. 仰看大树：粉色的天、白云，镜头往后拉，枝一路分叉、长叶（「在枝繁叶茂、果实累累之际」）
//   7. 树冠：枝上抽出花穗，鼓成一串串青果，熟成透亮的绿提
//   8. 绿提的特写：她的手牌斜着一排滑进来（收回来的牌在最前面），停一下转正，摊着给四家看
//   9. 那一排收回她手里，画面淡掉，桌面褪回原色，牌局接着打
// 这里只算时间表、收回哪几张、那一排怎么排、树怎么长（都是纯计算）；
// 画在 harvestArt.ts（水面、藤、树、树冠、绿提）和 harvestCut.ts（那一层：种子、手牌、字幕、跳过）；
// 3D、2.5D 的桌布泛光在 ui3d/harvestFx.ts，2D 的垫在牌桌底下。

// 各段多少毫秒
export const HARVEST_CUT = {
  tint: 900, // 桌面泛出荧光；后一半全屏那一层盖上来
  row: 1200, // 种子那一排的特写：镜头升起来，其余的暗下去
  beam: 1300, // 第一张化成一道往上的光
  sow: 1100, // 其余的变白、缩成光点、沉下去
  sprout: 1400, // 涟漪、抽芽、扭着长粗（在 sow 收尾时就开始）
  wipe: 420, // 粗藤迎面长过来，树皮占满画面
  tree: 2700, // 仰看大树，镜头往后拉，分叉、长叶
  canopy: 2000, // 树冠：抽穗、结果、熟成绿提
  sweep: 850, // 绿提的特写，手牌斜着一排滑进来
  pose: 550, // 斜着停一下
  turn: 500, // 转正
  reveal: 2400, // 摊着给大家看
  out: 650, // 收回手里，画面淡掉、桌面褪色
} as const;

// 连庄（或者东风战南入）又收获一次：不再从种子演起，直接从树冠结果开始
export const HARVEST_SHORT = { tint: 600, canopy: 1300, sweep: 750, pose: 300, turn: 450, reveal: 2000, out: 600 } as const;

// 系统设了“减少动态效果”：只把摊开的手牌（背后是绿提）定住放一会儿
export const HARVEST_STILL = { reveal: 2600, out: 320 } as const;

// 抽芽在种子沉下去的最后这么久就开始
const SPROUT_EARLY = 300;
// 树冠那一段走到多少时葡萄熟（青的变成透亮的黄绿）
export const HARVEST_RIPE = 0.7;

// 原作里的两句旁白（当字幕放）
export const HARVEST_LINES = ['播撒向大地的种子', '在枝繁叶茂、果实累累之际'] as const;

export type Span = [number, number];

export interface HarvestTimes {
  full: boolean; // 从种子演起（不是短的）
  tint: Span; // 牌桌泛光
  cover: Span; // 全屏那一层盖上来
  row: Span;
  beam: Span;
  sow: Span;
  sprout: Span;
  wipe: Span;
  tree: Span;
  canopy: Span;
  ripe: number; // 葡萄熟的那一下
  sweep: Span;
  pose: Span;
  turn: Span;
  reveal: Span;
  out: Span; // 从这里起牌局可以接着走
  total: number;
}

// seeds：种下了几张（没有就放短的）；still：减少动态效果，盖上来以后直接定在摊开的那一幕
export function harvestTimes(seeds: number, opts: { short?: boolean; still?: boolean } = {}): HarvestTimes {
  const C = HARVEST_CUT;
  const S = HARVEST_SHORT;
  const full = !opts.short && !opts.still && seeds > 0;
  const len = full ? C : S;
  const tint: Span = [0, len.tint];
  const cover: Span = [len.tint * 0.5, len.tint];
  const start = len.tint * (2 / 3);
  const none: Span = [start, start];
  if (opts.still) {
    const reveal: Span = [start, start + HARVEST_STILL.reveal];
    const out: Span = [reveal[1], reveal[1] + HARVEST_STILL.out];
    return { full, tint, cover, row: none, beam: none, sow: none, sprout: none, wipe: none, tree: none, canopy: none, ripe: start, sweep: none, pose: none, turn: none, reveal, out, total: out[1] };
  }
  let row = none;
  let beam = none;
  let sow = none;
  let sprout = none;
  let wipe = none;
  let tree = none;
  let at = start;
  if (full) {
    row = [at, at + C.row];
    beam = [row[1], row[1] + C.beam];
    sow = [beam[1], beam[1] + C.sow];
    sprout = [sow[1] - SPROUT_EARLY, sow[1] - SPROUT_EARLY + C.sprout];
    wipe = [sprout[1], sprout[1] + C.wipe];
    tree = [wipe[1], wipe[1] + C.tree];
    at = tree[1];
  }
  const canopy: Span = [at, at + len.canopy];
  const sweep: Span = [canopy[1], canopy[1] + len.sweep];
  const pose: Span = [sweep[1], sweep[1] + len.pose];
  const turn: Span = [pose[1], pose[1] + len.turn];
  const reveal: Span = [turn[1], turn[1] + len.reveal];
  const out: Span = [reveal[1], reveal[1] + len.out];
  return { full, tint, cover, row, beam, sow, sprout, wipe, tree, canopy, ripe: canopy[0] + len.canopy * HARVEST_RIPE, sweep, pose, turn, reveal, out, total: out[1] };
}

// 走到这一段的多少（0–1）
export function spanT(s: Span, t: number): number {
  if (s[1] <= s[0]) return t >= s[0] ? 1 : 0;
  return Math.min(1, Math.max(0, (t - s[0]) / (s[1] - s[0])));
}

// 配音、音效跟着走的那几下（时间、哪一下）
export type HarvestCue = 'tint' | 'beam' | 'sow' | 'sprout' | 'wipe' | 'tree' | 'bloom' | 'fruit' | 'sweep' | 'reveal' | 'out';

export function harvestCues(t: HarvestTimes): { at: number; cue: HarvestCue }[] {
  const out: { at: number; cue: HarvestCue }[] = [{ at: t.tint[0], cue: 'tint' }];
  if (t.full) {
    out.push({ at: t.beam[0], cue: 'beam' }, { at: t.sow[0], cue: 'sow' }, { at: t.sprout[0], cue: 'sprout' }, { at: t.wipe[0], cue: 'wipe' }, { at: t.tree[0], cue: 'tree' });
  }
  if (t.canopy[1] > t.canopy[0]) out.push({ at: t.canopy[0], cue: 'bloom' }, { at: t.ripe, cue: 'fruit' });
  if (t.sweep[1] > t.sweep[0]) out.push({ at: t.sweep[0], cue: 'sweep' });
  out.push({ at: t.reveal[0], cue: 'reveal' }, { at: t.out[0], cue: 'out' });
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

// 摊开的那一排怎么排：收回来的在最前面（斜着滑进来时离镜头最近），一种牌挨在一起，收得多的那种排最前；
// 后面是她手里其余的牌，按牌排好
export function harvestRow(hand: TileId[], fruit: TileId[]): { id: TileId; fruit: boolean }[] {
  const got = new Set(fruit);
  const count = new Map<Kind, number>();
  for (const t of fruit) count.set(kindOf(t), (count.get(kindOf(t)) ?? 0) + 1);
  const first = hand.filter((t) => got.has(t)).sort((a, b) => count.get(kindOf(b))! - count.get(kindOf(a))! || kindOf(b) - kindOf(a) || a - b);
  const rest = hand.filter((t) => !got.has(t)).sort((a, b) => a - b);
  return [...first.map((id) => ({ id, fruit: true })), ...rest.map((id) => ({ id, fruit: false }))];
}

// 种下的是一种牌：画哪一张（不画成赤牌）
export function plainTile(k: Kind): TileId {
  for (let i = 0; i < 4; i++) if (!isRed(k * 4 + i)) return k * 4 + i;
  return k * 4;
}

export interface Pt {
  x: number;
  y: number;
}

// 固定种子的随机数：同一局每次放都是同一棵树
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

// ---------- 那棵大树怎么长 ----------

// 一根枝（树干也算）：一串点，从根往梢。坐标是树自己的：树根在 (0, 0)，往上是 −y，树干高五个单位左右。
// from、dur：在「仰看大树」那一段的什么时候开始长、长多久（都是 0–1）
export interface TreeBranch {
  pts: Pt[];
  acc: number[]; // 到每个点累计多长
  w0: number; // 根上多粗
  w1: number; // 梢上多粗
  from: number;
  dur: number;
  depth: number; // 0 树干，1 大枝，越大越细
  parent: number; // 长在哪一根上（树干是 -1）
}

// 一片叶子：叶柄长在 (x, y)，叶尖朝 angle（弧度，0 朝右，往下是正），size 是叶子多长；at 是什么时候展开
export interface TreeLeaf {
  x: number;
  y: number;
  angle: number;
  size: number;
  at: number;
  tone: number; // 0–1：深浅
}

export interface TreeLayout {
  branches: TreeBranch[];
  leaves: TreeLeaf[];
  box: { x0: number; y0: number; x1: number; y1: number }; // 整棵树占多大
}

const TREE_DEPTH = 5;
const TREE_DUR = [0.01, 0.24, 0.2, 0.18, 0.15, 0.12];

export const branchLength = (b: TreeBranch): number => b.acc[b.acc.length - 1];

// 枝上离根 s 那一点、那里的走向（弧度）
export function branchAt(b: TreeBranch, s: number): { x: number; y: number; angle: number } {
  const total = branchLength(b);
  const d = Math.min(total, Math.max(0, s));
  let i = 1;
  while (i < b.acc.length - 1 && b.acc[i] < d) i++;
  const p = b.pts[i - 1];
  const q = b.pts[i];
  const seg = b.acc[i] - b.acc[i - 1] || 1;
  const k = (d - b.acc[i - 1]) / seg;
  return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, angle: Math.atan2(q.y - p.y, q.x - p.x) };
}

// 那一段走到 k（0–1）时这根枝长到了多长（0–1）：先快后慢
export function branchFront(b: TreeBranch, k: number): number {
  const f = Math.min(1, Math.max(0, (k - b.from) / b.dur));
  return 1 - (1 - f) * (1 - f);
}

export function harvestTree(seed = 7): TreeLayout {
  const rnd = harvestRng(seed);
  const branches: TreeBranch[] = [];
  const leaves: TreeLeaf[] = [];
  const UP = -Math.PI / 2;
  const turnTo = (a: number, to: number, k: number) => a + Math.atan2(Math.sin(to - a), Math.cos(to - a)) * k;

  const grow = (parent: number, p0: Pt, ang: number, len: number, w0: number, depth: number, from: number): void => {
    const n = depth <= 1 ? 14 : depth <= 3 ? 10 : 7;
    const bend = (rnd() - 0.5) * (depth === 0 ? 0.18 : 0.95);
    const wob = (rnd() - 0.5) * (depth === 0 ? 0.2 : 0.55);
    const ph = rnd() * Math.PI * 2;
    let p: Pt = { x: p0.x, y: p0.y };
    const pts: Pt[] = [p];
    const acc = [0];
    for (let i = 1; i <= n; i++) {
      const f = i / n;
      let a = ang + bend * f + wob * Math.sin(f * 4.4 + ph) * 0.4;
      // 细枝的梢往天上翘一点
      if (depth >= 2) a = turnTo(a, UP, 0.16 * f);
      p = { x: p.x + (Math.cos(a) * len) / n, y: p.y + (Math.sin(a) * len) / n };
      pts.push(p);
      acc.push(acc[i - 1] + len / n);
    }
    const w1 = w0 * (depth === 0 ? 0.66 : depth >= 4 ? 0.3 : 0.5);
    const dur = TREE_DUR[depth];
    const b: TreeBranch = { pts, acc, w0, w1, from, dur, depth, parent };
    const idx = branches.push(b) - 1;
    const widthAt = (f: number) => w0 + (w1 - w0) * f;
    // 这一点在枝长到那里的时候（branchFront 反过来）
    // 树干和四根大枝一开始就在（from 是负的）：大枝上的分枝从根到梢一根根冒出来
    const reach = (f: number) => (from < 0 ? 0.03 + 0.2 * Math.min(1, f) : from + dur * (1 - Math.sqrt(1 - Math.min(1, f))));

    if (depth < TREE_DEPTH) {
      if (depth === 0) {
        // 树干顶上分出四根大枝，朝两边摊开
        const spread = [-1.08, -0.4, 0.3, 0.98];
        spread.forEach((s, j) => {
          const f = j % 2 === 0 ? 0.82 : 0.93;
          const at = branchAt(b, len * f);
          grow(idx, at, UP + s + (rnd() - 0.5) * 0.16, 5.4 + rnd() * 1.5, widthAt(f) * (0.6 + rnd() * 0.14), 1, -1);
        });
      } else {
        const kids = depth === 4 ? 1 + (rnd() < 0.55 ? 1 : 0) : 2 + (rnd() < (depth === 1 ? 0.75 : 0.35) ? 1 : 0);
        let side = rnd() < 0.5 ? 1 : -1;
        for (let j = 0; j < kids; j++) {
          // 最后一根接着梢往前长，其余的从半腰分出去
          const tip = j === kids - 1;
          const f = tip ? 1 : 0.32 + (0.5 * (j + rnd() * 0.7)) / Math.max(1, kids - 1);
          const at = branchAt(b, len * Math.min(1, f));
          const a = tip ? at.angle + (rnd() - 0.5) * 0.5 : at.angle + side * (0.5 + rnd() * 0.5);
          side = -side;
          grow(idx, at, a, len * (0.6 + rnd() * 0.2), widthAt(Math.min(1, f)) * (tip ? 0.86 : 0.56 + rnd() * 0.2), depth + 1, reach(f) - 0.01);
        }
      }
    }
    // 细枝上长叶子：左右交替，最细的梢上一片（稀稀的，看得见枝）
    if (depth >= 3) {
      const every = depth === 3 ? 1.7 : 1.15;
      let flip = rnd() < 0.5;
      for (let s = every * (0.5 + rnd() * 0.5); s < len; s += every * (0.75 + rnd() * 0.5)) {
        const at = branchAt(b, s);
        const dir = flip ? 1 : -1;
        flip = !flip;
        leaves.push({ x: at.x, y: at.y, angle: at.angle + dir * (0.7 + rnd() * 0.6), size: 0.4 + rnd() * 0.34, at: reach(s / len) + 0.03, tone: rnd() });
      }
      if (depth === TREE_DEPTH) {
        const at = branchAt(b, len);
        leaves.push({ x: at.x, y: at.y, angle: at.angle + (rnd() - 0.5) * 0.5, size: 0.44 + rnd() * 0.3, at: from + dur + 0.02, tone: rnd() });
      }
    }
  };
  // 树干：一开始就在（镜头贴着它）
  grow(-1, { x: 0, y: 0 }, UP + 0.05, 5.2, 2.4, 0, -1);

  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const b of branches) {
    for (const p of b.pts) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
  }
  return { branches, leaves, box: { x0, y0, x1, y1 } };
}

// 「仰看大树」那一段走到 k（0–1）时镜头在哪：看着树上的 (x, y)，画面长的那一边盖多少个单位（span），转了多少（rot）。
// 一开始贴着树干（树皮占满画面，接上一个镜头），先快后慢地往后拉、转正，最后看到整个树冠
export function treeCamera(k: number): { x: number; y: number; span: number; rot: number } {
  const f = Math.min(1, Math.max(0, k));
  const e = 1 - Math.pow(1 - f, 2.4);
  return {
    x: 0.15 + 1.25 * e,
    y: -2.7 - 5.9 * e,
    span: 2.3 * Math.pow(18 / 2.3, e),
    rot: 0.52 - 0.47 * e,
  };
}
