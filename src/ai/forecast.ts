import { CHARACTERS, baseAi, type AiStyle } from '../abilities/characters';
import { cloneGame } from '../engine/clone';
import type { Action, Game } from '../engine/game';
import { type TileId, kindOf, toCounts } from '../engine/tiles';
import { shanten } from '../engine/shanten';
import { chooseAction } from './ai';

// 怜的“你下一张”：在复制的牌局上往下打，直到她下一次摸牌，看她摸到什么。
// - 复制品有自己的牌山、能力状态和随机数，正式的牌局一点不碰（同一局面算不算预测，后面打出来都一样）
// - 走完整的摸牌流程：控场的人定规矩、摸牌人的能力、对账，都和正式牌局一样，所以已经生效的控场都算在里面
// - 范围和原来一样：假设这一巡没人吃碰杠、没人和牌（别人轮到自己时也不自摸、不暗杠加杠，照摸切处理），
//   别人怎么打照电脑的打法。真有人鸣牌、开杠、和牌，路线就变了，界面按新局面重新算（ForecastCache）
// - 轮到她自己打牌时要先说打哪张（discard），因为打法会影响别人怎么打

export interface ForecastOpts {
  discard?: TileId;
  riichi?: boolean;
}

// 一家按谁的打法：名字对得上角色（界面用中文名，测试用 id），对不上就用普通打法
export function styleOf(g: Game, seat: number): AiStyle {
  const name = g.players[seat].name;
  return CHARACTERS.find((c) => c.name === name || c.id === name)?.ai ?? baseAi;
}

// 演算里别人轮到自己时只打牌：不自摸、不杠、不流局（打掉刚摸的那张）
function onlyDiscard(g: Game, seat: number, a: Action): Action | undefined {
  if (a.type === 'discard') return a;
  const p = g.players[seat];
  const legal = g.legalActions(seat).filter((x) => x.type === 'discard' && !x.riichi);
  return legal.find((x) => x.type === 'discard' && x.tile === p.drawn) ?? legal[0];
}

let depth = 0;

// 现在是不是在演算里（演算里的人照平常打：龙华膝枕的路线在别人的演算里不算数，见 pillow.ts）
export const forecasting = (): boolean => depth > 0;

// 她（seat）下一次摸到的牌；轮不到她摸（一局先结束了）是 null。轮到她打牌时不给 discard 也是 null
export function forecastNextDraw(g: Game, seat: number, opts: ForecastOpts = {}): TileId | null {
  // 演算里不再套演算
  if (depth > 0) return null;
  if (g.phase !== 'turn' && g.phase !== 'calls') return null;
  const mine = g.phase === 'turn' && g.turn === seat;
  if (mine && opts.discard === undefined) return null;
  // 不能打的牌（比如食替）没法演算
  if (mine && !g.legalActions(seat).some((a) => a.type === 'discard' && a.tile === opts.discard && !!a.riichi === !!opts.riichi)) return null;
  depth++;
  try {
    const c = cloneGame(g);
    const start = c.events.length;
    if (mine) c.act(seat, { type: 'discard', tile: opts.discard!, riichi: !!opts.riichi });
    for (let guard = 0; guard < 80; guard++) {
      if (c.phase !== 'turn' && c.phase !== 'calls') return null;
      if (c.phase === 'calls') {
        // 没人鸣牌、没人和牌
        for (const s of c.waitingSeats()) c.act(s, { type: 'pass' });
        continue;
      }
      if (c.turn === seat) {
        const drew = c.events.slice(start).some((e) => e.type === 'draw' && e.seat === seat);
        return drew ? c.players[seat].drawn : null;
      }
      const s = c.turn;
      // 一张牌都打不了（立直的花田煌摸到的牌打出去会放铳被击飞，只能自摸）：算不出来
      const act = onlyDiscard(c, s, chooseAction(c, s, styleOf(c, s)));
      if (!act) return null;
      c.act(s, act);
    }
    return null;
  } finally {
    depth--;
  }
}

// 她现在打 discard 立直，演算一发巡：她下一次摸牌前有人打出她和得了的牌是 'ron'，下一次摸到就自摸是 'tsumo'，都没有是 null。
// 和 forecastNextDraw 一样假设这一巡没人鸣牌、别人不自摸
export function forecastIppatsu(g: Game, seat: number, discard: TileId): 'ron' | 'tsumo' | null {
  if (depth > 0) return null;
  if (g.phase !== 'turn' || g.turn !== seat) return null;
  if (!g.legalActions(seat).some((a) => a.type === 'discard' && a.tile === discard && !!a.riichi)) return null;
  depth++;
  try {
    const c = cloneGame(g);
    c.act(seat, { type: 'discard', tile: discard, riichi: true });
    for (let guard = 0; guard < 80; guard++) {
      if (c.phase !== 'turn' && c.phase !== 'calls') return null;
      if (c.phase === 'calls') {
        const waiting = c.waitingSeats();
        // 她打的那张（立直宣言牌）不算：轮到别人打的牌她能荣和才算
        // 能荣和还要电脑真的会和（最后一局和了也不上位时它会放过，等自摸）
        if (waiting.includes(seat) && c.lastDiscard?.seat !== seat && c.legalActions(seat).some((a) => a.type === 'ron') && chooseAction(c, seat, styleOf(c, seat)).type === 'ron') return 'ron';
        for (const s of waiting) c.act(s, { type: 'pass' });
        continue;
      }
      if (c.turn === seat) return c.legalActions(seat).some((a) => a.type === 'tsumo') ? 'tsumo' : null;
      const s = c.turn;
      const act = onlyDiscard(c, s, chooseAction(c, s, styleOf(c, s)));
      if (!act) return null;
      c.act(s, act);
    }
    return null;
  } finally {
    depth--;
  }
}

// 界面用：同一局面（事件数、该谁、牌山剩几张）同一个问法只算一次；局面一变就重新算，旧的结果不会留下来
export class ForecastCache {
  private memo = new Map<string, TileId | null>();
  private at = '';

  static stateKey(g: Game): string {
    return `${g.events.length}|${g.phase}|${g.turn}|${g.wall.remaining}|${g.wall.rinshan.length}`;
  }

  get(g: Game, seat: number, opts: ForecastOpts = {}): TileId | null {
    const at = ForecastCache.stateKey(g);
    if (at !== this.at) {
      this.memo.clear();
      this.at = at;
    }
    const key = `${seat}|${opts.discard ?? ''}|${!!opts.riichi}`;
    if (!this.memo.has(key)) this.memo.set(key, forecastNextDraw(g, seat, opts));
    return this.memo.get(key)!;
  }

  // 现在缓存的是哪个局面算出来的
  get stateAt(): string {
    return this.at;
  }
}

export interface ForeseenWin {
  seat: number;
  // 自摸是 null，荣和是放铳的人
  from: number | null;
  // 和了的人这一手进账多少（不含本场、立直棒）：荣和是放铳的付的，自摸是三家付的加起来
  gain: number;
}

// 复制品 c 从现在照电脑的打法往下打（会鸣牌、会和牌；她自己也照她的电脑打法，演算里不再套演算），
// 到她（seat）在 start 之后摸到牌、或者这一局结束。返回别人的和牌（一炮多响取第一家）；没人和、或者是她自己和了是 null
function playOut(c: Game, seat: number, start: number): ForeseenWin | null {
  for (let guard = 0; guard < 120; guard++) {
    if (c.phase === 'roundEnd' || c.phase === 'gameEnd') {
      const end = c.events.slice(start).find((e) => e.type === 'roundEnd');
      const w = end?.type === 'roundEnd' ? end.result.wins.find((x) => x.seat !== seat) : undefined;
      if (!w) return null;
      const r = w.result;
      const gain = w.from !== null ? r.ron : w.seat === c.dealer ? r.tsumoOtherPays * 3 : r.tsumoDealerPays + r.tsumoOtherPays * 2;
      return { seat: w.seat, from: w.from, gain };
    }
    if (c.phase === 'calls') {
      for (const s of c.waitingSeats()) c.act(s, chooseAction(c, s, styleOf(c, s)));
      continue;
    }
    if (c.phase !== 'turn') return null;
    if (c.turn === seat && c.events.slice(start).some((e) => e.type === 'draw' && e.seat === seat)) return null;
    c.act(c.turn, chooseAction(c, c.turn, styleOf(c, c.turn)));
  }
  return null;
}

// 别人刚打出一张（calls）：她和别人都回应，她这一手照 mine 做（过，或者吃、碰）；别人照电脑的打法
function respond(c: Game, seat: number, mine: Action): void {
  for (const s of c.waitingSeats()) c.act(s, s === seat ? mine : chooseAction(c, s, styleOf(c, s)));
}

// 怜的鸣牌错开：别人刚打出一张（calls），她要是不鸣，往下演算到她下一次摸牌或这一局结束，看有没有别人和牌（forecastOthersWin）。
// 和 forecastNextDraw 不一样，别人照电脑的打法打：会鸣牌、会和牌
export function forecastOthersWin(g: Game, seat: number, mine: Action = { type: 'pass' }): ForeseenWin | null {
  if (depth > 0) return null;
  if (g.phase !== 'calls' || !g.waitingSeats().includes(seat)) return null;
  depth++;
  try {
    const c = cloneGame(g);
    const start = c.events.length;
    respond(c, seat, mine);
    return playOut(c, seat, start);
  } finally {
    depth--;
  }
}

// 她鸣了 call 以后打哪张，这一巡就没人和：先挑向听少的打法，一张张演算过去，返回第一张演算下来没人和的；
// 打了向听比 maxSh 多的不挑。鸣不成（别人荣和、别人的碰抢先）、怎么打都有人和是 null
export function forecastShift(g: Game, seat: number, call: Action, maxSh: number): TileId | null {
  if (depth > 0) return null;
  if (g.phase !== 'calls' || !g.waitingSeats().includes(seat)) return null;
  depth++;
  try {
    const c = cloneGame(g);
    const start = c.events.length;
    respond(c, seat, call);
    if (c.phase !== 'turn' || c.turn !== seat) return null;
    const p = c.players[seat];
    const tried = new Set<number>();
    const opts: { tile: TileId; sh: number }[] = [];
    for (const a of c.legalActions(seat)) {
      if (a.type !== 'discard' || a.riichi || tried.has(kindOf(a.tile))) continue;
      tried.add(kindOf(a.tile));
      const left = toCounts(p.hand.filter((t) => t !== a.tile));
      const sh = shanten(left, p.melds.length);
      if (sh <= maxSh) opts.push({ tile: a.tile, sh });
    }
    opts.sort((a, b) => a.sh - b.sh);
    for (const o of opts) {
      const d = cloneGame(c);
      d.act(seat, { type: 'discard', tile: o.tile, riichi: false });
      if (playOut(d, seat, start) === null) return o.tile;
    }
    return null;
  } finally {
    depth--;
  }
}
