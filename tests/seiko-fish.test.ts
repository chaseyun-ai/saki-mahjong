import { describe, expect, it, vi } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { Game, type RoundResult } from '../src/engine/game';
import type { Meld } from '../src/engine/score';
import { kindOf, parseKinds, type TileId } from '../src/engine/tiles';
import { SEIKO_CATCH_MS, SEIKO_SWAY_MS, seikoFishHtml } from '../src/ui/seikoFish';

// 亦野诚子的技能栏换成一幅画：一根竹竿垂下几根钓线，钓到的鱼挂在钩上

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;
const IDS = ['seiko', 'izumi', 'izumi', 'izumi'];

// 0 号位是玩家操作的诚子：发完牌，停在有人要出牌的时候
function newGame(seed = 5) {
  const g = new Game({ seed, format: 'south', players: IDS.map((id, i) => ({ name: id, ability: byId(id).ability, manual: i === 0 })) });
  while (g.phase === 'predeal' || g.phase === 'postdeal') g.deal();
  expect(g.phase).toBe('turn');
  return g;
}
const rigOf = (g: Game) => g.abilities[0]!.skill!(g, 0)!.hooks!;
// 从她手里拿三张（四张）当一组副露：只看这幅画跟着副露怎么变，不管牌对不对得上
function meld(g: Game, type: Meld['type']) {
  const p = g.players[0];
  const tiles = p.hand.splice(0, type === 'minkan' || type === 'ankan' || type === 'kakan' ? 4 : 3);
  p.melds.push({ type, tiles, calledTile: tiles[0], from: 1 });
}
// 把她的手牌换成指定的牌：缺的从牌山、别人手里换（不凭空造牌）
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
  const sources = [g.wall.live, ...g.players.slice(1).map((q) => q.hand)];
  for (const k of need) {
    const src = sources.find((a) => a.some((t) => kindOf(t) === k))!;
    const j = src.findIndex((t) => kindOf(t) === k);
    keep.push(src[j]);
    src[j] = rest.pop()!;
  }
  p.hand = keep;
  if (p.drawn !== null) p.drawn = keep[keep.length - 1];
}
const lines = (html: string) => [...html.matchAll(/<div class="sf-line ([^"]*)"/g)].map((m) => m[1]);

describe('亦野诚子：技能栏换成钓鱼的画', () => {
  it('skill() 带着这幅画要的数据：一次鸣牌一条鱼（碰、吃、杠各一种，暗杠不算），满三条必和', () => {
    const g = newGame();
    expect(rigOf(g)).toEqual({ fish: [], need: 3, state: 'fishing' });
    meld(g, 'pon');
    expect(rigOf(g)).toEqual({ fish: ['pon'], need: 3, state: 'fishing' });
    meld(g, 'ankan');
    expect(rigOf(g).fish).toEqual(['pon']);
    meld(g, 'chi');
    expect(rigOf(g).fish).toEqual(['pon', 'chi']);
    // 原来技能栏上的字、头像上的「鱼N」还在
    const b = g.abilities[0]!.skill!(g, 0)!;
    expect(b.note).toBe('钓到 2 条鱼，满 3 条必和');
    expect(b.meter).toEqual({ value: 2, max: 3 });
    expect(g.abilities[0]!.badge!(g, 0)).toBe('鱼2');
  });

  it('钓满三条：没听牌是 full，听了牌是 biting，她和了是 landed', () => {
    const g = newGame();
    const p = g.players[0];
    meld(g, 'pon');
    meld(g, 'minkan');
    meld(g, 'chi');
    // 三组副露以后手里留四张（没有刚摸的牌）：多的放回牌山，少的从牌山补
    p.drawn = null;
    while (p.hand.length < 4) p.hand.push(g.wall.live.pop()!);
    while (p.hand.length > 4) g.wall.live.push(p.hand.pop()!);
    setHand(g, '19m19p');
    expect(rigOf(g)).toEqual({ fish: ['pon', 'kan', 'chi'], need: 3, state: 'full' });
    setHand(g, '23m55p');
    expect(rigOf(g).state).toBe('biting');
    // 这一局打完了：别人和的、流局都不算她钓到第四条
    g.phase = 'roundEnd';
    g.roundResult = { kind: 'win', wins: [{ seat: 2, from: null }], tenpai: [], deltas: [] } as unknown as RoundResult;
    expect(rigOf(g).state).toBe('full');
    g.roundResult = { kind: 'win', wins: [{ seat: 0, from: null }], tenpai: [], deltas: [] } as unknown as RoundResult;
    expect(rigOf(g).state).toBe('landed');
  });

  it('画：至少三根线，钓到的挂鱼、没钓到的是空钩；钓满了多一枚金钩，和了金钩上挂着第四条鱼', () => {
    const t = 1_000_000;
    const empty = seikoFishHtml({ fish: [], need: 3, state: 'fishing' }, '钓到 0 条鱼，满 3 条必和', t);
    expect(lines(empty)).toEqual(['empty', 'empty', 'empty']);
    expect(empty).toContain('--slots:3');
    expect(empty).toContain('title="钓到 0 条鱼，满 3 条必和"');
    expect(empty).not.toContain('sf-fish');

    const two = seikoFishHtml({ fish: ['pon', 'chi'], need: 3, state: 'fishing' }, 'x', t + 10_000);
    expect(lines(two).map((c) => c.split(' ').slice(0, 2).join(' '))).toEqual(['hooked pon', 'hooked chi', 'empty']);
    expect((two.match(/class="sf-fish"/g) ?? []).length).toBe(2);
    expect(two).toContain('（真鲷、青花鱼）');

    const full = seikoFishHtml({ fish: ['pon', 'chi', 'kan'], need: 3, state: 'full' }, 'x', t + 20_000);
    expect(lines(full).at(-1)).toBe('gold full');
    expect(full).toContain('--slots:4');
    expect((full.match(/class="sf-fish"/g) ?? []).length).toBe(3);
    expect(lines(seikoFishHtml({ fish: ['pon', 'chi', 'kan'], need: 3, state: 'biting' }, 'x', t + 30_000)).at(-1)).toBe('gold biting');

    const landed = seikoFishHtml({ fish: ['pon', 'chi', 'kan'], need: 3, state: 'landed' }, 'x', t + 40_000);
    expect(lines(landed).at(-1)).toBe('gold landed');
    expect((landed.match(/class="sf-fish"/g) ?? []).length).toBe(4);
    expect(landed).toContain('id="sf-gold-g"');

    // 鸣了第四次：四条鱼四根线，再加金钩
    const four = seikoFishHtml({ fish: ['pon', 'chi', 'pon', 'chi'], need: 3, state: 'biting' }, 'x', t + 50_000);
    expect(lines(four).length).toBe(5);
    expect(four).toContain('--slots:5');
  });

  it('刚钓上来的那一条：多了一条鱼以后的 0.9 秒里带 just，重画时接着放；第一次画、鱼变少都不放', async () => {
    const t = 2_000_000;
    // 第一次画（刚打开页面、读了存档）：已经钓到两条也不放
    vi.resetModules();
    const fresh = await import('../src/ui/seikoFish');
    expect(fresh.seikoFishHtml({ fish: ['pon', 'chi'], need: 3, state: 'fishing' }, 'x', t)).not.toContain(' just');
    // 新的一局：鱼变少，不放
    expect(seikoFishHtml({ fish: [], need: 3, state: 'fishing' }, 'x', t)).not.toContain(' just');
    const a = seikoFishHtml({ fish: ['pon'], need: 3, state: 'fishing' }, 'x', t + 100);
    expect(lines(a)[0]).toBe('hooked pon just');
    expect(a).toContain('--ago:0ms');
    // 0.4 秒以后重画：同一条鱼接着放，从 0.4 秒的地方起
    const b = seikoFishHtml({ fish: ['pon'], need: 3, state: 'fishing' }, 'x', t + 500);
    expect(lines(b)[0]).toBe('hooked pon just');
    expect(b).toContain('--ago:-400ms');
    // 放完了
    expect(seikoFishHtml({ fish: ['pon'], need: 3, state: 'fishing' }, 'x', t + 100 + SEIKO_CATCH_MS)).not.toContain(' just');
    // 又钓到一条：只有新的那条放
    const c = seikoFishHtml({ fish: ['pon', 'chi'], need: 3, state: 'fishing' }, 'x', t + 5000);
    expect(lines(c)).toEqual(['hooked pon', 'hooked chi just', 'empty']);
  });

  it('会动的那些照着时钟接着放：--t 是时钟对一个来回取余', () => {
    const html = seikoFishHtml({ fish: ['pon'], need: 3, state: 'fishing' }, 'x', 3 * SEIKO_SWAY_MS + 1234);
    expect(html).toContain('--t:-1234ms');
    // 别的来回都是它的约数（见 seikoFish.css：滴水 1.8 秒、金钩往下扯 1.2 秒）
    for (const ms of [3600, 1800, 1200]) expect(SEIKO_SWAY_MS % ms).toBe(0);
  });
});
