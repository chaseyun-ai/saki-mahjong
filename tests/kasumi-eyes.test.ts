import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { kasumiAbility, kasumiSuit } from '../src/abilities/kasumi';
import { chooseAction } from '../src/ai/ai';
import { Game } from '../src/engine/game';
import { KS_CUE, KS_SHUT, KS_TIME, SEAL, TALL, WIDE, kasumiEyes, kasumiLayout, kasumiOpenSeconds, kasumiPickHtml } from '../src/ui/kasumiEyes';

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;

// 电脑上的 2.5D、2D 牌桌、手机横屏、手机竖屏
const PAGES: [number, number][] = [
  [1440, 900],
  [1040, 800],
  [844, 390],
  [390, 844],
];

const pick = (o: Partial<Parameters<typeof kasumiPickHtml>[0]> = {}) => kasumiPickHtml({ title: '东2局 0本场', desc: '说明', table: true, age: 0, opened: null, ...o });

describe('石户霞的百目：眼睛怎么摆', () => {
  it('不真画一百只：两种摆法都是十四只，一只对一只', () => {
    expect(WIDE.length).toBe(14);
    expect(TALL.length).toBe(WIDE.length);
    expect(kasumiEyes().length).toBe(WIDE.length);
    expect(KS_CUE.n).toBe(WIDE.length);
  });

  it('每只眼睛整只在画面里，不压中间的印，眼睛之间也不叠', () => {
    for (const [W, H] of PAGES) {
      const { seal, eyes } = kasumiLayout(W, H);
      eyes.forEach((e, i) => {
        const at = `${W}×${H} 第 ${i} 只`;
        // 歪着的眼睛最远伸到半条对角线
        const reach = Math.hypot(e.w, e.h) / 2;
        expect(e.x - e.w / 2, at).toBeGreaterThan(0);
        expect(e.x + e.w / 2, at).toBeLessThan(W);
        expect(e.y - e.h / 2, at).toBeGreaterThan(0);
        expect(e.y + e.h / 2, at).toBeLessThan(H);
        // 印上那圈金线在半径的八成处
        expect(Math.hypot(e.x - seal.x, e.y - seal.y), at).toBeGreaterThan(seal.r * 0.86 + reach * 0.9);
        eyes.slice(i + 1).forEach((o, j) => expect(Math.hypot(e.x - o.x, e.y - o.y), `${at} 和第 ${i + 1 + j} 只`).toBeGreaterThan((e.w + o.w) / 2));
      });
    }
  });

  it('印正下方留给说明和按钮，正上方留给「东几局」', () => {
    for (const [W, H] of PAGES) {
      const { tall, seal, eyes } = kasumiLayout(W, H);
      eyes.forEach((e, i) => {
        const at = `${W}×${H} 第 ${i} 只`;
        const under = Math.abs(e.x - seal.x) < seal.r * 0.9 + e.w / 2;
        // 说明和按钮：印底下约 100 像素高的一块（矮的画面里约 70）
        if (under && e.y > seal.y) expect(e.y - e.h / 2, at).toBeGreaterThan(seal.y + seal.r + (H <= 520 && !tall ? 70 : 100));
        // 局数那一行在最上面 6% 里
        if (Math.abs(e.x - W / 2) < W * 0.16) expect(e.y - e.h / 2, at).toBeGreaterThan(H * 0.06);
      });
    }
  });

  it('离印近的先睁，一圈圈往外；每只都朝着印看', () => {
    const eyes = kasumiEyes();
    for (const [k, spots, seal, aspect] of [
      [0, WIDE, SEAL.wide, 1.6],
      [1, TALL, SEAL.tall, 0.5],
    ] as const) {
      const order = eyes.map((e) => e.order[k]);
      expect([...order].sort((a, b) => a - b)).toEqual(spots.map((_, i) => i));
      const dist = spots.map(([x, y]) => Math.hypot((x - seal[0]) * aspect, y - seal[1]));
      const byOrder = order.map((n, i) => [n, dist[i]]).sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < byOrder.length; i++) expect(byOrder[i][1]).toBeGreaterThanOrEqual(byOrder[i - 1][1]);
    }
    // 横着摆时左边的眼睛往右看、右边的往左看（歪的角度不大，不改左右）
    eyes.forEach((e) => expect(Math.sign(e.gaze[0])).toBe(e.wide[0] < 50 ? 1 : -1));
    // 瞳仁挪得不多，不会挪出眼眶
    eyes.forEach((e) => e.gaze.forEach((v) => expect(Math.abs(v)).toBeLessThanOrEqual(4.2)));
  });

  it('从按下去到发牌不到三秒；上眼睑闭着时正好贴在下眼睑上', () => {
    const k = KS_TIME;
    expect(kasumiOpenSeconds()).toBeCloseTo(k.first + k.step * (WIDE.length - 1) + k.blink + k.hold + k.out, 3);
    expect(kasumiOpenSeconds()).toBeGreaterThan(1.5);
    expect(kasumiOpenSeconds()).toBeLessThan(3);
    // 上眼睑的弧顶在 -38，乘上闭着时的数就是下眼睑的 30
    expect(-38 * KS_SHUT).toBeCloseTo(30, 6);
  });
});

describe('石户霞的百目：发牌前那一页', () => {
  it('闭着眼：中间的印是按钮，写着「绝一门」；有不请神的出路；牌桌建好了才有「先看牌桌」', () => {
    const html = pick();
    expect(html).toContain('class="hm-veil"');
    expect(html).not.toContain('opening');
    expect(html).toMatch(/<button class="hm-seal" data-ui="hm-go"[^>]*>.*绝一门.*<\/button>/s);
    expect(html).toContain('东2局 0本场 · 发牌前');
    expect(html).toMatch(/<button data-ui="pd-go">不请神，直接发牌<\/button>/);
    expect(html).toMatch(/<button data-ui="pd-fold">先看牌桌<\/button>/);
    expect(html.match(/class="hm-eye"/g)?.length).toBe(WIDE.length);
    // 第一局发牌前还没有牌桌：没得看，盖严
    const solo = pick({ table: false });
    expect(solo).toContain('class="hm-veil solo"');
    expect(solo).not.toContain('pd-fold');
    expect(solo).toContain('data-ui="pd-go"');
  });

  it('按下去以后：整页进到睁眼，已经过去的时间写成负的延迟，重画也接着演', () => {
    const html = pick({ opened: 0.5, age: 3 });
    expect(html).toContain('class="hm-veil opening"');
    expect(html).toContain('--hm-t:-0.5s');
    expect(html).toContain('--hm-age:-3s');
    expect(pick()).toContain('--hm-t:0s');
    // 每只眼睛有自己的先后（横着、竖着各一个）
    const delays = [...html.matchAll(/--wd:([\d.]+)s/g)].map((m) => +m[1]);
    expect(delays.length).toBe(WIDE.length);
    expect(Math.min(...delays)).toBeCloseTo(KS_TIME.first, 3);
    expect(Math.max(...delays)).toBeCloseTo(KS_TIME.first + KS_TIME.step * (WIDE.length - 1), 3);
    expect(new Set(delays).size).toBe(WIDE.length);
  });

  it('桌上有做染手的人时写出提醒；名字里的符号不会变成标签；一页里每只眼睛的遮罩各用各的', () => {
    const html = pick({ warn: '小心：<b>松实宥</b>会做染手，绝一门会帮她们' });
    expect(html).toContain('class="hm-warn"');
    expect(html).toContain('&lt;b&gt;松实宥&lt;/b&gt;');
    expect(pick()).not.toContain('hm-warn');
    const ids = [...html.matchAll(/<mask id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(WIDE.length);
    for (const id of ids) expect(html).toContain(`mask="url(#${id})"`);
    // 再画一页，遮罩的名字不和上一页撞
    const again = [...pick().matchAll(/<mask id="([^"]+)"/g)].map((m) => m[1]);
    expect(again.some((id) => ids.includes(id))).toBe(false);
  });
});

describe('石户霞的百目：只在能请神的局出来', () => {
  // 玩家操作的霞坐 0 号位，电脑打完第一局
  function afterFirstRound(seed: number) {
    const seats = ['kasumi', 'hajime', 'tomoki', 'izumi'].map(byId);
    const g = new Game({ seed, players: seats.map((c, i) => ({ name: c.name, ability: c.ability, manual: i === 0 })) });
    expect(g.phase).toBe('turn');
    let n = 0;
    while (g.phase === 'turn' || g.phase === 'calls') {
      if (++n > 5000) throw new Error('第一局没打完');
      const s = g.waitingSeats()[0];
      g.act(s, chooseAction(g, s, seats[s].ai));
    }
    return g;
  }

  it('第一局大家同分：不停在发牌前', () => {
    const seats = ['kasumi', 'hajime', 'tomoki', 'izumi'].map(byId);
    const g = new Game({ seed: 3, players: seats.map((c, i) => ({ name: c.name, ability: c.ability, manual: i === 0 })) });
    expect(g.phase).toBe('turn');
    expect(kasumiAbility.preDeal!(g, 0)[0].enabled).toBe(false);
  });

  it('落后的那一局停在发牌前，选项是「请神」；按下去（选上再发牌）就请神，之后不再问', () => {
    const g = afterFirstRound(3);
    g.players[0].score = 17000;
    g.players[1].score = 33000;
    g.nextRound();
    expect(g.phase).toBe('predeal');
    const opts = kasumiAbility.preDeal!(g, 0);
    expect(opts.map((o) => o.id)).toEqual(['summon']);
    expect(opts[0].enabled).toBe(true);
    kasumiAbility.setPreDeal!(g, 0, ['summon']);
    g.deal();
    expect(g.phase).toBe('turn');
    expect(kasumiSuit(g, 0)).not.toBeNull();
    expect(kasumiAbility.preDeal!(g, 0)).toEqual([]);
  });

  it('不请神（什么都不选就发牌）：这一局照常打，下一局还落后就再问', () => {
    const g = afterFirstRound(3);
    g.players[0].score = 17000;
    g.players[1].score = 33000;
    g.nextRound();
    expect(g.phase).toBe('predeal');
    kasumiAbility.setPreDeal!(g, 0, []);
    g.deal();
    expect(g.phase).toBe('turn');
    expect(kasumiSuit(g, 0)).toBeNull();
    expect(kasumiAbility.preDeal!(g, 0)[0].enabled).toBe(true);
  });
});
