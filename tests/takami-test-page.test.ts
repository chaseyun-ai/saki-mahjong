import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { takamiHarvest, takamiHarvestNext, takamiSeeds } from '../src/abilities/takami';
import { chooseAction } from '../src/ai/ai';
import { Game } from '../src/engine/game';
import { DEFAULT_SETTINGS, setOption, visualPanelHtml } from '../src/ui/matchSetup';
import { playToHarvestEve, takamiTestPanelHtml } from '../src/ui/takamiTest';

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

describe('收获时期两版的开关', () => {
  it('默认简单版；视觉设置「动画」里能换成完整版，乱写的值不认', () => {
    expect(DEFAULT_SETTINGS.takamiHarvest).toBe('simple');
    const html = visualPanelHtml({ ...DEFAULT_SETTINGS }, 'broadcast', '25d', false, 'skin');
    expect(html).toContain('尧深的收获时期');
    expect(html).toMatch(/aria-pressed="true" data-ui="setup-opt" data-k="takamiHarvest" data-v="simple"/);
    const s = { ...DEFAULT_SETTINGS };
    setOption(s, 'takamiHarvest', 'full');
    expect(s.takamiHarvest).toBe('full');
    setOption(s, 'takamiHarvest', 'nope');
    expect(s.takamiHarvest).toBe('full');
  });

  it('测试面板上也有同一个开关，「怎么看」照选的那一版写', () => {
    const full = takamiTestPanelHtml('full');
    expect(full).toMatch(/aria-pressed="true" data-ui="setup-opt" data-k="takamiHarvest" data-v="full"/);
    expect(full).toContain('完整版从南三局收场的牌桌演起');
    const simple = takamiTestPanelHtml('simple');
    expect(simple).toMatch(/aria-pressed="true" data-ui="setup-opt" data-k="takamiHarvest" data-v="simple"/);
    expect(simple).toContain('简单版南四局发完牌才演');
  });
});
