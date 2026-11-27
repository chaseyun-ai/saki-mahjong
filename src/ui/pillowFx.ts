import './pillowFx.css';
import type { TileId } from '../engine/tiles';
import { tileHtml } from './tile';

// 怜的膝枕的演出（盖在牌桌上面的一层，三种视角共用）：
// - seek：枕神怜在后台演算，画面暗下来，写着演算到第几遍
// - show：找到了。牌桌换成和牌那一刻的画面、罩成灰白（这一层的 backdrop-filter），地面从龙华脚下裂开一道带分支的裂缝，
//   每根枝头挂着她这一巡要打的牌（从下往上是第一巡到最后一巡），裂缝的尽头是和了牌；点「确认」以后这一局照着打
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
}

const path = (pts: Pt[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');

// 从 a 裂到 b 的一条折线：中间的点左右错开（越靠近两头错得越少）
function jag(a: Pt, b: Pt, n: number, amp: number, rnd: () => number): Pt[] {
  const out: Pt[] = [a];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  for (let i = 1; i < n; i++) {
    const f = i / n;
    const off = (rnd() - 0.5) * 2 * amp * Math.sin(Math.PI * f) ** 0.6;
    out.push({ x: a.x + dx * f + (-dy / len) * off, y: a.y + dy * f + (dx / len) * off });
  }
  out.push(b);
  return out;
}

// 折线上岔出去的小裂纹
function twigs(pts: Pt[], count: number, len: number, t0: number, dur: number, rnd: () => number, out: Seg[]): void {
  for (let k = 0; k < count; k++) {
    const i = 1 + Math.floor(rnd() * Math.max(1, pts.length - 2));
    const a = pts[i];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const dir = Math.atan2(b.y - a.y, b.x - a.x) + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.7);
    const l = len * (0.5 + rnd() * 0.8);
    const end = { x: a.x + Math.cos(dir) * l, y: a.y + Math.sin(dir) * l };
    out.push({ d: path(jag(a, end, 3, l * 0.16, rnd)), cls: 'twig', t: t0 + dur * (i / pts.length), dur: 0.22 });
  }
}

interface Layout {
  segs: Seg[];
  tips: (Pt & { t: number })[];
  top: Pt & { t: number };
  scale: number;
}

// 裂缝长什么样：主干从画面底部正中（龙华脚下）往上裂，左右交替岔出枝，一枝挂一张牌；枝头分远近两列，上下不挤
function layoutOf(w: number, h: number, n: number, seed: number): Layout {
  const rnd = rng(seed);
  const scale = Math.max(0.62, Math.min(1.5, Math.min(w / 1040, h / 800)));
  const cx = w / 2;
  const y0 = h * 0.985;
  const rows = Math.max(1, Math.ceil(n / 2));
  // 矮的画面（手机横屏）：标题占得多，牌往中间收一点
  const small = h < 560;
  const first = h * (small ? 0.76 : 0.8); // 第一巡的牌挂多高
  const topMin = h * (small ? 0.4 : h < 700 ? 0.35 : 0.3); // 裂缝的尽头（挂和了牌）最高到哪：让开上面的标题
  const dy = rows > 1 ? Math.min(h * 0.12, (first - topMin - h * 0.1) / (rows - 1)) : 0;
  const topY = Math.max(topMin, first - (rows - 1) * dy - h * 0.14);
  // 枝头左右各分几列：一行一行往上排，上下挤了就多分几列错开（同一列的两张牌隔着列数那么多行）
  const tileH = 38 * 1.28 * scale * 1.25;
  const cols = dy <= 0 ? 2 : Math.max(2, Math.min(4, Math.ceil(tileH / dy)));
  const reach = cols === 2 ? [0.3, 0.165] : cols === 3 ? [0.38, 0.14, 0.26] : [0.41, 0.13, 0.32, 0.225];
  // 主干
  const trunk: Pt[] = [];
  const steps = Math.max(8, Math.round((y0 - topY) / (h * 0.045)));
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    trunk.push({ x: cx + (i === 0 || i === steps ? 0 : (rnd() - 0.5) * w * 0.022), y: y0 + (topY - y0) * f });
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
  const grow = 1.15; // 主干裂到头要几秒
  const when = (y: number) => 0.1 + grow * ((y0 - y) / (y0 - topY));
  const segs: Seg[] = [{ d: path(trunk), cls: 'trunk', t: 0.1, dur: grow }];
  twigs(trunk, 5, 46 * scale, 0.1, grow, rnd, segs);
  const tips: Layout['tips'] = [];
  for (let i = 0; i < n; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const row = i >> 1;
    const out = reach[row % cols];
    const far = out > 0.2;
    const tip = {
      x: cx + side * w * out + (rnd() - 0.5) * w * 0.02,
      y: first - row * dy + (rnd() - 0.5) * h * 0.012,
    };
    const ry = Math.min(y0 - h * 0.02, tip.y + h * (far ? 0.085 : 0.06));
    const root = { x: xAt(ry), y: ry };
    const pts = jag(root, tip, far ? 6 : 4, (far ? 15 : 10) * scale, rnd);
    const t = when(ry);
    const dur = far ? 0.42 : 0.3;
    segs.push({ d: path(pts), cls: 'branch', t, dur });
    twigs(pts, far ? 2 : 1, 26 * scale, t, dur, rnd, segs);
    tips.push({ ...tip, t: t + dur - 0.05 });
  }
  return { segs, tips, top: { x: cx, y: topY, t: 0.1 + grow }, scale };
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
        `<g class="${cls}">${lay.segs.map((s) => `<path class="${s.cls}" d="${s.d}" pathLength="1" style="--t:${s.t.toFixed(2)}s;--d:${s.dur.toFixed(2)}s"/>`).join('')}</g>`;
      const tips = data.cuts
        .map((c, i) => {
          const p = lay.tips[i];
          const tag = c.riichi ? '<em>立直</em>' : c.called ? '<em class="dim">被鸣走</em>' : '';
          return `<div class="pl-tip${c.riichi ? ' riichi' : ''}" style="left:${p.x.toFixed(1)}px;top:${p.y.toFixed(1)}px;--t:${p.t.toFixed(2)}s"><span>${i + 1}</span>${tileHtml(c.tile, { size: 'pond' })}${tag}</div>`;
        })
        .join('');
      el.classList.toggle('still', !animate);
      el.style.setProperty('--ps', lay.scale.toFixed(3));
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
