import { describe, expect, it } from 'vitest';
import { DEFAULT_TUNE, HALF_AT, type EyeBox, type Pixels, blinkFrame, guessEyes, lashTaper, lidEdge, lidShape, outerSides } from '../src/assets/blinkGen';

// 做眨眼（src/assets/blinkGen.ts）：从一张睁眼的头像和两个眼睛框，算出闭眼、半闭眼那两层

type RGB = [number, number, number];
const SKIN: RGB = [246, 222, 206];
const HAIR: RGB = [240, 214, 104];
const LASH: RGB = [44, 26, 26];
const IRIS: RGB = [58, 118, 204];
const W = 240;
const H = 200;
const EYES: EyeBox[] = [
  { x: 40, y: 80, w: 60, h: 40 },
  { x: 140, y: 80, w: 60, h: 40 },
];

// 画一张小脸：肤色的底，上面一截金色头发，两只眼睛（上睫毛一道黑、眼白、蓝瞳孔）。
// strand：刘海齐着眉毛，还垂一绺下来压在左眼上
function face(strand = false): Pixels {
  const bangs = strand ? 72 : 56;
  const data = new Uint8ClampedArray(W * H * 4);
  const put = (x: number, y: number, c: RGB) => data.set([...c, 255], (y * W + x) * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(x, y, y < bangs ? HAIR : SKIN);
  for (const e of EYES) {
    const cx = e.x + e.w / 2;
    const cy = e.y + e.h / 2;
    for (let y = e.y; y < e.y + e.h; y++) {
      for (let x = e.x; x < e.x + e.w; x++) {
        const u = (x - cx) / (e.w / 2);
        const v = (y - cy) / (e.h / 2);
        if (u * u + v * v > 1) continue;
        put(x, y, v < -0.62 ? LASH : Math.hypot(x - cx, y - cy) < 11 ? IRIS : [255, 255, 255]);
      }
    }
  }
  if (strand) for (let y = bangs; y < 104; y++) for (let x = 60; x < 69; x++) put(x, y, HAIR);
  return { data, width: W, height: H };
}

const px = (p: Pixels, x: number, y: number): [number, number, number, number] => {
  const i = (y * p.width + x) * 4;
  return [p.data[i], p.data[i + 1], p.data[i + 2], p.data[i + 3]];
};
const far = (a: ArrayLike<number>, b: ArrayLike<number>): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('做眨眼：眼皮的形状', () => {
  it('两头落在眼角上不动；越闭中间越低，睁着时不盖住眼睛', () => {
    const { corner, bow } = lidShape(DEFAULT_TUNE);
    for (const p of [0, 0.3, HALF_AT, 1]) {
      expect(lidEdge(0, p, DEFAULT_TUNE)).toBeCloseTo(corner);
      expect(lidEdge(1, p, DEFAULT_TUNE)).toBeCloseTo(corner);
    }
    expect(lidEdge(0.5, 0, DEFAULT_TUNE)).toBeLessThan(0);
    expect(lidEdge(0.5, 1, DEFAULT_TUNE)).toBeCloseTo(corner + bow);
    let last = -Infinity;
    for (let p = 0; p <= 1.001; p += 0.1) {
      const y = lidEdge(0.5, p, DEFAULT_TUNE);
      expect(y).toBeGreaterThan(last);
      last = y;
    }
  });

  it('拉条：眼线高低挪眼角，弧度往上往下弯，都不会跑出框', () => {
    expect(lidShape({ ...DEFAULT_TUNE, line: 1 }).corner).toBeGreaterThan(lidShape(DEFAULT_TUNE).corner);
    expect(lidShape({ ...DEFAULT_TUNE, line: -1 }).corner).toBeLessThan(lidShape(DEFAULT_TUNE).corner);
    expect(lidShape({ ...DEFAULT_TUNE, bow: -1 }).bow).toBeLessThan(0);
    for (const line of [-1, 0, 1]) {
      for (const bow of [-1, 0, 1]) {
        const s = lidShape({ line, bow, thick: 0 });
        expect(s.corner).toBeGreaterThan(0);
        expect(s.corner + s.bow).toBeLessThanOrEqual(1.02 + 1e-9);
      }
    }
  });

  it('眼线内眼角细、中间靠外最粗', () => {
    expect(lashTaper(0)).toBeLessThan(lashTaper(0.6));
    expect(lashTaper(1)).toBeLessThan(lashTaper(0.6));
  });

  it('外眼角在哪边：左边那只在左、右边那只在右；只有一只看它在脸的哪一半', () => {
    expect(outerSides(EYES, W)).toEqual([-1, 1]);
    expect(outerSides([EYES[1], EYES[0]], W)).toEqual([1, -1]);
    expect(outerSides([EYES[1]], W)).toEqual([1]);
  });

  it('一开始的两个框：左右对称，都在图里', () => {
    const [a, b] = guessEyes(600, 800);
    expect(a.x + a.w / 2 + (b.x + b.w / 2)).toBeCloseTo(600);
    expect(a.y).toBe(b.y);
    for (const e of [a, b]) {
      expect(e.x).toBeGreaterThan(0);
      expect(e.x + e.w).toBeLessThan(600);
      expect(e.y).toBeGreaterThan(0);
      expect(e.y + e.h).toBeLessThan(800);
    }
  });
});

describe('做眨眼：闭眼、半闭眼两层', () => {
  it('和头像一样大，只有眼睛那里有东西，不改原图', () => {
    const src = face();
    const before = src.data.slice();
    const shut = blinkFrame(src, EYES, 1);
    expect([shut.width, shut.height, shut.data.length]).toEqual([W, H, W * H * 4]);
    expect(src.data).toEqual(before);
    // 离眼睛远的地方（额头、两眼之间、脸颊、下巴）全透明
    for (const [x, y] of [[5, 5], [120, 100], [70, 30], [70, 180], [230, 100]]) expect(px(shut, x, y)[3]).toBe(0);
  });

  it('闭眼：瞳孔、眼白盖成肤色，下面有一道深色的眼线', () => {
    const shut = blinkFrame(face(), EYES, 1);
    for (const e of EYES) {
      const cx = e.x + e.w / 2;
      // 框里靠上的地方（原来是眼白、瞳孔）：不透明、肤色
      for (const [dx, dy] of [[0, 14], [-12, 16], [12, 16], [0, 8]]) {
        const p = px(shut, cx + dx, e.y + dy);
        expect(p[3]).toBeGreaterThan(240);
        expect(far(p, SKIN)).toBeLessThan(30);
      }
      // 中间那一列往下找：有一段比皮肤深得多的线，颜色是从上睫毛取的
      let darkest = 0;
      for (let y = e.y + 20; y < e.y + e.h + 4; y++) {
        const p = px(shut, cx, y);
        if (p[3] > 200) darkest = Math.max(darkest, far(p, SKIN));
      }
      expect(darkest).toBeGreaterThan(150);
    }
  });

  it('半闭：上半盖住，下半还露着眼睛', () => {
    const half = blinkFrame(face(), EYES, HALF_AT);
    for (const e of EYES) {
      const cx = e.x + e.w / 2;
      const up = px(half, cx, e.y + 6);
      expect(up[3]).toBeGreaterThan(240);
      expect(far(up, SKIN)).toBeLessThan(30);
      // 框的下半（瞳孔下半、下眼白）什么都没盖
      for (const dy of [30, 34]) expect(px(half, cx, e.y + dy)[3]).toBe(0);
    }
  });

  it('压在眼睛上的那绺刘海留着，不被眼皮盖掉', () => {
    const shut = blinkFrame(face(true), EYES, 1);
    // 刘海中间那几列：框里框外都不盖
    for (const y of [76, 84, 92, 98]) expect(px(shut, 64, y)[3]).toBeLessThan(40);
    // 旁边没有刘海的地方照常盖住
    expect(px(shut, 84, 92)[3]).toBeGreaterThan(240);
    // 没有那绺刘海时，同一个地方是盖住的
    expect(px(blinkFrame(face(), EYES, 1), 64, 92)[3]).toBeGreaterThan(240);
  });

  it('只框一只眼睛：只有那一只有东西', () => {
    const shut = blinkFrame(face(), [EYES[1]], 1);
    expect(px(shut, 70, 94)[3]).toBe(0);
    expect(px(shut, 170, 94)[3]).toBeGreaterThan(240);
  });
});
