import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { takamiHarvest, takamiHarvestNext, takamiSeeds } from '../src/abilities/takami';
import { chooseAction } from '../src/ai/ai';
import { Game } from '../src/engine/game';
import { playToHarvestEve } from '../src/ui/takamiTest';

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;

describe('涉谷尧深 · 收获时期测试（takamiTest）', () => {
  it.each([
    ['south', 0],
    ['south', 2],
    ['east', 1],
  ] as const)('%s 战、她坐 %i 号位：电脑替四家打到收获的前一局收场，停在结算上', (format, seat) => {
    const players = [0, 1, 2, 3].map((s) => (s === seat ? byId('takami') : byId(['hajime', 'tomoki', 'izumi'][(s + 4 - seat - 1) % 4])));
    const g = new Game({ seed: 4242 + seat, format, rules: { tobi: false }, firstDealer: 1, players: players.map((c, i) => ({ name: c.name, ability: i === seat ? c.ability : null })) });
    expect(playToHarvestEve(g, seat, (x, s) => chooseAction(x, s, players[s].ai))).toBe(true);
    expect(g.phase).toBe('roundEnd');
    expect(takamiHarvestNext(g, seat)).toBe(true);
    expect(g.nextSlot()).toEqual({ roundWind: format === 'east' ? 0 : 1, roundNumber: 3 });
    expect(takamiSeeds(g, seat).length).toBeGreaterThan(0);
    // 接着打下一局就是收获的那一局
    g.nextRound();
    expect(takamiHarvest(g, seat)).toBe(true);
  });
});
