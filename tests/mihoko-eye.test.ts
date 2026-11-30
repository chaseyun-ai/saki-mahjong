import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { MIHOKO, mihokoAbility } from '../src/abilities/mihoko';
import { Game } from '../src/engine/game';
import { mihokoEyeHtml } from '../src/ui/mihokoEye';

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;

// 玩家操作的美穗子坐 0 号位，东 1 局开打（牌局在 turn）
function table() {
  const ids = ['mihoko', 'saki', 'nodoka', 'kuro'];
  return new Game({ seed: 3, players: ids.map((id, i) => ({ name: id, ability: byId(id).ability, manual: i === 0 })) });
}
const eyeOf = (g: Game) => mihokoAbility.skill!(g, 0)!.eye!;
const at = (g: Game, wind: number, num: number) => {
  g.roundWind = wind;
  g.roundNumber = num;
};

describe('福路美穗子：头像上的右眼', () => {
  it('这一场还没睁：能按时是 can，发牌前、结算时是 wait', () => {
    const g = table();
    expect(g.phase === 'turn' || g.phase === 'calls').toBe(true);
    expect(eyeOf(g)).toEqual({ state: 'can', left: 0, hands: MIHOKO.hands });
    g.phase = 'roundEnd';
    expect(eyeOf(g).state).toBe('wait');
    expect(mihokoAbility.skill!(g, 0)!.enabled).toBe(false);
  });

  it('睁开以后是 open，left 是算上这一局还剩几局；三局过完是 used', () => {
    const g = table();
    at(g, 0, 0);
    mihokoAbility.pressSkill!(g, 0);
    expect(eyeOf(g)).toEqual({ state: 'open', left: 3, hands: MIHOKO.hands });
    at(g, 0, 1);
    expect(eyeOf(g)).toMatchObject({ state: 'open', left: 2 });
    at(g, 0, 3);
    expect(eyeOf(g)).toMatchObject({ state: 'used', left: 0 });
    // 结算时也一样：睁过了就什么都不挂
    g.phase = 'roundEnd';
    expect(eyeOf(g).state).toBe('used');
  });

  it('能睁：金边按钮，按下去走技能（data-ui="skill"），说明里有四种牌背的颜色', () => {
    const html = mihokoEyeHtml({ state: 'can', left: 0, hands: 3 });
    expect(html).toMatch(/^<button class="badge has-pop eye-btn" data-ui="skill"/);
    expect(html).not.toContain('disabled');
    expect(html).toContain('睁开右眼');
    expect(html).toContain('一场只能睁一次，睁开以后维持 3 局（连庄不算）');
    for (const t of ['m', 'p', 's', 'z']) expect(html).toContain(`tint tint-${t}`);
    expect([...html.matchAll(/<em>(.)<\/em>/g)].map((m) => m[1])).toEqual(['万', '筒', '索', '字']);
  });

  it('现在按不了：按钮灰着，说明里写什么时候才能睁', () => {
    const html = mihokoEyeHtml({ state: 'wait', left: 0, hands: 3 });
    expect(html).toContain(' disabled');
    expect(html).toContain('摸牌、打牌的时候才能睁');
  });

  it('睁着：「右眼 N」小标签（不是按钮），最后一局另说；睁过了什么都不挂', () => {
    const two = mihokoEyeHtml({ state: 'open', left: 2, hands: 3 });
    expect(two).toMatch(/^<span class="badge has-pop eye-badge"/);
    expect(two).not.toContain('data-ui');
    expect(two).toContain('右眼 2');
    expect(two).toContain('算上这一局还剩 2 局（连庄不算）');
    expect(mihokoEyeHtml({ state: 'open', left: 1, hands: 3 })).toContain('这是最后一局（连庄不算）');
    expect(mihokoEyeHtml({ state: 'used', left: 0, hands: 3 })).toBe('');
  });

  it('底下还挂着别的小标签时往上挪一格', () => {
    expect(mihokoEyeHtml({ state: 'can', left: 0, hands: 3 }, true)).toContain('eye-btn raised');
    expect(mihokoEyeHtml({ state: 'open', left: 2, hands: 3 }, true)).toContain('eye-badge raised');
  });
});
