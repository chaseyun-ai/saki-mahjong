import { type Kind, type TileId, kindOf } from '../engine/tiles';

// 收回哪几张、固定种子的随机数和简单版是同一套
export { type Pt, harvestFruit, harvestRng } from './harvestPlan';

// 涉谷尧深「收获时期」的完整版（视觉设置「尧深的收获时期」选「完整版」时放；简单版是 harvestPlan.ts），照原作动画那一段的分镜：
//   1. 南 3 局打完的牌桌先不收：桌面泛出荧光，亮成一片发白的水色
//   2. 她牌河里的牌：其余的暗下去，只有第一张（这一局种下的那张）亮着；第一张化成一道往上的光；
//      其余的一起变成发白的影子，从底边（朝她自己的那一边）起慢慢沉进桌面，像沉进水里
//   3. 全屏的画面盖上来（底下这时才收桌、发南 4 局的牌）：水面荡开涟漪，冒出一根卷着的芽，扭着长粗，迎面长过来，树皮占满画面
//   4. 树皮退开，是已经长好的树冠。重头在果子怎么长：枝上冒出芽，垂下一根绿色的串（穗），串上两边一对对小小的头；
//      头一颗颗鼓起来、圆起来，鼓成一串青果，再熟成透亮的绿提
//   5. 绿提的特写：她的手牌斜着一排滑进来（收回来的牌在最前面），摆好以后上方出「HARVEST TIME 收获时期」，停着给四家看
//   6. 画面淡掉，直接回到牌桌，桌面褪回原色，牌局接着打
// 这里只算时间表、收回哪几张、那一排怎么排（都是纯计算）；
// 画在 harvestFullArt.ts（水面、芽、树冠、绿提、那道光、沉下去的牌）和 harvestFull.ts（那一层：手牌、字、跳过；2D 牌河里的牌也在那里）；
// 3D、2.5D 的桌布泛光、牌河里变暗变白沉下去的牌在 ui3d/harvestFx.ts。

// 各段多少毫秒
export const HARVEST_CUT = {
  tint: 900, // 桌面泛出荧光
  dim: 650, // 牌河里其余的牌暗下去，第一张亮着（桌面泛光的后一小半就开始）
  beam: 1250, // 第一张化成一道往上的光
  sow: 2200, // 其余的一起变白，从底边起慢慢沉进桌面（在光收尾时就开始）
  cover: 500, // 全屏那一层盖上来（其余的快沉没了就开始）
  sprout: 1400, // 涟漪、抽芽、扭着长粗
  wipe: 420, // 粗藤迎面长过来，树皮占满画面
  canopy: 3400, // 树冠（已经长好）：冒芽、绿串长大、串上两边的头鼓成青果、熟成绿提
  sweep: 710, // 绿提的特写，手牌斜着一排滑进来
  pose: 2100, // 斜着摆好：上方出「收获时期」，停着给大家看
  out: 540, // 画面淡掉、桌面褪色，直接回到牌桌
} as const;

// 没有赶上南 3 局收场的那几种（连庄再收获一次、东风战南入、发牌前先选了技能）：发完牌直接从树冠结果演起
export const HARVEST_SHORT = { tint: 600, canopy: 1900, sweep: 625, pose: 2000, out: 500 } as const;

// 系统设了“减少动态效果”：只把斜着的那排手牌（背后是绿提，上方是字）定住放一会儿
export const HARVEST_STILL = { pose: 2600, out: 320 } as const;

// 树冠那一段里，一串果子长到哪一步（都是这一段的 0–1）：
// open 树皮退开；bud 枝上冒芽；string 垂下一根绿串，两边一对对头跟着冒出来；swell 头鼓成青果；ripe 那一下转熟
export const HARVEST_FRUIT = {
  open: [0, 0.07],
  bud: [0.03, 0.15],
  string: [0.12, 0.46],
  swell: [0.49, 0.8],
  ripe: 0.83,
} as const;

// 字在那排手牌摆好以后多久出来、多久出齐（毫秒）
export const HARVEST_TITLE = { delay: 60, len: 360 } as const;

export type Span = [number, number];

export interface HarvestTimes {
  full: boolean; // 从南 3 局收场的牌桌演起（不是短的）
  tint: Span; // 牌桌泛光
  river: number; // 她牌河里有几张牌在演（第一张化成光，其余的变白沉下去）
  dim: Span; // 其余的暗下去，第一张亮着
  beam: Span; // 第一张化成一道光
  sow: Span; // 其余的变白，慢慢沉进桌面
  cover: Span; // 全屏那一层盖上来；盖严的那一刻底下收桌、发下一局的牌
  sprout: Span;
  wipe: Span;
  canopy: Span; // 树冠：冒芽、绿串长大、头鼓成果子、转熟
  swell: number; // 头开始鼓成果子的那一下
  ripe: number; // 葡萄熟的那一下
  sweep: Span;
  pose: Span; // 斜着摆好、上方出字，停着
  out: Span; // 从这里起牌局可以接着走
  total: number;
}

// river：她牌河里有几张牌（只有从南 3 局收场演起的那种才用得上）；short：发完牌才放的短的；
// still：减少动态效果，盖上来以后直接定在斜着摆好的那一幕
export function harvestTimes(river: number, opts: { short?: boolean; still?: boolean } = {}): HarvestTimes {
  const C = HARVEST_CUT;
  const S = HARVEST_SHORT;
  const F = HARVEST_FRUIT;
  const full = !opts.short && !opts.still;
  const len = full ? C : S;
  const tint: Span = [0, len.tint];
  if (!full) {
    const cover: Span = [len.tint * 0.5, len.tint];
    const start = len.tint * (2 / 3);
    const none: Span = [start, start];
    const base = { full, tint, river: 0, dim: none, beam: none, sow: none, cover, sprout: none, wipe: none };
    if (opts.still) {
      const pose: Span = [start, start + HARVEST_STILL.pose];
      const out: Span = [pose[1], pose[1] + HARVEST_STILL.out];
      return { ...base, canopy: none, swell: start, ripe: start, sweep: none, pose, out, total: out[1] };
    }
    const canopy: Span = [start, start + S.canopy];
    const sweep: Span = [canopy[1], canopy[1] + S.sweep];
    const pose: Span = [sweep[1], sweep[1] + S.pose];
    const out: Span = [pose[1], pose[1] + S.out];
    return { ...base, canopy, swell: canopy[0] + S.canopy * F.swell[0], ripe: canopy[0] + S.canopy * F.ripe, sweep, pose, out, total: out[1] };
  }
  const n = Math.max(0, Math.floor(river));
  // 牌河里没有牌：桌面泛完光就盖上来；只有一张：没有「其余的」那一段
  let end = tint[1];
  let dim: Span = [end, end];
  let beam: Span = [end, end];
  let sow: Span = [end, end];
  if (n > 0) {
    const d0 = tint[1] * 0.6;
    dim = [d0, d0 + C.dim];
    beam = [dim[1], dim[1] + C.beam];
    end = beam[1] - C.beam * 0.25;
    sow = [end, end];
    if (n > 1) {
      const s0 = beam[0] + C.beam * 0.8;
      sow = [s0, s0 + C.sow];
      end = sow[1] - C.cover * 0.4;
    }
  }
  const cover: Span = [end, end + C.cover];
  const sprout: Span = [cover[1] - 100, cover[1] - 100 + C.sprout];
  const wipe: Span = [sprout[1], sprout[1] + C.wipe];
  const canopy: Span = [wipe[1], wipe[1] + C.canopy];
  const sweep: Span = [canopy[1], canopy[1] + C.sweep];
  const pose: Span = [sweep[1], sweep[1] + C.pose];
  const out: Span = [pose[1], pose[1] + C.out];
  return { full, tint, river: n, dim, beam, sow, cover, sprout, wipe, canopy, swell: canopy[0] + C.canopy * F.swell[0], ripe: canopy[0] + C.canopy * F.ripe, sweep, pose, out, total: out[1] };
}

// 走到这一段的多少（0–1）
export function spanT(s: Span, t: number): number {
  if (s[1] <= s[0]) return t >= s[0] ? 1 : 0;
  return Math.min(1, Math.max(0, (t - s[0]) / (s[1] - s[0])));
}

// 牌河里的一张牌这时候什么样（2D 的牌、3D 的替身都照这个画）
export interface HarvestTileLook {
  dark: number; // 暗下去多少
  lit: number; // 第一张亮着多少（嫩绿的光）
  white: number; // 变成白影多少
  halo: number; // 水面上那一片青白的光（白影外面一圈，沉下去的地方）
  sink: number; // 沉下去多少（0 还浮着，1 整张没进水里）：底边（朝她自己的那一边）先下去，水面从底边漫到顶边
  alpha: number; // 还剩多少（0 就是没了）
}

const ease = (k: number): number => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};

// 牌河里第 i 张（0 是第一张）在第 ms 毫秒：第一张亮着、变白，化进那道光里（光画在 harvestFullArt.ts 的 paintBeam）；
// 其余的先暗下去，再一起变白，然后一起慢慢沉下去（不缩小），沉没了水面上那片光才散
export function harvestTileLook(t: HarvestTimes, i: number, ms: number): HarvestTileLook {
  const dk = ease(spanT(t.dim, ms));
  if (i === 0) {
    const bk = spanT(t.beam, ms);
    const gone = ease((bk - 0.12) / 0.2);
    return { dark: 0, lit: dk * (0.75 + 0.25 * Math.sin(ms / 90)) * (1 - gone), white: ease(bk / 0.14), halo: 0, sink: 0, alpha: 1 - gone };
  }
  const sk = spanT(t.sow, ms);
  const white = ease((sk - 0.03) / 0.13);
  // 匀着往下沉，只有起头和最后一点点慢下来
  const sx = Math.min(1, Math.max(0, (sk - 0.17) / 0.78));
  const sink = 0.55 * sx + 0.45 * ease(sx);
  return { dark: 0.85 * dk * (1 - white), lit: 0, white, halo: white * (1 - ease((sk - 0.88) / 0.12)), sink, alpha: sk >= 1 ? 0 : 1 - ease((sk - 0.94) / 0.06) };
}

// 配音、音效跟着走的那几下（时间、哪一下）
export type HarvestCue = 'tint' | 'beam' | 'sow' | 'sprout' | 'wipe' | 'bloom' | 'swell' | 'fruit' | 'sweep' | 'reveal' | 'out';

export function harvestCues(t: HarvestTimes): { at: number; cue: HarvestCue }[] {
  const out: { at: number; cue: HarvestCue }[] = [{ at: t.tint[0], cue: 'tint' }];
  if (t.full) {
    if (t.beam[1] > t.beam[0]) out.push({ at: t.beam[0], cue: 'beam' });
    if (t.sow[1] > t.sow[0]) out.push({ at: t.sow[0], cue: 'sow' });
    out.push({ at: t.sprout[0], cue: 'sprout' }, { at: t.wipe[0], cue: 'wipe' });
  }
  if (t.canopy[1] > t.canopy[0]) out.push({ at: t.canopy[0], cue: 'bloom' }, { at: t.swell, cue: 'swell' }, { at: t.ripe, cue: 'fruit' });
  if (t.sweep[1] > t.sweep[0]) out.push({ at: t.sweep[0], cue: 'sweep' });
  // 字出来的那一下
  out.push({ at: t.pose[0] + (t.sweep[1] > t.sweep[0] ? HARVEST_TITLE.delay : 0), cue: 'reveal' }, { at: t.out[0], cue: 'out' });
  return out.sort((a, b) => a.at - b.at);
}

// 那一排怎么排：收回来的在最前面（斜着滑进来时离镜头最近），一种牌挨在一起，收得多的那种排最前；
// 后面是她手里其余的牌，按牌排好
export function harvestRow(hand: TileId[], fruit: TileId[]): { id: TileId; fruit: boolean }[] {
  const got = new Set(fruit);
  const count = new Map<Kind, number>();
  for (const t of fruit) count.set(kindOf(t), (count.get(kindOf(t)) ?? 0) + 1);
  const first = hand.filter((t) => got.has(t)).sort((a, b) => count.get(kindOf(b))! - count.get(kindOf(a))! || kindOf(b) - kindOf(a) || a - b);
  const rest = hand.filter((t) => !got.has(t)).sort((a, b) => a - b);
  return [...first.map((id) => ({ id, fruit: true })), ...rest.map((id) => ({ id, fruit: false }))];
}
