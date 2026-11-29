import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { SAWAYA_SKILLS, sawayaOn, sawayaPlagueTarget } from '../src/abilities/sawaya';
import { Game } from '../src/engine/game';
import { kindOf, parseKinds, type TileId } from '../src/engine/tiles';
import { sawayaBarHtml, sawayaPickHtml } from '../src/ui/sawayaBar';

// 狮子原爽的技能栏（有珠山的天空）：五朵云在天上，四位神威在下面一排；发牌前叫云、配牌后叫神威是一样一张大卡片

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;
const IDS = ['sawaya', 'mako', 'ako', 'izumi'];

// 0 号位是玩家操作的爽：停在第一局发牌前
const newGame = (seed = 3) => new Game({ seed, format: 'south', players: IDS.map((id, i) => ({ name: id, ability: byId(id).ability, manual: i === 0 })) });
const ab = (g: Game) => g.abilities[0]!;
const barOf = (g: Game) => ab(g).skill!(g, 0)!.kamuy!;
const itemOf = (g: Game, id: string) => barOf(g).items.find((k) => k.id === id)!;
const states = (g: Game) => Object.fromEntries(barOf(g).items.map((k) => [k.id, k.state]));
// 发牌前叫 pre、配牌后叫 post，走到打牌
function deal(g: Game, pre: string[] = [], post: string[] = []) {
  if (g.phase === 'roundEnd') g.nextRound();
  expect(g.phase).toBe('predeal');
  ab(g).setPreDeal!(g, 0, pre);
  g.deal();
  expect(g.phase).toBe('postdeal');
  ab(g).setPostDeal!(g, 0, post);
  g.deal();
  expect(g.phase).toBe('turn');
}
// 这一局流掉，到下一局发牌前
function nextRound(g: Game) {
  g.wall.live.length = 0;
  let n = 0;
  while (g.phase !== 'roundEnd' && g.phase !== 'gameEnd' && ++n < 50) {
    const s = g.waitingSeats()[0];
    const acts = g.legalActions(s);
    g.act(s, acts.find((a) => a.type === 'pass') ?? acts.find((a) => a.type === 'discard')!);
  }
  expect(g.phase).toBe('roundEnd');
  g.nextRound();
}
// 把爽的手牌换成指定的牌：缺的从牌山、王牌、别人手里换（不凭空造牌）
function setHand(g: Game, s: string) {
  const want = parseKinds(s);
  const p = g.players[0];
  expect(want.length).toBe(p.hand.length);
  const rest = [...p.hand];
  const keep: TileId[] = [];
  const need: number[] = [];
  for (const k of want) {
    const i = rest.findIndex((t) => kindOf(t) === k);
    if (i >= 0) keep.push(rest.splice(i, 1)[0]);
    else need.push(k);
  }
  const sources = [g.wall.live, g.wall.rinshan, g.wall.uraIndicators, ...g.players.slice(1).map((q) => q.hand)];
  for (const k of need) {
    const src = sources.find((a) => a.some((t) => kindOf(t) === k))!;
    const j = src.findIndex((t) => kindOf(t) === k);
    keep.push(src[j]);
    src[j] = rest.pop()!;
  }
  p.hand = keep;
  if (p.drawn !== null) p.drawn = keep[keep.length - 1];
}
const classOf = (html: string, id: string) => new RegExp(`<div class="(sw-it[^"]*)" data-k="${id}"`).exec(html)![1].split(' ');
const pieceOf = (html: string, id: string) => new RegExp(`<div class="sw-it[^"]*" data-k="${id}"[\\s\\S]*?</div>`).exec(html)![0];
const textOf = (html: string) => html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '');
const cardOf = (html: string, name: string) => new RegExp(`<button type="button" class="sw-cd[^>]*>(?:(?!</button>)[\\s\\S])*?<span class="sw-cn">${name}</span>[\\s\\S]*?</button>`).exec(html)![0];

describe('狮子原爽：技能栏（有珠山的天空）', () => {
  it('九枚：五朵云在前、四位神威在后，和技能的先后一样', () => {
    const g = newGame();
    const bar = barOf(g);
    expect(bar.items.map((k) => k.id)).toEqual(SAWAYA_SKILLS.map((k) => k.id));
    expect(bar.items.map((k) => k.kamuy)).toEqual([false, false, false, false, false, true, true, true, true]);
    expect(bar.items.map((k) => k.when)).toEqual(['发牌前', '发牌前', '发牌前', '发牌前', '发牌前', '听牌时', '配牌后', '配牌后', '配牌后']);
    expect(bar.items.map((k) => k.rounds)).toEqual([1, 2, 2, 1, 1, 1, 1, 2, 3]);
    for (const k of bar.items) expect(k.tip.length && k.card.length && k.eff.length).toBeGreaterThan(0);
    // 原来那三个按钮的数据还在（没有这一幅的地方照旧能用）
    expect(ab(g).skill!(g, 0)!.choices!.map((c) => c.label)).toEqual(['瘟→上家', '瘟→对家', '瘟→下家']);
  });

  it('什么都没叫：八样实心的，瘟神威写着听牌时；底下一句话', () => {
    const g = newGame();
    deal(g);
    expect(states(g)).toEqual({ red: 'have', yellow: 'have', blue: 'have', white: 'have', black: 'have', pakoro: 'hold', akkoro: 'have', huri: 'have', hoyau: 'have' });
    expect(itemOf(g, 'pakoro').tag).toBe('听牌时');
    expect(itemOf(g, 'red').tag).toBe('');
    const html = sawayaBarHtml(barOf(g), 0);
    expect(html.match(/class="sw-it /g)).toHaveLength(9);
    expect(textOf(html)).toContain('这一局没有召唤。云在发牌前叫，神威在配牌后叫，每样一场一次。');
    // 没有能点的，也没有“给谁”那一行、没有落下来的光
    expect(html).not.toContain('data-ui="skill"');
    expect(html).not.toContain('data-sw="pick"');
    expect(html).not.toContain('sw-beam');
    // 神威底下那行小字没什么可写的就写管几局
    expect(textOf(pieceOf(html, 'hoyau'))).toContain('蛇神威3 局');
  });

  it('叫了的发光：写着给了谁、还有几局，底下各一枚小签', () => {
    const g = newGame();
    deal(g, ['yellow', 'red@2'], ['huri']);
    expect(states(g)).toMatchObject({ red: 'on', yellow: 'on', huri: 'on', blue: 'have', akkoro: 'have' });
    // 红云给了对家，黄云、鸟神威是 2 局
    expect(itemOf(g, 'red')).toMatchObject({ tag: '→对家', eff: `字牌→${g.players[2].name}`, left: 0 });
    expect(itemOf(g, 'yellow')).toMatchObject({ tag: '还有1局', eff: '数牌 1–4', left: 1 });
    expect(itemOf(g, 'huri')).toMatchObject({ tag: '还有1局', eff: '客风', left: 1 });
    const html = sawayaBarHtml(barOf(g), 0);
    expect(classOf(html, 'red')).toEqual(['sw-it', 'c', 'on']);
    expect(classOf(html, 'huri')).toEqual(['sw-it', 'k', 'on']);
    expect(classOf(html, 'blue')).toEqual(['sw-it', 'c', 'have']);
    expect(textOf(pieceOf(html, 'red'))).toContain('红云→对家');
    // 起作用的云底下各落一道光
    expect(html.match(/class="sw-beam"/g)).toHaveLength(2);
    expect(html.match(/class="sw-chip[ "]/g)).toHaveLength(3);
    expect(textOf(html)).toContain(`这一局字牌→${g.players[2].name}数牌 1–4客风`);
    // 移上去时的说明：起作用的写还有几局，没用的写什么时候叫、管几局
    expect(textOf(pieceOf(html, 'yellow'))).toContain('这一局起作用还有 1 局');
    expect(textOf(pieceOf(html, 'blue'))).toContain('发牌前叫2 局');
    expect(textOf(pieceOf(html, 'hoyau'))).toContain('配牌后叫3 局');
  });

  it('红云给自己写“→自己”；下一局：两局的还亮着（这一局），一局的用过了', () => {
    const g = newGame();
    deal(g, ['yellow', 'red'], ['huri']);
    expect(itemOf(g, 'red')).toMatchObject({ tag: '→自己', eff: '字牌→自己' });
    nextRound(g);
    deal(g);
    expect(states(g)).toMatchObject({ red: 'used', yellow: 'on', huri: 'on' });
    expect(itemOf(g, 'red').tag).toBe('用过');
    expect(itemOf(g, 'yellow')).toMatchObject({ tag: '这一局', left: 0 });
    const html = sawayaBarHtml(barOf(g), 0);
    expect(classOf(html, 'red')).toEqual(['sw-it', 'c', 'used']);
    expect(textOf(pieceOf(html, 'red'))).toContain('这一场用过了');
    nextRound(g);
    deal(g);
    expect(states(g)).toMatchObject({ red: 'used', yellow: 'used', huri: 'used' });
    expect(textOf(sawayaBarHtml(barOf(g), 0))).toContain('这一局没有召唤。');
  });

  it('瘟神威：听牌了亮起来能点，点了选给谁；叫出去以后写着给了谁', () => {
    const g = newGame();
    deal(g);
    expect(itemOf(g, 'pakoro').state).toBe('hold');
    setHand(g, '234m456p34567s22z' + (g.players[0].hand.length === 14 ? '1z' : ''));
    expect(itemOf(g, 'pakoro')).toMatchObject({ state: 'fire', tag: '可以叫' });
    const bar = barOf(g);
    // 三家：上家、对家、下家，id 是座位
    expect(bar.targets).toEqual([
      { id: '3', rel: '上家', name: g.players[3].name, enabled: true },
      { id: '2', rel: '对家', name: g.players[2].name, enabled: true },
      { id: '1', rel: '下家', name: g.players[1].name, enabled: true },
    ]);
    const html = sawayaBarHtml(bar, 0);
    expect(classOf(html, 'pakoro')).toEqual(['sw-it', 'k', 'fire']);
    expect(pieceOf(html, 'pakoro')).toContain('data-sw="pick"');
    expect(textOf(html)).toContain('听牌了：可以叫瘟神威');
    // “给谁”那一行：三家各一个技能按钮，加一个不叫
    expect([...html.matchAll(/class="sw-tb" data-ui="skill" data-choice="(\d)"/g)].map((m) => m[1])).toEqual(['3', '2', '1']);
    expect(html).toContain('data-sw="cancel"');
    // 那一圈光照钟点接着闪
    expect(sawayaBarHtml(bar, 2000)).toContain('--ago:-400ms');

    ab(g).pressSkill!(g, 0, '3');
    expect(sawayaPlagueTarget(g, 0)).toBe(3);
    expect(itemOf(g, 'pakoro')).toMatchObject({ state: 'on', tag: '→上家', eff: `${g.players[3].name}摸你的和了牌` });
    const after = sawayaBarHtml(barOf(g), 0);
    expect(after).not.toContain('data-ui="skill"');
    expect(textOf(pieceOf(after, 'pakoro'))).toContain('瘟神威→上家');
  });

  it('管不到的那一家：“给谁”里按不了', () => {
    const g = newGame();
    deal(g);
    const bar = barOf(g);
    bar.items.find((k) => k.id === 'pakoro')!.state = 'fire';
    bar.targets[1].enabled = false;
    const html = sawayaBarHtml(bar, 0);
    expect(html).toMatch(/data-choice="2" disabled/);
    expect(html).toMatch(/data-choice="3" ><b>上家/);
  });
  it('小签：带名字的长小签记作 l；同时起作用的到了五样，多一句话（竖着的手机拿它顶替小签）', () => {
    const g = newGame();
    deal(g, ['yellow', 'red@3'], ['huri']);
    let html = sawayaBarHtml(barOf(g), 0);
    expect(html).toContain('<div class="sw-chips">');
    expect(html).not.toContain('sw-sum');
    expect(html).toContain('<span class="sw-chip l" data-k="red"');
    expect(html).toContain('<span class="sw-chip" data-k="yellow"');
    expect(html).toContain('<span class="sw-chip k" data-k="huri"');
    const g2 = newGame();
    deal(g2, ['yellow', 'blue', 'white', 'black'], ['hoyau']);
    html = sawayaBarHtml(barOf(g2), 0);
    expect(html).toContain('<div class="sw-chips many">');
    expect(html.match(/class="sw-chip[ "]/g)).toHaveLength(5);
    expect(textOf(html)).toContain('5 样在起作用');
  });
});

describe('狮子原爽：发牌前叫云、配牌后叫神威（大卡片）', () => {
  const view = (g: Game, picks: string[] = []) => {
    const post = g.phase === 'postdeal';
    const opts = post ? ab(g).postDeal!(g, 0) : ab(g).preDeal!(g, 0);
    return sawayaPickHtml({ post, title: g.roundLabel(), opts, picks: new Set(picks), bar: barOf(g), fold: post });
  };

  it('发牌前：五朵云各一张卡片，点一下叫；红云是一张卡片，叫了底下多一行选给谁', () => {
    const g = newGame();
    expect(g.phase).toBe('predeal');
    const html = view(g);
    expect(html.match(/class="sw-cd[ "]/g)).toHaveLength(5);
    for (const id of ['yellow', 'blue', 'white', 'black']) expect(html).toContain(`data-ui="pd" data-pd="${id}"`);
    expect(cardOf(html, '红云')).toContain('data-ui="sw-red" data-first="red"');
    expect(textOf(cardOf(html, '黄云'))).toBe('1-4黄云数牌换成 1–42 局');
    expect(html).not.toContain('sw-who');
    expect(html).not.toContain('data-ui="pd-fold"');
    expect(textOf(html)).toContain('发牌前这一局叫哪几朵云（可以不叫）');
    expect(textOf(html)).toContain('神威等配完牌、看过手牌再叫');

    const picked = view(g, ['white', 'red@2']);
    expect(cardOf(picked, '红云')).toMatch(/class="sw-cd on"/);
    expect(cardOf(picked, '白云')).toMatch(/class="sw-cd on"/);
    expect(cardOf(picked, '黄云')).toMatch(/class="sw-cd"/);
    // 给谁：自己和三家，现在选的是对家
    expect([...picked.matchAll(/class="sw-sg( on)?" data-ui="sw-red" data-pd="([^"]+)"/g)].map((m) => m[2] + (m[1] ? '*' : ''))).toEqual(['red', 'red@1', 'red@2*', 'red@3']);
    expect(textOf(picked)).toContain(`对家${g.players[2].name}`);
  });

  it('配牌后：四位神威各一张卡片，瘟神威不在这里叫；底下写这一局起作用的云', () => {
    const g = newGame();
    ab(g).setPreDeal!(g, 0, ['white', 'red@2']);
    g.deal();
    expect(g.phase).toBe('postdeal');
    const html = view(g, ['akkoro']);
    expect(html.match(/class="sw-cd[ "]/g)).toHaveLength(4);
    expect(cardOf(html, '瘟神威')).toMatch(/class="sw-cd k no"[^>]* disabled>/);
    expect(textOf(cardOf(html, '瘟神威'))).toContain('听牌时在技能栏叫');
    expect(cardOf(html, '海神威')).toMatch(/class="sw-cd k on" data-ui="pd" data-pd="akkoro"/);
    expect(cardOf(html, '蛇神威')).not.toContain('disabled');
    expect(html).toContain('data-ui="pd-fold"');
    expect(textOf(html)).toContain('这一局起作用的云：字红云→对家索白云');
  });

  it('用过的、前一局叫的还起着作用的：卡片按不了，写着为什么', () => {
    const g = newGame();
    deal(g, ['yellow', 'red'], ['huri']);
    nextRound(g);
    expect(g.phase).toBe('predeal');
    const pre = view(g);
    expect(cardOf(pre, '红云')).toMatch(/class="sw-cd used"[^>]* disabled>/);
    expect(textOf(cardOf(pre, '红云'))).toContain('这一场用过了');
    // 黄云是两局的：这一局还亮着，不能再叫
    expect(cardOf(pre, '黄云')).toMatch(/class="sw-cd live"[^>]* disabled>/);
    expect(textOf(cardOf(pre, '黄云'))).toContain('这一局还起作用');
    expect(cardOf(pre, '青云')).not.toContain('disabled');
    ab(g).setPreDeal!(g, 0, []);
    g.deal();
    const post = view(g);
    expect(cardOf(post, '鸟神威')).toMatch(/class="sw-cd k live"[^>]* disabled>/);
    expect(sawayaOn(g, 0, 'huri')).toBe(true);
    expect(textOf(post)).toContain('这一局起作用的云：1-4黄云');
  });
});
