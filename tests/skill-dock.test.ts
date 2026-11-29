import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SKILL_ALPHA, SKILL_KEYS, setOption, settingRows, visualPanelHtml } from '../src/ui/matchSetup';
import { DOCK_MAX, DOCK_MIN, type Geom, clampBox, cleanSpots, dockLayout, fitCap, scaleBy, spotAt, spotBox } from '../src/ui/skillDock';

// 技能栏自己摆：拖着挪、拖右下角放大缩小（位置记成离哪两条边多远），透明度、自动隐藏两项设置

// 1280×720 的画面，技能栏原来在 (166, 16)，306×136
const G: Geom = { cw: 1280, ch: 720, L: 166, T: 16, W: 306, H: 136 };

describe('技能栏自己摆：位置', () => {
  it('拖到哪记到哪，再套回去还是那个位置', () => {
    for (const [left, top] of [
      [0, 0],
      [400, 300],
      [974, 584],
      [900, 20],
      [10, 500],
    ]) {
      const spot = spotAt(left, top, 1, G);
      const box = spotBox(spot, G);
      expect(box.left).toBeCloseTo(left, 0);
      expect(box.top).toBeCloseTo(top, 0);
    }
  });

  it('贴着离得近的那两条边记：放在右下角的，窗口变大还在右下角', () => {
    const spot = spotAt(1280 - 306 - 20, 720 - 136 - 30, 1, G);
    expect(spot).toMatchObject({ ax: 1, ay: 1, x: 20, y: 30 });
    const big = spotBox(spot, { ...G, cw: 1920, ch: 1080 });
    expect(big.left).toBe(1920 - 306 - 20);
    expect(big.top).toBe(1080 - 136 - 30);
    // 左上角的那一种贴着左边、上边
    expect(spotAt(40, 60, 1, G)).toMatchObject({ ax: 0, ay: 0, x: 40, y: 60 });
  });

  it('窗口变小、技能栏放大了：推回画面里，不会跑到外面去', () => {
    const spot = spotAt(900, 500, 1, G);
    const small = spotBox(spot, { ...G, cw: 800, ch: 450 });
    expect(small.left).toBeGreaterThanOrEqual(0);
    expect(small.left + 306).toBeLessThanOrEqual(800);
    expect(small.top + 136).toBeLessThanOrEqual(450);
    // 拖出画面外面也拉回来
    expect(clampBox(-200, -50, 1, G)).toMatchObject({ left: 0, top: 0 });
    expect(clampBox(5000, 5000, 1.5, G)).toMatchObject({ left: 1280 - 306 * 1.5, top: 720 - 136 * 1.5 });
    // 比画面还大：左上角对齐
    const huge = clampBox(30, 30, 1, { ...G, cw: 200, ch: 100 });
    expect(huge.left).toBeLessThanOrEqual(0);
    expect(huge.top).toBeLessThanOrEqual(0);
  });
});

describe('技能栏自己摆：大小', () => {
  it('拖右下角往外是放大，往里是缩小，横着竖着拖都行', () => {
    const w = 306;
    const h = 136;
    expect(scaleBy(1, w, h, 60, 30)).toBeGreaterThan(1);
    expect(scaleBy(1, w, h, -60, -30)).toBeLessThan(1);
    expect(scaleBy(1, w, h, 80, 0)).toBeGreaterThan(1);
    expect(scaleBy(1, w, h, 0, 80)).toBeGreaterThan(1);
    // 顺着对角线拖：右下角正好跟着手
    expect(scaleBy(1, w, h, w * 0.5, h * 0.5)).toBeCloseTo(1.5, 5);
    expect(scaleBy(1.2, w * 1.2, h * 1.2, -w * 0.12, -h * 0.12)).toBeCloseTo(1.08, 5);
  });

  it('最小 0.6 倍，最大 1.8 倍', () => {
    expect(scaleBy(1, 306, 136, -1000, -1000)).toBe(DOCK_MIN);
    expect(scaleBy(1, 306, 136, 5000, 5000)).toBe(DOCK_MAX);
  });

  it('放大到整个放得进画面为止；窗口小了先缩一缩，窗口变回来还是记着的大小', () => {
    expect(fitCap(G)).toBe(DOCK_MAX);
    // 竖着的手机：技能栏 374 宽，画面 390 宽，只能放大一点点
    const phone: Geom = { cw: 390, ch: 700, L: 8, T: 192, W: 374, H: 83 };
    expect(fitCap(phone)).toBeCloseTo(390 / 374, 5);
    // 原来的大小总是可以
    expect(fitCap({ ...G, cw: 200, ch: 100 })).toBe(1);
    const spot = spotAt(100, 100, 1.8, G);
    const small = spotBox(spot, { ...G, cw: 400, ch: 300 });
    expect(small.s).toBeCloseTo(400 / 306, 5);
    expect(small.left + 306 * small.s).toBeLessThanOrEqual(400 + 1e-9);
    expect(spotBox(spot, G).s).toBe(1.8);
  });
});

describe('技能栏自己摆：存着的摆法', () => {
  it('坏了的扔掉，好的留着（大小不出 0.6–1.8 倍）', () => {
    const spots = cleanSpots({
      '25d-wide': { x: 20, y: 30, ax: 1, ay: 0, s: 1.3 },
      '2d-wide': { x: 'a', y: 0, ax: 0, ay: 0, s: 1 },
      '3d-wide': { x: 0, y: 0, ax: 2, ay: 0, s: 1 },
      'top-phone': { x: 5, y: 5, ax: 0, ay: 1, s: 9 },
      'net-wide': null,
    });
    expect(Object.keys(spots).sort()).toEqual(['25d-wide', 'top-phone']);
    expect(spots['top-phone'].s).toBe(DOCK_MAX);
    expect(cleanSpots('乱写的')).toEqual({});
    expect(cleanSpots(null)).toEqual({});
  });

  it('每种视角、每种屏幕分开记', () => {
    expect(dockLayout('25d', false, false)).toBe('25d-wide');
    expect(dockLayout('25d-v2', true, false)).toBe('25d-v2-phone');
    expect(dockLayout('2d', false, true)).toBe('2d-short');
    expect(new Set(['25d', '25d-v2', 'top', '3d', '2d', 'net'].map((v) => dockLayout(v, false, false))).size).toBe(6);
  });
});

describe('技能栏的两项设置', () => {
  it('默认不透明、不自动隐藏', () => {
    expect(DEFAULT_SETTINGS.skillAlpha).toBe('solid');
    expect(DEFAULT_SETTINGS.skillHide).toBe(false);
    expect(SKILL_ALPHA.solid).toBe(1);
    expect(SKILL_ALPHA.light).toBeGreaterThan(SKILL_ALPHA.half);
    expect(SKILL_ALPHA.half).toBeGreaterThan(SKILL_ALPHA.clear);
    expect(SKILL_ALPHA.clear).toBeGreaterThan(0.2);
  });

  it('点按钮改得了，乱写的值不收', () => {
    const s = { ...DEFAULT_SETTINGS };
    setOption(s, 'skillAlpha', 'half');
    setOption(s, 'skillHide', 'true');
    expect(s).toMatchObject({ skillAlpha: 'half', skillHide: true });
    setOption(s, 'skillAlpha', 'glass');
    expect(s.skillAlpha).toBe('half');
  });

  it('视觉设置里有一节「技能栏」，四种视角都列', () => {
    for (const mode of ['25d', '3d', '2d', 'top'] as const) {
      const html = visualPanelHtml({ ...DEFAULT_SETTINGS }, 'classic', mode, false, 'wood');
      expect(html).toContain('<h3 class="set-sec">技能栏</h3>');
      expect(html).toContain('<span class="setup-name">技能栏透明度');
      expect(html).toContain('<span class="setup-name">技能栏自动隐藏');
    }
    // 局内的牌桌设置用同一份（data-ui 换成 top-set）
    const rows = settingRows({ ...DEFAULT_SETTINGS, skillAlpha: 'clear' }, SKILL_KEYS, 'top-set');
    expect(rows).toContain('data-ui="top-set" data-k="skillAlpha" data-v="clear"');
    expect(rows).toMatch(/class="on" aria-pressed="true" data-ui="top-set" data-k="skillAlpha" data-v="clear"/);
    expect(rows).toMatch(/class="on" aria-pressed="true" data-ui="top-set" data-k="skillHide" data-v="false"/);
  });
});
