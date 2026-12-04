import type { Game, RoundResult } from '../engine/game';
import { luckyDeal, luckyDraw } from './luck';
import type { Ability } from './types';

// 荒川憩（北大阪·三箇牧高中，二年级）：急救。被动。
// 去年个人赛一年级就拿了全国第二（第一是宫永照），总穿着护士服（是自己的 cosplay，不是校服），笑眯眯的，说话尾音拖得长长的。
// 原作没把她的能力写明白，这里照两条做：
// - PSP《阿知贺篇 Portable》：别家和了牌，她下一局的配牌、摸牌就变好；平时也有中等的好摸牌补正
// - 本篇：智叶看着连和的照说「荒川在的话一发就止住」，去年个人赛她也和人联手止住过照的连续和了
// 规矩：
// - 平时：配牌、进张比没有能力的人顺 KEI.base
// - 攒针：别家每和一次（荣和、自摸都算，一炮多响一人一针），她攒一针；和牌的人上一局也是他和的（连和、连庄和了）就多攒 KEI.streak 针。
//   最多 KEI.max 针。流局不攒也不用，但连和算断了
// - 攒着的针让她每一局的配牌多顺 KEI.deal 一针、进张多顺 KEI.draw 一针（叠在平时的上面）
// - 她自己一和牌，针全部用掉，从零再攒。她和牌止住了别人的连和（那人连着和了两局以上）出「一针」
// - 攒到 KEI.loud 针起，开局时出「急救」，头像换成能力发动头像
// 封印、高维领域、深山管得住配牌、进张那几下（规则引擎自己跳过）；攒针照记（是她看在眼里的东西）
export const KEI = {
  base: 0.05, // 平时配牌、进张顺多少（PSP 的好摸牌补正·中，和加治木由美的沉着一样）
  deal: 0.1, // 一针让配牌多顺多少
  draw: 0.06, // 一针让进张多顺多少
  dealTries: 4, // 配牌最多换几次；每攒一针多换一次
  max: 4, // 最多攒几针
  streak: 1, // 和牌的人上一局也是他和的（连和），多攒几针
  loud: 3, // 攒到这么多针，开局出「急救」、头像换成能力发动头像
};

interface KeiGameState {
  shots?: number; // 攒了几针
  last?: number | null; // 上一局和牌的人（一个人和的；流局、一炮多响是 null）
  run?: number; // last 连着和了几局
}
interface KeiState {
  stopped?: number; // 这一局她和牌止住了谁的连和
}

const gameStateOf = (g: Game, seat: number) => g.abilityGameState[seat] as KeiGameState;
const stateOf = (g: Game, seat: number) => g.abilityState[seat] as KeiState;

// 攒了几针
export const keiShots = (g: Game, seat: number): number => gameStateOf(g, seat).shots ?? 0;

// 这一局配牌、进张顺多少
export const keiDealLuck = (g: Game, seat: number): number => KEI.base + KEI.deal * keiShots(g, seat);
export const keiDrawLuck = (g: Game, seat: number): number => KEI.base + KEI.draw * keiShots(g, seat);

// 现在谁在连和（同一个人连着和了两局以上，不是她自己），连了几局；没有就 null
export function keiStreaker(g: Game, seat: number): { seat: number; run: number } | null {
  const st = gameStateOf(g, seat);
  return st.last !== null && st.last !== undefined && st.last !== seat && (st.run ?? 0) >= 2 ? { seat: st.last, run: st.run! } : null;
}

// 这一局她和牌止住了谁的连和（结算时出「一针」），没有就 null
export function keiStopped(g: Game, seat: number): number | null {
  return g.abilities[seat]?.id === 'kei' ? stateOf(g, seat).stopped ?? null : null;
}

// 下一次别家 w 和牌会攒几针（w 连着和就多一针）
const gainOf = (g: Game, seat: number, w: number): number => 1 + (gameStateOf(g, seat).last === w ? KEI.streak : 0);

const pct = (v: number) => `${Math.round(v * 100)}%`;

// 一行说明：攒了几针、现在顺多少
function shotsLine(g: Game, seat: number): string {
  const n = keiShots(g, seat);
  const luck = `配牌顺 ${pct(keiDealLuck(g, seat))}、进张顺 ${pct(keiDrawLuck(g, seat))}`;
  return n ? `攒了 ${n} 针：${luck}` : `还没攒针：${luck}（平时）`;
}

// 谁在连和：一行（没人连和是 null）
function streakLine(g: Game, seat: number): string | null {
  const s = keiStreaker(g, seat);
  return s ? `${g.players[s.seat].name}连和了 ${s.run} 局：再和一次攒 ${gainOf(g, seat, s.seat)} 针，她和一次就止住` : null;
}

export const keiAbility: Ability = {
  id: 'kei',
  name: '急救',
  description: `被动。平时配牌、进张比没有能力的人顺 ${pct(KEI.base)}。别家每和一次牌，她就攒一针（同一个人连着和，多攒 ${KEI.streak} 针，最多 ${KEI.max} 针）：每一针让配牌多顺 ${pct(KEI.deal)}、进张多顺 ${pct(KEI.draw)}。她自己一和牌，针全部用掉；止住了别人的连和是「一针」。流局不攒也不用。`,

  beforeDeal(g, seat) {
    luckyDeal(g, seat, keiDealLuck(g, seat), KEI.dealTries + keiShots(g, seat));
  },

  onRoundStart(g, seat) {
    if (keiShots(g, seat) >= KEI.loud) g.emit({ type: 'ability', seat, ability: 'kei', text: '急救' });
  },

  beforeDraw(g, seat, rinshan) {
    luckyDraw(g, seat, rinshan, keiDrawLuck(g, seat));
  },

  // 被封印也照样调用：别家和牌攒针、她和牌用掉
  onRoundEnd(g, seat, result: RoundResult) {
    const st = gameStateOf(g, seat);
    if (result.kind !== 'win') {
      st.last = null;
      st.run = 0;
      return;
    }
    if (result.wins.some((w) => w.seat === seat)) {
      const s = keiStreaker(g, seat);
      st.shots = 0;
      st.last = result.wins.length === 1 ? seat : null;
      st.run = 1;
      if (s) {
        stateOf(g, seat).stopped = s.seat;
        g.emit({ type: 'ability', seat, ability: 'kei', text: '一针' });
      }
      return;
    }
    const others = result.wins.map((w) => w.seat);
    const gain = others.reduce((n, w) => n + (others.length === 1 ? gainOf(g, seat, w) : 1), 0);
    st.shots = Math.min(KEI.max, keiShots(g, seat) + gain);
    st.run = others.length === 1 && st.last === others[0] ? (st.run ?? 0) + 1 : others.length === 1 ? 1 : 0;
    st.last = others.length === 1 ? others[0] : null;
  },

  // 淡的平行宇宙：攒的针清空
  resetMarks(g, seat) {
    gameStateOf(g, seat).shots = 0;
  },

  powered(g, seat) {
    return keiShots(g, seat) >= KEI.loud;
  },

  skill(g, seat) {
    const n = keiShots(g, seat);
    const streak = streakLine(g, seat);
    return {
      label: '',
      note: streak ? `${shotsLine(g, seat)}。${streak}` : `${shotsLine(g, seat)}。别家和一次攒一针，自己和牌用掉`,
      enabled: false,
      active: n >= KEI.loud,
      meter: { value: n, max: KEI.max, label: '针' },
    };
  },

  badge(g, seat) {
    const n = keiShots(g, seat);
    return n ? `针${n}` : null;
  },

  // 指着头像上的「针N」：攒了几针、现在顺多少、谁在连和
  badgeTip(g, seat) {
    if (!keiShots(g, seat)) return null;
    const streak = streakLine(g, seat);
    return { title: `急救 · ${keiShots(g, seat)} 针`, lines: [shotsLine(g, seat), ...(streak ? [streak] : []), '她一和牌，针就全部用掉'] };
  },

  insight(g, seat) {
    const streak = streakLine(g, seat);
    return [shotsLine(g, seat), streak ?? '别家每和一次她攒一针，连和的人和一次攒两针；她一和牌就用掉'];
  },
};
