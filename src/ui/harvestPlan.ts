import { HARVEST } from '../abilities/takami';
import { type Kind, type TileId, kindOf } from '../engine/tiles';

// 涉谷尧深「收获时期」的演出（南 4 局发完牌放，东风战是东 4 局）：
//   1. 一层盖上来，葡萄藤和粉色的天空已经在那里：远近几串小葡萄，远的、近的都虚着（景深），只有正中间是清楚的；
//      景分远、中、近三层，镜头慢慢推近、轻轻晃，三层错开着动
//   2. 正中间枝上的节鼓出一个芽：嫩梢弯弯地垂下来长成穗轴，再一根根分出果梗；节上一片小叶子展开，一根卷须卷出去
//   3. 果梗梢上先冒出一簇小小的花苞，再一颗颗鼓成青果，越鼓越挤，挤成一串（有几颗小苞没长成，掉了）
//   4. 青果长大、转熟：深绿 → 透亮的黄绿；一串越来越沉，挂在枝上轻轻晃
//   5. 每一颗葡萄化成一张牌：圆的果皮慢慢方起来、褪成牌面的颜色，牌面上的字先隐隐透出来再变清楚；
//      一串跟着松开、往下沉一点，牌一张张挂在果梗上（一颗就是她收回来的一张）
//   6. 停一下，果梗断开，牌照重力往下掉（越掉越快），各自落到她手牌里那一张的位置；掉的时候那一层淡掉，看得到底下的牌桌
// 这里只算时间表、收回哪几张、那串葡萄怎么排、每一颗这时候长到哪了、往下掉走到哪了（都是纯计算）；
// 画在 harvestArt.ts（葡萄园的景、梗、葡萄、牌）和 harvestCut.ts（那一层：拼起来、晃、往下掉、跳过）。

// 各段多少毫秒
export const HARVEST_BUNCH = {
  open: 450, // 那一层淡进来（景已经画好了）
  sprout: 1200, // 抽芽：嫩梢、穗轴、果梗
  berry: 1100, // 先冒一簇花苞，再鼓成青果
  ripen: 1300, // 长大、转熟
  morph: 1100, // 化成牌
  hold: 450, // 停一下
  fall: 900, // 往下掉（各自掉多久照重力算，最晚的也在这一段里落到）
  land: 400, // 落进手牌里，亮一下再淡掉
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
  // 一段压着一段：淡进来没完就开始抽芽，果梗快长齐就冒花苞……
  const sprout: Span = [B.open * 0.45, B.open * 0.45 + B.sprout];
  const berry: Span = [sprout[1] - B.sprout * 0.18, sprout[1] - B.sprout * 0.18 + B.berry];
  const ripen: Span = [berry[1] - B.berry * 0.2, berry[1] - B.berry * 0.2 + B.ripen];
  const morph: Span = [ripen[1] - B.ripen * 0.08, ripen[1] - B.ripen * 0.08 + B.morph];
  const hold: Span = [morph[1], morph[1] + B.hold];
  const fall: Span = [hold[1], hold[1] + B.fall];
  // 刚掉下去景就开始淡，掉到一半多已经看得清牌桌（牌是落到牌桌上的手牌里）
  const out: Span = [fall[0] + B.fall * 0.05, fall[0] + B.fall * 0.6];
  const land: Span = [fall[1], fall[1] + B.land];
  return { still: false, open, sprout, berry, ripen, morph, hold, fall, out, land, total: land[1] };
}

// 走到这一段的多少（0–1）
export function spanT(s: Span, t: number): number {
  if (s[1] <= s[0]) return t >= s[0] ? 1 : 0;
  return Math.min(1, Math.max(0, (t - s[0]) / (s[1] - s[0])));
}

export type HarvestCue = 'tint' | 'sprout' | 'bloom' | 'fruit' | 'reveal' | 'sweep' | 'out';

// 音效什么时候响：tint 一层淡进来（喊技能名也在这里）、sprout 抽芽、bloom 冒花苞、fruit 转熟、reveal 化成牌、sweep 往下掉、out 落进手牌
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

// 化成牌以后：一张牌多宽（牌高算 1）；一行里左右挨着隔多远、上下两行隔多远；最上面一行牌的正中离串顶多远
// （牌顶到串顶留出一截，果梗才能斜斜地垂下来，不是一根横杠）
export const BUNCH_TILE_W = 0.72;
export const BUNCH_STEP_X = 0.8;
export const BUNCH_STEP_Y = 1.02;
export const BUNCH_TOP = 1.2;
// 还是葡萄的时候：长足了一颗多大（半径，牌高算 1）；挤在一起，左右、上下隔多远；最上面一行离串顶多远
export const GRAPE_R = 0.35;
export const GRAPE_STEP_X = 0.68;
export const GRAPE_STEP_Y = 0.58;
export const GRAPE_TOP = 0.62;

export interface BunchSlot {
  x: number; // 化成牌以后牌的正中，单位是牌高；串顶（穗轴挂的地方）在 (0, 0)
  y: number;
  gx: number; // 还是葡萄时这一颗的正中：一颗挨一颗挤着
  gy: number;
  gr: number; // 这一颗比别的大一点小一点（0.92–1.08）
  rot: number; // 化成牌以后挂着歪一点（弧度）
  row: number;
  o: number; // 从上到下排第几（0–1）：上面的先冒、先鼓、先变
  lag: number; // 转熟晚一点早一点（0–1）：同一行的也不是一齐熟
  z: number; // 挤在一起时谁压着谁（大的在前面）
  hue: number; // 熟了以后偏黄一点还是偏绿一点（-1–1）
  delay: number; // 往下掉时各自晚一点点（0–1）
}

export function bunchSlots(n: number, rnd: () => number): BunchSlot[] {
  const rows = bunchRows(n);
  const out: BunchSlot[] = [];
  rows.forEach((c, j) => {
    // 和上一行一样宽时左右错开一点：牌不排成方阵，葡萄嵌进上一行的缝里
    const same = j > 0 && rows[j - 1] === c;
    const shift = same ? (j % 2 ? 0.16 : -0.16) : 0;
    const gshift = same ? (j % 2 ? 0.5 : -0.5) * GRAPE_STEP_X * 0.5 : 0;
    for (let i = 0; i < c; i++) {
      const mid = i - (c - 1) / 2;
      const o = rows.length > 1 ? (j / (rows.length - 1)) * 0.82 + rnd() * 0.18 : rnd() * 0.3;
      out.push({
        x: mid * BUNCH_STEP_X + shift + (rnd() - 0.5) * 0.06,
        y: BUNCH_TOP + j * BUNCH_STEP_Y + (rnd() - 0.5) * 0.06,
        // 挤着的那一串：中间的稍稍往下坠，两边的往上收（圆圆的肩）
        gx: mid * GRAPE_STEP_X + gshift + (rnd() - 0.5) * 0.08,
        gy: GRAPE_TOP + j * GRAPE_STEP_Y + (0.06 - Math.abs(mid) * 0.05) + (rnd() - 0.5) * 0.08,
        gr: 0.92 + rnd() * 0.16,
        rot: (rnd() - 0.5) * 0.14,
        row: j,
        o,
        lag: Math.min(1, o * 0.7 + rnd() * 0.3),
        z: rnd() - Math.abs(mid) * 0.35,
        hue: rnd() * 2 - 1,
        delay: rnd(),
      });
    }
  });
  return out;
}

// 后面挤着的几颗（不化成牌）：嵌在两行之间的缝里，让一串看起来是满满一嘟噜，不是一颗颗排着。
// 化成牌的时候缩回去（被变大的牌挡着）；有几颗一直是小苞，转熟时掉了
export interface BunchFill {
  gx: number;
  gy: number;
  gr: number;
  o: number;
  drop: boolean; // 没长成：转熟的时候从梗上掉下去
  at: number; // 掉的那一刻（在转熟那一段里走到多少，0–1）
}

export function bunchFill(slots: BunchSlot[], rnd: () => number): BunchFill[] {
  if (slots.length < 3) return [];
  const out: BunchFill[] = [];
  const rows = Math.max(...slots.map((s) => s.row)) + 1;
  for (let j = 1; j < rows; j++) {
    const up = slots.filter((s) => s.row === j - 1);
    for (const s of slots.filter((s) => s.row === j)) {
      const near = up.reduce((a, b) => (Math.abs(b.gx - s.gx) < Math.abs(a.gx - s.gx) ? b : a));
      out.push({
        gx: (s.gx + near.gx) / 2 + (rnd() - 0.5) * 0.3,
        gy: (s.gy + near.gy) / 2 - 0.04 + (rnd() - 0.5) * 0.08,
        gr: 0.82 + rnd() * 0.12,
        o: Math.min(1, (s.o + near.o) / 2 + rnd() * 0.1),
        drop: false,
        at: 0,
      });
    }
  }
  // 打乱了挑一半那么多；再挑两三颗当没长成的小苞
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  const keep = out.slice(0, Math.max(2, Math.round(slots.length * 0.5)));
  keep.forEach((f, i) => {
    if (i < Math.min(3, Math.ceil(keep.length / 3))) {
      f.drop = true;
      f.at = 0.15 + rnd() * 0.45;
    }
  });
  return keep;
}

// 一颗葡萄（一张牌）这时候什么样（都是 0–1）：
// bud 花苞冒出来了多少（冒出来那一下稍稍鼓过头）；swell 鼓成果、长大了多少（0 还是小苞，1 长足了）；
// ripe 熟了多少（深绿 → 透亮的黄绿）；tile 化成牌化到哪了；shine 刚化成牌的那一下亮一闪（0 → 1 → 0）
export interface GrapeLook {
  bud: number;
  swell: number;
  ripe: number;
  tile: number;
  shine: number;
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

export function grapeLook(t: HarvestTimes, s: { o: number; lag: number }, ms: number): GrapeLook {
  if (t.still) return { bud: 1, swell: 1, ripe: 1, tile: 1, shine: 0 };
  const at = (sp: Span, lead: number, dur: number): number => {
    const len = sp[1] - sp[0];
    return (ms - (sp[0] + len * lead)) / (len * dur);
  };
  const bud = ms < t.berry[0] ? 0 : Math.max(0, pop(at(t.berry, s.o * 0.4, 0.35)));
  // 花苞冒齐了才开始鼓：先在冒青果那一段里鼓一点，转熟那一段里长足
  const swell = 0.25 * ease(at(t.berry, 0.45 + s.o * 0.2, 0.35)) + 0.75 * ease(at(t.ripen, s.o * 0.2, 0.75));
  const ripe = ease(at(t.ripen, 0.15 + s.lag * 0.25, 0.6));
  const raw = at(t.morph, s.o * 0.3, 0.7);
  const tile = ease(raw);
  const shine = raw > 0.8 && raw < 1.4 ? Math.sin((Math.PI * (raw - 0.8)) / 0.6) : 0;
  return { bud, swell, ripe, tile, shine };
}

// ---------- 往下掉 ----------

export interface Pt {
  x: number;
  y: number;
}

// 一张牌从 from 掉到 to 要多久（毫秒）：往下掉的照重力 g（像素每平方毫秒）从静止落下来算，离得远的久一点；
// 落点在旁边的先往上抛一下再落进去，按横着走多远算；都夹在 [min, max] 里。落点在上面的慢慢抛上去，用 max
export function fallTime(from: Pt, to: Pt, g: number, min: number, max: number): number {
  const dy = to.y - from.y;
  if (dy <= 0) return max;
  const reach = Math.max(dy, Math.abs(to.x - from.x) * 0.8);
  return Math.min(max, Math.max(min, Math.sqrt((2 * reach) / g)));
}

// 掉了 t 毫秒（一共 dur）走到哪：竖着照重力 g（越掉越快；落点在上面的先往上抛，到那里正好停住往下落），
// 横着慢慢起步、慢慢停下（果梗断开那一下不是一下子甩出去，落进那一格时直直地落进去）
export function fallPos(from: Pt, to: Pt, g: number, dur: number, t: number): Pt {
  const k = Math.min(1, Math.max(0, t / dur));
  const s = k * dur;
  const vy = (to.y - from.y - 0.5 * g * dur * dur) / dur;
  return { x: from.x + (to.x - from.x) * ease(k), y: from.y + vy * s + 0.5 * g * s * s };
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
