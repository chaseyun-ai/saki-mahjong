import { describe, expect, it } from 'vitest';
import { HARVEST } from '../src/abilities/takami';
import { isRed, kindOf } from '../src/engine/tiles';
import { HARVEST_CUT, bunchRows, harvestBunches, harvestCues, harvestFruit, harvestTimes, pathFront, pathLength, plainTile, reachAt, spanT, vineLayout } from '../src/ui/harvestPlan';

const ids = (...kinds: number[]) => kinds.map((k, i) => k * 4 + (i % 4));

describe('涉谷尧深「收获时期」的演出（harvestPlan）', () => {
  it('时间表：桌布先染绿，第一张种子亮一下再慢慢溶，其余的一张接一张；之后抽芽、长大、开花、结果、摘、摊牌、收场', () => {
    const t = harvestTimes(7, { lead: 2600 });
    // 桌布在发牌动画的最后半秒开始染
    expect(t.tint[0]).toBe(2100);
    expect(t.seedsIn).toBeGreaterThanOrEqual(2600);
    expect(t.sinks).toHaveLength(7);
    expect(t.glow[1]).toBe(t.sinks[0][0]);
    // 第一张溶得最慢，其余隔一样久一张
    expect(t.sinks[0][1] - t.sinks[0][0]).toBeGreaterThan(t.sinks[1][1] - t.sinks[1][0]);
    for (let i = 2; i < 7; i++) expect(t.sinks[i][0] - t.sinks[i - 1][0]).toBe(HARVEST_CUT.sinkGap);
    expect(t.sinks[1][0]).toBeGreaterThan(t.sinks[0][0]);
    expect(t.swallow[0]).toBe(Math.max(...t.sinks.map((s) => s[1])));
    const order = [t.swallow[0], t.sprout[0], t.grow[0], t.bloom[0], t.fruit[0], t.ripe[0], t.pick[0], t.reveal[0], t.out[0], t.total];
    for (let i = 1; i < order.length; i++) expect(order[i]).toBeGreaterThan(order[i - 1]);
    // 开花在长完之前、结果在开完之前就接上
    expect(t.bloom[0]).toBeLessThan(t.grow[1]);
    expect(t.fruit[0]).toBeLessThan(t.bloom[1]);
    // 摊着给大家看的那一段最长；整段（不算等发牌）不到十四秒
    const spans = [t.sprout, t.grow, t.bloom, t.fruit, t.pick, t.reveal].map((s) => s[1] - s[0]);
    expect(Math.max(...spans)).toBe(t.reveal[1] - t.reveal[0]);
    expect(t.total - 2600).toBeLessThan(14000);
  });

  it('连庄再收获：不再溶一遍种子，藤长得快，整段短一半左右', () => {
    const full = harvestTimes(6, { lead: 0 });
    const short = harvestTimes(6, { lead: 0, short: true });
    expect(short.seedsIn).toBe(-1);
    expect(short.sinks).toHaveLength(0);
    expect(short.total).toBeLessThan(full.total * 0.6);
    expect(short.reveal[1] - short.reveal[0]).toBeGreaterThanOrEqual(2000);
    // 没有种子也是短的
    expect(harvestTimes(0).sinks).toHaveLength(0);
  });

  it('音效跟着走：先染绿，第一张、其余几张溶进去，喝下去，最后摊牌、收场', () => {
    const t = harvestTimes(3, { lead: 500 });
    const cues = harvestCues(t);
    expect(cues.map((c) => c.cue)).toEqual(['tint', 'first', 'sink', 'sink', 'swallow', 'sprout', 'grow', 'bloom', 'fruit', 'pick', 'reveal', 'out']);
    for (let i = 1; i < cues.length; i++) expect(cues[i].at).toBeGreaterThanOrEqual(cues[i - 1].at);
    expect(harvestCues(harvestTimes(3, { short: true })).some((c) => c.cue === 'first' || c.cue === 'swallow')).toBe(false);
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

  it('葡萄串：同一种牌挂一串，串多了把相邻的小串并起来，牌一张不少', () => {
    const fruit = ids(31, 31, 31, 33, 33, 27);
    expect(harvestBunches(fruit).map((b) => b.map(kindOf))).toEqual([[27], [31, 31, 31], [33, 33]]);
    const singles = ids(0, 2, 4, 6, 9, 11, 13, 15, 18, 20, 27, 31, 33);
    const b = harvestBunches(singles);
    expect(b.length).toBeLessThanOrEqual(5);
    expect(b.flat()).toEqual([...singles].sort((x, y) => x - y));
    expect(harvestBunches([])).toEqual([]);
    expect(bunchRows(1)).toEqual([1]);
    expect(bunchRows(3)).toEqual([2, 1]);
    expect(bunchRows(4)).toEqual([2, 2]);
    for (let n = 1; n <= 8; n++) expect(bunchRows(n).reduce((x, y) => x + y, 0)).toBe(n);
  });

  it('种子画成不是赤牌的那一张', () => {
    for (let k = 0; k < 34; k++) {
      expect(kindOf(plainTile(k))).toBe(k);
      expect(isRed(plainTile(k))).toBe(false);
    }
  });

  it('葡萄藤：从她的牌河长出来，架在画面上半截；每张收回来的牌都挂在串里，整串在画面里面；同一局每次都一样', () => {
    const bunches = harvestBunches(ids(31, 31, 31, 33, 33, 27, 28));
    for (const [w, h, root] of [
      [1280, 720, { x: 640, y: 450 }], // 3D，自己是尧深
      [1280, 720, { x: 640, y: 270 }], // 3D，对家
      [1280, 720, { x: 300, y: 380 }], // 3D，上家
      [1040, 800, { x: 520, y: 171 }], // 2D，对家（牌河在很上面）
      [844, 390, { x: 422, y: 260 }], // 手机横屏
      [390, 844, { x: 195, y: 560 }], // 手机竖屏
    ] as const) {
      const v = vineLayout(w, h, root, bunches, 5);
      expect(v).toEqual(vineLayout(w, h, root, bunches, 5));
      expect(v.paths[0].pts[0]).toEqual(root);
      expect(v.bunches.map((b) => b.tiles)).toEqual(bunches);
      for (const b of v.bunches) {
        expect(b.slots).toHaveLength(b.tiles.length);
        expect(b.box.x0).toBeGreaterThan(-w * 0.02);
        expect(b.box.x1).toBeLessThan(w * 1.02);
        expect(b.box.y1).toBeLessThan(h);
        expect(b.grapes.length).toBeGreaterThan(b.tiles.length * 2);
        // 挂葡萄的小梗在 paths 里，从挂的那一点长到串顶
        const twig = v.paths[b.twig];
        expect(twig.kind).toBe('twig');
        expect(twig.pts[0]).toEqual(b.hang);
        expect(twig.pts.at(-1)).toEqual(b.top);
      }
      expect(v.leaves.length).toBeGreaterThan(8);
      expect(v.tw).toBeGreaterThanOrEqual(14);
    }
  });

  it('藤先快后慢地长，reachAt 是 pathFront 反过来', () => {
    const v = vineLayout(1280, 720, { x: 640, y: 450 }, [[124]], 1);
    const p = v.paths[1];
    let last = -1;
    for (let g = 0; g <= 1.0001; g += 0.05) {
      const f = pathFront(p, g);
      expect(f).toBeGreaterThanOrEqual(last);
      last = f;
    }
    expect(pathFront(p, 0)).toBe(0);
    expect(pathFront(p, 1)).toBe(1);
    for (const frac of [0.1, 0.5, 0.9]) expect(pathFront(p, reachAt(p, frac))).toBeCloseTo(frac, 3);
    expect(pathLength(v.paths[0])).toBeGreaterThan(50);
  });
});
