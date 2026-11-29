import './nellyWave.css';

// 涅莉（运势曲线版）的画面：发牌前的运势曲线面板（拖一局、叠紫峰）、技能栏（小曲线、七面骑士盾、召唤）、召唤七姐妹和骑士碎掉的演出。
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
const MINI: Geo = { W: 156, H: 40, l: 4, r: 4, t: 6, b: 6 };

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

// ---------- 七姐妹：骑士 ----------

// 打碎骑士的人：咲（花瓣）、淡（星海）、稳乃（山神之火），别人是一般的碎裂
export type KnightBreak = 'petal' | 'star' | 'fire' | 'shard';
export const knightBreakOf = (id: string): KnightBreak => (id === 'saki' ? 'petal' : id === 'awai' ? 'star' : id === 'shizuno' ? 'fire' : 'shard');

// 技能栏里的一面骑士盾（照原作骑士手里的大盾：风筝盾，盾面一个十字）。碎掉的多一道裂纹（平时不画）
const SHIELD_SVG = `<svg class="ksh-svg" viewBox="0 0 16 20" aria-hidden="true"><path class="ksh-face" d="M1.5 2.2C5 .6 11 .6 14.5 2.2V8C14.5 12.6 11.4 16.4 8 18.8 4.6 16.4 1.5 12.6 1.5 8Z"/><path class="ksh-cross" d="M8 3.3V16.3M3.2 7.2H12.8"/><path class="ksh-crack" d="M9.8 1.3 7.3 6.2 9.8 9.4 6.4 13.4 8 18.7"/></svg>`;

export interface KnightsView {
  left: number;
  max: number;
  summoned: boolean;
  broken: string[]; // 碎掉的骑士是谁打碎的（角色 id，按碎掉的先后）
}

// 一排骑士盾：还在的亮着（召唤了泛着光），碎掉的带裂纹、照打碎的人带一点颜色（咲的花瓣、淡的星海、稳乃的山火）
export function knightsRowHtml(k: KnightsView): string {
  const pips = Array.from({ length: k.max }, (_, i) => {
    if (i < k.left) return `<i class="kn-pip${k.summoned ? ' up' : ''}" style="--i:${i}">${SHIELD_SVG}</i>`;
    return `<i class="kn-pip broken by-${knightBreakOf(k.broken[i - k.left] ?? '')}">${SHIELD_SVG}</i>`;
  }).join('');
  const label = k.summoned ? `${k.left} 名骑士站在她背后` : k.left > 0 ? `还剩 ${k.left} 名骑士` : '骑士都碎掉了';
  return `<div class="knight-row${k.summoned ? ' summoned' : ''}" role="img" aria-label="${label}" title="${label}">${pips}</div>`;
}

// 技能栏（运势·七姐妹）：一条小曲线（亮着这一局），旁边一眼看得到的这一局（正红第几巡、紫峰、运势好一点……），
// 下面一排骑士盾和召唤按钮。照哪一手做这些细的，点「这一局」那一块展开
export interface KnightsHud {
  curve?: CurveView;
  head: string; // 小字：正红、紫峰、运势……
  main: string; // 大字：第 8 巡、好一点……
  kind: string; // red | purple | up | down | flat（定颜色）
  knights: KnightsView;
  canCall: boolean; // 现在按得了召唤
  note: string; // 展开看的
  open: boolean;
}

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function knightsHudHtml(h: KnightsHud): string {
  const k = h.knights;
  const call = k.summoned ? '护卫中' : k.left > 0 ? '召唤' : '没有骑士';
  const tip = k.summoned ? '这一局别人每要和一次，一名骑士挡下、碎掉' : k.left > 0 ? `召唤七姐妹：还剩 ${k.left} 名骑士，召唤的这一局挡别人的和牌` : '骑士都碎掉了';
  return `<div class="nc-hud${k.summoned ? ' summoned' : ''}${h.open ? ' open' : ''}">${h.curve ? `<div class="nc-hud-curve">${curveMiniSvg(h.curve)}</div>` : ''}<button class="nc-hud-now ${h.kind}" data-ui="nc-more" aria-expanded="${h.open}" title="${attr(h.note)}"><small>${h.head}</small><b>${h.main}</b></button>${knightsRowHtml(k)}<button class="kn-call${k.summoned ? ' active' : ''}" data-ui="skill" title="${tip}" ${h.canCall ? '' : 'disabled'}>${call}</button>${h.open ? `<div class="nc-hud-more">${h.note}</div>` : ''}</div>`;
}

// 骑士的剪影（照原作分镜，从背后看）：兜帽、宽肩、长到脚面的大衣，风筝盾立在身侧，盾面一个十字。
// viewBox 0 0 120 240，脚踩在底边；盾在左边（站在她右边的骑士整个翻过来，盾朝外）
const KT_COAT = 'M60 60C50 60 40 62 32 68C22 74 15 84 17 96C19 104 25 108 30 111C32 118 34 124 34 130C30 160 22 200 13 233C30 237 45 233 60 236C75 233 90 237 107 233C98 200 90 160 86 130C86 124 88 118 90 111C95 108 101 104 103 96C105 84 98 74 88 68C80 62 70 60 60 60Z';
const KT_ARM = 'M96 92C104 104 106 124 104 148C103 154 95 154 94 148C94 130 92 112 88 100Z';
const KT_HOOD = 'M41 60C37 40 41 14 60 10C79 14 83 40 79 60C75 67 68 69 60 69C52 69 45 67 41 60Z';
const KT_SHIELD = 'M3 96C17 90 33 90 45 96V138C43 172 33 198 24 215C15 198 5 172 3 138Z';
let ktId = 0;

// over：画在剪影上面、裁成剪影形状的东西（裂纹、星海）
function knightSvg(over = ''): string {
  const id = `kt${++ktId}`;
  return `<svg class="kt-svg" viewBox="0 0 120 240" aria-hidden="true"><defs><linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c3240"/><stop offset=".35" stop-color="#151820"/><stop offset="1" stop-color="#06070a"/></linearGradient><linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3a4252"/><stop offset=".6" stop-color="#191d26"/><stop offset="1" stop-color="#0b0d12"/></linearGradient><clipPath id="${id}c"><path d="${KT_COAT}"/><path d="${KT_ARM}"/><path d="${KT_HOOD}"/><path d="${KT_SHIELD}"/></clipPath></defs><g class="kt-body" fill="url(#${id}b)"><path d="${KT_COAT}"/><path d="${KT_ARM}"/><path d="${KT_HOOD}"/></g><path class="kt-belt" d="M34 128H86V134H34Z"/><path class="kt-fold" d="M48 140C46 170 42 200 36 232M72 140C74 170 78 200 84 232M60 136V234"/><path class="kt-shield" fill="url(#${id}s)" d="${KT_SHIELD}"/><path class="kt-cross" d="M24 99V205M6 124H42"/><path class="kt-rim" d="M44 46C44 29 50 16 60 12M22 84C26 74 34 67 45 64M75 64C86 67 94 74 98 84"/>${over ? `<g clip-path="url(#${id}c)">${over}</g>` : ''}</svg>`;
}

// 小小的涅莉（背影）：大帽子、白缎带、长发、白长袍
const NELLY_SVG = `<svg class="kt-svg" viewBox="0 0 60 120" aria-hidden="true"><path d="M16 42C12 60 10 90 7 117H53C50 90 48 60 44 42C40 37 20 37 16 42Z" fill="#f2eee6"/><path d="M18 26C14 40 15 60 20 78H40C45 60 46 40 42 26Z" fill="#2a1c18"/><path d="M10 26C9 40 10 52 12 62H15C13 52 12 40 13 27ZM50 26C51 40 50 52 48 62H45C47 52 48 40 47 27ZM28 29C27 50 27 72 28 96H32C33 72 33 50 32 29Z" fill="#fffaf0"/><path d="M2 22C0 12 8 6 16 10C20 4 40 4 44 10C52 6 60 12 58 22C57 27 50 28 46 25C38 28 22 28 14 25C10 28 3 27 2 22Z" fill="#1d1b24"/><path d="M12 23C24 27 36 27 48 23V27C36 31 24 31 12 27Z" fill="#f4f0e8"/></svg>`;

// 头顶的墨色漩涡（原作分镜里骑士头上那一圈）：几笔从外往里卷的弧，每一笔半径慢慢变小、粗细不一，中间一团暗
const VORTEX_SVG = (() => {
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  let out = '<defs><radialGradient id="ksv-core"><stop offset="0" stop-color="#05060a" stop-opacity=".7"/><stop offset=".55" stop-color="#05060a" stop-opacity=".35"/><stop offset="1" stop-color="#05060a" stop-opacity="0"/></radialGradient></defs><circle r="70" fill="url(#ksv-core)"/>';
  const strokes: [number, number][] = [[98, 8], [92, 4], [86, 6.5], [78, 3], [71, 5.5], [63, 2.5], [56, 4.5], [48, 2.5], [41, 3.5], [33, 2], [26, 3], [19, 1.6]];
  for (const [r, w] of strokes) {
    const a0 = rnd() * 360;
    const len = 110 + rnd() * 150;
    const pts: string[] = [];
    for (let k = 0; k <= 24; k++) {
      const t = k / 24;
      const a = ((a0 + len * t) * Math.PI) / 180;
      const rr = r - t * 9;
      pts.push(`${f(rr * Math.cos(a))} ${f(rr * Math.sin(a))}`);
    }
    out += `<path class="ksv-stroke" d="M${pts.join('L')}" stroke-width="${w}" opacity="${f(0.5 + 0.4 * rnd())}"/>`;
  }
  return `<svg viewBox="-100 -100 200 200" aria-hidden="true">${out}</svg>`;
})();

// 七个位置（从左到右）：x 横着离她多远、y 脚抬高多少（越远越高）、s 大小、z 前后（单位是 CSS 里的 --u）。
// 照原作分镜：一圈骑士围着小小的她，她两边最近的两名最大，背后正中那名最远最小，再往外一个比一个远
const RING = [
  { x: -52, y: 13, s: 0.56, z: 2 },
  { x: -37, y: 7, s: 0.74, z: 3 },
  { x: -19, y: 0, s: 1, z: 5 },
  { x: 0, y: 19, s: 0.46, z: 1 },
  { x: 19, y: 0, s: 1, z: 5 },
  { x: 37, y: 7, s: 0.74, z: 3 },
  { x: 52, y: 13, s: 0.56, z: 2 },
];
// 剩几名骑士就站几名：先站她两边最近的，再站背后、再往外
const RING_ORDER = [2, 4, 3, 1, 5, 0, 6];
// 远的先现身，近的后到（毫秒）
const RING_DELAY = [180, 240, 330, 120, 330, 240, 180];

// 召唤七姐妹：一圈骑士在她身边站起来，头顶一圈墨色漩涡，站一会儿再化成雾散掉（不出手，只是站着；只在涅莉自己的画面里放）
export function knightSummonFx(host: HTMLElement, left: number): void {
  const show = new Set(RING_ORDER.slice(0, Math.max(0, Math.min(RING.length, left))));
  const knights = RING.map((p, i) => (show.has(i) ? `<div class="ks-k${i > 3 ? ' flip' : ''}" style="--x:${p.x};--y:${p.y};--s:${p.s};--z:${p.z};--d:${RING_DELAY[i]}ms">${knightSvg()}</div>` : '')).join('');
  const el = document.createElement('div');
  el.className = 'ks';
  el.innerHTML = `<i class="ks-dim"></i><div class="ks-ring"><i class="ks-mist"></i><div class="ks-vortex">${VORTEX_SVG}</div>${knights}<div class="ks-nelly">${NELLY_SVG}</div><b class="ks-word">七姐妹<small>还剩 ${left} 名骑士</small></b></div>`;
  host.appendChild(el);
  window.setTimeout(() => el.remove(), 3100);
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

// 一般的碎裂：剪影沿着裂纹分成七块（clip-path 多边形，拼起来正好是整副），一块块往下掉
const PIECES = [
  '0 0,100% 0,100% 30%,72% 26%,52% 30%,28% 27%,0 26%',
  '0 26%,28% 27%,52% 30%,44% 52%,0 58%',
  '52% 30%,72% 26%,100% 30%,100% 56%,44% 52%',
  '0 58%,44% 52%,38% 76%,0 82%',
  '44% 52%,100% 56%,100% 78%,60% 74%,38% 76%',
  '0 82%,38% 76%,52% 100%,0 100%',
  '38% 76%,60% 74%,100% 78%,100% 100%,52% 100%',
];
// 每块往哪边歪着掉：横着挪多少（单位 --u）、转多少度
const FALL: [number, number][] = [[0, -5], [-2.2, -16], [2.2, 14], [-2.8, -22], [2.6, 18], [-1.6, -10], [1.8, 12]];
// 裂纹（沿着碎块的边）
const CRACKS = 'M33.6 64.8L62.4 72L86.4 62.4M62.4 72L52.8 124.8L45.6 182.4L62.4 240M52.8 124.8L120 134.4M45.6 182.4L72 177.6L120 187.2M0 139.2L52.8 124.8M0 196.8L45.6 182.4';
// 淡的星海：剪影里面先变成一片星空
const STARFILL = `<g class="kb-starfill"><rect width="120" height="240" fill="#0a0e36"/>${Array.from({ length: 26 }, (_, i) => `<circle cx="${f(((i * 47) % 113) + 4)}" cy="${f(((i * 89) % 226) + 8)}" r="${i % 5 === 0 ? 1.8 : 1}" fill="${i % 3 ? '#fff' : '#cfdcff'}"/>`).join('')}</g>`;

// 骑士挡下一次和牌、碎掉：在被挡的那一家前面现身（背对着她，盾立在身侧），盾挡住那一下，
// 裂开，再照打碎的人碎掉（只在涅莉自己的画面里放）
export function knightBreakFx(host: HTMLElement, pos: string, by: KnightBreak, left: number): void {
  const [x, y] = SPOT[pos] ?? SPOT.top;
  let seed = (x * 31 + y * 17 + left * 7) | 0;
  const rng = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const crack = `<path class="kb-crack" d="${CRACKS}"/>`;
  // 一般的碎裂一开始就是七块拼成的（每块都带着裂纹，拼起来看不出来），碎的时候一块块掉下去
  const body =
    by === 'shard'
      ? PIECES.map((poly, i) => `<div class="kb-piece" style="clip-path:polygon(${poly});--fx:${FALL[i][0]};--fr:${FALL[i][1]}deg;--t:${i * 35}ms">${knightSvg(crack)}</div>`).join('')
      : `<div class="kb-whole">${knightSvg(by === 'star' ? STARFILL + crack : crack)}</div>`;
  const fx =
    by === 'petal'
      ? bits(16, 'kb-petal', 90, rng)
      : by === 'star'
        ? bits(10, 'kb-star', 70, rng)
        : by === 'fire'
          ? `${bits(9, 'kb-flame', 22, rng)}${bits(8, 'kb-ember', 56, rng)}`
          : bits(8, 'kb-dust', 46, rng);
  // 外面一层铺满放特效的那一层（大小跟着它走，2D 牌桌会整个缩放）
  const el = document.createElement('div');
  el.className = 'kb-layer';
  el.innerHTML = `<div class="kb kb-${by}" style="left:${x}%;top:${y}%"><div class="kb-knight${pos === 'right' ? ' flip' : ''}">${body}</div><i class="kb-ripple"></i><div class="kb-fx">${fx}</div><b class="kb-word">骑士挡下<small>还剩 ${left} 名</small></b></div>`;
  host.appendChild(el);
  window.setTimeout(() => el.remove(), 2700);
}
