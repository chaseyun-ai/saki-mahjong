import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { KOMAKI_GODS, komakiGod } from '../src/abilities/komaki';
import { Game } from '../src/engine/game';
import { GOD_LOOK, GOD_MOTE, crestSvg, ropeSvg, tomoePath } from '../src/ui/komakiArt';
import { KM_KAGURA, KM_SHAKES, KM_TIME, KM_WAKE, type KmAnchor, komakiDecoHtml, kmCapFont, kmLayout, kmMotes } from '../src/ui/komakiFx';
import { KM_TEST_GODS } from '../src/ui/komakiTest';

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;
const ids = (html: string) => [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
const num = (v: string) => Number(v);

// 电脑上的 2.5D、2D 牌桌、手机横屏、手机竖屏
const STAGES = [
  { w: 1280, h: 720 },
  { w: 1040, h: 800 },
  { w: 844, h: 390 },
  { w: 390, h: 844 },
];

describe('神代小莳的神降：时间', () => {
  it('一段接一段：暗下去、亮光、注连绳、御币、挥、落、落地、缩成小纹、淡完', () => {
    const k = KM_TIME;
    const order = [0, k.light, k.rope, k.gohei, k.swing, k.drop, k.land, k.settle, k.out];
    for (let i = 1; i < order.length; i++) expect(order[i]).toBeGreaterThan(order[i - 1]);
    expect(k.veil).toBeLessThan(k.drop);
    // 御币挥两下（0.8 秒）挥完了神纹才开始落
    expect(k.swing + 0.8).toBeLessThanOrEqual(k.drop + 0.3);
  });

  it('神乐铃摇三下，都在降神开始之前；醒来那一段比降神短', () => {
    expect(KM_SHAKES).toHaveLength(3);
    expect(Math.max(...KM_SHAKES)).toBeLessThan(KM_KAGURA);
    expect(KM_WAKE).toBeLessThan(KM_TIME.out);
  });
});

describe('神代小莳的神降：神纹', () => {
  it('九位神都有颜色、落下来的小东西；能降下来的八位各一枚纹，天宇受卖命是神乐铃', () => {
    for (const g of KOMAKI_GODS) {
      expect(GOD_LOOK[g.id]).toBeTruthy();
      expect(GOD_MOTE[g.id]).toBeTruthy();
      const svg = crestSvg(g.id, 'u1');
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg).toContain('viewBox="-50 -50 100 100"');
    }
    expect(crestSvg('uzume', 'u1')).toContain('km-ribbon');
    expect(KM_TEST_GODS.map((g) => g.id)).not.toContain('uzume');
    expect(KM_TEST_GODS).toHaveLength(8);
  });

  it('八枚纹各不一样；同一页上两枚（降神那一层、头像框上的小纹）渐变的 id 不串', () => {
    const bodies = KM_TEST_GODS.map((g) => crestSvg(g.id, 'x').replace(/id="[^"]+"|url\(#[^)]+\)/g, ''));
    expect(new Set(bodies).size).toBe(8);
    for (const g of KOMAKI_GODS) {
      const a = ids(crestSvg(g.id, 'a1'));
      const b = ids(crestSvg(g.id, 'b2'));
      expect(a.length).toBeGreaterThan(0);
      expect(a.filter((x) => b.includes(x))).toEqual([]);
    }
  });

  it('三巴：尾尖在外圈上，内侧那道弧和头外切、和外圈内切', () => {
    const R = 40;
    const a = 13.5;
    const d = tomoePath(R, a, 104);
    const n = [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => num(m[0]));
    // M0,-R A R,R 0 0,1 tx,ty A ri,ri 0 0,0 qx,qy A a,a 0 1,1 0,-R Z
    const [, y0, , , , , , tx, ty, ri, , , , , qx, qy] = n;
    expect(y0).toBe(-R);
    expect(Math.hypot(tx, ty)).toBeCloseTo(R, 1);
    // 头心在 (0, -(R - a))，Q 在头的圆上
    expect(Math.hypot(qx, qy + (R - a))).toBeCloseTo(a, 1);
    // 内侧弧的圆心在原点到尾尖的线上，离原点 R - ri：到头心的距离 = ri + a
    const k = (R - ri) / R;
    expect(Math.hypot(tx * k, ty * k + (R - a))).toBeCloseTo(ri + a, 1);
  });

  it('头像框上的注连绳：正中挂小纹的那根少一条纸垂', () => {
    const count = (s: string) => (s.match(/class="km-shide/g) ?? []).length;
    expect(count(ropeSvg('r1'))).toBe(3);
    expect(count(ropeSvg('r1', false))).toBe(2);
  });
});

describe('神代小莳的神降：摆在哪', () => {
  const frame = (x: number, y: number, w = 128, h = 154): KmAnchor => ({ x, y, w, h, kind: 'frame' });

  it('字放在靠牌桌中间的那一边，竖着不出画面；神纹不超过画面短边的四成多', () => {
    for (const st of STAGES) {
      const right = kmLayout(frame(st.w - 90, 92), st);
      expect(right.right).toBe(false);
      expect(right.capX).toBeLessThan(st.w - 90);
      const left = kmLayout(frame(90, st.h - 90), st);
      expect(left.right).toBe(true);
      expect(left.capX).toBeGreaterThan(90);
      for (const L of [right, left]) {
        expect(L.capY).toBeGreaterThanOrEqual(46);
        expect(L.capY).toBeLessThanOrEqual(st.h - 46);
        expect(L.crest).toBeLessThanOrEqual(Math.min(st.w, st.h) * 0.42 + 0.01);
      }
    }
  });

  it('名牌上的小圆头像太小：照一个底来画；3D 的头顶离画面上沿太近，注连绳往下挪', () => {
    const plate = kmLayout({ x: 600, y: 40, w: 36, h: 36, kind: 'plate' }, STAGES[0]);
    expect(plate.p).toBe(72);
    const head = kmLayout({ x: 640, y: 40, w: 140, h: 140, kind: 'head' }, STAGES[0]);
    expect(head.ropeY).toBeGreaterThanOrEqual(head.p * 0.16 - 0.01);
    expect(head.p).toBeCloseTo(133, 0);
  });

  it('神名那一行放得下：五个字的「木花咲耶姬」在手机竖屏上缩小字号，不挤出画面；地方够的照她的大小', () => {
    const longest = Math.max(...KOMAKI_GODS.map((x) => [...x.name].length));
    expect(longest).toBe(5);
    for (const st of STAGES) {
      for (const a of [frame(st.w - 60, 80, 130, 160), frame(60, st.h - 80, 130, 160), frame(st.w - 90, 92)]) {
        const L = kmLayout(a, st);
        const fs = kmCapFont(L, longest);
        expect(fs).toBeGreaterThanOrEqual(16);
        expect(fs).toBeLessThanOrEqual(44);
        expect((longest * 1.04 + 0.3) * fs).toBeLessThanOrEqual(Math.max(L.capRoom, 16 * (longest * 1.04 + 0.3)) + 0.5);
      }
    }
    // 电脑屏幕右上角的头像框：地方够，字号照她的大小
    const wide = kmLayout(frame(1190, 86, 92, 116), STAGES[0]);
    expect(kmCapFont(wide, 5)).toBeCloseTo(Math.min(Math.max(wide.p * 0.34, 24), 44), 1);
  });

  it('神纹整枚留在画面里：3D 的头贴着画面上沿、两边时往里挪，字跟着神纹；头像框在画面里的不挪', () => {
    for (const st of STAGES) {
      for (const a of [
        { x: st.w / 2, y: 12, w: 140, h: 140, kind: 'head' as const },
        { x: 20, y: st.h * 0.3, w: 120, h: 120, kind: 'head' as const },
        { x: st.w - 15, y: st.h * 0.35, w: 120, h: 120, kind: 'head' as const },
      ]) {
        const L = kmLayout(a, st);
        expect(L.lx - L.crest / 2).toBeGreaterThanOrEqual(5.9);
        expect(L.lx + L.crest / 2).toBeLessThanOrEqual(st.w - 5.9);
        expect(L.ly - L.crest / 2).toBeGreaterThanOrEqual(5.9);
        expect(L.ly + L.crest / 2).toBeLessThanOrEqual(st.h - 5.9);
        // 从画面上沿外面落下来
        expect(L.ly - L.fall + L.crest / 2).toBeLessThanOrEqual(0);
        expect(Math.abs(L.capX - L.lx)).toBeCloseTo(L.crest * 0.62 + 10, 0);
      }
      const f = frame(st.w - 90, 100);
      const L = kmLayout(f, st);
      if (L.crest / 2 + 6 <= 100) expect(L.ly).toBe(100);
      if (L.crest / 2 + 6 <= 90) expect(L.lx).toBe(st.w - 90);
    }
  });

  it('落下来的小东西：同一个种子每次一样，往牌桌中间那边偏，都在神纹开始落以后', () => {
    const a = kmMotes(24, 7, 0.9);
    expect(kmMotes(24, 7, 0.9)).toEqual(a);
    expect(a).toHaveLength(24);
    const mean = (m: ReturnType<typeof kmMotes>) => m.reduce((s, x) => s + x.x, 0) / m.length;
    expect(mean(a)).toBeGreaterThan(mean(kmMotes(24, 7, -0.9)));
    for (const m of a) {
      expect(m.at).toBeGreaterThanOrEqual(KM_TIME.drop - 0.1);
      expect(m.y1).toBeGreaterThan(m.y0);
    }
  });
});

describe('神代小莳的神降：头像框上一直挂着的', () => {
  it('醒着、又不在醒来那一段：什么都不挂', () => {
    expect(komakiDecoHtml(null, { since: null, leaving: null, sealed: false, plate: false })).toBeNull();
  });

  it('附身：注连绳、小纹、暗下去的那一层；很久以前降的一出来就是挂好的样子，正在降的照降神的时间落下来', () => {
    const old = komakiDecoHtml('sakuya', { since: null, leaving: null, sealed: false, plate: false })!;
    expect(old.deco).toContain('km-rope');
    expect(old.deco).toContain('km-mark');
    expect(old.dim).toContain('km-dim');
    const ropeIn = (s: string) => Number(/--km-rope-in:(-?[\d.]+)s/.exec(s)![1]);
    expect(ropeIn(old.deco)).toBeLessThan(-30);
    const now = komakiDecoHtml('sakuya', { since: 0, leaving: null, sealed: false, plate: false })!;
    expect(ropeIn(now.deco)).toBeCloseTo(KM_TIME.rope, 3);
    const later = komakiDecoHtml('sakuya', { since: 1, leaving: null, sealed: false, plate: false })!;
    expect(ropeIn(later.deco)).toBeCloseTo(KM_TIME.rope - 1, 3);
  });

  it('醒来那一段：挂着离开的神，标成 leaving；被封住标成 sealed', () => {
    const w = komakiDecoHtml('inari', { since: null, leaving: 0.3, sealed: false, plate: true })!;
    expect(w.deco).toContain('leaving');
    expect(w.deco).toContain('plate');
    expect(w.dim).toContain('leaving');
    expect(komakiDecoHtml('take', { since: null, leaving: null, sealed: true, plate: false })!.deco).toContain('sealed');
  });
});

describe('神代小莳的神降：第一局补放', () => {
  it('第一局降神的事件在牌局建好时就已经发出去了（牌桌还没接上），留在 g.events 里能找到', () => {
    const players = ['komaki', 'mako', 'kirame', 'izumi'].map((id) => ({ name: id, ability: byId(id).ability }));
    const g = new Game({ seed: 11, format: 'south', players });
    const god = komakiGod(g, 0, 1)!;
    const name = KOMAKI_GODS.find((x) => x.id === god)!.name;
    const seen: string[] = [];
    g.onEvent((e) => e.type === 'ability' && seen.push(e.text));
    expect(seen).toEqual([]);
    expect(g.events.some((e) => e.type === 'ability' && e.ability === 'komaki' && e.text === name)).toBe(true);
  });
});
