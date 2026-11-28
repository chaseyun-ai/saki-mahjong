import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BLINK, FACE_ANIMS, type FaceAnim, FaceFx, advance, dueAt, newTrack } from '../src/ui/faceFx';
import { type SkinArt, blinkArt, portraitUrl, setSkinLayer } from '../src/ui3d/looks';

// 头像框动画（src/ui/faceFx.ts）：时间表怎么走、牌桌重画时接不接得上、眨眼用哪两张图

const art = (url: string, sig: string, base?: string): SkinArt => ({ url, w: 3, h: 4, sig, ...(base ? { base } : {}) });
const half = () => 0.5;
// 测试用的动画：每 4 秒一次，半闭 45 → 闭 85（不能跳）→ 半闭 60
const TEST: FaceAnim = {
  id: 'test',
  name: '测试',
  layers: () => null,
  idle: () => 4000,
  steps: () => [
    { show: 'half', ms: 45 },
    { show: 'shut', ms: 85, must: true },
    { show: 'half', ms: 60 },
  ],
};

afterEach(() => {
  setSkinLayer('mine', {});
  setSkinLayer('playtest', {});
  setSkinLayer('project', {});
});

describe('头像框动画：时间表', () => {
  it('刚出现时第一次错开；到点一步步演完，再排下一次', () => {
    const t = newTrack(TEST, 1000, half);
    // 4000 × (0.25 + 0.5 × 0.75)
    expect(dueAt(t)).toBe(3500);
    expect(advance(t, TEST, {}, 3499, half)).toBeNull();
    expect(advance(t, TEST, {}, 3500, half)).toBe('half');
    expect(dueAt(t)).toBe(3545);
    expect(advance(t, TEST, {}, 3530, half)).toBe('half');
    expect(advance(t, TEST, {}, 3545, half)).toBe('shut');
    expect(advance(t, TEST, {}, 3629, half)).toBe('shut');
    expect(advance(t, TEST, {}, 3630, half)).toBe('half');
    expect(advance(t, TEST, {}, 3689, half)).toBe('half');
    expect(advance(t, TEST, {}, 3690, half)).toBeNull();
    expect(dueAt(t)).toBe(7690);
    expect(advance(t, TEST, {}, 7000, half)).toBeNull();
    expect(advance(t, TEST, {}, 7690, half)).toBe('half');
  });

  it('牌桌卡了一下、来晚了：闭眼那一格照样露、露够时间，半闭那一格过了就跳掉', () => {
    const t = newTrack(TEST, 1000, half);
    expect(advance(t, TEST, {}, 3500, half)).toBe('half');
    // 晚了 400 毫秒才轮到：不跳过闭眼
    expect(advance(t, TEST, {}, 3945, half)).toBe('shut');
    expect(dueAt(t)).toBe(4030);
    // 又晚了：后面那格半闭整段都过了，直接睁开
    expect(advance(t, TEST, {}, 4300, half)).toBeNull();
    expect(dueAt(t)).toBe(8300);
  });

  it('隔了很久才轮到（页面在后台）：这一次不演，重新排', () => {
    const t = newTrack(TEST, 1000, half);
    expect(advance(t, TEST, {}, 3500 + 60000, half)).toBeNull();
    expect(dueAt(t)).toBe(3500 + 60000 + 4000);
    // 晚一点点还是演
    const u = newTrack(TEST, 1000, half);
    expect(advance(u, TEST, {}, 3500 + 900, half)).toBe('half');
  });

  it('不自己演的动画：一直等着，叫了才演一次', () => {
    const cue: FaceAnim = { ...TEST, idle: undefined };
    const t = newTrack(cue, 1000, half);
    expect(dueAt(t)).toBe(Infinity);
    expect(advance(t, cue, {}, 99999, half)).toBeNull();
    t.next = 100000;
    expect(advance(t, cue, {}, 100000, half)).toBe('half');
    expect(advance(t, cue, {}, 100045, half)).toBe('shut');
    expect(advance(t, cue, {}, 100130, half)).toBe('half');
    expect(advance(t, cue, {}, 100190, half)).toBeNull();
    expect(dueAt(t)).toBe(Infinity);
  });
});

describe('头像框动画：眨眼', () => {
  it('登记在动画表里；几秒一次，间隔有长有短', () => {
    expect(FACE_ANIMS).toContain(BLINK);
    for (const r of [0, 0.3, 0.99]) {
      const ms = BLINK.idle!(() => r);
      expect(ms).toBeGreaterThanOrEqual(2200);
      expect(ms).toBeLessThan(9000);
    }
    expect(BLINK.idle!(() => 0.9)).toBeGreaterThan(BLINK.idle!(() => 0.2));
  });

  it('有半闭眼：睁 → 半闭 → 闭 → 半闭 → 睁；没有就直接闭一下；偶尔连眨两下', () => {
    const both = { half: 'h.png', shut: 's.png' };
    expect(BLINK.steps(() => 0.9, both).map((s) => s.show)).toEqual(['half', 'shut', 'half']);
    expect(BLINK.steps(() => 0.9, { shut: 's.png' }).map((s) => s.show)).toEqual(['shut']);
    expect(BLINK.steps(() => 0.01, both).map((s) => s.show)).toEqual(['half', 'shut', 'half', null, 'half', 'shut', 'half']);
    // 一次眨眼零点二秒左右；闭上的那一格卡的时候也不能跳
    const once = BLINK.steps(() => 0.9, both);
    const total = once.reduce((a, s) => a + s.ms, 0);
    expect(total).toBeGreaterThan(120);
    expect(total).toBeLessThan(320);
    expect(once.filter((s) => s.must).map((s) => s.show)).toEqual(['shut']);
  });
});

describe('头像框动画：眨眼用哪两张图', () => {
  it('和头像同一层换上的闭眼、半闭眼；没换头像、没有闭眼图就不眨', () => {
    expect(blinkArt('awai')).toBeNull();
    setSkinLayer('project', { awai: { face: art('p/face.png', '10:3x4') } });
    expect(blinkArt('awai')).toBeNull();
    setSkinLayer('project', { awai: { face: art('p/face.png', '10:3x4'), shut: art('p/shut.png', '5:3x4', '10:3x4'), halfshut: art('p/half.png', '6:3x4', '10:3x4') } });
    expect(blinkArt('awai')).toEqual({ face: 'p/face.png', shut: 'p/shut.png', half: 'p/half.png' });
    expect(BLINK.layers('awai')).toEqual({ face: 'p/face.png', layers: { half: 'p/half.png', shut: 'p/shut.png' } });
    // 只有闭眼一张也行
    setSkinLayer('project', { awai: { face: art('p/face.png', '10:3x4'), shut: art('p/shut.png', '5:3x4', '10:3x4') } });
    expect(blinkArt('awai')).toEqual({ face: 'p/face.png', shut: 'p/shut.png' });
    expect(BLINK.layers('awai')?.layers).toEqual({ shut: 'p/shut.png' });
  });

  it('头像换过了：照旧头像自动做的那两张不用（自己画了放进来的没有记号，照用）', () => {
    setSkinLayer('project', { awai: { face: art('p/face2.png', '99:3x4'), shut: art('p/shut.png', '5:3x4', '10:3x4'), halfshut: art('p/half.png', '6:3x4', '10:3x4') } });
    expect(blinkArt('awai')).toBeNull();
    // 闭眼对得上、半闭眼是旧的：只用闭眼
    setSkinLayer('project', { awai: { face: art('p/face2.png', '99:3x4'), shut: art('p/shut.png', '5:3x4', '99:3x4'), halfshut: art('p/half.png', '6:3x4', '10:3x4') } });
    expect(blinkArt('awai')).toEqual({ face: 'p/face2.png', shut: 'p/shut.png' });
    setSkinLayer('project', { awai: { face: art('p/face2.png', '99:3x4'), shut: art('p/mine-drawn.png', '5:3x4') } });
    expect(blinkArt('awai')).toEqual({ face: 'p/face2.png', shut: 'p/mine-drawn.png' });
  });

  it('两层都换了头像：用的是哪一层的头像，就只认那一层的闭眼图', () => {
    setSkinLayer('project', { awai: { face: art('p/face.png', '10:3x4'), shut: art('p/shut.png', '5:3x4', '10:3x4') } });
    setSkinLayer('mine', { awai: { face: art('blob:mine-face', '20:3x4') } });
    expect(portraitUrl('awai', 'neutral')).toBe('blob:mine-face');
    expect(blinkArt('awai')).toBeNull();
    setSkinLayer('mine', { awai: { face: art('blob:mine-face', '20:3x4'), shut: art('blob:mine-shut', '4:3x4', '20:3x4') } });
    expect(blinkArt('awai')).toEqual({ face: 'blob:mine-face', shut: 'blob:mine-shut' });
  });

  it('头像是视频（本来就会动）：不眨', () => {
    setSkinLayer('project', { awai: { face: { ...art('p/face.webm', '10:3x4'), video: true }, shut: art('p/shut.png', '5:3x4') } });
    expect(blinkArt('awai')).toBeNull();
  });
});

describe('头像框动画：从项目的素材清单读进来', () => {
  it('清单里有头像和照它做的两张就能眨；网址带着文件大小，同一格换了文件网址跟着变', async () => {
    const { reloadProject } = await import('../src/assets/layers');
    const img = (file: string, size: number, base?: string) => ({ file, mime: 'image/png', media: 'image', size, w: 600, h: 800, ...(base ? { base } : {}) });
    const manifest = (faceSize: number, base: string) => ({
      format: 'saki-mahjong-assets',
      version: 1,
      assets: { awai: { face: img('awai/face.png', faceSize), shut: img('awai/shut.png', 2100, base), halfshut: img('awai/halfshut.png', 1900, base) } },
    });
    const serve = (m: unknown) => vi.stubGlobal('fetch', async () => ({ ok: !!m, json: async () => m }));
    try {
      serve(manifest(342653, '342653:600x800'));
      await reloadProject();
      expect(blinkArt('awai')).toEqual({ face: 'custom/awai/face.png?v=342653', shut: 'custom/awai/shut.png?v=2100', half: 'custom/awai/halfshut.png?v=1900' });
      // 头像换了一张（文件名一样）：网址变了，页面上不会还是旧图；照旧头像做的两张不再用
      serve(manifest(389912, '342653:600x800'));
      await reloadProject();
      expect(portraitUrl('awai', 'neutral')).toBe('custom/awai/face.png?v=389912');
      expect(blinkArt('awai')).toBeNull();
      // 照新头像重做
      serve(manifest(389912, '389912:600x800'));
      await reloadProject();
      expect(blinkArt('awai')?.face).toBe('custom/awai/face.png?v=389912');
    } finally {
      serve(null);
      await reloadProject();
      vi.unstubAllGlobals();
    }
    expect(blinkArt('awai')).toBeNull();
  });
});

// 牌桌每有动静就整个重画：头像框的图层是 html() 现写的，两次重画之间靠定时器去页面上换
describe('头像框动画：接在牌桌上', () => {
  interface FakeImg {
    dataset: { ffx: string };
    on: boolean;
    classList: { toggle(name: string, on: boolean): void; remove(name: string): void };
  }
  let page: FakeImg[] = [];
  const root = {
    isConnected: true,
    querySelectorAll: (sel: string) => {
      const key = /data-ffx\^="([^"]*)"/.exec(sel)?.[1];
      return page.filter((el) => (key ? el.dataset.ffx.startsWith(key) : el.on));
    },
  } as unknown as ParentNode;
  // 把 html() 写出来的图层“画到页面上”
  const paint = (html: string) => {
    page = [...html.matchAll(/class="ffx( on)?" data-ffx="([^"]+)"/g)].map((m) => {
      const el: FakeImg = {
        dataset: { ffx: m[2] },
        on: !!m[1],
        classList: {
          toggle: (_n, on) => {
            el.on = on;
          },
          remove: () => {
            el.on = false;
          },
        },
      };
      return el;
    });
  };
  const shown = () => page.filter((el) => el.on).map((el) => el.dataset.ffx);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(100000);
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f, 0));
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
    setSkinLayer('project', { awai: { face: art('p/face.png', '10:3x4'), shut: art('p/shut.png', '5:3x4', '10:3x4'), halfshut: art('p/half.png', '6:3x4', '10:3x4') } });
    page = [];
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('头像框里放的是换上的头像才有图层；放别的图、别的人、设置关了都没有', () => {
    const fx = new FaceFx(root, () => true, half);
    const html = fx.html('0', 'awai', 'p/face.png');
    expect(html).toContain('data-ffx="0:blink:half" src="p/half.png"');
    expect(html).toContain('data-ffx="0:blink:shut" src="p/shut.png"');
    expect(html).not.toContain('ffx on');
    // 能力头像、懵逼脸：不是做眨眼的那张
    expect(fx.html('0', 'awai', 'p/power.png')).toBe('');
    expect(fx.html('1', 'saki', 'portraits/saki-neutral.webp')).toBe('');
    expect(fx.html('2', 'awai', '')).toBe('');
    let on = true;
    const fx2 = new FaceFx(root, () => on, half);
    expect(fx2.html('0', 'awai', 'p/face.png')).not.toBe('');
    on = false;
    expect(fx2.html('0', 'awai', 'p/face.png')).toBe('');
    fx.stop();
    fx2.stop();
  });

  it('到点了自己眨：半闭 → 闭 → 半闭 → 睁开，一次只露一层', () => {
    const fx = new FaceFx(root, () => true, half);
    paint(fx.html('0', 'awai', 'p/face.png'));
    const seen: string[] = [];
    for (let i = 0; i < 1200; i++) {
      vi.advanceTimersByTime(5);
      const now = shown().join(',');
      if (seen[seen.length - 1] !== now) seen.push(now);
    }
    expect(seen.slice(0, 5)).toEqual(['', '0:blink:half', '0:blink:shut', '0:blink:half', '']);
    for (const s of seen) expect(s.includes(',')).toBe(false);
    fx.stop();
  });

  it('眨到一半牌桌重画了：新写出来的图层接着露该露的那层，不闪回睁眼', () => {
    const fx = new FaceFx(root, () => true, half);
    paint(fx.html('0', 'awai', 'p/face.png'));
    let guard = 0;
    while (!shown().includes('0:blink:shut') && guard++ < 2000) vi.advanceTimersByTime(5);
    expect(shown()).toEqual(['0:blink:shut']);
    // 重画：整个头像框换成新的元素
    const again = fx.html('0', 'awai', 'p/face.png');
    expect(again).toContain('class="ffx on" data-ffx="0:blink:shut"');
    paint(again);
    vi.advanceTimersByTime(400);
    expect(shown()).toEqual([]);
    fx.stop();
  });

  it('叫一声马上眨一次；停掉以后不再动', () => {
    const fx = new FaceFx(root, () => true, half);
    paint(fx.html('0', 'awai', 'p/face.png'));
    fx.cue('0', 'blink');
    expect(shown()).toEqual(['0:blink:half']);
    vi.advanceTimersByTime(400);
    expect(shown()).toEqual([]);
    fx.stop();
    vi.advanceTimersByTime(60000);
    expect(shown()).toEqual([]);
    expect(fx.html('0', 'awai', 'p/face.png')).toBe('');
  });

  it('换了人、换了头像：从头来，不带着上一个人的进度', () => {
    const fx = new FaceFx(root, () => true, half);
    paint(fx.html('0', 'awai', 'p/face.png'));
    fx.cue('0', 'blink');
    expect(shown()).toEqual(['0:blink:half']);
    setSkinLayer('project', { awai: { face: art('p/face-new.png', '77:3x4'), shut: art('p/shut-new.png', '5:3x4', '77:3x4') } });
    const html = fx.html('0', 'awai', 'p/face-new.png');
    expect(html).toContain('src="p/shut-new.png"');
    expect(html).not.toContain('ffx on');
    fx.stop();
  });
});
