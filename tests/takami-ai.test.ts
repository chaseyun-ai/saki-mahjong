import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { takamiSeeds } from '../src/abilities/takami';
import { chooseAction } from '../src/ai/ai';
import { Game } from '../src/engine/game';
import { shanten } from '../src/engine/shanten';
import { type Kind, type TileId, kindOf, parseKinds, toCounts } from '../src/engine/tiles';

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;
const newGame = (seed: number, ids: string[]) => new Game({ seed, format: 'south', players: ids.map((id) => ({ name: id, ability: byId(id).ability })) });

const EAST = 27;
const SOUTH = 28;
const WHITE = 31;
const RED = 33;

// 把这一家的手牌换成指定的牌：缺的从牌山、王牌、别人手里换（不凭空造牌），张数要和现在的手牌一样
function setHand(g: Game, seat: number, s: string): boolean {
  const want = parseKinds(s);
  const p = g.players[seat];
  expect(want.length).toBe(p.hand.length);
  const rest = [...p.hand];
  const keep: TileId[] = [];
  const need: number[] = [];
  for (const k of want) {
    const i = rest.findIndex((t) => kindOf(t) === k);
    if (i >= 0) keep.push(rest.splice(i, 1)[0]);
    else need.push(k);
  }
  const sources = [g.wall.live, g.wall.rinshan, g.wall.uraIndicators, ...g.players.filter((q) => q.seat !== seat).map((q) => q.hand)];
  for (const k of need) {
    const src = sources.find((a) => a.some((t) => kindOf(t) === k));
    if (!src) return false;
    const j = src.findIndex((t) => kindOf(t) === k);
    keep.push(src[j]);
    src[j] = rest.pop()!;
  }
  p.hand = keep;
  if (p.drawn !== null) p.drawn = keep[keep.length - 1];
  return true;
}

// 电脑打到轮到 seat 第一次出牌（摸完牌）为止
const TABLE = ['izumi', 'takami', 'izumi', 'izumi'];
function firstTurn(seed: number, seeds: Kind[], hand: string): Game | null {
  const g = newGame(seed, TABLE);
  let n = 0;
  while (!(g.phase === 'turn' && g.turn === 1 && g.players[1].drawn !== null)) {
    if (g.phase === 'roundEnd' || g.phase === 'gameEnd' || ++n > 400) return null;
    if (g.phase === 'predeal') {
      g.deal();
      continue;
    }
    const s = g.waitingSeats()[0];
    g.act(s, chooseAction(g, s, byId(TABLE[s]).ai));
  }
  if (g.players[1].discards.length || g.players[1].melds.length) return null;
  (g.abilityGameState[1] as { seeds?: Kind[] }).seeds = [...seeds];
  return setHand(g, 1, hand) ? g : null;
}

// 不失误时第一巡打哪种牌
const planted = (g: Game): Kind => {
  const a = chooseAction(g, 1, { ...byId('takami').ai, mistakeRate: 0 });
  expect(a.type).toBe('discard');
  return a.type === 'discard' ? kindOf(a.tile) : -1;
};

describe('涉谷尧深的电脑：第一巡种牌', () => {
  // 123m 456p 78s 24m 66s，孤张白、孤张东：打哪张都还是一向听
  const TWO_HONORS = '123m456p78s24m66s51z';

  it('种过一两张的三元牌先种满三张', () => {
    let n = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const g = firstTurn(seed, [WHITE, WHITE], TWO_HONORS);
      if (!g) continue;
      n++;
      expect(planted(g)).toBe(WHITE);
    }
    expect(n).toBeGreaterThanOrEqual(4);
  });

  it('一种牌种满三张就不再种：孤张白、孤张东时种东', () => {
    let n = 0;
    for (let seed = 1; seed <= 6; seed++) {
      for (const seeds of [[WHITE, WHITE, WHITE], [WHITE, WHITE, WHITE, WHITE], [WHITE, RED, WHITE, WHITE]]) {
        const g = firstTurn(seed, seeds, TWO_HONORS);
        if (!g) continue;
        n++;
        expect(planted(g), `种子 ${seed}，种过 ${seeds.join(',')}`).toBe(EAST);
      }
    }
    expect(n).toBeGreaterThanOrEqual(12);
  });

  it('风牌也一样：东种满三张，孤张东、孤张南时种南', () => {
    let n = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const g = firstTurn(seed, [EAST, EAST, EAST], '123m456p78s24m66s12z');
      if (!g) continue;
      n++;
      expect(planted(g)).toBe(SOUTH);
    }
    expect(n).toBeGreaterThanOrEqual(4);
  });

  it('手里只有种满了的那种字牌是孤张：同样向听里打别的，不把它种下去', () => {
    let n = 0;
    for (let seed = 1; seed <= 6; seed++) {
      // 123m 456p 78s 249m 66s，孤张白：打 9m 和打白一样是一向听
      const g = firstTurn(seed, [WHITE, WHITE, WHITE], '123m456p78s249m66s5z');
      if (!g) continue;
      n++;
      const k = planted(g);
      expect(k).not.toBe(WHITE);
      const after = (x: Kind) => {
        const c = toCounts(g.players[1].hand);
        c[x]--;
        return shanten(c, 0);
      };
      expect(after(k)).toBe(after(WHITE));
    }
    expect(n).toBeGreaterThanOrEqual(4);
  });

  it('打一场下来，同一种牌种下的不超过三张', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const g = newGame(seed, TABLE);
      let steps = 0;
      while (g.phase !== 'gameEnd' && ++steps < 60000) {
        if (g.phase === 'roundEnd') {
          g.nextRound();
          continue;
        }
        if (g.phase === 'predeal') {
          g.deal();
          continue;
        }
        const s = g.waitingSeats()[0];
        g.act(s, chooseAction(g, s, { ...byId(TABLE[s]).ai, mistakeRate: 0 }));
      }
      const seeds = takamiSeeds(g, 1);
      const most = Math.max(0, ...[...new Set(seeds)].map((k) => seeds.filter((x) => x === k).length));
      expect(most, `种子 ${seed}：${seeds.join(',')}`).toBeLessThanOrEqual(3);
    }
  }, 120000);
});
