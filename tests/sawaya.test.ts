import { kuroSeat, settleUra } from '../src/abilities/doraControl';
import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { sakiKanTiles } from '../src/abilities/saki';
import { sawayaOn, sawayaPlagueTarget, sawayaRedTarget } from '../src/abilities/sawaya';
import { chooseAction } from '../src/ai/ai';
import { Game } from '../src/engine/game';
import { shanten } from '../src/engine/shanten';
import { isHonor, kindOf, numOf, toCounts } from '../src/engine/tiles';

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;
const ALL = ['red', 'yellow', 'blue', 'white', 'black', 'pakoro', 'akkoro', 'huri', 'hoyau'] as const;

const LINEUPS = [
  ['sawaya', 'saki', 'koromo', 'kuro'],
  ['awai', 'sawaya', 'kasumi', 'toki'],
  ['nelly', 'kasumi', 'sawaya', 'teru'],
  ['koromo', 'mihoko', 'awai', 'sawaya'],
];

interface Picks {
  pre?: (g: Game, me: number) => string[];
  post?: (g: Game, me: number) => string[];
  // 每次有人摸牌前（玩家可以在这时按瘟神威）
  tick?: (g: Game, me: number) => void;
}

function play(seed: number, ids: string[], setup: (g: Game, me: number) => void, picks?: Picks) {
  const seats = ids.map(byId);
  const me = ids.indexOf('sawaya');
  const g = new Game({ seed, players: seats.map((c, i) => ({ name: c.id, ability: c.ability, manual: !!picks && i === me })) });
  setup(g, me);
  const pickFrom = (opts: { id: string; enabled: boolean }[], want: string[]) => want.filter((id) => opts.find((o) => o.id === id)?.enabled);
  let steps = 0;
  while (g.phase !== 'gameEnd' && ++steps < 20000) {
    if (g.phase === 'roundEnd') {
      g.nextRound();
      continue;
    }
    const ab = g.abilities[me]!;
    if (g.phase === 'predeal') {
      ab.setPreDeal!(g, me, pickFrom(ab.preDeal!(g, me), picks?.pre?.(g, me) ?? []));
      g.deal();
      continue;
    }
    if (g.phase === 'postdeal') {
      ab.setPostDeal!(g, me, pickFrom(ab.postDeal!(g, me), picks?.post?.(g, me) ?? []));
      g.deal();
      continue;
    }
    picks?.tick?.(g, me);
    const s = g.waitingSeats()[0];
    g.act(s, chooseAction(g, s, seats[s].ai));
  }
  return g;
}

describe('狮子原爽', () => {
  it('玩家操作：五色云发牌前选（红云可以给一家），神威配牌后选（瘟神威要听牌）', () => {
    const g = new Game({ seed: 3, players: LINEUPS[0].map((id, i) => ({ name: id, ability: byId(id).ability, manual: i === 0 })) });
    const ab = g.abilities[0]!;
    expect(g.phase).toBe('predeal');
    const pre = ab.preDeal!(g, 0);
    expect(pre.map((o) => o.id)).toEqual(['red', 'red@1', 'red@2', 'red@3', 'yellow', 'blue', 'white', 'black']);
    expect(pre.filter((o) => o.group === 'red')).toHaveLength(4);
    ab.setPreDeal!(g, 0, ['yellow', 'red@2']);
    g.deal();
    expect(g.phase).toBe('postdeal');
    expect(sawayaOn(g, 0, 'yellow')).toBe(true);
    expect(sawayaRedTarget(g, 0)).toBe(2);
    for (const p of g.players) expect(p.hand.length).toBe(13);
    const post = ab.postDeal!(g, 0);
    expect(post.map((o) => o.id)).toEqual(['pakoro', 'akkoro', 'huri', 'hoyau']);
    expect(post.find((o) => o.id === 'pakoro')!.enabled).toBe(false);
    ab.setPostDeal!(g, 0, ['huri']);
    g.deal();
    expect(g.phase).toBe('turn');
    expect(sawayaOn(g, 0, 'huri')).toBe(true);
    // 黄云、鸟神威 2 局，红云 1 局
    expect(sawayaOn(g, 0, 'yellow', g.round + 1)).toBe(true);
    expect(sawayaOn(g, 0, 'huri', g.round + 1)).toBe(true);
    expect(sawayaOn(g, 0, 'red', g.round + 1)).toBe(false);
    expect(sawayaOn(g, 0, 'yellow', g.round + 2)).toBe(false);
  });

  it('玩家操作：第二局起发牌前，上一局的牌都收走（桌上空着），选好五色云再码牌山发牌', () => {
    const g = new Game({ seed: 3, players: LINEUPS[0].map((id, i) => ({ name: id, ability: byId(id).ability, manual: i === 0 })) });
    const ab = g.abilities[0]!;
    // 第一局什么都不叫，打完
    ab.setPreDeal!(g, 0, []);
    g.deal();
    if (g.phase === 'postdeal') {
      ab.setPostDeal!(g, 0, []);
      g.deal();
    }
    while (g.phase === 'turn' || g.phase === 'calls') {
      const s = g.waitingSeats()[0];
      g.act(s, chooseAction(g, s, byId(LINEUPS[0][s]).ai));
    }
    expect(g.phase).toBe('roundEnd');
    expect(g.players.some((p) => p.discards.length > 0)).toBe(true);
    const rng = JSON.stringify(g.rng);
    const label = g.roundLabel();
    g.nextRound();
    expect(g.phase).toBe('predeal');
    expect(g.roundLabel()).not.toBe(label);
    // 桌上什么都没有：手牌、副露、牌河、立直，牌山和宝牌指示牌也收掉了
    for (const p of g.players) {
      expect(p.hand).toEqual([]);
      expect(p.melds).toEqual([]);
      expect(p.discards).toEqual([]);
      expect(p.drawn).toBeNull();
      expect(p.riichi).toBe(false);
    }
    expect(g.lastDiscard).toBeNull();
    expect(g.roundResult).toBeNull();
    expect(g.wall.remaining).toBe(0);
    expect(g.wall.rinshan).toEqual([]);
    expect(g.wall.visibleDoraIndicators()).toEqual([]);
    // 收拾牌桌不掷随机数：发出来的牌和不停下来时一样
    expect(JSON.stringify(g.rng)).toBe(rng);
    // 发牌前照样选五色云，选好才码牌山、发牌
    expect(ab.preDeal!(g, 0).find((o) => o.id === 'blue')!.enabled).toBe(true);
    ab.setPreDeal!(g, 0, ['blue']);
    g.deal();
    expect(['postdeal', 'turn']).toContain(g.phase);
    expect(sawayaOn(g, 0, 'blue')).toBe(true);
    expect(g.players.reduce((n, p) => n + p.hand.length, 0) + g.wall.remaining).toBe(52 + 70);
    expect(g.wall.visibleDoraIndicators()).toHaveLength(1);
  });

  it('蛇神威：封印 3 局（包括叫的这一局），封印中别人的能力一下都不动，过了就恢复', () => {
    let sealedRounds = 0;
    let afterSeal = 0;
    for (let seed = 1; seed <= 12; seed++) {
      play(
        seed,
        LINEUPS[seed % 4],
        (g, me) => {
          g.onEvent((e) => {
            if (e.type === 'ability' && e.seat !== me && g.isSealed(e.seat)) throw new Error(`封印中 ${e.ability} 还在发动`);
            if (e.type === 'dealt') {
              // 照、玄、天使和、神乐、涅莉押 3 点的局封印不了
              const sealable = [0, 1, 2, 3].filter((s) => s !== me && !g.isImmune(s) && !g.abilities[s]?.absolute && !g.abilities[s]?.unsealable?.(g, s, g.round));
              for (const s of [0, 1, 2, 3]) if (s !== me && !sealable.includes(s)) expect(g.isSealed(s)).toBe(false);
              const sealed = sealable.every((s) => g.isSealed(s));
              if (sealed) sealedRounds++;
              else if (g.round > 3) afterSeal++;
              expect(g.isSealed(me)).toBe(false);
              expect(sealed).toBe(g.round <= 3);
            }
          });
        },
        { post: (g) => (g.round === 1 ? ['hoyau'] : []) },
      );
    }
    expect(sealedRounds).toBeGreaterThan(20);
    expect(afterSeal).toBeGreaterThan(5);
  }, 120000);

  it('每样一场只能发动一次', () => {
    for (let seed = 1; seed <= 8; seed++) {
      play(
        seed,
        LINEUPS[seed % 4],
        (g, me) => {
          const seen = new Set<string>();
          const gs = g.abilityGameState[me] as { since: Record<string, number> };
          g.onEvent((e) => {
            if (e.type !== 'dealt') return;
            for (const id of ALL) {
              if (gs.since[id] !== g.round) continue;
              expect(seen.has(id)).toBe(false);
              seen.add(id);
            }
          });
        },
        // 玩家每局都想全部放出来
        { pre: () => ['red', 'yellow', 'blue', 'white', 'black'], post: () => ['akkoro', 'huri', 'hoyau'] },
      );
    }
  }, 120000);

  it('红云给自己：别人配牌里没有字牌、也摸不到；红云给一家：只有那一家摸得到字牌', () => {
    let selfDraws = 0;
    let pushed = { honors: 0, draws: 0 };
    let others = { honors: 0, draws: 0 };
    for (let seed = 1; seed <= 12; seed++) {
      const ids = LINEUPS[seed % 4];
      play(
        seed,
        ids,
        (g, me) => {
          // 咲成刻以后看见的第四张是锁着的，红云挪不走：被鸣牌错到别人那里时不算
          const saki = ids.indexOf('saki');
          const seen = new Set<number>();
          g.onEvent((e) => {
            if (saki >= 0) for (const t of sakiKanTiles(g, saki)) seen.add(t);
            const red = sawayaRedTarget(g, me);
            if (red === null) return;
            if (e.type === 'dealt') {
              // 衣的月相挡得掉一部分规矩，不算
              for (let s = 0; s < 4; s++) if (s !== red && g.rulesBind(me, s) && g.abilities[s]?.id !== 'koromo') expect(g.players[s].hand.some((t) => isHonor(kindOf(t)))).toBe(false);
            }
            if (e.type !== 'draw' || g.rinshanDraw || g.wall.remaining < 20) return;
            if (seen.has(g.players[e.seat].drawn!)) return;
            const honor = isHonor(kindOf(g.players[e.seat].drawn!));
            // 字牌只流给一家，别的牌快被摸光时牌山里几乎只剩字牌：剩下的几张数牌又被先定的规矩
            // （衣的一向听地狱、玄的宝牌、锁住的海底牌）挡着，换不来，不算
            // 衣在场时（一向听地狱、夜之支配先定）：能让这一家向听数前进的数牌也换不来，一样不算
            const p = g.players[e.seat];
            const counts = toCounts(p.hand.filter((t) => t !== p.drawn));
            const sh = ids.includes('koromo') ? shanten(counts, p.melds.length) : -1;
            const helps = (t: number) => {
              if (sh < 1 || sh > 2) return false;
              counts[kindOf(t)]++;
              const after = shanten(counts, p.melds.length);
              counts[kindOf(t)]--;
              return after < sh;
            };
            if (honor && g.wall.live.filter((t) => !isHonor(kindOf(t)) && !g.wall.locked.has(t) && !helps(t)).length < 8) return;
            if (red === me) {
              if (e.seat !== me && g.rulesBind(me, e.seat) && g.abilities[e.seat]?.id !== 'koromo') {
                selfDraws++;
                expect(honor).toBe(false);
              }
              return;
            }
            // 照管不到；衣的月相挡得掉一部分
            if (!g.rulesBind(me, e.seat) || g.abilities[e.seat]?.id === 'koromo') return;
            const bucket = e.seat === red ? pushed : others;
            bucket.draws++;
            if (honor) bucket.honors++;
          });
        },
        // 单数场给自己，双数场给对家（一场只能用一次）。给对家的放在东一局：
        // 对家是重做的涅莉时，东风战东二到东四是她盲押运势的局，别人的能力管不到她，红云给不了
        { pre: (g) => (g.round === (seed % 2 ? 1 : 0) ? [seed % 2 ? 'red' : 'red@2'] : []) },
      );
    }
    expect(selfDraws).toBeGreaterThan(50);
    expect(others.honors).toBe(0);
    expect(pushed.honors / pushed.draws).toBeGreaterThan(0.4);
  }, 120000);

  it('黄云、青云：她配牌的数牌换成 1–4 / 6–9，连着 2 局', () => {
    let hands = 0;
    for (let seed = 1; seed <= 10; seed++) {
      play(
        seed,
        LINEUPS[seed % 4],
        (g, me) => {
          g.onEvent((e) => {
            if (e.type !== 'dealt') return;
            const nums = g.players[me].hand.map(kindOf).filter((k) => k < 27);
            if (sawayaOn(g, me, 'yellow')) {
              hands++;
              expect(nums.filter((k) => numOf(k) > 4).length).toBeLessThanOrEqual(1);
            }
            if (sawayaOn(g, me, 'blue')) {
              hands++;
              expect(nums.filter((k) => numOf(k) < 6).length).toBeLessThanOrEqual(1);
            }
          });
        },
        { pre: (g) => (g.round === 1 ? ['yellow'] : g.round === 3 ? ['blue'] : []) },
      );
    }
    // 每场 4 局（两朵云各 2 局），流局重打也算
    expect(hands).toBeGreaterThanOrEqual(30);
  }, 120000);

  it('海神威：她立直和牌时，里宝牌是她手里最多的那种万子', () => {
    let checks = 0;
    let hits = 0;
    for (let seed = 1; seed <= 10; seed++) {
      play(
        seed,
        LINEUPS[seed % 4],
        (g, me) => {
          g.onEvent((e) => {
            // 淡的高维领域、巨引力源压住了她控牌山的能力；玄的能力还在时谁都中不了里宝牌
            if (e.type !== 'draw' || e.seat === me || !sawayaOn(g, me, 'akkoro') || g.quelled(me) || kuroSeat(g) !== null) return;
            const counts = toCounts(g.players[me].hand);
            const most = Math.max(...counts.slice(0, 9));
            if (most === 0) return;
            // 指示牌全都在明处（手里、牌河、宝牌指示牌）时换不到，不算
            const w = g.wall;
            const pool = [...w.uraIndicators, ...w.live, ...w.rinshan].filter((t) => !w.locked.has(t)).map(kindOf);
            if (!counts.slice(0, 9).some((n, k) => n === most && pool.includes(k === 0 ? 8 : k - 1))) return;
            // 里宝牌只在和牌时定：假装她这时立直和牌，看定出来的里宝牌
            const p = g.players[me];
            const was = p.riichi;
            p.riichi = true;
            settleUra(g, [me]);
            p.riichi = was;
            checks++;
            const ind = kindOf(g.wall.uraIndicators[0]);
            const ura = ind === 8 ? 0 : ind + 1;
            if (ind < 9 && counts[ura] === most) hits++;
          });
        },
        { post: (g) => (g.round === 1 ? ['akkoro'] : []) },
      );
    }
    expect(checks).toBeGreaterThan(50);
    expect(hits / checks).toBeGreaterThan(0.9);
  }, 120000);

  it('瘟神威：听牌时指定一家，那一家摸到的多是她的和了牌', () => {
    let draws = 0;
    let hits = 0;
    let used = 0;
    // 淡在的桌上局数少（她的转角暗杠被鸣牌错开以后照样跟得上，一局结束得早），多打几场才凑得够指定的人摸牌
    for (let seed = 1; seed <= 36; seed++) {
      play(
        seed,
        LINEUPS[seed % 4],
        (g, me) => {
          g.onEvent((e) => {
            const t = sawayaPlagueTarget(g, me);
            if (e.type !== 'draw' || t === null || e.seat !== t || g.rinshanDraw) return;
            // 淡的高维领域、巨引力源压住了她控牌山的能力
            if (!g.rulesBind(me, t)) return;
            const waits = g.waits(me);
            const hit = waits.includes(kindOf(g.players[t].drawn!));
            // 牌山里已经没有她的和了牌时挡不了；剩下的和了牌都被别人的能力锁着（比如咲的杠材第四张）时也换不过来
            if (!hit && !g.wall.live.some((x) => waits.includes(kindOf(x)) && !g.wall.locked.has(x))) return;
            draws++;
            if (hit) hits++;
          });
        },
        {
          tick: (g, me) => {
            const ab = g.abilities[me]!;
            const b = ab.skill!(g, me);
            const p = g.players[me];
            const ready = shanten(toCounts(p.hand), p.melds.length) <= 0;
            if (b?.enabled) expect(ready).toBe(true);
            const c = b?.choices?.find((x) => x.enabled);
            if (b?.enabled && c) {
              ab.pressSkill!(g, me, c.id);
              used++;
              expect(sawayaPlagueTarget(g, me)).toBe(Number(c.id));
            }
          },
        },
      );
    }
    expect(used).toBeGreaterThan(5);
    console.log({ used, draws, hits });
    expect(draws).toBeGreaterThan(10);
    expect(hits / draws).toBeGreaterThan(0.85);
  }, 180000);

  it('电脑的爽：蛇神威不单独用；一局最多新叫两样；能打完整场', () => {
    let snake = 0;
    let acted = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const g = play(seed, LINEUPS[seed % 4], (g, me) => {
        const gs = g.abilityGameState[me] as { since: Record<string, number> };
        g.onEvent((e) => {
          if (e.type !== 'dealt') return;
          const fresh = ALL.filter((id) => gs.since[id] === g.round);
          if (fresh.includes('hoyau')) {
            snake++;
            expect(fresh.length).toBeGreaterThan(1);
          }
          expect(fresh.length).toBeLessThanOrEqual(2);
          if (fresh.length) acted++;
        });
      });
      expect(g.phase).toBe('gameEnd');
    }
    expect(snake).toBeGreaterThan(2);
    expect(acted).toBeGreaterThan(24);
  }, 180000);
});
