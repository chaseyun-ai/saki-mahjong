import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { kyoukoBreaking } from '../src/abilities/kyouko';
import { dangerKinds } from '../src/abilities/hiroe';
import { RYUUKA, ryuukaGuided, ryuukaMugoku, ryuukaMugokuHands, ryuukaMugokuLeft, ryuukaPillow, ryuukaPillowLeft, ryuukaRoute, ryuukaRouteStep, ryuukaSeeking, ryuukaSensesTenpai, ryuukaSetRoute } from '../src/abilities/ryuuka';
import { chooseAction } from '../src/ai/ai';
import { PILLOW, PillowPending, findPillowRoute } from '../src/ai/pillow';
import { HanchanSim } from '../src/story/hanchanSim';
import { Game } from '../src/engine/game';
import { shanten } from '../src/engine/shanten';
import { kindOf, toCounts } from '../src/engine/tiles';

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;

// 玩家操作龙华的一局战：配牌后停在选技能
function table(seed: number, others: string[], format: 'one' | 'east' | 'south' = 'one') {
  const me = seed % 4;
  const ids = others.slice();
  ids.splice(me, 0, 'ryuuka');
  const seats = ids.map(byId);
  const g = new Game({ seed, format, firstDealer: (seed >> 2) % 4, players: seats.map((c, s) => ({ name: c.id, ability: c.ability, manual: s === me })) });
  return { g, me, seats };
}

// 大家照电脑的打法把这一局打完（龙华的座位也交给 chooseAction：有路线就照路线）
function finish(g: Game, seats: (typeof CHARACTERS)[number][]) {
  let guard = 0;
  while ((g.phase === 'turn' || g.phase === 'calls') && guard++ < 2000) for (const s of g.waitingSeats()) g.act(s, chooseAction(g, s, seats[s].ai));
}

const snapshot = (g: Game) => JSON.stringify({ live: g.wall.live, rinshan: g.wall.rinshan, dora: g.wall.doraIndicators, ura: g.wall.uraIndicators, rng: g.rng, hands: g.players.map((p) => p.hand), events: g.events.length });

describe('清水谷龙华：怜的膝枕', () => {
  it('配牌后才问：一场 4 次，选了就记一次；无极天开着的局不问', () => {
    const { g, me } = table(1, ['izumi', 'miharu', 'mutsuki'], 'east');
    const ab = g.abilities[me]!;
    expect(g.phase).toBe('postdeal');
    expect(ab.postDeal!(g, me)).toMatchObject([{ id: 'pillow', enabled: true }]);
    expect(ryuukaPillowLeft(g, me)).toBe(RYUUKA.pillowUses);
    ab.setPostDeal!(g, me, ['pillow']);
    expect(ryuukaPillow(g, me)).toBe(true);
    expect(ryuukaPillowLeft(g, me)).toBe(RYUUKA.pillowUses - 1);
    // 演算还没交路线：不接管
    expect(ryuukaGuided(g, me)).toBe(null);
    // 不选就不记
    const b = table(2, ['izumi', 'miharu', 'mutsuki'], 'east');
    b.g.abilities[b.me]!.setPostDeal!(b.g, b.me, []);
    expect(ryuukaPillow(b.g, b.me)).toBe(false);
    expect(ryuukaPillowLeft(b.g, b.me)).toBe(RYUUKA.pillowUses);
    // 用完了、或者无极天开着：选项灰掉
    (b.g.abilityGameState[b.me] as { pillow: number }).pillow = RYUUKA.pillowUses;
    expect(ab.postDeal!(b.g, b.me)[0].enabled).toBe(false);
    (b.g.abilityGameState[b.me] as { pillow: number }).pillow = 0;
    (b.g.abilityGameState[b.me] as { mugokuAt: number }).mugokuAt = 0;
    expect(ab.postDeal!(b.g, b.me)[0].enabled).toBe(false);
    b.g.abilities[b.me]!.setPostDeal!(b.g, b.me, ['pillow']);
    expect(ryuukaPillow(b.g, b.me)).toBe(false);
  });

  it('演算不动正式的牌局：牌山、手牌、随机数、事件一点没变', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const { g, me } = table(seed, ['izumi', 'miharu', 'mutsuki']);
      g.abilities[me]!.setPostDeal!(g, me, ['pillow']);
      const before = snapshot(g);
      const r = findPillowRoute(g, me, { tries: 40 });
      expect(snapshot(g)).toBe(before);
      expect(g.phase).toBe('postdeal');
      expect(r.tries).toBeGreaterThan(0);
      expect(r.tries).toBeLessThanOrEqual(40);
    }
  }, 60000);

  it('找到的路线照着打：正式牌局和演算一模一样地打完，龙华和牌（普通牌桌过半的局找得到）', () => {
    let found = 0;
    let total = 0;
    for (let seed = 1; seed <= 16; seed++) {
      const { g, me, seats } = table(seed, ['izumi', 'miharu', 'mutsuki']);
      g.abilities[me]!.setPostDeal!(g, me, ['pillow']);
      const r = findPillowRoute(g, me, { tries: 80 });
      total++;
      if (!r.win) {
        expect(r.route).toEqual([]);
        expect(r.final).toBe(null);
        continue;
      }
      found++;
      const f = r.final!;
      expect(f.phase).toBe('roundEnd');
      expect(f.roundResult!.wins.some((w) => w.seat === me)).toBe(true);
      ryuukaSetRoute(g, me, r.route);
      expect(ryuukaGuided(g, me)).toBe('route');
      g.deal();
      finish(g, seats);
      // 一路都在路线上，没被打乱
      expect(ryuukaGuided(g, me)).toBe('route');
      expect(g.phase).toBe('roundEnd');
      expect(g.roundResult!.wins.map((w) => [w.seat, w.from, w.tile])).toEqual(f.roundResult!.wins.map((w) => [w.seat, w.from, w.tile]));
      expect(g.players.map((p) => p.score)).toEqual(f.players.map((p) => p.score));
      expect(g.players.map((p) => p.discards.map((d) => d.tile))).toEqual(f.players.map((p) => p.discards.map((d) => d.tile)));
      expect(g.wall.live).toEqual(f.wall.live);
    }
    expect(found).toBeGreaterThan(total / 2);
  }, 120000);

  it('桌上有能力者（怜的先见、咲、玄）也对得上', () => {
    let found = 0;
    for (const others of [
      ['toki', 'izumi', 'miharu'],
      ['saki', 'kuro', 'hiroe'],
    ]) {
      for (let seed = 1; seed <= 10; seed++) {
        const { g, me, seats } = table(seed, others);
        if (g.phase !== 'postdeal') continue;
        g.abilities[me]!.setPostDeal!(g, me, ['pillow']);
        const r = findPillowRoute(g, me, { tries: 60 });
        if (!r.win) continue;
        found++;
        ryuukaSetRoute(g, me, r.route);
        g.deal();
        finish(g, seats);
        expect(ryuukaGuided(g, me)).toBe('route');
        expect(g.roundResult!.wins.map((w) => [w.seat, w.from, w.tile])).toEqual(r.final!.roundResult!.wins.map((w) => [w.seat, w.from, w.tile]));
        expect(g.players.map((p) => p.score)).toEqual(r.final!.players.map((p) => p.score));
      }
    }
    expect(found).toBeGreaterThan(3);
  }, 120000);

  it('末原恭子鸣牌打乱流向也打断不了：借了膝枕的那一局封印不了，照路线打完，和演算一模一样', () => {
    let found = 0;
    let broke = 0;
    for (const others of [
      ['kyouko', 'izumi', 'miharu'],
      ['kyouko', 'saki', 'hiroe'],
    ]) {
      for (let seed = 1; seed <= 12; seed++) {
        const { g, me, seats } = table(seed, others);
        if (g.phase !== 'postdeal') continue;
        const ky = seats.findIndex((c) => c.id === 'kyouko');
        g.abilities[me]!.setPostDeal!(g, me, ['pillow']);
        const r = findPillowRoute(g, me, { tries: 60 });
        if (!r.win) continue;
        found++;
        ryuukaSetRoute(g, me, r.route);
        g.deal();
        let guard = 0;
        while (((g.phase as string) === 'turn' || (g.phase as string) === 'calls') && guard++ < 2000) {
          if (kyoukoBreaking(g, ky)) {
            broke++;
            // 恭子正在打乱流向：别人照样被封印，龙华不会
            expect(g.isSealed(me)).toBe(false);
            expect(ryuukaGuided(g, me)).toBe('route');
          }
          for (const s of g.waitingSeats()) g.act(s, chooseAction(g, s, seats[s].ai));
        }
        expect(ryuukaGuided(g, me)).toBe('route');
        expect(g.events.some((e) => e.type === 'ability' && e.text === '膝枕的路线乱了')).toBe(false);
        expect(g.roundResult!.wins.map((w) => [w.seat, w.from, w.tile])).toEqual(r.final!.roundResult!.wins.map((w) => [w.seat, w.from, w.tile]));
        expect(g.players.map((p) => p.score)).toEqual(r.final!.players.map((p) => p.score));
        expect(g.players.map((p) => p.discards.map((d) => d.tile))).toEqual(r.final!.players.map((p) => p.discards.map((d) => d.tile)));
      }
    }
    expect(found).toBeGreaterThan(5);
    // 确实碰上了恭子鸣牌打乱流向
    expect(broke).toBeGreaterThan(0);
    // 没借膝枕的局：恭子照样封印得了她
    let sealed = 0;
    for (let seed = 1; seed <= 12 && !sealed; seed++) {
      const { g, me, seats } = table(seed, ['kyouko', 'izumi', 'miharu']);
      if (g.phase !== 'postdeal') continue;
      const ky = seats.findIndex((c) => c.id === 'kyouko');
      g.abilities[me]!.setPostDeal!(g, me, []);
      g.deal();
      let guard = 0;
      while (((g.phase as string) === 'turn' || (g.phase as string) === 'calls') && guard++ < 2000) {
        if (kyoukoBreaking(g, ky)) {
          expect(g.isSealed(me)).toBe(true);
          sealed++;
        }
        for (const s of g.waitingSeats()) g.act(s, chooseAction(g, s, seats[s].ai));
      }
    }
    expect(sealed).toBeGreaterThan(0);
  }, 180000);

  it('没找到：这一次照样算用掉，这一局自己打（不接管）', () => {
    const { g, me, seats } = table(3, ['izumi', 'miharu', 'mutsuki'], 'east');
    g.abilities[me]!.setPostDeal!(g, me, ['pillow']);
    ryuukaSetRoute(g, me, null);
    expect(ryuukaGuided(g, me)).toBe(null);
    expect(ryuukaRoute(g, me)).toBe(null);
    expect(ryuukaPillowLeft(g, me)).toBe(RYUUKA.pillowUses - 1);
    g.deal();
    finish(g, seats);
    expect(g.phase).toBe('roundEnd');
  });

  it('路线对不上了（摸到的牌和演算时不一样）：剩下的照「先见」打法打完，不会卡住', () => {
    let seen = 0;
    for (let seed = 1; seed <= 8 && seen < 2; seed++) {
      const { g, me, seats } = table(seed, ['izumi', 'miharu', 'mutsuki']);
      g.abilities[me]!.setPostDeal!(g, me, ['pillow']);
      const r = findPillowRoute(g, me, { tries: 60 });
      if (!r.win || r.route.length < 3) continue;
      seen++;
      // 把第二步改坏
      const bad = r.route.map((s, i) => (i === 1 ? { ...s, held: 'x' } : s));
      ryuukaSetRoute(g, me, bad);
      let lost = 0;
      g.onEvent((e) => {
        if (e.type === 'ability' && e.text === '膝枕的路线乱了') lost++;
      });
      g.deal();
      finish(g, seats);
      expect(lost).toBe(1);
      expect(ryuukaGuided(g, me)).toBe('oracle');
      expect(g.phase).toBe('roundEnd');
    }
    expect(seen).toBe(2);
  }, 60000);

  it('照路线打的时候不碰随机数：路线上的每一步都是当时能做的操作', () => {
    const { g, me, seats } = table(1, ['izumi', 'miharu', 'mutsuki']);
    g.abilities[me]!.setPostDeal!(g, me, ['pillow']);
    const r = findPillowRoute(g, me, { tries: 80 });
    expect(r.win).toBe(true);
    ryuukaSetRoute(g, me, r.route);
    g.deal();
    let mine = 0;
    let guard = 0;
    while ((g.phase === 'turn' || g.phase === 'calls') && guard++ < 2000) {
      for (const s of g.waitingSeats()) {
        if (s !== me) {
          g.act(s, chooseAction(g, s, seats[s].ai));
          continue;
        }
        const rng = JSON.stringify(g.rng);
        const a = chooseAction(g, s, seats[s].ai);
        expect(JSON.stringify(g.rng)).toBe(rng);
        expect(a).toEqual(ryuukaRouteStep(g, me));
        if (a.type !== 'pass') mine++;
        g.act(s, a);
      }
    }
    expect(mine).toBe(r.route.length);
  }, 60000);

  it('演算有上限：次数、决定数都不超过 PILLOW 定的', () => {
    const { g, me } = table(3, ['koromo', 'nelly', 'shizuno']);
    if (g.phase === 'postdeal') {
      g.abilities[me]!.setPostDeal!(g, me, ['pillow']);
      const r = findPillowRoute(g, me);
      expect(r.tries).toBeLessThanOrEqual(PILLOW.tries);
      // 最后一遍可以打完手上这几步
      expect(r.acts).toBeLessThanOrEqual(PILLOW.acts + 200);
    }
  }, 60000);
});

describe('清水谷龙华：无极天', () => {
  const play = (seed: number, opts: { manual?: boolean; format?: 'east' | 'south'; setup?: (g: Game, me: number) => void; before?: (g: Game, me: number) => void }) => {
    const ids = [
      ['ryuuka', 'saki', 'nodoka', 'kuro'],
      ['koromo', 'ryuuka', 'hiroe', 'awai'],
      ['toki', 'kasumi', 'ryuuka', 'teru'],
      ['nodoka', 'saki', 'hiroe', 'ryuuka'],
    ][seed % 4];
    const seats = ids.map(byId);
    const me = ids.indexOf('ryuuka');
    const g = new Game({ seed, format: opts.format ?? 'east', players: seats.map((c, i) => ({ name: c.id, ability: c.ability, manual: !!opts.manual && i === me })) });
    opts.setup?.(g, me);
    let steps = 0;
    while (g.phase !== 'gameEnd' && ++steps < 20000) {
      if (g.phase === 'roundEnd') {
        g.nextRound();
        continue;
      }
      if (g.phase === 'postdeal') {
        // 玩家这里一律不借膝枕
        g.deal();
        continue;
      }
      opts.before?.(g, me);
      const s = g.waitingSeats()[0];
      g.act(s, chooseAction(g, s, seats[s].ai));
    }
    return { g, me };
  };

  it('玩家牌局中随时能开：一场只能开一次，开了维持三局（连庄不算），开着的局不问膝枕', () => {
    let opened = 0;
    let refused = 0;
    let renchanKept = 0;
    let closed = 0;
    for (let seed = 1; seed <= 16; seed++) {
      let openAt: number | null = null;
      let lastSlot = -1;
      let lastLeft = 0;
      play(seed, {
        manual: true,
        setup: (g, me) => {
          g.onEvent((e) => {
            if (e.type !== 'roundStart') return;
            const slot = g.roundWind * 4 + g.roundNumber;
            const left = ryuukaMugokuHands(g, me);
            if (openAt === null) expect(left).toBe(0);
            else {
              const want = Math.max(0, RYUUKA.mugokuHands - (slot - openAt));
              expect(left).toBe(want);
              expect(ryuukaMugoku(g, me)).toBe(want > 0 && !g.isSealed(me));
              // 开着的局配牌后不问膝枕
              if (want > 0) expect(g.abilities[me]!.postDeal!(g, me)[0].enabled).toBe(false);
              if (slot === lastSlot && lastLeft > 0) {
                expect(left).toBe(lastLeft);
                renchanKept++;
              }
              if (want === 0) {
                closed++;
                openAt = null;
              }
            }
            lastSlot = slot;
            lastLeft = left;
          });
        },
        // 每局第三巡左右按一次
        before: (g, me) => {
          if (g.phase !== 'turn' || g.turn !== me || g.players[me].discards.length !== 2) return;
          const ab = g.abilities[me]!;
          const was = ryuukaMugokuHands(g, me) > 0;
          const times = ryuukaMugokuLeft(g, me);
          const ok = ab.skill!(g, me)!.enabled;
          ab.pressSkill!(g, me);
          if (was) expect(ok).toBe(false);
          else if (times > 0) {
            expect(ok).toBe(true);
            expect(ryuukaMugokuHands(g, me)).toBe(RYUUKA.mugokuHands);
            expect(ryuukaMugokuLeft(g, me)).toBe(times - 1);
            openAt = g.roundWind * 4 + g.roundNumber;
            opened++;
          } else {
            expect(ok).toBe(false);
            expect(ryuukaMugokuHands(g, me)).toBe(0);
            refused++;
          }
        },
      });
    }
    expect(opened).toBe(16);
    expect(refused).toBeGreaterThan(0);
    expect(closed).toBeGreaterThan(8);
    expect(renchanKept).toBeGreaterThan(0);
  }, 180000);

  it('和膝枕互斥：这一局借了膝枕（找没找到都算）就开不了无极天，下一局才行', () => {
    const { g, me, seats } = table(5, ['izumi', 'miharu', 'mutsuki'], 'east');
    const ab = g.abilities[me]!;
    ab.setPostDeal!(g, me, ['pillow']);
    ryuukaSetRoute(g, me, null);
    g.deal();
    while ((g.phase as string) === 'calls' || g.turn !== me) for (const s of g.waitingSeats()) g.act(s, chooseAction(g, s, seats[s].ai));
    expect(ab.skill!(g, me)!.enabled).toBe(false);
    ab.pressSkill!(g, me);
    expect(ryuukaMugoku(g, me)).toBe(false);
    expect(ryuukaMugokuLeft(g, me)).toBe(RYUUKA.mugokuTimes);
    finish(g, seats);
    g.nextRound();
    if (g.phase === 'postdeal') g.deal();
    while ((g.phase as string) === 'calls' || g.turn !== me) for (const s of g.waitingSeats()) g.act(s, chooseAction(g, s, seats[s].ai));
    expect(ab.skill!(g, me)!.enabled).toBe(true);
    ab.pressSkill!(g, me);
    expect(ryuukaMugoku(g, me)).toBe(true);
    expect(ryuukaMugokuLeft(g, me)).toBe(RYUUKA.mugokuTimes - 1);
  });

  it('电脑的龙华开着无极天：看得出哪张会放铳，有人立直、听牌也不弃和拆手牌，不放铳的牌照样往前打', () => {
    const keep = RYUUKA.mugokuHands;
    // 整场都开着无极天，只为了多攒几次「有人听牌时轮到她打牌」
    RYUUKA.mugokuHands = 999;
    try {
      let threat = 0;
      let dodged = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const ids = ['ryuuka', 'saki', 'kuro', 'hiroe'];
        for (let i = 0; i < seed % 4; i++) ids.push(ids.shift()!);
        const seats = ids.map(byId);
        const me = ids.indexOf('ryuuka');
        const g = new Game({ seed, format: 'east', players: seats.map((c) => ({ name: c.id, ability: c.ability })) });
        Object.assign(g.abilityGameState[me], { mugokuAt: 0, mugokuUsed: RYUUKA.mugokuTimes });
        let steps = 0;
        while (g.phase !== 'gameEnd' && ++steps < 20000) {
          if (g.phase === 'roundEnd') {
            g.nextRound();
            continue;
          }
          if (g.phase === 'postdeal') {
            g.deal();
            continue;
          }
          const s = g.waitingSeats()[0];
          const a = chooseAction(g, s, seats[s].ai);
          const p = g.players[me];
          const sensed = [0, 1, 2, 3].some((o) => o !== me && (g.seesRiichi(o, me) || ryuukaSensesTenpai(g, o, me)));
          if (s === me && g.phase === 'turn' && a.type === 'discard' && !p.riichi && ryuukaMugoku(g, me) && sensed) {
            const danger = dangerKinds(g, me);
            const counts = toCounts(p.hand);
            const shOf = (t: number) => {
              counts[kindOf(t)]--;
              const sh = shanten(counts, p.melds.length);
              counts[kindOf(t)]++;
              return sh;
            };
            const safe = g.legalActions(me).flatMap((x) => (x.type === 'discard' && !x.riichi && !danger.has(kindOf(x.tile)) ? [x.tile] : []));
            if (safe.length) {
              threat++;
              // 不打放铳的牌
              expect(danger.has(kindOf(a.tile))).toBe(false);
              // 也不拆手牌：不放铳的牌里挑向听最少的打，和没人听牌时一样往前打
              expect(shOf(a.tile)).toBe(Math.min(...safe.map(shOf)));
              if (danger.size) dodged++;
            }
          }
          g.act(s, a);
        }
      }
      expect(threat).toBeGreaterThan(30);
      // 确实碰上了有放铳的牌要躲的时候
      expect(dodged).toBeGreaterThan(10);
    } finally {
      RYUUKA.mugokuHands = keep;
    }
  }, 180000);

  it('全国大赛后台的别桌：电脑的龙华借了膝枕，一小段一小段地演算完再往下打；分几次算、什么时候算，结果都一样', () => {
    // 一小段一小段地算和一口气算（findPillowRoute）找到的路线一样
    let checked = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const ids = ['ryuuka', 'izumi', 'miharu', 'mutsuki'];
      const seats = ids.map(byId);
      const g = new Game({ seed, format: 'east', firstDealer: seed % 4, players: seats.map((c) => ({ name: c.id, ability: c.ability })) });
      // 第一局强行借膝枕（只为了测演算）
      (g.abilityState[0] as { pillow?: boolean; seek?: boolean }).pillow = true;
      (g.abilityState[0] as { pillow?: boolean; seek?: boolean }).seek = true;
      expect(ryuukaSeeking(g, 0)).toBe(true);
      const want = findPillowRoute(g, 0);
      const pending = new PillowPending();
      let calls = 0;
      while (pending.busy(g, performance.now() + 1)) calls++;
      expect(ryuukaSeeking(g, 0)).toBe(false);
      expect(ryuukaRoute(g, 0) ?? []).toEqual(want.route);
      expect(pending.busy(g, performance.now() + 1)).toBe(false);
      if (calls > 0) checked++;
    }
    expect(checked).toBeGreaterThan(0);
    // 整个半庄：一点一点算和一口气算一样
    const chars = ['ryuuka', 'saki', 'izumi', 'kuro'].map(byId);
    for (const seed of [3, 8]) {
      const a = new HanchanSim(chars, seed).runAll();
      const b = new HanchanSim(chars, seed);
      while (!b.step(2));
      expect(b.scores).toEqual(a);
      expect(a.reduce((x, y) => x + y, 0)).toBe(100000);
    }
  }, 240000);

  it('电脑的龙华：膝枕最多 4 次、无极天最多 1 次，从不在同一局里一起用；借了膝枕就演算，找到路线的局照着打、一定和', () => {
    let pillow = 0;
    let mugoku = 0;
    let pillowHands = 0;
    let pillowWins = 0;
    let found = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const { g, me } = play(seed, {
        format: 'south',
        setup: (g, me) => {
          g.onEvent((e) => {
            if (e.type === 'ability' && e.seat === me && e.text === '怜的膝枕') {
              // 借了膝枕：等着演算（第一次要做决定时算）
              expect(ryuukaSeeking(g, me)).toBe(true);
              expect(ryuukaGuided(g, me)).toBe(null);
              expect(ryuukaMugokuHands(g, me)).toBe(0);
            }
            // 别人都是电脑：路线不会乱
            expect(e.type === 'ability' && e.text === '膝枕的路线乱了').toBe(false);
            if (e.type === 'ability' && e.seat === me && e.text === '无极天') expect(ryuukaPillow(g, me)).toBe(false);
            if (e.type === 'draw') expect(ryuukaPillow(g, me) && ryuukaMugoku(g, me)).toBe(false);
            if (e.type === 'roundEnd' && ryuukaPillow(g, me)) {
              pillowHands++;
              const won = e.result.wins.some((w) => w.seat === me);
              if (won) pillowWins++;
              // 找到了路线（照着打完）的局一定和
              if (ryuukaRoute(g, me)) {
                found++;
                expect(won).toBe(true);
              }
            }
          });
        },
      });
      // 第一局开局时的事件在挂上监听之前就发了：整场的次数从事件记录里数
      const count = (text: string) => g.events.filter((e) => e.type === 'ability' && e.seat === me && e.text === text).length;
      const p = count('怜的膝枕');
      const m = count('无极天');
      expect(p).toBeLessThanOrEqual(RYUUKA.pillowUses);
      expect(m).toBeLessThanOrEqual(RYUUKA.mugokuTimes);
      pillow += p;
      mugoku += m;
    }
    expect(pillow).toBeGreaterThan(8);
    expect(mugoku).toBeGreaterThan(4);
    expect(pillowHands).toBe(pillow);
    expect(found).toBeGreaterThan(0);
    expect(pillowWins).toBeGreaterThanOrEqual(found);
  }, 240000);
});
