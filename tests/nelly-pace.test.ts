import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AWAI } from '../src/abilities/awai';
import { type Character, CHARACTERS } from '../src/abilities/characters';
import { NELLY, NELLY_PACE, NELLY_WAVE, type NellyCurve, nellyCurve, nellyCurveCheck, nellyDue, nellyHold, nellyKnights, nellyPace, nellyPaceTurn, nellyReds, nellyTailRun, nellyTier, nellyTripleRun, nellyWave } from '../src/abilities/nelly';
import { chooseAction } from '../src/ai/ai';
import { Game } from '../src/engine/game';
import { shanten } from '../src/engine/shanten';
import { toCounts } from '../src/engine/tiles';

// 涅莉（运势曲线·快慢版，默认的版本）：正红的三倍满来得快慢跟着曲线走，越高越快、越挡得住别人；
// 没到红线的局配牌、摸牌都跟着运势走。定巡版（第 8 巡）见 nelly-wave.test.ts
const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;
const P = NELLY_PACE;
const W = NELLY_WAVE;

// 电脑的淡不放主动技能，免得测出来的是淡的效果
beforeAll(() => Object.assign(AWAI, { aiSkills: false }));
afterAll(() => Object.assign(AWAI, { aiSkills: true }));

const LINEUPS = [
  ['nelly', 'saki', 'nodoka', 'hiroe'],
  ['koromo', 'nelly', 'hiroe', 'mihoko'],
  ['toki', 'kasumi', 'nelly', 'teru'],
  ['nodoka', 'mihoko', 'hiroe', 'nelly'],
];

function run(g: Game, seats: Character[]): Game {
  let steps = 0;
  while (g.phase !== 'gameEnd' && ++steps < 40000) {
    if (g.phase === 'roundEnd') {
      g.nextRound();
      continue;
    }
    const s = g.waitingSeats()[0];
    g.act(s, chooseAction(g, s, seats[s].ai));
  }
  return g;
}

const deals = (g: Game, me: number, i: number) => (g.firstDealer + (i % 4)) % 4 === me;

// 玩家的涅莉坐 0 号位，曲线换成 base（不拖），发好东一局的牌
function dealt(base: number[], seed = 1, variant?: string): Game {
  const g = new Game({ seed, format: 'south', players: ['nelly', 'izumi', 'izumi', 'izumi'].map((id, i) => ({ name: id, ability: byId(id).ability, manual: i === 0, variant: i === 0 ? variant : undefined })) });
  (g.abilityGameState[0] as { curve: NellyCurve }).curve = { base, luck: [...base], edited: null, purple: null };
  g.abilities[0]!.setPreDeal!(g, 0, [], undefined);
  g.deal();
  return g;
}

// 刚发好的 13 张的向听（庄家摸的第一张不算）
const startShanten = (g: Game, s: number) => {
  const p = g.players[s];
  const hand = p.hand.length % 3 === 2 && p.drawn !== null ? p.hand.filter((_, i) => i !== p.hand.lastIndexOf(p.drawn!)) : p.hand;
  return shanten(toCounts(hand), p.melds.length);
};

describe('涅莉（快慢版）', () => {
  it('默认是快慢版（电脑、玩家都是）；选人页选定巡是 variant: fixed，盲押、初版不是曲线版', () => {
    const mk = (p: object) => new Game({ seed: 1, format: 'south', players: ['nelly', 'izumi', 'izumi', 'izumi'].map((id, i) => ({ name: id, ability: byId(id).ability, ...(i === 0 ? p : {}) })) });
    expect(nellyPace(mk({}), 0)).toBe(true);
    expect(nellyPace(mk({ manual: true }), 0)).toBe(true);
    expect(nellyWave(mk({ variant: 'fixed' }), 0)).toBe(true);
    expect(nellyPace(mk({ variant: 'fixed' }), 0)).toBe(false);
    expect(nellyPace(mk({ variant: 'blind' }), 0)).toBe(false);
    expect(nellyPace(mk({ startForm: true }), 0)).toBe(false);
  });

  it(`正红越高三倍满越快：刚过红线第 ${P.slow} 巡，每高 ${P.step} 早一巡，顶上第 ${P.fast} 巡`, () => {
    expect(nellyPaceTurn(W.red)).toBe(P.slow);
    expect(nellyPaceTurn(W.top)).toBe(P.fast);
    for (let k = 0; k < P.slow - P.fast; k++) {
      expect(nellyPaceTurn(W.red + k * P.step)).toBe(P.slow - k);
      expect(nellyPaceTurn(W.red + (k + 1) * P.step - 0.01)).toBe(P.slow - k);
    }
    for (let x = W.red; x < W.top; x += 0.01) expect(nellyPaceTurn(x + 0.01)).toBeLessThanOrEqual(nellyPaceTurn(x));
  });

  it('正红那一局第几巡自摸三倍满、别人一向听摸不到听牌的牌的机会，都照那一局有多高（放铳一次早一巡，最早第 4 巡）；定巡版都是第 8 巡、都挡', () => {
    for (const luck of [1, 1.05, 1.24, 1.4, 1.6]) {
      const g = dealt([luck, 0.2, 0.1, -0.3, 0.1, -0.2, 0.4, 0.3]);
      expect(nellyTier(g, 0)).toBe(1);
      expect(nellyDue(g, 0)).toBe(nellyPaceTurn(luck));
      expect(nellyHold(g, 0)).toBeCloseTo((P.hold * (luck - W.red)) / (W.top - W.red), 5);
      (g.abilityGameState[0] as { dealIns?: number }).dealIns = 1;
      expect(nellyDue(g, 0)).toBe(Math.max(W.minTurn, nellyPaceTurn(luck) - 1));
      (g.abilityGameState[0] as { dealIns?: number }).dealIns = 20;
      expect(nellyDue(g, 0)).toBe(W.minTurn);
      const f = dealt([luck, 0.2, 0.1, -0.3, 0.1, -0.2, 0.4, 0.3], 1, 'fixed');
      expect(nellyDue(f, 0)).toBe(W.turn);
      expect(nellyHold(f, 0)).toBe(NELLY.slow[1]);
    }
    // 没到红线的局不挡
    expect(nellyHold(dealt([0.8, 0.2, 0.1, -0.3, 0.1, -0.2, 1.4, 0.3]), 0)).toBe(0);
  });

  it('没到红线的局：零线以下配牌差一点，零线以上好一点（定巡版配牌照常）', () => {
    const rest = [0.2, 0.1, 1.3, 0.1, -0.2, 1.2, 0.3];
    const avg = (luck: number, variant?: string) => {
      let s = 0;
      for (let seed = 1; seed <= 60; seed++) s += startShanten(dealt([luck, ...rest], seed, variant), 0);
      return s / 60;
    };
    const [low, high, plainLow, plainHigh] = [avg(-1), avg(0.9), avg(-1, 'fixed'), avg(0.9, 'fixed')];
    console.log(`起手向听（60 场平均）：运势 -1 是 ${low.toFixed(2)}（定巡版 ${plainLow.toFixed(2)}），运势 0.9 是 ${high.toFixed(2)}（定巡版 ${plainHigh.toFixed(2)}）`);
    expect(plainLow).toBeCloseTo(plainHigh, 5);
    expect(low - plainLow).toBeGreaterThan(0.6);
    expect(plainHigh - high).toBeGreaterThan(0.3);
  });

  it('电脑的涅莉开局照估值挑一条曲线（拖一局，或者三连峰叠成紫峰），都合规矩；三个正红她一局庄都不坐，紫峰那一局她坐庄；优希在场电脑拖出三个正红时庄只落在最后一个正红上；正红不都挤在刚过红线', () => {
    let edited = 0;
    let made = 0;
    let quick = 0;
    let threes = 0;
    let yMade = 0;
    const turns = new Map<number, number>();
    for (let seed = 1; seed <= 400; seed++) {
      const me = seed % 4;
      const fd = (seed >> 2) % 4;
      const ids = [0, 1, 2, 3].map((i) => (i === me ? 'nelly' : 'izumi'));
      const g = new Game({ seed, format: 'south', firstDealer: fd, players: ids.map((id) => ({ name: id, ability: byId(id).ability })) });
      const c = nellyCurve(g, me);
      expect(nellyCurveCheck(c.base, c.luck, c.purple, false)).toBeNull();
      const reds = nellyReds(c.luck);
      if (c.edited !== null) {
        edited++;
        if (reds.length > nellyReds(c.base).length) {
          made++;
          if (nellyPaceTurn(c.luck[c.edited]) < P.slow) quick++;
        }
      }
      for (const i of reds) if (i !== c.purple) turns.set(nellyPaceTurn(c.luck[i]), (turns.get(nellyPaceTurn(c.luck[i])) ?? 0) + 1);
      if (c.purple !== null) {
        expect(c.purple).toBe(nellyTripleRun(c.base) + 1);
        expect(deals(g, me, c.purple)).toBe(true);
      } else if (reds.length === 3) {
        threes++;
        expect(reds.some((i) => deals(g, me, i))).toBe(false);
        if (nellyTailRun(c.luck)) expect(g.firstDealer).toBe(me);
      } else expect(g.firstDealer).toBe(fd);
      const yi = (me + 1 + (seed % 3)) % 4;
      const withYuuki = new Game({ seed, format: 'south', players: [0, 1, 2, 3].map((i) => (i === me ? 'nelly' : i === yi ? 'yuuki' : 'izumi')).map((id) => ({ name: id, ability: byId(id).ability })) });
      const y = nellyCurve(withYuuki, me);
      expect(withYuuki.firstDealer).toBe(yi);
      expect(nellyCurveCheck(y.base, y.luck, y.purple, true)).toBeNull();
      expect(nellyTailRun(y.luck)).toBe(false);
      const yr = nellyReds(y.luck);
      if (y.edited !== null && yr.length === 3 && nellyReds(y.base).length < 3) {
        yMade++;
        expect(yr.slice(0, 2).some((i) => deals(withYuuki, me, i))).toBe(false);
      }
    }
    const spread = [...turns.entries()].sort((a, b) => a[0] - b[0]);
    console.log(`快慢版电脑调曲线：400 场拖了一局 ${edited} 场，拖出新的正红 ${made} 场（比刚过红线快的 ${quick} 场），三个正红 ${threes} 场；优希在场拖出第三个正红 ${yMade} 场；正红第几巡：${spread.map(([t, n]) => `${t} 巡 ${n}`).join('、')}`);
    expect(edited).toBeGreaterThan(300);
    expect(made).toBeGreaterThan(200);
    expect(quick).toBeGreaterThan(made * 0.3);
    expect(threes).toBeGreaterThan(150);
    expect(yMade).toBeGreaterThan(30);
    expect(spread.length).toBeGreaterThanOrEqual(5);
  });

  it('打整场：正红照那一局的高度准时自摸三倍满；慢的正红别人追得上，召唤七姐妹、骑士挡下', () => {
    let reds = 0;
    let onTime = 0;
    let missed = 0;
    let vetoes = 0;
    const dues = new Set<number>();
    for (let seed = 1; seed <= 24; seed++) {
      const ids = LINEUPS[seed % 4];
      const seats = ids.map(byId);
      const me = ids.indexOf('nelly');
      const g = new Game({ seed, format: 'south', players: seats.map((c) => ({ name: c.id, ability: c.ability })) });
      const plays = new Map<number, number>([[0, 1]]);
      let slot = 0;
      let dealIns = 0;
      g.onEvent((e) => {
        if (e.type === 'roundStart' && e.slot !== undefined) {
          slot = e.slot;
          plays.set(slot, (plays.get(slot) ?? 0) + 1);
        }
        if (e.type === 'ability' && e.seat === me && e.text === '骑士') vetoes++;
        if (e.type !== 'roundEnd') return;
        const k = plays.get(slot)! - 1;
        const c = nellyCurve(g, me);
        const isPurple = c.purple === slot;
        const tier = nellyTier(g, me);
        const dealtIn = e.result.wins.some((x) => x.from === me);
        if (tier > 0) {
          const due = Math.max(W.minTurn, nellyPaceTurn(c.luck[slot]) - dealIns) + (isPurple ? W.purpleStep * k : 0);
          if (!dealtIn) expect(nellyDue(g, me)).toBe(due);
          dues.add(due);
          reds++;
          const w = e.result.wins.find((x) => x.seat === me);
          if (w && w.from === null && w.result.limitName === '三倍满' && g.players[me].discards.length + 1 === due) onTime++;
          else if (!e.result.wins.some((x) => x.seat !== me)) missed++;
        }
        if (dealtIn) dealIns++;
        if (e.result.kind === 'abortive') plays.set(slot, k);
      });
      run(g, seats);
      expect(nellyKnights(g, me).left).toBe(W.knights - nellyKnights(g, me).broken.length);
    }
    console.log(`快慢版正红：${reds} 局，准时自摸三倍满 ${onTime} 局，没被先和却没准时 ${missed} 局，第几巡和 ${[...dues].sort((a, b) => a - b).join('、')}；骑士挡下 ${vetoes} 次`);
    expect(reds).toBeGreaterThan(40);
    expect(onTime / reds).toBeGreaterThan(0.75);
    expect(missed).toBeLessThanOrEqual(3);
    expect(dues.size).toBeGreaterThanOrEqual(4);
    expect(vetoes).toBeGreaterThan(5);
  }, 300000);
});
