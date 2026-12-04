import type { AiStyle } from '../abilities/characters';
import { awaiStarPlan, awaiStarsExtra, awaiWaitingForCorner } from '../abilities/awai';
import { dangerKinds, readOthers } from '../abilities/hiroe';
import { shiromiRipple } from '../abilities/shiromi';
import { angelDanger, nodokaAngel } from '../abilities/nodoka';
import { momoStealthNext } from '../abilities/momo';
import { ryuukaMugoku, ryuukaSensesTenpai } from '../abilities/ryuuka';
import { SERA, seraYakuhai } from '../abilities/sera';
import { aimHit, sumireAimedAt, sumireRead, sumireTarget } from '../abilities/sumire';
import { forecastIppatsu, forecastNextDraw, forecastOthersWin, forecastShift } from './forecast';
import { TOKI } from '../abilities/toki';
import { pillowAction } from './pillow';
import { kasumiSuit } from '../abilities/kasumi';
import { KOROMO, KOROMO_READERS, koromoDisruptor, koromoHaiteiOn, koromoHaiteiReach, koromoHaiteiReady, koromoRouteOn, koromoRouteSet } from '../abilities/koromo';
import { mihokoEyeOpen, mihokoLikelySafe, mihokoSafeKinds } from '../abilities/mihoko';
import { akoDistance, akoSense } from '../abilities/ako';
import { satohaCutsDealer, satohaDistance, satohaScouts } from '../abilities/satoha';
import { MYEONGHWA, myeonghwaComing, myeonghwaGrowing, myeonghwaSinging, myeonghwaWinds, myeonghwaYaku } from '../abilities/myeonghwa';
import { meganDark, meganDuelTarget, meganSenses } from '../abilities/megan';
import { yukikoLeftActive, yukikoRonOk } from '../abilities/yukiko';
import { USUZAN_AI, wonThisGame } from './usuzan';
import { seikoFish } from '../abilities/seiko';
import { warmKind } from '../abilities/yu';
import { yuukiActive } from '../abilities/yuuki';
import { makoDanger, makoSuit } from '../abilities/mako';
import { KYOUKO, kyoukoTargets } from '../abilities/kyouko';
import { takamiHarvest, takamiSeeds } from '../abilities/takami';
import { NELLY, NELLY_WAVE, nellyBig, nellyBigDiscard, nellyBigReady, nellyDrawsLeft, nellyDrawsToWin, nellyLuck, nellyRecipePlan, nellyRemade, nellyDue, nellyFlush, nellyLiveWaits, nellySealedWaits, nellySenses, nellySensesTenpai, nellySuit, nellyTarget, nellyTier, nellyTurn } from '../abilities/nelly';
import { sawayaActive, sawayaFocus } from '../abilities/sawaya';
import { harvestShanten, komakiActiveGod, komakiHarvestSuit } from '../abilities/komaki';
import { toyoneLurks, toyoneMode } from '../abilities/toyone';
import { TERU, teruAccepts, teruBuild, teruCheapNext, teruDanger, teruFitWall, teruFits, teruLadder, teruMirrored, teruOutlook, teruRaisable, teruReads, teruRising, teruSoftCap, teruThin, teruTier, teruTiltSet, teruUnder, teruWallHas, teruWinValue } from '../abilities/teru';
import { isDoraTile, kuroLost } from '../abilities/kuro';
import { himekoBroken, himekoExtra, himekoKeyAhead, himekoPlan } from '../abilities/himeko';
import { riiBind, riiHoldsShort } from '../abilities/rii';
import { bowlingOf, isPin } from '../abilities/arata';
import { hatsumiNorth, hatsumiOpen, hatsumiSafeWinds, hatsumiWindGoal, hatsumiWindsComing } from '../abilities/hatsumi';
import { JUN } from '../abilities/jun';
import { tokaChisui } from '../abilities/toka';
import { kaoriYakuman } from '../abilities/kaori';
import { hirokoBias, hirokoDisrupt } from '../abilities/hiroko';
import { haruRush } from '../abilities/haru';
import { keiStreaker } from '../abilities/kei';
import { aislinnAiBrush, aislinnExtra, aislinnPlan } from '../abilities/aislinn';
import { SAKI, bloomGap, sakiAwaiFeed, sakiKanAhead, sakiKanOk, sakiLine, sakiLineShanten } from '../abilities/saki';
import { HUIYU, type HuiyuPlan, huiyuCallOk, huiyuMinFanOn, huiyuMissingAfter, huiyuPlan, huiyuWaitFans } from '../abilities/huiyu';
import type { Action, Game } from '../engine/game';
import { evaluateWin, type WinResult } from '../engine/score';
import { kokushiShanten, shanten, standardShanten, waitingKinds } from '../engine/shanten';
import {
  EAST,
  KIND_COUNT,
  NORTH,
  SOUTH,
  WEST,
  Kind,
  TileId,
  doraFromIndicator,
  isDragon,
  isHonor,
  isRed,
  isSimple,
  isWind,
  isYaochu,
  kindOf,
  toCounts,
} from '../engine/tiles';

// 规则型电脑对手：牌效 + 简单防守 + 会用自己的能力

// 涉谷尧深：一种牌种到几张就不再种（收获时是一组刻子）
export const TAKAMI_SEED_FULL = 3;

export function chooseAction(g: Game, seat: number, style: AiStyle): Action {
  // 龙华借着怜的膝枕的那一局：照算好的路线（或者「先见」打法）打，见 pillow.ts
  return pillowAction(g, seat, style) ?? choosePlain(g, seat, style);
}

// 平常的打法（不看膝枕的路线）
export function choosePlain(g: Game, seat: number, style: AiStyle): Action {
  const legal = g.legalActions(seat);
  if (legal.length === 0) throw new Error(`座位 ${seat} 没有可做的操作`);
  if (style.gods) style = komakiStyle(g, seat, style);
  // 智叶的看破：打过两局，对能力者的打法有数了，照浩子的资料本打
  if (style.iai && satohaScouts(g, seat)) style = { ...style, scout: true };
  if (g.phase === 'calls') return chooseCall(g, seat, legal, style);
  // 怜鸣牌错开以后的那一手：照演算好的那张打
  const plan = style.foresightShift ? shiftPlans.get(g) : undefined;
  if (plan) {
    shiftPlans.delete(g);
    const a = plan.key === shiftKey(g, seat, g.players[seat].melds.length) && legal.find((x) => x.type === 'discard' && !x.riichi && x.tile === plan.tile);
    if (a) return a;
  }
  return keepRed(legal, chooseTurn(g, seat, legal, style));
}

// 要打的是赤宝牌、手里还有同一种的普通牌时，打普通的那张（手牌一样，赤宝牌留着多一番）。
// 打牌的候选里赤宝牌和普通牌分开算、打哪张都一样好时按手牌顺序挑，赤宝牌排在前面，会先被打掉
function keepRed(legal: Action[], a: Action): Action {
  if (a.type !== 'discard' || !isRed(a.tile)) return a;
  const plain = legal.find((x) => x.type === 'discard' && !isRed(x.tile) && kindOf(x.tile) === kindOf(a.tile) && !!x.riichi === !!a.riichi);
  return plain ?? a;
}

// 神代小莳：按附身的神换打法
// - 木花咲耶姬：能杠就杠；同样向听时不拆暗刻（杠材）；听牌了手里还有杠材就不弃和
// - 须佐之男：能碰就碰（每碰一次进张更好）
// - 天照：读得出铳牌
// - 稻荷神：向听、进张只按手里最多的那门算，别的花色的搭子先打掉；听的牌里没有那一门就不立直；不鸣牌
// - 建御雷神：立直了才有威压，不鸣牌，听牌就立直
// 另外，听的牌一张不剩时（自己杠掉了、河里打光了）不当听牌，换听
function komakiStyle(g: Game, seat: number, style: AiStyle): AiStyle {
  switch (komakiActiveGod(g, seat)) {
    case 'sakuya':
      return { ...style, kanEager: true };
    case 'susanoo':
      return { ...style, fish: true };
    case 'amaterasu':
      return { ...style, reads: true };
    default:
      return style;
  }
}

// ---------- 可见牌统计 ----------

function visibleCounts(g: Game, seat: number): number[] {
  const c = new Array<number>(KIND_COUNT).fill(0);
  const add = (t: TileId) => c[kindOf(t)]++;
  g.players[seat].hand.forEach(add);
  for (const p of g.players) {
    // 隐身的桃子的牌河、副露看不见
    if (g.stealthed(p.seat, seat)) continue;
    p.discards.forEach((d) => !d.called && add(d.tile));
    p.melds.forEach((m) => m.tiles.forEach(add));
  }
  g.wall.visibleDoraIndicators().forEach(add);
  return c;
}

function ukeire(counts: number[], melds: number, visible: number[]): number {
  const cur = shanten(counts, melds);
  let total = 0;
  for (let k = 0; k < KIND_COUNT; k++) {
    const left = 4 - visible[k];
    if (left <= 0) continue;
    counts[k]++;
    if (shanten(counts, melds) < cur) total += left;
    counts[k]--;
  }
  return total;
}

// 孤张价值：越低越该先打
function tileValue(g: Game, seat: number, k: Kind, counts: number[]): number {
  let v = 0;
  if (isHonor(k)) {
    const yakuhai = isDragon(k) || k === g.seatWind(seat) || k === 27 + g.roundWind;
    v = counts[k] >= 2 ? 4 : yakuhai ? 1 : 0;
  } else {
    const n = k % 9;
    for (const d of [-2, -1, 1, 2]) {
      const m = n + d;
      if (m >= 0 && m <= 8 && counts[k + d] > 0) v += Math.abs(d) === 1 ? 2 : 1;
    }
    if (counts[k] >= 2) v += 3;
    v += isYaochu(k) ? 0 : 1;
  }
  const doraKinds = g.wall.visibleDoraIndicators().map((i) => doraFromIndicator(kindOf(i)));
  if (doraKinds.includes(k)) v += 2;
  return v;
}

// ---------- 防守 ----------

// 诚子：鸣满这么多次、听牌了就必和，不弃和
const SEIKO_SURE = 3;

// 优希：东场坐庄的烂听牌，牌山剩这么多以上才默听等改良
const YUUKI_AI = { waitLate: 30 };

// 团体赛（点数是队伍的点数）：没落后太多就以不放铳为先；落后很多才拼
const TEAM_CHASE = 30000;
function teamCareful(g: Game, seat: number): boolean {
  if (g.format !== 'team') return false;
  const top = Math.max(...g.players.filter((p) => p.seat !== seat).map((p) => p.score));
  return top - g.players[seat].score < TEAM_CHASE;
}

// 照资料本打（浩子；智叶的看破是技术，被封印也照旧）
const scouting = (g: Game, seat: number, style: AiStyle): boolean => !!style.scout && (!!style.iai || !g.isSealed(seat));

// 要防的人：立直的、副露三组以上的（团体赛里小心的时候两组就防）
// 诚子鸣了两次也要防（再鸣一次就必和）；咲开过杠也要防（岭上开花）；憧鸣过牌以后靠距离感看得出谁听牌了
function threats(g: Game, seat: number): number[] {
  // 梅根在暗阁里：看不见牌河和副露，只知道谁立直、谁鸣牌，没法读安全牌，谁也不防，照自己的牌效打
  if (meganDark(g, seat)) return [];
  const melds = teamCareful(g, seat) ? 2 : 3;
  const sense = g.abilities[seat]?.id === 'ako' && akoSense(g, seat);
  // 龙华的无极天：看得出谁听牌了
  const mugoku = g.abilities[seat]?.id === 'ryuuka' && ryuukaMugoku(g, seat);
  const nelly = g.abilities[seat]?.id === 'nelly' && nellySenses(g, seat);
  const iai = g.abilities[seat]?.id === 'satoha';
  // 梅根：自己听牌时看得出谁听牌了（没听牌时和别人一样猜）
  const megan = g.active(seat)?.id === 'megan' && shanten(toCounts(g.players[seat].hand), g.players[seat].melds.length) <= 0 ? meganSenses(g, seat) : null;
  // 照连和起来了：另外三家谁和都是断她的连和，彼此的立直、副露不躲（只防她）
  const rising = teruRising(g, seat);
  return [0, 1, 2, 3].filter((s) => {
    if (s === seat) return false;
    if (rising !== null && s !== rising) return false;
    const p = g.players[s];
    if (g.seesRiichi(s, seat)) return true;
    // 隐身的桃子：立没立直、听没听牌都看不出来，鸣的牌也不当回事
    if (g.stealthed(s, seat)) return false;
    if (sense) return akoDistance(g, s, seat) === 0;
    if (mugoku) return ryuukaSensesTenpai(g, s, seat);
    // 涅莉：手里还有运势就看得出谁听牌了
    if (nelly && !g.isSealed(seat)) return nellySensesTenpai(g, s, seat);
    // 智叶的间合：只防真的听牌的人，不被副露多的空架子吓住（是她的技术，被封印也照旧）
    if (iai) return satohaDistance(g, seat, s) === 0;
    if (megan) return megan.includes(s);
    const id = g.abilities[s]?.id;
    if (g.isSealed(s)) return p.melds.length >= melds;
    return p.melds.length >= melds || (id === 'seiko' && seikoFish(g, s) >= 2) || (id === 'saki' && p.melds.some((m) => m.type.endsWith('kan')));
  });
}

// ---------- 场况 ----------

// 个人赛最后两局领先第二名这么多以上，就以不放铳为先
const LEAD_SAFE = 8000;
function leadCareful(g: Game, seat: number): boolean {
  if (g.format === 'team' || !g.isLastRounds(2)) return false;
  const second = Math.max(...g.players.filter((p) => p.seat !== seat).map((p) => p.score));
  return g.players[seat].score - second >= LEAD_SAFE;
}

// 个人赛最后一局：这手和了对局就结束，名次却一点没往上爬（也不是第一），牌山还有就先不和，等更大的
function allLastHold(g: Game, seat: number, tsumo: boolean): boolean {
  if (g.format === 'team' || !g.isLastRounds(1) || seat === g.dealer || g.wall.remaining <= 4) return false;
  const p = g.players[seat];
  const tile = tsumo ? p.drawn! : g.callKind === 'chankan' ? g.kakanInfo!.tile : g.lastDiscard!.tile;
  const r = g.winResult(seat, tile, tsumo);
  if (!r) return false;
  const after = g.players.map((q) => q.score);
  const bonus = g.honba * 300 + g.riichiSticks * 1000;
  if (tsumo) {
    for (let s = 0; s < 4; s++) {
      if (s === seat) continue;
      const pay = s === g.dealer ? r.tsumoDealerPays : r.tsumoOtherPays;
      after[s] -= pay;
      after[seat] += pay;
    }
  } else {
    const from = g.callKind === 'chankan' ? g.kakanInfo!.seat : g.lastDiscard!.seat;
    after[from] -= r.ron;
    after[seat] += r.ron;
  }
  after[seat] += bonus;
  const rank = (sc: number[]) => sc.filter((v, s) => s !== seat && v > sc[seat]).length;
  const rankAfter = rank(after);
  // 东风战东 4 局：没人到一位必要点数就南入，对局不结束
  if (g.format === 'east' && g.roundWind === 0 && Math.max(...after) < g.rules.target) return false;
  return rankAfter > 0 && rankAfter === rank(g.players.map((q) => q.score));
}

// 衣在海底路线上、海底轮到她：返回衣的座位（别人鸣一手不退向听的牌，把摸牌顺序错开），不是就 null
// scout：浩子这样知道能力者底细的人，每局都会去错开
function koromoHaiteiSeat(g: Game, seat: number, scout = false): number | null {
  const n = g.wall.live.length;
  if (n > 12) return null;
  const k = [0, 1, 2, 3].find((s) => s !== seat && g.abilities[s]?.id === 'koromo' && !g.isSealed(s) && koromoRouteOn(g, s));
  if (k === undefined) return null;
  // 有经验的人每局都会去错开，别人每局只有一定概率想得到
  if (!koromoDisruptor(g, k, seat, scout || KOROMO_READERS.includes(g.abilities[seat]?.id ?? ''))) return null;
  // 衣在海底路线上（看她的头像标记就知道），不鸣的话最后一张归她
  return (g.lastDiscard!.seat + n) % 4 === k ? k : null;
}

// viewer 眼里 threat 的牌河（桃子隐身以后打的牌看不见）
function seenDiscards(g: Game, viewer: number, threat: number) {
  return g.stealthed(threat, viewer) ? [] : g.players[threat].discards;
}

function danger(g: Game, viewer: number, threat: number, k: Kind, visible: number[]): number {
  const p = g.players[threat];
  const river = seenDiscards(g, viewer, threat);
  const discarded = new Set(river.map((d) => kindOf(d.tile)));
  if (discarded.has(k)) return 0;
  // 立直之后别人打过而他没荣和的牌也安全
  if (g.seesRiichi(threat, viewer)) {
    const riichiTime = g.events.findIndex((e) => e.type === 'discard' && e.seat === threat && e.riichi);
    const after = g.events
      .slice(riichiTime + 1)
      .filter((e) => e.type === 'discard')
      .map((e) => (e.type === 'discard' ? kindOf(e.tile) : -1));
    if (after.includes(k)) return 0;
  }
  // 字牌：见得越多越安全（只剩单骑、双碰能和）
  if (isHonor(k)) return visible[k] >= 3 ? 1 : visible[k] === 2 ? 2 : visible[k] === 1 ? 4 : 5;
  const n = k % 9;
  const suji = (d: number) => n + d >= 0 && n + d <= 8 && discarded.has(k + d);
  const lowSafe = n < 3 || suji(-3);
  const highSafe = n > 5 || suji(3);
  const base = lowSafe && highSafe ? (n === 0 || n === 8 ? 2 : 4) : n === 0 || n === 8 ? 6 : n === 1 || n === 7 ? 8 : 10;
  // 染手：打了好几张牌、一张这门花色都没打过，这门花色的牌都危险（涅莉宣言局的清一色就是这样）
  const suit = Math.floor(k / 9);
  const shown = river.length + p.melds.length * 3;
  const offSuit = river.every((d) => kindOf(d.tile) >= 27 || Math.floor(kindOf(d.tile) / 9) !== suit);
  return shown >= 6 && offSuit ? Math.max(base, 9) + 3 : base;
}

// ---------- 自己的回合 ----------

function chooseTurn(g: Game, seat: number, legal: Action[], style: AiStyle): Action {
  const p = g.players[seat];
  const find = (t: Action['type']) => legal.find((a) => a.type === t);

  // 爱丽丝的手绘板：碎了先看要不要用画笔；画着就照画上的牌打，凑齐就自摸，听牌了立直
  aislinnAiBrush(g, seat);
  const sketch = aislinnPlan(g, seat);
  if (sketch) {
    const tsumo = find('tsumo');
    if (tsumo) return tsumo;
    const visible = visibleCounts(g, seat);
    const risk = (t: TileId) => Math.max(0, ...threats(g, seat).map((o) => danger(g, seat, o, kindOf(t), visible)));
    const extra = aislinnExtra(g, seat, sketch).sort((a, b) => risk(a) - risk(b));
    // 只差最后自摸的那张时才立直（不然手牌锁住、凑不齐画上的牌）
    const last = extra.length === 1 && sketch.needed.slice(sketch.step).filter((n) => n).length === 1;
    for (const t of extra) {
      const riichi = last ? legal.find((a) => a.type === 'discard' && a.riichi && a.tile === t) : undefined;
      const plain = legal.find((a) => a.type === 'discard' && !a.riichi && a.tile === t);
      if (riichi || plain) return riichi ?? plain!;
    }
  }

  // 姬子钥匙的那一局：照着那副牌打，凑齐就自摸，先打不要的牌，不立直
  const twin = style.twin ? himekoPlan(g, seat) : null;
  if (twin) {
    const tsumo = find('tsumo');
    if (tsumo) return tsumo;
    // 不要的牌里先打最安全的
    const visible = visibleCounts(g, seat);
    const risk = (t: TileId) => Math.max(0, ...threats(g, seat).map((o) => danger(g, seat, o, kindOf(t), visible)));
    const extra = himekoExtra(g, seat, twin).sort((a, b) => risk(a) - risk(b));
    const out = extra.map((t) => legal.find((a) => a.type === 'discard' && !a.riichi && a.tile === t)).find((a) => a);
    if (out) return out;
  }
  // 姬子（原作的打法）：破碎的钥匙那一局、钥匙记在这一局后面的本场时，能九种九牌就流掉（庄家不变，本场加一）
  if (style.twin && (himekoBroken(g, seat) || himekoKeyAhead(g, seat))) {
    const flow = find('kyuushu');
    if (flow) return flow;
  }

  // 郝慧宇：照番种打（能自摸的都是国标够 8 番的，八番起和由 canWin 把关）
  if (style.gb) {
    const tsumo = find('tsumo');
    if (tsumo) return tsumo;
    const plan = huiyuPlan(g, seat);
    const out = plan ? huiyuDiscard(g, seat, legal, plan, style) : null;
    if (out) return out;
  }

  // 佳织的新手运：役满听牌的局只摸切，能和就和
  if (style.beginner && kaoriYakuman(g, seat)) {
    const tsumo = find('tsumo');
    if (tsumo) return tsumo;
    const out = p.drawn === null ? undefined : legal.find((a) => a.type === 'discard' && !a.riichi && a.tile === p.drawn);
    if (out) return out;
  }

  // 淡的星符汇聚：往大七星做，先打用不上的牌（数牌、字牌第三张），不立直
  if (style.cornerKan && awaiStarPlan(g, seat)) {
    // 只和大七星：差一对时手里的数牌对子会先凑成七对子，别为它停下（牌山快摸完了才收）
    const win = find('tsumo');
    if (win && (g.wall.remaining < 4 || g.winResult(seat, p.drawn!, true)?.yakuman)) return win;
    const visible = visibleCounts(g, seat);
    const risk = (t: TileId) => Math.max(0, ...threats(g, seat).map((o) => danger(g, seat, o, kindOf(t), visible)));
    const extra = awaiStarsExtra(g, seat).sort((a, b) => risk(a) - risk(b));
    const out = extra.map((t) => legal.find((a) => a.type === 'discard' && !a.riichi && a.tile === t)).find((a) => a);
    if (out) return out;
  }

  const tsumo = find('tsumo');
  if (tsumo && !riiHolds(g, seat, true) && !(style.streak && teruWaits(g, seat, true)) && !(style.waves && nellyHolds(g, seat, true)) && !growHolds(g, seat, style, true) && !seraHolds(g, seat, style, true) && !koromoHolds(g, seat, style, true) && !hatsumiHolds(g, seat, style, true) && !allLastHold(g, seat, true)) return tsumo;

  // 白望的迷途之家：这一次发动了就照算出来的打（不立直，反正会自摸）
  if (style.mayoiga) {
    const t = shiromiRipple(g, seat);
    const out = t === null ? undefined : legal.find((a) => a.type === 'discard' && !a.riichi && a.tile === t);
    if (out) return out;
  }

  const kyuushu = find('kyuushu');
  // 涅莉（重做）押了运势的局：三倍满定好了，不流局
  const nellyHand = !!style.waves && nellyRemade(g, seat) && nellyBig(g, seat) && !g.isSealed(seat);
  if (kyuushu && kokushiShanten(toCounts(p.hand)) > 2 && !nellyHand) return kyuushu;

  const counts = toCounts(p.hand);
  const cur = shanten(counts, p.melds.length);
  // 衣自己不开杠：一杠牌山少一张，海底就从她手里错开了。只有海底已经被别人错开、杠这一手正好能把它挪回来时才杠
  const koromoNoKan =
    !!style.haitei && !g.isSealed(seat) && koromoHaiteiOn(g, seat) && !(koromoRouteSet(g, seat) && !koromoRouteOn(g, seat) && g.wall.live.length % 4 === 1);
  for (const a of legal) {
    // 透华治水：自己也不杠。涅莉（重做）押了运势的局立直之前不杠（照定好的那手做，立直以后开杠路线照杠）
    if ((a.type === 'ankan' || a.type === 'kakan') && (tokaChisui(g, seat) || koromoNoKan || (nellyHand && !p.riichi))) continue;
    if (a.type === 'ankan') {
      // 初美：风牌能杠就杠（配牌的暗刻摸到第四张、鸣出东北以后）
      if (style.rinshan) {
        const after = counts.slice();
        after[a.kind] = 0;
        if (sakiKanOk(g, seat, after, p.melds.length + 1)) return a;
        continue;
      }
      if (p.riichi || style.kanEager || (style.winds && isWind(a.kind))) return a;
      const after = counts.slice();
      after[a.kind] = 0;
      if (shanten(after, p.melds.length + 1) <= cur && threats(g, seat).length === 0) return a;
    }
    // 咲也不在立直的人可能荣和这张时加杠（抢杠）
    const chankan = (k: Kind) => threats(g, seat).some((t) => g.seesRiichi(t, seat) && danger(g, seat, t, k, visibleCounts(g, seat)) >= 6);
    if (a.type === 'kakan' && style.rinshan) {
      const after = counts.slice();
      after[kindOf(a.tile)]--;
      if (!chankan(kindOf(a.tile)) && sakiKanOk(g, seat, after, p.melds.length)) return a;
      continue;
    }
    if (a.type === 'kakan' && ((style.kanEager && !chankan(kindOf(a.tile))) || threats(g, seat).length === 0)) {
      const after = counts.slice();
      after[kindOf(a.tile)]--;
      if (shanten(after, p.melds.length) <= cur) return a;
    }
  }

  // 小莳这一局附身的神（醒着、被封印是 null）
  const god = style.gods ? komakiActiveGod(g, seat) : null;
  const discards = legal.filter((a): a is Extract<Action, { type: 'discard' }> => a.type === 'discard');
  // 花田煌：手里的牌打出去全会击飞自己时只剩自摸（或杠）
  if (discards.length === 0) return tsumo ?? legal[0];
  if (p.riichi) return discards[0];

  const visible = visibleCounts(g, seat);
  type Cand = {
    a: Extract<Action, { type: 'discard' }>;
    sh: number;
    sh2: number;
    uke: number;
    val: number;
    risk: number;
    hit: number; // 洋榎：读出来别人和得了这张
    aim: number; // 堇：打这张以后听的是目标多余的孤张（2）、目标多半会打的那一类牌（1）
    fit: number; // 照：打这张以后听的牌和了正好接得上天梯
    reach?: boolean; // 照：打这张以后（听牌，或者再摸一张听牌）有接得上连和的和法
    plan?: number; // 照（打点递增的试验版）：打这张以后和出来怎么样（听牌是 0–3 档，一向听是按进张加权的分）
    trap: number; // 洋榎：听牌时听的是自己打过的牌的筋（引っ掛け）
    gen: number; // 智叶：听牌时听的是立直家的现物（另外两家会当安全牌打出来）
    bad: number; // 久：打这张听的是烂听牌（只等一种牌，还有剩的）
    bowl: number; // 灼：打这张以后听成保龄球型（2 是希腊教堂）
    feed: number; // 浩子：这张是同桌能力者要的牌（漫爆发的六到九、灼的饼子、初美的西南风……）
    std: number; // 咲：打这张以后一般型的向听数
    trip: number; // 咲：打这张会拆掉暗刻（杠材）
    dry: number; // 衣：海底路线上，打这张以后听的牌牌山里已经没有了（海底变不成她的和了牌）
    real: number; // 明华：不算要来的场风时的向听（算上它一样快时，先挑现在就快的）
  };
  // 被爽的蛇神威封印时读不了牌
  const sealed = g.isSealed(seat);
  // 读得出别人听什么：洋榎、照魔镜看过以后的照、睁开右眼的电脑美穗子（玩家操作的美穗子只看得到花色）
  const eyeReads = style.eye && mihokoEyeOpen(g, seat) && !g.manual[seat];
  // 真子只读得出没有能力的人
  // 天使和只读得出 8000 点以上的铳牌
  const angel = style.angel && nodokaAngel(g, seat);
  // 龙华的无极天：读得出别人听什么
  const mugoku = style.mugoku && ryuukaMugoku(g, seat);
  // 无极天读得准：哪张打出去会被谁荣和她都知道，不放铳的牌对她就是安全牌（不照一般人那样按筋、壁估），
  // 有人立直、听牌也不弃和拆手牌，照样挑不放铳的牌往前打（见下面的 riskOf 和弃和那一段）
  const mugokuRead = mugoku && !sealed;
  // 怜的一巡先见：看得到这一巡谁会荣和她打的牌（振听、没役的不算）。玩家操作的怜托管时不替玩家读
  const tokiRead = !sealed && style.foresightRead && !g.manual[seat] && foresees(g, seat);
  const reader = !sealed && (style.reads || style.memory || eyeReads || (style.mirror && teruMirrored(g, seat)) || angel || mugoku || tokiRead);
  // 照魔镜只读得出立直的人听什么
  const mirrorOnly = style.mirror && !(style.reads || style.memory || eyeReads || angel || mugoku);
  const readDanger = !reader
    ? null
    : style.memory
      ? makoDanger(g, seat)
      : angel
        ? angelDanger(g, seat)
        : mirrorOnly
          ? teruDanger(g, seat)
          : dangerKinds(g, seat);
  // 被堇瞄准时，读得出牌的人（洋榎、真子、睁眼的美穗子）和照察觉得到她听什么，不给她点
  const aimed = !sealed && (style.reads || style.memory || eyeReads || style.mirror || style.scout) ? sumireAimedAt(g, seat) : null;
  // 堇：听牌时挑听目标多余的孤张（再不行听目标多半会打的那一类牌）的打法
  const aimRead = style.sniper && !sealed ? sumireRead(g, seat) : null;
  // 天使和专注对局，不失误
  const mistakeRate = angel ? 0 : style.mistakeRate;
  // 美穗子睁眼：立直的人手里没有的花色是安全牌
  // 张数是 3 的倍数的花色多半没有他的听牌（门清的七对子例外），危险度压到 1
  const eyeSafe = style.eye && !sealed ? new Map(threats(g, seat).map((t) => [t, mihokoSafeKinds(g, seat, t)])) : null;
  const eyeLikely = style.eye && !sealed ? new Map(threats(g, seat).map((t) => [t, mihokoLikelySafe(g, seat, t)])) : null;
  // 浩子：知道能力者要的牌，那些牌更危险（现物照样安全）
  const scoutRisk = (t: number, k: Kind) => (scouting(g, seat, style) ? hirokoBias(g, seat, t, k) : 0);
  const eyeRisk = (t: number, k: Kind) =>
    eyeSafe?.get(t)?.has(k)
      ? 0
      : eyeLikely?.get(t)?.has(k)
        ? Math.min(1, danger(g, seat, t, k, visible))
        : danger(g, seat, t, k, visible) && danger(g, seat, t, k, visible) + scoutRisk(t, k);
  const myDiscards = new Set(p.discards.map((d) => kindOf(d.tile)));
  // 智叶：立直的人各自打过的牌（现物）
  const riichiRivers = style.iai ? [0, 1, 2, 3].filter((s) => s !== seat && g.seesRiichi(s, seat)).map((s) => new Set(seenDiscards(g, seat, s).map((d) => kindOf(d.tile)))) : [];
  const sakiFeed = style.rinshan ? sakiAwaiFeed(g, seat) : null;
  // 照要和 1 番起胡：七对子一和就是 2 番，不往七对子做
  // 由晖子的左手：门清，留宝牌（满贯靠宝牌和立直）
  const leftHand = !!style.leftHand && yukikoLeftActive(g, seat);
  const shBase = style.streak && teruMirrored(g, seat) && TERU.mode === 'ladder' && teruLadder(g, seat).next === 1 ? standardShanten : shanten;
  // 初美：东北鸣出来以后，能力会把还差的西南送来。当它们已经在手里算向听（往小四喜做），要留的西南不打（多出来的才打）
  const kimonGoal = kimonPlan(g, seat, style);
  // 明华：场风的第二张还会来（能力送来，外面还有剩的）：手里的单张场风当对子算向听、进张
  const coming = fuujinComing(g, seat, style, visible);
  const virt = kimonGoal ? (c: number[]) => withWinds(c, kimonGoal) : coming !== null ? (c: number[]) => withComing(c, coming) : null;
  const shOf = virt ? (c: number[], m: number) => shBase(virt(c), m) : shBase;
  // 进张：初美要来的西南、明华要来的场风已经算在手里；补来的场风就是牌山里的一张，进张里不再数它
  const ukeOf = (c: number[]) => {
    if (!virt) return ukeire(c, p.melds.length, visible);
    const seen = visible.slice();
    if (coming !== null && c[coming] < 2) seen[coming]++;
    return ukeire(virt(c), p.melds.length, seen);
  };
  // 明华：南场成对的场风、客风每次摸牌有 MYEONGHWA.windDraw 的机会摸成暗刻，进张里按相当的张数算
  const grow = style.fuujin ? myeonghwaGrowing(g, seat) : [];
  const growUke = grow.length ? Math.round(MYEONGHWA.windDraw * (136 - visible.reduce((a, b) => a + b, 0))) : 0;
  const grows = (c: number[], sh: number) =>
    grow.some((k) => {
      if (c[k] !== 2 || visible[k] >= 4) return false;
      c[k]++;
      const better = shOf(c, p.melds.length) < sh;
      c[k]--;
      return better;
    });
  const goalTile = (t: TileId) => !!kimonGoal?.has(kindOf(t)) && counts[kindOf(t)] <= kimonGoal.get(kindOf(t))!;
  const keepsWinds = kimonGoal !== null && discards.some((a) => !goalTile(a.tile));
  // 初美坐北家、西南还留给她：别人手里没有西南（她自己知道），打西南不会放铳（管不到的人除外）
  const safeWinds = style.winds && !sealed && !g.quelled(seat) && hatsumiSafeWinds(g, seat);
  // 照：镜子照得进去的立直家，她知道他听什么。不是铳牌的牌对他绝对安全，不照一般人那样按筋、壁估
  const mirrorRead = mirrorOnly && reader && TERU.readFold ? teruReads(g, seat) : null;
  // 怜：看得到这张这一巡不会放铳，就不按筋、壁估危险（别的牌都当安全牌，有人立直也照样往前打）。龙华的无极天也一样
  const riskOf = (t: number, k: Kind) => (tokiRead || mugokuRead ? (readDanger!.has(k) ? 10 : 0) : mirrorRead?.has(t) ? (readDanger!.has(k) ? 10 : 0) : safeWinds && (k === WEST || k === SOUTH) && g.binds(seat, t) ? Math.min(1, eyeRisk(t, k)) : eyeRisk(t, k));
  // 小莳的稻荷神：进张几乎都是手里最多的那一门。别的花色的搭子、单张的字牌等不来，
  // 向听只按这一门的进张算（别处现成的面子、雀头照用），进张也只数这一门的
  const harvest = style.gods ? komakiHarvestSuit(g, seat) : null;
  const onHaitei = !!style.haitei && !sealed && koromoRouteOn(g, seat);
  // 照看得见牌山：听的牌牌山里一张都没有了（空听）不算听牌，换听或者退一步重新组（牌山快摸完了照旧守着听牌）
  const teruWall =
    style.streak && !sealed && TERU.mode === 'points' && TERU.plan && TERU.wallAware && TERU.deadSwap && teruMirrored(g, seat) && g.wall.remaining > TERU.deadLate ? teruWallHas(g) : null;
  const cands: Cand[] = [];
  const seen = new Set<string>();
  for (const a of discards) {
    if (a.riichi) continue;
    if (keepsWinds && goalTile(a.tile)) continue;
    const key = `${kindOf(a.tile)}-${isDoraTile(g, a.tile)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const c = counts.slice();
    c[kindOf(a.tile)]--;
    let sh = shOf(c, p.melds.length);
    // 咲：朝着岭上做牌（杠完正好听岭上那张）不比一般的做法慢，就按它算向听和进张
    const bloom = style.rinshan && !sealed ? sakiLineShanten(g, seat, c) : null;
    let bloomUke = -1;
    if (bloom && bloom.sh <= sh + SAKI.lineLead) {
      // 岭上那张她看得见：算进手里，也算进看得见的牌里（进张里不再数它）
      const x = sakiLine(g, seat)[0];
      const r = bloom.src.rest.slice();
      const seenToo = visible.slice();
      r[x]++;
      seenToo[x]++;
      bloomUke = ukeire(r, bloom.src.melds, seenToo);
      if (bloom.sh === sh) bloomUke = Math.max(bloomUke, ukeire(c, p.melds.length, visible));
      sh = Math.min(sh, bloom.sh - SAKI.lineLead);
    }
    let val = tileValue(g, seat, kindOf(a.tile), counts);
    if ((style.keepDora || leftHand) && isDoraTile(g, a.tile)) val += 20;
    // 咲：留着还没开的杠（第四张）和淡要送来的岭上牌的对子、刻子
    if (style.rinshan && !sealed) {
      const k = kindOf(a.tile);
      if (counts[k] === 4) val += 25;
      if (counts[k] >= 2 && k === sakiFeed) val += 20;
    }
    // 夕：留着宝牌和成对的役牌
    if (style.firepower && (isDoraTile(g, a.tile) || (seraYakuhai(g, seat, kindOf(a.tile)) && counts[kindOf(a.tile)] >= 2))) val += 15;
    const ts = threats(g, seat);
    const risk = ts.length ? Math.max(...ts.map((t) => riskOf(t, kindOf(a.tile)))) : 0;
    const hit = readDanger?.has(kindOf(a.tile)) || aimed?.has(kindOf(a.tile)) ? 1 : 0;
    const aim = aimRead && sh === 0 ? aimHit(c, p.melds.length, aimRead) : 0;
    const fit = style.streak && sh === 0 && teruMirrored(g, seat) ? teruHandFits(g, seat, p.hand.filter((t) => t !== a.tile)) : 0;
    let trap = 0;
    if (style.trapWait && sh === 0) {
      const out = new Set([...myDiscards, kindOf(a.tile)]);
      const suji = (w: Kind) => w < 27 && [-3, 3].some((d) => w % 9 + d >= 0 && w % 9 + d <= 8 && out.has(w + d));
      trap = waitingKinds(c, p.melds.length).some(suji) ? 1 : 0;
    }
    // 智叶：听立直家的现物，牌山里还得有；自己打过的不听（振听）
    let gen = 0;
    if (riichiRivers.length && sh === 0) {
      const w = waitingKinds(c, p.melds.length);
      const out = new Set([...myDiscards, kindOf(a.tile)]);
      gen = !w.some((x) => out.has(x)) && w.some((x) => visible[x] < 4 && riichiRivers.some((r) => r.has(x))) ? 1 : 0;
    }
    let bad = 0;
    if (style.badWait && !sealed && sh === 0) {
      const w = waitingKinds(c, p.melds.length);
      bad = w.length === 1 && 4 - visible[w[0]] - c[w[0]] + (kindOf(a.tile) === w[0] ? 1 : 0) > 0 && !myDiscards.has(w[0]) && kindOf(a.tile) !== w[0] ? 1 : 0;
    }
    const shape = style.bowling && !sealed && sh === 0 ? bowlingOf(c, p.melds.length) : null;
    const bowl = shape === 'church' ? 2 : shape ? 1 : 0;
    const feed = scouting(g, seat, style) ? Math.max(0, ...[0, 1, 2, 3].map((o) => hirokoBias(g, seat, o, kindOf(a.tile)))) : 0;
    // 咲：同样向听时往一般型做、不拆暗刻（第四张也不打）。七对子开不了杠，她的能力又一直把对子长成刻子：
    // 按七对子的进张去打，摸到的第三张全成了废牌，只能一张张摸切掉
    // 小莳的木花咲耶姬也一样：暗刻是杠材，第四张多半会来
    const kanHand = (style.rinshan && !sealed) || god === 'sakuya';
    let std = kanHand ? standardShanten(c, p.melds.length) : 0;
    const trip = kanHand && counts[kindOf(a.tile)] >= 3 ? 1 : 0;
    let harvestUke = -1;
    if (harvest !== null) {
      // 同样差几张时，留着照一般算法向听少的（别的花色的搭子还没碍事就先不拆）
      std = sh;
      const h = harvestShanten(c, p.melds.length, harvest);
      harvestUke = 0;
      for (let k = harvest * 9; k < harvest * 9 + 9; k++) {
        if (visible[k] >= 4) continue;
        c[k]++;
        if (harvestShanten(c, p.melds.length, harvest) < h) harvestUke += 4 - visible[k];
        c[k]--;
      }
      // 听的牌里这一门的已经没有了：不算听牌
      sh = h === 0 && harvestUke === 0 ? 1 : h;
    }
    // 小莳：听的牌一张都不剩了（木花咲耶姬自己杠掉的、河里打光的）不算听牌，换听
    if (style.gods && harvest === null && sh === 0 && ukeire(c, p.melds.length, visible) === 0) {
      sh = 1;
      std = Math.max(std, 1);
    }
    // 照：听的牌牌山里一张都没有了，同样不算听牌
    if (teruWall && sh === 0 && !waitingKinds(c, p.melds.length).some(teruWall)) {
      sh = 1;
      std = Math.max(std, 1);
    }
    // 明华：听的就是要来的场风（一定摸得到）：算听牌，进张多算 FUUJIN_AI.sure 张
    let fuujinUke = -1;
    if (coming !== null && sh < 0) {
      sh = 0;
      fuujinUke = ukeire(c, p.melds.length, visible) + FUUJIN_AI.sure;
    }
    // 南场成对的风摸成第三张能往前走：进张加上能力送来的那份（一次摸牌只送一张，只加一次）
    if (growUke > 0 && fuujinUke < 0 && grows(c, sh)) fuujinUke = ukeOf(c) + growUke;
    const real = coming !== null ? shBase(c, p.melds.length) : sh;
    const sh2 = sh;
    // 衣看得到海底：海底归她时，听的牌牌山和没翻开的王牌里一张都没有，海底就变不成她的和了牌
    const dry = onHaitei && sh === 0 && !koromoHaiteiReach(g, seat, waitingKinds(c, p.melds.length)) ? 1 : 0;
    cands.push({ a, sh, sh2, uke: fuujinUke >= 0 ? fuujinUke : harvestUke >= 0 ? harvestUke : bloomUke >= 0 ? bloomUke : virt ? ukeOf(c) : sh <= cur || (style.gods && sh <= 1) ? ukeire(c, p.melds.length, visible) : 0, val, risk, hit, aim, fit, trap, gen, bad, bowl, feed, std, trip, dry, real });
  }

  // 霞：请神后同样向听时，先打别的花色，留下绝掉的那门和字牌；涅莉的宣言局也一样，留下做的那门花色
  // 真子：留下染手的那门花色和字牌
  // 明华：风牌多、数牌集中在一门时留下那一门和字牌（混一色）
  const suit = style.suitFocus ? kasumiSuit(g, seat) : style.waves ? nellySuit(g, seat) : style.memory && !sealed ? makoSuit(g, seat) : style.fuujin ? fuujinSuit(g, seat) : null;
  // 宥：同样向听时留暖色牌
  // 灼：同样向听时留筒子
  // 尧深：收获的局留着种下的牌
  const seeds = style.harvest && !sealed && takamiHarvest(g, seat) ? new Set(takamiSeeds(g, seat)) : null;
  // 爽：留住云、神威送来的牌
  const focus = style.clouds ? sawayaFocus(g, seat) : null;
  // 照：按连和要的打点定方向（断幺九、混一色、清一色），同样向听时先打方向以外的牌
  const teruSet = style.streak && !sealed && TERU.mode === 'points' && TERU.aiTilt ? teruTiltSet(g, seat) : null;
  // 涅莉押 3 点做染手：别的牌先打，宁可退向听（进张都是那几种牌）
  const flush = style.waves && !sealed ? nellyFlush(g, seat) : null;
  const inFlush = (k: Kind) =>
    flush ? (k >= 27 ? flush.honors : Math.floor(k / 9) === flush.suit) : harvest !== null ? (k >= 27 ? counts[k] >= 2 : Math.floor(k / 9) === harvest) : false;
  // 明华：手里的自风暗刻（要留着的役），成对的场风、客风，第二张还会来的单张场风
  const fuujinWinds = style.fuujin ? myeonghwaWinds(g, seat) : null;
  const fuujinTrip = fuujinWinds && counts[fuujinWinds.seat] === 3 ? fuujinWinds.seat : null;
  const fuujinPairs = new Set<Kind>(
    fuujinWinds ? [fuujinWinds.round, fuujinWinds.guest].filter((k): k is Kind => k !== null && (counts[k] === 2 || (k === coming && counts[k] === 1))) : [],
  );
  const keep = (c: Cand) =>
    (flush || harvest !== null ? inFlush(kindOf(c.a.tile)) : suit !== null && (kindOf(c.a.tile) >= 27 || Math.floor(kindOf(c.a.tile) / 9) === suit)) ||
    (style.warm && warmKind(kindOf(c.a.tile))) ||
    (style.bowling && !sealed && isPin(kindOf(c.a.tile))) ||
    (style.pin1 && !sealed && kindOf(c.a.tile) === 9) ||
    // 由晖子左手的局：同样向听时留宝牌
    (leftHand && isDoraTile(g, c.a.tile)) ||
    // 明华：成对的场风、南场收的客风留着（摸成暗刻就是役、是一组面子）；第二张还会来的单张场风也留着
    (style.fuujin && fuujinPairs.has(kindOf(c.a.tile))) ||
    (style.winds && !sealed && hatsumiNorth(g, seat) && isWind(kindOf(c.a.tile))) ||
    seeds?.has(kindOf(c.a.tile)) ||
    teruSet?.(kindOf(c.a.tile)) ||
    focus?.keep(kindOf(c.a.tile))
      ? 1
      : 0;
  // 洋榎听牌时：两种听法都有牌可和，挑引っ掛け的
  const trapOrder = (x: Cand, y: Cand) => (x.sh === 0 && y.sh === 0 && x.uke > 0 && y.uke > 0 ? y.trap - x.trap : 0);
  // 智叶听牌时：两种听法都有牌可和，挑听立直家现物的
  const genOrder = (x: Cand, y: Cand) => (x.sh === 0 && y.sh === 0 && x.uke > 0 && y.uke > 0 ? y.gen - x.gen : 0);
  // 堇听牌时：两种听法都有牌可和，挑听目标多余牌的
  const aimOrder = (x: Cand, y: Cand) => (x.sh === 0 && y.sh === 0 && x.uke > 0 && y.uke > 0 ? y.aim - x.aim || y.fit - x.fit : 0);
  // 灼听牌时：两种听法都有牌可和，挑保龄球型（希腊教堂最好），比留筒子还要紧
  const bowlOrder = (x: Cand, y: Cand) => (x.sh === 0 && y.sh === 0 && x.uke > 0 && y.uke > 0 ? y.bowl - x.bowl : 0);
  // 衣：海底路线上听着牌，海底一定是她的和了牌，听几张无所谓：先留宝牌（打点王）
  const haiteiRich = onHaitei;
  const richOrder = (x: Cand, y: Cand) =>
    haiteiRich && x.sh === 0 && y.sh === 0 && x.uke > 0 && y.uke > 0 ? (isDoraTile(g, x.a.tile) ? 1 : 0) - (isDoraTile(g, y.a.tile) ? 1 : 0) : 0;
  // 照要做大牌的局：染手以外的牌先打，宁可退向听（见下面的 teruBuild）
  let teruStrict = false;
  const attackOrder = (x: Cand, y: Cand) =>
    x.hit - y.hit || (flush || teruStrict ? keep(x) - keep(y) : 0) || x.sh - y.sh || x.real - y.real || x.dry - y.dry || (y.plan ?? 0) - (x.plan ?? 0) || richOrder(x, y) || bowlOrder(x, y) || keep(x) - keep(y) || trapOrder(x, y) || genOrder(x, y) || aimOrder(x, y) || y.bad - x.bad || x.sh2 - y.sh2 || x.std - y.std || x.trip - y.trip || y.uke - x.uke || x.feed - y.feed || x.val - y.val;
  // 照（打点递增的试验版）：向听最少的打法里，听牌的按和出来怎么样分档，一向听的按“摸到哪些牌能听成什么样”算分
  if (style.streak && !sealed && TERU.mode === 'points' && TERU.plan && teruMirrored(g, seat)) {
    const min = Math.min(...cands.map((x) => x.sh));
    const live = (k: Kind) => visible[k] < 4;
    // 听的牌牌山里还有没有，她看得见（能力送得来的才算数）：先挑牌山里还有的听法，听死了的排最后
    const reach = TERU.wallAware ? teruWallHas(g) : null;
    const inWall = (k: Kind) => live(k) && (!reach || reach(k));
    const alive = (hand: TileId[]) => !reach || waitingKinds(toCounts(hand), p.melds.length).some(inWall);
    const W = [1, 3, 4, 8, 12];
    for (const x of cands) {
      if (x.sh !== min || min > 1) continue;
      const hand = p.hand.filter((t) => t !== x.a.tile);
      if (min === 0) {
        const out = teruOutlook(g, seat, hand, p.melds, { live: inWall });
        x.reach = out > 0;
        // 同一档里先挑牌山里还有的听法，再挑牌山里能和的张数多的（默听接得上按默听数，立直才接得上按立直数）
        x.plan = reach ? out * 1000 + (alive(hand) ? 100 : 0) + Math.min(9, out > 0 ? teruFitWall(g, seat, hand, p.melds, out === 1) : 0) * 10 + teruOutlook(g, seat, hand, p.melds, { live }) : out;
        continue;
      }
      const c = toCounts(hand);
      let score = 0;
      for (let k = 0; k < 34; k++) {
        const left = 4 - visible[k] - (kindOf(x.a.tile) === k ? 1 : 0);
        if (left <= 0 || c[k] >= 4) continue;
        c[k]++;
        const tenpai = shanten(c, p.melds.length) === 0;
        c[k]--;
        if (!tenpai) continue;
        const t = [0, 1, 2, 3].map((i) => k * 4 + i).find((y) => !p.hand.includes(y)) ?? k * 4 + 1;
        let best = 0;
        let any = !reach;
        const tried = new Set<number>();
        for (const d of hand) {
          if (tried.has(kindOf(d)) || best === 4) continue;
          tried.add(kindOf(d));
          const next = [...hand.filter((y) => y !== d), t];
          best = Math.max(best, teruOutlook(g, seat, next, p.melds, { live: inWall }));
          if (!any && best === 0 && shanten(toCounts(next), p.melds.length) === 0 && alive(next)) any = true;
        }
        // 接不上的听牌只有牌山里还有才值一点（还能和小的重新起头），听死了的不值
        score += left * (best > 0 || any ? W[best] : 0);
        if (best > 0) x.reach = true;
      }
      x.plan = score;
    }
    // 要做大牌的局：最快的做法怎么和都接不上（换一张就接得上的牌牌山里也没有），就不守着这手小牌，拆了往染手做；
    // 要的打点到了 TERU.buildFrom，从两向听以前就只留那一门
    const build = teruSet ? teruBuild(g, seat) : null;
    if (build) {
      const top = cands.filter((x) => x.sh === min);
      if (min > 1) teruStrict = build.strict;
      else teruStrict = !top.some((x) => x.reach) && !(min === 0 && TERU.raise && top.some((x) => teruRaisable(g, seat, p.hand.filter((t) => t !== x.a.tile))));
    }
  }
  cands.sort(attackOrder);
  // 怜：假设打掉现在最想打的那张，演算自己下一次摸到什么，按它重排。
  // 失误先掷（随机数用掉的时刻和别人一样），再演算：演算拿到的随机数和之后真的牌局一致
  let slip: boolean | null = null;
  if (style.useForesight && !sealed && foresees(g, seat)) {
    slip = cands.length > 1 && g.rng.chance(mistakeRate);
    const t = forecastNextDraw(g, seat, { discard: cands[0].a.tile });
    if (t !== null) {
      for (const x of cands) {
        const c = counts.slice();
        c[kindOf(x.a.tile)]--;
        c[kindOf(t)]++;
        x.sh2 = shanten(c, p.melds.length);
      }
      cands.sort(attackOrder);
    }
  }
  // 玄：只要还有别的牌可打，就不打宝牌
  if (style.keepDora) {
    const keep = cands.filter((x) => !isDoraTile(g, x.a.tile));
    if (keep.length) cands.splice(0, cands.length, ...keep, ...cands.filter((x) => !keep.includes(x)));
  }
  // 明华：自风暗刻是到手的役，进攻时不拆（拆了往往没役，还白白少一组面子）。
  // 只有拆了向听更少时才拆（对子多的手转七对子）；弃和时照样拿它当安全牌
  if (fuujinTrip !== null) {
    const others = cands.filter((x) => kindOf(x.a.tile) !== fuujinTrip);
    const floor = Math.min(...others.map((x) => x.sh));
    const keep = cands.filter((x) => kindOf(x.a.tile) !== fuujinTrip || x.sh < floor);
    if (others.length) cands.splice(0, cands.length, ...keep, ...cands.filter((x) => !keep.includes(x)));
  }
  // 淡：等转角暗杠，暗刻不拆
  const kanKind = style.cornerKan ? awaiWaitingForCorner(g, seat) : null;
  if (kanKind !== null) {
    const keep = cands.filter((x) => kindOf(x.a.tile) !== kanKind);
    if (keep.length) cands.splice(0, cands.length, ...keep);
  }
  let best = cands[0];

  // 能力发动中的局（爽开了云、神威，涅莉的宣言局）：听牌了就在不退听的打法里挑牌最大的，等改良
  const growing = growBig(g, seat, style);
  if (growing && best.sh === 0) {
    const live = cands.filter((x) => x.sh === 0 && x.uke > 0 && x.hit <= best.hit);
    const value = new Map(live.map((x) => [x, ronValue(g, seat, p.hand.filter((t) => t !== x.a.tile), true)]));
    if (live.length > 1) best = live.sort((x, y) => value.get(y)! - value.get(x)! || cands.indexOf(x) - cands.indexOf(y))[0];
  }
  // 涅莉押 3 点（重做押了就是）：能听牌就挑最接近三倍满的打法（赤宝牌和普通的五分开挑）
  let nellyPinned = false;
  if (style.waves && !sealed && nellyBig(g, seat)) {
    const d = nellyBigDiscard(g, seat);
    const pick = d === null ? undefined : (cands.find((x) => x.a.tile === d) ?? cands.find((x) => kindOf(x.a.tile) === kindOf(d) && isRed(x.a.tile) === isRed(d)) ?? cands.find((x) => kindOf(x.a.tile) === kindOf(d)));
    if (pick) best = pick;
    // 重做：照定好的那手打，不失误
    nellyPinned = !!pick && nellyRemade(g, seat);
  }

  // 尧深：第一巡打一张孤张字牌种下（先挑种过、还没满三张的三元牌，再挑别的三元牌，再挑种过、还没满三张的风牌，最后别的风牌），不退向听才打。
  // 一种牌种满三张（收获时就是一组刻子）就不再种：手里那种是孤张也不打它，同样向听的牌里打别的
  if (style.harvest && !sealed && p.discards.length === 0 && p.melds.length === 0) {
    const planted = takamiSeeds(g, seat);
    const n = (k: Kind) => planted.filter((x) => x === k).length;
    const full = (k: Kind) => n(k) >= TAKAMI_SEED_FULL;
    const rank = (k: Kind) => (isDragon(k) ? (n(k) > 0 ? 0 : 1) : n(k) > 0 ? 2 : 3);
    const level = cands.filter((x) => x.sh === best.sh);
    const seed = level
      .filter((x) => isHonor(kindOf(x.a.tile)) && counts[kindOf(x.a.tile)] === 1 && !full(kindOf(x.a.tile)) && !seeds?.has(kindOf(x.a.tile)))
      .sort((x, y) => rank(kindOf(x.a.tile)) - rank(kindOf(y.a.tile)) || n(kindOf(y.a.tile)) - n(kindOf(x.a.tile)))[0];
    if (seed) best = seed;
    // 没有能种的孤张字牌，本来要打的又是种满了的那种：按原来的先后换一张同样向听的
    else if (full(kindOf(best.a.tile))) best = level.find((x) => !full(kindOf(x.a.tile))) ?? best;
  }

  // 洋榎、美穗子：别人听着大牌、自己和不了时，故意放一个便宜的铳给第三家（照从来不放）
  if (reader && (style.reads || style.eye)) {
    const feed = sashikomi(g, seat, best.sh, cands.map((x) => x.a.tile));
    if (feed !== null) return cands.find((x) => x.a.tile === feed)!.a;
  }

  // 别人立直而自己离听牌还远：弃和。团体赛里少失点就是帮队伍：一向听就弃，听牌了手里这张也危险也弃
  // 涅莉（运势曲线版）运势很差的局：以防守为主（和团体赛里少失点一样，有人立直一向听就弃）
  const careful = teamCareful(g, seat) || leadCareful(g, seat) || (!!style.waves && nellyLuck(g, seat) <= NELLY_WAVE.fold);
  // 不弃和：涅莉的宣言局；诚子鸣满三次听牌了（两巡内必和）；尧深收获的局离听牌不远
  let declared =
    g.canWin(seat) &&
    ((style.waves && nellyTier(g, seat) > 0) ||
      (style.fish && !sealed && seikoFish(g, seat) >= SEIKO_SURE && best.sh === 0) ||
      (style.harvest && !sealed && takamiHarvest(g, seat) && best.sh <= 1) ||
      // 夕从不弃和
      style.firepower ||
      // 小莳的木花咲耶姬：听牌了、手里还有杠材，摸到第四张就岭上开花，不弃和
      (god === 'sakuya' && best.sh === 0 && sakuyaKanReady(g, seat, counts, visible)) ||
      // 丰音的先负发动了：追上去，不弃和
      (style.rokuyou && toyoneMode(g, seat) === 'senbu' && best.sh <= 1) ||
      // 丰音四副露单骑：下一次摸牌就是友引的自摸，不弃和
      (style.rokuyou && !sealed && p.melds.length === 4 && best.sh === 0) ||
      // 初美鸣出东北以后奔小四喜（西南会送来），离听牌不远就不弃和
      (kimonGoal !== null && best.sh <= HATSUMI_AI.push));
  // 姬子坐庄、钥匙记在这一局后面的本场：先和小牌连庄去够那一局，一向听以内不弃和（流局时也要听着牌）
  if (!declared && g.canWin(seat) && best.sh <= 1 && himekoChase(g, seat, style)) declared = true;
  // 由晖子左手的局：几次摸牌之内就自摸，一向听以内不弃和
  if (!declared && leftHand && g.canWin(seat) && best.sh <= 1) declared = true;
  // 成香：听了牌就推，有人立直也不收（原作里她常听牌，但常被荣和）；一向听时不太危险的牌也照推（见下面的 push）
  if (!declared && style.pushTenpai && g.canWin(seat) && best.sh === 0) declared = true;
  let folded: Cand[] | null = null;
  // 听牌了但听得很窄（能和的牌没几张）、要打的又是很危险的牌，对立直也不硬拼
  const riichiOn = threats(g, seat).some((t) => g.seesRiichi(t, seat));
  // 久听烂听牌是她的能力，不因为听得窄就收
  // 明华：要不要弃和看现在真的差几张（要来的场风还没到手）
  const foldSh = best.real;
  const thinTenpai = foldSh === 0 && riichiOn && best.risk >= 8 && best.uke <= 4 && !(style.badWait && !sealed && best.bad);
  // 龙华的无极天：最想打的那张不放铳就照打，弃和只会白白拆掉手牌（打什么都放铳时才往下走，挑最安全的）
  const sureSafe = mugokuRead && best.hit === 0;
  if (!declared && !sureSafe && threats(g, seat).length && (foldSh >= 1 || !g.canWin(seat) || (careful && best.risk >= 6) || thinTenpai)) {
    // 玄弃和也不打宝牌（还有别的牌可打时）
    const dora = (x: Cand) => (style.keepDora && isDoraTile(g, x.a.tile) ? 1 : 0);
    const safest = [...cands].sort((x, y) => dora(x) - dora(y) || x.hit - y.hit || x.risk - y.risk || attackOrder(x, y));
    // 这一局和不了（被七姐妹封住、照魔镜那一局）不拼
    // 优希：东风之神在的局一向听也拼，南场以防守为主
    const yuukiPush = style.eastWind && yuukiActive(g, seat) && best.sh <= 1 && g.canWin(seat);
    const yuukiFold = style.eastWind && !yuukiActive(g, seat);
    // 有人立直时一向听只打很安全的牌（现物、壁、见了三张的字牌），否则弃和
    // 成香：一向听时对立直也照样推不太危险的牌
    const push = foldSh >= 1 ? best.risk < (riichiOn && !style.pushTenpai ? 3 : 6) : !thinTenpai;
    // 霞请神以后就不再以防守为主
    const defensive = style.defensive && !(style.suitFocus && kasumiSuit(g, seat) !== null);
    if (!yuukiPush && (foldSh >= 2 || !push || defensive || yuukiFold || !g.canWin(seat) || careful)) {
      best = safest[0];
      folded = safest;
    }
  }

  const slipped = !nellyPinned && (slip ?? (cands.length > 1 && g.rng.chance(mistakeRate)));
  // 读得出别人听什么时，失误也不会失误到放铳的牌上
  // 玄失误也不会失误到宝牌上
  const doraSlip = style.keepDora && isDoraTile(g, cands[1]?.a.tile ?? -1) && !isDoraTile(g, best.a.tile);
  // 弃和时失误也只会在一样安全的牌里挑错
  if (folded) {
    if (slipped && folded.length > 1 && folded[1].risk <= best.risk && folded[1].hit <= best.hit && !doraSlip) best = folded[1];
  } else if (slipped && cands[1].sh === best.sh && cands[1].real === best.real && cands[1].hit <= best.hit && !doraSlip) best = cands[1];

  // 涅莉押了运势的局：看得见被七姐妹封住的人在等什么，打牌避开（不点炮给她们）。同向听里挑，没有就退一向听，再没有就挑最安全的
  if (style.waves && !sealed && nellyTier(g, seat) > 0 && NELLY.dodge) {
    const danger = nellySealedWaits(g, seat);
    if (danger.size && danger.has(kindOf(best.a.tile))) {
      const ok = (x: Cand) => !danger.has(kindOf(x.a.tile));
      const rec = nellyRecipePlan(g, seat);
      let alt: Cand | undefined;
      if (rec) {
        // 重做押了运势：躲的时候少拆定好的那手（先拆摸得回来的，不拆最后自摸的那种）；
        // 下一次摸牌就该自摸了，拆了就做不成，照打
        const held = toCounts(p.hand);
        const harm = (x: Cand) => {
          const k = kindOf(x.a.tile);
          return held[k] > rec.plan[k] ? 0 : k === rec.win ? 2 : 1;
        };
        if (nellyDrawsToWin(g, seat) > 1) alt = cands.filter(ok).sort((x, y) => harm(x) - harm(y) || x.sh - y.sh || cands.indexOf(x) - cands.indexOf(y))[0];
      } else alt = cands.find((x) => ok(x) && x.sh <= best.sh) ?? cands.find((x) => ok(x) && x.sh <= best.sh + 1) ?? [...cands].sort((x, y) => x.hit - y.hit || x.risk - y.risk).find(ok);
      if (alt) best = alt;
    }
  }

  // 能立直就立直
  const riichi = discards.find((a) => a.riichi && kindOf(a.tile) === kindOf(best.a.tile));
  // 这一局和不了时立直白扔 1000 点
  if (riichi && best.sh === 0 && g.canWin(seat)) {
    // 郝慧宇从不立直
    if (style.gb) return best.a;
    const c = counts.slice();
    c[kindOf(best.a.tile)]--;
    // 桃子：还没隐身先默听，打这张就隐身了（别人看不见她立直）才立直
    if (style.stealth && !sealed && !momoStealthNext(g, seat)) return best.a;
    // 丰音：先负发动了就追立；这一局还没有六曜起作用（先负还能发动）就默听
    if (style.rokuyou && !sealed) {
      const mode = toyoneMode(g, seat);
      if (mode === 'senbu') return riichi;
      if (mode === null) return best.a;
    }
    // 胡桃：从不立直，默听才有能力
    if (style.dama && !sealed) return best.a;
    // 由晖子左手的局：听牌就立直（几次摸牌之内自摸，里宝牌补到满贯）
    if (style.leftHand && yukikoLeftActive(g, seat)) return riichi;
    // 梅根：感知到的听牌对手正好一家：立直决斗。两家以上听牌：默听。
    // 只有自己听：有役、牌山还多就默听等人听牌再拔枪；没役的照常立直。
    // 暗阁里打出这一张才听牌：这时候还感知不到人，照下面平常的规矩决定立不立直
    if (style.duel && !sealed) {
      if (meganDuelTarget(g, seat) !== null) return riichi;
      if (meganSenses(g, seat).length >= 2) return best.a;
    }
    // 咲：有杠材、离岭上开花不远时默听（立直了就改不了听，杠也可能开不了）
    if (style.rinshan && !sealed && (sakiLineShanten(g, seat, c)?.sh ?? 9) <= SAKI.damaWithin) return best.a;
    // 春：别人立直以后不立直，小牌快和
    if (style.kuromame && !sealed && haruRush(g, seat)) return best.a;
    // 夕从不默听；小莳的建御雷神立直了才有威压，听牌就立直
    if (style.firepower || god === 'take') return ukeire(c, p.melds.length, visible) > 0 ? riichi : best.a;
    // 堇：听到了目标会打的牌（拉满弓）、又有役，默听等目标打出来（别人打的照样和）
    if (aimRead && aimHit(toCounts(p.hand.filter((t) => t !== best.a.tile)), p.melds.length, aimRead) > 0 && damaRon(g, seat, p.hand.filter((t) => t !== best.a.tile)) > 0) return best.a;
    if (style.foresightRiichi && !sealed) {
      // 怜：先见到立直以后这一巡里一发和得了才立直（一发自摸，或者有人打出她的和了牌），否则默听
      return forecastIppatsu(g, seat, riichi.tile) ? riichi : best.a;
    }
    if (style.keepDora && !kuroMustRiichi(g, seat, p.hand.filter((t) => t !== best.a.tile))) return best.a;
    // 涅莉（重做）押了运势的局：该和的前一巡立直（下一巡一发自摸三倍满），之前默听
    if (style.waves && nellyRemade(g, seat) && nellyBig(g, seat) && !g.isSealed(seat)) {
      if (nellyDrawsToWin(g, seat) > 1) return best.a;
      return nellyBigReady(g, seat, p.hand.filter((t) => t !== best.a.tile)) ? riichi : best.a;
    }
    // 涅莉押了运势的局：离该和的那一巡还早就默听，手牌留着往大里做；该和的前一巡再立直（下一巡一发自摸；押 2、3 点立直以后里宝牌往她手里变）。
    // 听的牌牌山里不到两张也先默听换听
    if (style.waves && nellyTier(g, seat) > 0 && !g.isSealed(seat) && g.wall.remaining > NELLY.late) {
      if (nellyTurn(g, seat) < nellyDue(g, seat) - 1) return best.a;
      // 押 3 点：立直下去下一巡一发自摸就是三倍满才立直
      if (nellyTier(g, seat) >= 3) return nellyBigReady(g, seat, p.hand.filter((t) => t !== best.a.tile)) ? riichi : best.a;
      if ( nellyLiveWaits(g, p.hand.filter((t) => t !== best.a.tile), p.melds.length) < 2) return best.a;
      return riichi;
    }
    // 衣：海底路线上先默听（还要留着鸣牌把海底挪回来），牌山剩 KOROMO.riichiAt 张（倒数第二次摸牌）时立直，下一巡海底自摸
    if (style.haitei && !sealed && koromoHaiteiReady(g, seat)) return g.wall.remaining > KOROMO.riichiAt ? best.a : riichi;
    // 海底暂时被错开：也先默听，留着鸣牌挪回来
    if (style.haitei && !sealed && koromoRouteSet(g, seat) && g.wall.remaining > KOROMO.riichiAt) return best.a;
    // 优希：东场坐庄听的是只等一种牌的烂听牌（边张、坎张、单骑），牌山还多就先默听等改良
    if (style.eastWind && seat === g.dealer && yuukiActive(g, seat) && g.wall.remaining > YUUKI_AI.waitLate && waitingKinds(c, p.melds.length).length === 1) return best.a;
    // 照：天梯要正好和出下一层。默听接得上就默听；立直才接得上就立直；都接不上时，默听比下一层小才立直往上抬
    if (style.streak && !sealed && TERU.mode === 'points' && TERU.plan && teruMirrored(g, seat)) {
      // 默听就接得上（哪怕会和大）就默听；立直了才接得上才立直；怎么都接不上也默听，留着换牌
      const hand = p.hand.filter((t) => t !== best.a.tile);
      const reach = TERU.wallAware ? teruWallHas(g) : undefined;
      const out = teruOutlook(g, seat, hand, p.melds, reach ? { live: reach } : {});
      // 没起胡：默听荣和不了（没役，只能等自摸）就立直，先和出来再说
      const start = TERU.startRiichi && teruLadder(g, seat).level === 0 && out > 0 && !ronResults(g, seat, hand, false).length;
      if (out !== 1 && !start) return best.a;
      // 立直才接得上，但牌山里能和的只剩一两张：牌山还多、换得到更好的听牌，就先默听等改良
      if (!start && teruThin(g, seat, hand)) return best.a;
    } else if (style.streak && !sealed && TERU.mode !== 'ladder') {
      // 打点递增：默听荣和就比上一次高，默听（台阶踩得小）；不够高才立直往上抬
      const hand = p.hand.filter((t) => t !== best.a.tile);
      if (ronResults(g, seat, hand, false).some((r) => teruAccepts(g, seat, r, false))) return best.a;
      // 默听自摸就够高：不立直，等能力把自摸送来（立直会多一两番，台阶踩大了下一次难接）；没起胡时一律默听，起胡越便宜越好
      const level = teruLadder(g, seat).level;
      if (TERU.mode === 'points' && teruMirrored(g, seat) && (TERU.dama >= 2 && level === 0)) return best.a;
      if (TERU.mode === 'points' && teruMirrored(g, seat) && TERU.dama >= 1 && level > 0 && ronResults(g, seat, hand, false, true).some((r) => teruAccepts(g, seat, r, true))) return best.a;
    } else if (style.streak && !sealed) {
      const hand = p.hand.filter((t) => t !== best.a.tile);
      const dama = ronTiers(g, seat, hand, false);
      if ([...dama].some((t) => teruFits(g, seat, t))) return best.a;
      const withRiichi = ronTiers(g, seat, hand, true);
      if (![...withRiichi].some((t) => teruFits(g, seat, t)) && [...dama].some((t) => t >= teruLadder(g, seat).next)) return best.a;
    }
    // 洋榎：有役、默听也够大就默听，别人看不出她听牌了
    if (style.damaMin && damaRon(g, seat, p.hand.filter((t) => t !== best.a.tile)) >= style.damaMin) return best.a;
    // 能力发动中的局：牌还小、牌山还多，先默听等改良，牌够大了再立直
    if (growing && g.wall.remaining > BIG.late && ronValue(g, seat, p.hand.filter((t) => t !== best.a.tile), true) < bigEnough(g, seat, BIG.riichi)) return best.a;
    // 浩子（看过资料）：同桌的丰音还没用别的技能（先负等着）就不轻易立直。有役就默听；没役的也默听等自摸，只有听得很宽才立直
    // 别的人不知道先负，照常立直
    if (scouting(g, seat, style) && toyoneLurks(g, seat)) {
      if (damaRon(g, seat, p.hand.filter((t) => t !== best.a.tile)) > 0) return best.a;
      if (ukeire(c, p.melds.length, visible) < TOYONE_WIDE) return best.a;
    }
    if (ukeire(c, p.melds.length, visible) > 0) return riichi;
  }
  return best.a;
}

// 小莳的木花咲耶姬：手里有暗刻、碰过的牌，第四张还没露面（能力会把它送来）
function sakuyaKanReady(g: Game, seat: number, counts: number[], visible: number[]): boolean {
  if (g.totalKans() >= 4) return false;
  const kinds = [...counts.keys()].filter((k) => counts[k] === 3);
  for (const m of g.players[seat].melds) if (m.type === 'pon') kinds.push(kindOf(m.tiles[0]));
  return kinds.some((k) => visible[k] < 4);
}

// 丰音的先负等着时，没役的听牌听到这么多张（自己看不到的）才立直
const TOYONE_WIDE = 8;

// 郝慧宇照番种打：截来的牌扣着不打；番种用不到的牌先打，用不到的里先打最安全的；
// 听牌时挑国标番最多的听法（还有牌可和的），哪怕听得窄。要防的人在、离番种还有两向听以上（差 3 张以上）才收
function huiyuDiscard(g: Game, seat: number, legal: Action[], plan: HuiyuPlan, style: AiStyle): Action | null {
  const p = g.players[seat];
  const visible = visibleCounts(g, seat);
  const ts = threats(g, seat);
  const held = new Set(plan.sniped);
  const minFan = huiyuMinFanOn(g, seat) ? HUIYU.minFan : 0;
  const counts = toCounts(p.hand);
  type C = { a: Extract<Action, { type: 'discard' }>; held: number; miss: number; fan: number; live: number; risk: number; sh: number; val: number };
  const cands: C[] = [];
  const seen = new Set<string>();
  for (const a of legal) {
    if (a.type !== 'discard' || a.riichi) continue;
    const k = kindOf(a.tile);
    const key = `${k}-${held.has(a.tile)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const hand = p.hand.filter((t) => t !== a.tile);
    let fan = 0;
    let live = 0;
    for (const [w, f] of huiyuWaitFans(g, seat, hand)) {
      const left = 4 - visible[w];
      if (left <= 0 || f < minFan) continue;
      live += left;
      fan = Math.max(fan, f);
    }
    const c = counts.slice();
    c[k]--;
    cands.push({
      a,
      held: held.has(a.tile) ? 1 : 0,
      miss: huiyuMissingAfter(g, seat, plan, a.tile),
      fan,
      live,
      risk: ts.length ? Math.max(...ts.map((o) => danger(g, seat, o, k, visible))) : 0,
      sh: shanten(c, p.melds.length),
      val: tileValue(g, seat, k, counts),
    });
  }
  if (!cands.length) return null;
  // 听得了够番的牌就算听牌（番种之外的牌型碰巧够 8 番也算）
  const miss = (x: C) => (x.live > 0 ? 1 : Math.max(2, x.miss));
  const attack = (x: C, y: C) => x.held - y.held || miss(x) - miss(y) || y.fan - x.fan || y.live - x.live || x.risk - y.risk || x.sh - y.sh || x.val - y.val;
  cands.sort(attack);
  let best = cands[0];
  if (ts.length && miss(best) >= 3) {
    cands.sort((x, y) => x.held - y.held || x.risk - y.risk || attack(x, y));
    best = cands[0];
  } else if (cands.length > 1 && g.rng.chance(style.mistakeRate) && miss(cands[1]) === miss(best) && cands[1].held === best.held) best = cands[1];
  return best.a;
}

// ---------- 差し込み ----------

// 原作里洋榎放给摇杏 3900，躲开竹井久 18000 的自摸。读得出牌的人才做得到：
// 有人听着大牌（SASHI.big 以上），自己离和牌还远（或者这一局和不了），
// 就挑一张只有第三家和得了、他和得不贵（SASHI.cheap 以内）的牌打出去，把这一局结束掉。
// 放之前比一比：放铳以后的局面和大牌自摸以后的局面，哪个对自己（团体赛就是自己队）的名次、和第一的差距更好
export const SASHI = {
  big: 12000, // 多大算大牌
  cheap: 3900, // 最多放多少
  live: 2, // 大牌的和了牌还剩几张（自己看不到的）才值得躲
};

// 局面好坏：名次靠前、离第一近
function standing(scores: number[], seat: number): number {
  const me = scores[seat];
  const rank = scores.filter((v, s) => s !== seat && v > me).length;
  const top = Math.max(...scores.filter((_, s) => s !== seat));
  return -8000 * rank + Math.min(0, me - top) + (me < 0 ? -30000 : 0);
}

// 返回要打的那张（tiles 里的），不放就是 null
function sashikomi(g: Game, seat: number, sh: number, tiles: TileId[]): TileId | null {
  if (sh <= 0 && g.canWin(seat)) return null;
  const reads = readOthers(g, seat);
  const visible = visibleCounts(g, seat);
  const threat = reads
    .filter((r) => r.value >= SASHI.big && waitsLeft(g, r.seat, visible) >= SASHI.live)
    .sort((a, b) => b.value - a.value)[0];
  if (!threat) return null;
  const scores = g.players.map((p) => p.score);
  // 大牌自摸以后
  const dealer = g.dealer;
  const after = scores.slice();
  for (let s = 0; s < 4; s++) {
    if (s === threat.seat) continue;
    const share = threat.seat === dealer ? threat.value / 3 : s === dealer ? threat.value / 2 : threat.value / 4;
    after[s] -= share;
    after[threat.seat] += share;
  }
  const keep = standing(after, seat);
  const honba = g.honba * 300;
  let pick: { tile: TileId; score: number } | null = null;
  for (const r of reads) {
    // 瞄着自己的堇也不喂
    if (r.seat === threat.seat || sumireTarget(g, r.seat) === seat) continue;
    r.ron.forEach((k, i) => {
      const pay = r.pay[i] + honba;
      if (r.pay[i] > SASHI.cheap) return;
      // 别人（包括大牌）也和得了这张就不行：一炮多响
      if (reads.some((o) => o.seat !== r.seat && o.ron.includes(k))) return;
      const tile = tiles.find((t) => kindOf(t) === k);
      if (tile === undefined) return;
      const fed = scores.slice();
      fed[seat] -= pay;
      fed[r.seat] += pay + g.riichiSticks * 1000;
      const score = standing(fed, seat);
      if (score > keep && (!pick || score > pick.score)) pick = { tile, score };
    });
  }
  return pick === null ? null : (pick as { tile: TileId }).tile;
}

// 他的和了牌还剩几张（seat 看不到的）
function waitsLeft(g: Game, target: number, visible: number[]): number {
  const p = g.players[target];
  const hand = (p.hand.length + 3 * p.melds.length) % 3 === 2 && p.drawn !== null ? p.hand.filter((t) => t !== p.drawn) : p.hand;
  const own = toCounts(hand);
  return waitingKinds(own, p.melds.length).reduce((n, k) => n + Math.max(0, 4 - visible[k] - own[k]), 0);
}

// 玄：立直以后只能摸切，宝牌聚集送来的宝牌全得打掉，能力当场失效（原作里她不能打宝牌，立直对她很危险）。
// 所以能力还在时一直默听（没役也默听，门清照样能自摸），只有最后一局不是第一、默听和了也追不上时才立直。
// 能力已经没了（打出过宝牌）就照常立直。hand 是打掉这张以后的 13 张
// 手里宝牌到这么多张就不再等改良，有什么和什么（再来宝牌就拿不住了）
const KURO_RUSH = 6;
// 能力还在时最多鸣几副露：再鸣下去手里只剩几张、多半全是宝牌，摸到宝牌就只能打宝牌
const KURO_MAX_MELDS = 2;
function kuroMustRiichi(g: Game, seat: number, hand: TileId[]): boolean {
  if (kuroLost(g, seat)) return true;
  const p = g.players[seat];
  const best = damaRon(g, seat, hand);
  if (g.isLastRounds(1)) {
    const top = Math.max(...g.players.filter((q) => q.seat !== seat).map((q) => q.score));
    const gain = best + g.honba * 300 + g.riichiSticks * 1000;
    if (p.score <= top && p.score + gain <= top) return true;
  }
  return false;
}

// 默听荣和最多能拿多少点（振听、没役是 0）。hand 是打掉一张以后的 13 张
function damaRon(g: Game, seat: number, hand: TileId[]): number {
  return ronValue(g, seat, hand, false);
}

// 荣和最多能拿多少点（riichi：算上立直一番；振听、没役是 0）。hand 是打掉一张以后的 13 张
function ronValue(g: Game, seat: number, hand: TileId[], riichi: boolean): number {
  const p = g.players[seat];
  const waits = waitingKinds(toCounts(hand), p.melds.length);
  const discarded = new Set([...p.discards.map((d) => kindOf(d.tile)), ...g.players[seat].hand.filter((t) => !hand.includes(t)).map(kindOf)]);
  const furiten = waits.some((k) => discarded.has(k));
  const dora = g.wall.visibleDoraIndicators().map(kindOf);
  let best = 0;
  if (!furiten) {
    for (const k of waits) {
      const tile = k * 4 + 3;
      const r = g.minHanOk(evaluateWin({
        closed: [...hand, tile],
        melds: p.melds,
        kuitan: g.rules.kuitan,
        winTile: tile,
        tsumo: false,
        seatWind: g.seatWind(seat),
        roundWind: EAST + g.roundWind,
        isDealer: seat === g.dealer,
        riichi: riichi && p.melds.every((m) => m.type === 'ankan'),
        doubleRiichi: false,
        ippatsu: false,
        doraIndicators: dora,
      }));
      if (r) best = Math.max(best, r.ron);
    }
  }
  return best;
}

// 能力发动中的局把牌做大：牌山剩 late 张以上时，立直要牌值到 riichi（算上立直）、和牌要到 win，不到就先等。
// 庄家按 1.5 倍算
const BIG = { riichi: 3900, win: 2600, late: 24 };
const bigEnough = (g: Game, seat: number, v: number) => (seat === g.dealer ? v * 1.5 : v);

// 能力是不是正在发动、该往大里做：爽开了云或攻击的神威；涅莉的宣言局；霞请神以后；尧深收获的局；
// 玄的宝牌还在。讲速度的（优希、憧、诚子、久）不等
function growBig(g: Game, seat: number, style: AiStyle): boolean {
  if (g.isSealed(seat)) return false;
  if (style.clouds && sawayaActive(g, seat)) return true;
  if (style.waves && nellyTier(g, seat) > 0) return true;
  if (style.suitFocus && kasumiSuit(g, seat) !== null) return true;
  if (style.harvest && takamiHarvest(g, seat)) return true;
  // 玄：不着急，一手就够大；但有人开过杠（宝牌变多、手里拿不住）或者手里宝牌已经很多，就有什么和什么
  if (style.keepDora && !kuroLost(g, seat)) {
    const p = g.players[seat];
    const dora = [...p.hand, ...p.melds.flatMap((m) => m.tiles)].filter((t) => isDoraTile(g, t)).length;
    return g.wall.visibleDoraIndicators().length === 1 && dora < KURO_RUSH;
  }
  return false;
}

// 能力发动中的局，牌山还多、这手和了太小，就先不和
function growHolds(g: Game, seat: number, style: AiStyle, tsumo: boolean): boolean {
  if (!growBig(g, seat, style) || g.wall.remaining <= BIG.late) return false;
  const p = g.players[seat];
  const tile = tsumo ? p.drawn! : g.callKind === 'chankan' ? g.kakanInfo!.tile : g.lastDiscard!.tile;
  const r = g.winResult(seat, tile, tsumo);
  return !!r && teruWinValue(r, tsumo, seat === g.dealer) < bigEnough(g, seat, BIG.win);
}

// 夕：不到满贯（庄家 1.5 倍）先不和，牌山快摸完了才有什么和什么
function seraHolds(g: Game, seat: number, style: AiStyle, tsumo: boolean): boolean {
  if (!style.firepower || g.wall.remaining <= SERA.holdLate) return false;
  const p = g.players[seat];
  const tile = tsumo ? p.drawn! : g.callKind === 'chankan' ? g.kakanInfo!.tile : g.lastDiscard!.tile;
  const r = g.winResult(seat, tile, tsumo);
  return !!r && teruWinValue(r, tsumo, seat === g.dealer) < bigEnough(g, seat, SERA.mangan);
}

// 衣：海底路线上（海底归她），不到满贯（庄家 1.5 倍）的和先不和，等海底自摸（立直一发自摸海底再加宝牌）
function koromoHolds(g: Game, seat: number, style: AiStyle, tsumo: boolean): boolean {
  // 海底定不下来（她听的牌牌山里没有了）时不等，能和就和
  if (!style.haitei || g.isSealed(seat) || g.wall.remaining === 0 || !koromoHaiteiReady(g, seat)) return false;
  const p = g.players[seat];
  const tile = tsumo ? p.drawn! : g.callKind === 'chankan' ? g.kakanInfo!.tile : g.lastDiscard!.tile;
  const r = g.winResult(seat, tile, tsumo);
  return !!r && teruWinValue(r, tsumo, seat === g.dealer) < bigEnough(g, seat, KOROMO.holdUnder);
}

// 怜鸣牌错开时演算好的那一手：鸣完轮到她打牌时照这张打（key：哪一局、牌山剩几张、她鸣了几副，鸣完那一手才对得上）
const shiftPlans = new WeakMap<Game, { key: string; tile: TileId }>();
const shiftKey = (g: Game, seat: number, melds: number) => `${g.round}|${g.honba}|${g.wall.remaining}|${seat}|${melds}`;

// 先见这一局开着没有（能力写了 foresightOn 的照它；没写是一直开着）
const foresees = (g: Game, seat: number) => g.abilities[seat]?.foresightOn?.(g, seat) ?? true;

// 照：这一手和了接不上连和（比上一次小），牌山还多，就先不和、等更大的
// 涅莉押了运势的局：装装样子，该和的那一巡（押 3 点第 7 巡、2 点第 12 巡、1 点第 15 巡）之前不和（荣和可以早一巡）；
// 到了那一巡牌还不够大（不到押的那一档），再等几巡接着做大。牌山快摸完了、有人逼近了就有什么和什么
function nellyHolds(g: Game, seat: number, tsumo: boolean): boolean {
  // 重做：该和的那一次摸牌之前不和（荣和也不和）；到了不到三倍满，后面还摸得到牌就先不和
  if (nellyRemade(g, seat) && nellyBig(g, seat)) {
    if (g.isSealed(seat)) return false;
    if (nellyDrawsToWin(g, seat) > 0) return true;
    // 立直了手就定了：摸牌时能来三倍满的牌一定先来（drawRemake），来的不是三倍满就是牌山里已经没有了，
    // 再等也等不来（以前在这里一直不和，听的牌被摸光就荒牌流局）。有什么自摸什么
    if (tsumo && g.players[seat].riichi) return false;
    const tile = tsumo ? g.players[seat].drawn! : g.callKind === 'chankan' ? g.kakanInfo!.tile : g.lastDiscard!.tile;
    const r = g.winResult(seat, tile, tsumo);
    return !!r && nellyDrawsLeft(g, seat) > 0 && teruWinValue(r, tsumo, seat === g.dealer) < nellyTarget(g, seat);
  }
  if (nellyTier(g, seat) <= 0 || g.isSealed(seat) || g.wall.remaining <= NELLY.late) return false;
  const p = g.players[seat];
  const turn = p.discards.length + 1;
  const due = nellyDue(g, seat);
  if (turn < due - 1) return true;
  const tile = tsumo ? p.drawn! : g.callKind === 'chankan' ? g.kakanInfo!.tile : g.lastDiscard!.tile;
  const r = g.winResult(seat, tile, tsumo);
  // 押 3 点：不到三倍满不和
  if (nellyTier(g, seat) >= 3) return !(p.riichi && turn >= due + NELLY.grace) && !!r && teruWinValue(r, tsumo, seat === g.dealer) < nellyTarget(g, seat);
  // 立直了摸到和了牌不和就只能打掉（振听），到了那一巡就和
  if (p.riichi || turn >= due + NELLY.grace || threats(g, seat).length) return false;
  return !!r && teruWinValue(r, tsumo, seat === g.dealer) < nellyTarget(g, seat);
}

// 照：这一手比天梯的下一层小，牌山还多，就先不和、等它长到下一层（正好是下一层、役满、比下一层大都和）
function teruWaits(g: Game, seat: number, tsumo: boolean): boolean {
  if (g.wall.remaining <= TERU.aiForceWin || g.isSealed(seat)) return false;
  const p = g.players[seat];
  const tile = tsumo ? p.drawn! : g.callKind === 'chankan' ? g.kakanInfo!.tile : g.lastDiscard!.tile;
  const r = g.winResult(seat, tile, tsumo);
  if (!r) return false;
  if (teruUnder(g, seat, r, tsumo)) {
    // 这一手怎么和都接不上（接得上的牌牌山里也没有了）：和小的重新起头，好过白白流局
    if (TERU.mode === 'points' && TERU.settle) {
      const rest = tsumo ? p.hand.filter((t) => t !== tile) : p.hand;
      const reach = TERU.wallAware ? teruWallHas(g) : undefined;
      const hand = rest.length % 3 === 1 ? rest : p.hand;
      // 要做大牌的局、牌山还多：不和这手小的（和了就是自己把连和断了），放过去，拆了往染手做
      if (teruOutlook(g, seat, hand, p.melds, reach ? { live: reach } : {}) === 0 && (p.riichi || !TERU.raise || !teruRaisable(g, seat, hand))) return !p.riichi && !!teruBuild(g, seat);
    }
    return true;
  }
  // 高目放过：这张和出来比“刚好高一档”还大，而别的听牌自摸正好，牌山还多，就等安目（她的能力会把那张送来）。
  // 立直了不放：放过以后荣和不了，两种听牌互相等来等去，常常一路等到流局把连和断掉
  if (TERU.mode !== 'points' || !TERU.skipBig || p.riichi || teruLadder(g, seat).level === 0 || g.wall.remaining <= TERU.aiForceWin + 12) return false;
  const value = teruWinValue(r, tsumo, seat === g.dealer);
  const mine = TERU.tight > 0 && value <= teruSoftCap(g, seat, true) ? 4 : value <= teruSoftCap(g, seat) ? 3 : 2;
  if (mine >= (TERU.tight > 0 ? 4 : 3)) return false;
  const hand = tsumo ? p.hand.filter((t) => t !== tile) : p.hand;
  const visible = visibleCounts(g, seat);
  // 等的那张要牌山里真有（她看得见牌山）：别人手里、王牌里的等不来
  const inWall = TERU.wallAware ? teruWallHas(g) : () => true;
  return teruOutlook(g, seat, hand.length % 3 === 1 ? hand : p.hand, p.melds, { tsumoOnly: true, live: (k) => k !== kindOf(tile) && visible[k] < 4 && inWall(k) }) > mine;
}

// 13 张的手荣和各听牌是天梯的第几层（振听、没役的不算；riichi：算上立直一番）
function ronTiers(g: Game, seat: number, hand: TileId[], riichi: boolean): Set<number> {
  return new Set(ronResults(g, seat, hand, riichi).map(teruTier));
}

// 13 张的手荣和各听牌的结算（振听、没役的不算；riichi：算上立直一番）
function ronResults(g: Game, seat: number, hand: TileId[], riichi: boolean, tsumo = false): WinResult[] {
  const p = g.players[seat];
  const waits = waitingKinds(toCounts(hand), p.melds.length);
  const out: WinResult[] = [];
  if (!tsumo && waits.some((k) => p.discards.some((d) => kindOf(d.tile) === k))) return out;
  const dora = g.wall.visibleDoraIndicators().map(kindOf);
  for (const k of waits) {
    const tile = k * 4 + 3;
    const r = evaluateWin({
      closed: [...hand, tile],
      melds: p.melds,
      kuitan: g.rules.kuitan,
      winTile: tile,
      tsumo,
      seatWind: g.seatWind(seat),
      roundWind: EAST + g.roundWind,
      isDealer: seat === g.dealer,
      riichi: riichi && p.melds.every((m) => m.type === 'ankan'),
      doubleRiichi: false,
      ippatsu: false,
      doraIndicators: dora,
    });
    if (r) out.push(r);
  }
  return out;
}

// 13 张的手（默听或者立直）和了接不接得上天梯
// 打点递增的试验版分两档：2 是默听就接得上、而且是“刚好高一档”，1 是接得上
function teruHandFits(g: Game, seat: number, hand: TileId[]): number {
  if (TERU.mode === 'points' && TERU.dama) {
    const cap = teruSoftCap(g, seat);
    let best = 0;
    for (const riichi of [false, true]) {
      for (const tsumo of [false, true]) {
        for (const r of ronResults(g, seat, hand, riichi, tsumo)) {
          if (teruAccepts(g, seat, r, tsumo)) best = Math.max(best, !riichi && teruWinValue(r, tsumo, seat === g.dealer) <= cap ? 2 : 1);
        }
      }
    }
    return best;
  }
  if (TERU.mode !== 'ladder') return [...ronResults(g, seat, hand, false), ...ronResults(g, seat, hand, true)].some((r) => teruAccepts(g, seat, r, false)) ? 1 : 0;
  return [...ronTiers(g, seat, hand, false), ...ronTiers(g, seat, hand, true)].some((t) => teruFits(g, seat, t)) ? 1 : 0;
}

// ---------- 别人打牌后 ----------

function hasYakuhaiMeld(g: Game, seat: number): boolean {
  return g.players[seat].melds.some((m) => {
    const k = kindOf(m.tiles[0]);
    return m.type !== 'chi' && (isDragon(k) || k === g.seatWind(seat) || k === 27 + g.roundWind);
  });
}

// ---------- 薄墨初美 ----------

export const HATSUMI_AI = {
  push: 2, // 鸣出东北以后（西南当已经在手里）离听牌这么近就不弃和
  holdLate: 6, // 牌山剩这么多张以内，鸣出东北以后的小和也和
};

// 初美鸣出东北以后要留的西南（几种、各留几张）。能力被封印、被压住（这一局不送西南）时是 null
function kimonPlan(g: Game, seat: number, style: AiStyle): Map<number, number> | null {
  if (!style.winds || g.isSealed(seat) || g.quelled(seat)) return null;
  return hatsumiWindGoal(g, seat);
}

// 手里的计数加上还没来的西南（算向听用，张数可以超过 14 张：向听只看凑成的面子、搭子）
function withWinds(c: number[], goal: Map<number, number>): number[] {
  const x = c.slice();
  for (const [k, n] of goal) x[k] = Math.max(x[k], n);
  return x;
}

// ---------- 雀明华 ----------
// 她的牌是风给的：自风暗刻每局都在手里（到手的役），场风的第二张开局几巡之内一定来，南场成对的场风、客风还会长成暗刻。
// 所以和一般人算牌不一样：
// - 单张场风当对子算（第二张一定来），不打。算上它一样快时，先挑现在就快的打法
// - 听的就是要来的场风：一定摸得到，当最好的听牌
// - 南场成对的风：进张里算上能力送来的那份，不拆
// - 风牌多、数牌集中在一门时往混一色做（役牌加染手），鸣牌也不鸣别的花色
// - 自风暗刻不拆（弃和时照样拿它当安全牌）；不唱的局门前为主，唱着歌鸣牌进攻
// - 要不要弃和看现在真的差几张（要来的场风还没到手不算）
export const FUUJIN_AI = {
  sure: 20, // 听的就是要来的场风：进张多算这么多张
  flushMain: 5, // 数牌里最多的那一门有这么多张以上、
  flushOff: 3, // 别的花色只剩这么多张以内：往混一色做
};

// 场风的第二张这一局还会来、外面还有剩的：返回场风
function fuujinComing(g: Game, seat: number, style: AiStyle, visible: number[]): Kind | null {
  if (!style.fuujin) return null;
  const k = myeonghwaComing(g, seat);
  return k !== null && visible[k] < 4 ? k : null;
}

// 手里的计数加上要来的场风（手里不到两张时补一张；算向听用，张数可以超过 14 张）
function withComing(c: number[], k: Kind): number[] {
  if (c[k] >= 2) return c;
  const x = c.slice();
  x[k]++;
  return x;
}

// 往混一色做的那一门：数牌集中在一门、别的花色只剩几张。鸣过别的花色就做不成了
function fuujinSuit(g: Game, seat: number): number | null {
  const p = g.players[seat];
  const per = [0, 0, 0];
  for (const t of [...p.hand, ...p.melds.flatMap((m) => m.tiles)]) if (kindOf(t) < 27) per[Math.floor(kindOf(t) / 9)]++;
  const main = per.indexOf(Math.max(...per));
  if (p.melds.some((m) => m.tiles.some((t) => kindOf(t) < 27 && Math.floor(kindOf(t) / 9) !== main))) return null;
  const off = per[0] + per[1] + per[2] - per[main];
  return per[main] >= FUUJIN_AI.flushMain && off <= FUUJIN_AI.flushOff ? main : null;
}

// 初美：东北鸣出来、西南还没凑齐（能力接下来会送来）时，不是役满的和先不和，等小四喜。
// 牌山快摸完了、鸣满四副（留不下西南）时有什么和什么
function hatsumiHolds(g: Game, seat: number, style: AiStyle, tsumo: boolean): boolean {
  if (!kimonPlan(g, seat, style) || !hatsumiWindsComing(g, seat) || g.wall.remaining <= HATSUMI_AI.holdLate) return false;
  const p = g.players[seat];
  if (p.melds.length > 3) return false;
  const tile = tsumo ? p.drawn! : g.callKind === 'chankan' ? g.kakanInfo!.tile : g.lastDiscard!.tile;
  const r = g.winResult(seat, tile, tsumo);
  return !!r && r.yakuman === 0;
}

// 初美坐北家、东北还没鸣齐：东风、北风还要几副副露的位置（还没鸣、手里有两张以上、外面还有剩的才算碰得到）。
// 有一种已经碰不到了（这一局鸣不出东北）就是 0
function hatsumiSlotsNeeded(g: Game, seat: number): number {
  if (!hatsumiNorth(g, seat) || g.quelled(seat)) return 0;
  const p = g.players[seat];
  const visible = visibleCounts(g, seat);
  let need = 0;
  for (const k of [EAST, NORTH]) {
    if (p.melds.some((m) => m.type !== 'chi' && kindOf(m.tiles[0]) === k)) continue;
    const have = p.hand.filter((t) => kindOf(t) === k).length;
    if (have < 2 || visible[k] >= 4) return 0;
    need++;
  }
  return need;
}

// 电脑的哩缚上以后：这一手和了番数不够（里宝牌看不到，不算）、牌山还多，先不和
function riiHolds(g: Game, seat: number, tsumo: boolean): boolean {
  if (g.abilities[seat]?.id !== 'rii' || g.manual[seat] || riiBind(g, seat) === null) return false;
  const p = g.players[seat];
  const tile = tsumo ? p.drawn : g.callKind === 'chankan' ? g.kakanInfo?.tile : g.lastDiscard?.tile;
  if (tile === null || tile === undefined) return false;
  const r = g.winResult(seat, tile, tsumo);
  return !!r && riiHoldsShort(g, seat, r.han - r.ura, r.yakuman);
}

// 电脑的姬子坐庄、这一局没有钥匙、钥匙记在同一局后面的本场：连庄去够它
function himekoChase(g: Game, seat: number, style: AiStyle): boolean {
  return !!style.twin && seat === g.dealer && himekoKeyAhead(g, seat) !== null;
}

function chooseCall(g: Game, seat: number, legal: Action[], style: AiStyle): Action {
  const pass = legal.find((a) => a.type === 'pass')!;
  // 电脑的哩缚上以后门清做（留着立直、门清自摸的番），不吃不碰不杠；番数不够的荣和先不和
  if (g.abilities[seat]?.id === 'rii' && !g.manual[seat] && riiBind(g, seat) !== null) {
    const ron = legal.find((a) => a.type === 'ron');
    return ron && !riiHolds(g, seat, false) && !allLastHold(g, seat, false) ? ron : pass;
  }
  // 姬子钥匙的那一局：门清自摸才是那副牌的番数，不鸣牌也不荣和
  if (style.twin && himekoPlan(g, seat)) return pass;
  // 佳织的新手运：役满听牌的局不鸣牌，能荣和就和
  if (style.beginner && kaoriYakuman(g, seat)) return legal.find((a) => a.type === 'ron') ?? pass;
  // 爱丽丝画着手绘板：不鸣牌（一鸣就碎），能荣和照样和
  if (aislinnPlan(g, seat)) return legal.find((a) => a.type === 'ron') ?? pass;
  // 由晖子左手的局：门清立直才保证满贯，不鸣牌；荣和不到满贯不和，等自摸
  if (style.leftHand && yukikoLeftActive(g, seat)) {
    const ron = legal.find((a) => a.type === 'ron');
    return ron && yukikoRonOk(g, seat, g.callKind === 'chankan' ? g.kakanInfo!.tile : g.lastDiscard!.tile) ? ron : pass;
  }
  // 淡的星符汇聚：门清做大七星，不鸣牌
  if (style.cornerKan && awaiStarPlan(g, seat)) {
    const ron = legal.find((a) => a.type === 'ron');
    return ron && (g.wall.remaining < 4 || g.winResult(seat, g.lastDiscard!.tile, false)?.yakuman) ? ron : pass;
  }
  const ron = legal.find((a) => a.type === 'ron');
  // 淡：等转角暗杠自摸，不荣和
  if (ron && !(style.cornerKan && awaiWaitingForCorner(g, seat) !== null) && !(style.streak && teruWaits(g, seat, false)) && !(style.waves && nellyHolds(g, seat, false)) && !growHolds(g, seat, style, false) && !seraHolds(g, seat, style, false) && !koromoHolds(g, seat, style, false) && !hatsumiHolds(g, seat, style, false) && !allLastHold(g, seat, false)) return ron;
  // 涅莉押了运势的局不鸣牌，门清做大
  if (style.waves && nellyTier(g, seat) > 0) return pass;
  // 玄的宝牌还在：最多鸣两副露（手里牌太少就拿不住送来的宝牌）
  if (style.keepDora && !kuroLost(g, seat) && g.players[seat].melds.length >= KURO_MAX_MELDS) return pass;
  // 小莳的建御雷神：门清立直才有威压，不鸣牌。稻荷神：进张几乎张张有用，门清立直多半一发自摸，也不鸣
  const god = style.gods ? komakiActiveGod(g, seat) : null;
  if (god === 'take' || god === 'inari') return pass;
  // 照：起胡以后门清做（副露了没有自摸、立直的番，打点抬不上去）
  if (style.streak && TERU.mode === 'points' && TERU.menzen && !g.isSealed(seat) && teruMirrored(g, seat) && teruLadder(g, seat).level > 0) return pass;
  // 照：起胡以后，只有“鸣了就听牌、和出来刚好高一档”才吃碰（前几次要的打点小，副露的断幺九、役牌、三色、一气、混一色正好）
  if (style.streak && TERU.mode === 'points' && TERU.callSoft && !g.isSealed(seat) && teruMirrored(g, seat) && teruLadder(g, seat).level > 0) {
    const me = g.players[seat];
    const called = g.lastDiscard!.tile;
    for (const a of legal) {
      if (a.type !== 'pon' && a.type !== 'chi') continue;
      const melds = [...me.melds, { type: a.type, tiles: [...a.tiles, called], calledTile: called, from: g.lastDiscard!.seat }];
      const rest = me.hand.filter((t) => !a.tiles.includes(t));
      const tried = new Set<number>();
      for (const d of rest) {
        if (tried.has(kindOf(d))) continue;
        tried.add(kindOf(d));
        if (teruOutlook(g, seat, rest.filter((t) => t !== d), melds) >= 3) return a;
      }
    }
    return pass;
  }
  // 透华治水：牌局平静如水，自己也不鸣
  if (tokaChisui(g, seat)) return pass;
  // 郝慧宇：番种的面子才鸣，而且鸣了日麻还有役（不然和不了）
  if (style.gb) {
    const plan = g.callKind === 'discard' ? huiyuPlan(g, seat, false) : null;
    const tile = g.lastDiscard?.tile;
    if (plan && tile !== undefined) {
      for (const a of legal) {
        if ((a.type === 'chi' || a.type === 'pon') && huiyuCallOk(g, seat, plan, a.tiles, tile, a.type)) return a;
      }
    }
    if (plan) return pass;
  }

  const p = g.players[seat];
  const tile = g.lastDiscard!.tile;
  const k = kindOf(tile);
  const counts = toCounts(p.hand);
  const cur = shanten(counts, p.melds.length);

  // 衣听牌、海底归她：鸣一手不退向听的牌，把海底错开
  const koromo = !p.riichi && !style.haitei ? koromoHaiteiSeat(g, seat, scouting(g, seat, style)) : null;
  if (koromo !== null) {
    for (const a of legal) {
      if ((a.type !== 'pon' && a.type !== 'chi') || (seat + g.wall.live.length) % 4 === koromo) continue;
      const c = counts.slice();
      for (const t of a.tiles) c[kindOf(t)]--;
      if (shanten(c, p.melds.length + 1) <= cur) return a;
    }
  }

  const kan = legal.find((a) => a.type === 'daiminkan');
  // 咲：感觉到的杠材再过一两次摸牌就到她手里，自己吃、碰、大明杠都会把它错开：杠了就开花的大明杠照杠，别的不鸣
  const kanAhead = style.rinshan && !g.isSealed(seat) && sakiKanAhead(g, seat).length > 0;
  if (kan && style.rinshan) {
    const after = counts.slice();
    after[k] = 0;
    if (sakiKanOk(g, seat, after, p.melds.length + 1) && (!kanAhead || bloomGap(after.slice(), p.melds.length + 1, sakiLine(g, seat)) === 0)) return kan;
  } else if (kan && style.kanEager) return kan;
  if (kanAhead) return pass;
  // 初美：坐北家的局风牌能碰就碰、能杠就杠（东北鸣出来才有里鬼门）。
  // 不坐北家的局没有鬼门，客风碰了没役，照一般的打法（役牌风照样碰）
  const windy = style.winds && !g.isSealed(seat) && hatsumiNorth(g, seat);
  if (windy && isWind(k)) return kan ?? legal.find((a) => a.type === 'pon') ?? pass;

  const yakuhai = isDragon(k) || k === g.seatWind(seat) || k === 27 + g.roundWind;
  const tanyaoOk =
    isSimple(k) &&
    p.melds.every((m) => m.tiles.every((t) => isSimple(kindOf(t)))) &&
    p.hand.filter((t) => isYaochu(kindOf(t))).length <= 1;

  // 怜：一巡先见看到这一巡里别人要和（自摸，或者别家放铳），鸣一手把摸牌顺序错开：演算过鸣了就没人和才鸣。
  // 鸣牌不退向听；鸣了没役（自己和不了）的只在别人那一手进账 TOKI.shiftBig 以上时才鸣
  // 玩家操作的怜托管时不替玩家错开（和不替玩家读铳牌一样）
  if (style.foresightShift && !g.isSealed(seat) && !g.manual[seat] && !p.riichi && foresees(g, seat)) {
    const calls = legal.filter((a) => a.type === 'chi' || a.type === 'pon');
    const seen = calls.length ? forecastOthersWin(g, seat, pass) : null;
    if (seen) {
      for (const a of calls) {
        const yaku = (a.type === 'pon' && yakuhai) || tanyaoOk || hasYakuhaiMeld(g, seat);
        if (!yaku && seen.gain < TOKI.shiftBig) continue;
        // 鸣了以后打哪张也一起演算好（鸣完那一手照这张打，演算和真的牌局才对得上）
        const tile = forecastShift(g, seat, a, cur);
        if (tile === null) continue;
        shiftPlans.set(g, { key: shiftKey(g, seat, p.melds.length + 1), tile });
        return a;
      }
    }
  }

  // 怜：先见到自己下一张有用的话，就不鸣牌打乱顺序
  if (style.useForesight && !g.isSealed(seat) && foresees(g, seat)) {
    const mine = forecastNextDraw(g, seat);
    if (mine !== null) {
      const c = counts.slice();
      c[kindOf(mine)]++;
      if (shanten(c, p.melds.length) < cur) return pass;
    }
  }
  // 初美东北都鸣出来以后奔小四喜（役满），什么都能鸣。西南会送来，当它们已经在手里算向听；
  // 鸣满四副就留不下西南，第四副不鸣
  const kimonGoal = kimonPlan(g, seat, style);
  const kimon = !!style.winds && !g.isSealed(seat) && hatsumiOpen(g, seat);
  // 明华：场风的第二张还会来，单张场风当对子算
  const comingCall = style.fuujin ? fuujinComing(g, seat, style, visibleCounts(g, seat)) : null;
  const callVirt = kimonGoal ? (c: number[]) => withWinds(c, kimonGoal) : comingCall !== null ? (c: number[]) => withComing(c, comingCall) : null;
  const callSh = callVirt ? (c: number[], m: number) => shanten(callVirt(c), m) : shanten;
  const callCur = callVirt ? callSh(counts, p.melds.length) : cur;
  // 坐北家、东北还没鸣齐：东北还碰得到时，别的牌最多鸣到还留得下东北和西南（副露一共三副，手里留西刻、南对）
  const enSlots = style.winds && !g.isSealed(seat) && !kimon ? hatsumiSlotsNeeded(g, seat) : 0;
  // 明华：自风暗刻在手里，役已经有了。唱着歌的局不退向听就鸣（进攻）；
  // 不唱的局门前为主，鸣过了、或者一向听以内（鸣了就听牌）才鸣
  const fuujinOpen = !!style.fuujin && myeonghwaYaku(g, seat) && (myeonghwaSinging(g, seat) > 0 || p.melds.length > 0 || callCur <= 1);
  // 能力起作用的局不唱时：还没鸣过、离听牌两向听以上就不鸣（场风也不碰，门前留着立直、染手的番）
  const fuujinClosed = !!style.fuujin && g.active(seat)?.id === 'myeonghwa' && myeonghwaYaku(g, seat) && !fuujinOpen;
  // 往混一色做时不鸣别的花色
  const fuujinFlush = style.fuujin ? fuujinSuit(g, seat) : null;
  const yakuSecured = hasYakuhaiMeld(g, seat) || kimon || fuujinOpen;
  // 真子：手里别的花色只剩两张以内，染手那门和字牌能鸣（混一色）；爽开了红云、白云、黑云、海神威，霞请神后，宥也一样
  // 霞请神后做绝掉的那门，宥做万子
  const sealedMe = g.isSealed(seat);
  const dye =
    style.memory && !sealedMe
      ? makoSuit(g, seat)
      : style.clouds
        ? sawayaFocus(g, seat)?.suit ?? null
        : style.suitFocus
          ? kasumiSuit(g, seat)
          : style.warm && !sealedMe
            ? 0
            : null;
  const inDye = (t: TileId) => dye !== null && (kindOf(t) >= 27 || Math.floor(kindOf(t) / 9) === dye);
  const honitsuOk =
    dye !== null && inDye(tile) && p.melds.every((m) => m.tiles.every(inDye)) && p.hand.filter((t) => !inDye(t)).length <= 2;

  // 衣：海底路线上（海底归她）不吃不碰，免得把它挪走；
  // 一向听以内、海底不归她时，能一手吃碰听牌、又让最后一张轮到自己的就鸣（海底挪移）
  if (style.haitei && !p.riichi && !sealedMe && koromoRouteOn(g, seat)) return pass;
  if (style.haitei && !p.riichi && !sealedMe && cur <= 1 && koromoHaiteiOn(g, seat)) {
    const last = g.wall.live.length - 1;
    if (cur === 0 && (g.lastDiscard!.seat + 1 + last) % 4 === seat) return pass;
    // 海底挪移：鸣完打一张，下一张由下家摸，最后一张正好轮到自己（海底是役，无役也鸣）
    if (last >= 4 && (seat + 1 + last) % 4 === seat) {
      for (const a of legal) {
        if (a.type !== 'pon' && a.type !== 'chi') continue;
        const c = counts.slice();
        for (const t of a.tiles) c[kindOf(t)]--;
        if (shanten(c, p.melds.length + 1) === 0) return a;
      }
    }
  }

  // 恭子：桌上有能力起作用的人，就鸣牌打乱流向（不退向听就鸣；有能力的人立直了，没役也鸣）
  // 浩子：手绘板画着、一发巡里的先见，有役、不退向听就鸣打断
  const scout = scouting(g, seat, style) ? hirokoDisrupt(g, seat) : null;
  const disrupt = (style.disrupt && !g.isSealed(seat) && g.wall.remaining >= KYOUKO.aiMinWall && kyoukoTargets(g, seat).length > 0) || !!scout?.urgent;
  // 浩子不为打断做没役的鸣牌（鸣了和不了，只会一直放铳）
  const disruptAny = !!style.disrupt && disrupt && kyoukoTargets(g, seat).some((s) => g.seesRiichi(s, seat));
  // 恭子看得穿咲：咲感觉到的杠材照现在的牌序还是咲摸，鸣一手不退向听的牌就把它错开（没役也鸣；退向听的不鸣）
  const dodge = !!style.disrupt && g.active(seat)?.id === 'kyouko' && [0, 1, 2, 3].some((s) => s !== seat && g.abilities[s]?.id === 'saki' && sakiKanAhead(g, s).length > 0);
  // 纯：别人立直了、牌山还多时，有役不退向听就鸣，错开流向（别人一巡不进张，立直的人摸不到和了牌）
  const jam = !!style.jam && !sealedMe && g.wall.remaining >= JUN.aiMinWall && [0, 1, 2, 3].some((s) => s !== seat && g.seesRiichi(s, seat));
  // 智叶：别人连庄的局，碰了能跳过庄家摸牌的，有役不退向听就碰（斩连庄）
  const cut = !!style.iai && !p.riichi && g.wall.remaining >= JUN.aiMinWall && satohaCutsDealer(g, seat, g.lastDiscard!.seat);

  // 优希不坐庄的东场以和牌为先；照要和 1 番、2 番的时候小牌快和：向听多也吃
  const speedy =
    style.speed ||
    kimon ||
    (style.kuromame && !g.isSealed(seat) && haruRush(g, seat)) ||
    (style.eastWind && seat !== g.dealer && yuukiActive(g, seat)) ||
    (style.streak && teruMirrored(g, seat) && teruCheapNext(g, seat)) ||
    // 照连和起来了：另外三家抢和小牌
    teruRising(g, seat) !== null ||
    // 姬子坐庄去够后面本场的钥匙：先和小牌连庄
    himekoChase(g, seat, style) ||
    // 摇杏：一场还没和过，进了南场就鸣牌求快和（不想一局都没和）
    (!!style.yakitori && g.roundWind >= 1 && !wonThisGame(g, seat)) ||
    // 憩：别人连和起来了，抢和小牌一发止住
    (!!style.stopStreak && !sealedMe && keiStreaker(g, seat) !== null);

  // 照没起胡：役牌能碰就碰（不退向听），先和一个 1000 点
  const teruStart = style.streak && TERU.mode === 'points' && TERU.cheapStart && !sealedMe && teruMirrored(g, seat) && teruLadder(g, seat).level === 0;
  // 诚子：对子多、还没吃过，就奔对对和，能碰就碰（碰了不退向听也碰，多钓一条鱼）
  const pairs = counts.filter((n) => n >= 2).length;
  const toitoi = style.fish && p.melds.every((m) => m.type !== 'chi') && pairs + p.melds.length >= 4;
  // 丰音：副露两次以上、有役就奔友引（四副露单骑，开着哪一种六曜都会自摸），不退向听就鸣
  const tomobiki = style.rokuyou && !sealedMe && yakuSecured && p.melds.length >= 2;
  // 誓子：牌山快摸完、还没听牌，一鸣就听牌的就鸣（没役也鸣，凑形式听牌躲流局罚符）
  if (style.formalTenpai && cur >= 1 && g.wall.remaining <= USUZAN_AI.formalWall) {
    for (const a of legal) {
      if (a.type !== 'pon' && a.type !== 'chi') continue;
      const c = counts.slice();
      for (const t of a.tiles) c[kindOf(t)]--;
      if (shanten(c, p.melds.length + 1) === 0) return a;
    }
  }
  if (fuujinClosed) return pass;
  let best: Action = pass;
  let bestSh = callCur;
  for (const a of legal) {
    if (a.type !== 'pon' && a.type !== 'chi') continue;
    if (kimonGoal && p.melds.length >= 3) continue;
    if (fuujinFlush !== null && k < 27 && Math.floor(k / 9) !== fuujinFlush) continue;
    if (enSlots && p.melds.length + 1 + enSlots > 3) continue;
    if (a.type === 'pon' && !(yakuhai || tanyaoOk || yakuSecured || toitoi || disruptAny || dodge || honitsuOk)) continue;
    if (a.type === 'chi' && !(tanyaoOk || yakuSecured || disruptAny || dodge || honitsuOk)) continue;
    if (a.type === 'chi' && toitoi) continue;
    // 夕：门清做大，不吃，只碰役牌
    if (style.firepower && (a.type === 'chi' || !yakuhai)) continue;
    // 憧：速攻，向听多也吃
    if (a.type === 'chi' && !yakuSecured && cur > 2 && !speedy && !disrupt && !jam && !dodge) continue;
    const c = counts.slice();
    for (const t of a.tiles) c[kindOf(t)]--;
    const sh = callSh(c, p.melds.length + 1);
    if (sh < bestSh || ((style.fish && a.type === 'pon') || disrupt || dodge || jam || (cut && a.type === 'pon') || tomobiki || (teruStart && a.type === 'pon' && yakuhai)) && sh <= callCur && best === pass) {
      best = a;
      bestSh = sh;
    }
  }
  return best;
}
