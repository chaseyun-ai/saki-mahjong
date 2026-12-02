import { HARVEST } from '../abilities/takami';
import { type Kind, type TileId, kindOf } from '../engine/tiles';

// 涉谷尧深「收获时期」的演出（南 4 局发完牌放，东风战是东 4 局）：
//   1. 一层盖上来，葡萄藤和粉色的天空已经在那里：远近几串小葡萄，远的、近的都虚着（景深），只有正中间是清楚的
//   2. 正中间一根枝上抽芽：嫩梢垂下来，分出穗轴和一根根果梗
//   3. 果梗梢上冒出一颗颗小小的青果，从上往下一颗接一颗鼓起来
//   4. 青果长大、转熟：深绿 → 透亮的黄绿
//   5. 每一颗葡萄化成一张牌：圆的果皮收成牌背的圆角方块，果肉那里亮出牌面（一颗就是她收回来的一张）
//   6. 停一下，果梗断开，整串一齐往下掉，掉进她的手牌里；掉的时候那一层淡掉，看得到底下的牌桌
// 这里只算时间表、收回哪几张、那串葡萄怎么排、每一颗这时候长到哪了（都是纯计算）；
// 画在 harvestArt.ts（葡萄园的景）和 harvestCut.ts（那一层：正中间那一串、往下掉、跳过）。

// 各段多少毫秒
export const HARVEST_BUNCH = {
  open: 450, // 那一层淡进来（景已经画好了）
  sprout: 1100, // 抽芽：嫩梢、穗轴、果梗
  berry: 1000, // 青果一颗颗冒出来
  ripen: 1300, // 长大、转熟
  morph: 1000, // 化成牌
  hold: 500, // 停一下
  fall: 850, // 一齐往下掉
  land: 350, // 落进手牌里，那几张亮一下再淡掉
} as const;

// 系统设了“减少动态效果”：不长、不掉，一层淡进来，正中间直接是那一串牌，停一会儿淡掉
export const HARVEST_STILL = { open: 300, hold: 2000, out: 400 } as const;

export type Span = [number, number];

export interface HarvestTimes {
  still: boolean;
  open: Span;
  sprout: Span;
  berry: Span;
  ripen: Span;
  morph: Span;
  hold: Span;
  fall: Span;
  out: Span; // 那一层的景淡掉
  land: Span;
  total: number;
}

export function harvestTimes(opts: { still?: boolean } = {}): HarvestTimes {
  if (opts.still) {
    const S = HARVEST_STILL;
    const at = (t: number): Span => [t, t];
    const hold: Span = [S.open, S.open + S.hold];
    const out: Span = [hold[1], hold[1] + S.out];
    return { still: true, open: [0, S.open], sprout: at(0), berry: at(0), ripen: at(0), morph: at(0), hold, fall: at(out[1]), out, land: at(out[1]), total: out[1] };
  }
  const B = HARVEST_BUNCH;
  const open: Span = [0, B.open];
  // 一段压着一段：淡进来没完就开始抽芽，果梗快长齐就冒青果……
  const sprout: Span = [B.open * 0.45, B.open * 0.45 + B.sprout];
  const berry: Span = [sprout[1] - B.sprout * 0.18, sprout[1] - B.sprout * 0.18 + B.berry];
  const ripen: Span = [berry[1] - B.berry * 0.2, berry[1] - B.berry * 0.2 + B.ripen];
  const morph: Span = [ripen[1] - B.ripen * 0.08, ripen[1] - B.ripen * 0.08 + B.morph];
  const hold: Span = [morph[1], morph[1] + B.hold];
  const fall: Span = [hold[1], hold[1] + B.fall];
  // 掉到一小半，景开始淡掉；落到手牌时已经看得清牌桌
  const out: Span = [fall[0] + B.fall * 0.2, fall[1]];
  const land: Span = [fall[1], fall[1] + B.land];
  return { still: false, open, sprout, berry, ripen, morph, hold, fall, out, land, total: land[1] };
}

// 走到这一段的多少（0–1）
export function spanT(s: Span, t: number): number {
  if (s[1] <= s[0]) return t >= s[0] ? 1 : 0;
  return Math.min(1, Math.max(0, (t - s[0]) / (s[1] - s[0])));
}

export type HarvestCue = 'tint' | 'sprout' | 'bloom' | 'fruit' | 'reveal' | 'sweep' | 'out';

// 音效什么时候响：tint 一层淡进来（喊技能名也在这里）、sprout 抽芽、bloom 冒青果、fruit 转熟、reveal 化成牌、sweep 往下掉、out 落进手牌
export function harvestCues(t: HarvestTimes): { at: number; cue: HarvestCue }[] {
  if (t.still) return [{ at: 0, cue: 'tint' }, { at: t.out[0], cue: 'out' }];
  return [
    { at: 0, cue: 'tint' },
    { at: t.sprout[0], cue: 'sprout' },
    { at: t.berry[0], cue: 'bloom' },
    { at: t.ripen[0] + (t.ripen[1] - t.ripen[0]) * 0.3, cue: 'fruit' },
    { at: t.morph[0], cue: 'reveal' },
    { at: t.fall[0], cue: 'sweep' },
    { at: t.land[0], cue: 'out' },
  ];
}

// ---------- 正中间那一串 ----------

// 一串里每一行几颗：上面宽、往下收成一个尖（一颗就是一张牌）
export function bunchRows(n: number): number[] {
  if (n <= 0) return [];
  if (n <= 2) return [n];
  const top = Math.max(2, Math.round(Math.sqrt(2 * n)) - 1);
  const rows: number[] = [];
  let left = n;
  for (let j = 0; left > 0; j++) {
    const w = Math.max(1, Math.min(left, top - Math.floor(j / 2)));
    rows.push(w);
    left -= w;
  }
  return rows;
}

// 一张牌在串里多宽（牌高算 1）；一行里左右挨着隔多远、上下两行隔多远
export const BUNCH_TILE_W = 0.72;
export const BUNCH_STEP_X = 0.8;
export const BUNCH_STEP_Y = 1.02;

export interface BunchSlot {
  x: number; // 牌的正中，单位是牌高；串顶（穗轴挂的地方）在 (0, 0)
  y: number;
  rot: number; // 歪一点（弧度）
  row: number;
  o: number; // 从上到下排第几（0–1）：上面的先冒、先熟、先变
  delay: number; // 往下掉时各自晚一点点（0–1，很小）
}

export function bunchSlots(n: number, rnd: () => number): BunchSlot[] {
  const rows = bunchRows(n);
  const out: BunchSlot[] = [];
  rows.forEach((c, j) => {
    // 和上一行一样宽时左右错开一点，不排成方阵
    const shift = j > 0 && rows[j - 1] === c ? (j % 2 ? 0.16 : -0.16) : 0;
    for (let i = 0; i < c; i++) {
      out.push({
        x: (i - (c - 1) / 2) * BUNCH_STEP_X + shift + (rnd() - 0.5) * 0.06,
        y: 0.62 + j * BUNCH_STEP_Y + (rnd() - 0.5) * 0.06,
        rot: (rnd() - 0.5) * 0.14,
        row: j,
        o: rows.length > 1 ? (j / (rows.length - 1)) * 0.82 + rnd() * 0.18 : rnd() * 0.3,
        delay: rnd(),
      });
    }
  });
  return out;
}

// 一颗葡萄（一张牌）这时候什么样（都是 0–1）：
// size 多大（0 还没冒，0.4 刚冒出来的小青果，1 长足了）；ripe 熟了多少（深绿 → 透亮的黄绿）；
// tile 化成牌化到哪了；fall 往下掉了多少
export interface GrapeLook {
  size: number;
  ripe: number;
  tile: number;
  fall: number;
}

const ease = (x: number): number => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};

// 冒出来的那一下稍稍鼓过头再回来
const pop = (x: number): number => {
  const k = Math.min(1, Math.max(0, x)) - 1;
  return 1 + 2.2 * k * k * k + 1.2 * k * k;
};

export function grapeLook(t: HarvestTimes, s: BunchSlot, ms: number): GrapeLook {
  if (t.still) return { size: 1, ripe: 1, tile: 1, fall: 0 };
  const at = (sp: Span, lead: number, dur: number): number => {
    const len = sp[1] - sp[0];
    return (ms - (sp[0] + len * lead)) / (len * dur);
  };
  const bud = pop(at(t.berry, s.o * 0.55, 0.45));
  const grow = ease(at(t.ripen, s.o * 0.25, 0.75));
  const size = ms < t.berry[0] ? 0 : 0.4 * Math.max(0, bud) + 0.6 * grow;
  const ripe = ease(at(t.ripen, s.o * 0.25 + 0.1, 0.65));
  const tile = ease(at(t.morph, s.o * 0.3, 0.7));
  const f = at(t.fall, s.delay * 0.06, 0.94);
  const fall = Math.min(1, Math.max(0, f));
  return { size: Math.max(0, size), ripe, tile, fall: fall * fall };
}

// ---------- 收回哪几张 ----------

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

export interface Pt {
  x: number;
  y: number;
}

// 固定种子的随机数：同一局每次放都是同一串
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
