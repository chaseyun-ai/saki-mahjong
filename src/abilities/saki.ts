import type { Game } from '../engine/game';
import type { Rng } from '../engine/rng';
import { shanten } from '../engine/shanten';
import { type Kind, type TileId, doraFromIndicator, isRed, kindLabel, kindOf, toCounts } from '../engine/tiles';
import { awaiWaitingForCorner } from './awai';
import { avoidOwnUra } from './doraControl';
import type { Ability } from './types';

// 宫永咲（清澄）：岭上开花。
// - 岭上的线：配牌那一刻（谁都还没看到牌）四张岭上牌就定下来，之后谁也换不走（锁住），她一直看得见
//   （界面上鼠标移到岭上牌上投影出来）。每一张按位置抽一种（SAKI.line，越靠前越贴着她的配牌，越靠后越随便）：
//   搭子牌（补上她配牌里一个搭子：嵌张、两面、边张）、孤张牌（她一张孤张的同种牌：单骑）、字牌（多半是废牌，留一张也能单骑）、不安排。
//   她的对子、刻子的同种牌平时不进岭上（进了岭上，那个刻子的第四张就不在牌山里，开不了杠）。
//   连杠局：配牌有现成的刻子、另外还有对子（或第二个刻子）时，有 SAKI.chain 的机会第一张岭上牌是那个对子的同种牌，
//   第二张是搭子牌、孤张牌：杠了现成的刻子摸到它，对子已经长成暗刻的话接着再杠，再摸第二张开花。
//   开杠那一刻不换牌：杠了摸到的就是看到的那张。玩家和电脑都朝着“杠完正好听岭上那张”做牌
// - 杠材：刻子形成之前，第四张在哪不显示、也不安排。手里成刻（或者碰出来）的那一刻，第四张还在牌山里的话，
//   悄悄落到她的摸牌路上（SAKI.kanDeal：配牌就有的刻子落在这一局她第几次摸牌；SAKI.kanDraw：后来摸成、碰成的落在之后第几次摸牌，
//   范围里随机）。这时她自己也不知道它在哪，位置也没定死：别人鸣牌错开了牌序，它跟着挪回她的路上（还是她原来那一次摸牌）。
//   离她还有一两次摸牌时，有 SAKI.sense 的机会提前感觉到它（杠的气息，提前几次按 SAKI.senseLead 随机）：
//   从这一刻起它的位置锁死、看得见（透明、牌山前面投影），谁鸣牌（有意无意）都可能把它错开；没感觉到的一直跟着她，直到摸进手里。
//   她控牌山被压住、削弱时（淡的高维领域、稳乃的深山，或者那张牌别人锁着）不安排也不跟着挪，第四张在自然的位置上，碰巧走到她路上离得近了照样感觉得到；
//   恭子鸣牌封住她的那一小段时间里也不跟着挪（封印过了、她再摸牌时才挪回她路上，那时还没摸到的话）
//   除了她自己，只有末原恭子看得见她感觉到的杠材（恭子可以鸣牌把它错开，见 ai.ts 里的恭子）
// - 天意的手（看不见的引导）：配牌偏对子，偶尔带一两个现成的刻子（SAKI.dealTrip，第四张留在牌山里、不进岭上）；
//   对子的另外两张留在牌山里（不发进别人的配牌）；对子容易长成刻子；
//   有杠材、快做成的时候，容易摸到让手牌正好听岭上那张的牌
// - 淡的时间迟滞只把她压到 SAKI.awaiLag 向听（原作里别人五向听，她七对子四向听）。淡等着转角暗杠时，
//   她留着淡要摸的那张岭上牌的对子、刻子，等淡打出来大明杠
// - 天意（正负零）：她下意识地往正负零打。离得太远（落后）时天意发力，领先太多就收手。
//   正负零是返点：原作的规矩 25000 点起、30000 点返（每家交 5000 给一位），终局 30000 点精算下来正好 ±0。
//   起始点数不同时按同一个比例换算（返点 = 起始点数 × 1.2）：50000 点起是 60000，100000 点起（团体赛每队也是）是 120000；
//   正负零的范围、发力线、收手线也跟着起始点数等比放大（sakiZero）
// - 她的杠一般不给自己加宝牌：她开杠翻出的杠宝牌、她和牌时的里宝牌不指向她自己的牌（doraControl），岭上摸到赤宝牌照常可以
// - 会被稳乃的深山削弱，满 6 个标记的稳乃在场时失效
// - 加强版（SAKI.strong）：玩家自己用咲时可以在选人页切换（像透华的常态 / 治水），天意的手更重、连杠局更多；电脑的咲都是标准版。
//   标准版就是 5 费魔物的强度（随机对手平均顺位 1.56，原来 4 费时是 1.75），加强版再高一档（1.43）
// 强度参数（测试和平衡脚本会临时改它们）
export const SAKI = {
  // 配牌时四张岭上牌各按这个权重抽一种（第一张到第四张）：越靠前越贴着她的配牌，越靠后越随便
  line: [
    { shape: 7, single: 2, honor: 1, free: 0 },
    { shape: 5, single: 2, honor: 1, free: 1 },
    { shape: 3, single: 2, honor: 2, free: 2 },
    { shape: 2, single: 1, honor: 2, free: 4 },
  ],
  chain: 0.6, // 配牌有现成的刻子、另外还有对子时，这一局是连杠局的概率
  keepPairs: 1, // 配牌时把她对子的另外两张留在牌山里（发到别人配牌里的换出来）
  // 杠材第四张悄悄落在她第几次摸牌上（这个范围里随机）。kanDeal：配牌就有的刻子，从这一局开头数；kanDraw：后来摸成、碰成的，从成刻那一刻数。
  // 杠材改成跟着她走（别人鸣牌错不开）以后，原来的 [2,8]、[3,6] 岭上开花从 18.6%/局涨到 20.7%，挪远一档回到原来的水平：
  // 随机对手 1200 半庄、同一批种子，原版 18.6%/局、平均顺位 1.59、一位 58.7%；现在 18.4%、1.53、60.8%
  // （试过近的 2 次、远的 10–12 次那样拉开的：17.6%，近的杠得太早、开不了花）
  kanDeal: [3, 11],
  kanDraw: [4, 9],
  sense: 0.5, // 提前感觉到杠材的机会（感觉不到的摸进手里才知道）
  senseLead: [1, 2], // 提前感觉到时，离她还有几次摸牌（这个范围里随机）
  pairTile: 0.3, // 没立直时，对子长成刻子
  guide: 0.35, // 有杠材时，摸到让手牌往“听岭上那张”前进的牌
  guideWithin: 2, // 离“开杠就和”还差这么几张以内才引导
  dealPairs: 2, // 配牌至少几个对子（刻子也算）
  dealPairExtra: 0.4, // 再多一个对子的概率
  dealTrip: 0.25, // 配牌里有现成的刻子的概率（一个对子多发一张；自然发牌大约 9%）
  dealTripTwo: 0.04, // 其中有两个刻子的概率（自然发牌不到 0.2%）
  awaiLag: 4, // 淡的时间迟滞只压到几向听
  // 天意：正负零的目标。下面是 25000 点起时的数，别的起始点数按 startScore / base 等比换算（sakiZero）
  base: 25000,
  target: 30000, // 返点：25000 点起、30000 点返
  band: 500,
  pushBelow: 8000, // 比目标少这么多：天意发力
  calmAbove: 8000, // 比目标多这么多：收手
  push: { kanDeal: [2, 9], kanDraw: [3, 7], pairTile: 0.5, guide: 0.6 },
  calm: { kanDeal: [4, 13], kanDraw: [5, 11], pairTile: 0.12, guide: 0.15 },
  // 加强版（选人页咲头像旁边的“标准 / 加强”切换，只管玩家自己用的咲；PlayerConfig.startForm）：暗里的助力更重、连杠局更多。
  // 随机对手 400 半庄：标准版岭上开花 18.3%/局、平均顺位 1.56、一位 63%；加强版 22.3%、1.43、70%。
  // （调到 5 费以前标准版是 pairTile 0.2、guide 0.22、chain 0.5：15.4%、1.75、50%，现在的标准版是那时的加强版）
  strong: {
    pairTile: 0.42,
    guide: 0.5,
    chain: 0.7,
    push: { pairTile: 0.65, guide: 0.75 },
    calm: { pairTile: 0.2, guide: 0.25 },
  },
  // 电脑的咲：牌山剩这么多张以内不再留着杠等岭上，能杠就杠
  late: 12,
  advance: false, // 只有一个杠材时也拿它杠来进手（不留着等开花）
  holdGap: 1, // 杠完听的不是岭上那张：差这么几张以内就能改成听它时，留着不杠
  lineLead: 1, // 朝着岭上做牌比一般做法慢这么多向听以内，还是朝着岭上做
  damaWithin: 1, // 朝着岭上做牌的向听在这以内时不立直
};

export type SakiMood = 'push' | 'even' | 'calm';

// 天意：这一场的正负零（返点）、范围和发力线、收手线，按规矩上的起始点数等比换算，取整到百
export function sakiZero(start: number): { target: number; band: number; pushBelow: number; calmAbove: number } {
  const r = start / SAKI.base;
  const at = (n: number) => Math.round((n * r) / 100) * 100;
  return { target: at(SAKI.target), band: at(SAKI.band), pushBelow: at(SAKI.pushBelow), calmAbove: at(SAKI.calmAbove) };
}

// 天意：现在离正负零多远
export function sakiMood(g: Game, seat: number): SakiMood {
  const z = sakiZero(g.startScore);
  const d = g.players[seat].score - z.target;
  if (d <= -z.pushBelow) return 'push';
  if (d >= z.calmAbove) return 'calm';
  return 'even';
}

// 这一场她是不是加强版（对局设置里选的，整场不变）
export function sakiStrong(g: Game, seat: number): boolean {
  return !!g.startForm[seat];
}

function power(g: Game, seat: number) {
  const m = sakiMood(g, seat);
  const base = m === 'push' ? SAKI.push : m === 'calm' ? SAKI.calm : SAKI;
  if (!sakiStrong(g, seat)) return base;
  const up = m === 'push' ? SAKI.strong.push : m === 'calm' ? SAKI.strong.calm : SAKI.strong;
  return { ...base, pairTile: up.pairTile, guide: up.guide };
}

// 一张安排好的杠材（第四张）
interface KanPlan {
  tile: TileId;
  // 离她还有几次摸牌时感觉到它。0：不提前感觉，摸进手里才知道
  lead: number;
  // 感觉到了：位置锁死，看得见
  sensed: boolean;
  // 安排进她的路上、跟着她走的。false：被压住、被削弱、别人锁着时没安排，第四张在自然的位置上（走到她路上离得近了照样感觉得到）
  held: boolean;
}

interface SakiState {
  // 已经安排过第四张的杠材（一种牌只安排一次）
  placed?: Kind[];
  // 还在牌山里的杠材第四张
  plans?: KanPlan[];
}
const stateOf = (g: Game, seat: number) => g.abilityState[seat] as SakiState;

function handKinds(g: Game, seat: number, n: number): number[] {
  const counts = toCounts(g.players[seat].hand);
  const kinds: number[] = [];
  for (let k = 0; k < 34; k++) if (counts[k] === n) kinds.push(k);
  return kinds;
}

// 杠材：手里的暗刻、碰出去的刻子
export function sakiKanKinds(g: Game, seat: number): Kind[] {
  const kinds = handKinds(g, seat, 3);
  for (const m of g.players[seat].melds) if (m.type === 'pon') kinds.push(kindOf(m.tiles[0]));
  return kinds;
}

// 她看见的牌都锁着，记着是她看见的（别人的锁可以同时在）
const lockOf = (seat: number) => `saki-${seat}`;
const mine = (g: Game, seat: number, t: TileId) => g.wall.locked.ownersOf(t).includes(lockOf(seat));
// 安排好、还没感觉到的杠材也锁着（别人的能力挪不走），用另一把锁：她自己看不见
const holdOf = (seat: number) => `saki-hold-${seat}`;

// 还算数的杠材安排：第四张还在牌山里，她手里（副露里）还是那个刻子
function livePlans(g: Game, seat: number): KanPlan[] {
  const kinds = sakiKanKinds(g, seat);
  return (stateOf(g, seat).plans ?? []).filter((p) => g.wall.live.includes(p.tile) && kinds.includes(kindOf(p.tile)));
}

// 不算数的安排清掉：摸走了、挪进王牌的；她拆了那个刻子（打掉一张、吃牌用掉）的，第四张不再是杠材，锁也松开
function prune(g: Game, seat: number): void {
  const st = stateOf(g, seat);
  if (!st.plans?.length) return;
  const keep = livePlans(g, seat);
  for (const p of st.plans) {
    if (keep.includes(p)) continue;
    g.wall.locked.delete(p.tile, holdOf(seat));
    g.wall.locked.delete(p.tile, lockOf(seat));
  }
  st.plans = keep;
}

// 牌山里她看得见的杠材第四张：感觉到的那几张
export function sakiKanTiles(g: Game, seat: number): Set<TileId> {
  const placed = stateOf(g, seat).placed ?? [];
  const kinds = sakiKanKinds(g, seat);
  return new Set(g.wall.live.filter((t) => placed.includes(kindOf(t)) && kinds.includes(kindOf(t)) && mine(g, seat, t)));
}

// 牌山里安排给她的杠材第四张（感觉到的、还没感觉到的都算）：电脑的咲照这个做牌（她信自己的刻子会长成杠），天意也照这个引导
export function sakiKanComing(g: Game, seat: number): Set<TileId> {
  return new Set([...livePlans(g, seat).map((p) => p.tile), ...sakiKanTiles(g, seat)]);
}

// 她感觉到的杠材里，照现在的牌序（没人再鸣牌）还是她摸的那几张：恭子要错开的就是这些
export function sakiKanAhead(g: Game, seat: number): TileId[] {
  return [...sakiKanTiles(g, seat)].filter((t) => g.drawerOf(g.wall.live.indexOf(t)) === seat);
}

// viewer 看不看得见座位 sakiSeat 的咲感觉到的杠材（和「杠的气息」）：她自己，和能力起作用的末原恭子
export function sakiSenseSeenBy(g: Game, sakiSeat: number, viewer: number): boolean {
  if (viewer === sakiSeat) return true;
  return g.abilities[viewer]?.id === 'kyouko' && !!g.active(viewer);
}

// 她看得见的岭上牌（按摸的顺序）
export function sakiRinshan(g: Game, seat: number): TileId[] {
  return g.wall.rinshan.filter((t) => mine(g, seat, t));
}

// 她看得穿的全部牌：岭上牌和牌山里杠材的第四张
export function sakiSeesThrough(g: Game, seat: number): Set<TileId> {
  return new Set([...sakiRinshan(g, seat), ...sakiKanTiles(g, seat)]);
}

// 测试局自己摆牌山（sakiStage）：配牌时她定好、锁住的岭上牌先松开，摆完开局时（onRoundStart）再按摆好的锁上
export function sakiReleaseLine(g: Game, seat: number): void {
  for (const t of g.wall.rinshan) g.wall.locked.delete(t, lockOf(seat));
}

// 岭上的线：接下来几张岭上牌是哪种牌。只算她看得见的（从第一张起连着的）
export function sakiLine(g: Game, seat: number): Kind[] {
  const out: Kind[] = [];
  for (const t of g.wall.rinshan) {
    if (!mine(g, seat, t)) break;
    out.push(kindOf(t));
  }
  return out;
}

// 淡在等转角暗杠：她摸的岭上牌是现在的第一张岭上牌。淡立直了只能打出来
export function sakiAwaiFeed(g: Game, seat: number): Kind | null {
  if (!g.wall.rinshan.length) return null;
  for (let s = 0; s < 4; s++) {
    if (s === seat || g.active(s)?.id !== 'awai') continue;
    if (awaiWaitingForCorner(g, s) !== null) return kindOf(g.wall.rinshan[0]);
  }
  return null;
}

// ---------- 朝着岭上做牌 ----------

// 开花还差几张：rest 是去掉杠材以后的手牌（张数），melds 是开完这一杠的副露数，line 是接下来的岭上牌。
// 0：开杠摸到岭上牌就和了。岭上牌正好是手里暗刻的第四张时可以接着再杠，看下一张岭上牌
export function bloomGap(rest: number[], melds: number, line: readonly Kind[], i = 0): number {
  const x = line[i];
  // 一种牌只有四张：手里已经四张的（假设多摸一张时会碰到）不算。向听的缓存也只认 0–4 张
  if (x === undefined || rest[x] >= 4) return 99;
  rest[x]++;
  let best = shanten(rest, melds) + 1;
  rest[x]--;
  if (rest[x] === 3 && i + 1 < line.length) {
    rest[x] = 0;
    best = Math.min(best, bloomGap(rest, melds + 1, line, i + 1));
    rest[x] = 3;
  }
  return best;
}

export interface KanSource {
  kind: Kind;
  rest: number[]; // 去掉这个杠材以后的手牌
  melds: number; // 开完杠的副露数
  ready: boolean; // 第四张已经在手里
}

// 她能开（或者等第四张来了就能开）的杠。counts 是手牌张数，wallOnly：第四张不在手里的，只算牌山里安排给她的（sakiKanComing）
export function sakiKanSources(g: Game, seat: number, counts: readonly number[], wallOnly = true): KanSource[] {
  const p = g.players[seat];
  const coming = new Set([...sakiKanComing(g, seat)].map(kindOf));
  const out: KanSource[] = [];
  for (let k = 0; k < 34; k++) {
    if (counts[k] < 3) continue;
    const ready = counts[k] === 4;
    if (!ready && wallOnly && !coming.has(k)) continue;
    const rest = counts.slice();
    rest[k] = 0;
    out.push({ kind: k, rest, melds: p.melds.length + 1, ready });
  }
  for (const m of p.melds) {
    if (m.type !== 'pon') continue;
    const k = kindOf(m.tiles[0]);
    const ready = counts[k] >= 1;
    if (!ready && wallOnly && !coming.has(k)) continue;
    const rest = counts.slice();
    if (ready) rest[k]--;
    out.push({ kind: k, rest, melds: p.melds.length, ready });
  }
  return out;
}

// 朝着岭上做牌的向听数，和一般的向听数一个刻度（0：再来一张就和，相当于听牌）。counts 是打完牌的手牌（13 张那一型）。
// 第四张在手里的：差几张有用的牌就能开杠和，减一；还在牌山里的：等它来的那一下也算一张。没有杠材是 null
export function sakiLineShanten(g: Game, seat: number, counts: readonly number[]): { sh: number; src: KanSource } | null {
  const line = sakiLine(g, seat);
  if (line.length === 0 || g.totalKans() >= 4) return null;
  let best: { sh: number; src: KanSource } | null = null;
  for (const src of sakiKanSources(g, seat, counts)) {
    const gap = bloomGap(src.rest, src.melds, line);
    const sh = src.ready ? gap - 1 : gap;
    if (!best || sh < best.sh) best = { sh, src };
  }
  return best;
}

// ---------- 配牌 ----------

// 配牌偏对子：把孤张换成另一张孤张的同种牌，凑到 want 个对子
function pairUp(g: Game, seat: number, want: number): void {
  const w = g.wall;
  const mine = g.dealIndices(seat);
  for (let n = 0; n < 4; n++) {
    const counts = toCounts(mine.map((i) => w.live[i]));
    if (counts.filter((c) => c >= 2).length >= want) return;
    const singles = new Set(counts.flatMap((c, k) => (c === 1 ? [k] : [])));
    if (singles.size < 2) return;
    let done = false;
    for (const i of g.rng.shuffle(mine.filter((j) => singles.has(kindOf(w.live[j]))))) {
      const k = kindOf(w.live[i]);
      if (w.bringToLive(i, (t) => kindOf(t) !== k && singles.has(kindOf(t)), g.rng, (j) => j >= 52)) {
        done = true;
        break;
      }
    }
    if (!done) return;
  }
}

// 配牌里偶尔有现成的刻子：把一张孤张换成她某个对子的第三张，凑到 want 个刻子（本来就有的也算）
function tripUp(g: Game, seat: number, want: number): void {
  const w = g.wall;
  const mine = g.dealIndices(seat);
  for (let n = 0; n < want; n++) {
    const counts = toCounts(mine.map((i) => w.live[i]));
    if (counts.filter((c) => c >= 3).length >= want) return;
    const singles = g.rng.shuffle(mine.filter((i) => counts[kindOf(w.live[i])] === 1));
    const pairs = g.rng.shuffle(counts.flatMap((c, k) => (c === 2 ? [k] : [])));
    const done = pairs.some((k) => singles.some((i) => w.bringToLive(i, (t) => kindOf(t) === k, g.rng, (j) => j >= 52)));
    if (!done) return;
  }
}

// 她对子的另外两张留在牌山里：发到别人配牌里的换出来
function keepPairs(g: Game, seat: number): void {
  const w = g.wall;
  const own = new Set(g.dealIndices(seat));
  const counts = toCounts(g.dealHand(seat));
  for (let i = 0; i < 52; i++) {
    if (own.has(i) || counts[kindOf(w.live[i])] < 2 || !g.rng.chance(SAKI.keepPairs)) continue;
    w.bringToLive(i, (t) => counts[kindOf(t)] < 2, g.rng, (j) => j >= 52);
  }
}

type LineRole = keyof (typeof SAKI.line)[number];
const ROLES: LineRole[] = ['shape', 'single', 'honor', 'free'];

function pickRole(rng: Rng, weights: Record<LineRole, number>, roles: LineRole[] = ROLES): LineRole {
  const total = roles.reduce((s, r) => s + weights[r], 0);
  if (total <= 0) return roles[0];
  let x = rng.next() * total;
  for (const r of roles) {
    x -= weights[r];
    if (x < 0) return r;
  }
  return roles[roles.length - 1];
}

// 这种岭上牌可以是哪些牌：按她的配牌算
function roleKinds(role: LineRole, c: readonly number[]): Kind[] {
  const out: Kind[] = [];
  const has = (k: Kind, d: number) => k % 9 + d >= 0 && k % 9 + d <= 8 && c[k + d] > 0;
  for (let k = 0; k < 34; k++) {
    if (role === 'shape') {
      // 她手里没有、补上一个搭子的牌：嵌张，两面、边张
      if (k >= 27 || c[k] > 0) continue;
      if ((has(k, -1) && has(k, 1)) || (has(k, -2) && has(k, -1)) || (has(k, 1) && has(k, 2))) out.push(k);
    } else if (role === 'single') {
      if (c[k] === 1) out.push(k);
    } else if (role === 'honor') {
      if (k >= 27 && c[k] <= 1) out.push(k);
    }
  }
  if (role !== 'single') return out;
  // 孤张：先挑旁边没有牌的（字牌、落单的数牌）
  const lone = out.filter((k) => k >= 27 || ![-2, -1, 1, 2].some((d) => has(k, d)));
  return lone.length ? lone : out;
}

// 连杠局：配牌有现成的刻子（它的第四张留在牌山里），另外还有对子或第二个刻子。挑出进岭上第一张的那种牌，不是连杠局是 null
function chainKind(g: Game, seat: number, c: readonly number[]): Kind | null {
  const trips = c.flatMap((x, k) => (x >= 3 ? [k] : []));
  const pairs = c.flatMap((x, k) => (x === 2 ? [k] : []));
  if (trips.length === 0 || trips.length + pairs.length < 2 || !g.rng.chance(sakiStrong(g, seat) ? SAKI.strong.chain : SAKI.chain)) return null;
  // 两个现成的刻子：一个留在牌山里先杠，另一个的第四张进岭上
  const from = trips.length >= 2 ? g.rng.shuffle(trips).slice(1) : pairs;
  return from[g.rng.int(from.length)];
}

// 配牌时定岭上的线：四张岭上牌各抽一种，从牌山后面（不动任何人的配牌）换进来，然后锁住
function setLine(g: Game, seat: number): void {
  const w = g.wall;
  const c = toCounts(g.dealHand(seat));
  // 玄在场：宝牌只给玄，岭上不放宝牌
  const kuro = [0, 1, 2, 3].some((s) => s !== seat && g.isAbsolute(s));
  const dora = new Set(w.visibleDoraIndicators().map((t) => doraFromIndicator(kindOf(t))));
  const clean = (t: TileId) => !kuro || (!isRed(t) && !dora.has(kindOf(t)));
  // 她的对子、刻子的同种牌不放进岭上：留在牌山里，成了刻子第四张才落得到她的摸牌路上
  const allowed = (t: TileId) => c[kindOf(t)] < 2 && clean(t);
  const used = new Set<Kind>();
  const from = (j: number) => j >= 52;
  const chain = chainKind(g, seat, c);
  w.rinshan.forEach((_, i) => {
    let done = false;
    if (chain !== null && i === 0) done = w.bringToRinshan((t) => kindOf(t) === chain && clean(t), g.rng, i, from);
    if (!done) {
      // 连杠局的第二张、没排成连杠牌的第一张：贴着她的配牌
      const role = pickRole(g.rng, SAKI.line[i] ?? SAKI.line[SAKI.line.length - 1], chain !== null && i <= 1 ? ['shape', 'single'] : ROLES);
      const kinds = roleKinds(role, c);
      const fresh = kinds.filter((k) => !used.has(k));
      const want = new Set(fresh.length ? fresh : kinds);
      if (!(want.size && w.bringToRinshan((t) => want.has(kindOf(t)) && allowed(t), g.rng, i, from))) w.bringToRinshan(allowed, g.rng, i, from);
    }
    used.add(kindOf(w.rinshan[i]));
    w.locked.add(w.rinshan[i], lockOf(seat));
  });
}

// ---------- 杠材 ----------

// 第四张换到 live[to]：她自己那把没感觉到的锁先松开再锁回去，别人锁着的牌（这张、那个位置上的）不动
function moveHeld(g: Game, seat: number, t: TileId, to: number): boolean {
  const w = g.wall;
  const at = w.live.indexOf(t);
  if (at < 0 || to < 0 || to >= w.live.length - 1) return false;
  if (at === to) return true;
  w.locked.delete(t, holdOf(seat));
  const ok = w.swapLive(at, to);
  w.locked.add(t, holdOf(seat));
  return ok;
}

// 离她还有几次摸牌时感觉到它：没感觉到的、照现在的牌序在她路上的，离得够近就感觉到了，从此锁死、看得见。
// first：她下一次摸的是 live 的第几张（假设没人鸣牌）
function sense(g: Game, seat: number, first: number): void {
  const w = g.wall;
  for (const p of livePlans(g, seat)) {
    if (p.sensed || p.lead <= 0) continue;
    const at = w.live.indexOf(p.tile);
    if (at < first || (at - first) % 4 !== 0 || (at - first) / 4 + 1 > p.lead) continue;
    p.sensed = true;
    w.locked.delete(p.tile, holdOf(seat));
    w.locked.add(p.tile, lockOf(seat));
    g.emit({ type: 'ability', seat, ability: 'saki', text: '杠的气息', moved: true });
  }
}

// 牌序错开了：还没感觉到的杠材跟着挪回她的路上，还是她原来的那一次摸牌。
// from、to：错开前、错开后她下一次摸的是 live 的第几张。被压住时挪不动（淡的高维领域）
function follow(g: Game, seat: number, from: number, to: number): void {
  const w = g.wall;
  if (g.quelled(seat)) return;
  const want: { tile: TileId; j: number }[] = [];
  for (const p of livePlans(g, seat)) {
    if (p.sensed || !p.held) continue;
    if (!w.locked.ownersOf(p.tile).includes(holdOf(seat))) w.locked.add(p.tile, holdOf(seat));
    const at = w.live.indexOf(p.tile);
    // 她原来的第几次摸牌（本来就不在她路上的，算最近的那一次）
    const n = Math.max(0, Math.round((at - from) / 4));
    const j = to + 4 * n;
    if (j !== at) want.push({ tile: p.tile, j });
  }
  // 削弱（稳乃的深山）按一次发动算：真要挪的时候才掷
  if (!want.length || g.damped(seat)) return;
  let moved = false;
  // 那个位置被别人锁着：往后、往前挪一次摸牌
  for (const { tile, j } of want) if ([j, j + 4, j - 4].some((x) => x >= to && moveHeld(g, seat, tile, x))) moved = true;
  if (moved) g.emit({ type: 'ability', seat, ability: 'saki', text: '杠材跟着她', moved: true, quiet: true });
}

// 手里成刻了（或者碰出来了）：第四张还在牌山里的话，悄悄落到她接下来某一次摸牌的位置上，锁着（别人的能力挪不走），她自己还看不见。
// first：假设没人鸣牌，她下一次摸的是 live 的第几张。dealt：配牌就有的刻子（开局时）。
// 别人锁着的（看见了、预定了）、被压住、被削弱时不安排：第四张照自然的位置走，也不跟着她；碰巧走到她路上、离得近了照样感觉得到
function placeKan(g: Game, seat: number, first: number, dealt = false): void {
  const st = stateOf(g, seat);
  st.placed ??= [];
  st.plans ??= [];
  const w = g.wall;
  let moved = false;
  for (const k of sakiKanKinds(g, seat)) {
    if (st.placed.includes(k)) continue;
    st.placed.push(k);
    const at = w.live.findIndex((t) => kindOf(t) === k);
    if (at < 0) continue;
    const t = w.live[at];
    const [near1, near2] = SAKI.senseLead;
    const plan: KanPlan = { tile: t, lead: g.rng.chance(SAKI.sense) ? near1 + g.rng.int(near2 - near1 + 1) : 0, sensed: false, held: false };
    st.plans.push(plan);
    if (w.locked.has(t) || g.quelled(seat) || g.damped(seat)) continue;
    const pw = power(g, seat);
    const [lo, hi] = dealt ? pw.kanDeal : pw.kanDraw;
    // 本来就在她这几次摸牌的路上：不动
    const near = at >= first && (at - first) % 4 === 0 && (at - first) / 4 < hi;
    if (!near) {
      const n = lo + g.rng.int(hi - lo + 1);
      // 抽到的那一次摸牌的位置换不了（锁着、牌山不够长）：先在范围里往近处、往远处找，再出范围找
      const down = (a: number, b: number) => Array.from({ length: Math.max(0, a - b + 1) }, (_, i) => a - i);
      const tries = [n, ...down(n - 1, lo), ...down(hi, n + 1).reverse(), ...down(lo - 1, 1), hi + 1, hi + 2];
      // 一个位置也换不进去：不安排
      const put = (d: number) => {
        const j = first + 4 * (d - 1);
        return j < w.live.length - 1 && w.swapLive(at, j);
      };
      if (!tries.some(put)) continue;
      moved = true;
    }
    w.locked.add(t, holdOf(seat));
    plan.held = true;
  }
  if (moved) g.emit({ type: 'ability', seat, ability: 'saki', text: '杠材落位', moved: true, quiet: true });
}

export const sakiAbility: Ability = {
  id: 'saki',
  name: '岭上开花',
  description: `岭上的线：四张岭上牌配牌时就定好、一直看得见（鼠标移到岭上牌上投影出来），开杠时不会变，杠了摸到的就是看到的那张；越靠前的越贴着她的配牌（搭子缺的那张、孤张的同种牌），靠后的会混进字牌、杂牌；配牌有现成刻子的局，有时第一张是她另一个对子的同种牌，可以连着开两杠。朝着“杠完正好听岭上那张”做牌，开杠就是岭上开花。杠材：手里成刻（或碰出来）时，牌山里的第四张悄悄落到她的摸牌路上（配牌就有的刻子：这一局第 ${SAKI.kanDeal[0]}–${SAKI.kanDeal[1]} 次摸牌；后来成的：之后第 ${SAKI.kanDraw[0]}–${SAKI.kanDraw[1]} 次摸牌），她自己也不知道在哪，别人鸣牌错开了牌序它也跟着她走；离她还有 ${SAKI.senseLead[0]}–${SAKI.senseLead[1]} 次摸牌时，有 ${Math.round(SAKI.sense * 100)}% 的机会提前感觉到（杠的气息）：从这一刻起它变透明、牌山前面投影出牌面，位置锁死，谁鸣牌都可能把它错开。除了她自己，只有末原恭子看得见她感觉到的杠材。天意的手：配牌偏对子，偶尔带现成的刻子，对子容易长成刻子，快做成时容易摸到要的牌。淡的时间迟滞只压到 ${SAKI.awaiLag} 向听。天意：往正负零（返点：${SAKI.base} 点起是 ${SAKI.target - SAKI.band}–${SAKI.target + SAKI.band}）打，落后 ${SAKI.pushBelow} 以上时天意发力，领先 ${SAKI.calmAbove} 以上收手；起始点数不同时这些都按比例换算：50000 点起的正负零是 ${sakiZero(50000).target}，100000 点起（团体赛也是）是 ${sakiZero(100000).target}。她的杠一般不给自己加宝牌、里宝牌（岭上的赤宝牌照拿）。自己用她时，选人页头像上可以切到“加强”：对子更容易成刻、快成时更容易摸到要的牌、连杠局更多。`,

  lagShanten: SAKI.awaiLag,

  beforeDeal(g, seat) {
    pairUp(g, seat, SAKI.dealPairs + (g.rng.chance(SAKI.dealPairExtra) ? 1 : 0));
    const r = g.rng.next();
    tripUp(g, seat, r < SAKI.dealTripTwo ? 2 : r < SAKI.dealTrip ? 1 : 0);
    keepPairs(g, seat);
    setLine(g, seat);
  },

  onRoundStart(g, seat) {
    // 配牌时被深山削弱、线没排成：岭上牌照样看得见，看见了就不再变
    for (const t of g.wall.rinshan) g.wall.locked.add(t, lockOf(seat));
    // 配牌就有暗刻
    const first = (seat - g.dealer + 4) % 4;
    placeKan(g, seat, first, true);
    sense(g, seat, first);
  },

  // 打完这张，别人各摸一张，她再摸的是 live[3]：
  // 没感觉到的杠材不在这条路上（她被封住时有人鸣牌错开了）就挪回来，摸成了刻子就安排第四张（岭上摸成的不安排），离得近了就感觉到
  afterDraw(g, seat) {
    prune(g, seat);
    follow(g, seat, 3, 3);
    if (!g.rinshanDraw) placeKan(g, seat, 3);
    sense(g, seat, 3);
  },

  // 打掉一张刻子的牌：那个刻子拆了，第四张不再是杠材
  afterDiscard(g, seat) {
    prune(g, seat);
  },

  // 吃、碰、大明杠错开了牌序：鸣牌前她下一次摸的是打牌的人下家起第几张，鸣牌后是鸣牌的人下家起第几张。
  // 暗杠、加杠不错开（开杠的人摸岭上牌，打完照样是他的下家摸）
  onCall(g, seat, caller, call) {
    const d = g.lastDiscard?.seat;
    if (caller === seat) prune(g, seat);
    if ((call === '吃' || call === '碰' || call === '杠') && d !== undefined && d !== caller) follow(g, seat, (seat - d + 3) % 4, (seat - caller + 3) % 4);
    if (caller === seat && call === '碰') {
      placeKan(g, seat, 3);
      sense(g, seat, 3);
    }
  },

  beforeDraw(g: Game, seat: number, rinshan: boolean) {
    const p = g.players[seat];
    const pw = power(g, seat);
    const line = sakiLine(g, seat);
    if (rinshan) {
      // 岭上牌早就定好了，这里不换牌：摸上来正好和了就喊出来
      const c = toCounts(p.hand);
      if (line.length && bloomGap(c, p.melds.length, line.slice(0, 1)) === 0) g.emit({ type: 'ability', seat, ability: 'saki', text: '岭上开花' });
      return;
    }
    if (g.totalKans() >= 4 || g.wall.remaining <= 1) return;
    const counts = toCounts(p.hand);
    // 对子容易长成刻子，为开杠做准备。淡等着转角暗杠时，先长岭上那张牌的对子（等淡打出来大明杠）；
    const pairs = handKinds(g, seat, 2);
    if (!p.riichi && pairs.length > 0 && g.rng.chance(pw.pairTile)) {
      const feed = sakiAwaiFeed(g, seat);
      if (feed !== null && pairs.includes(feed) && g.wall.bringToLive(0, (t) => kindOf(t) === feed, g.rng)) return;
      // 连杠：第一张岭上牌是这个对子的同种牌，手里另有杠材时先长它（杠完摸到第四张接着再杠）
      const chain = pairs.filter((k) => k === line[0] && sakiKanKinds(g, seat).length > 0);
      if (chain.length && g.wall.bringToLive(0, (t) => chain.includes(kindOf(t)), g.rng)) return;
      // 再长岭上没有同种牌的对子（第四张在牌山里，成了刻子开得了杠）
      const open = pairs.filter((k) => !g.wall.rinshan.some((t) => kindOf(t) === k));
      if (open.length && g.wall.bringToLive(0, (t) => open.includes(kindOf(t)), g.rng)) return;
      if (g.wall.bringToLive(0, (t) => pairs.includes(kindOf(t)), g.rng)) return;
    }
    // 天意的手：有杠材、离开花不远时，摸到让手牌往“听岭上那张”前进的牌
    if (p.riichi || line.length === 0 || !g.rng.chance(pw.guide)) return;
    const srcs = sakiKanSources(g, seat, counts);
    if (srcs.length === 0) return;
    const gaps = srcs.map((s) => bloomGap(s.rest, s.melds, line));
    const gap = Math.min(...gaps);
    if (gap <= 0 || gap > SAKI.guideWithin) return;
    const want = new Set<Kind>();
    srcs.forEach((s, i) => {
      if (gaps[i] !== gap) return;
      for (let k = 0; k < 34; k++) {
        if (counts[k] >= 4) continue;
        s.rest[k]++;
        if (bloomGap(s.rest, s.melds, line) < gap) want.add(k);
        s.rest[k]--;
      }
    });
    if (want.size) g.wall.bringToLive(0, (t) => want.has(kindOf(t)), g.rng);
  },

  // 和牌时里宝牌不指向她自己的牌
  claimUra(g, seat, winTile) {
    avoidOwnUra(g, seat, winTile);
  },

  badge(g, seat) {
    const m = sakiMood(g, seat);
    return m === 'push' ? '天意' : null;
  },

  insight(g, seat) {
    const kinds = sakiKanKinds(g, seat);
    const m = sakiMood(g, seat);
    const zero = sakiZero(g.startScore).target;
    const mood = m === 'push' ? `天意发力中（离正负零 ${zero} 太远）` : m === 'calm' ? `比正负零 ${zero} 领先太多，收着打` : `在正负零 ${zero} 附近`;
    const out = [kinds.length ? `在等杠：${kinds.map(kindLabel).join('、')}` : '手里还没有能杠的刻子', '看得见岭上牌，朝着杠完正好听那一张做牌', mood];
    return sakiStrong(g, seat) ? [...out, '加强版：对子更容易长成刻子，快成时更容易摸到要的牌'] : out;
  },
};

// 电脑的咲：要不要开这个杠。after 是杠完的手牌（张数），melds 是杠完的副露数
export function sakiKanOk(g: Game, seat: number, after: number[], melds: number): boolean {
  const p = g.players[seat];
  if (p.riichi || g.wall.remaining <= 8) return true;
  const sh = shanten(after, melds);
  const line = sakiLine(g, seat);
  // 看不见岭上牌（被封住之类）：听牌才杠
  if (line.length === 0) return sh === 0;
  // 开花：杠完摸到岭上牌就和了（或者接着再杠、最后和了）
  const gap = bloomGap(after, melds, line);
  if (gap === 0) return true;
  const k = line[0];
  const late = g.wall.remaining <= SAKI.late;
  // 再杠：岭上那张是手里暗刻的第四张，接着杠下去不比留着慢
  if (after[k] === 3 && line.length > 1) {
    const c = after.slice();
    c[k] = 0;
    if (bloomGap(c, melds + 1, line.slice(1)) <= gap) return true;
  }
  // 杠来进手：岭上那张摸进来能前进。手里还有别的杠材（留着开花）才这样用，不然留着这一杠等开花
  // （手里已经四张的牌不会再来一张：不算。向听的缓存也只认 0–4 张）
  const c = after.slice();
  if (c[k] < 4) {
    c[k]++;
    if (shanten(c, melds) < sh && (late || SAKI.advance || sakiKanSources(g, seat, after).length > 0)) return true;
  }
  // 杠完听牌，可是听的不是岭上那张：只差一张就能改成听它时先留着杠，不然就杠（多摸一张）
  return sh === 0 && (gap > SAKI.holdGap || late);
}
