import type { Game } from '../engine/game';
import { shanten, waitingKinds } from '../engine/shanten';
import { Kind, TileId, isHonor, kindOf, toCounts } from '../engine/tiles';
import { readTenpai } from './hiroe';
import { mihokoSuitCounts } from './mihoko';
import type { Ability } from './types';

// 弘世堇（白糸台）：狙击手（シャープシューター）。每局开头瞄准一家（电脑瞄领先的那家；玩家操作时第一张打出去之前可以换）。
// 她看得出目标的理牌习惯：和美穗子的右眼一样按花色分（万、筒、索、字牌，见 mihoko.ts），猜目标多半会打出来的是哪一类牌
// （sumireRead：目标手里多余的孤张最多的那一类；没有孤张时看哪一门张数不是 3 的倍数、刚拆过哪一门），手牌就往听那一类牌发展：
// - 摸牌有 draw 的概率换成进张：两向听以上先挑那一类的进张；一向听时挑摸了就听目标多余的牌（再不行听那一类）的那种
// - 听牌以后听得不准（没立直）：同样的概率换一张进来，换个打法就听到目标接下来会打的牌、再不行听到那一类（换听追着目标，不直接送和了牌）
// 和牌和常人一样：谁打的都和。电脑的堇听到了目标会打的牌（拉满弓）、又有役，就默听等目标打出来，别的时候立直照一般的规矩。
// 被瞄准的人里，读得出牌的（洋榎、真子、睁眼的美穗子）和照察觉得到，不给她点（见 src/ai/ai.ts）
// 玩家的堇没有技能栏：自己头像右下角的「瞄准·某某」小标签就是按钮，第一张打出去之前点一下换成下一家（skill 的 aim，见 src/ui/sumireAim.ts）
export const SUMIRE = {
  draw: 0.15,
  // 猜目标接下来会打的牌：最该打的前几种
  look: 3,
};

// 一类牌：0 万、1 筒、2 索、3 字牌（和美穗子的右眼一样）
export const AIM_SUITS = ['万', '筒', '索', '字'];
export const classOf = (k: Kind): number => Math.min(3, Math.floor(k / 9));

interface SumireState {
  target?: number;
}
const stateOf = (g: Game, seat: number) => g.abilityState[seat] as SumireState;

// 这一局瞄准的是谁（没瞄、被封印是 null）
export function sumireTarget(g: Game, seat: number): number | null {
  if (g.active(seat)?.id !== 'sumire') return null;
  return stateOf(g, seat).target ?? null;
}

// 领先的那家（同分时从她下家起数先到的）
function leader(g: Game, seat: number): number {
  const others = [1, 2, 3].map((d) => (seat + d) % 4);
  return others.reduce((a, b) => (g.players[b].score > g.players[a].score ? b : a));
}

// 换目标：换成下一家（跳过自己）：下家、对家、上家轮着来
const nextTarget = (target: number, seat: number) => ((target + 1) % 4 === seat ? (target + 2) % 4 : (target + 1) % 4);

// 目标接下来多半会打的牌：目标手里每种牌拿掉一张，看拿掉以后的向听和进张。向听不变、进张掉得最少的，就是目标嫌多余、迟早要打的。
// 从最该打的排起，取前 SUMIRE.look 种（字牌单张、孤张一般排在最前面）
export function sumireMarks(g: Game, seat: number): Kind[] {
  const target = sumireTarget(g, seat);
  if (target === null) return [];
  const p = g.players[target];
  const c = toCounts(p.hand);
  const m = p.melds.length;
  const rows: { k: Kind; sh: number; uke: number; lone: number }[] = [];
  for (let k = 0; k < 34; k++) {
    if (!c[k]) continue;
    c[k]--;
    const sh = shanten(c, m);
    let uke = 0;
    for (let x = 0; x < 34; x++) {
      if (c[x] >= 4) continue;
      c[x]++;
      if (shanten(c, m) < sh) uke += 4 - c[x];
      c[x]--;
    }
    c[k]++;
    const n = k % 9;
    const lone = c[k] === 1 && (isHonor(k) || ![-2, -1, 1, 2].some((d) => n + d >= 0 && n + d <= 8 && c[k + d] > 0)) ? 1 : 0;
    rows.push({ k, sh, uke, lone });
  }
  rows.sort((a, b) => a.sh - b.sh || b.uke - a.uke || b.lone - a.lone || Number(isHonor(b.k)) - Number(isHonor(a.k)));
  return rows.slice(0, SUMIRE.look).map((r) => r.k);
}

export interface SumireRead {
  target: number;
  // 猜目标多半会打出来的那一类：0 万、1 筒、2 索、3 字牌
  suit: number;
  // 目标接下来多半会打的那几种牌（sumireMarks）
  kinds: Set<Kind>;
}

// 她读出来的：瞄着谁，那家多半会打哪一类牌。每类打分，挑分最高的（手里一张都没有的那一类不挑）：
// - 目标接下来多半会打的那几种牌（sumireMarks）：最该打的那种 +3，第二 +2，第三 +1
// - 理牌习惯（美穗子的看法）：张数是 3 的倍数的那一门多半全是整组面子，打不出来；余 1 的那一门多半有一张浮着 +1
// 同分的先挑张数少的那一类（弱的一门先拆），再按字、万、筒、索
export function sumireRead(g: Game, seat: number): SumireRead | null {
  const target = sumireTarget(g, seat);
  if (target === null) return null;
  const marks = sumireMarks(g, seat);
  const counts = mihokoSuitCounts(g, target);
  const score = [0, 0, 0, 0];
  marks.forEach((k, i) => (score[classOf(k)] += SUMIRE.look - i));
  for (let c = 0; c < 4; c++) if (counts[c] % 3 === 1) score[c]++;
  let suit = -1;
  for (const c of [3, 0, 1, 2]) {
    if (!counts[c]) continue;
    if (suit < 0 || score[c] > score[suit] || (score[c] === score[suit] && counts[c] < counts[suit])) suit = c;
  }
  return suit < 0 ? null : { target, suit, kinds: new Set(marks) };
}

// 13 张的手听的牌离她读出来的有多近：2 听得到目标接下来会打的那几种；1 听得到那一类牌；0 都不是（没听牌也是 0）
export function aimHit(counts: number[], melds: number, read: SumireRead): number {
  const w = waitingKinds(counts, melds);
  return w.some((k) => read.kinds.has(k)) ? 2 : w.some((k) => classOf(k) === read.suit) ? 1 : 0;
}

// 她（13 张，轮到别人时）现在拉满弓了没有：听牌了，而且听的是目标接下来会打的牌（2）或那一类牌（1）；没有是 0
export function sumireDrawn(g: Game, seat: number): number {
  const read = sumireRead(g, seat);
  const p = g.players[seat];
  if (!read || p.hand.length % 3 !== 1) return 0;
  return aimHit(toCounts(p.hand), p.melds.length, read);
}

// 打出去会被瞄着 seat 的堇荣和的牌种（她听牌了才有）
export function sumireAimedAt(g: Game, seat: number): Set<Kind> {
  const out = new Set<Kind>();
  for (let s = 0; s < 4; s++) {
    if (s === seat || sumireTarget(g, s) !== seat) continue;
    for (const k of readTenpai(g, s)?.ron ?? []) out.add(k);
  }
  return out;
}

// 14 张的手（摸了 k 以后）打掉一张能听成什么样：各种打法里 aimHit 最高的；打了不听牌的不算（-1）
function bestAim(counts: number[], melds: number, read: SumireRead): number {
  let best = -1;
  for (let d = 0; d < 34; d++) {
    if (!counts[d]) continue;
    counts[d]--;
    if (shanten(counts, melds) === 0) best = Math.max(best, aimHit(counts, melds, read));
    counts[d]++;
    if (best === 2) break;
  }
  return best;
}

export const sumireAbility: Ability = {
  id: 'sumire',
  name: '狙击',
  description: `每局瞄准一家（玩家操作时第一张打出去之前可以换）。猜目标多半会打哪一类牌（万、筒、索、字牌），手牌往听那一类发展：摸牌有 ${Math.round(SUMIRE.draw * 100)}% 的概率换成进张，先挑那一类的；听的不是那一类还会换听去追。和牌和常人一样。读得出牌的人和宫永照被瞄准时察觉得到。`,

  // 发牌前就瞄好（不定配牌的规矩）
  dealRules(g, seat) {
    stateOf(g, seat).target = leader(g, seat);
  },

  onRoundStart(g, seat) {
    g.emit({ type: 'ability', seat, ability: 'sumire', text: '狙击' });
  },

  beforeDraw(g, seat, rinshan) {
    const read = sumireRead(g, seat);
    const p = g.players[seat];
    if (rinshan || !read || p.riichi || !g.rng.chance(SUMIRE.draw)) return;
    const counts = toCounts(p.hand);
    const m = p.melds.length;
    const sh = shanten(counts, m);
    // 每种摸得到的牌打分，挑分最高的那几种：-1 是不要
    const score = new Array<number>(34).fill(-1);
    // 听牌了：已经听到目标接下来会打的牌就不动；不然换一张进来，换个打法能听得更准（听到那几种牌，再不行听到那一类；和了牌不送）
    const cur = sh === 0 ? aimHit(counts, m, read) : 0;
    if (cur === 2) return;
    for (let k = 0; k < 34; k++) {
      if (counts[k] >= 4) continue;
      counts[k]++;
      const after = shanten(counts, m);
      if (sh === 0) score[k] = after === 0 && bestAim(counts, m, read) > cur ? bestAim(counts, m, read) : -1;
      else if (after < sh) score[k] = sh === 1 ? Math.max(0, bestAim(counts, m, read)) : classOf(k) === read.suit ? 1 : 0;
      counts[k]--;
    }
    const top = Math.max(...score);
    if (top < 0) return;
    const want = new Set<Kind>();
    score.forEach((v, k) => v === top && want.add(k));
    if (want.has(kindOf(g.wall.live[0]))) return;
    g.wall.bringToLive(0, (t: TileId) => want.has(kindOf(t)), g.rng);
  },

  // 玩家操作时：第一张打出去之前可以换目标。没有技能栏：自己头像右下角的「瞄准·某某」小标签就是按钮（aim，见 src/ui/sumireAim.ts）；label、note 留给别处读
  skill(g, seat) {
    const target = sumireTarget(g, seat);
    if (target === null) return { label: '', note: '每局开头瞄准领先的那家', enabled: false, aim: { name: null, can: false, next: '', suit: null, drawn: 0 } };
    const canSwitch = g.players[seat].discards.length === 0 && g.manual[seat];
    const name = g.players[target].name;
    const next = canSwitch ? g.players[nextTarget(target, seat)].name : '';
    const read = sumireRead(g, seat);
    const aim = { name, can: canSwitch, next, suit: read ? read.suit : null, drawn: sumireDrawn(g, seat) };
    return { label: '换目标', note: `瞄准：${name}${canSwitch ? '（打第一张之前可以换）' : ''}`, enabled: canSwitch, active: true, aim };
  },

  pressSkill(g, seat) {
    const st = stateOf(g, seat);
    if (st.target === undefined || g.players[seat].discards.length > 0) return;
    st.target = nextTarget(st.target, seat);
  },

  badge(g, seat) {
    const target = sumireTarget(g, seat);
    return target === null ? null : `瞄准·${g.players[target].name}`;
  },

  insight(g, seat) {
    const read = sumireRead(g, seat);
    if (!read) return ['还没瞄准'];
    return [`瞄准 ${g.players[read.target].name}：猜这家多半会打${AIM_SUITS[read.suit]}${read.suit === 3 ? '' : '子'}，手牌往听那一类发展`];
  },
};
