import './portraitFire.css';
import { loadMarks } from '../assets/blinkMaker';
import type { EyeMark } from '../assets/slots';
import { type SkinSlot, blinkArt, skinOf } from '../ui3d/looks';
import { type EyeBox, FLAME_TONES, Flame, type LidState, drawEyeFires } from './eyeFlame';
import type { FireView } from './nellyFire';

// 头像框上的眼中火（涅莉）：头像框里盖一层透明画布，在头像的两只眼睛上现画火（eyeFlame.ts），2D、2.5D、俯视 2D 都是这一套。
//
// 眼睛在哪：照头像框里正放着的那张图自己身上的记号（素材导入页「做眨眼」「标火的位置」时框的，slots.ts 的 EyeMark）：
// 「头像」「能力发动头像」「懵逼」各是各的，换了图记号就跟着旧图没了，不会点到别的图的眼睛上。
// 「头像」没有记号（这以前做的眨眼）：先看这个浏览器里做眨眼时记下的框（blinkMaker.ts 的 localStorage），再看闭眼图
// （透明底、只有两只眼睛那里有东西，那两块就是眼睛）。别的图没标过就不画（素材导入页那一格上会说还没标）；
// 只显示一个字（没换头像）的头像框，火点在字上面。
// 头像眨眼（faceFx.ts 盖上半闭、闭眼的图）：火跟着合上（eyeFlame.ts 的 drawEyeFires）。
//
// 牌桌每有一点动静就整个重画（innerHTML）：重画时 html() 先放一个占位的 <canvas>，重画完（同一轮的微任务里）
// 换成一直画着的那一块，所以火不会因为重画闪一下、也不会从头烧起。火每帧自己画（requestAnimationFrame），头像框不在了就停。

export class PortraitFire {
  private entries = new Map<string, Entry>();
  private raf = 0;
  private last = 0;
  private dead = false;
  private queued = false;
  private readonly reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // root：头像框都画在它里面（它不在页面上了就自己停）；enabled：设置里开着没有（每次问一遍）
  constructor(
    private root: ParentNode,
    private enabled: () => boolean = () => true,
  ) {}

  // 画头像框时调：key 是哪个头像框（座位号），id 是谁，src 是头像框里现在放的图（没有图是空的），
  // view 是这一刻的火：undefined 这个座位没有火，null 局与局之间（照上一刻的留着）。返回放进 .portrait 里的占位画布
  html(key: string, id: string, src: string, view: FireView | null | undefined): string {
    key = key.replace(/[^\w-]/g, '_');
    if (this.dead || !this.enabled() || view === undefined) {
      this.drop(key);
      return '';
    }
    let e = this.entries.get(key);
    if (!e || e.id !== id) {
      this.drop(key);
      e = newEntry(key, id, this.entries.size, this.reduced);
      this.entries.set(key, e);
      // 刚出现（开局、换视角）就是现在的样子，不从小烧起
      if (view) for (const f of e.flames) f.set(view.level, true);
    }
    e.src = src;
    e.seen = performance.now();
    if (view) {
      e.view = view;
      for (const f of e.flames) {
        f.set(view.level);
        f.style = view.style;
        f.tone = FLAME_TONES[view.palette];
      }
    }
    if (!e.flames.some((f) => f.alive())) return '';
    this.adoptSoon();
    this.run();
    return `<canvas class="pfire" data-pfire="${key}" aria-hidden="true"></canvas>`;
  }

  // 和了三倍满的那一下：火往上一窜、变成金色
  flare(key: string): void {
    const e = this.entries.get(key.replace(/[^\w-]/g, '_'));
    if (!e) return;
    for (const f of e.flames) if (f.level > 0.05) f.flare();
    this.run();
  }

  // 离开牌桌：停掉
  stop(): void {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    for (const e of this.entries.values()) e.canvas.remove();
    this.entries.clear();
  }

  private drop(key: string): void {
    const e = this.entries.get(key);
    if (!e) return;
    e.canvas.remove();
    this.entries.delete(key);
  }

  // 重画完把占位的画布换成一直画着的那一块
  private adoptSoon(): void {
    if (this.queued) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      for (const e of this.entries.values()) {
        const spot = this.root.querySelector<HTMLCanvasElement>(`canvas.pfire[data-pfire="${e.key}"]`);
        if (spot && spot !== e.canvas) {
          spot.replaceWith(e.canvas);
          this.paint(e);
        }
      }
    });
  }

  private run(): void {
    if (this.raf || this.dead) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  private readonly tick = (ms: number): void => {
    this.raf = 0;
    if (this.dead) return;
    if ((this.root as Node).isConnected === false) return this.stop();
    const dt = Math.min(0.1, Math.max(0, (ms - this.last) / 1000));
    this.last = ms;
    const t = ms / 1000;
    // 风：慢慢地左右换，同一个头像框的两只眼睛一起摆
    const wind = this.reduced ? -0.4 : Math.sin(t * 0.37) * 0.7 + Math.sin(t * 0.91 + 1) * 0.3 - 0.25;
    if (!this.enabled()) {
      for (const k of [...this.entries.keys()]) this.drop(k);
      return;
    }
    for (const [k, e] of this.entries) {
      for (const f of e.flames) {
        f.wind = wind;
        f.update(dt);
      }
      // 这个头像框已经不在页面上了（换了人、离开牌桌）：不再管它
      if (!e.canvas.isConnected) {
        if (ms - e.seen > 3000) this.entries.delete(k);
        continue;
      }
      this.paint(e);
    }
    if ([...this.entries.values()].some((e) => e.flames.some((f) => f.alive()))) this.raf = requestAnimationFrame(this.tick);
  };

  private paint(e: Entry): void {
    const c = e.canvas;
    const box = c.parentElement;
    if (!box) return;
    const W = box.clientWidth;
    const H = box.clientHeight;
    if (W < 2 || H < 2) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.round(W * dpr);
    const ch = Math.round(H * dpr);
    if (c.width !== cw || c.height !== ch) {
      c.width = cw;
      c.height = ch;
    }
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    if (!e.flames.some((f) => f.alive())) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const img = box.querySelector<HTMLImageElement>(':scope > img:not(.ffx)');
    if (!img) {
      // 只有一个字：字上面点一小簇火
      const f = e.flames[0];
      f.draw(ctx, W * 0.5, H * 0.3, W * 0.055, H * 0.22);
      return;
    }
    if (!img.naturalWidth || !e.src) return;
    const eyes = eyesOf(e.id, e.src, img.naturalWidth, img.naturalHeight);
    if (!eyes) return;
    // 和头像那张图一样铺：铺满（cover）、照 object-position 裁
    const nw = img.naturalWidth;
    const nh = img.naturalHeight;
    const [fit, px, py] = placement(img);
    const k = fit === 'contain' ? Math.min(W / nw, H / nh) : Math.max(W / nw, H / nh);
    ctx.translate((W - nw * k) * px, (H - nh * k) * py);
    // 头像正在眨眼（faceFx.ts 盖上了半闭眼、闭眼的图）：火跟着眼睛合上
    const lid = box.querySelector<HTMLImageElement>(':scope > img.ffx.on');
    const state: LidState = !lid ? 'open' : lid.dataset.ffx?.endsWith(':half') ? 'half' : 'shut';
    drawEyeFires(ctx, e.flames, eyes, k, state, H < 90 ? 8 : 9);
  }
}

interface Entry {
  key: string;
  id: string;
  canvas: HTMLCanvasElement;
  flames: Flame[]; // 两只眼睛各一团（种子不同，不会一起动）；只有一个字的头像框用第一团
  view: FireView | null;
  src: string;
  seen: number;
}

function newEntry(key: string, id: string, n: number, reduced: boolean): Entry {
  const canvas = document.createElement('canvas');
  canvas.className = 'pfire';
  canvas.dataset.pfire = key;
  canvas.setAttribute('aria-hidden', 'true');
  const flames = [0, 1].map((i) => new Flame({ seed: 3.1 + n * 5.7 + i * 2.3, reduced }));
  return { key, id, canvas, flames, view: null, src: '', seen: performance.now() };
}

// 头像的 <img> 怎么铺：object-fit（cover / contain）和 object-position（百分比）
const placed = new WeakMap<HTMLImageElement, [string, number, number]>();
function placement(img: HTMLImageElement): [string, number, number] {
  let p = placed.get(img);
  if (!p) {
    const cs = getComputedStyle(img);
    const [x = '50%', y = '50%'] = (cs.objectPosition || '50% 50%').split(/\s+/);
    p = [cs.objectFit === 'contain' ? 'contain' : 'cover', pct(x), pct(y)];
    placed.set(img, p);
  }
  return p;
}

function pct(v: string): number {
  if (v === 'left' || v === 'top') return 0;
  if (v === 'right' || v === 'bottom') return 1;
  if (v === 'center') return 0.5;
  const n = parseFloat(v);
  return v.endsWith('%') && Number.isFinite(n) ? n / 100 : 0.5;
}

// ---------- 头像上两只眼睛在哪 ----------

// 头像框里会放的几张图：平时的头像、能力发动、懵逼（app.ts 的 seatFrameHtml 照情形挑一张）
export const FIRE_SLOTS: SkinSlot[] = ['face', 'power', 'blank'];

// 图上的记号（图的几成）换成这张图的像素
export const eyesInPx = (eyes: EyeMark[], w: number, h: number): EyeBox[] => eyes.map((e) => ({ ...e, x: e.x * w, y: e.y * h, w: e.w * w, h: e.h * h }));

// 每帧都要问：同一张图同样大小换算过一次就记着
const pxCache = new WeakMap<EyeMark[], { w: number; h: number; px: EyeBox[] }>();
function marksInPx(eyes: EyeMark[], w: number, h: number): EyeBox[] {
  const hit = pxCache.get(eyes);
  if (hit && hit.w === w && hit.h === h) return hit.px;
  const px = eyesInPx(eyes, w, h);
  pxCache.set(eyes, { w, h, px });
  return px;
}

// 闭眼图里读出来的眼睛（照闭眼图的网址存；重做了眨眼网址就变了）
const shutCache = new Map<string, EyeBox[] | null | 'pending'>();

// 头像框里这张图（src，原图 w×h 像素）上两只眼睛的框（图的像素坐标）；不知道、还在算是 null
export function eyesOf(id: string, src: string, w: number, h: number): EyeBox[] | null {
  for (const slot of FIRE_SLOTS) {
    const art = skinOf(id, slot);
    if (!art || art.video || art.url !== src) continue;
    if (art.eyes?.length) return marksInPx(art.eyes, w, h);
    if (slot !== 'face') return null;
    // 以前做的眨眼：这个浏览器里记下的框，再不行看闭眼图
    const marks = art.sig ? loadMarks(id, art.sig) : null;
    if (marks?.eyes.length) return marks.eyes;
    const blink = blinkArt(id);
    if (!blink || blink.face !== src) return null;
    const hit = shutCache.get(blink.shut);
    if (hit !== undefined) return hit === 'pending' ? null : hit;
    shutCache.set(blink.shut, 'pending');
    void readShut(blink.shut).then((eyes) => shutCache.set(blink.shut, eyes));
    return null;
  }
  return null;
}

// 读闭眼图：缩到长边 512 以内看哪里不透明（素材导入页「做眨眼」也用它：以前做的眨眼没记下框时，照闭眼图接着改）
export async function readShut(url: string): Promise<EyeBox[] | null> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    await img.decode();
    const s = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * s));
    const h = Math.max(1, Math.round(img.naturalHeight * s));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const eyes = eyesFromShut(ctx.getImageData(0, 0, w, h));
    return eyes && eyes.map((b) => ({ x: b.x / s, y: b.y / s, w: b.w / s, h: b.h / s }));
  } catch {
    return null;
  }
}

// 闭眼图（透明底，只有眼睛那两块）上两只眼睛的框。做眨眼盖上去的那一块比框大一圈、边上慢慢淡掉
// （blinkGen.ts：形状照框，往外 30% 淡掉），只算够不透明的地方，再收回一点。找不到两块就是 null
export function eyesFromShut(px: { data: ArrayLike<number>; width: number; height: number }): EyeBox[] | null {
  const { data, width: W, height: H } = px;
  const solid = (x: number, y: number) => data[(y * W + x) * 4 + 3] >= 128;
  const cols = new Array<number>(W).fill(0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (solid(x, y)) cols[x]++;
  // 不透明的列连成几段（中间断开几列的算一段：头发挡住的地方是空的）
  const gap = Math.max(2, Math.round(W * 0.02));
  const runs: { x0: number; x1: number; n: number }[] = [];
  for (let x = 0; x < W; x++) {
    if (!cols[x]) continue;
    const r = runs[runs.length - 1];
    if (r && x - r.x1 <= gap) {
      r.x1 = x;
      r.n += cols[x];
    } else runs.push({ x0: x, x1: x, n: cols[x] });
  }
  const two = runs.sort((a, b) => b.n - a.n).slice(0, 2);
  if (two.length < 2 || two[1].n < two[0].n * 0.25) return null;
  const eyes: EyeBox[] = [];
  for (const r of two.sort((a, b) => a.x0 - b.x0)) {
    let y0 = H;
    let y1 = -1;
    for (let y = 0; y < H; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        if (!solid(x, y)) continue;
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
        break;
      }
    }
    if (y1 < y0) return null;
    // 够不透明的地方比框大 15% 左右：收回来
    const cx = (r.x0 + r.x1 + 1) / 2;
    const cy = (y0 + y1 + 1) / 2;
    const w = (r.x1 + 1 - r.x0) / 1.15;
    const h = (y1 + 1 - y0) / 1.15;
    if (w < 3 || h < 2) return null;
    eyes.push({ x: cx - w / 2, y: cy - h / 2, w, h });
  }
  return eyes;
}
