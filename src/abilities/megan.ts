import type { Game } from '../engine/game';
import { shanten } from '../engine/shanten';
import { kindOf, toCounts, type TileId } from '../engine/tiles';
import { isDoraTile } from './kuro';
import { PRIORITY, type Ability, type DrawRule } from './types';

// 梅根·达文（临海女子，副将）：决斗。
// 感知（被动）：只在她自己听牌时起作用，看得出另外三家谁听牌了（不知道听什么）。隐身的桃子、默听的智叶感知不到。
// 决斗：她听牌、感知到的听牌对手正好一家时可以向那一家决斗（一局一次）。这时立直就是决斗（原作她决斗时立直抬高点数）；
//   立直不了（鸣过牌）、已经立直了的也能决斗：玩家按技能栏的「决斗」，电脑打完牌自己拔枪。决斗持续对方的三次摸牌：
//   · 对方摸不到自己的和了牌；
//   · 对方这三次摸牌分别有 30% / 50% / 90% 换成她的和了牌（对方立直了只能打出去；没立直的可以扣住、拆听）；
//   · 她自己这几巡摸不到对方的和了牌（原作：决斗里她几乎不会放给对手）；
//   · 对方拆了听牌，决斗就结束；她自己拆了听牌也结束。三步走完没人和，决斗结束，立直了的照常是立直状态。
//   别人的能力管不到的人（照、押 3 点的涅莉）不能当决斗对象。她只盯着一个人：第三家悄悄听牌照样能和她。
// 暗阁（一场两次，配完牌、她这一局第一次出牌之前按）：把手牌盖在桌上（像白水哩番缚那样），闭上眼睛进到暗处。
//   暗阁里什么都看不见、听不见（看不到人和牌桌，自然也鸣不了别人打的牌），只知道哪一家立直了、哪一家鸣牌了；
//   每次摸牌有 30% 换成有效进张，换的时候宝牌（赤宝牌也算）进得了向听就先进宝牌。
//   一直到她听牌（打出一张以后听牌）才走出来，视野恢复，之后照常打：照常感知、照常决斗。暗阁里不感知、不决斗。
// 决斗换牌走控场能力的摸牌规矩（beforeAnyDraw 返回 DrawRule），所以佛灭、高维领域、深山、天使和照样挡得住。
export const MEGAN = {
  // 决斗持续对方几次摸牌
  duelSteps: 3,
  // 对方第 1、2、3 次摸牌换成她和了牌的概率
  duel: [0.3, 0.5, 0.9],
  // 一场比赛能进暗阁几次
  darks: 2,
  // 暗阁：听牌之前每次摸牌换成有效进张的概率
  darkDraw: 0.3,
  // 电脑：配牌至少几向听才进暗阁
  aiShanten: 2,
};

// 摸牌规矩发的能力事件：子弹是把对方的摸牌换成她的和了牌，对峙是换走对方自己的和了牌（界面上都不出字）
export const MEGAN_BULLET = '子弹';
export const MEGAN_STAND = '对峙';
// 进暗阁、从暗阁里出来时发的能力事件
export const MEGAN_DARK = '暗阁';
export const MEGAN_DARK_END = '走出暗阁';

interface MeganGameState {
  darkUsed?: number;
}
interface MeganState {
  // 正在决斗：对谁、对方还要摸几次
  duel?: { target: number; left: number };
  // 这一局决斗过了（结果：hit 打中、escape 对方拆听逃了、over 三步走完）
  duelEnd?: 'hit' | 'escape' | 'over';
  duelTarget?: number;
  // 这一局进过暗阁；out：听牌了，已经走出来
  dark?: boolean;
  out?: boolean;
}

const gameStateOf = (g: Game, seat: number) => g.abilityGameState[seat] as MeganGameState;
const stateOf = (g: Game, seat: number) => g.abilityState[seat] as MeganState;
const isMegan = (g: Game, seat: number) => g.abilities[seat]?.id === 'megan';

const tenpai = (g: Game, seat: number) => {
  const p = g.players[seat];
  return shanten(toCounts(p.hand), p.melds.length) <= 0;
};

export const meganDarksLeft = (g: Game, seat: number): number => MEGAN.darks - (gameStateOf(g, seat).darkUsed ?? 0);

// 这一刻在暗阁里（手牌盖着，还没听牌）。中途被封印（恭子鸣牌打乱流向）时暗阁照样算数：牌已经盖下去了，只是进张不来；
// 那时打出一张听了牌没人来叫 afterDiscard，所以这里自己再看一眼：手里是打完牌的张数、已经听牌，就算出来了
export function meganDark(g: Game, seat: number): boolean {
  if (!isMegan(g, seat)) return false;
  const st = stateOf(g, seat);
  if (!st.dark || st.out) return false;
  const p = g.players[seat];
  return !(p.hand.length % 3 === 1 && tenpai(g, seat));
}

// 这一局进过暗阁（走出来了也算）
export const meganDarkRound = (g: Game, seat: number): boolean => isMegan(g, seat) && !!stateOf(g, seat).dark;

// 她听着牌时感知到的听牌对手（能力不起作用、她没听牌、还在暗阁里时是空的）
export function meganSenses(g: Game, seat: number): number[] {
  if (g.active(seat)?.id !== 'megan' || meganDark(g, seat) || !tenpai(g, seat)) return [];
  return [0, 1, 2, 3].filter((o) => o !== seat && !g.stealthed(o, seat) && !g.tenpaiHidden(o, seat) && tenpai(g, o));
}

// 正在进行的决斗
export function meganDuel(g: Game, seat: number): { target: number; left: number } | null {
  if (g.active(seat)?.id !== 'megan') return null;
  return stateOf(g, seat).duel ?? null;
}

// 这一局决斗的结果（界面：打中时的枪响）
export function meganDuelEnd(g: Game, seat: number): { target: number; end: 'hit' | 'escape' | 'over' } | null {
  if (!isMegan(g, seat)) return null;
  const st = stateOf(g, seat);
  return st.duelEnd && st.duelTarget !== undefined ? { target: st.duelTarget, end: st.duelEnd } : null;
}

// 正在跟哪位梅根决斗（界面：头像上的准星）
export function duelledBy(g: Game, target: number): number | null {
  for (let s = 0; s < 4; s++) if (s !== target && meganDuel(g, s)?.target === target) return s;
  return null;
}

// 现在立直的话向谁决斗：感知到的听牌对手正好一家、管得到他、这一局没决斗过。没有是 null（暗阁里感知不到人，也是 null）
export function meganDuelTarget(g: Game, seat: number): number | null {
  if (g.active(seat)?.id !== 'megan') return null;
  const st = stateOf(g, seat);
  if (st.duel || st.duelEnd) return null;
  const sensed = meganSenses(g, seat);
  return sensed.length === 1 && g.binds(seat, sensed[0]) ? sensed[0] : null;
}

// 向感知到的那一家决斗。成功返回 true
export function meganStartDuel(g: Game, seat: number): boolean {
  const target = meganDuelTarget(g, seat);
  if (target === null) return false;
  stateOf(g, seat).duel = { target, left: MEGAN.duelSteps };
  g.emit({ type: 'ability', seat, ability: 'megan', text: '决斗', target });
  return true;
}

// 现在能不能进暗阁：还有次数、这一局还没出过牌也没鸣过、还没听牌（打一张就听牌的也不用进）、没被封印
export function meganCanDark(g: Game, seat: number): boolean {
  if (g.active(seat)?.id !== 'megan' || (g.phase !== 'turn' && g.phase !== 'calls')) return false;
  return darkOpen(g, seat);
}

function darkOpen(g: Game, seat: number): boolean {
  const p = g.players[seat];
  const st = stateOf(g, seat);
  return !st.dark && meganDarksLeft(g, seat) > 0 && p.discards.length === 0 && p.melds.length === 0 && !p.riichi && !p.riichiPending && !tenpai(g, seat);
}

function startDark(g: Game, seat: number): void {
  const gs = gameStateOf(g, seat);
  gs.darkUsed = (gs.darkUsed ?? 0) + 1;
  stateOf(g, seat).dark = true;
  g.emit({ type: 'ability', seat, ability: 'megan', text: MEGAN_DARK });
}

// 听牌了：走出暗阁，之后照常打
function leaveDark(g: Game, seat: number): void {
  const st = stateOf(g, seat);
  if (!st.dark || st.out || !tenpai(g, seat)) return;
  st.out = true;
  g.emit({ type: 'ability', seat, ability: 'megan', text: MEGAN_DARK_END });
}

// 暗阁里的摸牌：这一次中了的话，下一张换成有效进张，宝牌（赤宝牌也算）进得了向听就先换成宝牌。
// 只换牌山里没公开的牌；别人定的规矩（玄的宝牌、锁住的牌）由 Wall 把关，宝牌换不来就换别的进张
function darkDraw(g: Game, seat: number, rinshan: boolean): boolean {
  const p = g.players[seat];
  const w = g.wall;
  const counts = toCounts(p.hand);
  const sh = shanten(counts, p.melds.length);
  const useful = (t: TileId) => {
    counts[kindOf(t)]++;
    const after = shanten(counts, p.melds.length);
    counts[kindOf(t)]--;
    return after < sh;
  };
  const dora = (t: TileId) => isDoraTile(g, t) && useful(t);
  const next = rinshan ? w.rinshan[0] : w.live[0];
  if (next === undefined || dora(next) || !g.rng.chance(MEGAN.darkDraw)) return false;
  const bring = (pred: (t: TileId) => boolean) => (rinshan ? w.bringToRinshan(pred, g.rng) : w.bringToLive(0, pred, g.rng));
  if (bring(dora)) return true;
  return !useful(next) && bring(useful);
}

function endDuel(g: Game, seat: number, end: 'hit' | 'escape' | 'over'): void {
  const st = stateOf(g, seat);
  if (!st.duel) return;
  st.duelTarget = st.duel.target;
  st.duel = undefined;
  st.duelEnd = end;
  if (end === 'escape') g.emit({ type: 'ability', seat, ability: 'megan', text: '逃脱', target: st.duelTarget });
  if (end === 'over') g.emit({ type: 'ability', seat, ability: 'megan', text: '决斗结束', target: st.duelTarget });
}

// 电脑什么时候进暗阁：配牌离听牌还远（两向听以上，暗阁里摸得够久才划算），而且是自己坐庄的局，或者落后时的最后两局。
// 暗阁里她看不见牌河、防不了守（见 ai.ts 的 threats），领先的时候不拿最后两局去赌
function aiDarks(g: Game, seat: number): boolean {
  const p = g.players[seat];
  if (shanten(toCounts(p.hand), p.melds.length) < MEGAN.aiShanten) return false;
  if (seat === g.dealer) return true;
  const top = Math.max(...g.players.map((q) => q.score));
  return g.isLastRounds(2) && p.score < top;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

export const meganAbility: Ability = {
  id: 'megan',
  name: '决斗',
  description: `感知：自己听牌时看得出谁听牌了。决斗（一局一次）：只有一家听牌时可以向那一家决斗（这时立直就是决斗），持续对方 ${MEGAN.duelSteps} 次摸牌：对方摸不到自己的和了牌，有 ${MEGAN.duel.map(pct).join('、')} 摸到她的；拆听能逃。暗阁（一场 ${MEGAN.darks} 次，配牌后第一次出牌前）：盖住手牌，看不见、听不见，只知道谁立直、谁鸣牌，自己也鸣不了牌；进张 +${pct(MEGAN.darkDraw)}，宝牌进得了向听就先来宝牌；听牌就走出来。`,
  priority: PRIORITY.megan,

  // 电脑：配完牌决定这一局进不进暗阁
  afterDeal(g, seat) {
    if (!g.manual[seat] && darkOpen(g, seat) && aiDarks(g, seat)) startDark(g, seat);
  },

  beforeAnyDraw(g, seat, drawer, rinshan): DrawRule | void {
    const st = stateOf(g, seat);
    const duel = st.duel;
    if (!duel) return;
    // 对方三次摸牌都打完了，没人和：决斗结束
    if (duel.left <= 0) {
      endDuel(g, seat, 'over');
      return;
    }
    // 对方拆了听牌：逃掉了
    const theirs = g.waits(duel.target);
    if (!tenpai(g, duel.target)) {
      endDuel(g, seat, 'escape');
      return;
    }
    // 她自己拆了听牌：决斗不成立了
    if (!tenpai(g, seat)) {
      endDuel(g, seat, 'over');
      return;
    }
    if (drawer === seat) {
      // 她自己这几巡摸不到对方的和了牌（自己也听的那张照摸）
      const mine = g.waits(seat);
      return { seat, ability: 'megan', text: MEGAN_STAND, deny: (t) => theirs.includes(kindOf(t)) && !mine.includes(kindOf(t)) };
    }
    if (drawer !== duel.target) return;
    const stand: DrawRule = { seat, ability: 'megan', text: MEGAN_STAND, deny: (t) => theirs.includes(kindOf(t)) };
    if (rinshan) return stand;
    const step = MEGAN.duelSteps - duel.left;
    duel.left--;
    const w = g.wall;
    // 子弹：她的和了牌里对方和不了的那些。这一次中不中先掷好；牌山里拿得出来才换（先动的人定的规矩照样守）
    const mine = g.waits(seat);
    const bullet = (t: TileId) => mine.includes(kindOf(t)) && !theirs.includes(kindOf(t));
    const fire = g.rng.chance(MEGAN.duel[Math.min(step, MEGAN.duel.length - 1)]);
    const earlier = w.deny;
    if (!fire || w.locked.has(w.live[0])) return stand;
    const inLive = w.live.some((t, i) => bullet(t) && !earlier?.(t) && (i === 0 || !w.locked.has(t)));
    // 牌山里已经没有她的和了牌：从还没翻开的王牌里拿一张上膛
    const loaded = inLive || w.bringDeadToLive(0, bullet, g.rng);
    return loaded ? { seat, ability: 'megan', text: MEGAN_BULLET, deny: (t) => !bullet(t) } : stand;
  },

  beforeDraw(g, seat, rinshan) {
    if (meganDark(g, seat)) darkDraw(g, seat, rinshan);
  },

  afterDiscard(g, seat, tile) {
    void tile;
    const p = g.players[seat];
    // 打出这一张以后听牌了：走出暗阁
    const st = stateOf(g, seat);
    const wasDark = !!st.dark && !st.out;
    leaveDark(g, seat);
    // 立直宣言的这一张：感知到的听牌对手正好一家，就是向他决斗。
    // 电脑：没立直（鸣过牌、立直不了）、早就立直了的，打完这一张看到正好一家听牌也拔枪。
    // 玩家刚从暗阁里出来的这一张不算（按立直的时候还什么都看不见）：出来以后想决斗，按技能栏的「决斗」
    if ((p.riichiPending && !wasDark) || !g.manual[seat]) meganStartDuel(g, seat);
  },

  onRoundEnd(g, seat, result) {
    const st = stateOf(g, seat);
    if (!st.duel) return;
    const target = st.duel.target;
    const hit = result.kind === 'win' && result.wins.some((w) => w.seat === seat && w.from === target);
    if (hit) endDuel(g, seat, 'hit');
  },

  // 暗阁里看不见别人打的牌：自己鸣不了牌（暗阁里没听牌，本来也荣和不了）
  freezesCalls(g, seat, caller) {
    return caller === seat && meganDark(g, seat);
  },

  powered(g, seat) {
    return meganDark(g, seat) || !!stateOf(g, seat).duel;
  },

  badge(g, seat) {
    const st = stateOf(g, seat);
    if (st.duel) return '决斗';
    if (meganDark(g, seat)) return '暗阁';
    return null;
  },

  skill(g, seat) {
    const st = stateOf(g, seat);
    const left = meganDarksLeft(g, seat);
    const meter = { value: left, max: MEGAN.darks, label: '暗阁' };
    if (st.duel) {
      return { label: '决斗中', note: `和${g.players[st.duel.target].name}决斗：对方还要摸 ${st.duel.left} 次牌`, enabled: false, active: true, meter };
    }
    if (meganDark(g, seat)) {
      return { label: '暗阁中', note: `手牌盖着，看不见、听不见，只知道谁立直、谁鸣牌。进张 +${pct(MEGAN.darkDraw)}，宝牌先来；听牌就走出来`, enabled: false, active: true, meter };
    }
    const can = meganCanDark(g, seat);
    const sensed = meganSenses(g, seat);
    const target = meganDuelTarget(g, seat);
    const p = g.players[seat];
    const first = p.discards.length === 0 && p.melds.length === 0;
    const note =
      target !== null
        ? `${g.players[target].name}听牌了：可以向她决斗（现在立直也是决斗）`
        : st.duelEnd
          ? '这一局决斗过了'
          : sensed.length > 1
            ? `${sensed.length} 家听牌：决斗不了（只能一对一）`
            : can
              ? `还能进 ${left} 次暗阁：这一局第一次出牌之前按`
              : st.dark
                ? '听牌了，从暗阁里出来了'
                : left <= 0
                  ? '暗阁用完了'
                  : first && tenpai(g, seat)
                    ? `还能进 ${left} 次暗阁（已经听牌的局不用进）`
                    : `还能进 ${left} 次暗阁（每局第一次出牌之前才能按）`;
    const choices = [
      { id: 'duel', label: target !== null ? `决斗 → ${g.players[target].name}` : '决斗', enabled: target !== null },
      { id: 'dark', label: '暗阁', enabled: can },
    ];
    return { label: '', note, enabled: can || target !== null, meter, choices };
  },

  pressSkill(g, seat, choice) {
    if (choice === 'duel') meganStartDuel(g, seat);
    else if (choice === 'dark' && meganCanDark(g, seat)) startDark(g, seat);
  },

  insight(g, seat) {
    const st = stateOf(g, seat);
    const out = [`暗阁还剩 ${meganDarksLeft(g, seat)} 次`];
    if (st.duel) out.push(`正在和${g.players[st.duel.target].name}决斗，对方还要摸 ${st.duel.left} 次牌`);
    else if (meganDark(g, seat)) out.push('这一局在暗阁里：看不见牌桌、鸣不了牌，进张更顺，听牌才出来');
    else out.push('她听牌时看得出谁听牌；正好一家听牌时立直就是决斗');
    return out;
  },
};
