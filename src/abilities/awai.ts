import type { Game } from '../engine/game';
import { Rng } from '../engine/rng';
import { evaluateWin } from '../engine/score';
import { shanten, waitingKinds } from '../engine/shanten';
import { KIND_COUNT, Kind, TileId, doraFromIndicator, isRed, kindLabel, kindOf, toCounts } from '../engine/tiles';
import { isCornerDraw, stackAt } from '../engine/wall';
import { seatCost } from './costs';
import { steerAway } from './doraControl';
import { suzuBurst } from './suzu';
import { teruLadder } from './teru';
import { PRIORITY, type Ability } from './types';

// 大星淡（白糸台）：星空能量，开局在 AWAI.energyStart 之间随机一个整数（上限 AWAI.energyMax，技能栏里一点画成一颗星），用掉不回复（AWAI.regen 是每过一局回复几点，现在是 0）。
// 两个被动一直起作用，七个主动技能在牌局里随时按（各扣能量，每样一局一次；下面按费用从低到高排，技能栏里也是这个顺序）。
//
// 被动
// - 时间迟滞：另外三家的配牌 5–6 向听。挡得住别人影响（天使和、哩）或者自己会支配牌山（定配牌规矩、调整牌山、给别人的摸牌定规矩）
//   的人只压到 AWAI.slowShantenWeak 向听。照这样 immune 的人管不到
// - 命运支配：天听，配牌就听牌，但永远不给天和（有时换成字牌手，见星符汇聚）。配牌里有一个暗刻，第四张放在开局后摸牌经过的第 2 个转角前、轮到她摸的位置（锁住）。
//   不坐庄时第一张也不给地和。第一张就立直（双立直）的话：转角之前不让她提前和，摸到第四张暗杠，杠里指示牌指向她杠的牌（四张都是里宝牌），下一张就是和了牌。
//   第一张没立直（或者别人先鸣了牌，双立直不成立）就不留转角暗杠，第四张解锁
//   有人鸣牌把摸牌顺序错开了，第四张跟着她挪到转角前最后 AWAI.cornerWindow 张里轮到她摸的那一张（不过转角）
//   破法：鸣牌错开以后那几张里轮不到她（或者已经摸过去了、挪过去离海底太近），第四张就落到别人手里；被别人的能力挡住和了牌，也和不了
//
// 主动（能量）
// - 退相干（1）：下一次摸牌必定是进张；听牌（或立直）时必定自摸
// - 引力波（1）：听牌后才能按。这一局牌山里她的和了牌都亮出来（只有她看得到），挑立直的时机
// - 加速驱动（1）：听牌后才能按。这一局另外三家摸的都是她的和了牌（铳牌）；她能摸到的最后一张先留一张和了牌，别人都守住了就海底前自摸
// - 巨引力源（1）：黑色的引力圆和四边牌山的外沿相切，罩住每边中间的几墩（墩的中心在圆里：离正中 AWAI.sourceSpan 墩以内，每边 7 墩）。
//   这一局摸到圆里的牌时：别人控牌山的能力失效，她没听牌时必定摸进有效牌。圆外的牌照常
// - 高维领域（2）：这一局黑暗笼罩牌桌：别人控牌山的能力失效（Ability.quells），别人摸牌有 AWAI.domainSlow 的概率摸不到进张
// - 星符汇聚（3）：原作里她是看完配牌才发动的，所以配牌里字牌有多有少。能量够按一次时，约二十分之一的局（AWAI.starsDeal）
//   她的配牌不是天听，而是偏字牌的「字牌手」：四到七种字牌（哪几种随机），每种三成是一对（字牌最多 9 张），其余是数牌；
//   这一局没有天听、双立直、转角暗杠。
//   大七星还缺的字牌配牌时就在牌山最后面各留一张锁住，时间迟滞塞给别人的字牌拿不走它们。
//   每一局都能按（自己第一次摸牌以后、打出第一张牌前）：按下不换手牌，之后每次摸牌都是还没凑成对子的字牌，
//   凑成大七星（东南西北白发中各两张）自摸。起手字牌越多越快：七种到齐要摸 7 张，四种要摸 10 张上下；
//   天听的局也能按，但要从头摸 12–14 张，还缺的字牌只能从牌山里现找，多半来不及。没按就打出第一张的话，留着的字牌解锁。
//   破法：有人抢在她前面和
// - 平行宇宙（5）：把牌桌换成平行世界的：牌山里没锁住的牌重新洗过，别人锁的牌解开；
//   别人累计的标记全部清空（照的连续和了、漫的计数器、和的计数、小莳的神乐、尧深种下的牌……见 Ability.resetMarks），这一局也不算数
//
// 重做版和初版：选人页淡的头像旁边切换（只管玩家自己用的淡，PlayerConfig.startForm 是 true 就是初版；电脑的淡都是重做版）。
// 重做版比初版多两条：
// - 连招只算跳满（AWAI.comboCap）：双立直 → 转角暗杠 → 杠里 → 自摸这一套，原作里是闲家 12000、庄家 18000 上下。
//   两立直 2 番 + 门前清自摸和 1 番 + 杠里 4 番正好 7 番，所以别的番一概不给：配牌不带别的役（断幺九、一杯口、役牌、混一色……），
//   手里没有赤宝牌、宝牌，杠完的岭上牌不是和了牌（不开花，退相干留到下一张），新翻的杠宝牌不指向她的牌，
//   里宝牌只有杠里那一张指向她的牌。荣和是两立直 + 杠里 6 番，也是跳满
// - 星符汇聚约一半做得成（AWAI.starsFate）：按下时掷一次，掷不中的局字牌摸到中途星符消散，留着的字牌解锁，之后照常摸牌
//
// 电脑的淡：被动照常，听牌就立直（第一张就是双立直）；退相干在有人立直、牌山快见底时用；
// 桌上有强的控场能力、自己没领先时开高维领域或巨引力源；照的连续和了爬到 3 层以上、漫爆发时开平行宇宙；
// 落后很多的最后两局才拿字牌手（拿到就开星符汇聚），别的局都是天听
// 强度参数（测试和平衡脚本会临时改它们）
export const AWAI = {
  // 能量上限。技能栏里一点画成一颗星
  energyMax: 10,
  // 开局能量：这两个数之间（含两头）随机一个整数，每场掷一次
  energyStart: [5, 10] as [number, number],
  regen: 0,
  // 星符汇聚：玩家的淡每一局有多大概率拿到字牌手（能量不够按一次时不发）。0 是从来不发，1 是每局都发
  starsDeal: 0.05,
  // 重做版：星符汇聚按下时掷一次，这么大概率一路摸到凑成大七星；掷不中就摸到中途星符消散（至少摸到 1 张，最多摸到还差 2 张）。
  // 1 是每次都凑得成（初版）。别人抢先和了也算不成，所以实际做成的比这个数低
  starsFate: 0.67,
  // 试验中的几种抢时间的办法（默认都关着，和现在一样）。只在一路凑得成的局里起作用（掷中 starsFate 的局）
  // starsSlow：按下以后别人每次摸牌有这么大概率摸不到进张（和高维领域一样）
  starsSlow: 0,
  // starsSwap：她每摸一张字牌，手里再有这么多张用不上的牌（数牌、字牌第三张）换成还缺的字牌
  starsSwap: 0,
  // starsBurst：按下的那一刻手里这么多张用不上的牌换成还缺的字牌（换到大七星还差 2 张为止）
  starsBurst: 0,
  // 留字牌（starsHold）：玩家的淡天听的局、能量够按一次星符汇聚时，配牌前就把大七星要的字牌在牌山后面留好锁住
  // （先从发完牌以后的牌山里拿，不够才从别人的配牌位置换，别人起手的字牌因此少一些）；第一张打出去还没按就解锁。
  // 不留的话，按下时别人手里、牌河里的字牌拿不回来，常常凑不齐。电脑的淡天听的局不按星符汇聚，不留。false 是不留（初版）
  starsHold: true,
  // 重做版：连招（双立直、转角暗杠、杠里、自摸）只算跳满，别的役、宝牌、赤宝牌、多的里宝牌一概不给。false 是不管（初版）
  comboCap: true,
  // 字牌手里有几种字牌：四、五、六、七种各占多少；每种有多大概率是一对
  starsKinds: [0.25, 0.3, 0.25, 0.2],
  starsPair: 0.3,
  // 时间迟滞：别人的配牌压到几向听（slowShanten 和 slowShanten + 1 各一半）；挡得住、会支配牌山的人只压到 slowShantenWeak
  slowShanten: 5,
  slowShantenWeak: 3,
  // 高维领域：别人这次摸牌摸不到进张的概率
  domainSlow: 0.5,
  // 电脑：最后两局落后第一这么多就拿字牌手、开星符汇聚
  aiStarsBehind: 24000,
  // 转角暗杠被鸣牌错开以后：第四张跟着她挪到转角前最后这么多张里轮到她摸的那一张（不过转角）。
  // 最后这几张里没有她的摸牌就断（0 是不跟，第四张一直待在开局放的位置上）
  cornerWindow: 3,
  // 巨引力源罩住每边正中那墩左右各几墩（圆和牌山外沿相切，墩的中心在圆里的：17 墩里的第 6–12 墩）
  sourceSpan: 3,
  // 电脑按不按主动技能（测试别的角色时关掉，免得平行宇宙把他们的标记清掉）
  aiSkills: true,
};

export type AwaiSkillId = 'stars' | 'domain' | 'decohere' | 'wave' | 'parallel' | 'accel' | 'source';

// 七个主动技能，按费用从低到高排（技能栏里也照这个顺序；费用一样的照这里写的先后）。
// short 是技能栏里鼠标移上去时底下那一行的短说明
export const AWAI_SKILLS: { id: AwaiSkillId; name: string; cost: number; short: string; desc: string }[] = [
  { id: 'decohere', name: '退相干', cost: 1, short: '下一次摸牌必定是进张，听牌时必定自摸', desc: '下一次摸牌必定是进张；听牌、立直时必定自摸' },
  { id: 'wave', name: '引力波', cost: 1, short: '听牌后：亮出牌山里所有的和了牌', desc: '听牌后：牌山里所有和了牌亮出来，挑立直的时机' },
  { id: 'accel', name: '加速驱动', cost: 1, short: '听牌后：另外三家不断摸进你的铳牌', desc: '听牌后：另外三家不断摸进你的铳牌；都守住了，最后一张留给你自摸' },
  { id: 'source', name: '巨引力源', cost: 1, short: '引力圆罩住牌山中段，圆里的牌别人控不了', desc: '黑色引力圆罩住每边牌山中间的几墩：摸到圆里的牌时别人控制不了，你没听牌时必定摸进有效牌' },
  { id: 'domain', name: '高维领域', cost: 2, short: '这一局别人控不了牌山，摸牌也变慢', desc: '这一局黑暗笼罩牌桌：别人控牌山的能力失效，摸牌也变慢' },
  { id: 'stars', name: '星符汇聚', cost: 3, short: '打出第一张牌前：之后摸牌凑大七星', desc: '打出第一张牌前：之后每次摸牌都是大七星（东南西北白发中各两张）还缺的字牌，约一半的时候摸到中途星符消散（初版不会）。少数局配牌偏字牌，起手字牌越多成得越快' },
  { id: 'parallel', name: '平行宇宙', cost: 5, short: '牌山重洗，别人累计的标记全部清空', desc: '换成平行世界的牌桌：牌山重洗，别人累计的标记全部清空（照的连续和了也是），这一局也不算数' },
];

const skillOf = (id: string) => AWAI_SKILLS.find((k) => k.id === id);

interface AwaiGameState {
  energy?: number;
  at?: number; // 能量回复算到第几局了
}

interface AwaiState {
  goals?: Record<number, number>; // 时间迟滞：别人的配牌要压到几向听
  tenpaiDeal?: boolean; // 这一局是天听配牌（不给天和）
  starDeal?: boolean; // 这一局是字牌手（配牌偏字牌，等她按星符汇聚）
  kanKind?: Kind; // 暗刻是哪种牌（转角暗杠还有戏时才有）
  corner?: TileId; // 放在转角的第四张
  cornerAt?: number; // 第 2 个转角（或者退到的第 1 个）是第几张摸牌（从摸牌起点数，包括配牌）：一排牌山的最后一张
  kanned?: boolean; // 已经暗杠了
  dbl?: boolean; // 这一局双立直了（画面上铺星空）
  kanUra?: number; // 杠里那张里宝指示牌是第几张（稳乃的雾会把它改走，见 doraControl.mistUra）
  riichiChecked?: boolean; // 第一张打出去了：看过是不是双立直
  used?: AwaiSkillId[]; // 这一局按过的技能
  decohere?: boolean; // 退相干等着下一次摸牌
  last?: TileId; // 加速驱动：留给她最后摸的那张和了牌（锁住）
  starKeep?: TileId[]; // 星符汇聚：牌山里给她留着的字牌（锁住）
  starLeft?: number; // 星符汇聚：这一局凑不成，还能摸到几张字牌（没有这一项是凑得成）
  starOff?: boolean; // 星符消散了
  winKeep?: TileId; // 连招只算跳满：杠完下一张要摸的和了牌（不是赤宝牌、宝牌），开局就放在转角后面她摸的位置（锁住）
}

const stateOf = (g: Game, seat: number) => g.abilityState[seat] as AwaiState;

// 玩家选的是初版（选人页的切换）：连招不限点数，星符汇聚每次都凑得成
export function awaiClassic(g: Game, seat: number): boolean {
  return !!g.startForm[seat];
}
// 连招只算跳满
const capped = (g: Game, seat: number) => AWAI.comboCap && !awaiClassic(g, seat);

// 这一局杠里的里宝指示牌是第几张（没杠过是 undefined）
export function awaiKanUra(g: Game, seat: number): number | undefined {
  return stateOf(g, seat).kanUra;
}
// 她是不是开过转角暗杠、杠里已经定下来了（和牌时杠的那四张全是里宝牌）。牌桌照这个放杠里的流星、逆回旋的自摸
export function awaiKanUraHit(g: Game, seat: number): boolean {
  return g.abilities[seat]?.id === 'awai' && stateOf(g, seat).kanUra !== undefined && g.players[seat].melds.some((m) => m.type === 'ankan');
}
// 开局能量：用开局种子另起一个随机数掷（不动 g.rng，牌山不跟着变）
function startEnergy(g: Game, seat: number): number {
  const [lo, hi] = AWAI.energyStart;
  const steps = Math.max(1, Math.floor(hi - lo) + 1);
  return Math.min(AWAI.energyMax, lo + new Rng((g.seed * 7919 + seat * 131 + 17) >>> 0).int(steps));
}

const gameStateOf = (g: Game, seat: number) => {
  const gs = g.abilityGameState[seat] as AwaiGameState;
  if (gs.energy === undefined) {
    gs.energy = startEnergy(g, seat);
    gs.at = Math.max(1, g.round);
  }
  // 每过一局回复一次
  while ((gs.at ?? 1) < g.round) {
    gs.at = (gs.at ?? 1) + 1;
    gs.energy = Math.min(AWAI.energyMax, gs.energy + AWAI.regen);
  }
  return gs;
};

const on = (g: Game, seat: number, id: AwaiSkillId) => !!stateOf(g, seat).used?.includes(id);

// 现在的能量（界面用）
export function awaiEnergy(g: Game, seat: number): number {
  return gameStateOf(g, seat).energy!;
}

// 转角暗杠还有没有戏：第四张还在牌山里、还没杠（电脑的淡这时不荣和、不拆暗刻）
export function awaiWaitingForCorner(g: Game, seat: number): Kind | null {
  const st = stateOf(g, seat);
  if (st.kanKind === undefined || st.kanned || st.corner === undefined) return null;
  return g.wall.live.includes(st.corner) ? st.kanKind : null;
}

// 不再留转角暗杠：第四张解锁
function dropCorner(g: Game, seat: number): void {
  const st = stateOf(g, seat);
  if (st.corner !== undefined) g.wall.locked.delete(st.corner, 'awai');
  if (st.winKeep !== undefined) g.wall.locked.delete(st.winKeep, 'awai');
  st.winKeep = undefined;
  st.corner = undefined;
  st.cornerAt = undefined;
  st.kanKind = undefined;
}

// 鸣牌把摸牌顺序错开以后，第四张跟着她走：挪到转角前最后 AWAI.cornerWindow 张里轮到她摸的那一张，杠完要摸的和了牌也跟着挪。
// 不过转角；那几张里没有她的摸牌（错开太多、已经摸过去了），或者那个位置被别人锁着，就不挪，第四张落到别人手里，连招断了。
// next：live[0] 是谁摸（g.drawerOf 在鸣牌那一刻还没换到鸣牌的人，所以由调用的地方给）
function followCorner(g: Game, seat: number, next: number): void {
  const st = stateOf(g, seat);
  const w = g.wall;
  if (AWAI.cornerWindow <= 0 || !st.dbl || st.kanned || st.corner === undefined || st.cornerAt === undefined) return;
  const cur = w.live.indexOf(st.corner);
  if (cur < 0) return;
  const drawer = (k: number) => (next + k) % 4;
  if (drawer(cur) === seat) return;
  const end = st.cornerAt - w.frontDrawn; // 转角那一张在 live 里的位置
  const spare = capped(g, seat) ? 1 : 0;
  for (let k = Math.max(0, end - AWAI.cornerWindow + 1); k <= end; k++) {
    if (drawer(k) !== seat) continue;
    // 和开局一样：杠完还得再摸一次（转角后面第 4 张），后面还要留 spare 张。
    // 挪的时候再多留一圈（4 张）：错开以后往往别人也开过杠，王牌、牌山都快空了，和牌时里宝牌（玄挡、连招只算跳满）没牌可换
    if (k + 9 + spare >= w.live.length || w.locked.has(w.live[k])) return;
    [w.live[cur], w.live[k]] = [w.live[k], w.live[cur]];
    const keep = st.winKeep;
    const j = keep !== undefined ? w.live.indexOf(keep) : -1;
    if (j >= 0 && j !== k + 4 && !w.locked.has(w.live[k + 4])) [w.live[j], w.live[k + 4]] = [w.live[k + 4], w.live[j]];
    return;
  }
}

// 她听的牌：轮到她、手里 14 张时按摸进来之前的 13 张算
function curWaits(g: Game, seat: number): Kind[] {
  const p = g.players[seat];
  if ((p.hand.length + 3 * p.melds.length) % 3 === 2) {
    if (p.drawn === null) return [];
    const rest = p.hand.filter((t) => t !== p.drawn);
    return waitingKinds(toCounts(rest), p.melds.length);
  }
  return g.waits(seat);
}

// 听牌了没有（轮到她、手里 14 张时：打掉一张能听牌也算）
function tenpaiNow(g: Game, seat: number): boolean {
  const p = g.players[seat];
  if ((p.hand.length + 3 * p.melds.length) % 3 === 2) return shanten(toCounts(p.hand), p.melds.length) <= 0;
  return g.waits(seat).length > 0;
}

// ---------- 大七星 ----------

const HONORS = [27, 28, 29, 30, 31, 32, 33];

// 星符汇聚发动了，大七星还在做（没鸣过牌）
export function awaiStarPlan(g: Game, seat: number): boolean {
  return !!g.active(seat) && on(g, seat, 'stars') && !stateOf(g, seat).starOff && g.players[seat].melds.length === 0;
}

// 大七星还缺的字牌
function starNeed(g: Game, seat: number): Set<Kind> {
  const counts = toCounts(g.players[seat].hand);
  return new Set(HONORS.filter((k) => counts[k] < 2));
}

// 这一局发不发字牌手。玩家的淡：能量够按一次时掷 AWAI.starsDeal；电脑的淡：最后两局落后很多才要。
// 不从 g.rng 里掷（那样不发字牌手的局牌山也跟着变了）：拿洗好的牌山最后几张算一个数
function wantsStarDeal(g: Game, seat: number): boolean {
  if (awaiEnergy(g, seat) < skillOf('stars')!.cost) return false;
  if (!g.manual[seat]) return AWAI.aiSkills && g.isLastRounds(2) && behind(g, seat) >= AWAI.aiStarsBehind;
  if (AWAI.starsDeal <= 0 || AWAI.starsDeal >= 1) return AWAI.starsDeal >= 1;
  const h = g.wall.live.slice(-8).reduce((a, t) => (a * 137 + t) >>> 0, 7);
  return new Rng(h).next() < AWAI.starsDeal;
}

// 大七星还差几张：十四张里已经有的（每种最多算两张）不用再摸
function starShort(hand: TileId[]): number {
  const c = toCounts(hand);
  return 14 - HONORS.reduce((n, k) => n + Math.min(2, c[k]), 0);
}

// 字牌手：她的配牌位置上摆四到七种字牌（full：七种都有），每种一张、有的一对；缺的换掉数牌，其余的牌不动。
// 别人对她配牌的规矩不许的字牌不拿（比如宝牌是字牌、玄在场）。凑成了返回每种要几张，凑不齐返回 null
function dealStars(g: Game, mine: number[], fits: (t: TileId) => boolean, full: boolean): number[] | null {
  const w = g.wall;
  const mineSet = new Set(mine);
  let n = 7;
  if (!full) {
    let roll = g.rng.next();
    n = 4 + AWAI.starsKinds.findIndex((p) => (roll -= p) < 0);
    if (n < 4) n = 7;
  }
  const want = new Array<number>(KIND_COUNT).fill(0);
  for (const k of g.rng.shuffle(HONORS.slice()).slice(0, n)) want[k] = !full && g.rng.chance(AWAI.starsPair) ? 2 : 1;
  // 最多 9 张字牌（大七星至少还差 5 张）：再多就三四巡和了
  for (const k of HONORS) if (want[k] === 2 && want.reduce((x, y) => x + y, 0) > 9) want[k] = 1;
  const have = toCounts(mine.map((i) => w.live[i]));
  const spare = g.rng.shuffle(mine.filter((i) => kindOf(w.live[i]) < 27));
  for (const k of HONORS) {
    for (let c = have[k]; c < want[k]; c++) {
      const i = spare.pop();
      if (i === undefined) return null;
      const pick = (t: TileId) => kindOf(t) === k && fits(t);
      if (!w.bringToLive(i, pick, g.rng, (j) => j >= 52) && !w.bringToLive(i, pick, g.rng, (j) => !mineSet.has(j))) return null;
    }
  }
  return want;
}

// 大七星还缺的字牌各留够数：挪到牌山最后面（最后 4 张开杠会被挖走，放在它们前面）锁住，
// 别人摸不到、别的能力也换不走，等她按了星符汇聚一张张摸来。hand 是她的手牌（配牌时是她会拿到的那 13 张）。
// 字牌从哪来：牌山；没有了找没用过的岭上牌、没翻的里宝牌指示牌。
// deal：配牌时留（字牌手）。这时别人的配牌还没发，他们配牌位置上的字牌也能换过来；发了牌以后不动别人的手牌
// lag：别人的配牌已经被时间迟滞压过了，从他们的配牌位置换走字牌时，换完还得压在定的向听上
// 已经留着的（配牌时留了一部分）算进去，按下时只补还缺的
function reserveStars(g: Game, seat: number, hand: TileId[], deal: boolean, lag = false): void {
  const w = g.wall;
  const st = stateOf(g, seat);
  const free = (t: TileId) => !w.locked.has(t);
  const mineSet = new Set(deal ? g.dealIndices(seat) : []);
  const keep: TileId[] = (st.starKeep ?? []).filter((t) => w.live.includes(t) && w.locked.has(t));
  const have = toCounts([...hand, ...keep]);
  // 配牌位置 j 上的牌换成 incoming 以后，那一家还压在时间迟滞定的向听上
  const lagOk = (j: number, incoming: TileId) => {
    if (!lag) return true;
    const o = (g.dealer + (j % 4)) % 4;
    const goal = st.goals?.[o];
    if (goal === undefined) return true;
    const idx = g.dealIndices(o);
    const after = idx.map((i) => (i === j ? incoming : w.live[i]));
    return shanten(toCounts(after)) >= goal;
  };
  // 别人已经压过向听的配牌里拿一张 k：先拿牌山里一张换进去（换完还压得住，不碰别人的规矩），k 落到牌山里，再挪到 slot
  const fromHand = (slot: number, k: Kind): boolean => {
    const spots = g.rng.shuffle(w.live.map((_, j) => j).filter((j) => j < 52 && !mineSet.has(j) && kindOf(w.live[j]) === k && free(w.live[j])));
    for (const j of spots) {
      const swapIn = (num: boolean) => (t: TileId) => kindOf(t) !== k && (!num || kindOf(t) < 27) && lagOk(j, t);
      if (!w.bringToLive(j, swapIn(true), g.rng, (i) => i >= 52 && i !== slot) && !w.bringToLive(j, swapIn(false), g.rng, (i) => i >= 52 && i !== slot)) continue;
      if (w.bringToLive(slot, (t) => kindOf(t) === k, g.rng, (i) => i >= 52)) return true;
    }
    return false;
  };
  let slot = w.live.length - 5;
  for (const k of HONORS) {
    for (let n = have[k]; n < 2; n++) {
      while (slot >= 1 && !free(w.live[slot])) slot--;
      if (slot < (deal ? 52 : 1)) break;
      const isK = (t: TileId) => kindOf(t) === k;
      let ok = deal ? w.bringToLive(slot, isK, g.rng, (j) => j >= 52) || (lag ? fromHand(slot, k) : w.bringToLive(slot, isK, g.rng, (j) => !mineSet.has(j))) : isK(w.live[slot]) || w.bringToLive(slot, isK, g.rng);
      if (!ok) {
        for (const dead of [w.rinshan, w.uraIndicators]) {
          const j = dead.findIndex((t) => isK(t) && free(t));
          if (j < 0) continue;
          [dead[j], w.live[slot]] = [w.live[slot], dead[j]];
          ok = true;
          break;
        }
      }
      if (!ok) break;
      w.locked.add(w.live[slot], 'awai');
      keep.push(w.live[slot]);
      slot--;
    }
  }
  st.starKeep = keep;
}

// 别人要摸的下一张是给她留着的字牌：往牌山后面挪（和后面一张没锁的牌对调，锁跟着牌走）。
// 不挪的话，牌山摸到后面，留着的字牌会被别人摸走，她最后几张字牌就落空了
function guardStars(g: Game, seat: number): void {
  const w = g.wall;
  const keep = stateOf(g, seat).starKeep;
  if (!keep?.length || !keep.includes(w.live[0])) return;
  for (let j = w.live.length - 5; j >= 1; j--) {
    if (w.locked.has(w.live[j])) continue;
    [w.live[0], w.live[j]] = [w.live[j], w.live[0]];
    return;
  }
}

// 大七星不做了（鸣了牌，或者字牌手没按星符汇聚就打出了第一张）：留着的字牌解锁
function releaseStars(g: Game, seat: number): void {
  const st = stateOf(g, seat);
  for (const t of st.starKeep ?? []) g.wall.locked.delete(t, 'awai');
  st.starKeep = undefined;
}

// 星符汇聚的摸牌：还缺的字牌。先拿留着的，没有再从牌山里找
function drawStar(g: Game, seat: number, rinshan: boolean, need: Set<Kind>): boolean {
  const st = stateOf(g, seat);
  const w = g.wall;
  const kept = (st.starKeep ?? []).filter((t) => w.live.includes(t));
  st.starKeep = kept;
  // 离摸牌的位置最近的先拿（留着的牌在牌山后面，摸到后来会轮到别人摸）
  const pick = kept.filter((t) => need.has(kindOf(t))).sort((a, b) => w.live.indexOf(a) - w.live.indexOf(b))[0];
  if (pick !== undefined) {
    w.locked.delete(pick, 'awai');
    const ok = rinshan ? w.bringToRinshan((t) => t === pick, g.rng) : w.bringToLive(0, (t) => t === pick, g.rng);
    if (ok) {
      st.starKeep = kept.filter((t) => t !== pick);
      return true;
    }
    w.locked.add(pick, 'awai');
  }
  return bring(g, rinshan, (t) => need.has(kindOf(t)));
}

// 试验：手里 n 张用不上的牌换成还缺的字牌（先拿留着的，再从牌山里找）。至少留 floor 张没凑齐
function swapStars(g: Game, seat: number, n: number, floor: number): number {
  const w = g.wall;
  const st = stateOf(g, seat);
  const p = g.players[seat];
  let done = 0;
  for (let i = 0; i < n; i++) {
    if (starShort(p.hand) - (p.hand.length === 13 ? 1 : 0) <= floor) break;
    const need = starNeed(g, seat);
    const extra = awaiStarsExtra(g, seat).filter((t) => t !== p.drawn);
    if (!need.size || !extra.length) break;
    const out = extra[extra.length - 1];
    const kept = (st.starKeep ?? []).filter((t) => w.live.includes(t) && need.has(kindOf(t)));
    let j = kept.length ? w.live.indexOf(kept[0]) : -1;
    if (j >= 0) {
      w.locked.delete(kept[0], 'awai');
      st.starKeep = st.starKeep!.filter((t) => t !== kept[0]);
    } else j = w.live.findIndex((t, k) => k >= 1 && need.has(kindOf(t)) && !w.locked.has(t));
    if (j < 0) break;
    const h = p.hand.indexOf(out);
    [p.hand[h], w.live[j]] = [w.live[j], p.hand[h]];
    done++;
  }
  if (done) g.emit({ type: 'ability', seat, ability: 'awai', text: '星符置换' });
  return done;
}

// 大七星用不上的牌（数牌，字牌第三、四张）：电脑的淡先打它们
export function awaiStarsExtra(g: Game, seat: number): TileId[] {
  const seen = new Map<Kind, number>();
  return g.players[seat].hand.filter((t) => {
    const k = kindOf(t);
    if (k < 27) return true;
    seen.set(k, (seen.get(k) ?? 0) + 1);
    return seen.get(k)! > 2;
  });
}

// ---------- 画面用 ----------

// 双立直的星空（所有人都看得到）：谁双立直了；转角那张第四张还在牌山里时是哪一张，
// lost：被鸣牌错开了、现在轮不到她摸；kanned：已经在转角暗杠了
export interface AwaiStarView {
  seat: number;
  corner: TileId | null;
  draws: number; // 她再摸几张到转角那一张（算上它；没有转角、被错开了是 0）
  lost: boolean;
  kanned: boolean;
}
export function awaiStars(g: Game): AwaiStarView | null {
  for (let s = 0; s < 4; s++) {
    if (g.abilities[s]?.id !== 'awai' || !g.active(s)) continue;
    const st = stateOf(g, s);
    if (!st.dbl) continue;
    const k = st.corner !== undefined && !st.kanned ? g.wall.live.indexOf(st.corner) : -1;
    const hers = k >= 0 && g.drawerOf(k) === s;
    let draws = 0;
    if (hers) for (let j = 0; j <= k; j++) if (g.drawerOf(j) === s) draws++;
    return { seat: s, corner: k >= 0 ? st.corner! : null, draws, lost: !st.kanned && !hers, kanned: !!st.kanned };
  }
  return null;
}

// 她刚开的这一杠是不是转角暗杠（暗杠的宣言一出来就问：岭上牌还没摸）
export function awaiCornerKan(g: Game, seat: number): boolean {
  if (g.abilities[seat]?.id !== 'awai' || !g.active(seat)) return false;
  const st = stateOf(g, seat);
  const m = g.players[seat].melds.at(-1);
  return !!st.dbl && !st.kanned && st.kanKind !== undefined && m?.type === 'ankan' && kindOf(m.tiles[0]) === st.kanKind;
}

// 连招只算跳满：连招还有戏的时候（双立直了，第四张还在牌山里、刚摸到手、已经杠了），新翻的杠宝牌不指向她的牌、她听的牌。
// 返回每种牌要避开几张（doraControl.settleKanDora）；桌上没有这样的淡是 null
export function awaiComboAvoid(g: Game): number[] | null {
  for (let s = 0; s < 4; s++) {
    if (g.abilities[s]?.id !== 'awai' || !g.active(s) || !capped(g, s) || g.quelled(s)) continue;
    const st = stateOf(g, s);
    const p = g.players[s];
    const tiles = [...p.hand, ...p.melds.flatMap((m) => m.tiles)];
    const counts = toCounts(tiles);
    const alive = !!st.kanned || (st.kanKind !== undefined && ((st.corner !== undefined && g.wall.live.includes(st.corner)) || counts[st.kanKind] === 4));
    if (!st.dbl || !alive) continue;
    for (const k of curWaits(g, s)) counts[k]++;
    return counts;
  }
  return null;
}

// 桌上有没有淡开着高维领域（所有人都看得到黑暗）
export function awaiDomainOn(g: Game): boolean {
  return [0, 1, 2, 3].some((s) => g.abilities[s]?.id === 'awai' && !!g.active(s) && on(g, s, 'domain'));
}

// 巨引力源的引力圆罩不罩得到这一张：正在摸的那一张（岭上牌也算）在每边中间的几墩里。不在摸牌时不算
export function sourceCovers(g: Game): boolean {
  const d = g.drawing;
  if (!d) return false;
  const w = g.wall;
  const sum = g.dice[0] + g.dice[1];
  // 第几墩：牌山从摸牌起点顺时针数；岭上牌从分开处往回数（和 ui3d/wallLayout 的 deadSlot 一样）
  const p = d.rinshan ? 67 - Math.floor((4 - w.rinshan.length) / 2) : Math.floor(w.frontDrawn / 2);
  return Math.abs(stackAt(g.dealer, sum, p).stack - 9) <= AWAI.sourceSpan;
}

// 桌上有没有淡开着巨引力源（所有人都看得到引力圆）
export function awaiSourceOn(g: Game): boolean {
  return [0, 1, 2, 3].some((s) => g.abilities[s]?.id === 'awai' && !!g.active(s) && on(g, s, 'source'));
}

// 这一局谁开着哪个技能（画面用：高维领域的网格、引力波的波纹、加速驱动的准星，谁都看得见）。没人开是 null
export interface AwaiFieldView {
  domain: number | null;
  wave: number | null;
  accel: number | null;
  accelLast: TileId | null; // 加速驱动留给她最后摸的那张和了牌（还在牌山里时）
}
export function awaiFields(g: Game, viewer: number): AwaiFieldView {
  const who = (id: AwaiSkillId) => {
    const s = [0, 1, 2, 3].find((x) => g.abilities[x]?.id === 'awai' && !!g.active(x) && on(g, x, id));
    return s === undefined ? null : s;
  };
  const accel = who('accel');
  const last = accel !== null ? stateOf(g, accel).last : undefined;
  // 留的那张只有她自己看得见
  return { domain: who('domain'), wave: who('wave'), accel, accelLast: accel === viewer && last !== undefined && g.wall.live.includes(last) ? last : null };
}

// 引力波：牌山里她的和了牌（只有她自己看得到）
export function awaiWaveTiles(g: Game, seat: number): Set<TileId> {
  if (g.abilities[seat]?.id !== 'awai' || !g.active(seat) || !on(g, seat, 'wave')) return new Set();
  const waits = curWaits(g, seat);
  return new Set(g.wall.live.filter((t) => waits.includes(kindOf(t))));
}

// 引力波：她接下来第几次摸牌会摸到和了牌（假设没人鸣牌）
function waveDraws(g: Game, seat: number): number[] {
  const waits = curWaits(g, seat);
  const out: number[] = [];
  let n = 0;
  g.wall.live.forEach((t, k) => {
    if (g.drawerOf(k) !== seat) return;
    n++;
    if (waits.includes(kindOf(t))) out.push(n);
  });
  return out;
}

// ---------- 双立直的配牌 ----------

// 随机配一手听牌：一个暗刻 + 两个顺子 + 一个对子 + 一个两面搭子。暗杠以后听的牌不能变
// accept：别人对她配牌的规矩也得满足（比如霞绝掉的花色）
// bare：连招只算跳满时，这手牌不能带别的役（bareHand）
function planHand(avail: number[], rng: Rng, accept: (kinds: Kind[]) => boolean, bare?: (hand: number[], kan: Kind, waits: Kind[]) => boolean): { kinds: Kind[]; kan: Kind } | null {
  for (let attempt = 0; attempt < (bare ? 600 : 200); attempt++) {
    const need = new Array<number>(KIND_COUNT).fill(0);
    const kan = rng.int(KIND_COUNT);
    need[kan] = 4; // 第四张也得在牌山里
    const seq = () => {
      const k = rng.int(3) * 9 + rng.int(7);
      need[k]++;
      need[k + 1]++;
      need[k + 2]++;
    };
    seq();
    seq();
    need[rng.int(KIND_COUNT)] += 2;
    const r = rng.int(3) * 9 + 1 + rng.int(6);
    need[r]++;
    need[r + 1]++;
    if (need.some((n, k) => n > avail[k] || n > 4)) continue;
    const hand = need.slice();
    hand[kan] = 3;
    const waits = waitingKinds(hand, 0);
    if (waits.length === 0 || waits.includes(kan)) continue;
    const afterKan = hand.slice();
    afterKan[kan] = 0;
    if (waitingKinds(afterKan, 1).join() !== waits.join()) continue;
    if (bare && !bare(afterKan, kan, waits)) continue;
    const kinds: Kind[] = [];
    hand.forEach((n, k) => {
      for (let i = 0; i < n; i++) kinds.push(k);
    });
    if (!accept(kinds)) continue;
    return { kinds, kan };
  }
  return null;
}

// 连招只算跳满：暗杠以后的这手牌（hand 是门内 10 张的张数）不管自摸哪一张，都只有两立直、门前清自摸和。
// 杠的牌没有赤宝牌，手牌和听的牌里没有开局的宝牌，每种牌用的张数不超过不带赤的那几张
function bareHand(g: Game, seat: number, hand: number[], kan: Kind, waits: Kind[]): boolean {
  const plain = (k: Kind) => [3, 2, 1, 0].map((i) => k * 4 + i).filter((t) => !isRed(t));
  if (plain(kan).length < 4) return false;
  const dora = doraFromIndicator(kindOf(g.wall.doraIndicators[0]));
  if (dora === kan || hand[dora] > 0 || waits.includes(dora)) return false;
  const closed: TileId[] = [];
  for (let k = 0; k < KIND_COUNT; k++) {
    if (hand[k] + (waits.includes(k) ? 1 : 0) > plain(k).length) return false;
    for (let i = 0; i < hand[k]; i++) closed.push(plain(k)[i]);
  }
  // 第一张摸牌得有闲牌可摸（idleDraws）。有的牌型摸什么都能换着听（比如四组面子带一张单骑），那就一种闲牌都没有
  const dealt = hand.slice();
  dealt[kan] = 3;
  if (idleDraws(g, dealt).filter(Boolean).length < 8) return false;
  return waits.every((k) => {
    const tile = plain(k)[hand[k]];
    const r = evaluateWin({
      closed: [...closed, tile],
      melds: [{ type: 'ankan', tiles: plain(kan) }],
      winTile: tile,
      tsumo: true,
      seatWind: g.seatWind(seat),
      roundWind: 27 + g.roundWind,
      isDealer: seat === g.dealer,
      riichi: true,
      doubleRiichi: true,
      doraIndicators: [],
    });
    return !!r && r.yaku.every((y) => y.name === '两立直' || y.name === '门前清自摸和');
  });
}

// 把指向 kan 的指示牌放到第 i 张里宝牌。牌山（from 限定哪些位置）、岭上牌、后面的里宝牌里找；
// wide（连招只算跳满时）：都没有就拿还没翻的宝牌指示牌换，不然这一局杠里就落空了
function kanUraIndicator(g: Game, i: number, kan: Kind, wide: boolean, from?: (j: number) => boolean): boolean {
  const w = g.wall;
  const ind = (t: TileId) => doraFromIndicator(kindOf(t)) === kan;
  if (w.bringToUra(i, ind, g.rng, from)) return true;
  if (!wide || i >= w.uraIndicators.length || w.locked.has(w.uraIndicators[i])) return false;
  for (let j = Math.max(1, w.doraRevealed); j < w.doraIndicators.length; j++) {
    if (!ind(w.doraIndicators[j]) || w.locked.has(w.doraIndicators[j])) continue;
    [w.uraIndicators[i], w.doraIndicators[j]] = [w.doraIndicators[j], w.uraIndicators[i]];
    return true;
  }
  return false;
}

// 连招只算跳满：第一张摸牌得是闲牌，摸进来只能原样打出去立直（换别的牌打就不听了）。
// 不然电脑、玩家都能拿它换掉配牌里的一张，听的牌变了，赤宝牌、宝牌、别的役就混进来了。返回每种牌是不是闲牌
function idleDraws(g: Game, hand: number[]): boolean[] {
  const c = hand.slice();
  const dora = doraFromIndicator(kindOf(g.wall.doraIndicators[0]));
  return Array.from({ length: KIND_COUNT }, (_, d) => {
    if (d === dora || c[d] >= 3) return false;
    c[d]++;
    let idle = true;
    for (let x = 0; x < KIND_COUNT && idle; x++) {
      if (x === d || c[x] === 0) continue;
      c[x]--;
      if (shanten(c) <= 0) idle = false;
      c[x]++;
    }
    c[d]--;
    return idle;
  });
}

// 转角暗杠的位置（live 的下标，配牌前算）：开局后摸牌经过的第 2 个转角前、轮到她摸的那张。
// 要在她立直之后（她至少摸过三次），杠完还得再摸一次；第 2 个转角来不及（太靠近海底）时退到第 1 个转角
// spare：杠完下一张（转角后面第 4 张）后面还要留几张牌山。连招只算跳满时留 1 张：
// 开杠以后牌山尾巴补进王牌一张，不留的话她那张和了牌正好成了海底牌（多一番海底捞月）
function cornerSlot(g: Game, seat: number, spare = 0): { slot: number; corner: number } | null {
  const sum = g.dice[0] + g.dice[1];
  const rel = (seat - g.dealer + 4) % 4;
  const corners: number[] = [];
  for (let d = 52; d <= 121; d++) if (isCornerDraw(g.dealer, sum, d)) corners.push(d);
  const near = (d: number) => {
    for (let h = d; h > d - 4; h--) if ((h - 52) % 4 === rel && h >= 52 + 4 * 3 && h + 5 + spare <= 121) return h;
    return null;
  };
  for (const d of [corners[1], corners[0]]) {
    if (d === undefined) continue;
    const h = near(d);
    if (h !== null) return { slot: h, corner: d };
  }
  return null;
}

// 把 kinds 摆到她的配牌位置上：已经是要的牌种就不动，缺的先从发完牌以后的牌山里拿
export function placeHand(g: Game, mine: number[], kinds: Kind[]): boolean {
  const w = g.wall;
  const need = new Array<number>(KIND_COUNT).fill(0);
  for (const k of kinds) need[k]++;
  const todo: number[] = [];
  for (const i of mine) {
    const k = kindOf(w.live[i]);
    if (need[k] > 0) need[k]--;
    else todo.push(i);
  }
  const mineSet = new Set(mine);
  for (const i of todo) {
    const wanted = (t: TileId) => need[kindOf(t)] > 0;
    if (!w.bringToLive(i, wanted, g.rng, (j) => j >= 52) && !w.bringToLive(i, wanted, g.rng, (j) => !mineSet.has(j))) return false;
    need[kindOf(w.live[i])]--;
  }
  return true;
}

// ---------- 时间迟滞 ----------

// 挡得住别人影响，或者自己会支配牌山：时间迟滞对他减弱
function shielded(g: Game, s: number): boolean {
  const a = g.active(s);
  if (!a) return false;
  return !!a.absolute || (a.resist?.(g, s) ?? 0) > 0 || !!(a.dealRules || a.beforeDeal || a.beforeAnyDraw);
}

// 把一家的配牌压到 goal 向听以上。做到了返回 true。
// 别人对这家配牌也有规矩（比如霞绝掉的花色）：先换掉违反规矩的牌，换进来的牌尽量也不违反，后动的人就不用再换
function worsen(g: Game, seat: number, target: number, goal: number): boolean {
  const w = g.wall;
  const idx = g.dealIndices(target);
  const rules = g.dealRules.filter((r) => r.target === target && r.seat !== seat);
  const fits = (t: TileId) => rules.every((r) => r.bad([t]) === 0);
  for (let guard = 0; guard < 100; guard++) {
    const counts = toCounts(idx.map((i) => w.live[i]));
    const sh = shanten(counts);
    if (sh >= goal) {
      // 压够了：再把违反别人规矩的牌换成不违反、向听也不变好的
      const dirty = idx.filter((i) => !fits(w.live[i]));
      const fixed = dirty.some((i) => {
        const old = kindOf(w.live[i]);
        return w.bringToLive(
          i,
          (t) => {
            if (!fits(t)) return false;
            counts[old]--;
            counts[kindOf(t)]++;
            const ok = shanten(counts) >= goal;
            counts[kindOf(t)]--;
            counts[old]++;
            return ok;
          },
          g.rng,
          (j) => j >= 52,
        );
      });
      if (!fixed) return true;
      continue;
    }
    // 换一张：能让向听变差最好；哪张都换不差（几个搭子互相顶替）时，先横着换一张，打散手牌再说
    const swap = (i: number, need: number) => {
      const old = kindOf(w.live[i]);
      return (t: TileId) => {
        if (kindOf(t) === old) return false;
        counts[old]--;
        counts[kindOf(t)]++;
        const ok = shanten(counts) >= need;
        counts[kindOf(t)]--;
        counts[old]++;
        return ok;
      };
    };
    const shuffled = g.rng.shuffle(idx.slice());
    const order = [...shuffled.filter((i) => !fits(w.live[i])), ...shuffled.filter((i) => fits(w.live[i]))];
    const clean = (f: (t: TileId) => boolean) => (t: TileId) => fits(t) && f(t);
    if (order.some((i) => w.bringToLive(i, clean(swap(i, sh + 1)), g.rng, (j) => j >= 52))) continue;
    if (order.some((i) => w.bringToLive(i, swap(i, sh + 1), g.rng, (j) => j >= 52))) continue;
    if (!order.some((i) => w.bringToLive(i, clean(swap(i, sh)), g.rng, (j) => j >= 52)) && !order.some((i) => w.bringToLive(i, swap(i, sh), g.rng, (j) => j >= 52))) return false;
  }
  return shanten(toCounts(idx.map((i) => w.live[i]))) >= goal;
}

// ---------- 摸牌 ----------

// seat 摸到 t 会不会进张（向听变小）
function useful(g: Game, seat: number): (t: TileId) => boolean {
  const p = g.players[seat];
  const counts = toCounts(p.hand);
  const sh = shanten(counts, p.melds.length);
  return (t) => {
    counts[kindOf(t)]++;
    const after = shanten(counts, p.melds.length);
    counts[kindOf(t)]--;
    return after < sh;
  };
}

// 把她下一张换成符合条件的牌
function bring(g: Game, rinshan: boolean, pred: (t: TileId) => boolean): boolean {
  const w = g.wall;
  return rinshan ? pred(w.rinshan[0]) || w.bringToRinshan(pred, g.rng) : pred(w.live[0]) || w.bringToLive(0, pred, g.rng);
}

// 和了牌：有役的优先（先放进手里试一下），换不出来再随便一张能和的
function bringWin(g: Game, seat: number, rinshan: boolean): boolean {
  const p = g.players[seat];
  const waits = g.waits(seat);
  if (!waits.length || !g.canWin(seat)) return false;
  const wins = (t: TileId) => {
    if (!waits.includes(kindOf(t))) return false;
    p.hand.push(t);
    const prev = g.rinshanDraw;
    g.rinshanDraw = rinshan;
    const ok = !!g.winResult(seat, t, true, g.wall.remaining === 1 && !rinshan);
    g.rinshanDraw = prev;
    p.hand.pop();
    return ok;
  };
  const any = (t: TileId) => waits.includes(kindOf(t));
  // 牌山里没有了就从王牌里找（岭上牌、还没翻的里宝牌指示牌）
  return bring(g, rinshan, wins) || bring(g, rinshan, any) || g.wall.bringFromDead(rinshan, any, g.rng);
}

// 加速驱动：她能摸到的最后一张（从 drawer 摸的 live[0] 起数，假设没人鸣牌）留一张和了牌，锁住
function keepLast(g: Game, seat: number, drawer: number): void {
  const st = stateOf(g, seat);
  const w = g.wall;
  const waits = g.waits(seat);
  if (!waits.length) return;
  let k = -1;
  for (let i = w.live.length - 1; i >= 0; i--) {
    if ((drawer + i) % 4 === seat) {
      k = i;
      break;
    }
  }
  if (st.last !== undefined) {
    if (k >= 0 && w.live[k] === st.last && waits.includes(kindOf(st.last))) return;
    w.locked.delete(st.last, 'awai');
    st.last = undefined;
  }
  if (k > 0 && w.bringToLive(k, (t) => waits.includes(kindOf(t)), g.rng)) {
    st.last = w.live[k];
    w.locked.add(st.last, 'awai');
  }
}

// ---------- 主动技能 ----------

// 这一局现在能不能按 id
export function awaiCanUse(g: Game, seat: number, id: AwaiSkillId): boolean {
  const k = skillOf(id);
  if (!k || !g.active(seat) || (g.phase !== 'turn' && g.phase !== 'calls')) return false;
  if (on(g, seat, id) || awaiEnergy(g, seat) < k.cost) return false;
  const p = g.players[seat];
  // 星符汇聚：还没打出第一张牌；只在轮到她自己时按（刚摸完第一张，或者电脑在摸牌前）。
  // 按下时可能要挪牌山里的牌（天听的局现留字牌），别人在考虑鸣不鸣、和不和的时候不让按
  if (id === 'stars') return p.discards.length === 0 && p.melds.length === 0 && ((g.phase === 'turn' && g.turn === seat && p.drawn !== null) || g.drawing?.seat === seat);
  if (id === 'wave' || id === 'accel') return tenpaiNow(g, seat);
  return true;
}

// 技能栏里这一颗星现在什么样（和 awaiCanUse 对得上：ready 就是能按）。
// on：这一局已经发动；ready：现在能按；poor：星空能量不够；wait：现在按不了。why 是几个字的原因（画成一个小标签；能按、不在牌局里时是空的）
function starState(g: Game, seat: number, id: AwaiSkillId): { state: 'on' | 'ready' | 'poor' | 'wait'; why: string } {
  if (on(g, seat, id)) return { state: 'on', why: '已发动' };
  if (awaiEnergy(g, seat) < skillOf(id)!.cost) return { state: 'poor', why: '能量不够' };
  if (awaiCanUse(g, seat, id)) return { state: 'ready', why: '' };
  if (g.phase !== 'turn' && g.phase !== 'calls') return { state: 'wait', why: '' };
  const p = g.players[seat];
  if (id === 'stars') return { state: 'wait', why: p.discards.length > 0 || p.melds.length > 0 ? '过了时机' : '等你摸牌' };
  if (id === 'wave' || id === 'accel') return { state: 'wait', why: '还没听牌' };
  return { state: 'wait', why: '' };
}

// 平行宇宙：没锁住的牌山重新洗过，别人锁的牌解开；别人累计的标记清空
function parallel(g: Game, seat: number): void {
  const w = g.wall;
  for (const t of [...w.locked]) for (const o of w.locked.ownersOf(t)) if (o !== 'awai') w.locked.delete(t, o);
  const idx = w.live.map((_, i) => i).filter((i) => !w.locked.has(w.live[i]));
  const tiles = g.rng.shuffle(idx.map((i) => w.live[i]));
  idx.forEach((i, j) => (w.live[i] = tiles[j]));
  for (let s = 0; s < 4; s++) if (s !== seat) g.abilities[s]?.resetMarks?.(g, s);
}

function use(g: Game, seat: number, id: AwaiSkillId): void {
  const st = stateOf(g, seat);
  const gs = gameStateOf(g, seat);
  gs.energy! -= skillOf(id)!.cost;
  st.used = [...(st.used ?? []), id];
  if (id === 'stars') {
    dropCorner(g, seat);
    // 配牌时留过（字牌手、玩家的淡天听的局）的话这里只补还缺的；没留过的现在留（牌山、王牌里还找得到的）
    reserveStars(g, seat, g.players[seat].hand, false);
    // 重做版：这一次凑不凑得成现在就定。凑不成的话还能摸到几张字牌：至少 1 张，最多摸到还差 2 张
    if (!awaiClassic(g, seat) && AWAI.starsFate < 1 && !g.rng.chance(AWAI.starsFate)) st.starLeft = 1 + g.rng.int(Math.max(1, starShort(g.players[seat].hand) - 2));
    if (AWAI.starsBurst > 0 && st.starLeft === undefined) swapStars(g, seat, AWAI.starsBurst, 2);
  }
  if (id === 'decohere') st.decohere = true;
  if (id === 'parallel') parallel(g, seat);
  g.emit({ type: 'ability', seat, ability: 'awai', text: skillOf(id)!.name });
}

function behind(g: Game, seat: number): number {
  return Math.max(...g.players.filter((p) => p.seat !== seat).map((p) => p.score)) - g.players[seat].score;
}

// 桌上有强的控场能力（3 费以上、会动别人的牌或者封住别人）
function strongControl(g: Game, seat: number): boolean {
  return [0, 1, 2, 3].some((o) => {
    const a = g.active(o);
    return o !== seat && !!a && !a.absolute && seatCost(g, o) >= 3 && !!(a.beforeAnyDraw || a.dealRules || a.forbidsWin || a.seals);
  });
}

// 别人累计的标记涨得很危险：照的连续和了 3 层以上、漫在爆发
function marksDanger(g: Game, seat: number): boolean {
  return [0, 1, 2, 3].some((o) => {
    if (o === seat || !g.active(o)) return false;
    const id = g.abilities[o]!.id;
    if (id === 'teru') return teruLadder(g, o).level >= 3;
    if (id === 'suzu') return suzuBurst(g, o) === 'full';
    return false;
  });
}

// 电脑的淡：自己摸牌前决定按什么
function aiPress(g: Game, seat: number): void {
  if (!AWAI.aiSkills) return;
  const p = g.players[seat];
  const try_ = (id: AwaiSkillId) => awaiCanUse(g, seat, id) && (use(g, seat, id), true);
  if (marksDanger(g, seat)) try_('parallel');
  if (stateOf(g, seat).starDeal && p.discards.length === 0) try_('stars');
  if (behind(g, seat) > 0 && strongControl(g, seat) && !on(g, seat, 'source')) try_('domain');
  if (!tenpaiNow(g, seat) && !on(g, seat, 'domain') && strongControl(g, seat) && awaiEnergy(g, seat) >= 4) try_('source');
  const threat = g.players.some((q) => q.seat !== seat && q.riichi && g.seesRiichi(q.seat, seat));
  // 连招只算跳满时：刚开转角暗杠（岭上不开花）、杠完等下一张自摸（本来就是和了牌）都不用退相干
  const st = stateOf(g, seat);
  const combo = capped(g, seat) && (awaiCornerKan(g, seat) || (!!st.kanned && st.kanKind !== undefined));
  if (g.waits(seat).length && awaiWaitingForCorner(g, seat) === null && !combo && !st.decohere && (threat || g.wall.remaining < 30)) try_('decohere');
}

// ---------- 能力 ----------

export const awaiAbility: Ability = {
  id: 'awai',
  name: '星空',
  description: `星空能量开局 ${AWAI.energyStart[0]}–${AWAI.energyStart[1]} 点（随机一个整数，技能栏里一点是一颗星），${AWAI.regen ? `每局回复 ${AWAI.regen} 点` : '用掉不回复'}。被动：时间迟滞（别人配牌 5–6 向听，挡得住或会支配牌山的人减弱）、命运支配（天听但永远不天和；双立直的话在第 2 个转角前暗杠，杠里四张都是里宝牌，下一张自摸；有人鸣牌错开了，只要转角前最后 ${AWAI.cornerWindow} 张里还轮得到她摸，第四张就跟过去）。这一套连招只算跳满（闲家 12000、庄家 18000），初版不限。主动（每样一局一次）：退相干 1、引力波 1、加速驱动 1、巨引力源 1（罩住每边牌山中间 7 墩）、高维领域 2、星符汇聚 3（打出第一张牌前按，之后摸牌凑大七星，约一半的时候摸到中途星符消散；少数局配牌偏字牌，字牌越多越快）、平行宇宙 5。`,
  priority: PRIORITY.awai,

  // 时间迟滞定规矩：另外三家的配牌至少 5–6 向听（减弱的人 3 向听）
  dealRules(g, seat) {
    gameStateOf(g, seat);
    const s = stateOf(g, seat);
    s.goals = {};
    for (let o = 0; o < 4; o++) {
      if (o === seat) continue;
      s.goals[o] = g.active(o)?.lagShanten ?? (shielded(g, o) ? AWAI.slowShantenWeak : AWAI.slowShanten + (g.rng.chance(0.5) ? 1 : 0));
    }
    return [0, 1, 2, 3]
      .filter((o) => o !== seat)
      .map((o) => ({ seat, ability: 'awai', text: '时间迟滞', target: o, bad: (hand: TileId[]) => Math.max(0, s.goals![o] - shanten(toCounts(hand))) }));
  },

  // 能量条和七个主动技能
  skill(g, seat) {
    const s = stateOf(g, seat);
    const p = g.players[seat];
    const lines: string[] = [];
    if (s.starDeal && !s.riichiChecked && !on(g, seat, 'stars')) lines.push(`字牌手：打出第一张牌前发动星符汇聚的话，大七星还差 ${starShort(p.hand)} 张`);
    else if (s.tenpaiDeal && !s.riichiChecked && !on(g, seat, 'stars')) lines.push('天听：第一张就立直（双立直）会在第 2 个转角暗杠、下一张自摸');
    else if (awaiWaitingForCorner(g, seat) !== null) lines.push(`等第 2 个转角暗杠：${kindLabel(s.kanKind!)}`);
    if (awaiStarPlan(g, seat)) {
      const need = [...starNeed(g, seat)];
      lines.push(need.length ? `大七星还差：${need.map(kindLabel).join(' ')}` : '大七星凑齐了');
    } else if (s.starOff) lines.push('星符消散了：这一局凑不成大七星');
    // 只是说“这个技能开着”的几句：星空的技能栏里那颗星已经亮着，不用再写一遍（sky.notes 里不放）
    const lit: string[] = [];
    if (on(g, seat, 'domain')) lit.push('高维领域展开中');
    if (on(g, seat, 'source')) lit.push('巨引力源罩住了每边牌山中间的几墩');
    if (on(g, seat, 'accel')) lit.push('加速驱动中');
    if (s.decohere) lines.push('退相干：下一次摸牌');
    if (on(g, seat, 'wave')) {
      const n = awaiWaveTiles(g, seat).size;
      const draws = waveDraws(g, seat);
      lines.push(`引力波：牌山里还有 ${n} 张和了牌${draws.length ? `，你接下来第 ${draws.slice(0, 4).join('、')} 次摸牌会摸到` : '，轮到你摸的位置一张都没有'}`);
    }
    const playing = g.phase === 'turn' || g.phase === 'calls';
    // 按费用从低到高排（费用一样的照 AWAI_SKILLS 里的先后）；按钮上不写费用
    const stars = [...AWAI_SKILLS].sort((a, b) => a.cost - b.cost).map((k) => ({ id: k.id, name: k.name, cost: k.cost, tip: k.short, ...starState(g, seat, k.id) }));
    const choices = stars.map((k) => ({ id: k.id, label: k.name, enabled: k.state === 'ready' }));
    const idle = p.riichi ? '立直中' : '技能每样一局一次';
    const all = [...lines, ...lit];
    const note = all.length ? all.join('；') : idle;
    const energy = awaiEnergy(g, seat);
    return {
      label: '星空',
      note,
      enabled: playing,
      meter: { value: energy, max: AWAI.energyMax },
      active: (s.used?.length ?? 0) > 0,
      choices,
      sky: { energy, max: AWAI.energyMax, stars, notes: lines.length ? lines : [idle] },
    };
  },

  pressSkill(g, seat, choice) {
    const id = choice as AwaiSkillId;
    if (!awaiCanUse(g, seat, id)) return;
    use(g, seat, id);
  },

  // 高维领域：整局；巨引力源：只管摸到引力圆里的那几张
  quells(g, seat) {
    return on(g, seat, 'domain') || (on(g, seat, 'source') && sourceCovers(g));
  },

  badge(g, seat) {
    const names = (stateOf(g, seat).used ?? []).filter((id) => id === 'domain' || id === 'source' || id === 'stars').map((id) => skillOf(id)!.name);
    return names.length ? names.join('·') : null;
  },

  insight(g, seat) {
    const s = stateOf(g, seat);
    const used = (s.used ?? []).map((id) => skillOf(id)!.name);
    const out = [`星空能量 ${awaiEnergy(g, seat)}/${AWAI.energyMax}`, used.length ? `这一局：${used.join('、')}` : '这一局还没按主动技能'];
    if (awaiWaitingForCorner(g, seat) !== null) out.push(`等转角暗杠：${kindLabel(s.kanKind!)}`);
    return out;
  },

  beforeDeal(g, seat) {
    const w = g.wall;
    const s = stateOf(g, seat);
    const mine = g.dealIndices(seat);
    const mineSet = new Set(mine);
    const others = g.dealRules.filter((r) => r.target === seat && r.seat !== seat);
    // 星符汇聚的字牌手：四到七种字牌（电脑的淡：七种），大七星还缺的各在牌山后面留一张。凑不成就照常发天听
    if (wantsStarDeal(g, seat)) {
      const fits = (t: TileId) => others.every((r) => r.bad([t]) === 0);
      const full = !g.manual[seat];
      const want = dealStars(g, mine, fits, full) ?? g.dealFallback(seat, () => dealStars(g, mine, fits, full));
      if (want) {
        s.starDeal = true;
        g.addDealRule({
          seat,
          ability: 'awai',
          text: '字牌手',
          target: seat,
          bad: (hand) => {
            const c = toCounts([...hand]);
            return HONORS.reduce((n, k) => n + Math.max(0, want[k] - c[k]), 0);
          },
        });
        reserveStars(g, seat, mine.map((i) => w.live[i]), true);
      }
    }
    // 命运支配：双立直的配牌。先找一手满足别人规矩的（规矩只看牌种，所以拿每种牌里的一张代表来算）
    // 只数单拿一张也不违反别人规矩的牌（比如玄在场时赤五不算：同种的普通牌够了才行）
    const avail = toCounts(w.live.filter((t) => others.every((r) => r.bad([t]) === 0)));
    const fitsOthers = (kinds: Kind[]) => others.every((r) => r.bad(kinds.map((k) => k * 4 + 1)) === 0);
    // 重做版：先找一手不带别的役的（连招只算跳满）；找不到再照初版的找法
    const cap = capped(g, seat);
    const plainAvail = toCounts(w.live.filter((t) => !isRed(t) && others.every((r) => r.bad([t]) === 0)));
    let plan = s.starDeal || !cap ? null : planHand(plainAvail, g.rng, fitsOthers, (hand, kan, waits) => bareHand(g, seat, hand, kan, waits));
    if (!plan && !s.starDeal) plan = planHand(avail, g.rng, fitsOthers);
    // 无解时降级：不顾比她后动的人的规矩，换牌也一样
    if (!plan && !s.starDeal) plan = planHand(toCounts(w.live), g.rng, () => true);
    if (plan) {
      const placed = placeHand(g, mine, plan.kinds) || g.dealFallback(seat, () => placeHand(g, mine, plan!.kinds));
      if (placed) {
        s.tenpaiDeal = true;
        s.kanKind = plan.kan;
        // 连招只算跳满：手里的赤宝牌换成同种的普通牌
        if (cap) {
          for (const i of mine) {
            const k = kindOf(w.live[i]);
            const same = (t: TileId) => kindOf(t) === k && !isRed(t);
            if (isRed(w.live[i]) && !w.bringToLive(i, same, g.rng, (j) => j >= 52)) w.bringToLive(i, same, g.rng, (j) => !mineSet.has(j));
          }
        }
        const want = [...plan.kinds].sort((a, b) => a - b).join();
        g.addDealRule({ seat, ability: 'awai', text: '天听配牌', target: seat, bad: (hand) => ([...hand].map(kindOf).sort((a, b) => a - b).join() === want ? 0 : 1) });
        // 第四张放在第 2 个转角前她摸的位置，锁住
        const at = cornerSlot(g, seat, cap ? 1 : 0);
        const slot = at?.slot ?? null;
        const kan = plan.kan;
        const isKan = (t: TileId) => kindOf(t) === kan;
        if (slot !== null && (w.bringToLive(slot, isKan, g.rng, (j) => j >= 52) || w.bringToLive(slot, isKan, g.rng, (j) => !mineSet.has(j)))) {
          s.corner = w.live[slot];
          s.cornerAt = at!.corner;
          w.locked.add(s.corner, 'awai');
          // 连招只算跳满：杠完她下一张摸的位置（转角后面第 4 张）先放一张不带赤的和了牌锁住，到时候不用现找
          const hand = toCounts(plan.kinds.map((k) => k * 4));
          const waits = waitingKinds(hand, 0);
          if (cap && w.bringToLive(slot + 4, (t) => waits.includes(kindOf(t)) && !isRed(t), g.rng, (j) => j >= 52 && j !== slot)) {
            s.winKeep = w.live[slot + 4];
            w.locked.add(s.winKeep, 'awai');
          }
        }
        // 杠里要用的指示牌先藏在后面的里宝牌里：开局时牌山里一定还有，等到转角时可能早被摸光了
        // 连招只算跳满时找得更宽：发完牌以后的牌山里没有，就从别人的配牌位置、没翻的宝牌指示牌里拿
        for (const i of [1, 2]) {
          if (!kanUraIndicator(g, i, kan, false, (j) => j >= 52) && cap) kanUraIndicator(g, i, kan, true, (j) => !mineSet.has(j));
        }
      }
    }
    // 时间迟滞：把别人配牌里有用的牌换成没用的，换到发完牌以后的牌山里。别人的规矩（比如霞绝掉的花色）不能变差；
    // 这样打不到时降级，不顾比她后动的人的规矩
    for (let o = 0; o < 4; o++) {
      if (o === seat) continue;
      const goal = s.goals?.[o] ?? AWAI.slowShanten;
      if (!worsen(g, seat, o, goal)) g.dealFallback(seat, () => worsen(g, seat, o, goal));
    }
    // 留字牌：放在时间迟滞后面。从别人的配牌位置换字牌时，换完还得压在时间迟滞定的向听上
    if (AWAI.starsHold && s.tenpaiDeal && !s.starDeal && !awaiClassic(g, seat) && g.manual[seat] && awaiEnergy(g, seat) >= skillOf('stars')!.cost) {
      reserveStars(g, seat, mine.map((i) => w.live[i]), true, true);
    }
  },

  noTenhou(g, seat) {
    return !!stateOf(g, seat).tenpaiDeal;
  },

  onRoundStart(g, seat) {
    g.emit({ type: 'ability', seat, ability: 'awai', text: '时间迟滞' });
    if (stateOf(g, seat).tenpaiDeal) g.emit({ type: 'ability', seat, ability: 'awai', text: '天听' });
    if (stateOf(g, seat).starDeal) g.emit({ type: 'ability', seat, ability: 'awai', text: '字牌手' });
  },

  // 别人摸牌：加速驱动让他们摸进她的铳牌；高维领域让他们摸不到进张
  beforeAnyDraw(g, seat, drawer, rinshan) {
    // 转角暗杠：摸牌顺序被错开了的话第四张跟着她走（岭上牌摸完、打出去以后是下家摸 live[0]）
    followCorner(g, seat, rinshan ? (drawer + 1) % 4 : drawer);
    if (drawer !== seat && !rinshan) guardStars(g, seat);
    const accel = on(g, seat, 'accel') && g.waits(seat).length > 0 && g.canWin(seat);
    if (accel && !rinshan) keepLast(g, seat, drawer);
    if (drawer === seat) {
      // 命运支配：第一张不给天和（不坐庄时是地和）。定成规矩，后面对账换牌时也不会换来和了牌
      const p = g.players[seat];
      if (!rinshan && stateOf(g, seat).tenpaiDeal && g.noCallsYet && p.discards.length === 0) {
        const waits = g.waits(seat);
        // 连招只算跳满：这一张还得是闲牌，不是赤宝牌
        const idle = capped(g, seat) && stateOf(g, seat).kanKind !== undefined ? idleDraws(g, toCounts(p.hand)) : null;
        if (waits.length) return { seat, ability: 'awai', text: '命运支配', deny: (t: TileId) => waits.includes(kindOf(t)) || (!!idle && (isRed(t) || !idle[kindOf(t)])) };
      }
      // 连招只算跳满：转角暗杠的岭上牌不是和了牌（不开花），下一张才自摸
      if (rinshan && capped(g, seat) && awaiCornerKan(g, seat)) {
        const waits = g.waits(seat);
        if (waits.length) return { seat, ability: 'awai', text: '命运支配', deny: (t: TileId) => waits.includes(kindOf(t)) };
      }
      // 双立直以后、转角暗杠之前不提前和：也定成规矩。以前只在她自己摸牌前换一下，
      // 别人的规矩（霞的绝一门、爽的云之类）对账换牌时会把和了牌又换回来，她就在转角之前自摸了。
      // 按了退相干（听牌时必定自摸）的那一次不管
      if (awaiWaitingForCorner(g, seat) !== null && !stateOf(g, seat).decohere) {
        const waits = g.waits(seat);
        if (waits.length) return { seat, ability: 'awai', text: '命运支配', deny: (t: TileId) => waits.includes(kindOf(t)) };
      }
      return;
    }
    if (accel) {
      const waits = g.waits(seat);
      return { seat, ability: 'awai', text: '加速驱动', deny: (t: TileId) => !waits.includes(kindOf(t)) };
    }
    if (on(g, seat, 'domain') && g.rng.chance(AWAI.domainSlow)) return { seat, ability: 'awai', text: '高维领域', deny: useful(g, drawer) };
    if (AWAI.starsSlow > 0 && awaiStarPlan(g, seat) && stateOf(g, seat).starLeft === undefined && g.rng.chance(AWAI.starsSlow)) return { seat, ability: 'awai', text: '星符汇聚', deny: useful(g, drawer) };
  },

  beforeDraw(g, seat, rinshan) {
    const s = stateOf(g, seat);
    if (!g.manual[seat]) aiPress(g, seat);
    const waits = g.waits(seat);
    const cap = capped(g, seat);
    // 连招只算跳满：转角暗杠的岭上牌不是和了牌（规矩在 beforeAnyDraw 里定了），退相干留到下一张
    if (cap && rinshan && awaiCornerKan(g, seat)) return;
    // 杠完下一张就是和了牌：挑不是赤宝牌、不是宝牌的
    if (cap && !rinshan && s.kanned && s.kanKind !== undefined && waits.length) {
      const dora = new Set(g.wall.doraIndicators.slice(0, g.wall.doraRevealed).map((t) => doraFromIndicator(kindOf(t))));
      const win = (t: TileId) => waits.includes(kindOf(t));
      // 开局留的那一张还在牌山里就拿它（没人鸣牌的话它本来就在这个位置）
      const keep = s.winKeep;
      if (keep !== undefined) {
        g.wall.locked.delete(keep, 'awai');
        s.winKeep = undefined;
      }
      if ((keep !== undefined && win(keep) && g.wall.bringToLive(0, (t) => t === keep, g.rng)) || g.wall.bringToLive(0, (t) => win(t) && !isRed(t) && !dora.has(kindOf(t)), g.rng) || g.wall.bringToLive(0, win, g.rng)) {
        s.kanKind = undefined;
        g.emit({ type: 'ability', seat, ability: 'awai', text: '杠里' });
        return;
      }
    }
    // 退相干：下一次摸牌必定进张，听牌时必定自摸
    if (s.decohere) {
      s.decohere = false;
      // 在做大七星：进张就是还缺的字牌（留在牌山里锁着的那几张，bringWin 换不动）
      const stars = awaiStarPlan(g, seat) ? starNeed(g, seat) : null;
      const ok = stars?.size ? drawStar(g, seat, rinshan, stars) : waits.length ? bringWin(g, seat, rinshan) : bring(g, rinshan, useful(g, seat));
      if (ok) g.emit({ type: 'ability', seat, ability: 'awai', text: waits.length ? '退相干·自摸' : '退相干' });
      return;
    }
    // 星符汇聚：摸还没凑成对子的字牌（听牌了也是：最后一张摸来就是大七星自摸）
    if (awaiStarPlan(g, seat)) {
      const need = starNeed(g, seat);
      if (need.size && s.starLeft !== undefined && s.starLeft <= 0) {
        // 这一局凑不成：星符消散，留着的字牌解锁，从这一张起照常摸牌
        s.starOff = true;
        releaseStars(g, seat);
        g.emit({ type: 'ability', seat, ability: 'awai', text: '星符消散' });
      } else if (need.size) {
        if (AWAI.starsSwap > 0 && s.starLeft === undefined) swapStars(g, seat, AWAI.starsSwap, 0);
        const left = starNeed(g, seat);
        if (drawStar(g, seat, rinshan, left.size ? left : need) && s.starLeft !== undefined) s.starLeft--;
        return;
      }
    } else if (s.starKeep?.length && on(g, seat, 'stars')) releaseStars(g, seat);
    // 巨引力源：摸到引力圆里的牌、没听牌时必定是进张
    if (on(g, seat, 'source') && waits.length === 0 && sourceCovers(g)) {
      bring(g, rinshan, useful(g, seat));
      return;
    }
    if (rinshan || s.kanKind === undefined || waits.length === 0) return;
    if (s.kanned) {
      // 杠完下一张就是和了牌
      if (g.wall.bringToLive(0, (t) => waits.includes(kindOf(t)), g.rng)) {
        s.kanKind = undefined;
        g.emit({ type: 'ability', seat, ability: 'awai', text: '杠里' });
      }
      return;
    }
    // 转角之前不提前和
    if (awaiWaitingForCorner(g, seat) !== null) g.wall.bringToLive(0, (t) => !waits.includes(kindOf(t)), g.rng);
  },

  afterDraw(g, seat) {
    const s = stateOf(g, seat);
    if (!g.rinshanDraw || s.kanned || s.kanKind === undefined) return;
    const m = g.players[seat].melds.at(-1);
    if (m?.type !== 'ankan' || kindOf(m.tiles[0]) !== s.kanKind) return;
    s.kanned = true;
    // 杠以后翻的那张宝牌下面的里宝牌，指向她杠的牌
    const kan = s.kanKind;
    s.kanUra = g.wall.doraRevealed - 1;
    kanUraIndicator(g, s.kanUra, kan, capped(g, seat));
  },

  // 连招只算跳满：里宝牌只有杠里那一张指向她的牌（杠的四张），别的都避开
  claimUra(g, seat, winTile) {
    if (!capped(g, seat) || !awaiKanUraHit(g, seat)) return;
    const s = stateOf(g, seat);
    const w = g.wall;
    const p = g.players[seat];
    const kan = p.melds.find((m) => m.type === 'ankan')!;
    const mine = toCounts([...p.hand, ...p.melds.flatMap((m) => m.tiles), ...(winTile !== undefined ? [winTile] : [])]);
    for (let i = 0; i < w.doraRevealed; i++) {
      if (i === s.kanUra) kanUraIndicator(g, i, kindOf(kan.tiles[0]), true);
      // 和牌时这一局已经打完：牌山快摸光（转角暗杠被鸣牌错开、挪到很后面）时也从没翻的宝牌指示牌、岭上牌里换
      else steerAway(w.uraIndicators[i], mine, null, (pred) => w.bringToUra(i, pred, g.rng, undefined, true));
    }
  },

  // 别人碰、吃、明杠：摸牌顺序错开了，第四张马上跟过去（不等到下一次摸牌，牌桌上的星空也就不会闪一下「轮不到她」）
  onCall(g, seat, caller, call) {
    if (caller === seat || (call !== '碰' && call !== '吃' && call !== '杠')) return;
    if (g.quelled(seat) || g.damped(seat) || (g.fieldVoid() && !g.isAbsolute(seat))) return;
    followCorner(g, seat, (caller + 1) % 4);
  },

  // 第一张打出去：不是双立直就不留转角暗杠
  afterDiscard(g, seat) {
    const s = stateOf(g, seat);
    if (s.riichiChecked) return;
    s.riichiChecked = true;
    const p = g.players[seat];
    if (p.riichiPending && p.doubleRiichi) s.dbl = true;
    else dropCorner(g, seat);
    // 字牌手没按星符汇聚：留着的字牌解锁
    if (!on(g, seat, 'stars')) releaseStars(g, seat);
  },
};
