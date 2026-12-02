import { describe, expect, it } from 'vitest';
import { HARVEST } from '../src/abilities/takami';
import { kindOf } from '../src/engine/tiles';
import { HARVEST_CUT, HARVEST_SHORT, HARVEST_STILL, type Span, harvestCues, harvestFruit, harvestRow, harvestTimes, spanT } from '../src/ui/harvestPlan';

const ids = (...kinds: number[]) => kinds.map((k, i) => k * 4 + (i % 4));
const len = (s: Span) => s[1] - s[0];

describe('涉谷尧深「收获时期」的演出（harvestPlan）', () => {
  it('时间表：桌面泛光、牌河里第一张亮一下陷进桌面、其余的一张张跟着陷、喝下去、盖上来、抽芽、树皮、枝叶长进来、树冠、手牌滑进来、摊牌、收场', () => {
    const t = harvestTimes(9);
    expect(t.full).toBe(true);
    expect(t.tint[0]).toBe(0);
    // 桌面快亮好了第一张才亮，亮完接着陷
    expect(t.glow[0]).toBeGreaterThan(t.tint[0]);
    expect(t.glow[0]).toBeLessThan(t.tint[1]);
    expect(t.sinks).toHaveLength(9);
    expect(t.sinks[0][0]).toBe(t.glow[1]);
    expect(len(t.sinks[0])).toBe(HARVEST_CUT.firstSink);
    // 其余的在第一张陷到一大半时开始，一张接一张，隔得一样久；最后一张陷完桌面才喝下去
    expect(t.sinks[1][0]).toBeGreaterThan(t.sinks[0][0]);
    expect(t.sinks[1][0]).toBeLessThan(t.sinks[0][1]);
    for (let i = 2; i < t.sinks.length; i++) {
      expect(len(t.sinks[i])).toBe(HARVEST_CUT.sink);
      expect(t.sinks[i][0] - t.sinks[i - 1][0]).toBeCloseTo(HARVEST_CUT.sinkGap, 6);
    }
    expect(t.swallow[0]).toBe(Math.max(...t.sinks.map((s) => s[1])));
    // 全屏那一层等牌都陷下去了才盖上来，盖严以前芽还没冒
    expect(t.cover[0]).toBeGreaterThan(t.swallow[0]);
    expect(t.cover[1]).toBeLessThanOrEqual(t.swallow[1]);
    expect(t.sprout[0]).toBeGreaterThan(t.cover[0]);
    expect(t.sprout[0]).toBeLessThanOrEqual(t.cover[1]);
    // 后面一个镜头接一个镜头，中间没有空档
    const tail = [t.sprout, t.wipe, t.grow, t.canopy, t.sweep, t.pose, t.reveal, t.out];
    for (let i = 1; i < tail.length; i++) expect(tail[i][0]).toBe(tail[i - 1][1]);
    for (const s of tail) expect(len(s)).toBeGreaterThan(0);
    // 葡萄在树冠那一段里熟
    expect(t.ripe).toBeGreaterThan(t.canopy[0]);
    expect(t.ripe).toBeLessThan(t.canopy[1]);
    expect(t.total).toBe(t.out[1]);
    // 摊着给大家看两秒以上
    expect(len(t.reveal)).toBeGreaterThanOrEqual(2000);
  });

  it('牌河里牌多：挤一挤，都在一秒半之内开始陷；牌多牌少整段差不到两秒半，最长不到十四秒', () => {
    const many = harvestTimes(24);
    expect(many.sinks).toHaveLength(24);
    const starts = many.sinks.slice(1).map((s) => s[0]);
    expect(starts[starts.length - 1] - starts[0]).toBeLessThanOrEqual(HARVEST_CUT.sinkSpread + 1e-6);
    for (let i = 1; i < starts.length; i++) expect(starts[i]).toBeGreaterThan(starts[i - 1]);
    expect(many.total).toBeLessThan(14000);
    expect(many.total - harvestTimes(1).total).toBeLessThan(2500);
    // 只有一张：亮一下、陷下去，陷完就喝
    const one = harvestTimes(1);
    expect(one.sinks).toHaveLength(1);
    expect(one.swallow[0]).toBe(one.sinks[0][1]);
    // 牌河是空的（第一张就被鸣走了）：桌面亮好了直接喝下去、盖上来
    const none = harvestTimes(0);
    expect(none.full).toBe(true);
    expect(none.sinks).toHaveLength(0);
    expect(len(none.glow)).toBe(0);
    expect(none.swallow[0]).toBe(none.tint[1]);
    expect(len(none.grow)).toBeGreaterThan(0);
  });

  it('从树冠起比上一版快 1.2 倍，没有转正那一段', () => {
    // 上一版：树冠 2000、滑进来 850、停 550、转正 600
    expect(HARVEST_CUT.canopy).toBeCloseTo(2000 / 1.2, -1);
    expect(HARVEST_CUT.sweep).toBeCloseTo(850 / 1.2, -1);
    expect(HARVEST_CUT.pose).toBeCloseTo(550 / 1.2, -1);
    const t = harvestTimes(6);
    expect(t.reveal[0]).toBe(t.pose[1]);
    expect('turn' in t).toBe(false);
  });

  it('发完牌才放的短的（连庄再收获）：不从牌河演起，牌桌泛一下光就盖上来，直接从树冠结果开始，整段不到完整的一半', () => {
    const full = harvestTimes(12);
    const short = harvestTimes(12, { short: true });
    expect(short.full).toBe(false);
    expect(short.sinks).toHaveLength(0);
    for (const s of [short.glow, short.swallow, short.sprout, short.wipe, short.grow]) expect(len(s)).toBe(0);
    expect(len(short.tint)).toBe(HARVEST_SHORT.tint);
    expect(short.cover[1]).toBe(short.tint[1]);
    expect(len(short.canopy)).toBe(HARVEST_SHORT.canopy);
    expect(short.canopy[0]).toBeLessThan(short.cover[1]);
    const tail = [short.canopy, short.sweep, short.pose, short.reveal, short.out];
    for (let i = 1; i < tail.length; i++) expect(tail[i][0]).toBe(tail[i - 1][1]);
    expect(short.total).toBeLessThan(full.total * 0.5);
    expect(len(short.reveal)).toBeGreaterThanOrEqual(2000);
    // 和牌河里有几张没关系
    expect(harvestTimes(0, { short: true }).total).toBe(short.total);
  });

  it('减少动态效果：盖上来以后只定住摊牌那一幕', () => {
    const t = harvestTimes(6, { still: true });
    expect(t.full).toBe(false);
    expect(t.sinks).toHaveLength(0);
    for (const s of [t.glow, t.swallow, t.sprout, t.wipe, t.grow, t.canopy, t.sweep, t.pose]) expect(len(s)).toBe(0);
    expect(len(t.reveal)).toBe(HARVEST_STILL.reveal);
    expect(t.reveal[0]).toBeLessThan(t.cover[1]);
    expect(t.total).toBe(t.reveal[1] + HARVEST_STILL.out);
    expect(harvestCues(t).map((c) => c.cue)).toEqual(['tint', 'reveal', 'out']);
  });

  it('音效跟着镜头走：第一张陷下去一下，其余的最多响六七下，后面一个镜头一下', () => {
    const cues = harvestCues(harvestTimes(3));
    expect(cues.map((c) => c.cue)).toEqual(['tint', 'first', 'sink', 'sink', 'swallow', 'sprout', 'wipe', 'grow', 'bloom', 'fruit', 'sweep', 'reveal', 'out']);
    for (let i = 1; i < cues.length; i++) expect(cues[i].at).toBeGreaterThanOrEqual(cues[i - 1].at);
    const many = harvestCues(harvestTimes(24)).filter((c) => c.cue === 'sink');
    expect(many.length).toBeGreaterThanOrEqual(5);
    expect(many.length).toBeLessThanOrEqual(7);
    expect(harvestCues(harvestTimes(0)).map((c) => c.cue)).toEqual(['tint', 'swallow', 'sprout', 'wipe', 'grow', 'bloom', 'fruit', 'sweep', 'reveal', 'out']);
    expect(harvestCues(harvestTimes(3, { short: true })).map((c) => c.cue)).toEqual(['tint', 'bloom', 'fruit', 'sweep', 'reveal', 'out']);
  });

  it('spanT：一段走了多少，两头夹住', () => {
    expect(spanT([100, 200], 50)).toBe(0);
    expect(spanT([100, 200], 150)).toBe(0.5);
    expect(spanT([100, 200], 900)).toBe(1);
    expect(spanT([100, 100], 99)).toBe(0);
    expect(spanT([100, 100], 100)).toBe(1);
  });

  it('收回来的牌：她手里种下的那几种，每种最多种下的张数，和 beforeDeal 收的一样多', () => {
    const 白 = 31;
    const 中 = 33;
    const 东 = 27;
    const hand = [...ids(白, 白, 白), 中 * 4, 中 * 4 + 1, 东 * 4, 0, 5, 9, 40, 44, 48, 100];
    // 白种了四次（手里只有三张）、中一次、东一次、九索没种
    const fruit = harvestFruit(hand, [白, 白, 中, 白, 东, 白]);
    expect(fruit.map(kindOf)).toEqual([东, 白, 白, 白, 中]);
    expect(fruit).toEqual([...fruit].sort((a, b) => a - b));
    // 一共最多 HARVEST.max 张
    const many = Array.from({ length: 34 }, (_, k) => k * 4);
    expect(harvestFruit(many, Array.from({ length: 20 }, (_, k) => k)).length).toBe(HARVEST.max);
    expect(harvestFruit(hand, [])).toEqual([]);
  });

  it('摊开的那一排：收回来的在最前面，一种牌挨在一起、收得多的排最前；后面是其余的牌，按牌排好，一张不少', () => {
    const 白 = 31;
    const 中 = 33;
    const 东 = 27;
    const 南 = 28;
    const hand = [0, 5, 9, 东 * 4, 南 * 4 + 1, 白 * 4, 白 * 4 + 1, 白 * 4 + 2, 中 * 4, 中 * 4 + 3, 40, 44, 100];
    const fruit = harvestFruit(hand, [白, 白, 白, 中, 中, 东, 南]);
    const row = harvestRow(hand, fruit);
    expect(row.map((r) => r.id).sort((a, b) => a - b)).toEqual([...hand].sort((a, b) => a - b));
    const first = row.filter((r) => r.fruit);
    expect(row.slice(0, first.length)).toEqual(first);
    expect(first.map((r) => kindOf(r.id))).toEqual([白, 白, 白, 中, 中, 南, 东]);
    const rest = row.slice(first.length).map((r) => r.id);
    expect(rest).toEqual([0, 5, 9, 40, 44, 100]);
    // 一张都没收回来（不会放演出，但也不出错）
    expect(harvestRow(hand, []).every((r) => !r.fruit)).toBe(true);
  });
});
