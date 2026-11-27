import './pillowFx.css';
import type { TileId } from '../engine/tiles';
import { tileHtml } from './tile';

// 怜的膝枕的演出（盖在牌桌上面的一层，三种视角共用）：
// - seek：枕神怜在后台演算，画面暗下来，写着演算到第几遍
// - show：找到了。牌桌换成和牌那一刻的画面、罩成灰白（这一层的 backdrop-filter），地面从龙华脚下裂开一棵粉色的树（带分支的裂缝），
//   下粗上细，每根枝头挂着她这一巡要打的牌（从下往上是第一巡到最后一巡，下面的枝长、往上一根比一根短），树梢是和了牌；
//   点「确认」以后这一局照着打
// - none：没找到。枕神怜摆摆手（现在是占位的小人，之后换成人偶的动画：换掉 mascotSvg 就行）
// 牌局怎么演算在 src/ai/pillow.ts，这里只管画

export interface PillowShow {
  color: string; // 龙华的颜色
  cuts: { tile: TileId; riichi: boolean; called: boolean }[]; // 她每一巡打的牌
  calls: string[]; // 路上鸣的牌（「碰」「吃」「杠」），按先后
  winTile: TileId;
  how: string; // 「自摸」或者「荣和 · 某某打的」
  summary: string; // 几番几符、多少点
  yaku: string[];
  tries: number; // 演算了几遍
}

// 小随机数：同一条路线每次裂出来的样子一样
function rng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Pt {
  x: number;
  y: number;
}
interface Seg {
  d: string;
  cls: string; // trunk、branch、twig
  t: number; // 几秒后开始裂
  dur: number;
  w?: number; // 粗细（这一类标准粗细的几倍）：主干下粗上细，枝靠主干的一头粗
}

const path = (pts: Pt[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');

// 从 a 裂到 b 的一条折线：中间的点左右错开（越靠近两头错得越少）；bow 是往上拱多少（枝条从主干长出来先往上拱）
function jag(a: Pt, b: Pt, n: number, amp: number, rnd: () => number, bow = 0): Pt[] {
  const out: Pt[] = [a];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  for (let i = 1; i < n; i++) {
    const f = i / n;
    const off = (rnd() - 0.5) * 2 * amp * Math.sin(Math.PI * f) ** 0.6;
    out.push({ x: a.x + dx * f + (-dy / len) * off, y: a.y + dy * f + (dx / len) * off - bow * Math.sin(Math.PI * f) });
  }
  out.push(b);
  return out;
}

// 一条折线一小段一小段地画：粗细从 w0 渐渐变到 w1；裂开的时间按长度分（ease 把整条的快慢变一变）
function taper(pts: Pt[], cls: string, w0: number, w1: number, t0: number, dur: number, out: Seg[], ease = (f: number) => f): void {
  const lens = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y));
  const total = lens.reduce((a, b) => a + b, 0) || 1;
  let at = 0;
  for (let i = 0; i < lens.length; i++) {
    const f0 = at / total;
    at += lens[i];
    const f1 = at / total;
    const a = ease(f0);
    const b = ease(f1);
    out.push({ d: path([pts[i], pts[i + 1]]), cls, t: t0 + dur * a, dur: Math.max(0.01, dur * (b - a)), w: w0 + (w1 - w0) * ((f0 + f1) / 2) });
  }
}

// 折线上岔出去的小裂纹：只在第 from 到 to 个点之间岔；when(i) 是裂到第 i 个点的时候
function twigs(pts: Pt[], count: number, len: number, when: (i: number) => number, rnd: () => number, out: Seg[], from = 1, to = pts.length - 2): void {
  for (let k = 0; k < count; k++) {
    const i = Math.min(pts.length - 2, from + Math.floor(rnd() * Math.max(1, to - from + 1)));
    const a = pts[i];
    const b = pts[i + 1];
    const dir = Math.atan2(b.y - a.y, b.x - a.x) + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.7);
    const l = len * (0.5 + rnd() * 0.8);
    const end = { x: a.x + Math.cos(dir) * l, y: a.y + Math.sin(dir) * l };
    out.push({ d: path(jag(a, end, 3, l * 0.16, rnd)), cls: 'twig', t: when(i), dur: 0.22 });
  }
}

interface Layout {
  segs: Seg[];
  tips: (Pt & { t: number })[];
  top: Pt & { t: number };
  scale: number;
  tipScale: number; // 枝头的牌缩多少（牌多、挤的时候缩一点）
}

// 树长什么样：主干从画面底部正中（龙华脚下）往上长，下粗上细，树梢挂和了牌。
// 一巡一根枝，左右交替往上：第一巡在最下面、枝最长，往上一根比一根短（像一棵树）
function layoutOf(w: number, h: number, n: number, seed: number): Layout {
  const rnd = rng(seed);
  const scale = Math.max(0.62, Math.min(1.5, Math.min(w / 1040, h / 800)));
  const cx = w / 2;
  const y0 = h * 0.985;
  // 矮的画面（手机横屏）：标题占得多，牌往中间收一点
  const small = h < 560;
  // 枝头挂的牌（pond 牌 28×38 连底边，放大 1.28 倍）
  const tileW = 28 * 1.28 * scale;
  const tileH = 40 * 1.28 * scale;
  const first = h * (small ? 0.78 : 0.8); // 第一巡的牌（最下面、最长的那根枝）挂多高
  const topMin = h * (small ? 0.4 : h < 700 ? 0.35 : 0.3); // 树梢（挂和了牌）最高到哪：让开上面的标题
  const gapWin = Math.max(h * 0.085, 74 * scale); // 最上面一张牌和树梢的和了牌隔多远
  const m = Math.max(1, n - 1);
  // 一巡往上一级：牌少时不拉太开，牌多时挤一点
  const step = n > 1 ? Math.max(0, Math.min(h * 0.095, (first - topMin - gapWin) / m)) : 0;
  const topY = Math.max(topMin, first - step * m - gapWin);
  // 枝长：最下面最长，往上一根比一根短。树矮（牌少）的时候也不铺太宽，看着还是一棵树
  const lMax = Math.max(tileW, Math.min(w * 0.42, w / 2 - tileW * 0.65 - 10, (first - topY) * 1.1 + w * 0.06));
  const lMin = Math.min(lMax * 0.45, Math.max(w * 0.06, tileW * 0.5 + 30 * scale));
  const drop = (lMax - lMin) / m; // 往上一级短多少
  // 同一边上下两张牌隔两级：上下、左右都挤了就把牌缩小一点（最多缩到 0.72）
  const fit = n > 2 ? Math.max((2 * step) / (tileH * 1.08), (2 * drop) / (tileW * 1.12)) : 1;
  const tipScale = Math.max(0.72, Math.min(1, fit));
  // 主干
  const trunk: Pt[] = [];
  const steps = Math.max(10, Math.round((y0 - topY) / (h * 0.032)));
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    trunk.push({ x: cx + (i === 0 || i === steps ? 0 : (rnd() - 0.5) * w * 0.018 * (1 - 0.5 * f)), y: y0 + (topY - y0) * f });
  }
  const xAt = (y: number) => {
    for (let i = 1; i < trunk.length; i++) {
      if (y >= trunk[i].y) {
        const a = trunk[i - 1];
        const b = trunk[i];
        const f = (y - a.y) / (b.y - a.y || 1);
        return a.x + (b.x - a.x) * f;
      }
    }
    return cx;
  };
  const grow = 1.25; // 主干长到头要几秒：开头快，越往上越慢
  const ease = (f: number) => 1 - (1 - f) ** 1.6;
  const when = (y: number) => 0.1 + grow * ease(Math.min(1, Math.max(0, (y0 - y) / (y0 - topY))));
  const segs: Seg[] = [];
  // 主干下粗上细：底下比原来粗一点，到树梢只剩一半不到
  taper(trunk, 'trunk', 1.4, 0.42, 0.1, grow, segs, ease);
  twigs(trunk, 4, 40 * scale, (i) => when(trunk[i].y), rnd, segs, 1, Math.max(1, Math.floor(steps * 0.55)));
  const tips: Layout['tips'] = [];
  for (let i = 0; i < n; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const f = i / m;
    const len = lMax - drop * i + (rnd() - 0.5) * Math.min(drop * 0.5, w * 0.012);
    const tip = { x: cx + side * len, y: first - step * i + (rnd() - 0.5) * Math.min(step * 0.3, h * 0.01) };
    // 枝从主干上比牌低一点的地方长出来，往外往上拱着伸到牌那里：越长的枝，根越低
    const ry = Math.min(y0 - h * 0.035, tip.y + Math.max(h * 0.025, len * 0.26));
    const root = { x: xAt(ry), y: ry };
    const long = len > lMax * 0.55;
    const pts = jag(root, tip, long ? 6 : 4, (long ? 13 : 8) * scale, rnd, len * 0.07);
    const t = when(ry);
    const dur = 0.2 + 0.3 * (len / lMax);
    // 下面的枝粗一点，往上细；每根枝靠主干的一头粗、枝头细
    const w0 = 1.15 - 0.4 * f;
    taper(pts, 'branch', w0, w0 * 0.5, t, dur, segs);
    twigs(pts, len > lMax * 0.6 ? 2 : len > lMax * 0.3 ? 1 : 0, 24 * scale, (k) => t + dur * (k / (pts.length - 1)), rnd, segs);
    tips.push({ ...tip, t: t + dur - 0.05 });
  }
  return { segs, tips, top: { x: cx, y: topY, t: 0.1 + grow }, scale, tipScale };
}

// 占位的吉祥物：小小的枕神怜坐在枕头上摆手。之后换成人偶的动画
const mascotSvg = `<svg class="pm-doll" viewBox="0 0 200 220" aria-hidden="true">
  <ellipse cx="100" cy="206" rx="62" ry="8" fill="#000" opacity=".28"/>
  <g class="pm-bob">
    <rect x="40" y="150" width="120" height="44" rx="20" fill="#f4efe6" stroke="#cdbfa8" stroke-width="3"/>
    <path d="M70 150c8 10 52 10 60 0" fill="none" stroke="#cdbfa8" stroke-width="3"/>
    <path d="M72 160c0-34 12-52 28-52s28 18 28 52z" fill="#fff" stroke="#b9c7d6" stroke-width="3"/>
    <path d="M90 118l10 12 10-12" fill="none" stroke="#d6566a" stroke-width="4" stroke-linecap="round"/>
    <g class="pm-arm"><path d="M124 126c14-8 22-22 26-38" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round"/><path d="M124 126c14-8 22-22 26-38" fill="none" stroke="#b9c7d6" stroke-width="2" stroke-linecap="round" opacity=".6"/><circle cx="151" cy="84" r="9" fill="#ffe3cf" stroke="#d9a98c" stroke-width="2"/></g>
    <path d="M76 128c-12-4-20-14-24-26" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round"/>
    <circle cx="51" cy="100" r="8" fill="#ffe3cf" stroke="#d9a98c" stroke-width="2"/>
    <circle cx="100" cy="72" r="44" fill="#ffe3cf" stroke="#d9a98c" stroke-width="2.5"/>
    <path d="M56 76c-6-44 30-58 46-56 30 0 50 22 44 58-6-18-16-28-30-32-18 10-42 12-60 30z" fill="#6b4a3a"/>
    <path d="M56 74c-4 22 0 38 8 46M144 76c4 20 0 36-8 44" fill="none" stroke="#6b4a3a" stroke-width="9" stroke-linecap="round"/>
    <path d="M78 80q7-7 14 0M108 80q7-7 14 0" fill="none" stroke="#4a3328" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M92 96q8 6 16 0" fill="none" stroke="#b5564e" stroke-width="3" stroke-linecap="round"/>
    <ellipse cx="76" cy="92" rx="7" ry="4" fill="#ff9d9d" opacity=".55"/><ellipse cx="124" cy="92" rx="7" ry="4" fill="#ff9d9d" opacity=".55"/>
  </g>
</svg>`;

export class PillowFx {
  private el: HTMLElement | null = null;
  private relayout: (() => void) | null = null;

  constructor(private readonly host: HTMLElement) {}

  get active(): boolean {
    return !!this.el;
  }

  private mount(cls: string, color: string, html: string): HTMLElement {
    this.clear();
    const el = document.createElement('div');
    el.className = `pillow-layer ${cls}`;
    el.style.setProperty('--c', color);
    el.innerHTML = html;
    this.host.appendChild(el);
    this.el = el;
    return el;
  }

  // 演算中
  seek(color: string): void {
    this.mount(
      'seek',
      color,
      `<div class="pl-box"><div class="pl-ring"><i></i><i></i><i></i></div><b>怜的膝枕</b><span>枕神怜正在把这一局提前打完……</span><small data-r="tries">第 1 遍</small></div>`,
    );
  }

  count(n: number): void {
    const el = this.el?.querySelector('[data-r="tries"]');
    if (el) el.textContent = `第 ${Math.max(1, n)} 遍`;
  }

  // 找到了：裂地，枝头挂牌，等玩家点确认
  show(data: PillowShow, onOk: () => void): void {
    const el = this.mount('show', data.color, '');
    const seed = data.cuts.reduce((a, c) => (a * 31 + c.tile + 7) >>> 0, 17);
    const draw = (animate: boolean) => {
      const w = el.clientWidth || window.innerWidth;
      const h = el.clientHeight || window.innerHeight;
      const lay = layoutOf(w, h, data.cuts.length, seed);
      const layer = (cls: string) =>
        `<g class="${cls}">${lay.segs.map((s) => `<path class="${s.cls}" d="${s.d}" pathLength="1" style="--t:${s.t.toFixed(3)}s;--d:${s.dur.toFixed(3)}s${s.w ? `;--w:${s.w.toFixed(2)}` : ''}"/>`).join('')}</g>`;
      const tips = data.cuts
        .map((c, i) => {
          const p = lay.tips[i];
          const tag = c.riichi ? '<em>立直</em>' : c.called ? '<em class="dim">被鸣走</em>' : '';
          return `<div class="pl-tip${c.riichi ? ' riichi' : ''}" style="left:${p.x.toFixed(1)}px;top:${p.y.toFixed(1)}px;--t:${p.t.toFixed(2)}s"><span>${i + 1}</span>${tileHtml(c.tile, { size: 'pond' })}${tag}</div>`;
        })
        .join('');
      el.classList.toggle('still', !animate);
      el.style.setProperty('--ps', lay.scale.toFixed(3));
      el.style.setProperty('--ts', lay.tipScale.toFixed(3));
      el.innerHTML = `
        <svg class="pl-crack" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">${layer('pl-rim')}${layer('pl-dark')}${layer('pl-glow')}${layer('pl-core')}</svg>
        ${tips}
        <div class="pl-win" style="left:${lay.top.x.toFixed(1)}px;top:${lay.top.y.toFixed(1)}px;--t:${lay.top.t.toFixed(2)}s">${tileHtml(data.winTile, { size: 'hand' })}<b>${data.how}</b></div>
        <div class="pl-head"><b>怜的膝枕</b><span>枕神怜演算了 ${data.tries} 遍，看到了这一局的和牌：第 ${data.cuts.length + (data.how.startsWith('自摸') ? 1 : 0)} 巡 ${data.how}</span><span class="pl-sum">${data.summary}${data.yaku.length ? ` · ${data.yaku.join('、')}` : ''}</span><small>枝头挂的是她每一巡要打的牌，从下往上${data.calls.length ? `；路上要鸣牌：${data.calls.join("、")}` : ''}</small></div>
        <div class="pl-foot"><button class="primary" data-pl="ok">确认，照这条路线打<small>这一局不能取消</small></button></div>`;
      el.querySelector<HTMLElement>('[data-pl="ok"]')?.addEventListener('click', onOk, { once: true });
    };
    draw(true);
    // 窗口大小变了：照新的大小重画一遍（不再放一遍裂开的动画）
    this.relayout = () => draw(false);
    window.addEventListener('resize', this.relayout);
  }

  // 没找到：枕神怜摆摆手。点一下或者等几秒就过去
  none(color: string, tries: number, onDone: () => void): void {
    const el = this.mount(
      'none',
      color,
      `<div class="pl-box"><div class="pm-wrap">${mascotSvg}<div class="pm-say">不行不行～</div></div><b>这一局找不到和牌的打法</b><span>枕神怜演算了 ${tries} 遍，怎么打都和不了。这一局自己打吧</span><small class="pm-note">人偶动画占位</small><button class="primary" data-pl="ok">知道了</button></div>`,
    );
    let gone = false;
    const done = () => {
      if (gone) return;
      gone = true;
      window.clearTimeout(timer);
      onDone();
    };
    const timer = window.setTimeout(done, 6000);
    el.querySelector<HTMLElement>('[data-pl="ok"]')?.addEventListener('click', done);
  }

  clear(): void {
    if (this.relayout) window.removeEventListener('resize', this.relayout);
    this.relayout = null;
    this.el?.remove();
    this.el = null;
  }
}
