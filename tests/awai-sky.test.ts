import { afterEach, describe, expect, it } from 'vitest';
import { AWAI, AWAI_SKILLS, awaiEnergy } from '../src/abilities/awai';
import { CHARACTERS } from '../src/abilities/characters';
import { Game } from '../src/engine/game';
import { AWAI_SKY_FX_MS, awaiSkyHtml } from '../src/ui/awaiSky';

// 大星淡的技能栏（星空）：一排小星是能量，七枚星徽按费用从低到高排，栏里不写数字

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;
const saved = { ...AWAI };
afterEach(() => Object.assign(AWAI, saved));

function newGame(seed = 7) {
  AWAI.starsDeal = 0;
  AWAI.energyStart = [10, 10];
  return new Game({ seed, players: ['awai', 'saki', 'nodoka', 'kuro'].map((id, i) => ({ name: id, ability: byId(id).ability, manual: i === 0 })) });
}
const skyOf = (g: Game) => g.abilities[0]!.skill!(g, 0)!.sky!;
const setEnergy = (g: Game, e: number) => ((g.abilityGameState[0] as { energy: number }).energy = e);
// 去掉星尘、图标这些画出来的东西，只留看得见的字
const textOf = (html: string) => html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ');
const tileOf = (html: string, id: string) => new RegExp(`<div class="(aw-tile[^"]*)" data-k="${id}"`).exec(html)![1].split(' ');
const pips = (html: string) => [...html.matchAll(/<svg class="(aw-pip[^"]*)"/g)].map((m) => m[1].split(' '));

describe('大星淡：技能栏（星空）', () => {
  it('七枚星徽按费用从低到高排；费用一样的照 AWAI_SKILLS 里的先后', () => {
    const g = newGame();
    const sky = skyOf(g);
    expect(sky.stars.map((k) => k.id)).toEqual(['decohere', 'wave', 'accel', 'source', 'domain', 'stars', 'parallel']);
    expect(sky.stars.map((k) => k.cost)).toEqual([1, 1, 1, 1, 2, 3, 5]);
    expect(sky).toMatchObject({ energy: 10, max: 10 });
    // 费用改了以后还是照费用排，不是照写的先后
    const stars = AWAI_SKILLS.find((k) => k.id === 'stars')!;
    const was = stars.cost;
    stars.cost = 0;
    try {
      expect(skyOf(g).stars[0].id).toBe('stars');
    } finally {
      stars.cost = was;
    }
  });

  it('栏里不写数字：没有费用，也没有能量的数', () => {
    const g = newGame();
    for (const e of [10, 7, 4, 0]) {
      setEnergy(g, e);
      const html = awaiSkyHtml(skyOf(g), 0);
      // 看得见的字里一个数字都没有（开局那句“第 2 个转角暗杠”是状态说明，先拿掉）
      expect(textOf(html.replace(/<div class="aw-note">[\s\S]*?<\/div>/, ''))).not.toMatch(/\d/);
      // 能量画成小星：max 颗里亮着 energy 颗
      expect(pips(html)).toHaveLength(10);
      expect(pips(html).filter((c) => c.includes('full'))).toHaveLength(e);
    }
    // 按钮上的字（choices）也只有名字
    for (const c of g.abilities[0]!.skill!(g, 0)!.choices!) expect(c.label).not.toMatch(/\d/);
  });

  it('要花几颗星写在星徽的 s1…sN 上，亮着的小星从右往左是 r1、r2…：移上去时样式表照这个把要花的几颗变灰', () => {
    const g = newGame();
    setEnergy(g, 7);
    const html = awaiSkyHtml(skyOf(g), 0);
    for (const k of skyOf(g).stars) {
      const cls = tileOf(html, k.id);
      expect(cls.filter((c) => /^s\d+$/.test(c))).toEqual(Array.from({ length: k.cost }, (_, i) => `s${i + 1}`));
    }
    // 7 颗亮着：从左数第 7 颗是 r1（最先花掉），第 1 颗是 r7；第 8–10 颗是空的，没有 r
    const p = pips(html);
    expect(p[6]).toEqual(expect.arrayContaining(['i7', 'full', 'r1']));
    expect(p[0]).toEqual(expect.arrayContaining(['i1', 'full', 'r7']));
    for (const n of [7, 8, 9]) expect(p[n].some((c) => /^r\d+$/.test(c) || c === 'full')).toBe(false);
  });

  it('星徽的样子跟着状态走：能按、已经发动、能量不够、现在按不了；只有能按的那几颗点下去会发动', () => {
    const g = newGame();
    // 庄家开局：刚摸完第一张，天听
    expect(g.phase).toBe('turn');
    expect(g.turn).toBe(0);
    let sky = skyOf(g);
    expect(sky.stars.every((k) => k.state === 'ready')).toBe(true);
    g.abilities[0]!.pressSkill!(g, 0, 'domain');
    expect(awaiEnergy(g, 0)).toBe(8);
    setEnergy(g, 4);
    sky = skyOf(g);
    const state = Object.fromEntries(sky.stars.map((k) => [k.id, k.state]));
    expect(state).toMatchObject({ domain: 'on', parallel: 'poor', decohere: 'ready', stars: 'ready' });
    const html = awaiSkyHtml(sky, 0);
    expect(tileOf(html, 'domain')).toContain('on');
    expect(tileOf(html, 'parallel')).toContain('poor');
    // 已经发动的、能量不够的不预先扣（pv 只给还能花得起的）
    expect(tileOf(html, 'domain')).not.toContain('pv');
    expect(tileOf(html, 'parallel')).not.toContain('pv');
    expect(tileOf(html, 'decohere')).toContain('pv');
    // 点下去走原来的技能按钮那条路：data-ui="skill" 只写在能按的星徽上
    const clickable = [...html.matchAll(/data-ui="skill" data-choice="(\w+)"/g)].map((m) => m[1]);
    expect(clickable).toEqual(sky.stars.filter((k) => k.state === 'ready').map((k) => k.id));
    expect(clickable).not.toContain('domain');
    expect(clickable).not.toContain('parallel');
    // choices 和星徽对得上
    expect(g.abilities[0]!.skill!(g, 0)!.choices).toEqual(sky.stars.map((k) => ({ id: k.id, label: k.name, enabled: k.state === 'ready' })));
  });

  it('打出第一张牌以后星符汇聚按不了，没听牌时引力波、加速驱动按不了，说明里写着为什么', () => {
    const g = newGame();
    const p = g.players[0];
    // 打掉刚摸的那张以外的一张，多半就不听牌了；不管听不听，星符汇聚都过了时机
    g.act(0, g.legalActions(0).find((a) => a.type === 'discard' && !a.riichi && a.tile !== p.drawn)!);
    const stars = skyOf(g).stars.find((k) => k.id === 'stars')!;
    expect(stars.state).not.toBe('ready');
    if (g.phase === 'turn' || g.phase === 'calls') expect(stars.why).toBe('过了时机');
    const wave = skyOf(g).stars.find((k) => k.id === 'wave')!;
    if (wave.state === 'wait' && (g.phase === 'turn' || g.phase === 'calls')) expect(wave.why).toBe('还没听牌');
  });

  it('刚点亮的星徽、刚花掉的小星放一下动画，过了就不再放（之后每次重画都接着放，不从头来）', () => {
    const g = newGame(11);
    awaiSkyHtml(skyOf(g), 1000);
    g.abilities[0]!.pressSkill!(g, 0, 'domain');
    const html = awaiSkyHtml(skyOf(g), 1100);
    expect(tileOf(html, 'domain')).toContain('just');
    // 花了 2 颗：第 9、10 颗刚暗下去
    expect(pips(html).map((c) => c.includes('gone'))).toEqual([false, false, false, false, false, false, false, false, true, true]);
    // 过了 300 毫秒重画：动画从 300 毫秒的地方接着放
    const again = awaiSkyHtml(skyOf(g), 1400);
    expect(again).toContain('--ago:-300ms');
    const later = awaiSkyHtml(skyOf(g), 1100 + AWAI_SKY_FX_MS);
    expect(tileOf(later, 'domain')).not.toContain('just');
    expect(pips(later).some((c) => c.includes('gone'))).toBe(false);
  });
});
