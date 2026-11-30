import { describe, expect, it } from 'vitest';
import type { RoundResult, WinInfo } from '../src/engine/game';
import type { SeenStep } from '../src/ui/foresee';
import { tokiActHtml, tokiBarHtml, tokiStepsHtml } from '../src/ui/tokiBar';

// 怜坐 0 号位
const NAMES = ['你', '宫永咲', '松实玄', '竹井久'];
const name = (s: number) => NAMES[s];
const win = (seat: number, from: number | null) => ({ seat, from }) as unknown as WinInfo;
const end = (kind: RoundResult['kind'], wins: WinInfo[] = [], reason?: string): SeenStep => ({ kind: 'end', result: { kind, wins, reason, tenpai: [], deltas: [] } });
// 一格一格拆开：[class, 里面的字（牌画不算）]
const chips = (html: string) =>
  [...html.matchAll(/<span class="tk-step([^"]*)">(.*?)<\/span>(?=<span class="tk-step|$)/g)].map((m) => [m[1].trim(), m[2].replace(/<div class="tile[\s\S]*?<\/div><\/div>/g, '[牌]').replace(/<[^>]+>/g, '')]);

describe('园城寺怜：手牌上面那一条', () => {
  it('演算的经过一格一件事：谁、打/摸/鸣、哪张；自己的格子单独上色', () => {
    const steps: SeenStep[] = [
      { kind: 'discard', seat: 0, tile: 104, riichi: false },
      { kind: 'discard', seat: 1, tile: 117, riichi: true },
      { kind: 'call', seat: 2, call: '碰' },
      { kind: 'ability', seat: 3, text: '恶待' },
      { kind: 'canRon', tile: 128, from: 3 },
      { kind: 'draw', tile: 47 },
    ];
    expect(chips(tokiStepsHtml(steps, name, 0, false))).toEqual([
      ['mine', '你打[牌]'],
      ['', '宫永咲立直打[牌]'],
      ['hot', '松实玄碰！'],
      ['quiet', '竹井久恶待'],
      ['good', '你能荣和[牌]'],
      ['mine', '你摸[牌]'],
    ]);
    // 摸到的能自摸
    expect(chips(tokiStepsHtml([{ kind: 'draw', tile: 47 }], name, 0, true))).toEqual([['mine', '你自摸！摸[牌]']]);
  });

  it('一局结束：流局写原因；和牌一家一格，你放铳的标红', () => {
    expect(chips(tokiStepsHtml([end('exhaustive')], name, 0, false))).toEqual([['quiet', '流局荒牌流局']]);
    expect(chips(tokiStepsHtml([end('abortive', [], '四风连打')], name, 0, false))).toEqual([['quiet', '流局四风连打']]);
    expect(chips(tokiStepsHtml([end('win', [win(1, 0), win(2, 3), win(3, null)])], name, 0, false))).toEqual([
      ['bad', '宫永咲荣和（你放铳）'],
      ['hot', '松实玄荣和 竹井久'],
      ['hot', '竹井久自摸'],
    ]);
  });

  it('平时只有「你下一张」（包在 data-r="fs" 里，指着手牌时换）；退出以后后面接着上次演算，变暗', () => {
    const plain = tokiBarHtml({ next: '你下一张X', tip: '别人的能力已经算在里面' });
    expect(plain).toContain('<span class="tk-next" data-r="fs">你下一张X</span>');
    expect(plain).not.toContain('tk-steps');
    expect(plain).not.toContain('tk-sep');
    expect(plain).toContain('<span class="tk-tip">别人的能力已经算在里面</span>');
    expect(plain).toMatch(/^<div class="tk-bar" /);
    const after = tokiBarHtml({ next: '你下一张X', head: '上次演算', steps: 'S', last: true, tip: 't' });
    expect(after).toContain('<i class="tk-sep"></i><span class="tk-steps dim"><b>上次演算</b>S</span>');
    // 上一局同一回合看了两次：这一局没有按钮，「你下一张」后面写一句为什么
    expect(tokiBarHtml({ next: '你下一张X', off: '这一局不能看下一巡', tip: 't' })).toContain('<span class="tk-next" data-r="fs">你下一张X</span><small class="tk-off">这一局不能看下一巡</small><span class="tk-tip">');
  });

  it('演算中：没有「你下一张」，描绿边，小标题后面是经过', () => {
    const html = tokiBarHtml({ head: '演算结束', steps: 'S', on: true, tip: '演算里你不鸣牌' });
    expect(html).toMatch(/^<div class="tk-bar on" /);
    expect(html).not.toContain('tk-next');
    expect(html).not.toContain('tk-sep');
    expect(html).toContain('<span class="tk-steps"><b>演算结束</b>S</span>');
  });

  it('立直那一排的按钮：看下一巡、再看一次（下一局不能用）、退出演算，按下去和原来角上的按钮一样', () => {
    expect(tokiActHtml('look')).toMatch(/^<button class="act skill-act toki" data-ui="deep"[^>]*>看下一巡<\/button>$/);
    expect(tokiActHtml('again')).toMatch(/^<button class="act skill-act toki" data-ui="deep"[^>]*>再看一次<small>下一局不能用<\/small><\/button>$/);
    expect(tokiActHtml('exit')).toMatch(/^<button class="act skill-act toki" data-ui="deep-exit"[^>]*>退出演算<\/button>$/);
  });
});
