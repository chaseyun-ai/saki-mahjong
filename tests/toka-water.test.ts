import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { TOKA, TOKA_CHISUI_TIP } from '../src/abilities/toka';
import { Game } from '../src/engine/game';
import { tokaOnTagHtml, tokaWaterHtml, tokaWaterLines } from '../src/ui/tokaWater';

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;
const toka = byId('toka').ability!;

// 玩家操作的透华坐 0 号位，东 1 局开打；chisui：对局设置里选了“开局就治水”
function table(chisui = false) {
  const ids = ['toka', 'saki', 'nodoka', 'kuro'];
  return new Game({ seed: 3, players: ids.map((id, i) => ({ name: id, ability: byId(id).ability, manual: i === 0, startForm: i === 0 && chisui })) });
}
const state = (g: Game) => g.abilityGameState[0] as { moved?: number; at?: number };
const waterOf = (g: Game) => toka.skill!(g, 0)!.water!;
const linesOf = (html: string) => [...html.matchAll(/<span class="bp-line">([^<]*)<\/span>/g)].map((m) => m[1]);

describe('龙门渊透华：头像里的水', () => {
  it('平时：water 记着四家点数变动了多少、变动多少进入治水', () => {
    const g = table();
    expect(waterOf(g)).toEqual({ moved: 0, max: TOKA.threshold, next: false, on: false });
    state(g).moved = 34000;
    expect(waterOf(g)).toEqual({ moved: 34000, max: TOKA.threshold, next: false, on: false });
  });

  it('够了：下一局起治水是 next；进了治水是 on（开局就治水也是）', () => {
    const g = table();
    state(g).moved = 112000;
    state(g).at = g.round;
    expect(waterOf(g)).toMatchObject({ moved: 112000, next: true, on: false });
    state(g).at = g.round - 1;
    expect(waterOf(g)).toMatchObject({ next: false, on: true });
    expect(waterOf(table(true))).toMatchObject({ on: true });
  });

  it('水位按变动算（超过门槛算满）；还没有水时不画水面，涨满了另有一圈光', () => {
    const w = { moved: 34000, max: 100000, next: false, on: false };
    const html = tokaWaterHtml(w);
    expect(html).toMatch(/^<span class="tk-water" style="--lv:0\.340" tabindex="0"/);
    expect(html).toContain('<i class="tw-body"></i><i class="tw-surf"></i>');
    expect(tokaWaterHtml({ ...w, moved: 0 })).toMatch(/^<span class="tk-water dry" style="--lv:0\.000"/);
    expect(tokaWaterHtml({ ...w, moved: 112000, next: true })).toMatch(/^<span class="tk-water full" style="--lv:1\.000"/);
  });

  it('指着头像弹出的说明：一句一行，平时写还差多少，够了写下一局起治水', () => {
    const w = { moved: 34000, max: 100000, next: false, on: false };
    expect(linesOf(tokaWaterHtml(w))).toEqual(['点数变动 3.4 万，再 6.6 万进入治水', '四家一起算，一家加、一家减只算一次', '进了以后，下一局起一直到终局', '吃碰杠几乎不出现，别人自摸减半']);
    expect(tokaWaterHtml(w)).toContain('<b>治水</b>');
    expect(tokaWaterHtml(w)).toContain('aria-label="点数变动 3.4 万，再 6.6 万进入治水"');
    expect(tokaWaterLines({ ...w, moved: 112000, next: true })).toEqual(['点数变动 11.2 万，够 10 万了', '下一局起进入治水，一直到终局', '吃碰杠几乎不出现，别人自摸减半']);
  });

  it('治水的时候头像里不放水；别人头像上看到的「治水」小标签指着弹出说明，平时没有', () => {
    expect(tokaWaterHtml({ moved: 112000, max: 100000, next: false, on: true })).toBe('');
    const g = table();
    expect(toka.badge!(g, 0)).toBeNull();
    expect(toka.badgeTip!(g, 0)).toBeNull();
    const on = table(true);
    expect(toka.badge!(on, 0)).toBe('治水');
    expect(toka.badgeTip!(on, 0)).toEqual({ title: '治水（到终局）', lines: ['牌局平静如水', '别人只摸得到谁也鸣不了的牌', '吃碰杠几乎不出现，别人自摸减半'] });
  });

  it('治水的时候自己头像上的「治水」：原来那种小标签，指着弹出同样的说明；底下还挂着别的小标签时往上挪一格', () => {
    const html = tokaOnTagHtml();
    expect(html).toMatch(/^<span class="badge has-pop tk-on" tabindex="0" aria-label="治水（到终局）">治水<span class="badge-pop"><b>治水（到终局）<\/b>/);
    expect(linesOf(html)).toEqual(TOKA_CHISUI_TIP.lines);
    expect(tokaOnTagHtml(true)).toContain('class="badge has-pop tk-on raised"');
  });
});
