import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { sumireAbility, sumireTarget } from '../src/abilities/sumire';
import { Game } from '../src/engine/game';
import { sumireAimHtml } from '../src/ui/sumireAim';

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;

// 堇坐 0 号位，东 1 局开打（牌局在 turn）；manual：玩家操作她
function table(manual = true) {
  const ids = ['sumire', 'saki', 'kuro', 'mako'];
  return new Game({ seed: 5, players: ids.map((id, i) => ({ name: id, ability: byId(id).ability, manual: manual && i === 0 })) });
}
const aimOf = (g: Game) => sumireAbility.skill!(g, 0)!.aim!;

describe('弘世堇：头像上的「瞄准·某某」', () => {
  it('第一张打出去之前能换：写着瞄着谁、点了换成谁；按下去就换成那一家', () => {
    const g = table();
    const t = sumireTarget(g, 0)!;
    expect(g.players[0].discards.length).toBe(0);
    const aim = aimOf(g);
    expect(aim).toMatchObject({ name: g.players[t].name, can: true });
    sumireAbility.pressSkill!(g, 0);
    const now = sumireTarget(g, 0)!;
    expect(g.players[now].name).toBe(aim.next);
    // 下家、对家、上家轮着来，跳过自己
    const seen = [now];
    for (let i = 0; i < 2; i++) {
      sumireAbility.pressSkill!(g, 0);
      seen.push(sumireTarget(g, 0)!);
    }
    expect(new Set(seen)).toEqual(new Set([1, 2, 3]));
  });

  it('打出第一张以后、电脑的堇：不能换', () => {
    const g = table();
    g.players[0].discards.push({ tile: g.players[0].hand[0], riichi: false, tsumogiri: false, called: false });
    expect(aimOf(g)).toMatchObject({ can: false, next: '' });
    expect(aimOf(table(false)).can).toBe(false);
  });

  it('能换：金边按钮，按下去走技能（data-ui="skill"），说明里写点了换成谁', () => {
    const html = sumireAimHtml({ name: '园城寺怜', can: true, next: '松实玄' });
    expect(html).toMatch(/^<button class="badge has-pop aim-btn" data-ui="skill"/);
    expect(html).toContain('瞄准·园城寺怜');
    expect(html).toContain('<svg class="aim-ico"');
    expect(html).toContain('点一下改瞄松实玄');
    expect(html).toContain('打第一张之前才能换');
  });

  it('不能换：就是原来的小标签；还没瞄什么都不挂；底下挂着别的小标签时往上挪一格', () => {
    expect(sumireAimHtml({ name: '园城寺怜', can: false, next: '' })).toBe('<span class="badge aim-tag">瞄准·园城寺怜</span>');
    expect(sumireAimHtml({ name: null, can: false, next: '' })).toBe('');
    expect(sumireAimHtml({ name: '园城寺怜', can: true, next: '松实玄' }, true)).toContain('aim-btn raised');
    expect(sumireAimHtml({ name: '园城寺怜', can: false, next: '' }, true)).toContain('aim-tag raised');
  });
});
