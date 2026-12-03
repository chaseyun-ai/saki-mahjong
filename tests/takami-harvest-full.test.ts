import { describe, expect, it } from 'vitest';
import { HARVEST } from '../src/abilities/takami';
import { kindOf } from '../src/engine/tiles';
import { HARVEST_CUT, HARVEST_SHORT, HARVEST_STILL, type Span, harvestCues, harvestFruit, harvestRow, harvestTileLook, harvestTimes, spanT } from '../src/ui/harvestFullPlan';

const ids = (...kinds: number[]) => kinds.map((k, i) => k * 4 + (i % 4));
const len = (s: Span) => s[1] - s[0];

describe('涉谷尧深「收获时期」完整版的演出（harvestFullPlan）', () => {
  it('时间表：桌面泛光、牌河里其余的暗下去、第一张化成光、其余的一起变白消失、盖上来、抽芽、树皮、枝叶长进来、树冠、手牌滑进来、摊牌、收场', () => {
    const t = harvestTimes(9);
    expect(t.full).toBe(true);
    expect(t.river).toBe(9);
    expect(t.tint[0]).toBe(0);
    // 桌面快亮好了其余的才暗下去；暗好了第一张化成光；光快收了其余的才变白
    expect(t.dim[0]).toBeGreaterThan(t.tint[0]);
    expect(t.dim[0]).toBeLessThan(t.tint[1]);
    expect(len(t.dim)).toBe(HARVEST_CUT.dim);
    expect(t.beam[0]).toBe(t.dim[1]);
    expect(len(t.beam)).toBe(HARVEST_CUT.beam);
    expect(t.sow[0]).toBeGreaterThan(t.beam[0] + len(t.beam) / 2);
    expect(t.sow[0]).toBeLessThan(t.beam[1]);
    expect(len(t.sow)).toBe(HARVEST_CUT.sow);
    // 全屏那一层等其余的快没了才盖上来，盖严以前芽还没冒
    expect(t.cover[0]).toBeGreaterThan(t.sow[0] + len(t.sow) * 0.8);
    expect(t.cover[1]).toBeGreaterThan(t.sow[1]);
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

  it('牌河里牌多牌少一样长，不到十三秒；只有一张没有「其余的」那一段；牌河是空的直接盖上来', () => {
    const many = harvestTimes(24);
    expect(many.river).toBe(24);
    expect(many.total).toBe(harvestTimes(2).total);
    expect(many.total).toBeLessThan(13000);
    // 只有一张：化成光，光快收了就盖上来
    const one = harvestTimes(1);
    expect(len(one.beam)).toBe(HARVEST_CUT.beam);
    expect(len(one.sow)).toBe(0);
    expect(one.cover[0]).toBeGreaterThan(one.beam[0]);
    expect(one.cover[0]).toBeLessThan(one.beam[1]);
    expect(one.total).toBeLessThan(many.total);
    // 牌河是空的（第一张就被鸣走了）：桌面亮好了直接盖上来
    const none = harvestTimes(0);
    expect(none.full).toBe(true);
    expect(none.river).toBe(0);
    for (const s of [none.dim, none.beam, none.sow]) expect(len(s)).toBe(0);
    expect(none.cover[0]).toBe(none.tint[1]);
    expect(len(none.grow)).toBeGreaterThan(0);
  });

  it('牌河里的牌什么样：第一张亮着、变白、缩掉；其余的先暗下去，再一起变白，慢慢缩小、消失', () => {
    const t = harvestTimes(8);
    const mid = (s: Span, k: number) => s[0] + (s[1] - s[0]) * k;
    // 开演前都是原样
    for (const i of [0, 1, 7]) expect(harvestTileLook(t, i, 0)).toMatchObject({ dark: 0, white: 0, halo: 0, scale: 1, alpha: 1 });
    // 暗下去以后：第一张亮着不暗，其余的暗着、还没变白
    const dimmed = t.dim[1];
    expect(harvestTileLook(t, 0, dimmed).dark).toBe(0);
    expect(harvestTileLook(t, 0, dimmed).lit).toBeGreaterThan(0.4);
    expect(harvestTileLook(t, 3, dimmed)).toMatchObject({ lit: 0, white: 0, scale: 1, alpha: 1 });
    expect(harvestTileLook(t, 3, dimmed).dark).toBeGreaterThan(0.5);
    // 光冲起来：第一张先变白，很快就没了；其余的这时还暗着
    expect(harvestTileLook(t, 0, mid(t.beam, 0.14)).white).toBe(1);
    expect(harvestTileLook(t, 0, mid(t.beam, 0.4)).alpha).toBe(0);
    expect(harvestTileLook(t, 3, mid(t.beam, 0.4)).dark).toBeGreaterThan(0.5);
    // 其余的一起变（每一张都一样），先变白再慢慢缩小、变淡
    for (const k of [0.1, 0.3, 0.6, 0.9]) expect(harvestTileLook(t, 7, mid(t.sow, k))).toEqual(harvestTileLook(t, 1, mid(t.sow, k)));
    const early = harvestTileLook(t, 2, mid(t.sow, 0.2));
    expect(early.white).toBe(1);
    expect(early.dark).toBe(0);
    expect(early.alpha).toBe(1);
    expect(early.halo).toBe(1);
    const late = harvestTileLook(t, 2, mid(t.sow, 0.8));
    expect(late.alpha).toBeGreaterThan(0);
    expect(late.alpha).toBeLessThan(0.5);
    expect(late.scale).toBeLessThan(0.7);
    expect(harvestTileLook(t, 2, t.sow[1]).alpha).toBe(0);
    // 越往后越小、越淡
    let prev = harvestTileLook(t, 2, t.sow[0]);
    for (let k = 0.05; k <= 1; k += 0.05) {
      const now = harvestTileLook(t, 2, mid(t.sow, k));
      expect(now.alpha).toBeLessThanOrEqual(prev.alpha);
      expect(now.scale).toBeLessThanOrEqual(prev.scale);
      prev = now;
    }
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
    expect(short.river).toBe(0);
    for (const s of [short.dim, short.beam, short.sow, short.sprout, short.wipe, short.grow]) expect(len(s)).toBe(0);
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
    expect(t.river).toBe(0);
    for (const s of [t.dim, t.beam, t.sow, t.sprout, t.wipe, t.grow, t.canopy, t.sweep, t.pose]) expect(len(s)).toBe(0);
    expect(len(t.reveal)).toBe(HARVEST_STILL.reveal);
    expect(t.reveal[0]).toBeLessThan(t.cover[1]);
    expect(t.total).toBe(t.reveal[1] + HARVEST_STILL.out);
    expect(harvestCues(t).map((c) => c.cue)).toEqual(['tint', 'reveal', 'out']);
  });

  it('音效跟着镜头走：第一张化成光一下，其余的变白一下，后面一个镜头一下', () => {
    const cues = harvestCues(harvestTimes(3));
    expect(cues.map((c) => c.cue)).toEqual(['tint', 'beam', 'sow', 'sprout', 'wipe', 'grow', 'bloom', 'fruit', 'sweep', 'reveal', 'out']);
    for (let i = 1; i < cues.length; i++) expect(cues[i].at).toBeGreaterThanOrEqual(cues[i - 1].at);
    expect(harvestCues(harvestTimes(24)).map((c) => c.cue)).toEqual(cues.map((c) => c.cue));
    expect(harvestCues(harvestTimes(1)).map((c) => c.cue)).toEqual(['tint', 'beam', 'sprout', 'wipe', 'grow', 'bloom', 'fruit', 'sweep', 'reveal', 'out']);
    expect(harvestCues(harvestTimes(0)).map((c) => c.cue)).toEqual(['tint', 'sprout', 'wipe', 'grow', 'bloom', 'fruit', 'sweep', 'reveal', 'out']);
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
