import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { VOID, VoidDark, voidLevel } from '../src/ui3d/voidDark';
import { Venue, type VenueSpec } from '../src/ui3d/venue';

// 大星淡的高维领域：黑暗从牌桌脚下涨上来把场地吞掉（voidDark.ts）。
// 这里看涨的快慢、什么时候算涨满、中途重画和一局结束怎么收，还有场地的每个材质都加上了那几行

const SCALE = 27.6;
const FLOOR = -21;
// 一步步走 seconds 秒
function run(v: VoidDark, seconds: number): void {
  for (let t = 0; t < seconds - 1e-9; t += 1 / 60) v.update(1 / 60);
}

describe('涨的快慢', () => {
  it('越涨越高，头三秒匀速、之后越来越快', () => {
    for (let t = 0; t < 8; t += 0.25) expect(voidLevel(t + 0.25)).toBeGreaterThan(voidLevel(t));
    expect(voidLevel(2) - voidLevel(1)).toBeCloseTo(voidLevel(1) - voidLevel(0), 6);
    expect(voidLevel(6) - voidLevel(5)).toBeGreaterThan((voidLevel(1) - voidLevel(0)) * 4);
  });

  it('眼前这一圈要涨三四秒：身后两米多远的墙上，一秒还没涨到墙根，四秒涨过头顶', () => {
    // 离桌子中心 d 米、离地 y 米的点，涨了 t 秒时被吞了没有（不算边缘的起伏）
    const eaten = (d: number, y: number, t: number) => Math.hypot(d, y + VOID.depth) < VOID.depth + voidLevel(t) - VOID.soft;
    expect(eaten(2.3, 0, 1)).toBe(false);
    expect(eaten(2.3, 0, 2.2)).toBe(true);
    expect(eaten(2.3, 1.5, 2.5)).toBe(false);
    expect(eaten(2.3, 1.5, 4.5)).toBe(true);
    // 桌脚边上的地面一秒以内就黑了
    expect(eaten(1, 0, 1)).toBe(true);
  });
});

describe('开、关、涨满', () => {
  it('按下的那一下从地底下涨起，涨满以后场地可以不画；部室六七秒涨满、决赛的看台八秒以内', () => {
    for (const [far, max] of [
      [6.5, 7.2],
      [9.5, 8],
    ]) {
      const v = new VoidDark();
      v.place(SCALE, FLOOR, far * SCALE);
      expect(v.active).toBe(false);
      v.rise();
      expect(v.active).toBe(true);
      expect(v.level).toBe(0);
      run(v, 3);
      expect(v.full).toBe(false);
      expect(v.level).toBeCloseTo(voidLevel(3), 1);
      run(v, max - 3);
      expect(v.full).toBe(true);
      // 涨满时最远、最高的角上也在球里
      expect(Math.hypot(far, far + VOID.depth)).toBeLessThan(VOID.depth + v.level - VOID.soft);
    }
  });

  it('背景和雾跟着黑下去，牌桌上的灯只暗一点', () => {
    const v = new VoidDark();
    v.place(SCALE, FLOOR, 6.5 * SCALE);
    expect(v.sky).toBe(0);
    expect(v.light).toBe(1);
    v.rise();
    run(v, 1);
    expect(v.sky).toBe(0);
    run(v, 2.5);
    expect(v.sky).toBeGreaterThan(0);
    expect(v.sky).toBeLessThan(1);
    run(v, 4);
    expect(v.sky).toBe(1);
    expect(v.light).toBeCloseTo(1 - VOID.dim, 6);
    expect(v.light).toBeGreaterThan(0.8);
  });

  it('不经过按下直接开（中途重画、换视角）：直接是涨满的', () => {
    const v = new VoidDark();
    v.place(SCALE, FLOOR, 6.5 * SCALE);
    v.set(true);
    expect(v.full).toBe(true);
    expect(v.sky).toBe(1);
    // 再按一次（先重画、后收到按下的那一下）：从头涨
    v.rise();
    expect(v.full).toBe(false);
    expect(v.level).toBe(0);
    // 开着的时候再说一遍「开着」不会打断正在涨的
    run(v, 1);
    v.set(true);
    expect(v.full).toBe(false);
    expect(v.level).toBeCloseTo(voidLevel(1), 1);
  });

  it('关掉：一秒左右退回地底下，场地马上重新画；一局结束直接收掉', () => {
    const v = new VoidDark();
    v.place(SCALE, FLOOR, 9.5 * SCALE);
    v.set(true);
    v.set(false);
    expect(v.full).toBe(false);
    expect(v.active).toBe(true);
    expect(v.level).toBeLessThanOrEqual(VOID.ebbFrom);
    run(v, 0.5);
    expect(v.active).toBe(true);
    run(v, 0.7);
    expect(v.active).toBe(false);
    expect(v.sky).toBe(0);
    v.set(true);
    v.clear();
    expect(v.active).toBe(false);
    expect(v.full).toBe(false);
  });

  it('换了牌桌尺寸（重新摆）：涨满的还是涨满的', () => {
    const v = new VoidDark();
    v.place(SCALE, FLOOR, 6.5 * SCALE);
    v.set(true);
    v.place(SCALE * 1.2, FLOOR * 1.2, 9.5 * SCALE * 1.2);
    run(v, 0.1);
    expect(v.full).toBe(true);
  });
});

// 假装编译一次材质：看加进去的那几行在不在、球有多大
function compile(m: THREE.Material) {
  const sh = {
    uniforms: {} as Record<string, { value: THREE.Vector4 }>,
    vertexShader: '#include <common>\nvoid main() {\n#include <project_vertex>\n}',
    fragmentShader: '#include <common>\nvoid main() {\n#include <dithering_fragment>\n}',
  };
  m.onBeforeCompile(sh as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
  return sh;
}

describe('材质里加的那几行', () => {
  it('落在球里的地方画黑；没开时半径是 0，着色器里直接跳过', () => {
    const v = new VoidDark();
    v.place(SCALE, FLOOR, 6.5 * SCALE);
    const plain = new THREE.MeshBasicMaterial();
    const m = v.patch(new THREE.MeshBasicMaterial());
    expect(m.customProgramCacheKey()).not.toBe(plain.customProgramCacheKey());
    const sh = compile(m);
    expect(sh.vertexShader).toContain('vVoidW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    expect(sh.fragmentShader).toContain('if (uVoid.w > 0.0)');
    expect(sh.fragmentShader.indexOf('uVoid.w > 0.0')).toBeLessThan(sh.fragmentShader.indexOf('#include <dithering_fragment>'));
    const u = sh.uniforms.uVoid.value;
    expect(u.w).toBe(0);
    // 球心在牌桌正下方、地面以下 VOID.depth 米
    expect([u.x, u.z]).toEqual([0, 0]);
    expect(u.y).toBeCloseTo(FLOOR - VOID.depth * SCALE, 6);
    v.rise();
    run(v, 2);
    expect(u.w).toBeCloseTo((VOID.depth + voidLevel(2)) * SCALE, 0);
    v.clear();
    expect(u.w).toBe(0);
  });

  it('材质原来的 onBeforeCompile 照样调', () => {
    const v = new VoidDark();
    const m = new THREE.MeshStandardMaterial();
    let called = 0;
    m.onBeforeCompile = () => {
      called++;
    };
    compile(v.patch(m));
    expect(called).toBe(1);
  });
});

function fakeCanvas() {
  const gradient = { addColorStop() {} };
  const g = new Proxy({} as Record<string | symbol, unknown>, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'measureText') return (text: string) => ({ width: String(text).length * 20 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => gradient;
      return () => {};
    },
    set(t, k, v) {
      t[k] = v;
      return true;
    },
  });
  return { width: 0, height: 0, getContext: () => g };
}

describe('场地', () => {
  beforeAll(() => vi.stubGlobal('document', { createElement: () => fakeCanvas() }));
  afterAll(() => vi.unstubAllGlobals());

  const specs: VenueSpec[] = [{ kind: 'club', tod: 'day' }, { kind: 'match', title: '全国高中麻将大赛' }, { kind: 'final', title: '全国高中麻将大赛' }];
  for (const spec of specs) {
    it(`${spec.kind}：每个网格的材质都加上了，一个不漏`, () => {
      const dark = new VoidDark();
      const seen = new Set<THREE.Material>();
      const v = new Venue(spec, { scale: SCALE, floorY: FLOOR }, 4, (m) => seen.add(dark.patch(m)));
      const mats = (v.group.children as THREE.Mesh[]).map((m) => m.material as THREE.Material);
      expect(mats.length).toBeGreaterThan(0);
      for (const m of mats) {
        expect(seen.has(m)).toBe(true);
        expect(compile(m).fragmentShader).toContain('uVoid');
      }
      v.dispose();
    });
  }
});
