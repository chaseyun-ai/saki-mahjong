import type { Game } from '../engine/game';
import type { TileId } from '../engine/tiles';
import type { Ability } from './types';

// 园城寺怜：一巡先见。平时只看自己下一次摸到的牌；玩家操作她时可以“看下一巡”（不花体力，同一回合看第二次的话下一局不能用），
// 看到这一巡每家打什么、谁鸣牌谁和牌（见 src/ui/foresee.ts）。
// 二巡先见、三巡先见：看下一巡看完了，还可以接着看第二巡（花 1 点）、第三巡（再花 2 点）。一场比赛 6 点，用掉不回来
// （头像左上角 6 格绿色圆弧，见 src/ui/tokiEnergy.ts；用光了画一只灰色的眼睛加一道斜杠）。看第二巡时画面绿得更深，看第三巡画面裂开。
// 下一张不是直接读牌山，而是在复制的牌局上演算出来的（src/ai/forecast.ts）：走完整的摸牌流程，
// 已经生效的控场（安全圈、绝一门、海底……）都算在里面，前提是这一巡没人鸣牌、和牌、开杠。
// 她不锁牌：别人的能力照常生效。afterDraw 只记下这一巡接下来的四张，给能力痕迹标注“改写了她看到的一巡”。
// 电脑的怜（src/ai/ai.ts）照原作用一巡先见：看得到这一巡谁会荣和她打的牌，不打那些牌，别的牌照样打，不为防守弃和；
// 立直只在看到这一巡里一发和得了（一发自摸，或者有人打出她的和了牌）时才立；
// 看到这一巡别人要和（自摸或者别家放铳），能鸣的话鸣一手把摸牌顺序错开（演算过鸣了就没人和才鸣，forecastOthersWin）。
// 玩家操作的怜托管时不替玩家读铳牌（“看下一巡”要玩家自己点）。
export const FORESIGHT_TILES = 4;

export const TOKI = {
  // 一场比赛二巡、三巡先见一共几点（用掉不回来）
  energy: 6,
  // 接着看第二巡、第三巡各花几点
  cost: [0, 0, 1, 2] as readonly number[],
  // 电脑的怜：鸣了没役（自己和不了）也要错开的，别人那一手至少进账多少
  shiftBig: 8000,
};

interface TokiGameState {
  spent?: number; // 这一场二巡、三巡先见用掉了几点
}

// 这一场二巡、三巡先见还剩几点
export function tokiEnergy(g: Game, seat: number): number {
  return Math.max(0, TOKI.energy - ((g.abilityGameState[seat] as TokiGameState).spent ?? 0));
}

// 看第 round 巡（2 或 3）要花的点：够就扣掉、返回 true
export function tokiSpend(g: Game, seat: number, round: number): boolean {
  const cost = TOKI.cost[round] ?? Infinity;
  if (tokiEnergy(g, seat) < cost) return false;
  const st = g.abilityGameState[seat] as TokiGameState;
  st.spent = (st.spent ?? 0) + cost;
  return true;
}

interface TokiState {
  seen?: TileId[];
}

// 她上一次摸牌时，这一巡接下来的几张（只是记号，不挡任何人）
export function tokiSeen(g: Game, seat: number): TileId[] {
  return (g.abilityState[seat] as TokiState).seen ?? [];
}

export const tokiAbility: Ability = {
  id: 'toki',
  name: '一巡先见',
  description: `平时能看到自己下一次摸到的牌（别人的能力已经算在里面；有人鸣牌、开杠时会变）；“看下一巡”时，能看到这一巡每家会打什么、有没有人鸣牌或和牌（同一回合看第二次的话，下一局不能用）。看完还能接着看第二巡（花 ${TOKI.cost[2]} 点）、第三巡（再花 ${TOKI.cost[3]} 点），一场 ${TOKI.energy} 点，用掉不回来。`,
  foresight: { title: '一巡先见' },

  insight() {
    return ['看得见自己下一次摸什么；电脑的怜看得到这一巡谁会荣和她，不打铳牌，只在看到一发（自摸或荣和）时才立直，看到别人要和时鸣一手错开'];
  },

  afterDraw(g, seat) {
    (g.abilityState[seat] as TokiState).seen = g.wall.live.slice(0, FORESIGHT_TILES);
  },
};
