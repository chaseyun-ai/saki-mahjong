import { describe, expect, it } from 'vitest';
import { CHARACTERS, type AiStyle } from '../src/abilities/characters';
import { HIROKO_NOTES } from '../src/abilities/hiroko';
import { KEI, keiAbility, keiDealLuck, keiDrawLuck, keiShots, keiStopped, keiStreaker } from '../src/abilities/kei';
import { chooseAction } from '../src/ai/ai';
import { Game, type RoundResult } from '../src/engine/game';
import { shanten } from '../src/engine/shanten';
import { kindOf, parseKinds, toCounts, type TileId } from '../src/engine/tiles';
import { PLAYABLE_SCHOOLS, createBracket } from '../src/story/bracket';
import { TIER_ORDER } from '../src/team/team';
import { LOOKS } from '../src/ui3d/looks';
import { OTHERS, SCHOOLS, membersOf, pageOf, schoolOf } from '../src/ui/schools';
import { abilityLinesOf } from '../src/ui/voiceLines';

// 荒川憩（三箇牧）：选人页「其他」那一页的第一个人。能力「急救」：别家和牌攒针，攒的针让配牌、进张变顺，她一和就用掉
const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;
const newGame = (seed: number, ids: string[]) => new Game({ seed, format: 'south', players: ids.map((id) => ({ name: id, ability: byId(id).ability })) });
const sure = (style: AiStyle): AiStyle => ({ ...style, mistakeRate: 0 });
// 重新发一次牌（构造的时候已经发过一次，那时还没攒针）
const restart = (g: Game) => (g as unknown as { startRound(): void }).startRound();

// 一局的结果：wins 里写谁和的（只看 seat），流局写 []
const result = (wins: number[]): RoundResult =>
  ({ kind: wins.length ? 'win' : 'exhaustive', wins: wins.map((seat) => ({ seat, from: null })), tenpai: [false, false, false, false], deltas: [0, 0, 0, 0] }) as unknown as RoundResult;

// 憩坐 0 号位，照顺序结束几局（只调她的 onRoundEnd，不真打）。返回每局结束后攒了几针、出的能力字
function rounds(list: number[][]) {
  const g = newGame(1, ['kei', 'izumi', 'izumi', 'izumi']);
  const said: string[] = [];
  g.onEvent((e) => {
    if (e.type === 'ability' && e.ability === 'kei') said.push(e.text);
  });
  const shots: number[] = [];
  for (const wins of list) {
    g.abilityState = [{}, {}, {}, {}];
    keiAbility.onRoundEnd!(g, 0, result(wins));
    shots.push(keiShots(g, 0));
  }
  return { g, shots, said };
}

describe('选人页的「其他」', () => {
  it('和学校平级的一页，排在最后；现在只有荒川憩。她自己的学校照写三箇牧（北大阪）', () => {
    const last = SCHOOLS[SCHOOLS.length - 1];
    expect(last.name).toBe(OTHERS);
    expect(last.others).toBe(true);
    expect(SCHOOLS.filter((s) => s.others).length).toBe(1);
    expect(membersOf(OTHERS).map((c) => c.id)).toEqual(['kei']);
    const kei = byId('kei');
    expect(kei.school).toBe('三箇牧高中');
    expect(pageOf(kei)).toBe(OTHERS);
    expect(schoolOf(kei)).toMatchObject({ short: '三箇牧', region: '北大阪' });
    // 十三校的人照旧在自己学校那一页
    expect(pageOf(byId('toki'))).toBe('千里山女子');
    expect(schoolOf(byId('toki'))).toMatchObject({ short: '千里山', region: '北大阪' });
    // 还没登记的新学校：落到「其他」，写全名
    expect(pageOf({ school: '某某高中' })).toBe(OTHERS);
    expect(schoolOf({ school: '某某高中' })).toMatchObject({ short: '某某高中', region: '' });
  });

  it('「其他」不是一支队伍：全国大赛团体战报不了名，抽签照旧 16 校', () => {
    expect(PLAYABLE_SCHOOLS).not.toContain(OTHERS);
    expect(PLAYABLE_SCHOOLS.length).toBe(13);
    expect(() => createBracket(1, OTHERS)).toThrow();
    const b = createBracket(1, '清澄高中');
    expect(Object.keys(b.entrants)).not.toContain(OTHERS);
    expect(b.tables.flatMap((t) => t.schools).length).toBe(16);
  });
});

describe('荒川憩', () => {
  it('角色表、团体赛排位、模型、语音、资料本都登记了', () => {
    const c = byId('kei');
    expect(c.name).toBe('荒川憩');
    expect(c.cost).toBe(4);
    expect(c.ability?.id).toBe('kei');
    expect(c.ai.stopStreak).toBe(true);
    expect(TIER_ORDER).toContain('kei');
    expect(LOOKS.kei).toBeTruthy();
    expect(HIROKO_NOTES.kei).toBeTruthy();
    expect(abilityLinesOf('kei').map((l) => l.label)).toEqual(['急救', '一针']);
    expect(c.skillArts?.map((a) => a.name)).toEqual(['急救', '一针']);
  });

  it('别家每和一次攒一针；同一个人连着和多攒一针；最多 4 针；流局不攒也不用', () => {
    // 1 号和、2 号和（换了人）、流局、3 号和
    expect(rounds([[1], [2], [], [3]]).shots).toEqual([1, 2, 2, 3]);
    // 1 号连着和：第二局起每局攒两针，攒满 4 针
    expect(rounds([[1], [1], [1]]).shots).toEqual([1, 3, 4]);
    // 流局把连和断开：之后同一个人再和只攒一针
    expect(rounds([[1], [], [1]]).shots).toEqual([1, 1, 2]);
    // 一炮多响：两家各一针
    expect(rounds([[1, 2]]).shots).toEqual([2]);
  });

  it('她自己一和牌，针全部用掉；止住别人的连和（那人连着和了两局以上）出「一针」', () => {
    // 1 号和了一局就被她和掉：不算止住连和
    const once = rounds([[1], [0]]);
    expect(once.shots).toEqual([1, 0]);
    expect(once.said).toEqual([]);
    // 1 号连和两局，她和掉
    const stop = rounds([[1], [1], [0]]);
    expect(stop.shots).toEqual([1, 3, 0]);
    expect(stop.said).toEqual(['一针']);
    expect(keiStopped(stop.g, 0)).toBe(1);
    // 她自己连和：不攒针，也不算止住谁
    const mine = rounds([[0], [0]]);
    expect(mine.shots).toEqual([0, 0]);
    expect(mine.said).toEqual([]);
    expect(keiStreaker(mine.g, 0)).toBeNull();
  });

  it('攒的针：配牌、进张越来越顺；攒到 3 针起开局出「急救」、头像标出针数', () => {
    const g = newGame(1, ['kei', 'izumi', 'izumi', 'izumi']);
    expect(keiDealLuck(g, 0)).toBeCloseTo(KEI.base);
    expect(keiAbility.badge!(g, 0)).toBeNull();
    expect(keiAbility.powered!(g, 0)).toBe(false);
    (g.abilityGameState[0] as { shots: number }).shots = 3;
    expect(keiDealLuck(g, 0)).toBeCloseTo(KEI.base + 3 * KEI.deal);
    expect(keiDrawLuck(g, 0)).toBeCloseTo(KEI.base + 3 * KEI.draw);
    expect(keiAbility.badge!(g, 0)).toBe('针3');
    expect(keiAbility.powered!(g, 0)).toBe(true);
    expect(keiAbility.skill!(g, 0)?.meter).toEqual({ value: 3, max: KEI.max, label: '针' });
    const said: string[] = [];
    g.onEvent((e) => {
      if (e.type === 'ability' && e.ability === 'kei') said.push(e.text);
    });
    keiAbility.onRoundStart!(g, 0);
    expect(said).toEqual(['急救']);
  });

  it('攒满针的配牌比没攒针的好（同样的种子比起手向听）', () => {
    const deal = (shots: number) => {
      let sum = 0;
      for (let seed = 1; seed <= 300; seed++) {
        const g = newGame(seed, ['kei', 'izumi', 'izumi', 'izumi']);
        (g.abilityGameState[0] as { shots: number }).shots = shots;
        restart(g);
        sum += shanten(toCounts(g.players[0].hand.filter((t) => t !== g.players[0].drawn)), 0);
      }
      return sum / 300;
    };
    const none = deal(0);
    const full = deal(KEI.max);
    expect(full).toBeLessThan(none - 0.25);
  });
});

// ---------- 电脑：别人连和时抢和小牌 ----------

// 把这一家的手牌换成指定的牌：缺的从牌山、王牌、还没摆过牌的人手里换（不凭空造牌），张数要和现在的手牌一样
const fixed = new WeakMap<Game, Set<number>>();
function setHand(g: Game, seat: number, s: string): boolean {
  const want = parseKinds(s);
  const p = g.players[seat];
  expect(want.length).toBe(p.hand.length);
  const done = fixed.get(g) ?? new Set<number>();
  fixed.set(g, done);
  done.add(seat);
  const rest = [...p.hand];
  const keep: TileId[] = [];
  const need: number[] = [];
  for (const k of want) {
    const i = rest.findIndex((t) => kindOf(t) === k);
    if (i >= 0) keep.push(rest.splice(i, 1)[0]);
    else need.push(k);
  }
  const sources = [g.wall.live, g.wall.rinshan, g.wall.uraIndicators, ...g.players.filter((q) => !done.has(q.seat)).map((q) => q.hand)];
  for (const k of need) {
    const src = sources.find((a) => a.some((t) => kindOf(t) === k));
    if (!src) return false;
    const j = src.findIndex((t) => kindOf(t) === k);
    keep.push(src[j]);
    src[j] = rest.pop()!;
  }
  p.hand = keep;
  if (p.drawn !== null) p.drawn = keep[keep.length - 1];
  return true;
}

// 电脑打到轮到 seat 出牌（摸完牌）为止。这一局先结束了返回 false
function until(g: Game, ids: string[], seat: number): boolean {
  let n = 0;
  while (!(g.phase === 'turn' && g.turn === seat && g.players[seat].drawn !== null)) {
    if (g.phase === 'roundEnd' || g.phase === 'gameEnd' || ++n > 400) return false;
    const s = g.waitingSeats()[0];
    g.act(s, chooseAction(g, s, byId(ids[s]).ai));
  }
  return true;
}

// 座位 3 打出 tile，停在座位 0（憩）要不要鸣的时候。streak：座位 2 已经连和了两局
function offer(seed: number, mine: string, tile: string, streak: boolean): Game | null {
  const ids = ['kei', 'izumi', 'izumi', 'izumi'];
  const g = newGame(seed, ids);
  if (streak) Object.assign(g.abilityGameState[0], { last: 2, run: 2 });
  if (!until(g, ids, 3)) return null;
  if (!setHand(g, 0, mine)) return null;
  if (!setHand(g, 1, '1m4m7m1p4p7p1s4s7s1z2z3z4z')) return null;
  if (!setHand(g, 2, '2m5m8m2p5p8p2s5s8s5z6z7z9m')) return null;
  const p3 = g.players[3];
  const k = parseKinds(tile)[0];
  if (!p3.hand.map(kindOf).includes(k)) {
    const src = g.wall.live.findIndex((t) => kindOf(t) === k && t !== g.wall.live[0]);
    if (src < 0) return null;
    const out = p3.hand.findIndex((t) => t !== p3.drawn);
    [p3.hand[out], g.wall.live[src]] = [g.wall.live[src], p3.hand[out]];
  }
  const t = p3.hand.find((x) => kindOf(x) === k)!;
  const discard = g.legalActions(3).find((a) => a.type === 'discard' && !a.riichi && a.tile === t);
  if (!discard) return null;
  g.act(3, discard);
  if (g.phase !== 'calls' || !g.waitingSeats().includes(0)) return null;
  return g;
}

describe('电脑的荒川憩', () => {
  // 全是中张、三向听：吃 4m 向听少一，有断幺九
  const HAND = '35m2p5p8p3s6s8s2m6m7p4s7s';
  it('别人连和起来了：向听多也吃，抢和小牌止住他；没人连和时照一般人打', () => {
    let tried = 0;
    for (let seed = 1; seed <= 12 && tried < 3; seed++) {
      const hot = offer(seed, HAND, '4m', true);
      if (!hot) continue;
      expect(shanten(toCounts(hot.players[0].hand), 0), `种子 ${seed}`).toBeGreaterThan(2);
      tried++;
      expect(keiStreaker(hot, 0)?.seat).toBe(2);
      expect(chooseAction(hot, 0, sure(byId('kei').ai)).type, `种子 ${seed}`).toBe('chi');
      const calm = offer(seed, HAND, '4m', false);
      if (calm) expect(chooseAction(calm, 0, sure(byId('kei').ai)).type, `种子 ${seed}`).toBe('pass');
    }
    expect(tried).toBeGreaterThan(0);
  });
});
