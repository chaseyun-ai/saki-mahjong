import { HARVEST } from '../abilities/takami';
import { type Kind, type TileId, kindOf } from '../engine/tiles';

// 涉谷尧深「收获时期」的演出，照原作动画那一段的分镜：
//   1. 南 3 局打完的牌桌先不收：桌面泛出荧光，亮成一片发白的水色
//   2. 她牌河里的第一张（这一局种下的那张）亮一下，慢慢陷进桌面；牌河里其余的一张接一张陷下去；桌面把它们喝下去，一圈光荡开
//   3. 全屏的画面盖上来（底下这时才收桌、发南 4 局的牌）：水面荡开涟漪，冒出一根卷着的芽，扭着长粗，迎面长过来，树皮占满画面
//   4. 枝叶从屏幕四面八方长进来，长成一片树冠
//   5. 树冠：枝上抽出花穗，鼓成一串串青果，熟成透亮的绿提
//   6. 绿提的特写：她的手牌斜着一排滑进来（收回来的牌在最前面），停一下，直接切到摊开的一排给四家看
//   7. 那一排收回她手里，画面淡掉，桌面褪回原色，牌局接着打
// 这里只算时间表、收回哪几张、那一排怎么排（都是纯计算）；
// 画在 harvestArt.ts（水面、芽、树冠、绿提）和 harvestCut.ts（那一层：手牌、跳过；2D 牌河里陷下去的牌也在那里）；
// 3D、2.5D 的桌布泛光、陷进桌面的牌在 ui3d/harvestFx.ts。

// 各段多少毫秒
export const HARVEST_CUT = {
  tint: 900, // 桌面泛出荧光
  firstGlow: 520, // 牌河里第一张先亮一下
  firstSink: 1150, // 第一张陷进桌面
  sinkGap: 140, // 其余的一张接一张，隔这么久；牌河里牌多就挤一挤，都在 sinkSpread 之内开始
  sinkSpread: 1400,
  sink: 760, // 其余的每张陷多久
  swallow: 650, // 桌面喝下去：一圈光从她的牌河荡开；全屏那一层这时盖上来
  sprout: 1400, // 涟漪、抽芽、扭着长粗
  wipe: 420, // 粗藤迎面长过来，树皮占满画面
  grow: 1500, // 枝叶从四面八方长进来，长成树冠
  canopy: 1670, // 树冠：抽穗、结果、熟成绿提
  sweep: 710, // 绿提的特写，手牌斜着一排滑进来
  pose: 460, // 斜着停一下，然后直接切到摊开的一排
  reveal: 2000, // 摊着给大家看
  out: 540, // 收回手里，画面淡掉、桌面褪色
} as const;

// 没有赶上南 3 局收场的那几种（连庄再收获一次、东风战南入、发牌前先选了技能）：发完牌直接从树冠结果演起
export const HARVEST_SHORT = { tint: 600, canopy: 1080, sweep: 625, pose: 250, reveal: 2000, out: 500 } as const;

// 系统设了“减少动态效果”：只把摊开的手牌（背后是绿提）定住放一会儿
export const HARVEST_STILL = { reveal: 2600, out: 320 } as const;

// 树冠那一段走到多少时葡萄熟（青的变成透亮的黄绿）
export const HARVEST_RIPE = 0.7;

export type Span = [number, number];

export interface HarvestTimes {
  full: boolean; // 从南 3 局收场的牌桌演起（不是短的）
  tint: Span; // 牌桌泛光
  glow: Span; // 牌河里第一张亮一下
  sinks: Span[]; // 牌河里每张陷进去的那一段（按打出的顺序）
  swallow: Span; // 桌面喝下去
  cover: Span; // 全屏那一层盖上来；盖严的那一刻底下收桌、发下一局的牌
  sprout: Span;
  wipe: Span;
  grow: Span;
  canopy: Span;
  ripe: number; // 葡萄熟的那一下
  sweep: Span;
  pose: Span;
  reveal: Span;
  out: Span; // 从这里起牌局可以接着走
  total: number;
}

// river：她牌河里有几张要陷下去（只有从南 3 局收场演起的那种才用得上）；short：发完牌才放的短的；
// still：减少动态效果，盖上来以后直接定在摊开的那一幕
export function harvestTimes(river: number, opts: { short?: boolean; still?: boolean } = {}): HarvestTimes {
  const C = HARVEST_CUT;
  const S = HARVEST_SHORT;
  const full = !opts.short && !opts.still;
  const len = full ? C : S;
  const tint: Span = [0, len.tint];
  if (!full) {
    const cover: Span = [len.tint * 0.5, len.tint];
    const start = len.tint * (2 / 3);
    const none: Span = [start, start];
    const base = { full, tint, glow: none, sinks: [] as Span[], swallow: none, cover, sprout: none, wipe: none, grow: none };
    if (opts.still) {
      const reveal: Span = [start, start + HARVEST_STILL.reveal];
      const out: Span = [reveal[1], reveal[1] + HARVEST_STILL.out];
      return { ...base, canopy: none, ripe: start, sweep: none, pose: none, reveal, out, total: out[1] };
    }
    const canopy: Span = [start, start + S.canopy];
    const sweep: Span = [canopy[1], canopy[1] + S.sweep];
    const pose: Span = [sweep[1], sweep[1] + S.pose];
    const reveal: Span = [pose[1], pose[1] + S.reveal];
    const out: Span = [reveal[1], reveal[1] + S.out];
    return { ...base, canopy, ripe: canopy[0] + S.canopy * HARVEST_RIPE, sweep, pose, reveal, out, total: out[1] };
  }
  const n = Math.max(0, Math.floor(river));
  let end = tint[1];
  let glow: Span = [end, end];
  const sinks: Span[] = [];
  if (n > 0) {
    const g0 = tint[1] * 0.7;
    glow = [g0, g0 + C.firstGlow];
    sinks.push([glow[1], glow[1] + C.firstSink]);
    const gap = Math.min(C.sinkGap, C.sinkSpread / Math.max(1, n - 2));
    for (let i = 1; i < n; i++) {
      const at = glow[1] + C.firstSink * 0.75 + (i - 1) * gap;
      sinks.push([at, at + C.sink]);
    }
    end = Math.max(...sinks.map((s) => s[1]));
  }
  const swallow: Span = [end, end + C.swallow];
  const cover: Span = [end + 100, end + C.swallow - 50];
  const sprout: Span = [cover[1] - 100, cover[1] - 100 + C.sprout];
  const wipe: Span = [sprout[1], sprout[1] + C.wipe];
  const grow: Span = [wipe[1], wipe[1] + C.grow];
  const canopy: Span = [grow[1], grow[1] + C.canopy];
  const sweep: Span = [canopy[1], canopy[1] + C.sweep];
  const pose: Span = [sweep[1], sweep[1] + C.pose];
  const reveal: Span = [pose[1], pose[1] + C.reveal];
  const out: Span = [reveal[1], reveal[1] + C.out];
  return { full, tint, glow, sinks, swallow, cover, sprout, wipe, grow, canopy, ripe: canopy[0] + C.canopy * HARVEST_RIPE, sweep, pose, reveal, out, total: out[1] };
}

// 走到这一段的多少（0–1）
export function spanT(s: Span, t: number): number {
  if (s[1] <= s[0]) return t >= s[0] ? 1 : 0;
  return Math.min(1, Math.max(0, (t - s[0]) / (s[1] - s[0])));
}

// 配音、音效跟着走的那几下（时间、哪一下）
export type HarvestCue = 'tint' | 'first' | 'sink' | 'swallow' | 'sprout' | 'wipe' | 'grow' | 'bloom' | 'fruit' | 'sweep' | 'reveal' | 'out';

export function harvestCues(t: HarvestTimes): { at: number; cue: HarvestCue }[] {
  const out: { at: number; cue: HarvestCue }[] = [{ at: t.tint[0], cue: 'tint' }];
  if (t.full) {
    // 牌河里牌多的时候不是每张都响：最多响六七下
    const every = Math.max(1, Math.ceil((t.sinks.length - 1) / 6));
    t.sinks.forEach((s, i) => {
      if (i === 0) out.push({ at: s[0], cue: 'first' });
      else if ((i - 1) % every === 0) out.push({ at: s[0], cue: 'sink' });
    });
    out.push({ at: t.swallow[0], cue: 'swallow' }, { at: t.sprout[0], cue: 'sprout' }, { at: t.wipe[0], cue: 'wipe' }, { at: t.grow[0], cue: 'grow' });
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

export interface Pt {
  x: number;
  y: number;
}

// 固定种子的随机数：同一局每次放都是同一片树冠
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
