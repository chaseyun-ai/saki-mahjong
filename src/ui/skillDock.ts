import './skillDock.css';

// 技能栏（.ability-panel：2.5D、俯视左上角那一块，2D、3D 的能力说明）让玩家自己摆：
// - 按住技能栏拖着挪。要拖出几像素才算拖，按技能时手抖一下不会变成拖动，拖完松手也不会按到技能。
//   手指在会滚动的说明文字上照样是滚；技能栏顶上还有一个小把手，哪里都能用它拖
// - 拖右下角的小三角等比例放大缩小（栏里的东西是排好的，不单独拉宽拉高），双击它回到原来大小
// - 透明度、自动隐藏照设置（牌桌设置、视觉设置里的两项）。鼠标指着、手指点着的时候不透明，也不收起来
// 牌桌每次重画都把面板整个换掉，所以位置和大小记在这里（每种视角、每种屏幕分开记，存在浏览器里），
// 每次画完 syncSkillDock 再套上去。不改 CSS 里原来的摆法：只在原来的位置上加 translate 和 scale（以左上角为准），
// 没挪过的就是原来的样子。把手和收起来时的小标签放在面板后面紧挨着的一个空层（.sk-dock）里，不动面板里面的东西。

export interface DockOpts {
  // 收起来时小标签上写的字（能力名）
  name: string;
  // 透明度，1 是不透明
  alpha: number;
  hide: boolean;
}

// 一种摆法里技能栏放在哪：离左边（ax 0）或右边（ax 1）x，离上边（ay 0）或下边（ay 1）y，大小 s 倍。
// 贴着离得近的那一边记：窗口变大变小、技能栏里的东西变多变少，都跟着那一边走
export interface Spot {
  x: number;
  y: number;
  ax: 0 | 1;
  ay: 0 | 1;
  s: number;
}

// 面板所在的那块地方（容器）有多大，面板自己原来在哪、多大。都是容器里的像素（2D 牌桌整个缩放过，照缩放前算）
export interface Geom {
  cw: number;
  ch: number;
  L: number;
  T: number;
  W: number;
  H: number;
}

export const DOCK_MIN = 0.6;
export const DOCK_MAX = 1.8;
// 按下以后动出多远才算拖（屏幕像素）
const DRAG_PX = 5;
// 鼠标离开以后多久收起来
const HIDE_MS = 1200;
// 收起来时小标签冒出来的动画多长（和 skillDock.css 的 sk-tab-in 一样）
const TAB_IN_MS = 200;
const KEY = 'saki-skill-dock';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const clampScale = (s: number) => clamp(Number.isFinite(s) ? s : 1, DOCK_MIN, DOCK_MAX);

// 左上角放到 left、top（大小 s）：整个放得下就推回容器里；比容器还大就左上角对齐
export function clampBox(left: number, top: number, s: number, g: Geom): { left: number; top: number; s: number } {
  const fw = g.cw - g.W * s;
  const fh = g.ch - g.H * s;
  return { left: clamp(left, Math.min(0, fw), Math.max(0, fw)), top: clamp(top, Math.min(0, fh), Math.max(0, fh)), s };
}

// 最大能放到多大：整个放得进容器为止（原来的大小总是可以），也不超过 DOCK_MAX
export function fitCap(g: Geom): number {
  return clamp(Math.min(g.cw / g.W, g.ch / g.H) || 1, 1, DOCK_MAX);
}

// 记下的摆法换成这一次左上角该在哪（窗口小了放不下就先缩一缩，窗口再变大还是记着的大小）
export function spotBox(spot: Spot, g: Geom): { left: number; top: number; s: number } {
  const s = Math.min(clampScale(spot.s), fitCap(g));
  const left = spot.ax ? g.cw - g.W * s - spot.x : spot.x;
  const top = spot.ay ? g.ch - g.H * s - spot.y : spot.y;
  return clampBox(left, top, s, g);
}

// 拖到 left、top（大小 s）时记成什么：技能栏的中心在容器哪一半，就贴着那一边
export function spotAt(left: number, top: number, s: number, g: Geom): Spot {
  const w = g.W * s;
  const h = g.H * s;
  const ax = left + w / 2 > g.cw / 2 ? 1 : 0;
  const ay = top + h / 2 > g.ch / 2 ? 1 : 0;
  const r = (v: number) => Math.round(v * 10) / 10;
  return { x: r(ax ? g.cw - w - left : left), y: r(ay ? g.ch - h - top : top), ax, ay, s: Math.round(clampScale(s) * 1000) / 1000 };
}

// 拖右下角：左上角不动，右下角跟着手走。w0、h0 是按下时在屏幕上有多大，dx、dy 是手挪了多少（屏幕像素）。
// 往对角线方向投影：横着拖、竖着拖、斜着拖都能变大变小
export function scaleBy(s0: number, w0: number, h0: number, dx: number, dy: number): number {
  const r = ((w0 + dx) * w0 + (h0 + dy) * h0) / (w0 * w0 + h0 * h0);
  return clampScale(s0 * r);
}

// 存着的摆法：读进来时把坏了的扔掉
export function cleanSpots(raw: unknown): Record<string, Spot> {
  const out: Record<string, Spot> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const p = v as Partial<Spot> | null;
    if (!p || typeof p !== 'object') continue;
    if (![p.x, p.y, p.s].every((n) => typeof n === 'number' && Number.isFinite(n))) continue;
    if ((p.ax !== 0 && p.ax !== 1) || (p.ay !== 0 && p.ay !== 1)) continue;
    out[k] = { x: Math.max(0, p.x!), y: Math.max(0, p.y!), ax: p.ax, ay: p.ay, s: clampScale(p.s!) };
  }
  return out;
}

// 哪一种摆法：视角（2D、网麻、3D、2.5D 原版 / 改良、俯视）+ 屏幕（竖着的手机、横着的手机、别的）
export function dockLayout(view: string, phone: boolean, short: boolean): string {
  return `${view}-${phone ? 'phone' : short ? 'short' : 'wide'}`;
}

// ---------- 下面是画面上的部分（测试里没有 document，不跑） ----------

let spots: Record<string, Spot> = {};
let cur: { host: HTMLElement; opts: DockOpts } | null = null;
// 开着自动隐藏时现在收着没有；鼠标在技能栏上（手指刚点过技能栏）
let shut = true;
// 什么时候收起来的（小标签的动画只在刚收起来时放；牌桌每次重画都把小标签换掉，不记的话每出一张牌就重放一遍、闪一下）
let shutAt = -Infinity;
let hot = false;
let timer = 0;
// 刚拖完、刚点了小标签：吃掉跟着来的那一下 click
let eat = false;
let eatTimer = 0;

interface Moving {
  kind: 'move' | 'size';
  id: number;
  x0: number;
  y0: number;
  // 已经动出 DRAG_PX 了（按把手的一按下就算）
  live: boolean;
  layout: string;
  left: number;
  top: number;
  s: number;
  // 容器的缩放（屏幕像素 / 容器像素）
  k: number;
  g: Geom;
}
let moving: Moving | null = null;

function load(): void {
  try {
    spots = cleanSpots(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    spots = {};
  }
}

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(spots));
  } catch {
    // 存不了就只管这一次
  }
}

function layoutOf(panel: HTMLElement): string {
  const s3 = panel.closest('.stage3d');
  const view = !s3
    ? panel.closest('.stage.net')
      ? 'net'
      : '2d'
    : s3.classList.contains('top')
      ? 'top'
      : s3.classList.contains('v2')
        ? '25d-v2'
        : s3.classList.contains('flat')
          ? '25d'
          : '3d';
  return dockLayout(view, matchMedia('(orientation: portrait) and (max-width: 600px)').matches, matchMedia('(max-height: 500px)').matches);
}

function geomOf(panel: HTMLElement): { g: Geom; k: number } | null {
  const box = panel.offsetParent as HTMLElement | null;
  if (!box || !box.offsetWidth) return null;
  const k = box.getBoundingClientRect().width / box.offsetWidth || 1;
  return { g: { cw: box.clientWidth, ch: box.clientHeight, L: panel.offsetLeft, T: panel.offsetTop, W: panel.offsetWidth, H: panel.offsetHeight }, k };
}

const panelNow = (): HTMLElement | null => cur?.host.querySelector<HTMLElement>(':scope > .ability-panel[data-dock]') ?? null;

const DOCK_HTML =
  '<i class="sk-h sk-move" title="按住拖动技能栏" aria-hidden="true"></i>' +
  '<i class="sk-h sk-grip" title="拖这里放大缩小（双击回到原来大小）" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M10.5 4 4 10.5M10.5 7.6 7.6 10.5"/></svg></i>' +
  '<button type="button" class="sk-tab"><b></b><i aria-hidden="true"></i></button>';

// 把记下的摆法、设置套到这一次画出来的面板上
function place(panel: HTMLElement, opts: DockOpts): void {
  const layout = layoutOf(panel);
  // 样子先定下来再量（新面板第一次算样式时就是这个样子，不会每次重画都淡入淡出一遍）
  panel.dataset.dock = layout;
  panel.style.setProperty('--sk-alpha', String(opts.alpha));
  if (!opts.hide) {
    shut = false;
    window.clearTimeout(timer);
    timer = 0;
  } else if (!hot && !shut && !timer && !moving) timer = window.setTimeout(collapse, HIDE_MS);
  const closed = opts.hide && shut;
  const live = !!moving?.live;
  panel.classList.toggle('sk-shut', closed);
  panel.classList.toggle('sk-hot', hot);
  panel.classList.toggle('sk-moving', live);
  const m = geomOf(panel);
  if (!m) return;
  const spot = spots[layout];
  const box = spot ? spotBox(spot, m.g) : { left: m.g.L, top: m.g.T, s: 1 };
  if (spot) {
    panel.style.translate = `${box.left - m.g.L}px ${box.top - m.g.T}px`;
    panel.style.scale = String(box.s);
    panel.style.transformOrigin = '0 0';
  } else {
    panel.style.removeProperty('translate');
    panel.style.removeProperty('scale');
    panel.style.removeProperty('transform-origin');
  }
  // 面板自己会滚（2D 的能力说明长了）：手指在上面是滚，拖要用顶上的把手
  panel.classList.toggle('sk-scroll', panel.scrollHeight > panel.clientHeight + 1);
  let dock = panel.nextElementSibling as HTMLElement | null;
  if (!dock?.classList.contains('sk-dock')) {
    dock = document.createElement('div');
    dock.className = 'sk-dock';
    dock.innerHTML = DOCK_HTML;
    panel.after(dock);
  }
  const z = getComputedStyle(panel).zIndex;
  dock.style.cssText = `left:${box.left}px;top:${box.top}px;width:${m.g.W * box.s}px;height:${m.g.H * box.s}px;--c:${panel.style.getPropertyValue('--c')};--sk-alpha:${opts.alpha}${z !== 'auto' ? `;z-index:${z}` : ''}`;
  dock.classList.toggle('shut', closed);
  dock.classList.toggle('hot', hot);
  dock.classList.toggle('moving', !!moving);
  const tab = dock.querySelector<HTMLElement>('.sk-tab')!;
  tab.querySelector('b')!.textContent = opts.name;
  tab.setAttribute('aria-label', `展开技能栏：${opts.name}`);
  tab.tabIndex = closed ? 0 : -1;
  // 刚收起来的那 0.2 秒里重画：动画接着放（负的 animation-delay），不从头来；过了就不放
  const age = closed ? performance.now() - shutAt : Infinity;
  dock.classList.toggle('fresh', age < TAB_IN_MS);
  tab.style.animationDelay = age < TAB_IN_MS ? `${-age}ms` : '';
  // 小标签挂在技能栏贴着的那个角上；那个角被牌桌上的按钮压着（技能栏挪到按钮底下了）就换一个角，不然收起来就点不开了
  const ax = spot?.ax === 1;
  const ay = spot?.ay === 1;
  const corners: [boolean, boolean][] = [
    [ax, ay],
    [!ax, ay],
    [ax, !ay],
    [!ax, !ay],
  ];
  const corner = (c: [boolean, boolean]) => {
    dock!.classList.toggle('ax', c[0]);
    dock!.classList.toggle('ay', c[1]);
  };
  const free = closed
    ? corners.find((c) => {
        corner(c);
        return tabFree(tab);
      })
    : undefined;
  corner(free ?? corners[0]);
}

// 小标签露在最上面，点得到（量不出来的当它点得到）
function tabFree(tab: HTMLElement): boolean {
  const r = tab.getBoundingClientRect();
  if (!r.width) return true;
  const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !el || tab.contains(el);
}

function refresh(): void {
  const p = panelNow();
  if (p && cur) place(p, cur.opts);
}

function close(): void {
  if (!shut) shutAt = performance.now();
  shut = true;
}

function collapse(): void {
  timer = 0;
  if (!cur?.opts.hide || hot || moving) return;
  close();
  refresh();
}

function setHot(v: boolean): void {
  if (v === hot) return;
  hot = v;
  window.clearTimeout(timer);
  timer = 0;
  if (v) shut = false;
  refresh();
}

// 真的拖起来了：整个页面的鼠标换成抓着的手（放大缩小是斜箭头），拖出技能栏外面也不变
function goLive(mv: Moving): void {
  mv.live = true;
  document.documentElement.classList.add(mv.kind === 'move' ? 'sk-dragging' : 'sk-sizing');
  refresh();
}

function eatClick(): void {
  eat = true;
  window.clearTimeout(eatTimer);
  eatTimer = window.setTimeout(() => (eat = false), 400);
}

// 牌桌每次画完调一次：host 是放面板的那一层（2.5D、3D 的 #hud，2D 的 #table）
export function syncSkillDock(host: HTMLElement, opts: DockOpts): void {
  cur = { host, opts };
  const panel = host.querySelector<HTMLElement>(':scope > .ability-panel');
  if (panel) place(panel, opts);
}

// 牌桌设置里的「恢复默认」：现在这种摆法回到原来的位置和大小
export function resetSkillDock(): void {
  const p = panelNow();
  const layout = p?.dataset.dock;
  if (!layout || !spots[layout]) return;
  delete spots[layout];
  save();
  refresh();
}

// 按在这些上面不拖：输入框、镜片（臼泽塞拖到头像上）、涅莉面板上拖运势曲线的那一块
const NO_DRAG = 'input, select, textarea, [contenteditable], [data-lens], [data-curve-edit]';
const isDock = (t: EventTarget | null) => !!(t as Element | null)?.closest?.('.ability-panel[data-dock], .sk-dock .sk-h, .sk-dock .sk-tab');

// 按在滚动条上（拖滚动条不是拖技能栏）
function onScrollbar(t: Element, e: PointerEvent): boolean {
  const el = t as HTMLElement;
  return el.scrollHeight > el.clientHeight + 1 && e.offsetX >= el.clientWidth;
}

if (typeof document !== 'undefined') {
  load();
  // 鼠标：指着技能栏（或者它的把手、小标签）就展开、不透明，离开一会儿再收起来
  document.addEventListener(
    'pointerover',
    (e) => {
      if (e.pointerType === 'mouse' && !moving) setHot(isDock(e.target));
    },
    true,
  );
  document.addEventListener(
    'pointerout',
    (e) => {
      if (e.pointerType === 'mouse' && !e.relatedTarget && !moving) setHot(false);
    },
    true,
  );
  // 手指：点技能栏就展开，点别处就收起来（开着自动隐藏的话）
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'mouse') return;
      const t = e.target as Element | null;
      if (t?.closest?.('.sk-dock .sk-tab')) eatClick();
      if (isDock(t)) {
        setHot(true);
        return;
      }
      if (!hot) return;
      hot = false;
      if (cur?.opts.hide) close();
      refresh();
    },
    true,
  );
  // 按下：在面板上（或者把手上）。等别的拖法（镜片、运势曲线）先挑，挑走了的这里不管
  document.addEventListener('pointerdown', (e) => {
    if (e.defaultPrevented || moving || e.button > 0) return;
    const t = e.target as Element | null;
    const handle = t?.closest?.<HTMLElement>('.sk-dock .sk-h') ?? null;
    const panel = handle ? (handle.parentElement?.previousElementSibling as HTMLElement | null) : (t?.closest?.<HTMLElement>('.ability-panel[data-dock]') ?? null);
    if (!t || !panel?.matches('.ability-panel[data-dock]') || panel.classList.contains('sk-shut')) return;
    if (!handle) {
      if (t.closest(NO_DRAG) || onScrollbar(t, e)) return;
      // 手指在会滚的地方是滚：说明文字、自己会滚的面板
      if (e.pointerType !== 'mouse' && (panel.classList.contains('sk-scroll') || t.closest('.ab-desc'))) return;
    }
    const m = geomOf(panel);
    if (!m) return;
    const layout = panel.dataset.dock!;
    const box = spots[layout] ? spotBox(spots[layout], m.g) : { left: m.g.L, top: m.g.T, s: 1 };
    moving = { kind: handle?.classList.contains('sk-grip') ? 'size' : 'move', id: e.pointerId, x0: e.clientX, y0: e.clientY, live: false, layout, ...box, k: m.k, g: m.g };
    if (handle) {
      e.preventDefault();
      goLive(moving);
    }
  });
  window.addEventListener(
    'pointermove',
    (e) => {
      const mv = moving;
      if (!mv || e.pointerId !== mv.id) return;
      const dx = e.clientX - mv.x0;
      const dy = e.clientY - mv.y0;
      if (!mv.live) {
        if (Math.hypot(dx, dy) < DRAG_PX) return;
        goLive(mv);
      }
      e.preventDefault();
      if (mv.kind === 'move') {
        const b = clampBox(mv.left + dx / mv.k, mv.top + dy / mv.k, mv.s, mv.g);
        spots[mv.layout] = spotAt(b.left, b.top, mv.s, mv.g);
      } else {
        const s = Math.min(scaleBy(mv.s, mv.g.W * mv.s * mv.k, mv.g.H * mv.s * mv.k, dx, dy), fitCap(mv.g));
        const b = clampBox(mv.left, mv.top, s, mv.g);
        spots[mv.layout] = spotAt(b.left, b.top, s, mv.g);
      }
      refresh();
    },
    { passive: false },
  );
  const end = (e: PointerEvent) => {
    const mv = moving;
    if (!mv || e.pointerId !== mv.id) return;
    moving = null;
    document.documentElement.classList.remove('sk-dragging', 'sk-sizing');
    if (mv.live) {
      save();
      eatClick();
    }
    // 鼠标拖完停在技能栏外面：照常过一会儿收起来
    if (e.pointerType === 'mouse') hot = isDock(document.elementFromPoint(e.clientX, e.clientY));
    refresh();
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  // 拖完松手、点小标签展开：跟着来的 click 不算（不然会按到技能、选中丰音的木札）
  window.addEventListener(
    'click',
    (e) => {
      if (!eat) return;
      eat = false;
      e.stopImmediatePropagation();
      e.preventDefault();
    },
    true,
  );
  // 牌面、头像是图片的话按住会被浏览器当成拖图片
  document.addEventListener('dragstart', (e) => {
    if (isDock(e.target)) e.preventDefault();
  });
  // 小标签：鼠标点一下、键盘回车也能展开
  document.addEventListener('click', (e) => {
    if (!(e.target as Element | null)?.closest?.('.sk-dock .sk-tab')) return;
    hot = true;
    shut = false;
    refresh();
    panelNow()?.querySelector<HTMLElement>('button:not([disabled]), [tabindex="0"]')?.focus({ preventScroll: true });
  });
  // 双击右下角：回到原来大小（位置不动）
  document.addEventListener('dblclick', (e) => {
    const grip = (e.target as Element | null)?.closest?.<HTMLElement>('.sk-dock .sk-grip');
    const panel = grip?.parentElement?.previousElementSibling as HTMLElement | null;
    const layout = panel?.dataset.dock;
    const m = panel && geomOf(panel);
    if (!layout || !m || !spots[layout]) return;
    const b = spotBox(spots[layout], m.g);
    const c = clampBox(b.left, b.top, 1, m.g);
    spots[layout] = spotAt(c.left, c.top, 1, m.g);
    save();
    refresh();
  });
  window.addEventListener('resize', () => refresh());
}
