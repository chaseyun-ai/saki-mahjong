import { describe, expect, it, vi } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { Game } from '../src/engine/game';
import { TAKAMI_GROW_MS, TAKAMI_MIN_CELLS, TAKAMI_SWAY_MS, takamiVineHtml } from '../src/ui/takamiVine';

// 涉谷尧深的技能栏换成一条葡萄藤：第一巡打出去的牌一张张挂在藤上

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;
const IDS = ['takami', 'izumi', 'izumi', 'izumi'];

// 0 号位是玩家操作的尧深：开一局就发好牌了（她发牌前、配牌后都没有要选的）
const newGame = (seed = 5) => new Game({ seed, format: 'south', players: IDS.map((id, i) => ({ name: id, ability: byId(id).ability, manual: i === 0 })) });
const vineOf = (g: Game) => g.abilities[0]!.skill!(g, 0)!.vine!;
function deal(g: Game) {
  while (g.phase === 'predeal' || g.phase === 'postdeal') g.deal();
  expect(g.phase).toBe('turn');
}
// 打到轮到她出牌（别人摸什么打什么，谁都不鸣、不和）
function toHerTurn(g: Game) {
  let n = 0;
  while (!(g.phase === 'turn' && g.turn === 0) && g.phase !== 'roundEnd' && ++n < 200) {
    const s = g.waitingSeats()[0];
    const acts = g.legalActions(s);
    g.act(s, acts.find((a) => a.type === 'pass') ?? acts.filter((a) => a.type === 'discard').at(-1)!);
  }
  expect(g.phase).toBe('turn');
}
const discard = (g: Game) => g.act(0, g.legalActions(0).filter((a) => a.type === 'discard').at(-1)!);
const cells = (html: string) => [...html.matchAll(/<div class="tv-cell ([^"]*)"/g)].map((m) => m[1]);
const kindsOf = (html: string) => (html.match(/class="tv-fruit"/g) ?? []).length;

describe('涉谷尧深：技能栏换成葡萄藤', () => {
  it('skill() 带着这幅画要的数据：种下的牌按顺序；这一局的那一张还没种时 open', () => {
    const g = newGame();
    deal(g);
    expect(vineOf(g)).toEqual({ seeds: [], harvest: false, open: true });
    // 发牌前、收场时没在打牌：不开花
    for (const ph of ['predeal', 'postdeal', 'roundEnd'] as const) {
      g.phase = ph;
      expect(vineOf(g).open).toBe(false);
    }
    g.phase = 'turn';
    toHerTurn(g);
    expect(vineOf(g).open).toBe(true);
    const tile = g.legalActions(0).filter((a) => a.type === 'discard').at(-1)!;
    discard(g);
    const v = vineOf(g);
    expect(v.open).toBe(false);
    expect(v.seeds.length).toBe(1);
    expect(v.seeds[0]).toBe(tile.type === 'discard' ? tile.tile >> 2 : -1);
    // 给出去的是一份抄本：改它不会改到种下的牌
    v.seeds.push(0);
    expect(vineOf(g).seeds.length).toBe(1);
    // 原来技能栏上的字、头像上的「种N」还在
    expect(g.abilities[0]!.skill!(g, 0)!.note).toMatch(/^种下了 .+，最后一局收获$/);
    expect(g.abilities[0]!.badge!(g, 0)).toBe('种1');
  });

  it('鸣了牌再打的不算第一巡：花也不再等', () => {
    const g = newGame();
    deal(g);
    toHerTurn(g);
    const p = g.players[0];
    p.melds.push({ type: 'pon', tiles: p.hand.splice(0, 3), from: 1 });
    expect(vineOf(g).open).toBe(false);
  });

  it('最后一局（种过牌）是收获的局', () => {
    const g = newGame();
    deal(g);
    toHerTurn(g);
    discard(g);
    expect(vineOf(g).harvest).toBe(false);
    g.roundWind = 1;
    g.roundNumber = 3;
    expect(vineOf(g).harvest).toBe(true);
  });

  it('画：一张牌一格，按种下的顺序；藤至少三格，最后一格接着藤梢和葡萄', () => {
    const t = 1_000_000;
    const empty = takamiVineHtml({ seeds: [], harvest: false, open: false }, '第一巡打出的牌会被种下', t);
    expect(cells(empty).length).toBe(TAKAMI_MIN_CELLS);
    expect(cells(empty).every((c) => c.startsWith('bare'))).toBe(true);
    expect(empty).toContain('class="tv-vine empty"');
    expect(empty).toContain('title="第一巡打出的牌会被种下"');
    expect((empty.match(/class="tv-tip"/g) ?? []).length).toBe(1);
    expect(empty).not.toContain('tv-flower');

    // 这一局的那一张还没种：下一个位置开着一朵花
    const open = takamiVineHtml({ seeds: [], harvest: false, open: true }, 'x', t + 10_000);
    expect(cells(open).map((c) => c.split(' ')[0])).toEqual(['bud', 'bare', 'bare']);
    expect((open.match(/class="tv-flower"/g) ?? []).length).toBe(1);

    const seeds = [31, 31, 33, 32, 31];
    const five = takamiVineHtml({ seeds, harvest: false, open: true }, 'x', t + 20_000);
    expect(cells(five).map((c) => c.split(' ')[0])).toEqual(['seed', 'seed', 'seed', 'seed', 'seed', 'bud']);
    expect(kindsOf(five)).toBe(5);
    expect(five).toContain('data-n="5"');
    // 藤梢只在最后一格上
    expect((five.match(/class="tv-tip"/g) ?? []).length).toBe(1);
    expect(five.lastIndexOf('class="tv-tip"')).toBeGreaterThan(five.lastIndexOf('class="tv-cell'));
    // 没有字：只有牌
    expect(five.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').trim()).toBe('');
  });

  it('一行开头的那一格带记号：电脑上 7 格一行，2D、3D 里 6 格，竖着的手机上 12 格', () => {
    const seeds = Array.from({ length: 14 }, (_, i) => 27 + (i % 7));
    const html = takamiVineHtml({ seeds, harvest: false, open: false }, 'x', 1_500_000);
    const cs = cells(html);
    expect(cs.length).toBe(14);
    expect(cs.map((c, i) => (c.includes(' r7') ? i : -1)).filter((i) => i >= 0)).toEqual([0, 7]);
    expect(cs.map((c, i) => (c.includes(' r6') ? i : -1)).filter((i) => i >= 0)).toEqual([0, 6, 12]);
    expect(cs.map((c, i) => (c.includes(' r12') ? i : -1)).filter((i) => i >= 0)).toEqual([0, 12]);
  });

  it('收获的局：整条藤带 harvest，多几点星光', () => {
    const html = takamiVineHtml({ seeds: [31, 32, 33], harvest: true, open: false }, '收获中：白 发 中', 1_600_000);
    expect(html).toContain('class="tv-vine harvest"');
    expect((html.match(/class="tv-spark/g) ?? []).length).toBe(3);
    expect(takamiVineHtml({ seeds: [31, 32, 33], harvest: false, open: false }, 'x', 1_700_000)).not.toContain('tv-spark');
  });

  it('刚种下的那一张：多了一张以后的一秒里带 just，重画时接着长；第一次画、牌变少都不放', async () => {
    const t = 2_000_000;
    // 第一次画（刚打开页面、读了存档）：已经种了几张也不放
    vi.resetModules();
    const fresh = await import('../src/ui/takamiVine');
    expect(fresh.takamiVineHtml({ seeds: [31, 32], harvest: false, open: false }, 'x', t)).not.toContain(' just');
    expect(takamiVineHtml({ seeds: [], harvest: false, open: true }, 'x', t)).not.toContain(' just');
    const a = takamiVineHtml({ seeds: [31], harvest: false, open: false }, 'x', t + 100);
    expect(cells(a)[0]).toBe('seed just r7 r6 r12');
    expect(a).toContain('--ago:0ms');
    const b = takamiVineHtml({ seeds: [31], harvest: false, open: false }, 'x', t + 700);
    expect(cells(b)[0]).toContain('just');
    expect(b).toContain('--ago:-600ms');
    expect(takamiVineHtml({ seeds: [31], harvest: false, open: false }, 'x', t + 100 + TAKAMI_GROW_MS)).not.toContain(' just');
    const c = takamiVineHtml({ seeds: [31, 33], harvest: false, open: false }, 'x', t + 9000);
    expect(cells(c).map((x) => x.includes('just'))).toEqual([false, true, false]);
  });

  it('会动的那些照着时钟接着放：--t 是时钟对一个来回取余', () => {
    const html = takamiVineHtml({ seeds: [31], harvest: false, open: false }, 'x', 5 * TAKAMI_SWAY_MS + 321);
    expect(html).toContain('--t:-321ms');
    // 别的来回都是它的约数（见 takamiVine.css：叶子、花、金光、星点 2.4 秒）
    expect(TAKAMI_SWAY_MS % 2400).toBe(0);
  });
});
