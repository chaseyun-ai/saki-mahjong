import './kasumiEyes.css';

// 石户霞的「百目」：发牌前请神不弹选项，换成一页闭着的眼睛，中间一枚印写着「绝一门」。
// 按下去，眼睛从印旁边起一只只睁开，全睁开停一下，整页淡掉再发牌；电脑的霞请神时也放一遍（不挡点击，不等它放完）。
// 不真画一百只：一共十四只，大大小小排成两道弧，像垂下来的两只袖子；画成纹样，不画血丝，眼神朝着中间的印、不盯着人。
// 眼睛怎么睁：下眼睑不动，上眼睑从贴着下眼睑的地方掀上去（--hm-k：闭着是 KS_SHUT，睁开是 1），
// 眼白和瞳仁只露两道眼睑之间的那一块（kasumiEyes.css 里那几句 scaleY）。
// 牌桌每有动静就整个重画，所以演到哪了不记在元素上：重画时把已经过去的时间写成负的延迟（--hm-t），动画接着演。

// 一只眼睛摆在哪：x、y 是这一页宽、高的百分比（眼睛的中心），s 大小（1 是标准的一只），tilt 歪几度
export type Spot = [x: number, y: number, s: number, tilt: number];

// 横着的画面：左右各一道弧。中间留给印，正上方留给「东几局」，正下方留给说明和按钮
export const WIDE: Spot[] = [
  [30.5, 15, 0.7, -18],
  [19.5, 25, 0.95, -11],
  [27.5, 40, 1.15, -4],
  [10.5, 43, 0.78, 5],
  [19, 59, 1, 8],
  [29.5, 74, 0.82, 16],
  [9, 75, 0.6, 12],
  [70, 14, 0.74, 17],
  [80.5, 26, 1, 10],
  [72.5, 41, 1.1, 3],
  [90, 41, 0.72, -6],
  [81.5, 58, 0.95, -9],
  [70.5, 74, 0.8, -15],
  [91.5, 73, 0.6, -12],
];

// 竖着的画面（手机竖屏）：印上面一片、底下一片，印两边各一只小的
export const TALL: Spot[] = [
  [21, 10.5, 0.8, -12],
  [78, 11, 0.85, 11],
  [12, 20.5, 0.95, -8],
  [38, 19, 1.2, -3],
  [65, 20, 1.1, 5],
  [90, 23, 0.75, 14],
  [7.5, 36, 0.62, -20],
  [92.5, 39, 0.62, 20],
  [15, 77.5, 0.9, 8],
  [41, 80.5, 1.2, 3],
  [68, 78.5, 1.05, -5],
  [89.5, 81.5, 0.75, -12],
  [27, 90, 0.7, 10],
  [78, 90.5, 0.75, -9],
];

// 印的中心在哪（百分比），和样式里 .hm-seal 的位置是同一个数
export const SEAL = { wide: [50, 46] as const, tall: [50, 42] as const };

// 眼睛、印多大：跟着这一页短的那一边走（占百分之几），再封个顶（像素）；竖着的画面眼睛放大一点。
// 样式里的 --hm-eye、--hm-seal 是照这个写进去的
export const KS_SIZE = { eye: [13, 124] as const, seal: [50, 330] as const, tallEye: 1.12 };
// 宽比高小到这个数就算竖着的画面（和样式里那句 max-aspect-ratio 是同一个数）
export const KS_TALL = 0.9;

// W×H 的一页里：是不是竖着的摆法，印的圆，每只眼睛占的方框（中心和宽高，像素；歪着的照没歪时算）
export function kasumiLayout(W: number, H: number) {
  const tall = W / H <= KS_TALL;
  const min = Math.min(W, H);
  const eye = Math.min((KS_SIZE.eye[0] / 100) * min, KS_SIZE.eye[1]) * (tall ? KS_SIZE.tallEye : 1);
  const seal = Math.min((KS_SIZE.seal[0] / 100) * min, KS_SIZE.seal[1]);
  const c = tall ? SEAL.tall : SEAL.wide;
  return {
    tall,
    seal: { x: (c[0] / 100) * W, y: (c[1] / 100) * H, r: seal / 2 },
    eyes: (tall ? TALL : WIDE).map(([x, y, s]) => ({ x: (x / 100) * W, y: (y / 100) * H, w: eye * s, h: eye * s * 0.68 })),
  };
}

// 上眼睑贴着下眼睑时的 --hm-k：上眼睑的弧顶在 -38、下眼睑在 30，翻下来正好盖在下眼睑上
export const KS_SHUT = -30 / 38;

// 按下去以后的时间（秒）：first 第一只开始睁，step 每只晚多少，blink 一只睁开要多久，hold 全睁开以后停多久，out 整页淡掉
export const KS_TIME = { first: 0.14, step: 0.06, blink: 0.46, hold: 0.62, out: 0.42 };

// 配的声音照这几个数响（sound.ts 的 playEyesOpen）
export const KS_CUE = { n: WIDE.length, first: KS_TIME.first, step: KS_TIME.step, blink: KS_TIME.blink };

const round = (v: number, n = 2) => Number(v.toFixed(n));

export interface KsEye {
  wide: Spot;
  tall: Spot;
  // 第几个睁（0 最先）：离印近的先睁，一圈圈往外
  order: [wide: number, tall: number];
  // 瞳仁往印那边偏多少（眼睛自己的坐标，眼睛宽 100）
  gaze: [wx: number, wy: number, tx: number, ty: number];
}

// 一种摆法里每只眼睛离印多远（照 aspect 这个宽高比算成同一种长度）、朝印的方向
function toSeal(spots: Spot[], seal: readonly [number, number], aspect: number) {
  return spots.map(([x, y, , tilt]) => {
    const dx = (seal[0] - x) * aspect;
    const dy = seal[1] - y;
    const len = Math.hypot(dx, dy) || 1;
    // 眼睛是歪着画的，朝印的方向要转回眼睛自己的坐标
    const a = (-tilt * Math.PI) / 180;
    const ux = dx / len;
    const uy = dy / len;
    return { len, gx: ux * Math.cos(a) - uy * Math.sin(a), gy: ux * Math.sin(a) + uy * Math.cos(a) };
  });
}

const rank = (len: number[]) => {
  const by = len.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const out: number[] = [];
  by.forEach(([, i], n) => (out[i] = n));
  return out;
};

// 十四只眼睛：两种画面各摆在哪、第几个睁、往哪看
export function kasumiEyes(): KsEye[] {
  const w = toSeal(WIDE, SEAL.wide, 1.6);
  const t = toSeal(TALL, SEAL.tall, 0.5);
  const wo = rank(w.map((v) => v.len));
  const to = rank(t.map((v) => v.len));
  return WIDE.map((wide, i) => ({
    wide,
    tall: TALL[i],
    order: [wo[i], to[i]],
    gaze: [round(w[i].gx * 4.2), round(w[i].gy * 2.2), round(t[i].gx * 4.2), round(t[i].gy * 2.2)],
  }));
}

// 从按下去到整页淡完多少秒
export function kasumiOpenSeconds(n = WIDE.length): number {
  const k = KS_TIME;
  return round(k.first + k.step * (n - 1) + k.blink + k.hold + k.out, 3);
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// 眼睛里要用的渐变，整页画一份
const DEFS = `<svg class="hm-defs" width="0" height="0" aria-hidden="true"><defs>
  <radialGradient id="hm-g-white" cx="50%" cy="58%" r="62%"><stop offset="0" stop-color="#f4eeff"/><stop offset="0.62" stop-color="#d9cdf6"/><stop offset="1" stop-color="#a995dd"/></radialGradient>
  <radialGradient id="hm-g-iris" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#3a1f86"/><stop offset="0.4" stop-color="#6d43d8"/><stop offset="0.72" stop-color="#a783fb"/><stop offset="0.87" stop-color="#d9c2ff"/><stop offset="0.94" stop-color="#f1d88f"/><stop offset="1" stop-color="#8f6f2a"/></radialGradient>
  <linearGradient id="hm-g-shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c0f3a" stop-opacity="0.62"/><stop offset="0.5" stop-color="#1c0f3a" stop-opacity="0"/></linearGradient>
</defs></svg>`;

const UP = 'M-46,0 Q0,-38 46,0';
const LOW = 'M-46,0 Q0,30 46,0';

// 一只眼睛。uid 让一页里每只眼睛的遮罩各用各的（电脑请神的那一遍和玩家的那一页可能同时在页面上）
function eyeHtml(e: KsEye, i: number, uid: string): string {
  const [x, y, s, r] = e.wide;
  const [px, py, ps, pr] = e.tall;
  const k = KS_TIME;
  const d = (n: number) => round(k.first + k.step * n, 3);
  const id = `hm-m-${uid}-${i}`;
  const style = `--x:${x};--y:${y};--s:${s};--r:${r}deg;--wd:${d(e.order[0])}s;--gx:${e.gaze[0]}px;--gy:${e.gaze[1]}px;--px:${px};--py:${py};--ps:${ps};--pr:${pr}deg;--pd:${d(e.order[1])}s;--pgx:${e.gaze[2]}px;--pgy:${e.gaze[3]}px;--n:${i}`;
  return `<i class="hm-eye" style="${style}"><svg viewBox="-50 -34 100 68" aria-hidden="true">
    <mask id="${id}" maskUnits="userSpaceOnUse" x="-50" y="-40" width="100" height="74"><path d="${LOW} Z" fill="#fff"/><path class="hm-m-up" d="${UP} Z" fill="#fff"/><path class="hm-m-cut" d="${UP} Z" fill="#000"/></mask>
    <g class="hm-ball" mask="url(#${id})"><path d="${UP} Q0,30 -46,0 Z" fill="url(#hm-g-white)"/>
      <g class="hm-iris"><circle r="18.5" cy="-2" fill="url(#hm-g-iris)"/><ellipse rx="4.8" ry="7.6" cy="-2" fill="#170b30"/><circle cx="-6.4" cy="-8.6" r="3.6" fill="#fff" opacity="0.95"/><circle cx="6.2" cy="4" r="1.7" fill="#fff" opacity="0.6"/></g>
      <path d="${UP} Q0,30 -46,0 Z" fill="url(#hm-g-shade)"/></g>
    <g class="hm-lash"><path d="M-23,13 l-3,7"/><path d="M0,16.5 l0,8"/><path d="M23,13 l3,7"/></g>
    <path class="hm-line" d="${LOW}"/><path class="hm-line hm-lid" d="${UP} l5,-4"/>
  </svg></i>`;
}

let uidSeq = 0;

const fieldHtml = () => {
  const uid = (uidSeq++).toString(36);
  return `${DEFS}<div class="hm-haze"></div><div class="hm-field">${kasumiEyes()
    .map((e, i) => eyeHtml(e, i, uid))
    .join('')}</div>`;
};

// 写在这一页上的数：眼睛和印的大小、按下去以后各段多长；t 是按下去已经过了多少秒（负的是还要等多久才开始睁）
const pageVars = (t: number) => {
  const k = KS_TIME;
  const z = KS_SIZE;
  const total = kasumiOpenSeconds();
  return `--hm-eye:min(${z.eye[0]}cqmin,${z.eye[1]}px);--hm-seal:min(${z.seal[0]}cqmin,${z.seal[1]}px);--hm-tall:${z.tallEye};--hm-t:${round(-t, 3)}s;--hm-blink:${k.blink}s;--hm-end:${round(total - k.out, 3)}s;--hm-fade:${k.out}s;--hm-total:${total}s`;
};

export interface KasumiPick {
  title: string; // 东 2 局 0 本场
  desc: string; // 请神是什么
  warn?: string; // 提醒（桌上有做染手的人）
  table: boolean; // 牌桌已经建好：这一页盖在牌桌上，多一个「先看牌桌」
  age: number; // 这一页出来多少秒了（刚出来时淡进来；重画时接着淡，不从头再来）
  opened: number | null; // 按下去多少秒了，没按是 null
}

// 发牌前请神的那一页：闭着的眼睛，中间的印是按钮（data-ui="hm-go"），底下是说明和不请神的出路
export function kasumiPickHtml(o: KasumiPick): string {
  const opening = o.opened !== null;
  return `<div class="hm-veil${o.table ? '' : ' solo'}${opening ? ' opening' : ''}" style="${pageVars(o.opened ?? 0)};--hm-age:${round(-Math.max(0, o.age), 3)}s">
    ${fieldHtml()}
    <div class="hm-head">${esc(o.title)} · 发牌前</div>
    <i class="hm-pulse"></i>
    <button class="hm-seal" data-ui="hm-go" aria-label="请神，绝一门"><small class="hm-cap">请神</small><b class="hm-word">绝一门</b><small class="hm-hint">按下发动</small></button>
    <div class="hm-foot">
      <p class="hm-desc">${esc(o.desc)}</p>
      ${o.warn ? `<p class="hm-warn">${esc(o.warn)}</p>` : ''}
      <div class="hm-btns">${o.table ? '<button data-ui="pd-fold">先看牌桌</button>' : ''}<button data-ui="pd-go">不请神，直接发牌</button></div>
    </div>
  </div>`;
}

// 已经画在页面上的那一页开始睁眼（不重画，免得闭着的眼睛闪一下）
export function kasumiOpenNow(veil: Element | null): void {
  if (!(veil instanceof HTMLElement)) return;
  veil.style.setProperty('--hm-t', '0s');
  veil.classList.add('opening');
}

// 电脑请神的那一遍：整页先淡进来这么多秒，眼睛才开始睁
export const KS_AUTO_LEAD = 0.4;

// 电脑的霞请神：同样的眼睛在牌桌上睁一遍，写着是谁。只是画面效果，不挡点击；before 是它要垫在谁底下（切入、小字那几层）。
// 返回收掉它的函数
export function playKasumiEyes(host: HTMLElement, before: Element | null, name: string): () => void {
  const el = document.createElement('div');
  el.className = 'hm-veil auto opening';
  el.setAttribute('style', pageVars(-KS_AUTO_LEAD));
  el.innerHTML = `${fieldHtml()}<i class="hm-pulse"></i><div class="hm-seal"><small class="hm-cap">${esc(name)} · 请神</small><b class="hm-word">绝一门</b></div>`;
  host.insertBefore(el, before && before.parentElement === host ? before : null);
  const timer = window.setTimeout(() => el.remove(), (kasumiOpenSeconds() + KS_AUTO_LEAD) * 1000 + 80);
  return () => {
    clearTimeout(timer);
    el.remove();
  };
}
