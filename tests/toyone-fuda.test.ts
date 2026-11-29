import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { ROKUYOU_BAR, TOYONE, toyoneMode } from '../src/abilities/toyone';
import { Game } from '../src/engine/game';
import { RED_FIVES } from '../src/engine/tiles';
import { TOYONE_FUDA_FX_MS, toyoneFudaHtml } from '../src/ui/toyoneFuda';

// 姊带丰音的技能栏：一排六枚木札（随时可开、自己发动、一场一次各两枚），这一局起作用的那一枚翻红，底下写它的读数

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;

// 0 号位是玩家操作的丰音；发完牌停在打牌的阶段
function newGame(seed = 3) {
  const g = new Game({ seed, format: 'south', players: ['toyone', 'mako', 'ako', 'izumi'].map((id, i) => ({ name: id, ability: byId(id).ability, manual: i === 0 })) });
  deal(g);
  return g;
}
function deal(g: Game, pick: string[] = []) {
  if (g.phase === 'roundEnd') g.nextRound();
  if (g.phase === 'predeal') g.abilities[0]!.setPreDeal!(g, 0, pick);
  g.deal();
  if ((g.phase as string) === 'postdeal') g.deal();
}
const ab = (g: Game) => g.abilities[0]!;
const barOf = (g: Game) => ab(g).skill!(g, 0)!.rokuyou!;
const tagsOf = (g: Game) => barOf(g).groups.flatMap((x) => x.tags);
const tagOf = (g: Game, id: string) => tagsOf(g).find((k) => k.id === id)!;
const states = (g: Game) => Object.fromEntries(tagsOf(g).map((k) => [k.id, k.state]));
// 一枚木札那一段 HTML、它外面那层的 class
const pieceOf = (html: string, id: string) => new RegExp(`<div class="ty-tile[^"]*" data-k="${id}"[\\s\\S]*?</div>`).exec(html)![0];
const classOf = (html: string, id: string) => new RegExp(`<div class="(ty-tile[^"]*)" data-k="${id}"`).exec(html)![1].split(' ');
const noteOf = (html: string) => /<div class="ty-note[\s\S]*<\/div><\/div>$/.exec(html)![0];
const textOf = (html: string) => html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '');

describe('姊带丰音：技能栏（一排木札）', () => {
  it('三组各两枚：随时可开（先胜、赤口）、自己发动（先负、友引）、一场一次（大安、佛灭）', () => {
    const g = newGame();
    const bar = barOf(g);
    expect(bar.groups.map((x) => x.label)).toEqual(['随时可开', '自己发动', '一场一次']);
    expect(bar.groups.map((x) => x.tags.map((k) => k.id))).toEqual([
      ['sensho', 'shakku'],
      ['senbu', 'tomobiki'],
      ['taian', 'butsumetsu'],
    ]);
    expect(bar.groups.map((x) => x.tags.map((k) => k.id))).toEqual(ROKUYOU_BAR.map((x) => x.ids));
    expect(tagsOf(g).filter((k) => k.once).map((k) => k.name)).toEqual(['大安', '佛灭']);
    // 原来那四个按钮的数据还在（没有木札的地方照旧能用）
    expect(ab(g).skill!(g, 0)!.choices!.map((c) => c.id)).toEqual(['sensho', 'shakku', 'taian', 'butsumetsu']);
  });

  it('开局：能按的四枚是按钮，被动的两枚写着等什么，一场一次的带红印', () => {
    const g = newGame();
    expect(g.phase).toBe('turn');
    expect(states(g)).toEqual({ sensho: 'ready', shakku: 'ready', senbu: 'auto', tomobiki: 'auto', taian: 'ready', butsumetsu: 'ready' });
    expect(tagOf(g, 'senbu').tag).toBe('等立直');
    expect(tagOf(g, 'tomobiki').tag).toBe('等鸣牌');
    expect(barOf(g)).toMatchObject({ mode: null, note: '这一局还没定。有人立直会自己发动先负，鸣了牌会自己发动友引。' });
    const html = toyoneFudaHtml(barOf(g), 0);
    for (const id of ['sensho', 'shakku', 'taian', 'butsumetsu']) {
      expect(pieceOf(html, id)).toContain(`data-ui="skill" data-choice="${id}"`);
      // pv：鼠标移上去先给你看后果
      expect(classOf(html, id)).toEqual(expect.arrayContaining(['ready', 'pv']));
    }
    for (const id of ['senbu', 'tomobiki']) {
      expect(pieceOf(html, id)).not.toContain('data-ui');
      expect(pieceOf(html, id)).toContain('aria-disabled="true"');
      expect(classOf(html, id)).not.toContain('pv');
    }
    expect(pieceOf(html, 'senbu')).toContain('<span class="ty-tag">等立直</span>');
    for (const id of ['taian', 'butsumetsu']) expect(pieceOf(html, id)).toContain('ty-seal');
    for (const id of ['sensho', 'shakku', 'senbu', 'tomobiki']) expect(pieceOf(html, id)).not.toContain('ty-seal');
    // 每枚木札带着自己的说明；能按的还写着开了就不能换
    expect(textOf(pieceOf(html, 'taian'))).toContain('大安一场一次这一局别人的能力影响不到你的摸牌。开了，这一局别的就不能再开');
    expect(textOf(pieceOf(html, 'senbu'))).not.toContain('这一局别的就不能再开');
    // 三组的名字
    expect([...html.matchAll(/<span class="ty-gl"[^>]*>([^<]+)</g)].map((m) => m[1])).toEqual(['随时可开', '自己发动', '一场一次']);
  });

  it('按了赤口：它翻红，别的五枚这一局都开不了；底下画出每张赤宝牌在哪', () => {
    const g = newGame();
    ab(g).pressSkill!(g, 0, 'shakku');
    expect(toyoneMode(g, 0)).toBe('shakku');
    expect(states(g)).toEqual({ sensho: 'off', shakku: 'on', senbu: 'off', tomobiki: 'off', taian: 'off', butsumetsu: 'off' });
    expect(tagOf(g, 'shakku').tag).toBe('这一局');
    expect(tagOf(g, 'taian').why).toBe('这一局是赤口');
    const bar = barOf(g);
    expect(bar.mode).toBe('赤口');
    expect(bar.reds!.map((r) => r.tile)).toEqual(RED_FIVES);
    for (const r of bar.reds!) expect(r.who).not.toBe('');
    const html = toyoneFudaHtml(bar, 0);
    expect(html).not.toContain('data-ui="skill"');
    expect(noteOf(html).match(/class="tile t-mini/g)).toHaveLength(RED_FIVES.length);
    // 四张的时候前面不写“赤口”（many）
    expect(noteOf(html).includes('reds many')).toBe(RED_FIVES.length > 3);
    // 一场一次的没用掉，红印还在
    expect(pieceOf(html, 'taian')).toContain('ty-seal');
    // 再按别的没有用
    ab(g).pressSkill!(g, 0, 'sensho');
    expect(toyoneMode(g, 0)).toBe('shakku');
  });

  it('赤宝牌在哪拆成两截：在谁那里、在什么地方', () => {
    const g = newGame();
    const me = g.players[0];
    const other = g.players[1];
    const w = g.wall;
    // 一张放进自己手里、一张放进别人手里，剩下的看它本来在哪
    const [a, b] = RED_FIVES;
    for (const p of g.players) p.hand = p.hand.filter((t) => t !== a && t !== b);
    for (const list of [w.live]) for (const t of [a, b]) if (list.includes(t)) list.splice(list.indexOf(t), 1);
    me.hand.push(a);
    other.hand.push(b);
    ab(g).pressSkill!(g, 0, 'shakku');
    const reds = barOf(g).reds!;
    expect(reds[0]).toMatchObject({ tile: a, who: '自己', spot: '手里' });
    expect(reds[1]).toMatchObject({ tile: b, who: other.name, spot: '手里' });
    for (const r of reds.slice(2)) {
      const live = w.live.indexOf(r.tile);
      if (live > 0) expect(r).toMatchObject({ who: '牌山', spot: `${live} 张后` });
      if (live === 0) expect(r).toMatchObject({ who: '牌山', spot: '下一张' });
    }
  });

  it('大安一场一次：开了红印就没了，下一局翻成背面、按不了', () => {
    const g = newGame();
    ab(g).pressSkill!(g, 0, 'taian');
    expect(tagOf(g, 'taian').state).toBe('on');
    expect(barOf(g)).toMatchObject({ mode: '大安', note: '这一局别人的能力影响不到你的摸牌' });
    expect(pieceOf(toyoneFudaHtml(barOf(g), 0), 'taian')).not.toContain('ty-seal');
    // 下一局
    g.abilityState[0] = {};
    expect(states(g)).toMatchObject({ taian: 'used', butsumetsu: 'ready', sensho: 'ready' });
    expect(tagOf(g, 'taian')).toMatchObject({ tag: '用过了', why: '用过了' });
    const html = toyoneFudaHtml(barOf(g), 0);
    expect(pieceOf(html, 'taian')).not.toContain('data-ui');
    expect(pieceOf(html, 'taian')).not.toContain('ty-seal');
    expect(pieceOf(html, 'butsumetsu')).toContain('ty-seal');
    ab(g).pressSkill!(g, 0, 'taian');
    expect(toyoneMode(g, 0)).toBeNull();
  });

  it('先胜：一巡一格，过完的灭掉；过了第 10 巡换成“变慢了”', () => {
    const g = newGame();
    ab(g).pressSkill!(g, 0, 'sensho');
    const p = g.players[0];
    const fake = (n: number) => (p.discards = Array.from({ length: n }, (_, i) => ({ ...p.discards[0], tile: 108 + i })) as typeof p.discards);
    fake(6);
    let bar = barOf(g);
    expect(bar).toMatchObject({ mode: '先胜', turns: { now: 7, max: TOYONE.senshoTurns }, chip: { text: '加速中' } });
    let marks = [...noteOf(toyoneFudaHtml(bar, 0)).matchAll(/<i class="([^"]*)"><\/i>/g)].map((m) => m[1]);
    expect(marks).toHaveLength(TOYONE.senshoTurns);
    expect(marks.filter((c) => c === 'x')).toHaveLength(6);
    expect(marks[6]).toBe('now');
    expect(marks.slice(7)).toEqual(['', '', '']);
    fake(TOYONE.senshoTurns);
    bar = barOf(g);
    expect(bar).toMatchObject({ turns: { now: TOYONE.senshoTurns + 1 }, chip: { text: '变慢了', warn: true }, note: '进张变慢，容易摸到别人的铳牌' });
    marks = [...noteOf(toyoneFudaHtml(bar, 0)).matchAll(/<i class="([^"]*)"><\/i>/g)].map((m) => m[1]);
    expect(marks.every((c) => c === 'x')).toBe(true);
    expect(noteOf(toyoneFudaHtml(bar, 0))).toContain('<b class="warn">变慢了</b>');
  });

  it('先负、友引发动以后的读数', () => {
    const g = newGame();
    const st = g.abilityState[0] as { mode?: string; chase?: number[] };
    st.mode = 'senbu';
    expect(states(g)).toMatchObject({ senbu: 'on', tomobiki: 'off', sensho: 'off' });
    expect(barOf(g)).toMatchObject({ mode: '先负', chip: { text: '加速中' }, note: '听牌后立直追上去' });
    st.chase = [1];
    expect(barOf(g)).toMatchObject({ chip: { text: '追立了' }, note: '先立直的人会摸到你的铳牌' });
    delete st.chase;
    st.mode = 'tomobiki';
    g.players[0].melds = [
      { type: 'pon', tiles: [0, 1, 2] },
      { type: 'ankan', tiles: [4, 5, 6, 7] },
      { type: 'chi', tiles: [40, 44, 48] },
    ] as typeof g.players[0]['melds'];
    // 暗杠不算副露
    expect(barOf(g)).toMatchObject({ mode: '友引', melds: 2, chip: { text: '进张加快' } });
    const marks = [...noteOf(toyoneFudaHtml(barOf(g), 0)).matchAll(/<i class="([^"]*)"><\/i>/g)].map((m) => m[1]);
    expect(marks).toEqual(['', '', 'x', 'x']);
  });

  it('自己先立直了：先负、友引都发动不了，不再写“等立直”“等鸣牌”', () => {
    const g = newGame();
    g.players[0].riichi = true;
    expect(states(g)).toMatchObject({ senbu: 'off', tomobiki: 'off', sensho: 'ready' });
    expect(tagOf(g, 'senbu')).toMatchObject({ tag: '', why: '自己先立直了' });
    expect(barOf(g).note).toBe('这一局没有六曜起作用：自己先立直了，先负、友引都发动不了。');
  });

  it('不在打牌的时候（一局打完了）：能开的还是原来的样子，只是不是按钮', () => {
    const g = newGame();
    (g as unknown as { phase: string }).phase = 'roundEnd';
    expect(states(g)).toMatchObject({ sensho: 'hold', shakku: 'hold', taian: 'hold', butsumetsu: 'hold', senbu: 'auto' });
    const html = toyoneFudaHtml(barOf(g), 0);
    expect(html).not.toContain('data-ui="skill"');
    expect(classOf(html, 'sensho')).not.toContain('pv');
  });

  it('刚翻红的那一下放一次动画；技能栏重画时接着放，不从头来', () => {
    const g = newGame();
    const t0 = 50_000;
    // 先画一遍没开的
    expect(toyoneFudaHtml(barOf(g), t0)).not.toContain(' just');
    ab(g).pressSkill!(g, 0, 'sensho');
    let html = toyoneFudaHtml(barOf(g), t0 + 10);
    expect(classOf(html, 'sensho')).toContain('just');
    expect(pieceOf(html, 'sensho')).toContain('--ago:0ms');
    html = toyoneFudaHtml(barOf(g), t0 + 310);
    expect(classOf(html, 'sensho')).toContain('just');
    expect(pieceOf(html, 'sensho')).toContain('--ago:-300ms');
    html = toyoneFudaHtml(barOf(g), t0 + 10 + TOYONE_FUDA_FX_MS);
    expect(classOf(html, 'sensho')).not.toContain('just');
    // 一直开着的不再放
    expect(toyoneFudaHtml(barOf(g), t0 + 5000)).not.toContain(' just');
  });
});
