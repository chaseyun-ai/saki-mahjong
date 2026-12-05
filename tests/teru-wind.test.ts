import { describe, expect, it } from 'vitest';
import { type TeruCount, teruCountPop, teruTagHtml, teruWindHtml } from '../src/ui/teruWind';

// 宫永照连和的计数器（src/ui/teruWind.ts）：自己头像上面的龙卷风、别家头像上的小标签

const PTS = [1000, 2000, 3900, 5200, 8000, 12000, 18000, 24000];
const at = (level: number, more: Partial<TeruCount> = {}): TeruCount => ({ level, last: level ? PTS[level - 1] : 0, streak: PTS.slice(0, level), kiki: 0, kikiMax: 8, broke: null, ...more });
const count = (html: string, cls: string): number => html.split(`class="${cls}`).length - 1;

describe('照的龙卷风（自己打照）', () => {
  it('和一次多一圈，最上面再虚着一圈是下一次要添的；满八圈就不再虚着', () => {
    for (let level = 1; level <= 8; level++) {
      const html = teruWindHtml(at(level));
      expect(count(html, 'tw-arc')).toBe(level);
      expect(count(html, 'tw-next')).toBe(level < 8 ? 1 : 0);
    }
  });

  it('标签写连和几次、这一局要超过多少点', () => {
    const html = teruWindHtml(at(5));
    expect(html).toContain('<b>5</b>连和<em>&gt;8000</em>');
  });

  it('没起胡、连和断了：没有风，只剩一枚标签', () => {
    const idle = teruWindHtml(at(0));
    expect(idle).not.toContain('<svg');
    expect(idle).toContain('teru-wind idle');
    expect(idle).toContain('起胡');
    const broken = teruWindHtml(at(0, { broke: '别人和了' }));
    expect(broken).not.toContain('<svg');
    expect(broken).toContain('teru-wind broken');
    expect(broken).toContain('连和断了');
  });

  it('叽叽叽：自摸几次亮几颗，亮满了整排变金色', () => {
    expect(count(teruWindHtml(at(3, { kiki: 3 })), 'on')).toBe(3);
    expect(teruWindHtml(at(3, { kiki: 3 }))).not.toContain('tw-kiki full');
    expect(teruWindHtml(at(3, { kiki: 8 }))).toContain('tw-kiki full');
  });
});

describe('照的小标签（别家的照）', () => {
  it('头像上的那一枚是能力小标签，写连和几次、要超过多少点，带弹出的说明', () => {
    const html = teruTagHtml(at(3));
    expect(html).toContain('class="badge teru-tag has-pop"');
    expect(html).toContain('<b>3</b>连和<em>&gt;3900</em>');
    expect(html).toContain('badge-pop');
  });

  it('3D 名牌里的那一枚不是头像上的小标签', () => {
    const html = teruTagHtml(at(3), true);
    expect(html).toContain('class="teru-tag tt-plate has-pop"');
    expect(html).not.toContain('class="badge ');
  });

  it('没起胡写「起胡」，断了写「连和断了」', () => {
    expect(teruTagHtml(at(0))).toContain('>起胡<');
    expect(teruTagHtml(at(0, { broke: '流局' }))).toContain('>连和断了<');
  });
});

describe('弹出的说明', () => {
  it('连和中：每一次多少点、这一局要超过多少、叽叽叽几次', () => {
    const pop = teruCountPop(at(3, { kiki: 2 }));
    expect(pop.title).toBe('连和 3 次');
    expect(pop.lines[0]).toBe('1000 → 2000 → 3900');
    expect(pop.lines[1]).toContain('比 3900 点高');
    expect(pop.lines[2]).toContain('叽叽叽 2/8');
  });

  it('断了写原因；叽叽叽满了写下一局九莲宝灯', () => {
    const pop = teruCountPop(at(0, { broke: '别人和了', kiki: 8 }));
    expect(pop.title).toBe('连和断了');
    expect(pop.lines[0]).toContain('别人和了');
    expect(pop.lines[1]).toContain('下一局配牌就是九莲宝灯');
  });
});
