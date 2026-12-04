import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { NELLY_FIRE, NELLY_WAVE, nellyCurve, nellyFire } from '../src/abilities/nelly';
import { Game } from '../src/engine/game';
import { FLAME_TONES, Flame, drawEyeFires, drawFlameOnEye, fireSpot } from '../src/ui/eyeFlame';
import { eyeLookOf } from '../src/ui/eyeLooks';
import { NELLY_FIRE_SHOW, fireFlares, fireView } from '../src/ui/nellyFire';
import { FIRE_MODES, fireTestNote } from '../src/ui/nellyFireTest';
import { eyesFromShut, eyesInPx, eyesOf } from '../src/ui/portraitFire';
import { setSkinLayer } from '../src/ui3d/looks';
import { eyesFromPx } from '../src/assets/slots';

// 涅莉眼中的火：这一局的运势换成多大的火（abilities/nelly.ts 的 nellyFire）、画面上给谁看成什么样（ui/nellyFire.ts）、
// 头像框照闭眼图找眼睛（ui/portraitFire.ts）、火本身灭了会冒烟、烟散了才算完（ui/eyeFlame.ts）

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;

// 涅莉坐 0 号位（玩家的，曲线不会被电脑调），东一局的运势是 luck；purple：东一局叠成紫峰
function nellyGame(luck: number, purple = false): Game {
  const g = new Game({ seed: 7, format: 'south', firstDealer: 1, players: ['nelly', 'izumi', 'tomoki', 'hajime'].map((id, i) => ({ name: id, ability: byId(id).ability, manual: i === 0 })) });
  const c = nellyCurve(g, 0);
  c.luck = c.luck.map((v, i) => (i === 0 ? luck : v));
  if (purple) {
    c.luck[0] = NELLY_WAVE.top;
    c.purple = 0;
  }
  g.deal();
  return g;
}

afterEach(() => {
  NELLY_FIRE_SHOW.others = 'plain';
  vi.restoreAllMocks();
});

describe('涅莉眼中的火：运势换成火', () => {
  it('第一局发牌前没有火可说（照上一刻的留着）', () => {
    const g = new Game({ seed: 7, format: 'south', players: ['nelly', 'izumi', 'tomoki', 'hajime'].map((id, i) => ({ name: id, ability: byId(id).ability, manual: i === 0 })) });
    expect(nellyFire(g, 0)).toBeNull();
  });

  it('零线以下没有火；零线以上越高火越大，到红线下面是 high', () => {
    expect(nellyFire(nellyGame(-0.4), 0)).toEqual({ level: 0, big: false, purple: false });
    const small = nellyFire(nellyGame(0.2), 0)!;
    const more = nellyFire(nellyGame(0.7), 0)!;
    expect(small.level).toBeGreaterThan(NELLY_FIRE.low - 1e-9);
    expect(more.level).toBeGreaterThan(small.level);
    expect(more.level).toBeLessThan(NELLY_FIRE.high);
    expect(nellyFire(nellyGame(0.99), 0)!.level).toBeCloseTo(NELLY_FIRE.low + (NELLY_FIRE.high - NELLY_FIRE.low) * 0.99, 6);
    expect(small.big || more.big).toBe(false);
  });

  it('正红那一局是大火；紫峰那一局是紫色的大火', () => {
    expect(nellyFire(nellyGame(1.3), 0)).toEqual({ level: NELLY_FIRE.big, big: true, purple: false });
    expect(nellyFire(nellyGame(0, true), 0)).toEqual({ level: NELLY_FIRE.big, big: true, purple: true });
  });

  it('能力被封住火就灭', () => {
    const g = nellyGame(1.3);
    vi.spyOn(g, 'isSealed').mockReturnValue(true);
    expect(nellyFire(g, 0)).toEqual({ level: 0, big: false, purple: false });
  });
});

describe('涅莉眼中的火：画面上给谁看成什么样', () => {
  it('自己的涅莉：正红是红色的窜火，紫峰是紫色的窜火，平常是白色的瞳火', () => {
    expect(fireView(nellyGame(1.3), 0, true)).toEqual({ level: NELLY_FIRE.big, style: 'rise', palette: 'red' });
    expect(fireView(nellyGame(0, true), 0, true)).toEqual({ level: NELLY_FIRE.big, style: 'rise', palette: 'purple' });
    expect(fireView(nellyGame(0.5), 0, true)).toMatchObject({ style: 'pupil', palette: 'white' });
  });

  it('别人的涅莉（默认）：正红、紫峰也只是运势好的那么大的瞳火，看不出押了没有', () => {
    const red = fireView(nellyGame(1.3), 0, false);
    const purple = fireView(nellyGame(0, true), 0, false);
    const good = fireView(nellyGame(0.99), 0, false)!;
    expect(red).toEqual({ level: NELLY_FIRE.high, style: 'pupil', palette: 'white' });
    expect(purple).toEqual(red);
    expect(good.level).toBeLessThanOrEqual(red!.level);
  });

  it('别人的涅莉换成 full 就和自己看到的一样，none 就没有火', () => {
    NELLY_FIRE_SHOW.others = 'full';
    expect(fireView(nellyGame(1.3), 0, false)).toEqual({ level: NELLY_FIRE.big, style: 'rise', palette: 'red' });
    NELLY_FIRE_SHOW.others = 'none';
    expect(fireView(nellyGame(1.3), 0, false)).toBeUndefined();
  });

  it('不是涅莉的座位没有火；局与局之间是 null', () => {
    const g = nellyGame(0.5);
    for (const s of [1, 2, 3]) expect(fireView(g, s, s === 0)).toBeUndefined();
    // 玩家的涅莉第一局发牌前要先调曲线：这时候还停在发牌前
    const before = new Game({ seed: 7, format: 'south', players: ['nelly', 'izumi', 'tomoki', 'hajime'].map((id, i) => ({ name: id, ability: byId(id).ability, manual: i === 0 })) });
    expect(before.phase).toBe('predeal');
    expect(fireView(before, 0, true)).toBeNull();
  });

  it('和了那一下窜一下只在押中的局（正红、紫峰）', () => {
    expect(fireFlares(nellyGame(1.3), 0)).toBe(true);
    expect(fireFlares(nellyGame(0.7), 0)).toBe(false);
    expect(fireFlares(nellyGame(0.7), 1)).toBe(false);
  });

  it('测试场景直接指定的火不看牌局，照样分自己、别人', () => {
    const g = nellyGame(-0.6);
    const red = FIRE_MODES.find((m) => m.v === 'red')!.raw;
    expect(fireView(g, 0, true, red)).toEqual({ level: NELLY_FIRE.big, style: 'rise', palette: 'red' });
    expect(fireTestNote(g, 0, true, red)).toContain('窜火·红');
    expect(fireTestNote(g, 0, true, FIRE_MODES.find((m) => m.v === 'purple')!.raw)).toContain('窜火·紫');
    expect(fireView(g, 0, false, red)).toEqual({ level: NELLY_FIRE.high, style: 'pupil', palette: 'white' });
    expect(fireFlares(g, 0, red)).toBe(true);
    expect(fireTestNote(g, 0, false, red)).toContain('别人看到的还是平常的火');
    expect(fireTestNote(g, 0, true, FIRE_MODES.find((m) => m.v === 'out')!.raw)).toContain('灭');
    expect(fireTestNote(g, 0, true, null)).toContain('没有火');
  });

  it('睁眼特写里涅莉的瞳孔是火', () => {
    expect(eyeLookOf('nelly', '#c2185b').pupil).toBe('flame');
  });
});

describe('涅莉眼中的火：头像框照闭眼图找眼睛', () => {
  // 透明底上两块不透明（做眨眼盖上去的眼皮），边上一圈半透明
  function shut(W: number, H: number, blobs: { x: number; y: number; w: number; h: number }[]) {
    const data = new Uint8ClampedArray(W * H * 4);
    for (const b of blobs) {
      for (let y = b.y - 2; y < b.y + b.h + 2; y++) {
        for (let x = b.x - 2; x < b.x + b.w + 2; x++) {
          const inside = x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
          data[(y * W + x) * 4 + 3] = inside ? 255 : 60;
        }
      }
    }
    return { data, width: W, height: H };
  }

  it('两块就是两只眼睛：从左到右，比不透明的那块小一圈（框外那 15% 是淡出去的）', () => {
    const eyes = eyesFromShut(shut(200, 160, [
      { x: 120, y: 60, w: 46, h: 34 },
      { x: 40, y: 62, w: 46, h: 34 },
    ]))!;
    expect(eyes).toHaveLength(2);
    expect(eyes[0].x + eyes[0].w / 2).toBeCloseTo(63, 0);
    expect(eyes[1].x + eyes[1].w / 2).toBeCloseTo(143, 0);
    expect(eyes[0].y + eyes[0].h / 2).toBeCloseTo(79, 0);
    expect(eyes[0].w).toBeCloseTo(46 / 1.15, 0);
    expect(eyes[0].h).toBeCloseTo(34 / 1.15, 0);
  });

  it('只有一块、第二块小得不像眼睛：不知道眼睛在哪', () => {
    expect(eyesFromShut(shut(200, 160, [{ x: 40, y: 60, w: 46, h: 34 }]))).toBeNull();
    expect(eyesFromShut(shut(200, 160, [
      { x: 40, y: 60, w: 46, h: 34 },
      { x: 150, y: 20, w: 4, h: 4 },
    ]))).toBeNull();
    expect(eyesFromShut(shut(200, 160, []))).toBeNull();
  });
});

describe('涅莉眼中的火：眼睛和火的位置记在每张图自己身上', () => {
  afterEach(() => {
    setSkinLayer('project', {});
    setSkinLayer('mine', {});
    vi.unstubAllGlobals();
  });

  // 素材导入页标好的（图的几成）：头像的火往左下挪了一点、大一点；能力发动头像是另一张图，眼睛在别处
  const face = { url: 'custom/nelly/face.png?v=9', w: 400, h: 500, sig: '9:400x500', eyes: [{ x: 0.2, y: 0.3, w: 0.15, h: 0.08, fx: 0.4, fy: 0.7, fs: 1.2 }, { x: 0.6, y: 0.3, w: 0.15, h: 0.08 }] };
  const power = { url: 'custom/nelly/power.png?v=7', w: 800, h: 800, sig: '7:800x800', eyes: [{ x: 0.1, y: 0.2, w: 0.1, h: 0.05 }, { x: 0.5, y: 0.2, w: 0.1, h: 0.05 }] };

  it('头像框里放的是哪张图就用哪张图上的记号，换成这张图的像素', () => {
    setSkinLayer('project', { nelly: { face, power } });
    expect(eyesOf('nelly', face.url, 400, 500)![0]).toMatchObject({ x: 80, y: 150, w: 60, h: 40, fx: 0.4, fy: 0.7, fs: 1.2 });
    expect(eyesOf('nelly', power.url, 800, 800)![1]).toMatchObject({ x: 400, y: 160, w: 80, h: 40 });
    // 图缩小了、换了分辨率也照几成算
    expect(eyesOf('nelly', face.url, 200, 250)![0]).toMatchObject({ x: 40, y: 75, w: 30, h: 20 });
    expect(eyesInPx(face.eyes, 400, 500)[1]).toEqual({ x: 240, y: 150, w: 60, h: 40 });
  });

  it('框好的眼睛（像素）存成图的几成，读回来还是那几个像素；火的位置、大小原样带着', () => {
    const px = [{ x: 183, y: 159, w: 54, h: 48, fx: 0.42453, fy: 0.53478, fs: 1.15 }, { x: 284, y: 158, w: 53, h: 46 }];
    const marks = eyesFromPx(px, 512, 512);
    expect(marks[0]).toEqual({ x: 0.35742, y: 0.31055, w: 0.10547, h: 0.09375, fx: 0.42453, fy: 0.53478, fs: 1.15 });
    expect(marks[1]).toEqual({ x: 0.55469, y: 0.30859, w: 0.10352, h: 0.08984 });
    const back = eyesInPx(marks, 512, 512);
    back.forEach((b, i) => (['x', 'y', 'w', 'h'] as const).forEach((k) => expect(b[k]).toBeCloseTo(px[i][k], 1)));
    // 存的时候图缩成一半：照几成换回来就是一半
    expect(eyesInPx(marks, 256, 256)[0].x).toBeCloseTo(91.5, 1);
  });

  it('没标过的图不画火：懵逼不借头像的记号，换了头像旧记号也不跟过去', () => {
    const blank = { url: 'custom/nelly/blank.png?v=5', w: 400, h: 500, sig: '5:400x500' };
    setSkinLayer('project', { nelly: { face, blank } });
    expect(eyesOf('nelly', blank.url, 400, 500)).toBeNull();
    // 头像框里的不是换上的哪一张
    expect(eyesOf('nelly', 'custom/nelly/old.png', 400, 500)).toBeNull();
    // 这个浏览器里换了头像（盖过项目里的），新图还没标
    setSkinLayer('mine', { nelly: { face: { url: 'blob:new', w: 400, h: 500, sig: '11:400x500' } } });
    expect(eyesOf('nelly', 'blob:new', 400, 500)).toBeNull();
    expect(eyesOf('nelly', face.url, 400, 500)).toBeNull();
    // 能力发动头像没换：头像框里放的就是头像那张，照头像的
    setSkinLayer('mine', {});
    setSkinLayer('project', { nelly: { face } });
    expect(eyesOf('nelly', face.url, 400, 500)).toHaveLength(2);
  });

  it('以前做的眨眼（框只记在这个浏览器里）：同一张头像照那时框的；拖出框的火收回框里', () => {
    const saved = JSON.stringify({ nelly: { sig: '3:300x300', eyes: [{ x: 10, y: 20, w: 30, h: 12 }, { x: 60, y: 20, w: 30, h: 12, fx: 2, fy: -1, fs: 9 }], tune: { line: 0, bow: 0, thick: 0 } } });
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'saki-blink-marks' ? saved : null), setItem: () => {} });
    setSkinLayer('project', { nelly: { face: { url: 'f.png', w: 300, h: 300, sig: '3:300x300' } } });
    const e = eyesOf('nelly', 'f.png', 300, 300)!;
    expect(e[0]).toEqual({ x: 10, y: 20, w: 30, h: 12 });
    expect(e[1]).toMatchObject({ fx: 1, fy: 0, fs: 1.8 });
    // 头像换了（记号不一样）就不算数
    setSkinLayer('project', { nelly: { face: { url: 'g.png', w: 300, h: 300, sig: '4:300x300' } } });
    expect(eyesOf('nelly', 'g.png', 300, 300)).toBeNull();
  });
});

describe('涅莉眼中的火：照框画火、跟着眨眼合上', () => {
  const fakeCtx = () => {
    const c = { save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(), clip: vi.fn() };
    return c as typeof c & CanvasRenderingContext2D;
  };
  const lit = (seed: number) => {
    const f = new Flame({ seed });
    f.set(1, true);
    return f;
  };

  it('火苗底下那一团默认在框里横着正中、竖着六成；标过就照标的', () => {
    expect(fireSpot({ x: 10, y: 20, w: 40, h: 10 })).toEqual([30, 26]);
    expect(fireSpot({ x: 10, y: 20, w: 40, h: 10, fx: 0.25, fy: 0.5 })).toEqual([20, 25]);
  });

  it('火多大照框的高，再乘标的大小', () => {
    const draw = vi.spyOn(Flame.prototype, 'draw').mockImplementation(() => {});
    const f = lit(1);
    drawFlameOnEye(fakeCtx(), f, { x: 0, y: 0, w: 100, h: 40 }, 1, 1, 0, 0);
    drawFlameOnEye(fakeCtx(), f, { x: 0, y: 0, w: 100, h: 40, fs: 1.5 }, 1, 1, 0, 0);
    const [a, b] = draw.mock.calls;
    expect(b[3] / a[3]).toBeCloseTo(1.5);
    expect(b[4] / a[4]).toBeCloseTo(1.5);
  });

  it('睁着两只眼睛各一团；半闭眼只露眼皮底下那一截；闭上不画', () => {
    const draw = vi.spyOn(Flame.prototype, 'draw').mockImplementation(() => {});
    const flames = [lit(1), lit(2)];
    const eyes = [{ x: 200, y: 50, w: 60, h: 30 }, { x: 40, y: 50, w: 60, h: 30 }];
    const open = fakeCtx();
    drawEyeFires(open, flames, eyes, 1, 'open');
    expect(draw).toHaveBeenCalledTimes(2);
    expect(open.clip).not.toHaveBeenCalled();
    draw.mockClear();
    const half = fakeCtx();
    drawEyeFires(half, flames, eyes, 1, 'half');
    expect(draw).toHaveBeenCalledTimes(2);
    expect(half.clip).toHaveBeenCalledTimes(2);
    // 眼皮的边在框的中间那一段：比框顶低，比框底高
    const mids = half.lineTo.mock.calls.filter(([x]) => x > 40 && x < 100).map(([, y]) => y);
    expect(Math.min(...mids)).toBeGreaterThan(50);
    expect(Math.max(...mids)).toBeLessThan(80);
    draw.mockClear();
    drawEyeFires(fakeCtx(), flames, eyes, 1, 'shut');
    expect(draw).not.toHaveBeenCalled();
  });
});

describe('涅莉眼中的火：火本身', () => {
  it('慢慢烧到要的大小；一下子设的直接就是', () => {
    const f = new Flame({ seed: 1 });
    f.set(1);
    expect(f.level).toBe(0);
    for (let i = 0; i < 40; i++) f.update(0.05);
    expect(f.level).toBeGreaterThan(0.9);
    const g = new Flame({ seed: 2 });
    g.set(0.7, true);
    expect(g.level).toBe(0.7);
  });

  it('灭了冒一缕烟，烟散了才不用再画', () => {
    const f = new Flame({ seed: 3, tone: FLAME_TONES.white });
    f.set(1, true);
    for (let i = 0; i < 10; i++) f.update(0.05);
    f.set(0);
    expect(f.alive()).toBe(true);
    for (let i = 0; i < 100; i++) f.update(0.05);
    expect(f.level).toBeLessThan(0.01);
    expect(f.alive()).toBe(false);
  });

  it('和了那一下往上一窜、变成金色，过一会儿落回来、变回原来的颜色', () => {
    const f = new Flame({ seed: 4, tone: FLAME_TONES.red });
    f.set(1.05, true);
    expect(f.colorsNow()).toBe(FLAME_TONES.red);
    f.flare();
    expect(f.burst).toBe(1);
    expect(f.colorsNow().rim).toBe(FLAME_TONES.gold.rim);
    for (let i = 0; i < 10; i++) f.update(0.05);
    // 半秒后还是金的，火已经落下来一些
    expect(f.colorsNow().rim).toBe(FLAME_TONES.gold.rim);
    expect(f.burst).toBeLessThan(0.4);
    for (let i = 0; i < 20; i++) f.update(0.05);
    // 一秒半：正在变回红色
    const mid = f.colorsNow().rim;
    expect(mid).not.toBe(FLAME_TONES.gold.rim);
    expect(mid).not.toBe(FLAME_TONES.red.rim);
    for (let i = 0; i < 30; i++) f.update(0.05);
    expect(f.burst).toBe(0);
    expect(f.colorsNow()).toBe(FLAME_TONES.red);
  });

  it('睁眼那一下只是小小一窜，颜色不变', () => {
    const f = new Flame({ seed: 5, tone: FLAME_TONES.white });
    f.set(0.85, true);
    f.ignite();
    expect(f.burst).toBeGreaterThan(0.5);
    expect(f.burst).toBeLessThan(1);
    expect(f.colorsNow()).toBe(FLAME_TONES.white);
  });

  it('四种颜色分得开：平常白芯、正红红、紫峰紫、和了金', () => {
    const hue = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      const max = Math.max(r, g, b);
      const d = max - Math.min(r, g, b);
      const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return (h * 60 + 360) % 360;
    };
    // 火身子大半是中间那层的颜色
    const mids = (['white', 'red', 'purple', 'gold'] as const).map((p) => hue(FLAME_TONES[p].mid));
    // 两两色相至少差 25 度（色相是一圈，取近的那边）
    for (let i = 0; i < mids.length; i++)
      for (let j = i + 1; j < mids.length; j++) {
        const d = Math.abs(mids[i] - mids[j]);
        expect(Math.min(d, 360 - d)).toBeGreaterThan(25);
      }
    expect(FLAME_TONES.white.core).toBe('#ffffff');
  });
});
