import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { HUIYU, huiyuAbility, huiyuAlts, huiyuCard, huiyuTarget } from '../src/abilities/huiyu';
import { Game } from '../src/engine/game';
import { gbPickHtml, gbSwitchHtml } from '../src/ui/gbPick';

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;

// 玩家操作的慧宇坐 1 号位，配牌后挑第一张番种牌，发完牌（0 号位庄家已经摸了第一张：牌局在 turn）
function dealt(seed: number) {
  const ids = ['izumi', 'huiyu', 'izumi', 'izumi'];
  const g = new Game({ seed, players: ids.map((id, i) => ({ name: id, ability: byId(id).ability, manual: i === 1 })) });
  const opts = huiyuAbility.postDeal!(g, 1);
  huiyuAbility.setPostDeal!(g, 1, [opts[0].id]);
  g.deal();
  return g;
}

describe('郝慧宇：番种栏上的「换番种」', () => {
  it('候补是分数最高的几个番种，去掉现在做的那一种，最多三个', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const g = dealt(seed);
      const cur = huiyuTarget(g, 1)!;
      const alts = huiyuAlts(g, 1);
      expect(alts.length).toBeLessThanOrEqual(HUIYU.cards);
      expect(alts.length).toBeGreaterThan(0);
      expect(alts.every((f) => f.target.name !== cur.name)).toBe(true);
      // 同一种番种只出一个
      expect(new Set(alts.map((f) => f.target.name)).size).toBe(alts.length);
    }
  });

  it('技能按钮的 choices 和番种栏展开的候补是同一批，按了就换过去', () => {
    const g = dealt(7);
    expect(g.phase).toBe('turn');
    const b = huiyuAbility.skill!(g, 1)!;
    const alts = huiyuAlts(g, 1);
    expect(b.choices!.map((c) => c.id)).toEqual(alts.map((f) => f.target.key));
    huiyuAbility.pressSkill!(g, 1, alts[1].target.key);
    expect(huiyuTarget(g, 1)!.key).toBe(alts[1].target.key);
  });

  it('展开的一行：番种名写全、14 张牌、还差几张、国标几番 / 日麻几点，点一行走 pressSkill', () => {
    const g = dealt(3);
    const cards = huiyuAlts(g, 1).map((f) => huiyuCard(g, 1, f));
    const html = gbPickHtml(cards);
    expect(html).toContain('换一个番种');
    expect(html).toContain('换了以后下一次摸牌不送牌');
    const rows = html.split('<button class="gb-alt"').slice(1);
    expect(rows).toHaveLength(cards.length);
    rows.forEach((row, i) => {
      const c = cards[i];
      expect(row).toContain(`data-ui="skill" data-choice="${c.key}"`);
      expect(row).toContain(`<b class="gb-alt-name">${c.name}</b>`);
      expect(row.match(/class="tile /g)).toHaveLength(14);
      expect(row.match(/gb-dim/g)?.length ?? 0).toBe(c.lit.filter((x) => !x).length);
      expect(row).toContain(`还差 ${c.missing} 张`);
      expect(row).toContain(`国标约 ${c.gb} 番`);
      expect(row).toContain(c.points ? `日麻约 ${c.points} 点` : '日麻无役');
    });
  });

  it('日麻没役、荣和没役的番种照写出来', () => {
    const g = dealt(3);
    const c = { ...huiyuCard(g, 1, huiyuAlts(g, 1)[0]), points: 0, ronOk: false };
    const html = gbPickHtml([c]);
    expect(html).toContain('日麻无役');
    expect(html).toContain('<i>荣和无役</i>');
  });

  it('「换番种」按钮：展开时亮起来（箭头转过来朝下），没得换时按不了', () => {
    expect(gbSwitchHtml(false, true)).toContain('aria-expanded="false"');
    expect(gbSwitchHtml(false, true)).not.toContain('disabled');
    expect(gbSwitchHtml(true, true)).toContain('class="gb-switch on"');
    expect(gbSwitchHtml(true, true)).toContain('aria-expanded="true"');
    expect(gbSwitchHtml(true, true)).toContain('<svg');
    expect(gbSwitchHtml(false, false)).toContain(' disabled');
  });

  it('立直了：没有候补（番种栏变灰，按钮按不了）', () => {
    const g = dealt(5);
    g.players[1].riichi = true;
    expect(huiyuAbility.skill!(g, 1)!.enabled).toBe(false);
  });
});
