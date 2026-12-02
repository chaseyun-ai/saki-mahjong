import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { SUMIRE, aimHit, sumireAbility, sumireDrawn, sumireRead, sumireTarget } from '../src/abilities/sumire';
import { chooseAction } from '../src/ai/ai';
import { Game } from '../src/engine/game';
import { shanten } from '../src/engine/shanten';
import { type Kind, kindOf, toCounts } from '../src/engine/tiles';

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;

// 堇坐 0 号位，东 1 局开打
function table(seed = 5) {
  const ids = ['sumire', 'izumi', 'izumi', 'izumi'];
  return new Game({ seed, players: ids.map((id) => ({ name: id, ability: byId(id).ability })) });
}

// 把 seat 的手牌换成这些牌种（先从牌山里拿，牌山里没有了从 from 这几家手里拿、换一张牌山里的给他；原来的牌放回牌山，牌的总数不变）
function give(g: Game, seat: number, kinds: Kind[], from: number[] = []) {
  const p = g.players[seat];
  const old = p.hand.slice();
  p.hand = [];
  const take = (k: Kind) => {
    // 自己手里本来就有的
    const o = old.findIndex((t) => kindOf(t) === k);
    if (o >= 0) return old.splice(o, 1)[0];
    let i = g.wall.live.findIndex((t) => kindOf(t) === k);
    if (i < 0) {
      const s = from.find((x) => g.players[x].hand.some((t) => kindOf(t) === k));
      if (s === undefined) throw new Error(`no ${k}`);
      const j = g.players[s].hand.findIndex((t) => kindOf(t) === k);
      i = g.wall.live.findIndex((t) => !kinds.includes(kindOf(t)));
      [g.players[s].hand[j], g.wall.live[i]] = [g.wall.live[i], g.players[s].hand[j]];
    }
    const t = g.wall.live[i];
    g.wall.live[i] = old.pop()!;
    return t;
  };
  for (const k of kinds) p.hand.push(take(k));
}

// 牌种：m 万、p 筒、s 索 1-9，z 东南西北白发中 1-7
const K = (s: string): Kind[] =>
  [...s.matchAll(/(\d+)([mpsz])/g)].flatMap(([, d, suit]) => [...d].map((n) => 'mpsz'.indexOf(suit) * 9 + Number(n) - 1));

describe('弘世堇：读目标多半会打哪一类牌', () => {
  it('目标接下来多半会打的牌：拿掉以后向听不变、进张掉得最少的那几种；它们最多的那一类', () => {
    const g = table();
    const t = sumireTarget(g, 0)!;
    // 万子一条龙，索子一对，筒子两张孤张（1p、9p）
    give(g, t, K('123456789m19p55s'), [0, 1, 2, 3].filter((x) => x !== t && x !== 0));
    const read = sumireRead(g, 0)!;
    expect(read.target).toBe(t);
    expect(read.suit).toBe(1);
    expect(read.kinds.has(K('1p')[0])).toBe(true);
    expect(read.kinds.has(K('9p')[0])).toBe(true);
    expect(read.kinds.size).toBe(SUMIRE.look);
  });

  it('看不出孤张时也一样：多出来的那一张在哪一门就猜哪一门（手里一张都没有的那一类不挑）', () => {
    const g = table();
    const t = sumireTarget(g, 0)!;
    // 万 6 张两组顺子、索 3 张一组，筒子 2345p 多一张
    give(g, t, K('123345m2345p678s'), [0, 1, 2, 3].filter((x) => x !== t && x !== 0));
    const read = sumireRead(g, 0)!;
    expect(read.suit).toBe(1);
    expect(read.kinds.has(K('2p')[0]) || read.kinds.has(K('5p')[0])).toBe(true);
  });

  it('拉满弓：听到目标的孤张是 2，听到那一类是 1，都不是 0', () => {
    const g = table();
    const t = sumireTarget(g, 0)!;
    give(g, t, K('1234556789m19p5s'), [0, 1, 2, 3].filter((x) => x !== t && x !== 0));
    const read = sumireRead(g, 0)!;
    // 听 1p4p（两面 23p）：1p 是孤张
    expect(aimHit(toCounts(K('123m456m789m11s23p').map((k) => k * 4)), 0, read)).toBe(2);
    // 听 5p8p（67p）：筒子，不是孤张
    expect(aimHit(toCounts(K('123m456m789m11s67p').map((k) => k * 4)), 0, read)).toBe(1);
    // 听 3m6m（45m）：万子
    expect(aimHit(toCounts(K('123m789m123s11z45m').map((k) => k * 4)), 0, read)).toBe(0);
    give(g, 0, K('123m456m789m11s67p'), [0, 1, 2, 3].filter((x) => x !== t && x !== 0));
    expect(sumireDrawn(g, 0)).toBe(1);
  });

  it('听牌了、听的不是那一类：换一张进来，换个打法就听到那一类；和了牌不送', () => {
    const save = SUMIRE.draw;
    SUMIRE.draw = 1;
    try {
      let moved = 0;
      let tried = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const g = table(seed);
        const t = sumireTarget(g, 0)!;
        try {
          give(g, t, K('1234556789m19p5s'), [0, 1, 2, 3].filter((x) => x !== t && x !== 0));
          // 单骑 2z（字牌），目标多半打筒子
          give(g, 0, K('123s789s111z456m2z'), [0, 1, 2, 3].filter((x) => x !== t && x !== 0));
        } catch {
          continue; // 要的牌在王牌里，换个种子
        }
        tried++;
        g.players[t].discards = [];
        const read = sumireRead(g, 0)!;
        expect(read.suit).toBe(1);
        const before = toCounts(g.players[0].hand);
        expect(shanten(before, 0)).toBe(0);
        sumireAbility.beforeDraw!(g, 0, false);
        const k = kindOf(g.wall.live[0]);
        before[k]++;
        // 不是和了牌
        expect(shanten(before, 0)).toBe(0);
        // 打掉一张能听到目标的孤张（1p、9p、5s）或者筒子
        const can = [...new Set(g.players[0].hand.map(kindOf)), k].some((d) => {
          const c = before.slice();
          if (!c[d]) return false;
          c[d]--;
          return shanten(c, 0) === 0 && aimHit(c, 0, read) > 0;
        });
        if (can) moved++;
      }
      expect(tried).toBeGreaterThan(10);
      expect(moved).toBe(tried);
    } finally {
      SUMIRE.draw = save;
    }
  });

  it('手牌往那一类发展：听牌时听到目标那一类牌的比例比不发动时高', () => {
    const save = SUMIRE.draw;
    const rate = (draw: number) => {
      SUMIRE.draw = draw;
      let tenpai = 0;
      let aimed = 0;
      for (let seed = 1; seed <= 16; seed++) {
        const ids = ['sumire', 'izumi', 'izumi', 'izumi'];
        const seats = ids.map(byId);
        const g = new Game({ seed, format: 'east', players: seats.map((c) => ({ name: c.id, ability: c.ability })) });
        let steps = 0;
        while (g.phase !== 'gameEnd' && ++steps < 20000) {
          if (g.phase === 'roundEnd') {
            g.nextRound();
            continue;
          }
          const s = g.waitingSeats()[0];
          const a = chooseAction(g, s, seats[s].ai);
          g.act(s, a);
          // 她打完牌（13 张）听牌了没有、听的是不是读出来的那一类
          if (s === 0 && a.type === 'discard' && g.players[0].hand.length % 3 === 1) {
            const c = toCounts(g.players[0].hand);
            if (shanten(c, g.players[0].melds.length) !== 0) continue;
            tenpai++;
            if (sumireDrawn(g, 0) > 0) aimed++;
          }
        }
      }
      return aimed / tenpai;
    };
    try {
      const on = rate(save);
      const off = rate(0);
      expect(on).toBeGreaterThan(off + 0.1);
    } finally {
      SUMIRE.draw = save;
    }
  }, 240000);
});
