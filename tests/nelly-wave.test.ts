import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AWAI } from '../src/abilities/awai';
import { type Character, CHARACTERS } from '../src/abilities/characters';
import { NELLY_PACE, NELLY_WAVE, type NellyCurve, nellyCurve, nellyCurveCheck, nellyCurveGen, nellyDragOf, nellyDue, nellyKnights, nellyPool, nellyReds, nellyRipple, nellyTailRun, nellyTier, nellyTripleRun, nellyWave } from '../src/abilities/nelly';
import { chooseAction } from '../src/ai/ai';
import { Game, type WinInfo } from '../src/engine/game';

// 涅莉（运势曲线·定巡版）：开局一条整场的运势曲线（拖一局整条跟着动），正红的局第 8 巡一发自摸三倍满，三连峰叠成紫峰，七姐妹是七名骑士
const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const up = (luck: number[], i: number, v: number) => luck.map((x, j) => (j === i ? v : x));

// 电脑的淡不放主动技能，免得测出来的是淡的效果；这个文件测的是定巡版（快慢版见 nelly-pace.test.ts）
beforeAll(() => {
  Object.assign(AWAI, { aiSkills: false });
  Object.assign(NELLY_PACE, { on: false });
});
afterAll(() => {
  Object.assign(AWAI, { aiSkills: true });
  Object.assign(NELLY_PACE, { on: true });
});

const LINEUPS = [
  ['nelly', 'saki', 'nodoka', 'hiroe'],
  ['koromo', 'nelly', 'hiroe', 'mihoko'],
  ['toki', 'kasumi', 'nelly', 'teru'],
  ['nodoka', 'mihoko', 'hiroe', 'nelly'],
];

// 打完一整场：发牌前（玩家的涅莉东一局调曲线）照 predeal 定，别的都交给电脑
function run(g: Game, seats: Character[], predeal?: () => void): Game {
  let steps = 0;
  while (g.phase !== 'gameEnd' && ++steps < 40000) {
    if (g.phase === 'roundEnd') {
      g.nextRound();
      continue;
    }
    if (g.phase === 'predeal') {
      predeal?.();
      g.deal();
      continue;
    }
    const s = g.waitingSeats()[0];
    g.act(s, chooseAction(g, s, seats[s].ai));
  }
  return g;
}

// 面板上的值：拖第 at 局（加 1，-1 是没拖）到 to（乘 100），purple 是紫峰那一局加 1（0 是不叠）
const values = (at: number, to: number, purple = 0) => ({ at: at + 1, to: Math.round(to * 100), purple });
// 她坐不坐第 i 局的庄
const deals = (g: Game, me: number, i: number) => (g.firstDealer + (i % 4)) % 4 === me;

describe('涅莉（运势曲线版）：曲线', () => {
  it('默认是运势曲线版（电脑、玩家都是）；选人页选盲押是 variant: blind，选初版是 startForm', () => {
    const mk = (p: object) => new Game({ seed: 1, format: 'south', players: ['nelly', 'izumi', 'izumi', 'izumi'].map((id, i) => ({ name: id, ability: byId(id).ability, ...(i === 0 ? p : {}) })) });
    expect(nellyWave(mk({}), 0)).toBe(true);
    expect(nellyWave(mk({ manual: true }), 0)).toBe(true);
    expect(nellyWave(mk({ variant: 'blind' }), 0)).toBe(false);
    expect(nellyWave(mk({ startForm: true }), 0)).toBe(false);
    expect(nellyKnights(mk({}), 0).left).toBe(NELLY_WAVE.knights);
    expect(NELLY_WAVE.knights).toBe(7);
  });

  it('自然生成的曲线：总和在零以上；半庄 1–3 个正红（多半 2 个），东风战 1–2 个；优希在场南二到南四最多一个正红', () => {
    const count = [0, 0, 0, 0];
    for (let seed = 1; seed <= 600; seed++) {
      const c = nellyCurveGen(8, seed);
      expect(sum(c)).toBeGreaterThan(0);
      expect(c.every((v) => v >= NELLY_WAVE.floor && v <= NELLY_WAVE.top)).toBe(true);
      const n = nellyReds(c).length;
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(3);
      count[n]++;
      const east = nellyCurveGen(4, seed);
      expect(sum(east)).toBeGreaterThan(0);
      expect(nellyReds(east).length).toBeGreaterThanOrEqual(1);
      expect(nellyReds(east).length).toBeLessThanOrEqual(2);
      const yuuki = nellyCurveGen(8, seed, true);
      expect(nellyReds(yuuki).filter((i) => i >= 5).length).toBeLessThanOrEqual(1);
    }
    expect(count[2]).toBeGreaterThan(count[1]);
    expect(count[1]).toBeGreaterThan(count[3]);
    expect(count[3]).toBeGreaterThan(60);
  });

  it('拖一局，整条曲线跟着动：旁边的局跟着走，离得远的让出运势，总量不变；往下拖反过来；到顶、到底的局停住', () => {
    const base = [0.3, 1.1, 0.5, -0.4, 0.2, 0.9, 0.7, -0.2];
    const r = nellyRipple(base, 3, 0.3);
    expect(r[3]).toBe(0.3);
    expect(sum(r)).toBeCloseTo(sum(base), 6);
    expect(r[2]).toBeGreaterThan(base[2]);
    expect(r[4]).toBeGreaterThan(base[4]);
    for (const j of [0, 6, 7]) expect(r[j]).toBeLessThan(base[j]);
    const down = nellyRipple(base, 3, -1);
    for (const j of [0, 6, 7]) expect(down[j]).toBeGreaterThan(base[j]);
    expect(sum(down)).toBeCloseTo(sum(base), 6);
    // 拖到顶：旁边跟着冲顶的停在顶上
    const top = nellyRipple([0.3, 1.5, 0.5, -0.4], 0, 1.6);
    expect(Math.max(...top)).toBe(NELLY_WAVE.top);
    expect(sum(top)).toBeCloseTo(sum([0.3, 1.5, 0.5, -0.4]), 6);
    // 随便拖：总和不变、不出范围、认得出是拖一局拖出来的（拖得多的认得出是哪一局；只拖了一两分的，哪一局都说得通）
    for (let seed = 1; seed <= 200; seed++) {
      const b = nellyCurveGen(seed % 2 ? 8 : 4, seed);
      for (let at = 0; at < b.length; at++)
        for (const v of [-1, -0.3, 0.4, 1.05, 1.6]) {
          const x = nellyRipple(b, at, v);
          expect(Math.round(sum(x) * 100)).toBe(Math.round(sum(b) * 100));
          expect(x.every((y) => y >= NELLY_WAVE.floor && y <= NELLY_WAVE.top)).toBe(true);
          if (Math.abs(v - b[at]) >= 0.1) expect(nellyDragOf(b, x)).toBe(at);
          else expect(nellyDragOf(b, x)).not.toBeNull();
        }
    }
  });

  it('调曲线的规矩：只能拖一局；正红最多 3 个（东风战 2 个）；总和在零以上；优希在场凑不成末尾三连；有三连峰才叠得成紫峰', () => {
    const base = [0.3, -0.4, 1.2, -0.2, 0.1, 1.3, -0.5, 0.2];
    expect(nellyCurveCheck(base, base, null, false)).toBeNull();
    expect(nellyCurveCheck(base, nellyRipple(base, 7, 1.2), null, false)).toBeNull();
    // 只动一个点（别的局没跟着动）、拖了两局，都不是拖一局拖得出来的
    expect(nellyCurveCheck(base, up(base, 7, 1.2), null, false)).toBe('只能拖一局');
    expect(nellyCurveCheck(base, nellyRipple(nellyRipple(base, 7, 1.2), 0, 0.6), null, false)).toBe('只能拖一局');
    expect(nellyCurveCheck(base, up(base, 7, 1.7), null, false)).toBe('拖出曲线的范围了');
    const three = [1.5, -0.4, 1.5, -0.2, 0.1, 1.5, 0.95, 0.2];
    expect(nellyCurveCheck(three, nellyRipple(three, 6, 1.05), null, false)).toBe('最多 3 个正红');
    const east = [1.5, -0.3, 1.5, 0.95];
    expect(nellyCurveCheck(east, nellyRipple(east, 3, 1.1), null, false)).toBe('最多 2 个正红');
    // 拖一局运势总量不变，总和照自然生成的（自然生成的一定在零以上）
    expect(nellyCurveCheck([-0.5, -0.5, 0.2, 0.1], [-0.5, -0.5, 0.2, 0.1], null, false)).toBe('曲线总和要在零以上');
    // 南二、南三已经正红，再把南四拖上去就是末尾三连：优希在场不行
    const tail = [0.3, -0.4, -0.2, -0.2, 0.1, 1.3, 1.2, 0.2];
    const tailed = nellyRipple(tail, 7, 1.2);
    expect(nellyCurveCheck(tail, tailed, null, false)).toBeNull();
    expect(nellyTailRun(tailed)).toBe(true);
    expect(nellyCurveCheck(tail, tailed, null, true)).toBe('优希在场当不了起家，南二到南四凑不成三连');
    // 三连峰（东三、东四、南一）叠成紫峰：中间那一局冲到顶，两边只剩一点；叠了就不能再动别的局
    const run = [0.3, -0.4, 1.2, 1.3, 1.1, -0.2, -0.5, 0.2];
    expect(nellyTripleRun(run)).toBe(2);
    const merged = run.map((v, i) => (i === 3 ? NELLY_WAVE.top : i === 2 || i === 4 ? 0.3 : v));
    expect(nellyCurveCheck(run, merged, 3, false)).toBeNull();
    expect(nellyCurveCheck(run, up(merged, 7, 0.5), 3, false)).toBe('叠了紫峰就不能再动别的局');
    expect(nellyTripleRun(base)).toBe(-1);
    expect(nellyCurveCheck(base, base, 3, false)).toBe('没有三连峰，叠不成紫峰');
  });

  it('电脑的涅莉开局就调好曲线（拖一局，或者三连峰叠成紫峰），都合规矩；三个正红她一局庄都不坐（末尾三连就是东起），紫峰那一局她坐庄；优希在场起家还是优希，电脑拖出三个正红时庄只落在最后一个正红上', () => {
    let edited = 0;
    let purple = 0;
    let tail = 0;
    let threes = 0;
    let moved = 0;
    let yEdited = 0;
    let yMade = 0;
    let yLast = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const me = seed % 4;
      const fd = (seed >> 2) % 4;
      const ids = [0, 1, 2, 3].map((i) => (i === me ? 'nelly' : 'izumi'));
      const g = new Game({ seed, format: 'south', firstDealer: fd, players: ids.map((id) => ({ name: id, ability: byId(id).ability })) });
      const c = nellyCurve(g, me);
      expect(nellyCurveCheck(c.base, c.luck, c.purple, false)).toBeNull();
      if (c.edited !== null) edited++;
      const reds = nellyReds(c.luck);
      if (c.purple !== null) {
        purple++;
        expect(c.purple).toBe(nellyTripleRun(c.base) + 1);
        expect(deals(g, me, c.purple)).toBe(true);
      } else if (reds.length === 3) {
        threes++;
        expect(reds.some((i) => deals(g, me, i))).toBe(false);
        if (g.firstDealer !== fd) moved++;
        if (nellyTailRun(c.luck)) {
          tail++;
          expect(g.firstDealer).toBe(me);
        }
      } else expect(g.firstDealer).toBe(fd);
      // 优希在场：起家是优希，涅莉凑不成末尾三连；紫峰只叠在她本来坐庄的那一局；拖出三个正红时庄只落在最后一个正红上（或者不落在正红上）
      const yi = (me + 1 + (seed % 3)) % 4;
      const withYuuki = new Game({ seed, format: 'south', players: [0, 1, 2, 3].map((i) => (i === me ? 'nelly' : i === yi ? 'yuuki' : 'izumi')).map((id) => ({ name: id, ability: byId(id).ability })) });
      const y = nellyCurve(withYuuki, me);
      expect(withYuuki.firstDealer).toBe(yi);
      expect(nellyCurveCheck(y.base, y.luck, y.purple, true)).toBeNull();
      expect(nellyTailRun(y.luck)).toBe(false);
      if (y.purple !== null) expect(deals(withYuuki, me, y.purple)).toBe(true);
      if (y.edited !== null) {
        yEdited++;
        const yr = nellyReds(y.luck);
        // 电脑拖出来的第三个正红：庄不落在前两个正红上。自然生成就是三个正红的，起家换不了，电脑不去动它
        if (yr.length === 3 && nellyReds(y.base).length < 3) {
          yMade++;
          expect(yr.slice(0, 2).some((i) => deals(withYuuki, me, i))).toBe(false);
          if (deals(withYuuki, me, yr[2])) yLast++;
        }
      }
    }
    console.log(`电脑调曲线：400 场拖了一局 ${edited} 场，叠紫峰 ${purple} 场；三个正红 ${threes} 场（换了起家 ${moved} 场，末尾三连东起 ${tail} 场）；优希在场拖了一局 ${yEdited} 场，拖出第三个正红 ${yMade} 场（庄落在最后一个正红上 ${yLast} 场）`);
    expect(edited).toBeGreaterThan(300);
    expect(purple).toBeGreaterThan(3);
    expect(tail).toBeGreaterThan(3);
    expect(moved).toBeGreaterThan(50);
    expect(yEdited).toBeGreaterThan(300);
    expect(yMade).toBeGreaterThan(50);
    expect(yLast).toBeGreaterThan(10);
  });

  it('玩家调曲线：不合规矩的照自然生成的；三个正红她都不坐庄（起家照原来的往下数，末尾三连就是东起），叠成紫峰那一局她坐庄；调好以后不再弹面板', () => {
    const me = 2;
    const mk = () => new Game({ seed: 7, format: 'south', firstDealer: 1, players: ['izumi', 'izumi', 'nelly', 'izumi'].map((id, i) => ({ name: id, ability: byId(id).ability, manual: i === me })) });
    const setCurve = (g: Game, base: number[]) => ((g.abilityGameState[me] as { curve: NellyCurve }).curve = { base, luck: [...base], edited: null, purple: null });

    // 拖出四个正红：不合规矩，照自然生成的（自然生成的三个正红东一、东三、南二也一样不坐庄：原来的起家下家她坐南二的庄，
    // 往下数对家当起家她坐东一的庄，上家当起家她三局都是闲家）
    const three = [1.5, -0.4, 1.5, -0.2, 0.1, 1.5, 0.95, 0.2];
    const bad = mk();
    expect(bad.phase).toBe('predeal');
    const ab = bad.abilities[me]!;
    expect(ab.preDeal!(bad, me).map((o) => o.id)).toEqual(['curve']);
    setCurve(bad, three);
    expect(ab.preDealCheck!(bad, me, values(6, 1.05))).toBe('最多 3 个正红');
    ab.setPreDeal!(bad, me, [], values(6, 1.05));
    expect(nellyCurve(bad, me).luck).toEqual(three);
    expect(bad.firstDealer).toBe(3);
    expect(ab.preDeal!(bad, me)).toEqual([]);

    // 三个正红（东一、东二、南三）：原来的起家（下家）她坐东二、南二的庄，往下数对家、上家，上家当起家她三局都是闲家
    const g3 = mk();
    const two = [1.3, 1.25, 0.2, -0.3, 0.1, 0.4, 0.95, 0.2];
    setCurve(g3, two);
    expect(deals(g3, me, 1)).toBe(true);
    ab.setPreDeal!(g3, me, [], values(6, 1.1));
    const c3 = nellyCurve(g3, me);
    expect(c3.edited).toBe(6);
    expect(nellyReds(c3.luck)).toEqual([0, 1, 6]);
    expect(g3.firstDealer).toBe(3);
    expect([0, 1, 6].some((i) => deals(g3, me, i))).toBe(false);

    // 末尾三连：东起，南二到南四她都是闲家，每一局第一次打都是正红
    const tail = [0.3, -0.4, -0.2, -0.2, 0.1, 1.3, 1.2, 0.2];
    const g = mk();
    setCurve(g, tail);
    ab.setPreDeal!(g, me, [], values(7, 1.2));
    expect(nellyCurve(g, me).edited).toBe(7);
    expect(nellyReds(nellyCurve(g, me).luck)).toEqual([5, 6, 7]);
    expect(g.firstDealer).toBe(me);
    const seen = new Set<number>();
    let tailRounds = 0;
    g.onEvent((e) => {
      if (e.type !== 'roundStart' || e.slot === undefined) return;
      const first = !seen.has(e.slot);
      seen.add(e.slot);
      expect(nellyTier(g, me)).toBe(first && e.slot >= 5 ? 1 : 0);
      if (e.slot >= 5 && first) {
        tailRounds++;
        expect(g.dealer).not.toBe(me);
      }
    });
    g.deal();
    run(g, ['izumi', 'izumi', 'nelly', 'izumi'].map(byId));
    expect(seen.has(0)).toBe(true);

    // 紫峰：三连峰东三、东四、南一叠在东四，东四她坐庄；叠了紫峰就不能再拖
    const p = mk();
    const peaks = [0.3, -0.4, 1.2, 1.3, 1.1, -0.2, -0.5, 0.2];
    setCurve(p, peaks);
    expect(ab.preDealCheck!(p, me, values(-1, 0, 4))).toBeNull();
    expect(ab.preDealCheck!(p, me, values(-1, 0, 3))).toBe('叠不成紫峰');
    expect(ab.preDealCheck!(p, me, values(7, 0.5, 4))).toBe('叠了紫峰就不能再拖别的局');
    ab.setPreDeal!(p, me, [], values(-1, 0, 4));
    const c = nellyCurve(p, me);
    expect(c.purple).toBe(3);
    expect(c.luck[3]).toBe(NELLY_WAVE.top);
    expect((p.firstDealer + 3) % 4).toBe(me);
  });
});

describe('涅莉（运势曲线版）：正红、紫峰', () => {
  it('正红的局第 8 巡一发自摸三倍满（前一巡立直；放铳一次早一巡，最早第 4 巡）；紫峰 0 本场、1 本场连和（第二手晚 3 巡），2 本场不保证和', () => {
    let reds = 0;
    let onTime = 0;
    let missed = 0;
    let faster = 0;
    let riichi = 0;
    const chain = [0, 0, 0];
    const chainWins = [0, 0];
    const combos = new Set<string>();
    for (let seed = 1; seed <= 24; seed++) {
      const ids = LINEUPS[seed % 4];
      const seats = ids.map(byId);
      const me = ids.indexOf('nelly');
      const g = new Game({ seed, format: 'south', players: seats.map((c) => ({ name: c.id, ability: c.ability })) });
      // 这一局（slot）打了第几次（东一局在建牌局时就开了）；她之前放铳几次
      const plays = new Map<number, number>([[0, 1]]);
      let slot = 0;
      let dealIns = 0;
      g.onEvent((e) => {
        if (e.type === 'roundStart' && e.slot !== undefined) {
          slot = e.slot;
          plays.set(slot, (plays.get(slot) ?? 0) + 1);
        }
        if (e.type !== 'roundEnd') return;
        const k = plays.get(slot)! - 1;
        const c = nellyCurve(g, me);
        const isPurple = c.purple === slot;
        const tier = nellyTier(g, me);
        if (isPurple) {
          chain[Math.min(k, 2)]++;
          expect(tier).toBe(k < 2 ? 1 : 0);
        } else expect(tier).toBe(k === 0 && c.luck[slot] >= NELLY_WAVE.red ? 1 : 0);
        // 结算时她放铳的那一下已经记上了（她放铳的局本来也没和）
        const dealtIn = e.result.wins.some((x) => x.from === me);
        if (tier > 0) {
          const due = Math.max(NELLY_WAVE.minTurn, NELLY_WAVE.turn - dealIns) + (isPurple ? NELLY_WAVE.purpleStep * k : 0);
          if (!dealtIn) expect(nellyDue(g, me)).toBe(due);
          if (due < NELLY_WAVE.turn) faster++;
          reds++;
          const w = e.result.wins.find((x) => x.seat === me);
          if (w && w.from === null && w.result.limitName === '三倍满' && g.players[me].discards.length + 1 === due) {
            onTime++;
            if (isPurple) chainWins[k]++;
            // 一般是第 7 巡立直、一发自摸（暗杠路线是岭上开花）；别人开杠翻出宝牌、默听就够三倍满的，不立直（不冲累计役满）
            if (w.result.yaku.some((y) => y.name === '立直')) riichi++;
            combos.add(w.result.yaku.map((y) => y.name).filter((n) => !['立直', '一发', '门前清自摸和'].includes(n)).join('+'));
          } else if (!e.result.wins.some((x) => x.seat !== me)) missed++;
        }
        if (dealtIn) dealIns++;
        // 途中流局等于没打：重打的本场还算第一次
        if (e.result.kind === 'abortive') plays.set(slot, k);
      });
      run(g, seats);
    }
    console.log(`曲线版正红：${reds} 局，准时自摸三倍满 ${onTime} 局（立直的 ${riichi} 局），没被先和却没准时 ${missed} 局，放铳以后早和的局 ${faster} 局；紫峰 0/1/2 本场 ${chain.join('/')} 局，前两手和了 ${chainWins.join('/')}；役种组合 ${combos.size} 种`);
    expect(reds).toBeGreaterThan(40);
    expect(missed).toBeLessThanOrEqual(1);
    expect(onTime / reds).toBeGreaterThan(0.75);
    expect(riichi / onTime).toBeGreaterThan(0.9);
    expect(faster).toBeGreaterThan(0);
    expect(combos.size).toBeGreaterThan(8);
  }, 300000);

  it('途中流局（九种九牌之类）：这一局等于没打，正红留给重打的本场；放铳记一次，正红的局早一巡，最早第 4 巡（只在内部记，技能栏不提）', () => {
    const g = new Game({ seed: 5, format: 'one', players: ['nelly', 'izumi', 'izumi', 'izumi'].map((id) => ({ name: id, ability: byId(id).ability })) });
    // 一局战：唯一的一局是正红
    expect(nellyTier(g, 0)).toBe(1);
    expect(nellyDue(g, 0)).toBe(NELLY_WAVE.turn);
    const ab = g.abilities[0]!;
    const gs = g.abilityGameState[0] as { used?: number[]; spent?: number; dealIns?: number };
    ab.onRoundEnd!(g, 0, { kind: 'abortive', reason: '九种九牌', wins: [], tenpai: [false, false, false, false], deltas: [0, 0, 0, 0] });
    expect(gs.used).not.toContain(0);
    expect(gs.spent).toBe(0);
    expect(nellyPool(g, 0)).toBeGreaterThanOrEqual(0);
    const dealIn = { seat: 1, from: 0 } as WinInfo;
    ab.onRoundEnd!(g, 0, { kind: 'win', wins: [dealIn], tenpai: [false, false, false, false], deltas: [0, 0, 0, 0] });
    expect(gs.dealIns).toBe(1);
    expect(nellyDue(g, 0)).toBe(NELLY_WAVE.turn - 1);
    gs.dealIns = 9;
    expect(nellyDue(g, 0)).toBe(NELLY_WAVE.minTurn);
    expect(ab.skill!(g, 0)!.note).not.toMatch(/放铳/);
  });
});

describe('涅莉（运势曲线版）：七姐妹的骑士', () => {
  it('召唤的局别人每要和一次，一名骑士挡下、碎掉（挡下的自摸这一巡和不了），七名用完就挡不住；没召唤的局不挡', () => {
    let vetoes = 0;
    let summoned = 0;
    // 24 场：咲的杠材重做以后，咲在桌上的那几场走向变了，16 场只召唤 8 次、挡下 4 次，样本不够
    for (let seed = 1; seed <= 24; seed++) {
      const ids = LINEUPS[seed % 4];
      const seats = ids.map(byId);
      const me = ids.indexOf('nelly');
      const g = new Game({ seed, format: 'south', players: seats.map((c) => ({ name: c.id, ability: c.ability })) });
      let left = NELLY_WAVE.knights;
      let guarded = false;
      // 骑士挡下的自摸：这一巡那张牌还在他手里，和不了
      let held: { seat: number; tile: number } | null = null;
      g.onEvent((e) => {
        if (e.type === 'roundStart') {
          guarded = false;
          held = null;
        }
        if (e.type === 'ability' && e.seat === me && e.text === '七姐妹') {
          expect(guarded).toBe(false);
          guarded = true;
          summoned++;
        }
        if (e.type === 'ability' && e.seat === me && e.text === '骑士') {
          expect(guarded).toBe(true);
          expect(e.target).not.toBe(me);
          left--;
          vetoes++;
          expect(nellyKnights(g, me).left).toBe(left);
          expect(nellyKnights(g, me).broken.length).toBe(NELLY_WAVE.knights - left);
          const p = g.players[e.target!];
          held = p.hand.length % 3 === 2 && p.drawn !== null ? { seat: e.target!, tile: p.drawn } : null;
        }
        if (e.type === 'discard' && held && e.seat === held.seat) held = null;
        if (e.type !== 'roundEnd') return;
        for (const w of e.result.wins) {
          if (w.seat === me || !g.binds(me, w.seat)) continue;
          // 召唤了还有骑士，别人就和不了
          if (guarded) expect(left).toBe(0);
          if (held && w.seat === held.seat) expect(w.tile).not.toBe(held.tile);
        }
      });
      run(g, seats);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(nellyKnights(g, me).left).toBe(left);
    }
    console.log(`七姐妹：召唤 ${summoned} 次，骑士挡下 ${vetoes} 次`);
    expect(summoned).toBeGreaterThan(10);
    expect(vetoes).toBeGreaterThan(3);
  }, 300000);

  it('玩家按技能召唤：一局召唤一次，召唤了按钮就灰掉；骑士只在挡下和牌时少；下一局要用再召唤', () => {
    const me = 0;
    const ids = ['nelly', 'izumi', 'izumi', 'izumi'];
    const g = new Game({ seed: 11, format: 'south', players: ids.map((id, i) => ({ name: id, ability: byId(id).ability, manual: i === me })) });
    const ab = g.abilities[me]!;
    // 发牌前不调曲线（照自然生成的）
    ab.setPreDeal!(g, me, [], undefined);
    g.deal();
    expect(g.phase).toBe('turn');
    expect(ab.skill!(g, me)!.enabled).toBe(true);
    expect(ab.skill!(g, me)!.knights).toEqual({ left: 7, max: 7, summoned: false });
    ab.pressSkill!(g, me);
    expect(ab.skill!(g, me)!.enabled).toBe(false);
    expect(ab.skill!(g, me)!.knights).toEqual({ left: 7, max: 7, summoned: true });
    ab.pressSkill!(g, me);
    expect(nellyKnights(g, me)).toEqual({ left: 7, summoned: true, broken: [] });
    // 这一局打完，下一局骑士回到她身边等着再召唤（挡下的才少）
    const start = g.round;
    const seats = ids.map(byId);
    while (g.round === start && g.phase !== 'gameEnd') {
      if (g.phase === 'roundEnd') {
        g.nextRound();
        break;
      }
      const s = g.waitingSeats()[0];
      g.act(s, chooseAction(g, s, seats[s].ai));
    }
    const k = nellyKnights(g, me);
    expect(k.summoned).toBe(false);
    expect(k.left).toBe(7 - k.broken.length);
    expect(ab.skill!(g, me)!.enabled).toBe(g.phase === 'turn' || g.phase === 'calls');
  });
});
