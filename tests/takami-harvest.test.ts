import { describe, expect, it } from 'vitest';
import { HARVEST } from '../src/abilities/takami';
import { isRed, kindOf } from '../src/engine/tiles';
import { HARVEST_STILL, type Span, branchAt, branchFront, branchLength, harvestCues, harvestFruit, harvestRow, harvestTimes, harvestTree, plainTile, spanT, treeCamera } from '../src/ui/harvestPlan';

const ids = (...kinds: number[]) => kinds.map((k, i) => k * 4 + (i % 4));
const len = (s: Span) => s[1] - s[0];

describe('涉谷尧深「收获时期」的演出（harvestPlan）', () => {
  it('时间表：桌面泛光、种子那一排、第一张化成光、其余的沉下去、抽芽、树皮、大树、树冠、手牌滑进来、转正、摊牌、收场', () => {
    const t = harvestTimes(7);
    expect(t.full).toBe(true);
    expect(t.tint[0]).toBe(0);
    // 全屏那一层在桌面亮起来的后一半才盖上来，盖严的时候种子那一排已经在了
    expect(t.cover[0]).toBeGreaterThan(t.tint[0]);
    expect(t.cover[1]).toBe(t.tint[1]);
    expect(t.row[0]).toBeLessThan(t.cover[1]);
    // 一个镜头接一个镜头，中间没有空档
    const chain = [t.row, t.beam, t.sow];
    for (let i = 1; i < chain.length; i++) expect(chain[i][0]).toBe(chain[i - 1][1]);
    const tail = [t.sprout, t.wipe, t.tree, t.canopy, t.sweep, t.pose, t.turn, t.reveal, t.out];
    for (let i = 1; i < tail.length; i++) expect(tail[i][0]).toBe(tail[i - 1][1]);
    for (const s of [...chain, ...tail]) expect(len(s)).toBeGreaterThan(0);
    // 种子还没沉完就抽芽
    expect(t.sprout[0]).toBeLessThan(t.sow[1]);
    expect(t.sprout[0]).toBeGreaterThan(t.sow[0]);
    // 葡萄在树冠那一段里熟
    expect(t.ripe).toBeGreaterThan(t.canopy[0]);
    expect(t.ripe).toBeLessThan(t.canopy[1]);
    expect(t.total).toBe(t.out[1]);
    // 摊着给大家看两秒以上；整段不到十六秒
    expect(len(t.reveal)).toBeGreaterThanOrEqual(2000);
    expect(t.total).toBeLessThan(16000);
    // 种了几张都一样长
    expect(harvestTimes(1).total).toBe(harvestTimes(12).total);
  });

  it('连庄再收获：不从种子演起，直接从树冠结果开始，整段短一半以上', () => {
    const full = harvestTimes(6);
    const short = harvestTimes(6, { short: true });
    expect(short.full).toBe(false);
    for (const s of [short.row, short.beam, short.sow, short.sprout, short.wipe, short.tree]) expect(len(s)).toBe(0);
    expect(len(short.canopy)).toBeGreaterThan(0);
    expect(short.canopy[0]).toBeLessThan(short.cover[1]);
    expect(short.total).toBeLessThan(full.total * 0.5);
    expect(len(short.reveal)).toBeGreaterThanOrEqual(2000);
    // 没有种子也是短的
    expect(harvestTimes(0).full).toBe(false);
    expect(harvestTimes(0).total).toBe(short.total);
  });

  it('减少动态效果：盖上来以后只定住摊牌那一幕', () => {
    const t = harvestTimes(6, { still: true });
    expect(t.full).toBe(false);
    for (const s of [t.row, t.beam, t.sow, t.sprout, t.wipe, t.tree, t.canopy, t.sweep, t.pose, t.turn]) expect(len(s)).toBe(0);
    expect(len(t.reveal)).toBe(HARVEST_STILL.reveal);
    expect(t.reveal[0]).toBeLessThan(t.cover[1]);
    expect(t.total).toBe(t.reveal[1] + HARVEST_STILL.out);
    expect(harvestCues(t).map((c) => c.cue)).toEqual(['tint', 'reveal', 'out']);
  });

  it('音效跟着镜头走，一个镜头一下', () => {
    const cues = harvestCues(harvestTimes(3));
    expect(cues.map((c) => c.cue)).toEqual(['tint', 'beam', 'sow', 'sprout', 'wipe', 'tree', 'bloom', 'fruit', 'sweep', 'reveal', 'out']);
    for (let i = 1; i < cues.length; i++) expect(cues[i].at).toBeGreaterThan(cues[i - 1].at);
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

  it('种子画成不是赤牌的那一张', () => {
    for (let k = 0; k < 34; k++) {
      expect(kindOf(plainTile(k))).toBe(k);
      expect(isRed(plainTile(k))).toBe(false);
    }
  });

  it('大树：同一局每次都一样；树干和四根大枝一开始就在，分枝都长在母枝上，从根到梢一根根冒出来，演完都长齐', () => {
    const tree = harvestTree(12);
    expect(tree).toEqual(harvestTree(12));
    expect(harvestTree(13).branches[5].pts).not.toEqual(tree.branches[5].pts);
    const trunk = tree.branches[0];
    expect(trunk.depth).toBe(0);
    expect(trunk.parent).toBe(-1);
    expect(trunk.pts[0]).toEqual({ x: 0, y: 0 });
    // 往上长（−y）
    expect(trunk.pts[trunk.pts.length - 1].y).toBeLessThan(-4);
    const limbs = tree.branches.filter((b) => b.depth === 1);
    expect(limbs).toHaveLength(4);
    for (const b of [trunk, ...limbs]) expect(branchFront(b, 0)).toBe(1);
    tree.branches.forEach((b, i) => {
      expect(b.pts.length).toBe(b.acc.length);
      expect(b.w1).toBeLessThan(b.w0);
      expect(branchFront(b, 1)).toBe(1);
      if (i === 0) return;
      const parent = tree.branches[b.parent];
      expect(b.parent).toBeLessThan(i);
      expect(b.depth).toBe(parent.depth + 1);
      expect(b.w0).toBeLessThanOrEqual(parent.w0);
      // 根在母枝上
      let near = Infinity;
      const total = branchLength(parent);
      for (let s = 0; s <= total; s += total / 400) {
        const p = branchAt(parent, s);
        near = Math.min(near, Math.hypot(p.x - b.pts[0].x, p.y - b.pts[0].y));
      }
      expect(near).toBeLessThan(0.05);
      if (b.depth >= 2) {
        expect(b.from).toBeGreaterThanOrEqual(0);
        expect(branchFront(b, b.from)).toBe(0);
        // 母枝长到那里以后才冒出来
        if (parent.depth >= 2) expect(b.from).toBeGreaterThanOrEqual(parent.from - 0.011);
      }
    });
    expect(tree.branches.some((b) => b.depth === 5)).toBe(true);
    // 叶子长在细枝上，演到最后都展开了
    expect(tree.leaves.length).toBeGreaterThan(60);
    for (const lf of tree.leaves) {
      expect(lf.at).toBeGreaterThan(0);
      expect(lf.at).toBeLessThan(0.9);
      expect(lf.x).toBeGreaterThanOrEqual(tree.box.x0);
      expect(lf.x).toBeLessThanOrEqual(tree.box.x1);
      expect(lf.y).toBeGreaterThanOrEqual(tree.box.y0);
      expect(lf.y).toBeLessThanOrEqual(tree.box.y1);
    }
  });

  it('枝先快后慢地长；branchAt 两头是枝的根和梢', () => {
    const b = harvestTree(5).branches.find((x) => x.depth === 3)!;
    let last = -1;
    for (let k = 0; k <= 1.0001; k += 0.02) {
      const f = branchFront(b, k);
      expect(f).toBeGreaterThanOrEqual(last);
      last = f;
    }
    expect(branchFront(b, b.from + b.dur)).toBe(1);
    // 走到一半时间已经长过一半
    expect(branchFront(b, b.from + b.dur / 2)).toBeCloseTo(0.75, 6);
    const total = branchLength(b);
    expect(total).toBeGreaterThan(0.5);
    expect(branchAt(b, 0)).toMatchObject(b.pts[0]);
    const tip = branchAt(b, total + 5);
    expect(tip.x).toBeCloseTo(b.pts[b.pts.length - 1].x, 6);
    expect(tip.y).toBeCloseTo(b.pts[b.pts.length - 1].y, 6);
  });

  it('镜头：一开始贴着树干、斜着，先快后慢地往后拉、转正，最后看得到整个树冠', () => {
    const tree = harvestTree(7);
    const c0 = treeCamera(0);
    const c1 = treeCamera(1);
    expect(c0.span).toBeLessThan(tree.branches[0].w0);
    expect(Math.abs(c1.rot)).toBeLessThan(0.1);
    expect(Math.abs(c0.rot)).toBeGreaterThan(0.4);
    let last = c0;
    for (let k = 0.05; k <= 1.0001; k += 0.05) {
      const c = treeCamera(k);
      expect(c.span).toBeGreaterThan(last.span);
      expect(c.rot).toBeLessThanOrEqual(last.rot);
      last = c;
    }
    // 前一半时间拉过了一大半
    expect(Math.log(treeCamera(0.5).span / c0.span)).toBeGreaterThan(Math.log(c1.span / c0.span) * 0.7);
    // 最后画面长的那一边装得下大半个树冠
    expect(c1.span).toBeGreaterThan((tree.box.x1 - tree.box.x0) * 0.6);
    expect(treeCamera(-1)).toEqual(c0);
    expect(treeCamera(2)).toEqual(c1);
  });
});
