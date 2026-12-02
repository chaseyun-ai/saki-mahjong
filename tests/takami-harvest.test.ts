import { describe, expect, it } from 'vitest';
import { HARVEST } from '../src/abilities/takami';
import { kindOf } from '../src/engine/tiles';
import { BUNCH_STEP_X, BUNCH_STEP_Y, BUNCH_TILE_W, BUNCH_TOP, GRAPE_R, HARVEST_BUNCH, HARVEST_STILL, bunchFill, bunchRows, bunchSlots, fallPos, fallTime, grapeLook, harvestCues, harvestFruit, harvestRng, harvestTimes, spanT } from '../src/ui/harvestPlan';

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
    // 化完停一下，再掉；刚掉下去景就开始淡，掉到一半多景已经淡完（看得到底下牌桌上的手牌）
    expect(t.hold[0]).toBe(t.morph[1]);
    expect(t.fall[0]).toBe(t.hold[1]);
    expect(t.out[0]).toBeGreaterThanOrEqual(t.fall[0]);
    expect(t.out[1]).toBeGreaterThan(t.out[0]);
    expect(t.out[1]).toBeLessThan(t.fall[1]);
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
    for (const ms of [0, 500, 2500]) expect(grapeLook(t, s, ms)).toEqual({ bud: 1, swell: 1, ripe: 1, tile: 1, shine: 0 });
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
        expect(s.lag).toBeGreaterThanOrEqual(0);
        expect(s.lag).toBeLessThanOrEqual(1);
        // 牌顶离串顶留出一截（果梗斜斜地垂下来）；葡萄挂在串顶下面
        expect(s.y - 0.5).toBeGreaterThan(0.6);
        expect(s.gy - GRAPE_R * s.gr).toBeGreaterThan(0.15);
      }
      // 同一行的牌不叠在一起（化成牌以后）
      for (const a of slots) for (const b of slots) if (a !== b && a.row === b.row) expect(Math.abs(a.x - b.x)).toBeGreaterThan(BUNCH_TILE_W);
      // 还是葡萄的时候挤在一起：比化成牌以后窄、短；挨着的两颗之间没有空（最近的那一颗贴着或压着一点）
      expect(Math.max(...slots.map((s) => Math.abs(s.gx)))).toBeLessThanOrEqual(Math.max(...slots.map((s) => Math.abs(s.x))) + 0.01);
      expect(Math.max(...slots.map((s) => s.gy))).toBeLessThan(Math.max(...slots.map((s) => s.y)));
      if (n > 1)
        for (const a of slots) {
          const gap = Math.min(...slots.filter((b) => b !== a).map((b) => Math.hypot(a.gx - b.gx, a.gy - b.gy) - GRAPE_R * (a.gr + b.gr)));
          expect(gap).toBeLessThan(0.05);
          expect(gap).toBeGreaterThan(-0.3);
        }
    }
    expect(BUNCH_STEP_X).toBeGreaterThan(BUNCH_TILE_W);
    expect(BUNCH_STEP_Y).toBeGreaterThanOrEqual(1);
    expect(BUNCH_TOP).toBeGreaterThan(1.1);
  });

  it('后面挤着的几颗：嵌在两行之间，不多；有两三颗没长成，转熟的时候掉了', () => {
    expect(bunchFill(bunchSlots(2, harvestRng(1)), harvestRng(2))).toEqual([]);
    for (const n of [3, 7, 13]) {
      const slots = bunchSlots(n, harvestRng(n));
      const fill = bunchFill(slots, harvestRng(n + 1));
      expect(fill.length).toBeGreaterThan(0);
      expect(fill.length).toBeLessThanOrEqual(Math.max(2, Math.round(n * 0.5)));
      const drops = fill.filter((f) => f.drop);
      expect(drops.length).toBeGreaterThanOrEqual(1);
      expect(drops.length).toBeLessThanOrEqual(3);
      for (const f of drops) {
        expect(f.at).toBeGreaterThan(0);
        expect(f.at).toBeLessThan(1);
      }
      const top = Math.min(...slots.map((s) => s.gy));
      const bottom = Math.max(...slots.map((s) => s.gy));
      const wide = Math.max(...slots.map((s) => Math.abs(s.gx)));
      for (const f of fill) {
        expect(f.gy).toBeGreaterThan(top - 0.1);
        expect(f.gy).toBeLessThan(bottom);
        expect(Math.abs(f.gx)).toBeLessThan(wide + 0.3);
      }
    }
    // 同一个种子每次都一样
    const s = bunchSlots(13, harvestRng(5));
    expect(bunchFill(s, harvestRng(9))).toEqual(bunchFill(s, harvestRng(9)));
  });

  it('一颗葡萄：抽芽时还没有；先冒花苞再鼓成果；上面的先冒、先鼓、先熟、先化成牌；停着的时候都化好了', () => {
    const t = harvestTimes();
    const slots = bunchSlots(13, harvestRng(7));
    const top = slots.reduce((a, b) => (a.o < b.o ? a : b));
    const bottom = slots.reduce((a, b) => (a.o > b.o ? a : b));
    expect(grapeLook(t, top, t.sprout[0] + 100)).toEqual({ bud: 0, swell: 0, ripe: 0, tile: 0, shine: 0 });
    // 冒花苞那一段走到三成：上面的花苞冒出来了，还没鼓；下面的还没冒
    const early = t.berry[0] + (t.berry[1] - t.berry[0]) * 0.3;
    expect(grapeLook(t, top, early).bud).toBeGreaterThan(0.3);
    expect(grapeLook(t, top, early).swell).toBe(0);
    expect(grapeLook(t, bottom, early).bud).toBeLessThan(grapeLook(t, top, early).bud);
    // 冒出来那一下稍稍鼓过头
    let peak = 0;
    for (let ms = t.berry[0]; ms < t.berry[1]; ms += 10) peak = Math.max(peak, grapeLook(t, top, ms).bud);
    expect(peak).toBeGreaterThan(1);
    // 花苞冒齐了才开始鼓，转熟那一段里长足；熟、化成牌也是上面的先
    const late = t.berry[1] - 10;
    expect(grapeLook(t, top, late).swell).toBeGreaterThan(0.05);
    expect(grapeLook(t, top, late).swell).toBeLessThan(0.5);
    const rm = (t.ripen[0] + t.ripen[1]) / 2;
    expect(grapeLook(t, top, rm).swell).toBeGreaterThan(grapeLook(t, bottom, rm).swell);
    expect(grapeLook(t, top, rm).ripe).toBeGreaterThan(grapeLook(t, bottom, rm).ripe);
    const mm = (t.morph[0] + t.morph[1]) / 2;
    expect(grapeLook(t, top, mm).tile).toBeGreaterThan(grapeLook(t, bottom, mm).tile);
    // 停着的时候每一颗都长足、熟透、化成牌了
    for (const s of slots) {
      const g = grapeLook(t, s, t.hold[0] + 10);
      expect([g.bud, g.swell, g.ripe, g.tile]).toEqual([1, 1, 1, 1]);
    }
    // 化成牌的那一下亮一闪：化好以后没多久就过去了
    let shone = 0;
    for (let ms = t.morph[0]; ms < t.fall[0]; ms += 10) shone = Math.max(shone, grapeLook(t, top, ms).shine);
    expect(shone).toBeGreaterThan(0.9);
    expect(grapeLook(t, top, t.fall[0]).shine).toBe(0);
  });

  it('往下掉：照重力越掉越快，正好落到那一张的位置；落点在上面的先往上抛', () => {
    const from = { x: 500, y: 300 };
    const to = { x: 420, y: 900 };
    const g = 0.002;
    const dur = fallTime(from, to, g, 300, 2000);
    // 往下掉的照重力从静止落下来算
    expect(dur).toBeCloseTo(Math.sqrt((2 * 600) / g), 5);
    expect(fallPos(from, to, g, dur, 0)).toEqual(from);
    const end = fallPos(from, to, g, dur, dur);
    expect(end.x).toBeCloseTo(to.x, 6);
    expect(end.y).toBeCloseTo(to.y, 6);
    // 竖着越掉越快：每一小段走的越来越长
    const ys = [0, 0.2, 0.4, 0.6, 0.8, 1].map((k) => fallPos(from, to, g, dur, dur * k).y);
    for (let i = 2; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThan(ys[i - 1] - ys[i - 2]);
    // 横着慢慢起步、慢慢停下
    const xs = [0, 0.1, 0.5, 0.9, 1].map((k) => fallPos(from, to, g, dur, dur * k).x);
    expect(Math.abs(xs[1] - xs[0])).toBeLessThan(Math.abs(xs[2] - xs[1]) / 4);
    expect(Math.abs(xs[4] - xs[3])).toBeLessThan(Math.abs(xs[2] - xs[1]) / 4);
    // 夹在 [min, max] 里
    expect(fallTime(from, { x: 500, y: 301 }, g, 300, 2000)).toBe(300);
    expect(fallTime(from, { x: 500, y: 99999 }, g, 300, 2000)).toBe(2000);
    // 落点在上面（她坐对家，手牌在画面上边）：先往上走，最后落到那里
    const up = { x: 520, y: 80 };
    const d2 = fallTime(from, up, g, 300, 800);
    expect(d2).toBe(800);
    expect(fallPos(from, up, g, d2, 100).y).toBeLessThan(from.y);
    expect(fallPos(from, up, g, d2, d2).y).toBeCloseTo(up.y, 6);
    // 落点在旁边：先往上抛一下再落进去，按横着走多远算多久
    const aside = { x: 1400, y: 320 };
    const d3 = fallTime(from, aside, g, 300, 2000);
    expect(d3).toBeGreaterThan(Math.sqrt((2 * 20) / g));
    expect(fallPos(from, aside, g, d3, d3 * 0.3).y).toBeLessThan(from.y);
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
