import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { NELLY_FIRE, NELLY_WAVE, nellyCurve, nellyFire } from '../src/abilities/nelly';
import { Game } from '../src/engine/game';
import { FLAME_TONES, Flame } from '../src/ui/eyeFlame';
import { eyeLookOf } from '../src/ui/eyeLooks';
import { NELLY_FIRE_SHOW, fireFlares, fireView } from '../src/ui/nellyFire';
import { FIRE_MODES, fireTestNote } from '../src/ui/nellyFireTest';
import { eyesFromShut } from '../src/ui/portraitFire';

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
  it('自己的涅莉：正红换窜火，紫峰是紫火，平常是瞳火', () => {
    expect(fireView(nellyGame(1.3), 0, true)).toEqual({ level: NELLY_FIRE.big, style: 'rise', palette: 'white' });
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
    expect(fireView(nellyGame(1.3), 0, false)).toEqual({ level: NELLY_FIRE.big, style: 'rise', palette: 'white' });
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
    expect(fireView(g, 0, true, red)).toEqual({ level: NELLY_FIRE.big, style: 'rise', palette: 'white' });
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

  it('和了那一下猛地一窜，过一会儿落回来', () => {
    const f = new Flame({ seed: 4 });
    f.set(1.2, true);
    f.flare();
    expect(f.burst).toBe(1);
    for (let i = 0; i < 60; i++) f.update(0.05);
    expect(f.burst).toBeLessThan(0.1);
  });
});
