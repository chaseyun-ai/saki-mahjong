import { kuroSeat } from '../src/abilities/doraControl';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { stackAt } from '../src/engine/wall';
import { AWAI, AWAI_SKILLS, awaiCanUse, awaiClassic, awaiDomainOn, awaiEnergy, awaiKanUraHit, awaiStarPlan, awaiWaitingForCorner, awaiWaveTiles } from '../src/abilities/awai';
import { CHARACTERS } from '../src/abilities/characters';
import { SAKI } from '../src/abilities/saki';
import { suzuCounter } from '../src/abilities/suzu';
import { teruLadder } from '../src/abilities/teru';
import { chooseAction } from '../src/ai/ai';
import { nodokaAngel } from '../src/abilities/nodoka';
import { Game } from '../src/engine/game';
import { shanten } from '../src/engine/shanten';
import { doraFromIndicator, kindOf, toCounts } from '../src/engine/tiles';
import { isCornerDraw } from '../src/engine/wall';

const saved = { ...AWAI };
const HONOR_KINDS = [27, 28, 29, 30, 31, 32, 33];
afterEach(() => Object.assign(AWAI, saved));
// 字牌手默认不发（各条测试查的是天听的局）；查星符汇聚的测试自己打开
// 开局能量默认固定 10（满的；算扣能量的测试要定数）；查随机开局能量的测试自己改回来
// 星符汇聚默认每次都凑得成（重做版掷不中会中途消散：有专门的测试）
beforeEach(() => {
  AWAI.starsDeal = 0;
  AWAI.energyStart = [10, 10];
  AWAI.starsFate = 1;
});

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;
const lineup = ['awai', 'saki', 'nodoka', 'kuro'].map(byId);

function play(seed: number, onGame: (g: Game) => void) {
  // 淡轮流坐四个座位
  const seats = [0, 1, 2, 3].map((i) => lineup[(i + seed) % 4]);
  const g = new Game({ seed, players: seats.map((c) => ({ name: c.id, ability: c.ability })) });
  onGame(g);
  let steps = 0;
  while (g.phase !== 'gameEnd' && ++steps < 20000) {
    if (g.phase === 'roundEnd') {
      g.nextRound();
      continue;
    }
    const s = g.waitingSeats()[0];
    g.act(s, chooseAction(g, s, seats[s].ai));
  }
  return { g, awai: seats.findIndex((c) => c.id === 'awai') };
}

// 淡坐 0 号位、玩家操作（不会自己按技能）。ids 是另外三家
function manualGame(ids: string[], seed = 7) {
  const chars = ['awai', ...ids].map(byId);
  const g = new Game({ seed, players: chars.map((c, i) => ({ name: c.id, ability: c.ability, manual: i === 0 })) });
  return { g, chars };
}

// 电脑替所有人打，直到 stop 为真或者这一局结束
function runUntil(g: Game, chars: { ai: Parameters<typeof chooseAction>[2] }[], stop: () => boolean, max = 400): boolean {
  for (let i = 0; i < max; i++) {
    if (stop()) return true;
    if (g.phase !== 'turn' && g.phase !== 'calls') return false;
    const s = g.waitingSeats()[0];
    g.act(s, chooseAction(g, s, chars[s].ai));
  }
  return stop();
}

const restart = (g: Game) => (g as unknown as { startRound(): void }).startRound();
const goals = (g: Game, seat: number) => (g.abilityState[seat] as { goals: Record<number, number> }).goals;

describe('大星淡：被动', () => {
  it('时间迟滞：别人的配牌 5–6 向听，挡得住、会支配牌山的人（玄）只压到 3 向听；她自己配牌就听牌', () => {
    let deals = 0;
    let unmet = 0;
    let noPlan = 0;
    // 排不出天听配牌的比例在 1.5% 上下，只打 12 场时差一局就会越过 2% 那条线
    for (let seed = 1; seed <= 36; seed++) {
      play(seed, (g) => {
        const awai = g.players.findIndex((p) => p.name === 'awai');
        const check = () => {
          for (const r of g.dealUnmet) if (r.ability === 'awai') unmet++;
          for (const p of g.players) {
            const sh = shanten(toCounts(p.hand.filter((t) => t !== p.drawn)));
            if (p.seat === awai) {
              // 偶尔排不出天听配牌（牌山里凑不出符合别人规矩的一手），这时不查
              if ((g.abilityState[awai] as { tenpaiDeal?: boolean }).tenpaiDeal) expect(sh).toBe(0);
              else noPlan++;
              continue;
            }
            const goal = goals(g, awai)[p.seat];
            // 玄、天使和（挡得住别人的影响）只压到 slowShantenWeak
            const weak = p.name === 'kuro' || (p.name === 'nodoka' && nodokaAngel(g, p.seat));
            // 咲：配牌偏对子，只压到 SAKI.awaiLag 向听
            expect(goal).toBe(p.name === 'saki' ? SAKI.awaiLag : weak ? AWAI.slowShantenWeak : goal >= AWAI.slowShanten ? goal : -1);
            // 天使和有一半的概率挡掉这条规矩（挡掉的不算没满足），不查她的向听
            if (!g.dealUnmet.some((r) => r.ability === 'awai' && r.target === p.seat) && !(p.name === 'nodoka' && weak)) expect(sh).toBeGreaterThanOrEqual(goal);
            deals++;
          }
        };
        // 第一局在挂上监听之前就发完了牌
        check();
        g.onEvent((e) => {
          if (e.type === 'roundStart') check();
        });
      });
    }
    console.log({ deals, unmet, noPlan });
    expect(deals).toBeGreaterThan(100);
    expect(noPlan).toBeLessThan(deals * 0.02);
    expect(unmet).toBeLessThan(deals * 0.05);
  }, 120000);

  it('命运支配：双立直以后在第 2 个转角前暗杠，杠里指向她杠的牌，下一张自摸；永远不天和、地和', () => {
    let kans = 0;
    let wins = 0;
    let uraHits = 0;
    let kuroWins = 0;
    let tenhou = 0;
    // 玄的能力一直在的场次里谁都中不了里宝牌：多打几场，挑得出玄打出宝牌失去能力的局
    for (let seed = 1; seed <= 80; seed++) {
      play(seed, (g) => {
        const awai = g.players.findIndex((p) => p.name === 'awai');
        let kanKind = -1;
        g.onEvent((e) => {
          if (e.type === 'roundStart') kanKind = -1;
          if (e.type === 'call' && e.seat === awai && e.call === '暗杠') {
            kans++;
            kanKind = kindOf(g.players[awai].melds.at(-1)!.tiles[0]);
          }
          if (e.type === 'roundEnd') {
            const w = e.result.wins.find((x) => x.seat === awai);
            if (w?.result.yaku.some((y) => y.name === '天和' || y.name === '地和')) tenhou++;
            if (kanKind >= 0 && w && w.from === null) {
              const hit = w.uraIndicators.some((i) => doraFromIndicator(kindOf(i)) === kanKind);
              // 玄的能力还在：谁都中不了里宝牌，淡的杠里也一样
              if (kuroSeat(g) !== null) {
                kuroWins++;
                expect(w.result.ura).toBe(0);
                return;
              }
              wins++;
              if (hit) uraHits++;
            }
          }
        });
      });
    }
    console.log({ kans, wins, kuroWins, uraHits, tenhou });
    expect(tenhou).toBe(0);
    expect(kans).toBeGreaterThan(10);
    // 杠完以后被别人和掉、被流局，都有可能；但大多数时候她会自摸，而且玄的能力不在时里宝牌就是杠的那张
    expect(wins + kuroWins).toBeGreaterThan(kans * 0.6);
    // 咲在淡之前开过两次杠时，淡的杠翻到第 4 张杠宝牌，下面的里宝牌没事先藏好，牌山里也可能换不出来
    expect(uraHits).toBeGreaterThanOrEqual(wins * 0.8);
  }, 300000);

  it('转角的第四张放在开局后摸牌经过的第 2 个转角前（来不及时退到第 1 个）', () => {
    let checked = 0;
    let second = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const { g } = manualGame(['saki', 'nodoka', 'mako'], seed);
      const corner = (g.abilityState[0] as { corner?: number }).corner;
      if (corner === undefined) continue;
      const sum = g.dice[0] + g.dice[1];
      const d = g.wall.frontDrawn + g.wall.live.indexOf(corner);
      const corners: number[] = [];
      for (let x = 52; x <= 121; x++) if (isCornerDraw(g.dealer, sum, x)) corners.push(x);
      // 转角前 4 张以内
      const near = corners.findIndex((c) => d <= c && d > c - 4);
      expect(near === 0 || near === 1).toBe(true);
      if (near === 1) second++;
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
    expect(second).toBeGreaterThan(checked * 0.6);
  });

  it('第一张没立直：不留转角暗杠，第四张解锁', () => {
    const { g, chars } = manualGame(['saki', 'nodoka', 'mako'], 3);
    expect(awaiWaitingForCorner(g, 0)).not.toBeNull();
    const corner = (g.abilityState[0] as { corner?: number }).corner!;
    runUntil(g, chars, () => g.phase === 'turn' && g.turn === 0);
    const discard = g.legalActions(0).find((a) => a.type === 'discard' && !a.riichi)!;
    g.act(0, discard);
    expect(awaiWaitingForCorner(g, 0)).toBeNull();
    expect(g.wall.locked.ownersOf(corner)).not.toContain('awai');
  });

  // 淡和三个没有能力的人打（他们常常碰、吃）。看双立直、第四张留好了的局里，第四张最后被谁摸到、摸的是第几张
  const cornerFates = (n: number) => {
    const out = { mine: 0, stolen: 0, calledMine: 0, moved: 0 };
    for (let seed = 1; seed <= n; seed++) {
      const awai = seed % 4;
      const seats = [0, 1, 2, 3].map((i) => byId(i === awai ? 'awai' : 'izumi'));
      const g = new Game({ seed, players: seats.map((c) => ({ name: c.id, ability: c.ability })) });
      const st = () => g.abilityState[awai] as { corner?: number; cornerAt?: number; dbl?: boolean };
      let corner: number | null = null;
      let start = -1;
      let at = -1;
      let called = false;
      let checked = false;
      g.onEvent((e) => {
        if (e.type === 'roundStart') {
          corner = null;
          checked = false;
          called = false;
        }
        // 第一张打出去以后才知道是不是双立直（afterDiscard 在 discard 事件之后）
        if (!checked && e.type !== 'roundStart' && e.type !== 'discard' && g.players[awai].discards.length >= 1) {
          checked = true;
          const s = st();
          if (s.dbl && s.corner !== undefined && g.wall.live.includes(s.corner)) {
            corner = s.corner;
            start = g.wall.frontDrawn + g.wall.live.indexOf(corner);
            at = s.cornerAt!;
            // 开局放在转角前最后 4 张里
            expect(at - start).toBeGreaterThanOrEqual(0);
            expect(at - start).toBeLessThan(4);
          }
        }
        if (corner === null) return;
        if (e.type === 'call' && e.seat !== awai && ['碰', '吃', '杠'].includes(e.call)) called = true;
        if (e.type === 'draw' && g.players[e.seat].drawn === corner) {
          const pos = g.wall.frontDrawn - 1;
          if (e.seat === awai) {
            out.mine++;
            if (called) out.calledMine++;
            // 从不挪过转角
            expect(pos).toBeLessThanOrEqual(at);
            if (pos !== start) {
              out.moved++;
              // 挪过的话一定落在转角前最后 cornerWindow 张里
              expect(at - pos).toBeLessThan(AWAI.cornerWindow);
            }
          } else out.stolen++;
          corner = null;
        }
      });
      let steps = 0;
      while (g.phase !== 'gameEnd' && ++steps < 20000) {
        if (g.phase === 'roundEnd') {
          g.nextRound();
          continue;
        }
        const s = g.waitingSeats()[0];
        g.act(s, chooseAction(g, s, seats[s].ai));
      }
    }
    return out;
  };

  it('转角暗杠被鸣牌错开：第四张跟着她挪到转角前最后 cornerWindow 张里她摸的那一张，从不挪过转角；cornerWindow 0 是不跟', () => {
    const follow = cornerFates(24);
    AWAI.cornerWindow = 0;
    const fixed = cornerFates(24);
    console.log({ follow, fixed });
    // 不跟：第四张一直待在开局的位置，鸣牌一错开就被别人摸走
    expect(fixed.moved).toBe(0);
    expect(fixed.stolen).toBeGreaterThan(5);
    // 跟：错开以后大多还是她摸到
    expect(follow.moved).toBeGreaterThan(3);
    expect(follow.calledMine).toBeGreaterThan(fixed.calledMine);
    expect(follow.stolen).toBeLessThan(fixed.stolen * 0.6);
  }, 300000);
});

describe('大星淡：重做版和初版', () => {
  // 淡和三个没有能力的人打 n 场，把连招（双立直、转角暗杠、杠里）的和牌收起来
  const comboWins = (classic: boolean, n: number) => {
    const out: { han: number; limit: string; yaku: string[]; dora: number; aka: number; ura: number; pts: number; dealer: boolean }[] = [];
    for (let seed = 1; seed <= n; seed++) {
      const seats = [0, 1, 2, 3].map((i) => byId(i === seed % 4 ? 'awai' : 'izumi'));
      const awai = seed % 4;
      const g = new Game({ seed, players: seats.map((c, i) => ({ name: c.id, ability: c.ability, startForm: i === awai && classic })) });
      expect(awaiClassic(g, awai)).toBe(classic);
      g.onEvent((e) => {
        if (e.type !== 'roundEnd') return;
        const w = e.result.wins.find((x) => x.seat === awai);
        if (!w || !awaiKanUraHit(g, awai)) return;
        const r = w.result;
        const dealer = awai === g.dealer;
        const pts = w.from === null ? (dealer ? 3 * r.tsumoOtherPays : r.tsumoDealerPays + 2 * r.tsumoOtherPays) : r.ron;
        out.push({ han: r.han, limit: r.limitName, yaku: r.yaku.map((y) => y.name), dora: r.dora, aka: r.aka, ura: r.ura, pts, dealer });
      });
      let steps = 0;
      while (g.phase !== 'gameEnd' && ++steps < 20000) {
        if (g.phase === 'roundEnd') {
          g.nextRound();
          continue;
        }
        const s = g.waitingSeats()[0];
        g.act(s, chooseAction(g, s, seats[s].ai));
      }
    }
    return out;
  };

  it('重做版：双立直、转角暗杠、杠里这一套只算跳满（闲家 12000、庄家 18000），别的役、宝牌、赤宝牌、岭上开花、多的里宝牌都没有', () => {
    const wins = comboWins(false, 12);
    console.log({ combos: wins.length, han: wins.map((w) => w.han).join('') });
    expect(wins.length).toBeGreaterThan(20);
    for (const w of wins) {
      expect(w.yaku.filter((y) => y !== '两立直' && y !== '门前清自摸和')).toEqual([]);
      expect([w.dora, w.aka, w.ura]).toEqual([0, 0, 4]);
      expect(w.limit).toBe('跳满');
      expect(w.pts).toBe(w.dealer ? 18000 : 12000);
    }
  }, 120000);

  it('初版（PlayerConfig.startForm）：连招不限点数，倍满以上的不少', () => {
    const wins = comboWins(true, 12);
    console.log({ combos: wins.length, han: wins.map((w) => w.han).join(' ') });
    expect(wins.length).toBeGreaterThan(20);
    expect(wins.filter((w) => w.han >= 8).length).toBeGreaterThan(wins.length * 0.5);
  }, 120000);

  it('重做版：星符汇聚掷不中（AWAI.starsFate）时，字牌摸到中途星符消散：留着的字牌解锁，之后照常摸牌；初版每次都凑得成', () => {
    AWAI.starsDeal = 1;
    AWAI.starsFate = 0;
    for (const classic of [false, true]) {
      let rounds = 0;
      let yakuman = 0;
      let faded = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const chars = ['awai', 'izumi', 'izumi', 'izumi'].map(byId);
        const g = new Game({ seed, players: chars.map((c, i) => ({ name: c.id, ability: c.ability, manual: i === 0, startForm: i === 0 && classic })) });
        if (!runUntil(g, chars, () => g.phase === 'turn' && g.turn === 0 && g.players[0].discards.length === 0)) continue;
        rounds++;
        const p = g.players[0];
        const pairs = () => {
          const c = toCounts(p.hand);
          return HONOR_KINDS.reduce((n, k) => n + Math.min(2, c[k]), 0);
        };
        const short = 14 - pairs();
        g.abilities[0]!.pressSkill!(g, 0, 'stars');
        expect(awaiStarPlan(g, 0)).toBe(true);
        let fade = false;
        let won = 0;
        let over = false;
        g.onEvent((e) => {
          if (e.type === 'ability' && e.seat === 0 && e.text === '星符消散') fade = true;
          if (e.type !== 'roundEnd') return;
          over = true;
          won = e.result.wins.find((x) => x.seat === 0)?.result.yakuman ?? 0;
        });
        const start = pairs();
        let got = 0;
        for (let i = 0; i < 20 && !over; i++) {
          g.act(0, chooseAction(g, 0, chars[0].ai));
          const had = pairs();
          if (!runUntil(g, chars, () => over || (g.phase === 'turn' && g.turn === 0 && p.drawn !== null))) break;
          if (over) break;
          // 消散之前每摸一张多一张用得上的字牌
          if (!fade && had < 14) {
            expect(pairs()).toBe(had + 1);
            got++;
          }
        }
        if (won) yakuman++;
        if (fade) {
          faded++;
          // 至少摸到 1 张，最多摸到还差 2 张；消散以后不算在做大七星，留着的字牌都解锁了
          expect(got).toBeGreaterThanOrEqual(1);
          expect(start + got).toBeLessThanOrEqual(14 - 2);
          expect(got).toBeLessThanOrEqual(Math.max(1, short - 2));
          expect(awaiStarPlan(g, 0)).toBe(false);
          expect((g.abilityState[0] as { starKeep?: number[] }).starKeep ?? []).toEqual([]);
        }
      }
      console.log({ classic, rounds, faded, yakuman });
      expect(rounds).toBeGreaterThan(3);
      if (classic) {
        expect(faded).toBe(0);
        expect(yakuman).toBeGreaterThanOrEqual(rounds - 2);
      } else {
        // 消散以后还差两张以上，照常摸牌几乎凑不成（解锁的字牌自己摸到、别人打出来荣和，偶尔有）
        expect(faded).toBeGreaterThanOrEqual(rounds - 1);
        expect(yakuman).toBeLessThanOrEqual(1);
      }
    }
  });
  it('留字牌：玩家的淡天听的局，配牌时大七星要的字牌就在牌山后面留好锁住；别人的配牌照样压在时间迟滞定的向听上；没按就打出第一张会解锁', () => {
    type St = { starKeep?: number[]; goals?: Record<number, number>; tenpaiDeal?: boolean };
    let checked = 0;
    let full = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const chars = ['awai', 'izumi', 'izumi', 'izumi'].map(byId);
      const g = new Game({ seed, players: chars.map((c, i) => ({ name: c.id, ability: c.ability, manual: i === 0 })) });
      const st = g.abilityState[0] as St;
      if (!st.tenpaiDeal) continue;
      checked++;
      const keep = st.starKeep ?? [];
      // 手里的加上留着的，每种字牌最多两张（只留还缺的）。别人的配牌压着向听，有时换不齐，差的不多；留着的都在牌山里、锁着
      const c = toCounts([...g.players[0].hand.slice(0, 13), ...keep]);
      expect(keep.length).toBeGreaterThan(0);
      for (const t of keep) expect(c[kindOf(t)]).toBeLessThanOrEqual(2);
      const miss = HONOR_KINDS.reduce((n, k) => n + Math.max(0, 2 - c[k]), 0);
      expect(miss).toBeLessThanOrEqual(4);
      if (miss === 0) full++;
      for (const t of keep) {
        expect(kindOf(t)).toBeGreaterThanOrEqual(27);
        expect(g.wall.live.includes(t)).toBe(true);
        expect(g.wall.locked.has(t)).toBe(true);
      }
      for (let o = 1; o < 4; o++) expect(shanten(toCounts(g.players[o].hand.slice(0, 13)))).toBeGreaterThanOrEqual(st.goals![o]);
      // 不按星符汇聚，打出第一张：留着的字牌解锁
      if (!runUntil(g, chars, () => g.players[0].discards.length > 0)) continue;
      for (const t of keep) if (g.wall.live.includes(t)) expect(g.wall.locked.has(t)).toBe(false);
    }
    expect(checked).toBeGreaterThan(4);
    expect(full).toBeGreaterThanOrEqual(2);
    // 关掉、电脑的淡、初版：都不留
    for (const [hold, manual, classic] of [[false, true, false], [true, false, false], [true, true, true]]) {
      AWAI.starsHold = hold;
      const chars = ['awai', 'izumi', 'izumi', 'izumi'].map(byId);
      const g = new Game({ seed: 3, players: chars.map((c, i) => ({ name: c.id, ability: c.ability, manual: i === 0 && manual, startForm: i === 0 && classic })) });
      expect((g.abilityState[0] as St).starKeep ?? []).toEqual([]);
    }
  });
});

describe('大星淡：星空能量', () => {
  it('开局 10 点，用掉不回复；按技能扣能量，每样一局一次', () => {
    const { g, chars } = manualGame(['saki', 'nodoka', 'mako']);
    expect(awaiEnergy(g, 0)).toBe(10);
    runUntil(g, chars, () => g.phase === 'turn' && g.turn === 0);
    g.abilities[0]!.pressSkill!(g, 0, 'domain');
    expect(awaiEnergy(g, 0)).toBe(8);
    expect(awaiCanUse(g, 0, 'domain')).toBe(false);
    g.abilities[0]!.pressSkill!(g, 0, 'domain');
    expect(awaiEnergy(g, 0)).toBe(8);
    restart(g);
    expect(awaiEnergy(g, 0)).toBe(8);
    expect(awaiCanUse(g, 0, 'domain')).toBe(true);
    restart(g);
    restart(g);
    expect(awaiEnergy(g, 0)).toBe(8);
    // 平行宇宙要 5
    (g.abilityGameState[0] as { energy: number }).energy = 4;
    expect(awaiCanUse(g, 0, 'parallel')).toBe(false);
    expect(awaiCanUse(g, 0, 'decohere')).toBe(true);
  });

  it('上限 10，七个技能的费用是 1 / 1 / 1 / 1 / 2 / 3 / 5（原来的十分之一），从低到高排', () => {
    expect(AWAI.energyMax).toBe(10);
    expect(saved.energyStart).toEqual([5, 10]);
    expect(AWAI_SKILLS.map((k) => [k.id, k.cost])).toEqual([
      ['decohere', 1],
      ['wave', 1],
      ['accel', 1],
      ['source', 1],
      ['domain', 2],
      ['stars', 3],
      ['parallel', 5],
    ]);
  });

  it('开局能量在 5–10 之间随机一个整数，每场掷一次，同一个种子总是一样', () => {
    AWAI.energyStart = [5, 10];
    const seen = new Set<number>();
    for (let seed = 1; seed <= 60; seed++) {
      const e = awaiEnergy(manualGame(['saki', 'nodoka', 'mako'], seed).g, 0);
      expect(Number.isInteger(e)).toBe(true);
      expect(e).toBeGreaterThanOrEqual(5);
      expect(e).toBeLessThanOrEqual(10);
      expect(awaiEnergy(manualGame(['saki', 'nodoka', 'mako'], seed).g, 0)).toBe(e);
      seen.add(e);
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([5, 6, 7, 8, 9, 10]);
    // 一局一局打下去不重掷
    const { g } = manualGame(['saki', 'nodoka', 'mako'], 3);
    const e = awaiEnergy(g, 0);
    restart(g);
    restart(g);
    expect(awaiEnergy(g, 0)).toBe(e);
  });

  it('AWAI.regen 调回去的话每过一局回复，不超过上限', () => {
    AWAI.regen = 1;
    const { g, chars } = manualGame(['saki', 'nodoka', 'mako']);
    runUntil(g, chars, () => g.phase === 'turn' && g.turn === 0);
    g.abilities[0]!.pressSkill!(g, 0, 'domain');
    expect(awaiEnergy(g, 0)).toBe(8);
    restart(g);
    expect(awaiEnergy(g, 0)).toBe(9);
    for (let i = 0; i < 4; i++) restart(g);
    expect(awaiEnergy(g, 0)).toBe(10);
  });
});

describe('大星淡：主动技能', () => {
  it('退相干：没听牌时下一张必定进张；听牌时必定自摸', () => {
    let improved = 0;
    let tsumo = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const { g, chars } = manualGame(['saki', 'nodoka', 'mako'], seed);
      // 不听牌的情况：把她的手牌打乱（直接换掉立直的念头），按完退相干看下一张
      runUntil(g, chars, () => g.phase === 'turn' && g.turn === 0);
      g.abilities[0]!.pressSkill!(g, 0, 'decohere');
      const p = g.players[0];
      // 打一张让手牌退听，下一次摸牌应该进张
      const counts = toCounts(p.hand);
      const back = g.legalActions(0).find((a) => {
        if (a.type !== 'discard' || a.riichi) return false;
        counts[kindOf(a.tile)]--;
        const sh = shanten(counts);
        counts[kindOf(a.tile)]++;
        return sh === 1;
      });
      if (!back || back.type !== 'discard') continue;
      g.act(0, back);
      const before = shanten(toCounts(p.hand));
      if (!runUntil(g, chars, () => g.phase === 'turn' && g.turn === 0 && p.drawn !== null)) continue;
      expect(shanten(toCounts(p.hand))).toBeLessThan(before);
      improved++;
      // 现在听牌了：再按一次（下一局才能再按，这里直接清掉记录）
      (g.abilityState[0] as { used: string[] }).used = [];
      g.abilities[0]!.pressSkill!(g, 0, 'decohere');
      const keep = g.legalActions(0).find((a) => a.type === 'discard' && !a.riichi && shanten(toCounts(p.hand.filter((t) => t !== a.tile))) === 0);
      if (!keep) continue;
      g.act(0, keep);
      // 和了牌全在别人手里、牌河里时（王牌里也没有）没得摸
      const w = g.waits(0);
      const hidden = [...g.wall.live, ...g.wall.rinshan, ...g.wall.uraIndicators].filter((t) => w.includes(kindOf(t))).length;
      if (!hidden || !runUntil(g, chars, () => g.phase === 'turn' && g.turn === 0 && p.drawn !== null)) continue;
      expect(g.legalActions(0).some((a) => a.type === 'tsumo')).toBe(true);
      tsumo++;
    }
    console.log({ improved, tsumo });
    expect(improved).toBeGreaterThan(4);
    expect(tsumo).toBeGreaterThan(3);
  });

  it('字牌手：约四成的局她的配牌偏字牌（四到七种，不是天听），大七星还缺的各在牌山后面留一张锁着；能量不够按一次就不发', () => {
    const honors = (g: Game) => {
      const c = toCounts(g.players[0].hand);
      return HONOR_KINDS.filter((k) => c[k] >= 1).length;
    };
    // 每局都发
    AWAI.starsDeal = 1;
    const seen = new Set<number>();
    for (let seed = 1; seed <= 12; seed++) {
      const { g, chars } = manualGame(['saki', 'nodoka', 'mako'], seed);
      runUntil(g, chars, () => g.phase === 'turn' && g.turn === 0);
      const p = g.players[0];
      expect(honors(g)).toBeGreaterThanOrEqual(4);
      seen.add(honors(g));
      expect(awaiWaitingForCorner(g, 0)).toBeNull();
      expect(shanten(toCounts(p.hand.filter((t) => t !== p.drawn)))).toBeGreaterThan(0);
      const all = [...g.wall.live, ...g.wall.rinshan, ...g.wall.doraIndicators, ...g.wall.uraIndicators, ...g.players.flatMap((q) => [...q.hand, ...q.discards.map((d) => d.tile), ...q.melds.flatMap((m) => m.tiles)])];
      expect(new Set(all).size).toBe(136);
      // 大七星还缺的每一张都留在牌山后面（最后 4 张之前）、锁着：手里的加留着的，每种够两张
      const c = toCounts(p.hand.filter((t) => t !== p.drawn));
      const kept = g.wall.live.filter((t) => g.wall.locked.has(t) && kindOf(t) >= 27);
      for (const k of HONOR_KINDS) expect(c[k] + kept.filter((t) => kindOf(t) === k).length).toBeGreaterThanOrEqual(2);
      for (const t of kept) expect(g.wall.live.indexOf(t)).toBeLessThan(g.wall.live.length - 4);
      // 时间迟滞照常：别人的配牌还是散的
      for (const s of [1, 2, 3]) expect(shanten(toCounts(g.players[s].hand))).toBeGreaterThanOrEqual(3);
    }
    // 字牌的种数每局不一样
    expect(seen.size).toBeGreaterThan(1);
    // 约四成
    AWAI.starsDeal = 0.4;
    let stars = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const { g } = manualGame(['izumi', 'izumi', 'izumi'], seed);
      if (honors(g) >= 4) stars++;
    }
    console.log({ stars, of: 60, kinds: [...seen].sort() });
    expect(stars).toBeGreaterThan(12);
    expect(stars).toBeLessThan(36);
    // 能量不够；电脑的淡（不到最后两局落后很多）：都是天听
    AWAI.starsDeal = 1;
    AWAI.energyMax = 2;
    for (let seed = 1; seed <= 4; seed++) expect(honors(manualGame(['izumi', 'izumi', 'izumi'], seed).g)).toBeLessThan(4);
    AWAI.energyMax = 10;
    for (let seed = 1; seed <= 4; seed++) {
      const chars = ['awai', 'izumi', 'izumi', 'izumi'].map(byId);
      const g = new Game({ seed, players: chars.map((c) => ({ name: c.id, ability: c.ability })) });
      expect(honors(g)).toBeLessThan(4);
    }
  });

  it('星符汇聚：按下不换牌（自己的、别人的都不动）；之后每次摸牌都是大七星还缺的字牌，起手差几张就再摸几张自摸大七星', () => {
    AWAI.starsDeal = 1;
    let yakuman = 0;
    let rounds = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const { g, chars } = manualGame(['izumi', 'izumi', 'izumi'], seed);
      if (!runUntil(g, chars, () => g.phase === 'turn' && g.turn === 0 && g.players[0].discards.length === 0)) continue;
      rounds++;
      const p = g.players[0];
      const pairs = () => {
        const c = toCounts(p.hand);
        return HONOR_KINDS.reduce((n, k) => n + Math.min(2, c[k]), 0);
      };
      const hands = () => g.players.map((q) => q.hand.join());
      const before = hands();
      // 按下时还差几张（刚摸的那张也算在手里）
      const short = 14 - pairs();
      expect(awaiCanUse(g, 0, 'stars')).toBe(true);
      g.abilities[0]!.pressSkill!(g, 0, 'stars');
      expect(awaiStarPlan(g, 0)).toBe(true);
      expect(awaiEnergy(g, 0)).toBe(7);
      expect(hands()).toEqual(before);
      let ended: { yakuman: number; turn: number } | null = null;
      g.onEvent((e) => {
        if (e.type !== 'roundEnd' || ended) return;
        const w = e.result.wins.find((x) => x.seat === 0);
        ended = { yakuman: w?.result.yakuman ?? 0, turn: p.discards.length + 1 };
      });
      for (let i = 0; i < 20 && !ended; i++) {
        g.act(0, chooseAction(g, 0, chars[0].ai));
        const had = pairs();
        if (!runUntil(g, chars, () => !!ended || (g.phase === 'turn' && g.turn === 0 && p.drawn !== null))) break;
        if (ended) break;
        // 还缺的字牌牌山里留着：每摸一张多一张用得上的字牌
        if (had < 14) expect(pairs()).toBe(had + 1);
      }
      const end = ended as { yakuman: number; turn: number } | null;
      if (end?.yakuman) {
        yakuman++;
        expect(end.turn).toBeLessThanOrEqual(short + 2);
      }
    }
    console.log({ rounds, yakuman });
    expect(rounds).toBeGreaterThan(5);
    expect(yakuman).toBeGreaterThanOrEqual(rounds - 2);
  });

  it('星符汇聚：天听的局也能按（从头凑，摸来的是牌山里找得到的字牌）；字牌手没按就打出第一张，留着的字牌解锁', () => {
    AWAI.starsDeal = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const { g, chars } = manualGame(['izumi', 'izumi', 'izumi'], seed);
      runUntil(g, chars, () => g.phase === 'turn' && g.turn === 0);
      const p = g.players[0];
      const hands = () => g.players.map((q) => q.hand.join());
      const before = hands();
      expect(awaiCanUse(g, 0, 'stars')).toBe(true);
      g.abilities[0]!.pressSkill!(g, 0, 'stars');
      expect(hands()).toEqual(before);
      expect(awaiWaitingForCorner(g, 0)).toBeNull();
      // 接下来三张摸的都是字牌
      for (let i = 0; i < 3; i++) {
        g.act(0, chooseAction(g, 0, chars[0].ai));
        if (!runUntil(g, chars, () => g.phase === 'turn' && g.turn === 0 && p.drawn !== null)) break;
        expect(kindOf(p.drawn!)).toBeGreaterThanOrEqual(27);
      }
    }
    AWAI.starsDeal = 1;
    const { g, chars } = manualGame(['saki', 'nodoka', 'mako'], 3);
    runUntil(g, chars, () => g.phase === 'turn' && g.turn === 0);
    const locked = () => g.wall.live.filter((t) => g.wall.locked.has(t) && kindOf(t) >= 27).length;
    expect(locked()).toBeGreaterThanOrEqual(3);
    g.act(0, g.legalActions(0).find((a) => a.type === 'discard' && !a.riichi)!);
    expect(locked()).toBe(0);
    expect(awaiCanUse(g, 0, 'stars')).toBe(false);
  });

  it('星符汇聚：打出第一张牌以后按不了；没轮到自己（别人在打牌、在考虑鸣牌）时也按不了', () => {
    const { g, chars } = manualGame(['saki', 'nodoka', 'mako'], 11);
    runUntil(g, chars, () => g.phase === 'turn' && g.turn === 0);
    g.act(0, g.legalActions(0).find((a) => a.type === 'discard' && !a.riichi)!);
    expect(awaiCanUse(g, 0, 'stars')).toBe(false);
    // 换到她不坐庄的局：轮到她之前（别人摸牌打牌、问她鸣不鸣）都按不了，轮到她、摸了牌才能按
    let checked = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const { g, chars } = manualGame(['saki', 'nodoka', 'mako'], seed);
      for (let n = 0; n < 8 && (g.dealer === 0 || g.phase === 'roundEnd'); n++) {
        runUntil(g, chars, () => g.phase === 'roundEnd' || g.phase === 'gameEnd', 4000);
        if (g.phase !== 'roundEnd') break;
        g.nextRound();
      }
      if (g.dealer === 0 || g.phase === 'gameEnd') continue;
      for (let i = 0; i < 12 && g.players[0].discards.length === 0 && g.phase !== 'roundEnd'; i++) {
        const mine = g.phase === 'turn' && g.turn === 0;
        expect(awaiCanUse(g, 0, 'stars')).toBe(mine);
        if (mine) break;
        checked++;
        const s = g.waitingSeats()[0];
        g.act(s, s === 0 ? { type: 'pass' } : chooseAction(g, s, chars[s].ai));
      }
    }
    expect(checked).toBeGreaterThan(3);
  });

  it('高维领域：别人控牌山的能力失效（玄照样），黑暗笼罩牌桌', () => {
    const { g, chars } = manualGame(['saki', 'kuro', 'koromo']);
    runUntil(g, chars, () => g.phase === 'turn' && g.turn === 0);
    expect(g.quelled(1)).toBe(false);
    g.abilities[0]!.pressSkill!(g, 0, 'domain');
    expect(awaiDomainOn(g)).toBe(true);
    expect(g.quelled(1)).toBe(true);
    expect(g.quelled(3)).toBe(true);
    expect(g.quelled(2)).toBe(false); // 玄是作者钦定
    expect(g.quelled(0)).toBe(false);
    expect(g.rulesBind(3, 1)).toBe(false);
    // 只压牌山：不许和牌（七姐妹）、封印这些照样管得到
    expect(g.binds(3, 1)).toBe(true);
    restart(g);
    expect(awaiDomainOn(g)).toBe(false);
    expect(g.quelled(1)).toBe(false);
  });

  it('引力波：听牌后才能按，亮出牌山里所有和了牌', () => {
    const { g, chars } = manualGame(['saki', 'nodoka', 'mako']);
    runUntil(g, chars, () => g.phase === 'turn' && g.turn === 0);
    expect(awaiCanUse(g, 0, 'wave')).toBe(true);
    g.abilities[0]!.pressSkill!(g, 0, 'wave');
    const p = g.players[0];
    const waits = shanten(toCounts(p.hand.filter((t) => t !== p.drawn))) === 0 ? g.legalActions(0) : [];
    expect(waits.length).toBeGreaterThan(0);
    g.act(0, g.legalActions(0).find((a) => a.type === 'discard' && a.tile === p.drawn)!);
    const w = g.waits(0);
    expect(w.length).toBeGreaterThan(0);
    const lit = awaiWaveTiles(g, 0);
    expect([...lit].every((t) => w.includes(kindOf(t)))).toBe(true);
    expect(lit.size).toBe(g.wall.live.filter((t) => w.includes(kindOf(t))).length);
  });

  it('平行宇宙：照的连续和了、漫的计数器清零，牌山重洗，扣 50', () => {
    const { g, chars } = manualGame(['teru', 'suzu', 'nodoka']);
    runUntil(g, chars, () => g.phase === 'turn' && g.turn === 0);
    (g.abilityGameState[1] as { level: number }).level = 4;
    (g.abilityGameState[2] as { counter: number }).counter = 7;
    const before = [...g.wall.live];
    g.abilities[0]!.pressSkill!(g, 0, 'parallel');
    expect(teruLadder(g, 1).level).toBe(0);
    expect(suzuCounter(g, 2)).toBe(0);
    expect(awaiEnergy(g, 0)).toBe(5);
    expect([...g.wall.live].sort((a, b) => a - b)).toEqual([...before].sort((a, b) => a - b));
    expect(g.wall.live).not.toEqual(before);
  });

  it('加速驱动：另外三家摸进她的铳牌（牌山里还有就一定是），她能摸到的最后一张留着和了牌', () => {
    let hits = 0;
    let leaks = 0;
    let kept = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const { g, chars } = manualGame(['saki', 'nodoka', 'mako'], seed);
      runUntil(g, chars, () => g.phase === 'turn' && g.turn === 0);
      // 不双立直（不然要等转角），打一张保持听牌
      const p = g.players[0];
      const keep = g.legalActions(0).find((a) => a.type === 'discard' && !a.riichi && shanten(toCounts(p.hand.filter((t) => t !== a.tile))) === 0);
      if (!keep) continue;
      g.abilities[0]!.pressSkill!(g, 0, 'accel');
      g.act(0, keep);
      let n = 0;
      let left = 0;
      g.onEvent((e) => {
        if (e.type === 'discard' || e.type === 'call') {
          const w = g.waits(0);
          left = g.wall.live.filter((t) => w.includes(kindOf(t)) && !g.wall.locked.has(t)).length;
        }
        if (e.type !== 'draw' || e.seat === 0 || g.rinshanDraw) return;
        n++;
        const w = g.waits(0);
        if (w.includes(kindOf(g.players[e.seat].drawn!))) hits++;
        else if (left > 0) leaks++;
      });
      runUntil(g, chars, () => n >= 9 || g.phase === 'roundEnd', 200);
      const last = (g.abilityState[0] as { last?: number }).last;
      if (last !== undefined && g.wall.live.includes(last)) {
        expect(g.waits(0)).toContain(kindOf(last));
        kept++;
      }
    }
    console.log({ hits, leaks, kept });
    expect(hits).toBeGreaterThan(5);
    expect(leaks).toBe(0);
    expect(kept).toBeGreaterThan(2);
  });

  it('巨引力源：引力圆只罩住每边中间 7 墩，摸到圆里的牌时别人控牌山的能力失效、她没听牌必定进张', () => {
    // 留字牌会先挪一遍牌山，这个种子下她要的进张就全在别人手里了；这一条只看巨引力源，关掉
    AWAI.starsHold = false;
    const { g, chars } = manualGame(['saki', 'nodoka', 'koromo'], 5);
    runUntil(g, chars, () => g.phase === 'turn' && g.turn === 0);
    g.abilities[0]!.pressSkill!(g, 0, 'source');
    // 不在摸牌的时候不算
    expect(g.quelled(1)).toBe(false);
    // 第 d 张摸到的牌在不在圆里：每边 17 墩里的第 6–12 墩
    const covered = (d: number) => Math.abs(stackAt(g.dealer, g.dice[0] + g.dice[1], Math.floor(d / 2)).stack - 9) <= AWAI.sourceSpan;
    // 咲摸牌前整理牌山的能力：圆里的那几张一次都不该动
    const called = new Set<number>();
    const before = g.abilities[1]!.beforeAnyDraw;
    g.abilities[1]!.beforeAnyDraw = (gg, seat, drawer, rinshan) => {
      if (!rinshan) called.add(gg.wall.frontDrawn);
      return before?.call(g.abilities[1], gg, seat, drawer, rinshan);
    };
    let inside = 0;
    let outside = 0;
    let quelledDraws = 0;
    g.onEvent((e) => {
      if (e.type !== 'draw' || g.rinshanDraw) return;
      const d = g.wall.frontDrawn - 1;
      if (covered(d)) {
        quelledDraws++;
        expect(called.has(d)).toBe(false);
      } else expect(called.has(d)).toBe(true);
    });
    const p = g.players[0];
    for (let i = 0; i < 12; i++) {
      // 打成一向听
      const back = g.legalActions(0).find((a) => a.type === 'discard' && !a.riichi && shanten(toCounts(p.hand.filter((t) => t !== a.tile))) >= 1);
      if (!back) break;
      g.act(0, back);
      const sh = shanten(toCounts(p.hand));
      if (!runUntil(g, chars, () => g.phase === 'turn' && g.turn === 0 && p.drawn !== null)) break;
      if (g.rinshanDraw) continue;
      if (covered(g.wall.frontDrawn - 1)) {
        inside++;
        expect(shanten(toCounts(p.hand))).toBeLessThan(sh);
      } else outside++;
    }
    console.log({ inside, outside, quelledDraws });
    expect(inside).toBeGreaterThan(1);
    expect(outside).toBeGreaterThan(0);
    expect(quelledDraws).toBeGreaterThan(3);
  });
});
