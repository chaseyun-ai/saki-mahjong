import { describe, expect, it } from 'vitest';
import { HARVEST } from '../src/abilities/takami';
import { kindOf } from '../src/engine/tiles';
import { BUNCH_STEP_X, BUNCH_STEP_Y, BUNCH_TILE_W, HARVEST_BUNCH, HARVEST_STILL, bunchRows, bunchSlots, grapeLook, harvestCues, harvestFruit, harvestRng, harvestTimes, spanT } from '../src/ui/harvestPlan';

const ids = (...kinds: number[]) => kinds.map((k, i) => k * 4 + (i % 4));

describe('涉谷尧深「收获时期」的演出（harvestPlan）', () => {
  it('时间表：景淡进来、抽芽、冒青果、转熟、化成牌、停一下、一齐往下掉、落进手牌，一段压着一段，六秒上下', () => {
    const t = harvestTimes();
    expect(t.still).toBe(false);
    expect(t.open).toEqual([0, HARVEST_BUNCH.open]);
    // 景还没淡进来完就开始抽芽；果梗快长齐就冒青果……一段接一段，前一段没完下一段就开始
    const order = [t.open, t.sprout, t.berry, t.ripen, t.morph];
    for (let i = 1; i < order.length; i++) {
      expect(order[i][0]).toBeGreaterThan(order[i - 1][0]);
      expect(order[i][0]).toBeLessThanOrEqual(order[i - 1][1]);
    }
    expect(t.sprout[1] - t.sprout[0]).toBe(HARVEST_BUNCH.sprout);
    expect(t.morph[1] - t.morph[0]).toBe(HARVEST_BUNCH.morph);
    // 化完停一下，再掉；掉到一小半景开始淡，落到手牌时景已经淡完
    expect(t.hold[0]).toBe(t.morph[1]);
    expect(t.fall[0]).toBe(t.hold[1]);
    expect(t.out[0]).toBeGreaterThan(t.fall[0]);
    expect(t.out[1]).toBe(t.fall[1]);
    expect(t.land).toEqual([t.fall[1], t.fall[1] + HARVEST_BUNCH.land]);
    expect(t.total).toBe(t.land[1]);
    expect(t.total).toBeGreaterThan(5000);
    expect(t.total).toBeLessThan(7000);
  });

  it('减少动态效果：不长、不掉，淡进来定住一会儿再淡掉', () => {
    const t = harvestTimes({ still: true });
    expect(t.still).toBe(true);
    expect(t.hold).toEqual([HARVEST_STILL.open, HARVEST_STILL.open + HARVEST_STILL.hold]);
    expect(t.total).toBe(HARVEST_STILL.open + HARVEST_STILL.hold + HARVEST_STILL.out);
    const s = bunchSlots(5, harvestRng(3))[4];
    for (const ms of [0, 500, 2500]) expect(grapeLook(t, s, ms)).toEqual({ size: 1, ripe: 1, tile: 1, fall: 0 });
    expect(harvestCues(t).map((c) => c.cue)).toEqual(['tint', 'out']);
  });

  it('音效：一段一下，按时间排好', () => {
    const t = harvestTimes();
    const cues = harvestCues(t);
    expect(cues.map((c) => c.cue)).toEqual(['tint', 'sprout', 'bloom', 'fruit', 'reveal', 'sweep', 'out']);
    expect(cues.map((c) => c.at)).toEqual([...cues.map((c) => c.at)].sort((a, b) => a - b));
    expect(cues.find((c) => c.cue === 'sweep')!.at).toBe(t.fall[0]);
  });

  it('一串怎么排：一颗一张，上面宽、往下收；一行左右挨着不挤，上下两行不压着', () => {
    expect(bunchRows(0)).toEqual([]);
    expect(bunchRows(1)).toEqual([1]);
    expect(bunchRows(2)).toEqual([2]);
    expect(bunchRows(3)).toEqual([2, 1]);
    expect(bunchRows(13)).toEqual([4, 4, 3, 2]);
    for (let n = 1; n <= HARVEST.max; n++) {
      const rows = bunchRows(n);
      expect(rows.reduce((a, b) => a + b, 0)).toBe(n);
      // 往下只会窄，不会宽
      for (let j = 1; j < rows.length; j++) expect(rows[j]).toBeLessThanOrEqual(rows[j - 1]);
      const slots = bunchSlots(n, harvestRng(n));
      expect(slots.length).toBe(n);
      for (const s of slots) {
        expect(s.o).toBeGreaterThanOrEqual(0);
        expect(s.o).toBeLessThanOrEqual(1);
        expect(s.y).toBeGreaterThan(0.5); // 牌顶在串顶下面
      }
      // 同一行的牌不叠在一起（化成牌以后）
      for (const a of slots) for (const b of slots) if (a !== b && a.row === b.row) expect(Math.abs(a.x - b.x)).toBeGreaterThan(BUNCH_TILE_W);
    }
    expect(BUNCH_STEP_X).toBeGreaterThan(BUNCH_TILE_W);
    expect(BUNCH_STEP_Y).toBeGreaterThanOrEqual(1);
  });

  it('一颗葡萄：抽芽时还没有；上面的先冒、先熟、先化成牌；化完以后一齐往下掉', () => {
    const t = harvestTimes();
    const slots = bunchSlots(13, harvestRng(7));
    const top = slots.reduce((a, b) => (a.o < b.o ? a : b));
    const bottom = slots.reduce((a, b) => (a.o > b.o ? a : b));
    expect(grapeLook(t, top, t.sprout[0] + 100)).toEqual({ size: 0, ripe: 0, tile: 0, fall: 0 });
    // 冒青果那一段走到一半：上面的已经冒出来了，下面的还没有
    const mid = (t.berry[0] + t.berry[1]) / 2;
    expect(grapeLook(t, top, mid).size).toBeGreaterThan(0.1);
    expect(grapeLook(t, bottom, mid).size).toBeLessThan(grapeLook(t, top, mid).size);
    // 熟、化成牌也是上面的先
    const rm = (t.ripen[0] + t.ripen[1]) / 2;
    expect(grapeLook(t, top, rm).ripe).toBeGreaterThan(grapeLook(t, bottom, rm).ripe);
    const mm = (t.morph[0] + t.morph[1]) / 2;
    expect(grapeLook(t, top, mm).tile).toBeGreaterThan(grapeLook(t, bottom, mm).tile);
    // 停着的时候每一颗都长足、熟透、化成牌了，还没掉
    for (const s of slots) expect(grapeLook(t, s, t.hold[0] + 10)).toEqual({ size: 1, ripe: 1, tile: 1, fall: 0 });
    // 一齐往下掉：差不多同时开始、同时落到
    const f = slots.map((s) => grapeLook(t, s, t.fall[0] + 100).fall);
    expect(Math.max(...f) - Math.min(...f)).toBeLessThan(0.05);
    for (const s of slots) expect(grapeLook(t, s, t.fall[1]).fall).toBe(1);
    // 越掉越快（像真的往下落）
    const s = slots[0];
    const d1 = grapeLook(t, s, t.fall[0] + 300).fall - grapeLook(t, s, t.fall[0] + 200).fall;
    const d2 = grapeLook(t, s, t.fall[0] + 700).fall - grapeLook(t, s, t.fall[0] + 600).fall;
    expect(d2).toBeGreaterThan(d1);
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

});
