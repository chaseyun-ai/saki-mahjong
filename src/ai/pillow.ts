import type { AiStyle } from '../abilities/characters';
import { type PillowStep, heldKey, ryuukaGuided, ryuukaRouteLost, ryuukaRouteStep, ryuukaSeeking, ryuukaSetRoute, ryuukaSkipSeek } from '../abilities/ryuuka';
import { cloneGame } from '../engine/clone';
import type { Action, Game } from '../engine/game';
import type { Meld } from '../engine/score';
import { shanten, waitingKinds } from '../engine/shanten';
import { CHUN, EAST, HAKU, HATSU, type Kind, type TileId, YAOCHU_KINDS, isRed, isSimple, kindOf, toCounts } from '../engine/tiles';
import { chooseAction, choosePlain } from './ai';
import { forecasting, styleOf } from './forecast';

// 怜的膝枕：枕神怜替龙华把这一局提前打完，找她这一局和牌的打法。
// - 牌山一张不动：演算在复制的牌局上做（cloneGame），别人照电脑的打法打，正式的牌局一点不碰
// - 龙华自己的打法（「先见」打法，pillowTurn / pillowCall）：看得见自己之后会摸到的牌（按没人鸣牌算），
//   手牌加上之后摸的牌最早什么时候凑得出和牌形，就照那个最早的打；不打会放铳的牌；鸣牌只在能更早和的时候鸣
// - 一遍没和到就换：在这一遍里她做过决定的地方改一手（鸣了 / 不鸣、打一张会被别人鸣走的牌、立直 / 不立直），
//   从那个地方接着打完。改一手不行再改两手，直到找到和牌的打法，或者试够了次数（PILLOW.tries）
// - 演算和正式牌局用同一副牌山、同一个随机数，别人又都是电脑：照着找到的路线打，正式牌局会和演算一模一样地打完
export const PILLOW = {
  tries: 240, // 最多演算几遍（改一手接着打也算一遍）
  acts: 36000, // 演算里所有人合计最多做几次决定（一整局大约 80 次）
  rounds: 3, // 从头打的那一遍没和到时，照这一遍实际摸到的牌再从头打，最多再打几遍
};

// 电脑的龙华借了膝枕，又没有人替她先演算（测试、脚本）：她第一次要做决定时一口气算完，次数比玩家少。
// 界面上（App）和团体赛、个人赛后台的别桌（PillowPending）都是一小段一小段地照 PILLOW 算完再往下打
export const PILLOW_AI = { tries: 60, acts: 9000 };

// ---------- 凑不凑得出和牌形 ----------
// 问的是「这一堆牌（手牌加上之后摸的牌）里挑得出 need 组面子加一对雀头吗」，不是「这一手和了没有」：多出来的牌是要打掉的

// 一门数牌（9 种，每种 0–4 张）里凑得出哪些（面子数 m，雀头数 h）：位集，第 m*2+h 位
const suitMemo = new Map<number, number>();

function suitSets(c: readonly number[], off: number): number {
  let key = 0;
  for (let i = 0; i < 9; i++) key = key * 5 + Math.min(4, c[off + i]);
  const hit = suitMemo.get(key);
  if (hit !== undefined) return hit;
  // 从小到大一种一种看。状态：a 个顺子等着这一张当第三张，b 个等着当第二张，已经定下 m 组面子、h 个雀头
  let cur = new Set<number>([0]);
  for (let i = 0; i < 9; i++) {
    const n = Math.min(4, c[off + i]);
    const next = new Set<number>();
    for (const s of cur) {
      const h = s & 1;
      const m = (s >> 1) % 5;
      const b = Math.floor((s >> 1) / 5) % 5;
      const a = Math.floor((s >> 1) / 25);
      const rest = n - a - b;
      if (rest < 0) continue;
      for (let x = 0; x <= 1 && 3 * x <= rest; x++) {
        for (let y = 0; y <= 1 - h && 3 * x + 2 * y <= rest; y++) {
          const maxRun = i <= 6 ? rest - 3 * x - 2 * y : 0;
          for (let r = 0; r <= maxRun && m + x + r <= 4; r++) next.add((((b * 5 + r) * 5 + (m + x + r)) << 1) | (h + y));
        }
      }
    }
    cur = next;
  }
  let out = 0;
  for (const s of cur) out |= 1 << (((s >> 1) % 5) * 2 + (s & 1));
  suitMemo.set(key, out);
  return out;
}

// 两堆牌各自凑得出的（面子数，雀头数）合起来
function joinSets(x: number, y: number): number {
  let out = 0;
  for (let i = 0; i < 10; i++) {
    if (!((x >> i) & 1)) continue;
    for (let j = 0; j < 10; j++) {
      if (!((y >> j) & 1)) continue;
      const m = (i >> 1) + (j >> 1);
      const h = (i & 1) + (j & 1);
      if (m <= 4 && h <= 1) out |= 1 << (m * 2 + h);
    }
  }
  return out;
}

// 这堆牌里凑得出 need 组面子加一对雀头
function hasStd(c: readonly number[], need: number): boolean {
  if (need < 0) return false;
  // 字牌：只能凑刻子、对子
  let trip = 0;
  let pair = 0;
  for (let k = 27; k < 34; k++) {
    if (c[k] >= 3) trip++;
    if (c[k] >= 2) pair++;
  }
  let sets = 0;
  for (let m = 0; m <= Math.min(4, trip); m++) {
    sets |= 1 << (m * 2);
    if (pair > m) sets |= 1 << (m * 2 + 1);
  }
  for (let s = 0; s < 3; s++) sets = joinSets(sets, suitSets(c, s * 9));
  return ((sets >> (need * 2 + 1)) & 1) === 1;
}

const sevenPairs = (c: readonly number[]) => c.reduce((n, x) => n + (x >= 2 ? 1 : 0), 0) >= 7;
const orphans = (c: readonly number[]) => YAOCHU_KINDS.every((k) => c[k] >= 1) && YAOCHU_KINDS.some((k) => c[k] >= 2);

const only = (c: readonly number[], keep: (k: Kind) => boolean) => c.map((n, k) => (keep(k) ? n : 0));

// 这副副露下，一堆牌里凑不凑得出「和得了」的形：门清什么形都行（自摸就有役）；
// 鸣过牌要有役：役牌、断幺、混一色、对对和里凑得出一样才算
function makeOk(g: Game, seat: number, melds: readonly Meld[]): (c: number[]) => boolean {
  const need = 4 - melds.length;
  if (melds.every((m) => m.type === 'ankan')) return (c) => hasStd(c, need) || (need === 4 && (sevenPairs(c) || orphans(c)));
  const yaku = [...new Set([HAKU, HATSU, CHUN, EAST + g.roundWind, g.seatWind(seat)])];
  if (melds.some((m) => m.type !== 'chi' && yaku.includes(kindOf(m.tiles[0])))) return (c) => hasStd(c, need);
  const kinds = melds.flatMap((m) => m.tiles.map(kindOf));
  const modes: ((c: number[]) => boolean)[] = [];
  // 役牌：手里凑一组役牌的刻子
  modes.push((c) =>
    yaku.some((k) => {
      if (c[k] < 3) return false;
      c[k] -= 3;
      const ok = hasStd(c, need - 1);
      c[k] += 3;
      return ok;
    }),
  );
  if (g.rules.kuitan && kinds.every(isSimple)) modes.push((c) => hasStd(only(c, isSimple), need));
  for (let s = 0; s < 3; s++) {
    if (kinds.every((k) => k >= 27 || Math.floor(k / 9) === s)) modes.push((c) => hasStd(only(c, (k) => k >= 27 || Math.floor(k / 9) === s), need));
  }
  if (melds.every((m) => m.type !== 'chi')) {
    modes.push((c) => {
      let trip = 0;
      let pair = 0;
      for (let k = 0; k < 34; k++) {
        if (c[k] >= 3) trip++;
        if (c[k] >= 2) pair++;
      }
      return trip >= need && pair > need;
    });
  }
  return (c) => modes.some((f) => f(c));
}

// 她之后会摸到的牌（按没人鸣牌算）：牌山上从第 first 张起每隔四张
function ownDraws(g: Game, first: number): Kind[] {
  const out: Kind[] = [];
  for (let i = first; i < g.wall.live.length; i += 4) out.push(kindOf(g.wall.live[i]));
  return out;
}

// 手牌（counts，算完改回原样）加上之后摸的牌，最早摸到第几张凑得出和牌形（最少 from 张，最多看 limit 张）；凑不出是 Infinity
function finishIn(counts: number[], draws: readonly Kind[], ok: (c: number[]) => boolean, from: number, limit = draws.length): number {
  let out = Infinity;
  if (from === 0 && ok(counts)) return 0;
  let t = 0;
  while (t < draws.length && t < limit) {
    counts[draws[t++]]++;
    if (t >= from && ok(counts)) {
      out = t;
      break;
    }
  }
  for (let i = 0; i < t; i++) counts[draws[i]]--;
  return out;
}

// ---------- 「先见」打法 ----------

// 打这张会不会放铳（看得见别人的手牌：演算里放了铳这一遍就白打了，直接不打）
function dealsIn(g: Game, seat: number, a: Action, risky: Set<Kind>): boolean {
  if (a.type !== 'discard' || !risky.has(kindOf(a.tile))) return false;
  const c = cloneGame(g);
  c.act(seat, a);
  return c.phase === 'calls' && [0, 1, 2, 3].some((o) => o !== seat && c.legalActions(o).some((x) => x.type === 'ron'));
}

const waitsOfOthers = (g: Game, seat: number): Set<Kind> => {
  const out = new Set<Kind>();
  for (let o = 0; o < 4; o++) if (o !== seat) for (const k of g.waits(o)) out.add(k);
  return out;
};

// 普通打法挑的那一手要是会放铳，换一张不放铳的（向听最小的）
function guard(g: Game, seat: number, a: Action): Action {
  if (a.type !== 'discard') return a;
  const risky = waitsOfOthers(g, seat);
  if (!dealsIn(g, seat, a, risky)) return a;
  const p = g.players[seat];
  const counts = toCounts(p.hand);
  let best: Action | null = null;
  let bestSh = Infinity;
  for (const x of g.legalActions(seat)) {
    if (x.type !== 'discard' || x.riichi || dealsIn(g, seat, x, risky)) continue;
    counts[kindOf(x.tile)]--;
    const sh = shanten(counts, p.melds.length);
    counts[kindOf(x.tile)]++;
    if (sh < bestSh) {
      best = x;
      bestSh = sh;
    }
  }
  return best ?? a;
}

// 轮到她：能自摸就自摸；不然留住「最早凑得出和牌形」的那些牌，打掉用不上的。base 是普通打法会怎么打（凑不出和牌形时照它）
// seen：上一遍演算里她实际摸到的牌（从现在往后的），有的话照它算，比照牌山上的位置数更准（别人鸣牌、控场都已经算在里面）
export function pillowTurn(g: Game, seat: number, base: () => Action, seen?: readonly Kind[]): Action {
  const legal = g.legalActions(seat);
  const tsumo = legal.find((a) => a.type === 'tsumo');
  if (tsumo) return tsumo;
  const p = g.players[seat];
  const discards = legal.filter((a): a is Extract<Action, { type: 'discard' }> => a.type === 'discard' && !a.riichi);
  const kans = legal.filter((a) => a.type === 'ankan' || a.type === 'kakan');
  if (discards.length === 0) return base();
  if (discards.length === 1 && kans.length === 0) return discards[0];
  const draws = seen ?? ownDraws(g, 3);
  const ok = makeOk(g, seat, p.melds);
  const counts = toCounts(p.hand);
  const t0 = finishIn(counts, draws, ok, 1);
  // 开杠：摸了岭上牌以后能更早和才杠
  const rin = g.wall.rinshan[0];
  if (rin !== undefined) {
    for (const a of kans) {
      const k = a.type === 'ankan' ? a.kind : kindOf((a as Extract<Action, { type: 'kakan' }>).tile);
      const melds: Meld[] =
        a.type === 'ankan'
          ? [...p.melds, { type: 'ankan', tiles: p.hand.filter((t) => kindOf(t) === k) }]
          : p.melds.map((m) => (m.type === 'pon' && kindOf(m.tiles[0]) === k ? { ...m, type: 'kakan' as const } : m));
      const n = a.type === 'ankan' ? 4 : 1;
      counts[k] -= n;
      counts[kindOf(rin)]++;
      const tk = finishIn(counts, draws, makeOk(g, seat, melds), 0);
      counts[kindOf(rin)]--;
      counts[k] += n;
      if (tk < t0) return a;
    }
  }
  if (!Number.isFinite(t0)) return guard(g, seat, base());
  // 每种牌只看一张（赤牌另算）
  const had = new Set<number>();
  const cands = discards.filter((a) => {
    const key = kindOf(a.tile) * 2 + (isRed(a.tile) ? 1 : 0);
    if (had.has(key)) return false;
    had.add(key);
    return true;
  });
  const risky = waitsOfOthers(g, seat);
  for (let i = 0; i < t0; i++) counts[draws[i]]++;
  const rows = cands.map((a) => {
    const k = kindOf(a.tile);
    counts[k]--;
    const keeps = ok(counts);
    counts[k]++;
    return { a, k, keeps, bad: dealsIn(g, seat, a, risky), fin: keeps ? t0 : Infinity, sh: 0 };
  });
  for (let i = 0; i < t0; i++) counts[draws[i]]--;
  // 留得住最早那条路的牌都会放铳：不放铳的牌里各算各最早什么时候和
  if (!rows.some((r) => r.keeps && !r.bad)) {
    for (const r of rows) {
      if (r.bad || r.keeps) continue;
      counts[r.k]--;
      r.fin = finishIn(counts, draws, ok, 1);
      counts[r.k]++;
    }
  }
  for (const r of rows) {
    counts[r.k]--;
    r.sh = shanten(counts, p.melds.length);
    counts[r.k]++;
  }
  const rank = (r: (typeof rows)[number]) => [r.bad ? 1 : 0, r.fin, r.sh];
  const cmp = (x: number[], y: number[]) => x[0] - y[0] || (x[1] === y[1] ? 0 : x[1] < y[1] ? -1 : 1) || x[2] - y[2];
  rows.sort((x, y) => cmp(rank(x), rank(y)));
  const top = rows.filter((r) => cmp(rank(r), rank(rows[0])) === 0);
  let pick = top[0];
  if (top.length > 1) {
    // 一样好的里面照普通打法挑（安全度、宝牌它会看）；它想打的不在里面就打不是赤牌、离中间最远的
    const b = base();
    const same = b.type === 'discard' ? top.find((r) => r.a.tile === b.tile) ?? top.find((r) => r.k === kindOf(b.tile)) : undefined;
    const edge = (k: Kind) => (k >= 27 ? 5 : Math.abs((k % 9) - 4));
    pick = same ?? top.slice().sort((x, y) => Number(isRed(x.a.tile)) - Number(isRed(y.a.tile)) || edge(y.k) - edge(x.k))[0];
  }
  // 立直：听的牌正好是最早摸到的那张才立直（立了直手牌就不能再变）
  const riichi = legal.find((x) => x.type === 'discard' && x.riichi && x.tile === pick.a.tile);
  if (riichi && !pick.bad) {
    counts[pick.k]--;
    const waits = waitingKinds(counts, p.melds.length);
    counts[pick.k]++;
    const at = draws.findIndex((d) => waits.includes(d)) + 1;
    if (at >= 1 && at <= pick.fin) return riichi;
  }
  return pick.a;
}

// 鸣了以后最早摸到牌山上第几张能和（按之后没人再鸣牌算）；凑不出是 Infinity
function callFinish(g: Game, seat: number, a: Action, before: number): number {
  const p = g.players[seat];
  const tile = g.lastDiscard!.tile;
  const k = kindOf(tile);
  const counts = toCounts(p.hand);
  let meld: Meld;
  if (a.type === 'daiminkan') {
    const rin = g.wall.rinshan[0];
    if (rin === undefined) return Infinity;
    counts[k] -= 3;
    counts[kindOf(rin)]++;
    meld = { type: 'minkan', tiles: [tile, tile, tile, tile] };
  } else if (a.type === 'pon' || a.type === 'chi') {
    for (const t of a.tiles) counts[kindOf(t)]--;
    meld = { type: a.type, tiles: [...a.tiles, tile] };
  } else return Infinity;
  const ok = makeOk(g, seat, [...p.melds, meld]);
  // 岭上开花
  if (a.type === 'daiminkan' && ok(counts)) return -1;
  const draws = ownDraws(g, 3);
  // 只关心比 before 早的：之后的不用看
  const limit = Number.isFinite(before) ? Math.ceil((before - 3) / 4) + 1 : draws.length;
  let best = Infinity;
  // 鸣完要先打一张：每种打法各算一次，取最早的
  for (let d = 0; d < 34; d++) {
    if (counts[d] === 0 || (d === k && a.type !== 'daiminkan')) continue;
    counts[d]--;
    best = Math.min(best, finishIn(counts, draws, ok, 1, limit));
    counts[d]++;
  }
  return Number.isFinite(best) ? 3 + 4 * (best - 1) : Infinity;
}

// 别人打牌时过的话，最早摸到牌山上第几张能和
function passFinish(g: Game, seat: number, seen?: readonly Kind[]): number {
  const p = g.players[seat];
  const d = (seat - g.lastDiscard!.seat + 4) % 4;
  const t = finishIn(toCounts(p.hand), seen ?? ownDraws(g, d - 1), makeOk(g, seat, p.melds), 1);
  return Number.isFinite(t) ? d - 1 + 4 * (t - 1) : Infinity;
}

// 别人打了牌：能荣和就荣和；吃碰杠只在能比不鸣更早和的时候鸣
export function pillowCall(g: Game, seat: number, seen?: readonly Kind[]): Action {
  const legal = g.legalActions(seat);
  const ron = legal.find((a) => a.type === 'ron');
  if (ron) return ron;
  const pass = legal.find((a) => a.type === 'pass') ?? legal[0];
  if (g.callKind === 'chankan' || !g.lastDiscard) return pass;
  let best = pass;
  let bestAt = passFinish(g, seat, seen);
  for (const a of legal) {
    if (a.type !== 'pon' && a.type !== 'chi' && a.type !== 'daiminkan') continue;
    const at = callFinish(g, seat, a, bestAt);
    if (at < bestAt) {
      best = a;
      bestAt = at;
    }
  }
  return best;
}

// 普通打法想九种九牌流局（流了局就和不了了）：改成打一张向听最小的
function plainMove(g: Game, seat: number, style: AiStyle): Action {
  const a = choosePlain(cloneGame(g), seat, style);
  if (a.type !== 'kyuushu') return a;
  const p = g.players[seat];
  const counts = toCounts(p.hand);
  let best: Action = a;
  let bestSh = Infinity;
  for (const x of g.legalActions(seat)) {
    if (x.type !== 'discard' || x.riichi) continue;
    counts[kindOf(x.tile)]--;
    const sh = shanten(counts, p.melds.length);
    counts[kindOf(x.tile)]++;
    if (sh < bestSh) {
      best = x;
      bestSh = sh;
    }
  }
  return best;
}

// 照「先见」打法现在做什么。style：她平时的打法（凑不出和牌形时、一样好的牌里挑哪张时用）。
// 普通打法在复制的牌局上问：正式牌局的随机数一点不动（照路线打的时候不能多用随机数，不然和演算对不上）
function oracle(g: Game, seat: number, style: AiStyle, seen?: readonly Kind[]): Action {
  if (g.phase === 'calls') return pillowCall(g, seat, seen);
  let b: Action | null = null;
  return pillowTurn(g, seat, () => (b ??= plainMove(g, seat, style)), seen);
}

// 电脑打牌时先问这里（chooseAction）：这一局照膝枕的路线打就给路线上的这一步；
// 电脑的龙华（和路线被打乱以后）照「先见」打法；别的时候是 null，照平常的打
export function pillowAction(g: Game, seat: number, style: AiStyle): Action | null {
  // 电脑的龙华借了膝枕、界面没替她先演算（没有界面）：第一次要做决定时一口气算完。别人的演算里不算（怜的一巡先见里她照平常打）
  if (ryuukaSeeking(g, seat) && !forecasting()) {
    const r = findPillowRoute(g, seat, PILLOW_AI);
    ryuukaSetRoute(g, seat, r.win ? r.route : null);
  }
  const mode = ryuukaGuided(g, seat);
  if (!mode) return null;
  if (mode === 'route') {
    // 别人的演算里（怜的一巡先见）：膝枕演算的时候还没有路线，她在别人的演算里是照平常打的；这里也一样，两边才对得上
    if (forecasting()) return null;
    const a = ryuukaRouteStep(g, seat);
    if (a) return a;
    ryuukaRouteLost(g, seat);
  }
  return oracle(g, seat, style);
}

// ---------- 演算 ----------

export interface PillowOpts {
  // 别人怎么打（默认照各自角色的电脑打法）。界面把正式牌局里用的那一套传进来，演算才和正式牌局一样
  others?: (g: Game, seat: number) => Action;
  tries?: number;
  acts?: number;
}

export interface PillowResult {
  win: boolean;
  route: PillowStep[]; // 找到的路线（没找到是空的）
  final: Game | null; // 照路线打完的那个牌局（复制品，停在和牌的那一刻）；没找到是 null
  tries: number; // 演算了几遍
  acts: number; // 演算里一共做了几次决定
}

// 她在演算里做的一次决定：当时的牌局（复制品）、之前的路线、做了什么
interface Decision {
  snap: Game;
  steps: PillowStep[];
  act: Action;
}

// 等着演算的一遍：从 snap 这个局面起，第一手照 force 做（没有就全照打法）
interface Attempt {
  snap: Game;
  steps: PillowStep[];
  force?: Action;
  depth: number; // 改了几手
  plain: boolean; // 她照普通打法打（不是「先见」打法）
  quiet?: boolean; // force 是「打一张想让别人鸣走的牌」：没人鸣就不用往下打了，和原来那一遍一样
  hint?: TileId[]; // 上一遍从头打到尾她实际摸到的牌：这一遍照着它算（摸到的牌对不上了就不再用）
  round?: number; // 照上一遍摸到的牌重打的第几遍
}

const isCall = (a: Action) => a.type === 'pon' || a.type === 'chi' || a.type === 'daiminkan';

// 这张牌打出去谁能鸣（不看他愿不愿意）：碰、杠看手里有几张，吃只有下家
function callers(g: Game, seat: number, k: Kind): string {
  if (g.wall.remaining === 0) return '';
  let out = '';
  for (let d = 1; d <= 3; d++) {
    const o = (seat + d) % 4;
    const q = g.players[o];
    if (q.riichi) continue;
    const c = toCounts(q.hand);
    if (c[k] >= 2) out += `${o}p`;
    if (d === 1 && k < 27) {
      const n = k % 9;
      if ((n >= 2 && c[k - 2] && c[k - 1]) || (n >= 1 && n <= 7 && c[k - 1] && c[k + 1]) || (n <= 6 && c[k + 1] && c[k + 2])) out += `${o}c`;
    }
  }
  return out;
}

export class PillowSearch {
  readonly result: PillowResult = { win: false, route: [], final: null, tries: 0, acts: 0 };
  done = false;
  private queue: Attempt[] = [];
  private readonly others: (g: Game, seat: number) => Action;
  private readonly style: AiStyle;
  private readonly maxTries: number;
  private readonly maxActs: number;

  // g：现在的牌局（不会被改）。配牌后（postdeal）或者牌局中都可以
  constructor(g: Game, private readonly seat: number, opts: PillowOpts = {}) {
    this.others = opts.others ?? ((c, s) => chooseAction(c, s, styleOf(c, s)));
    this.style = styleOf(g, seat);
    this.maxTries = opts.tries ?? PILLOW.tries;
    this.maxActs = opts.acts ?? PILLOW.acts;
    const root = cloneGame(g);
    // 电脑的龙华等着演算的话：复制品里不再等（复制品里问到她时不会又演算一遍）
    ryuukaSkipSeek(root, seat);
    this.queue.push({ snap: root, steps: [], depth: 0, plain: false });
    this.queue.push({ snap: root, steps: [], depth: 0, plain: true });
  }

  // 演算 ms 毫秒（至少一遍）。界面一帧一帧地叫，不卡住画面
  run(ms = Infinity): PillowResult {
    const until = performance.now() + ms;
    do this.step();
    while (!this.done && performance.now() < until);
    return this.result;
  }

  // 演算一遍
  step(): void {
    if (this.done) return;
    const at = this.queue.shift();
    if (!at || this.result.tries >= this.maxTries || this.result.acts >= this.maxActs) {
      this.done = true;
      return;
    }
    this.result.tries++;
    const c = cloneGame(at.snap);
    const steps = at.steps.slice();
    const decisions: Decision[] = [];
    const drew: TileId[] = [];
    const quietEnd = this.play(c, steps, decisions, at, drew);
    if (c.roundResult?.kind === 'win' && c.roundResult.wins.some((w) => w.seat === this.seat)) {
      this.result.win = true;
      this.result.route = steps;
      this.result.final = c;
      this.done = true;
      this.queue = [];
      return;
    }
    if (!quietEnd) this.branch(decisions, at, c);
    // 从头打的那一遍没和到：她实际摸到了什么现在知道了，照着它再从头打一遍（摸到的牌和上一遍一样就不用了）
    const round = at.round ?? 0;
    if (at.depth === 0 && !at.plain && round < PILLOW.rounds && drew.join() !== (at.hint ?? []).join()) this.queue.unshift({ ...at, hint: drew, round: round + 1 });
    if (this.queue.length === 0) this.done = true;
  }

  // 把这一遍打完。返回 true：改的那一手没起作用（没人鸣），中途停了
  private play(c: Game, steps: PillowStep[], decisions: Decision[], at: Attempt, drew: TileId[]): boolean {
    const seat = this.seat;
    // 上一遍摸到的牌还对得上（这一遍到现在摸到的每一张都和上一遍一样）
    let onTrack = !!at.hint;
    const seen = () => (onTrack ? at.hint!.slice(drew.length).map(kindOf) : undefined);
    let force = at.force;
    // 改的那一手是「打一张想让别人鸣走的牌」：盯着这张牌有没有人鸣
    let watch = false;
    let called = false;
    const decide = () => {
      const got = c.phase === 'turn' ? c.players[seat].drawn : null;
      if (got !== null) {
        drew.push(got);
        if (onTrack && at.hint![drew.length - 1] !== got) onTrack = false;
      }
      const a = force ?? this.policy(c, at.plain, seen());
      const first = force !== undefined;
      force = undefined;
      decisions.push({ snap: cloneGame(c), steps: steps.slice(), act: a });
      if (a.type !== 'pass') {
        const chankan = c.callKind === 'chankan';
        const src = chankan ? c.kakanInfo : c.lastDiscard;
        steps.push(c.phase === 'calls' ? { kind: 'call', tile: src!.tile, from: src!.seat, held: heldKey(c, seat), act: a } : { kind: 'turn', tile: c.players[seat].drawn, held: heldKey(c, seat), act: a });
      }
      c.act(seat, a);
      this.result.acts++;
      if (first && at.quiet) watch = true;
    };
    if (c.phase === 'postdeal') c.deal();
    for (let guardN = 0; guardN < 600; guardN++) {
      if (c.phase !== 'turn' && c.phase !== 'calls') break;
      if (this.result.acts >= this.maxActs) break;
      if (c.phase === 'calls') {
        const mine = watch && c.lastDiscard?.seat === seat && c.callKind === 'discard';
        const melds = c.players[seat].melds.length;
        const stepsBefore = steps.length;
        for (const s of c.waitingSeats()) {
          if (s === seat) decide();
          else {
            const a = this.others(c, s);
            if (mine && a.type !== 'pass') called = true;
            c.act(s, a);
            this.result.acts++;
          }
        }
        // 她要吃（碰）的牌被别人碰走了：没鸣成的那一手不进路线。照路线打时按她打了几张、鸣了几组数到第几步，
        // 留着这一手的话之后每一步都错开一格，路线就乱了
        const last = steps[steps.length - 1];
        if (steps.length > stepsBefore && last && isCall(last.act) && c.players[seat].melds.length === melds) steps.length = stepsBefore;
        if (mine) {
          if (!called) return true;
          watch = false;
        }
        continue;
      }
      // 盯着的那张牌没人能鸣（直接轮到下一家了）
      if (watch) return true;
      if (c.turn === seat) decide();
      else {
        c.act(c.turn, this.others(c, c.turn));
        this.result.acts++;
      }
    }
    return false;
  }

  private policy(c: Game, plain: boolean, seen?: readonly Kind[]): Action {
    const seat = this.seat;
    if (!plain) return oracle(c, seat, this.style, seen);
    // 普通打法：能和就和，不放铳，别的照电脑平常的打
    const win = c.legalActions(seat).find((a) => a.type === 'tsumo' || a.type === 'ron');
    return win ?? guard(c, seat, plainMove(c, seat, this.style));
  }

  // 这一遍没和到：在她做过决定的地方各改一手，排进队里
  private branch(decisions: Decision[], at: Attempt, end: Game): void {
    const seat = this.seat;
    const out: { at: Attempt; pri: number }[] = [];
    const mine = end.players[seat].discards;
    let nth = at.snap.players[seat].discards.length;
    decisions.forEach((d, i) => {
      const g = d.snap;
      const idx = d.act.type === 'discard' ? nth++ : -1;
      // 这一遍开头改的那一手：别的改法是它的兄弟，已经在队里了
      if (i === 0 && at.force) return;
      const add = (force: Action, pri: number, quiet = false) => out.push({ at: { snap: g, steps: d.steps, force, depth: at.depth + 1, plain: at.plain, quiet }, pri: pri + i / 1000 });
      const legal = g.legalActions(seat);
      if (legal.some((a) => a.type === 'ron' || a.type === 'tsumo')) return;
      if (g.phase === 'calls') {
        if (g.callKind === 'chankan') return;
        const passAt = passFinish(g, seat);
        for (const a of legal) {
          if (a === d.act || JSON.stringify(a) === JSON.stringify(d.act)) continue;
          if (a.type === 'pass') add(a, 2);
          else if (isCall(a)) add(a, Number.isFinite(callFinish(g, seat, a, Infinity)) ? 0 : passAt === Infinity ? 1 : 4);
        }
        return;
      }
      if (d.act.type !== 'discard') return;
      const chosen = d.act;
      // 立直 / 不立直
      const flip = legal.find((a) => a.type === 'discard' && a.tile === chosen.tile && !!a.riichi !== !!chosen.riichi);
      if (flip) add(flip, 3);
      if (g.players[seat].riichi) return;
      // 换一张打：只看「谁能鸣」和原来那张不一样的牌（会被鸣走、或者躲开原来那次鸣牌），每种鸣法挑一张向听最小的
      const was = mine[idx]?.called ? 'x' : '';
      const p = g.players[seat];
      const counts = toCounts(p.hand);
      const risky = waitsOfOthers(g, seat);
      const bySig = new Map<string, { a: Action; sh: number }>();
      for (const a of legal) {
        if (a.type !== 'discard' || a.riichi || kindOf(a.tile) === kindOf(chosen.tile)) continue;
        const k = kindOf(a.tile);
        const sig = callers(g, seat, k);
        // 原来那张没被鸣走：只要可能被鸣走的；原来那张被鸣走了：只要没人能鸣的
        if (was ? sig !== '' : sig === '') continue;
        if (risky.has(k) && dealsIn(g, seat, a, risky)) continue;
        counts[k]--;
        const sh = shanten(counts, p.melds.length);
        counts[k]++;
        const cur = bySig.get(sig);
        if (!cur || sh < cur.sh) bySig.set(sig, { a, sh });
      }
      for (const { a } of bySig.values()) add(a, 1, !was);
    });
    out.sort((x, y) => x.pri - y.pri);
    // 改一手的都排在改两手的前面
    const pos = this.queue.findIndex((q) => q.depth > at.depth + 1);
    this.queue.splice(pos < 0 ? this.queue.length : pos, 0, ...out.map((o) => o.at));
  }
}

// 没有界面、一点一点往下打的牌局（团体赛、个人赛后台的别桌：TeamSim、HanchanSim）：电脑的龙华借了膝枕时，
// 先一小段一小段地替她演算完（和玩家一样照 PILLOW 算），交了路线再往下打，不会一下子卡住浏览器。
// 演算的结果只由次数上限定、和分几次算无关：同一桌什么时候算、分几次算，结果都一样
export class PillowPending {
  private job: { g: Game; seat: number; search: PillowSearch } | null = null;

  // 有电脑的龙华等着演算：算到 until（performance.now() 的时刻，Infinity 是一口气算完）为止。还没算完返回 true，这次先别往下打
  busy(g: Game, until: number): boolean {
    if (this.job && this.job.g !== g) this.job = null;
    if (!this.job) {
      const seat = [0, 1, 2, 3].find((s) => !g.manual[s] && ryuukaSeeking(g, s));
      if (seat === undefined) return false;
      this.job = { g, seat, search: new PillowSearch(g, seat) };
    }
    const { search, seat } = this.job;
    if (!search.done) search.run(Math.max(0, until - performance.now()));
    if (!search.done) return true;
    ryuukaSetRoute(g, seat, search.result.win ? search.result.route : null);
    this.job = null;
    return false;
  }
}

// 一口气演算完（测试、脚本用；界面用 PillowSearch.run 一帧一帧地算）
export function findPillowRoute(g: Game, seat: number, opts: PillowOpts = {}): PillowResult {
  const s = new PillowSearch(g, seat, opts);
  while (!s.done) s.step();
  return s.result;
}
