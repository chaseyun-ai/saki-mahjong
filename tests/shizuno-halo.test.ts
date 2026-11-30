import { describe, expect, it, vi } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { shizunoAbility, shizunoBlocks, shizunoMarks } from '../src/abilities/shizuno';
import { chooseAction } from '../src/ai/ai';
import { Game, type RoundResult } from '../src/engine/game';
import { SHIZUNO_FLAMES, SHIZUNO_FLASH_MS, SHIZUNO_IGNITE_MS, SHIZUNO_LOOP_MS, SHIZUNO_RING, shizunoHaloHtml, shizunoRing } from '../src/ui/shizunoHalo';

// 高鸭稳乃的技能栏换成一轮光轮：轮上一圈火苗，一个深山标记点着一撮

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;
// 对手都有会被削弱的能力
const IDS = ['shizuno', 'kuro', 'toki', 'saki'];

function newGame(seed: number, ids = IDS) {
  return new Game({ seed, format: 'south', players: ids.map((id) => ({ name: id, ability: byId(id).ability })) });
}
// 打完一整个半庄
function play(g: Game, ids = IDS) {
  let steps = 0;
  while (g.phase !== 'gameEnd' && ++steps < 20000) {
    if (g.phase === 'roundEnd') {
      g.nextRound();
      continue;
    }
    const s = g.waitingSeats()[0];
    g.act(s, chooseAction(g, s, byId(ids[s]).ai));
  }
  expect(g.phase).toBe('gameEnd');
}
const haloOf = (g: Game) => g.abilities[0]!.skill!(g, 0)!.halo!;
const H = (over: Partial<Parameters<typeof shizunoHaloHtml>[0]> = {}) => ({ marks: 0, power: 0, luck: 0, dora: false, need: 6, mist: 0, blocks: 0, won: false, ...over });
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;
const rootClass = (html: string) => /^<div class="([^"]*)"/.exec(html)![1].split(' ');

describe('高鸭稳乃：技能栏换成光轮', () => {
  it('skill() 带着这幅画要的数据：标记、两个百分数、雾几级、挡了几次、这一局她和没和', () => {
    // 开一局就发好牌了：东一局，0 个标记
    const g = newGame(1);
    expect(g.phase).toBe('turn');
    expect(haloOf(g)).toMatchObject({ marks: 0, power: 0, luck: 0, dora: false, need: 6, mist: 0, won: false });
    // 第十局：九个标记
    g.round = 10;
    expect(shizunoMarks(g, 0)).toBe(9);
    expect(haloOf(g)).toMatchObject({ marks: 9, power: 45, luck: 14, dora: true, mist: 2 });
    // 她和了的那一局收场时 won；别人和的、流局不算
    g.phase = 'roundEnd';
    g.roundResult = { kind: 'win', wins: [{ seat: 1, from: 0 }], tenpai: [], deltas: [] } as unknown as RoundResult;
    expect(haloOf(g).won).toBe(false);
    g.roundResult = { kind: 'win', wins: [{ seat: 0, from: 2 }], tenpai: [], deltas: [] } as unknown as RoundResult;
    expect(haloOf(g).won).toBe(true);
    // 原来技能栏上的字、头像上的「深山×N」还在
    expect(g.abilities[0]!.skill!(g, 0)!.note).toBe('深山 ×9：别人能力 -45%，自己 +14%，控制宝牌');
    expect(g.abilities[0]!.badge!(g, 0)).toBe('深山×9');
  });

  it('削弱成了一次记一笔：Game.damped 掷中几次，blocks 就多几', () => {
    const g = newGame(2);
    g.round = 13; // 十二个标记：六成
    const before = shizunoBlocks(g, 0);
    let hits = 0;
    for (let i = 0; i < 200; i++) if (g.damped(2)) hits++;
    expect(hits).toBeGreaterThan(60);
    expect(hits).toBeLessThan(180);
    expect(shizunoBlocks(g, 0) - before).toBe(hits);
    expect(haloOf(g).blocks).toBe(before + hits);
    // 她自己的能力没有人削弱：不记
    const mine = shizunoBlocks(g, 0);
    for (let i = 0; i < 50; i++) g.damped(0);
    expect(shizunoBlocks(g, 0)).toBe(mine);
  });

  it('记这一笔不改牌局：同一个种子，记和不记打出来一模一样', () => {
    const run = (seed: number) => {
      const g = newGame(seed);
      play(g);
      return { scores: g.players.map((p) => p.score), round: g.round, blocks: shizunoBlocks(g, 0) };
    };
    for (const seed of [3, 11]) {
      const a = run(seed);
      const saved = shizunoAbility.onDampen;
      shizunoAbility.onDampen = undefined;
      let b: ReturnType<typeof run>;
      try {
        b = run(seed);
      } finally {
        shizunoAbility.onDampen = saved;
      }
      expect(b.scores).toEqual(a.scores);
      expect(b.round).toBe(a.round);
      // 一个半庄打下来总挡过别人（后半场每次发动有三成以上）
      expect(a.blocks).toBeGreaterThan(0);
      expect(b.blocks).toBeLessThanOrEqual(a.blocks);
    }
  });

  it('轮子显出几成：没有标记时几乎看不见，十二个标记到最显，也只有一半', () => {
    expect(shizunoRing(0)).toBe(SHIZUNO_RING.min);
    expect(shizunoRing(SHIZUNO_FLAMES)).toBe(SHIZUNO_RING.max);
    expect(SHIZUNO_RING.min).toBeLessThan(0.1);
    expect(SHIZUNO_RING.max).toBeLessThanOrEqual(0.5);
    for (let m = 1; m <= SHIZUNO_FLAMES; m++) expect(shizunoRing(m)).toBeGreaterThan(shizunoRing(m - 1));
    // 再多也不会更显
    expect(shizunoRing(20)).toBe(SHIZUNO_RING.max);
    expect(shizunoHaloHtml(H({ marks: 6 }), 'x', 1000)).toContain(`--ring:${shizunoRing(6)}`);
  });

  it('画：十二个位置，一个标记点着一撮火苗；比十二个还多的让前面的烧得更大', () => {
    const t = 1_000_000;
    const none = shizunoHaloHtml(H(), '深山 ×0', t);
    expect(count(none, /<g class="sh-f[ "]/g)).toBe(SHIZUNO_FLAMES);
    expect(count(none, /<g class="sh-f on/g)).toBe(0);
    expect(count(none, /class="sh-ember"/g)).toBe(SHIZUNO_FLAMES);
    expect(none).toContain('aria-label="深山 ×0"');
    // 数字写在轮子中间，不另外挂 title
    expect(none).not.toContain('title=');
    expect(none).not.toContain('sh-mist');

    const five = shizunoHaloHtml(H({ marks: 5, power: 25, luck: 8 }), 'x', t + 10_000);
    expect(count(five, /<g class="sh-f on/g)).toBe(5);
    expect(count(five, /class="sh-ember"/g)).toBe(7);
    // 从正上方起顺时针，每隔三十度一撮
    expect([...five.matchAll(/<g class="sh-f on[^"]*" transform="rotate\((\d+)\)/g)].map((m) => +m[1])).toEqual([0, 30, 60, 90, 120]);
    expect(five).toContain('<b>深山 ×5</b><span>别人 −25%</span><span>自己 +8%</span><span>再1个控宝牌</span>');

    const full = shizunoHaloHtml(H({ marks: 12, dora: true, mist: 4 }), 'x', t + 20_000);
    expect(count(full, /<g class="sh-f on/g)).toBe(12);
    expect(count(full, /<g class="sh-f on big/g)).toBe(0);
    const more = shizunoHaloHtml(H({ marks: 15, dora: true, mist: 4 }), 'x', t + 30_000);
    expect(count(more, /<g class="sh-f on/g)).toBe(12);
    expect(count(more, /<g class="sh-f on big/g)).toBe(3);
  });

  it('起雾以后轮子底下飘着几缕雾，雾越厚越多', () => {
    const t = 1_200_000;
    expect(count(shizunoHaloHtml(H({ marks: 6, dora: true, mist: 1 }), 'x', t), /class="sh-wisp"/g)).toBe(2);
    const thick = shizunoHaloHtml(H({ marks: 12, dora: true, mist: 4 }), 'x', t + 10_000);
    expect(count(thick, /class="sh-wisp"/g)).toBe(5);
    expect(thick).toContain('<span>控宝牌 · 雾4级</span>');
    // 起了雾带 misty（dora 这个名字牌桌中间的宝牌用了，会被它的样式带歪）
    expect(rootClass(thick)).toContain('misty');
    expect(rootClass(thick)).not.toContain('dora');
  });

  it('挡了别人一次：轮子亮 1.6 秒，重画时接着放；第一次画、换了一场都不闪', async () => {
    const t = 2_000_000;
    // 第一次画（刚打开页面、读了存档）：已经挡过几次也不闪，火苗也不窜
    vi.resetModules();
    const fresh = await import('../src/ui/shizunoHalo');
    const first = fresh.shizunoHaloHtml(H({ marks: 4, blocks: 3 }), 'x', t);
    expect(rootClass(first)).not.toContain('flash');
    expect(first).not.toContain(' just');
    shizunoHaloHtml(H({ marks: 4, blocks: 3 }), 'x', t);
    // 新的一场从 0 数起：不闪
    expect(rootClass(shizunoHaloHtml(H({ marks: 4, blocks: 0 }), 'x', t + 100))).not.toContain('flash');
    const a = shizunoHaloHtml(H({ marks: 4, blocks: 1 }), 'x', t + 1000);
    expect(rootClass(a)).toContain('flash');
    expect(a).toContain('--ago:0ms');
    const b = shizunoHaloHtml(H({ marks: 4, blocks: 1 }), 'x', t + 1500);
    expect(rootClass(b)).toContain('flash');
    expect(b).toContain('--ago:-500ms');
    expect(rootClass(shizunoHaloHtml(H({ marks: 4, blocks: 1 }), 'x', t + 1000 + SHIZUNO_FLASH_MS))).not.toContain('flash');
    // 一口气挡了好几次：闪一下
    expect(rootClass(shizunoHaloHtml(H({ marks: 4, blocks: 6 }), 'x', t + 9000))).toContain('flash');
  });

  it('她和了牌：轮子整个显出来（won），不再算闪', () => {
    const t = 3_000_000;
    shizunoHaloHtml(H({ marks: 7, blocks: 0 }), 'x', t);
    const won = shizunoHaloHtml(H({ marks: 7, dora: true, mist: 1, blocks: 1, won: true }), 'x', t + 100);
    expect(rootClass(won)).toContain('won');
    expect(rootClass(won)).not.toContain('flash');
    // 光芒一直画着，只有 won 时显出来（见 shizunoHalo.css）
    expect(count(won, /<g class="sh-rays">/g)).toBe(1);
    expect(rootClass(shizunoHaloHtml(H({ marks: 7, blocks: 1 }), 'x', t + 60_000))).not.toContain('won');
  });

  it('新点着的那一撮：多了标记以后的 1.2 秒里窜一下', () => {
    const t = 4_000_000;
    expect(shizunoHaloHtml(H({ marks: 0 }), 'x', t)).not.toContain(' just');
    const a = shizunoHaloHtml(H({ marks: 1 }), 'x', t + 100);
    expect(count(a, /<g class="sh-f on just"/g)).toBe(1);
    const b = shizunoHaloHtml(H({ marks: 1 }), 'x', t + 600);
    expect(b).toContain('--ago:-500ms');
    expect(shizunoHaloHtml(H({ marks: 1 }), 'x', t + 100 + SHIZUNO_IGNITE_MS)).not.toContain(' just');
    // 第三个：只有第三撮窜
    const c = shizunoHaloHtml(H({ marks: 3 }), 'x', t + 9000);
    expect([...c.matchAll(/<g class="sh-f on( just)?" transform="rotate\((\d+)\)/g)].map((m) => `${m[2]}${m[1] ?? ''}`)).toEqual(['0', '30', '60 just']);
  });

  it('会动的那些照着时钟接着放：--t 是时钟对最长的一个来回取余', () => {
    const html = shizunoHaloHtml(H({ marks: 2 }), 'x', 7 * SHIZUNO_LOOP_MS + 4321);
    expect(html).toContain('--t:-4321ms');
    // 别的来回都是它的约数（见 shizunoHalo.css：火苗 1.2 秒和 0.8 秒、光芒明暗 4.8 秒、雾 9.6 秒）
    for (const ms of [800, 1200, 4800, 9600]) expect(SHIZUNO_LOOP_MS % ms).toBe(0);
  });
});
