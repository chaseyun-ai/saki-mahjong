import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { huiyuAbility, huiyuCards, huiyuTarget } from '../src/abilities/huiyu';
import { Game } from '../src/engine/game';
import { GB_NONE, gbWheelHtml, gbWheelIds, gbWheelSel } from '../src/ui/gbWheel';

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;

// 玩家操作的慧宇坐 1 号位，刚配完牌（停在配牌后选番种）
function postdeal(seed: number) {
  const ids = ['izumi', 'huiyu', 'izumi', 'izumi'];
  return new Game({ seed, players: ids.map((id, i) => ({ name: id, ability: byId(id).ability, manual: i === 1 })) });
}
const rowsOf = (html: string) => [...html.matchAll(/<div class="gbw-row gbw-o(\d)" data-i="(\d)" data-id="([^"]+)" style="--o:(-?\d)"/g)].map((m) => ({ o: +m[1], i: +m[2], id: m[3], off: +m[4] }));

describe('郝慧宇：配牌后选番种的滚轮', () => {
  it('从上到下：不做番种、最好的番种、第二、第三，和配牌后的选项是同一批', () => {
    const g = postdeal(5);
    const cards = huiyuCards(g, 1);
    const ids = gbWheelIds(cards);
    expect(ids[0]).toBe(GB_NONE);
    expect(ids.slice(1)).toEqual(cards.map((c) => c.key));
    const opts = huiyuAbility.postDeal!(g, 1).map((o) => o.id);
    expect([...ids].sort()).toEqual([...opts].sort());
  });

  it('一开始停在最好的番种上（配牌后选项里默认选的那个）；选了别的就停在那一行', () => {
    const g = postdeal(5);
    const ids = gbWheelIds(huiyuCards(g, 1));
    const first = huiyuAbility.postDeal!(g, 1).find((o) => o.picked)!.id;
    expect(gbWheelSel(ids, undefined)).toBe(1);
    expect(ids[gbWheelSel(ids, first)]).toBe(first);
    expect(gbWheelSel(ids, GB_NONE)).toBe(0);
    expect(gbWheelSel(ids, ids[3])).toBe(3);
    expect(gbWheelSel(ids, '不认识的')).toBe(1);
  });

  it('每一行记着离中间几行：中间那行选中，上下两行露着，再远的藏起来', () => {
    const g = postdeal(5);
    const cards = huiyuCards(g, 1);
    const rows = rowsOf(gbWheelHtml(cards, GB_NONE));
    expect(rows).toHaveLength(cards.length + 1);
    expect(rows.map((r) => r.off)).toEqual(rows.map((r) => r.i));
    expect(rows.map((r) => r.o)).toEqual(rows.map((r) => Math.min(2, r.i)));
    const mid = rowsOf(gbWheelHtml(cards, cards[0].key));
    expect(mid.map((r) => r.off)).toEqual(mid.map((r) => r.i - 1));
    expect(mid.find((r) => r.o === 0)!.id).toBe(cards[0].key);
  });

  it('一行写全：番种名、14 张牌（缺的暗）、还差几张、国标几番 / 日麻几点；不做番种写清楚能照常立直', () => {
    const g = postdeal(5);
    const cards = huiyuCards(g, 1);
    const html = gbWheelHtml(cards, undefined);
    for (const c of cards) {
      const row = html.split(`data-id="${c.key}"`)[1].split('<div class="gbw-row')[0];
      expect(row).toContain(`<b class="gbw-name">${c.name}</b>`);
      expect(row.match(/class="tile /g)).toHaveLength(14);
      expect(row.match(/gb-dim/g)?.length ?? 0).toBe(c.lit.filter((x) => !x).length);
      expect(row).toContain(`还差 ${c.missing} 张`);
      expect(row).toContain(`国标约 ${c.gb} 番`);
      expect(row).toContain(c.points ? `日麻约 ${c.points} 点` : '日麻无役');
    }
    expect(html).toContain('不做番种');
    expect(html).toContain('这一局没有运气，可以照常立直');
    expect(html).toContain('（立直以后八番起和也解除）');
    // 「开始」走原来的 pd-go
    expect(html).toContain('data-ui="pd-go">开始</button>');
  });

  it('转到哪一行，开始以后就做哪个番种；转到不做番种就不做', () => {
    for (const pick of [2, 3, 0]) {
      const g = postdeal(9);
      const ids = gbWheelIds(huiyuCards(g, 1));
      huiyuAbility.setPostDeal!(g, 1, [ids[pick]]);
      g.deal();
      if (ids[pick] === GB_NONE) expect(huiyuTarget(g, 1)).toBeNull();
      else expect(huiyuTarget(g, 1)!.key).toBe(ids[pick]);
    }
  });
});
