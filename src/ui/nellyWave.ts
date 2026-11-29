import './nellyWave.css';

// 涅莉（运势曲线版）的画面：发牌前的运势曲线面板（拖一局、叠紫峰）、技能栏里的小曲线和七副骑士盔甲、骑士碎掉的演出。
// 都是 DOM + SVG，三种视角共用

export interface CurveView {
  luck: number[];
  base?: number[]; // 自然生成的（面板上拖动过的局画一条淡虚线标出原来的位置）
  red: number; // 红线
  top: number; // 最高到多高
  floor: number; // 最低到多低
  at?: number; // 现在是第几局（技能栏里亮这一局，前面打过的淡掉）
  purple: number | null; // 紫峰在哪一局
  edited?: number | null; // 动过的那一局
  dealer?: boolean[]; // 她坐庄的局（面板上标「庄」）
  turns?: (number | null)[]; // 快慢版：正红、紫峰第几巡自摸三倍满（面板上写在点的上面）
}

// 第几局（东 1 是 0）写成字：东1、东2……南4
export const slotName = (i: number) => `${'东南西北'[Math.floor(i / 4)]}${(i % 4) + 1}`;

interface Geo {
  W: number;
  H: number;
  l: number;
  r: number;
  t: number;
  b: number;
}
// 发牌前的大面板、技能栏里的小曲线
const PANEL: Geo = { W: 640, H: 280, l: 46, r: 14, t: 18, b: 46 };
const MINI: Geo = { W: 208, H: 62, l: 4, r: 4, t: 7, b: 7 };

const f = (x: number) => Math.round(x * 10) / 10;
const xAt = (geo: Geo, n: number, i: number) => geo.l + ((i + 0.5) * (geo.W - geo.l - geo.r)) / n;
const yAt = (geo: Geo, v: CurveView, x: number) => geo.t + ((v.top - x) / (v.top - v.floor)) * (geo.H - geo.t - geo.b);

// 几个点连成一条平滑的波浪（Catmull-Rom 换成三次贝塞尔）
function smooth(pts: [number, number][]): string {
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d;
}

// 曲线（两头平着伸到边上，看起来是一整条波浪）
function wavePath(geo: Geo, v: CurveView, luck: number[]): { line: string; area: string } {
  const n = luck.length;
  const pts: [number, number][] = luck.map((x, i) => [xAt(geo, n, i), yAt(geo, v, x)]);
  const all: [number, number][] = [[geo.l, pts[0][1]], ...pts, [geo.W - geo.r, pts[n - 1][1]]];
  const line = smooth(all);
  const zero = f(yAt(geo, v, 0));
  return { line, area: `${line} L${geo.W - geo.r} ${zero} L${geo.l} ${zero} Z` };
}

// 曲线里面那一层（拖的时候只换这一层，外面的 <svg> 不动，鼠标不会断）
function curveInner(v: CurveView, geo: Geo, id: string, big: boolean): string {
  const n = v.luck.length;
  const zero = f(yAt(geo, v, 0));
  const red = f(yAt(geo, v, v.red));
  const L = geo.l;
  const R = geo.W - geo.r;
  const { line, area } = wavePath(geo, v, v.luck);
  const colW = (R - L) / n;
  let out = `<defs><clipPath id="${id}-up"><rect x="0" y="0" width="${geo.W}" height="${zero}"/></clipPath><clipPath id="${id}-dn"><rect x="0" y="${zero}" width="${geo.W}" height="${geo.H - zero}"/></clipPath></defs>`;
  // 红线以上是正红的地方
  out += `<rect class="nc-redzone" x="${L}" y="${geo.t}" width="${f(R - L)}" height="${f(red - geo.t)}"/>`;
  // 每一局一格：现在这一局亮一点，打过的淡掉；她坐庄的局底下标「庄」
  for (let i = 0; i < n; i++) {
    const x = L + i * colW;
    const cls = v.at === i ? ' now' : v.at !== undefined && i < v.at ? ' past' : '';
    out += `<rect class="nc-col${cls}${i % 2 ? ' odd' : ''}" x="${f(x)}" y="${geo.t}" width="${f(colW)}" height="${f(geo.H - geo.t - geo.b)}"/>`;
  }
  if (big && n > 4) out += `<line class="nc-half" x1="${f(L + 4 * colW)}" x2="${f(L + 4 * colW)}" y1="${geo.t}" y2="${geo.H - geo.b}"/>`;
  out += `<line class="nc-zero" x1="${L}" x2="${R}" y1="${zero}" y2="${zero}"/><line class="nc-red" x1="${L}" x2="${R}" y1="${red}" y2="${red}"/>`;
  if (big) out += `<text class="nc-axis" x="${L - 8}" y="${zero + 4}">0</text><text class="nc-axis red" x="${L - 8}" y="${red + 4}">红线</text>`;
  out += `<path class="nc-area up" d="${area}" clip-path="url(#${id}-up)"/><path class="nc-area dn" d="${area}" clip-path="url(#${id}-dn)"/>`;
  // 调过的曲线：原来的整条曲线画成淡淡的虚线；拖的那一局原来的位置画个虚圈
  if (big && v.base && v.base.some((b, i) => Math.abs(b - v.luck[i]) > 0.005)) out += `<path class="nc-ghost" d="${wavePath(geo, v, v.base).line}"/>`;
  const e = v.edited;
  if (big && v.base && e !== null && e !== undefined && Math.abs(v.base[e] - v.luck[e]) > 0.005) out += `<line class="nc-was-line" x1="${f(xAt(geo, n, e))}" x2="${f(xAt(geo, n, e))}" y1="${f(yAt(geo, v, v.base[e]))}" y2="${f(yAt(geo, v, v.luck[e]))}"/><circle class="nc-was" cx="${f(xAt(geo, n, e))}" cy="${f(yAt(geo, v, v.base[e]))}" r="6"/>`;
  out += `<path class="nc-line" d="${line}"/>`;
  for (let i = 0; i < n; i++) {
    const x = f(xAt(geo, n, i));
    const y = f(yAt(geo, v, v.luck[i]));
    const kind = v.purple === i ? ' purple' : v.luck[i] >= v.red ? ' red' : v.luck[i] < 0 ? ' low' : '';
    const st = (v.at === i ? ' now' : v.at !== undefined && i < v.at ? ' past' : '') + (v.edited === i ? ' edited' : '');
    const r = big ? (v.purple === i ? 10 : 7.5) : v.at === i ? 4.6 : 3.2;
    out += `<g class="nc-pt${kind}${st}" data-i="${i}">${big ? `<circle class="hit" cx="${x}" cy="${y}" r="20"/>` : ''}${v.at === i && !big ? `<circle class="ring" cx="${x}" cy="${y}" r="${r + 3}"/>` : ''}<circle class="dot" cx="${x}" cy="${y}" r="${r}"/></g>`;
    if (big) {
      out += `<text class="nc-lab${kind}" x="${x}" y="${geo.H - geo.b + 18}">${slotName(i)}</text>`;
      if (v.dealer?.[i]) out += `<text class="nc-deal" x="${x}" y="${geo.H - geo.b + 36}">庄</text>`;
      if (v.purple === i) out += `<text class="nc-tag purple" x="${x}" y="${y - 16}">紫峰${v.turns?.[i] ? `·${v.turns[i]}巡` : ''}</text>`;
      else if (v.turns?.[i]) out += `<text class="nc-tag turn" x="${x}" y="${y - 15}">${v.turns[i]}巡</text>`;
    }
  }
  return out;
}

// 发牌前的运势曲线面板：整张图（data-curve-edit 的能拖）
export function curvePanelSvg(v: CurveView, editable: boolean): string {
  return `<svg class="nc-svg panel" viewBox="0 0 ${PANEL.W} ${PANEL.H}" role="img" aria-label="运势曲线" ${editable ? 'data-curve-edit="1"' : ''}>${curveInner(v, PANEL, 'ncp', true)}</svg>`;
}

// 技能栏里的小曲线：现在这一局亮着
export function curveMiniSvg(v: CurveView): string {
  return `<svg class="nc-svg mini" viewBox="0 0 ${MINI.W} ${MINI.H}" aria-hidden="true">${curveInner(v, MINI, 'ncm', false)}</svg>`;
}

export interface CurveDragOpts {
  // 现在面板上的曲线（拖的时候照它重画）
  view(): CurveView | null;
  // 按下第 i 局：能不能拖（玩家面板上都能拖；按下别的局时把上一局放回去）
  start(i: number): boolean;
  // 拖到 v（每次移动都调；面板跟着重画曲线那一层）
  move(i: number, v: number): void;
  // 松手：整个面板重画（规矩对不对、正红几个、能不能开始）
  end(): void;
}

// 面板上拖一局的点：按下哪一格就拖哪一局，上下拖改这一局的运势（0.05 一格）
export function initCurveDrag(root: HTMLElement, opts: CurveDragOpts): void {
  root.addEventListener('pointerdown', (e) => {
    const svg = (e.target as Element).closest?.('svg[data-curve-edit]') as SVGSVGElement | null;
    const v0 = svg && opts.view();
    if (!svg || !v0) return;
    const box = svg.getBoundingClientRect();
    const sx = (e.clientX - box.left) * (PANEL.W / box.width);
    const n = v0.luck.length;
    const i = Math.floor(((sx - PANEL.l) / (PANEL.W - PANEL.l - PANEL.r)) * n);
    if (i < 0 || i >= n || !opts.start(i)) return;
    e.preventDefault();
    svg.setPointerCapture?.(e.pointerId);
    svg.classList.add('dragging');
    const valueAt = (clientY: number) => {
      const b = svg.getBoundingClientRect();
      const y = (clientY - b.top) * (PANEL.H / b.height);
      const v = v0.top - ((y - PANEL.t) / (PANEL.H - PANEL.t - PANEL.b)) * (v0.top - v0.floor);
      return Math.max(v0.floor, Math.min(v0.top, Math.round(v * 20) / 20));
    };
    const redraw = (clientY: number) => {
      opts.move(i, valueAt(clientY));
      const v = opts.view();
      if (v) svg.innerHTML = curveInner(v, PANEL, 'ncp', true);
    };
    const up = () => {
      svg.removeEventListener('pointermove', onMove);
      svg.removeEventListener('pointerup', up);
      svg.removeEventListener('pointercancel', up);
      svg.classList.remove('dragging');
      opts.end();
    };
    const onMove = (ev: PointerEvent) => redraw(ev.clientY);
    svg.addEventListener('pointermove', onMove);
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    redraw(e.clientY);
  });
}

// ---------- 七姐妹：骑士盔甲 ----------

// 打碎骑士的人：咲（花瓣）、淡（星海）、稳乃（山神之火），别人是一般的碎裂
export type KnightBreak = 'petal' | 'star' | 'fire' | 'shard';
export const knightBreakOf = (id: string): KnightBreak => (id === 'saki' ? 'petal' : id === 'awai' ? 'star' : id === 'shizuno' ? 'fire' : 'shard');

// 一副骑士盔甲（viewBox 0 0 40 48）：头盔、护面的一道缝、透气孔、顶上一缕红缨；碎掉的加几道裂纹
function helmSvg(broken: boolean): string {
  return `<svg class="kn-svg" viewBox="0 0 40 48" aria-hidden="true">
<path class="kn-plume" d="M20 7C20.5 2 26 -0.5 33 1.5C28.5 2.6 24.5 4.6 22.4 8.2Z"/>
<path class="kn-helm" d="M7 24C7 12 13 5.5 20 5.5C27 5.5 33 12 33 24V35C33 41 27.5 45.5 20 45.5C12.5 45.5 7 41 7 35Z"/>
<path class="kn-shine" d="M11.2 23C11.2 15.5 13.8 10.4 17.6 8C15.2 11.6 14.1 16.4 14.1 23.4V34.6C12.3 33.4 11.2 31.4 11.2 29Z"/>
<path class="kn-ridge" d="M20 6.5V20"/>
<rect class="kn-visor" x="10" y="21" width="20" height="3.8" rx="1.9"/>
<g class="kn-holes"><circle cx="15" cy="31" r="1.25"/><circle cx="20" cy="32" r="1.25"/><circle cx="25" cy="31" r="1.25"/><circle cx="17.5" cy="36" r="1.25"/><circle cx="22.5" cy="36" r="1.25"/></g>
${broken ? '<path class="kn-crack" d="M24 6L19.5 14.5L24.5 20.5L17 29.5L22.5 37L18.5 45.5M19.5 14.5L13 17M17 29.5L9 31"/>' : ''}</svg>`;
}

export interface KnightsView {
  left: number;
  max: number;
  summoned: boolean;
  broken: string[]; // 碎掉的骑士是谁打碎的（角色 id，按碎掉的先后）
}

// 技能栏里一排骑士盔甲：还在的亮着（召唤了就站起来发光），碎掉的照打碎的人画
export function knightsRowHtml(k: KnightsView): string {
  const helms = Array.from({ length: k.max }, (_, i) => {
    if (i < k.left) return `<span class="knight${k.summoned ? ' up' : ''}" style="--i:${i}" title="${k.summoned ? '站在她背后的骑士' : '骑士'}">${helmSvg(false)}</span>`;
    const by = k.broken[i - k.left];
    return `<span class="knight broken by-${knightBreakOf(by ?? '')}" title="碎掉了">${helmSvg(true)}</span>`;
  }).join('');
  return `<div class="knight-row${k.summoned ? ' summoned' : ''}" aria-label="还剩 ${k.left} 名骑士">${helms}</div>`;
}

// 四家在画面上的大概位置（百分比）：自己在下，下家在右
const SPOT: Record<string, [number, number]> = { bottom: [50, 70], right: [80, 46], top: [50, 28], left: [20, 46] };

// 碎片、花瓣、火苗……一个个散开（--a 方向，--d 多远，--s 转多少，--t 晚多久）
function bits(n: number, cls: string, spread: number, rng: () => number): string {
  let out = '';
  for (let i = 0; i < n; i++) {
    const a = (360 / n) * i + rng() * 24 - 12;
    const d = spread * (0.6 + rng() * 0.6);
    out += `<i class="${cls}" style="--a:${f(a)}deg;--d:${f(d)}px;--s:${f(rng() * 540 - 270)}deg;--t:${f(rng() * 120)}ms;--k:${f(0.7 + rng() * 0.6)}"></i>`;
  }
  return out;
}

// 骑士挡下一次和牌、碎掉：在被挡的那一家座位前面现身，举盾挡住，再照打碎的人碎掉（只在涅莉自己的画面里放）
export function knightBreakFx(host: HTMLElement, pos: string, by: KnightBreak, left: number): void {
  const [x, y] = SPOT[pos] ?? SPOT.top;
  let seed = (x * 31 + y * 17 + left * 7) | 0;
  const rng = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const fx =
    by === 'petal'
      ? bits(22, 'kb-petal', 120, rng)
      : by === 'star'
        ? `<i class="kb-sea"></i>${bits(14, 'kb-star', 90, rng)}`
        : by === 'fire'
          ? `${bits(12, 'kb-flame', 26, rng)}${bits(10, 'kb-ember', 70, rng)}`
          : bits(9, 'kb-shard', 110, rng);
  const el = document.createElement('div');
  el.className = `kb kb-${by}`;
  el.style.left = `${x}%`;
  el.style.top = `${y}%`;
  el.innerHTML = `<div class="kb-knight">${helmSvg(false)}<i class="kb-shield"></i></div><div class="kb-fx">${fx}</div><b class="kb-word">骑士挡下<small>还剩 ${left} 名</small></b>`;
  host.appendChild(el);
  window.setTimeout(() => el.remove(), 2600);
}
