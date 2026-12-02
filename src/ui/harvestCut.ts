import './harvestCut.css';
import { type TileId, isRed, kindOf } from '../engine/tiles';
import { tileHtml } from './tile';
import { faceSvg } from './tileArt';
import { type Art, type Canopy, type View, buildCanopy, buildGrapes, harvestArt, lerp, paintBark, paintCanopy, paintCanopyGrow, paintGrapes, paintRipples, paintSea, paintSprout, smooth, viewOf } from './harvestArt';
import { type HarvestCue, type HarvestTimes, type Pt, harvestCues, harvestRng, harvestRow, harvestTimes, spanT } from './harvestPlan';

// 涉谷尧深「收获时期」的那一层（分镜见 harvestPlan.ts），三种视角共用：盖住整个页面，一个镜头一个镜头放。
// 景画在一张 canvas 上（harvestArt.ts）；最后的手牌是立体的牌（DOM，和牌桌上的牌一样的牌面，CSS 3D 摆镜头）。
// 完整的那种分两段：前一段在上一局收场的牌桌上（牌桌还没收）——桌面泛光，她牌河里的牌一张张陷进桌面
// （3D、2.5D 是牌桌自己画的，跟着 onTime 走；2D 是这里直接动牌河里的那几张牌）；这一层盖严的那一刻叫 onCover，
// 底下收桌、发下一局的牌，她的新手牌从 feed 送进来；后一段在这一层上放完，摊开手牌，再淡掉。
// 发完牌才放的短的那种没有前一段：开头牌桌泛一下光就盖上来，手牌一开始就给。
// 点一下：还没摊牌就直接跳到摊牌，摊着的时候再点就收场。

export interface HarvestCutOpts {
  host: HTMLElement; // 牌桌（.stage3d，或者 2D 的 .stage .table）：它被换掉了就收场；2D 发光的桌布垫在它里面
  flat: boolean; // 2D 牌桌
  // 2D，从上一局收场的牌桌演起：她牌河里的牌（sel：在 host 里找它们的选择器；tiles：各是哪一张，和找到的顺序一样），照 times.sinks 一张张陷下去
  river?: { sel: string; tiles: TileId[] };
  hand?: { hand: TileId[]; fruit: TileId[] }; // 她的手牌、收回来的那几张；从上一局演起的那种这时还没发牌，等 onCover 里 feed
  name: string;
  times: HarvestTimes; // 用 harvestCutTimes 算（系统设了减少动态效果时是定住的那种）
  seed: number;
  handAt?: () => Pt | null; // 她手牌的中心（页面上的像素）：摊开的那一排最后收回这里
  wait?: () => number; // 还要等多少毫秒才开演（3D 牌桌的发牌动画、别人的切入）；等的时候演出停在开头
  onTime?: (ms: number) => void; // 每一帧：演出走到第几毫秒（3D 牌桌的桌布、陷下去的牌跟着走）
  onCue?: (cue: HarvestCue) => void;
  // 这一层盖严了（只叫一次；跳过、提前收场时也先叫）：在这里收桌、发下一局的牌，把她的手牌 feed 进来。
  // 没 feed（下一局要先选技能、没收获到）就不往下演，这一层直接淡掉
  onCover?: () => void;
  onDone?: () => void; // 开始收场：牌局可以接着走（只叫一次）
  onEnd?: () => void; // 整个收掉了
}

export interface HarvestCutCtl {
  stop(): void; // 提前收掉（不调 onCover、onDone、onEnd）
  feed(hand: TileId[], fruit: TileId[]): void; // 发完牌了：她现在的手牌、收回来的那几张
}

// 系统设了“减少动态效果”：不从上一局的牌桌演起，发完牌只把摊开的手牌定住放一会儿
export const harvestReduced = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// 这一次演出的时间表。river：她牌河里有几张要陷下去（从上一局收场的牌桌演起的那种）；short：发完牌才放的短的
export const harvestCutTimes = (river: number, short: boolean): HarvestTimes => harvestTimes(river, { short, still: harvestReduced() });

// 等牌桌：动画还剩这么久就开演；最多等这么久（牌桌一直说忙也照样开演）
const WAIT_SLACK = 250;
const WAIT_MAX = 15000;

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const GAP = 1.04; // 牌挨着牌：一张牌占多宽（按牌宽算）

// ---------- 2D：牌河里的牌一点点碎掉 ----------

const DIS_PAD = 4; // 画碎掉的牌那张 canvas 比牌大一圈（像素，牌桌坐标）

class SeedDissolve {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private src: ImageData | null = null;
  private noise: Float32Array;
  private out: ImageData;
  private shown = -1;
  private img = new Image();
  private w: number;
  private h: number;
  private radius: number;
  private edge: string;
  private body: string;

  constructor(
    tile: HTMLElement,
    id: TileId,
    private scale: number, // 牌桌坐标一像素是几个画布像素
    seed: number,
  ) {
    // 牌多大、什么颜色现在就量好：过一会儿它的牌身要藏起来（换成这张 canvas），那时再量就是透明的了
    const cs = getComputedStyle(tile);
    this.w = tile.offsetWidth;
    this.h = tile.offsetHeight;
    this.radius = parseFloat(cs.borderTopLeftRadius) || 3;
    this.edge = cs.getPropertyValue('--tile-edge').trim() || '#d9ceb4';
    this.body = cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' ? cs.backgroundColor : '#f8f4e9';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'hv-dis-canvas';
    const W = (this.canvas.width = Math.max(4, Math.round((this.w + DIS_PAD * 2) * scale)));
    const H = (this.canvas.height = Math.max(4, Math.round((this.h + DIS_PAD * 2) * scale)));
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
    this.out = this.ctx.createImageData(W, H);
    // 噪声：两层值噪声，边上先碎
    const rnd = harvestRng(seed);
    const grid = (cell: number) => {
      const gw = Math.ceil(W / cell) + 2;
      const gh = Math.ceil(H / cell) + 2;
      const v = Float32Array.from({ length: gw * gh }, () => rnd());
      return (x: number, y: number) => {
        const fx = x / cell;
        const fy = y / cell;
        const ix = Math.floor(fx);
        const iy = Math.floor(fy);
        const tx = fx - ix;
        const ty = fy - iy;
        const sx = tx * tx * (3 - 2 * tx);
        const sy = ty * ty * (3 - 2 * ty);
        const a = v[iy * gw + ix];
        const b = v[iy * gw + ix + 1];
        const c = v[(iy + 1) * gw + ix];
        const d = v[(iy + 1) * gw + ix + 1];
        return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
      };
    };
    const n1 = grid(Math.max(3, 5 * scale));
    const n2 = grid(Math.max(1.5, 2 * scale));
    this.noise = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const r = Math.min(1, Math.hypot((x - W / 2) / (W / 2), (y - H / 2) / (H / 2)));
        this.noise[y * W + x] = n1(x, y) * 0.68 + n2(x, y) * 0.17 + 0.15 * (1 - r);
      }
    }
    this.img.onload = () => this.paint();
    this.img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(faceSvg(kindOf(id), isRed(id)))}`;
    this.paint();
  }

  // 照着 2D 的牌画一张：牌身、底下一道牌边、牌面
  private paint(): void {
    const x = this.ctx;
    const { w, h } = this;
    x.clearRect(0, 0, this.canvas.width, this.canvas.height);
    x.save();
    x.scale(this.scale, this.scale);
    x.translate(DIS_PAD, DIS_PAD);
    x.fillStyle = this.edge;
    x.beginPath();
    x.roundRect(0, 2, w, h, this.radius);
    x.fill();
    x.fillStyle = this.body;
    x.beginPath();
    x.roundRect(0, 0, w, h, this.radius);
    x.fill();
    if (this.img.complete && this.img.naturalWidth) {
      // 牌面照 .face 的 padding（8% 6%，都按牌宽算）摆，等比放进去
      const px = w * 0.06;
      const py = w * 0.08;
      const bw = w - px * 2;
      const bh = h - py * 2;
      const k = Math.min(bw / this.img.naturalWidth, bh / this.img.naturalHeight);
      const dw = this.img.naturalWidth * k;
      const dh = this.img.naturalHeight * k;
      x.drawImage(this.img, px + (bw - dw) / 2, py + (bh - dh) / 2, dw, dh);
    }
    x.restore();
    this.src = x.getImageData(0, 0, this.canvas.width, this.canvas.height);
    const last = this.shown;
    this.shown = -1;
    if (last >= 0) this.draw(last / 400);
  }

  // 碎到 p（0 完整，1 全没了）：噪声比 p 小的地方没了，碎口那一圈发白光
  draw(p: number): void {
    const src = this.src;
    if (!src) return;
    const q = Math.round(p * 400);
    if (q === this.shown) return;
    this.shown = q;
    const a = src.data;
    const o = this.out.data;
    const n = this.noise;
    const cut = -0.02 + p * 1.07;
    for (let i = 0, j = 0; i < n.length; i++, j += 4) {
      const alpha = a[j + 3];
      if (!alpha || n[i] < cut) {
        o[j + 3] = 0;
        continue;
      }
      const edge = p > 0 ? 1 - Math.min(1, (n[i] - cut) / 0.07) : 0;
      o[j] = a[j] + (226 - a[j]) * edge;
      o[j + 1] = a[j + 1] + (255 - a[j + 1]) * edge;
      o[j + 2] = a[j + 2] + (242 - a[j + 2]) * edge;
      o[j + 3] = alpha;
    }
    this.ctx.putImageData(this.out, 0, 0);
  }
}

// ---------- 那一层 ----------

// 手牌那一排：斜着滑进来时的样子、摊平以后的样子
interface HandLay {
  T: number; // 牌在它自己那一排里多宽（斜着时离镜头最近的那张看上去就这么大）
  H: number;
  D: number;
  p: number;
  rw: number; // 摊平以后看上去多宽
  rh: number;
  total: number; // 那一排多长
  rz: number; // 斜着时：在画面里转多少、往里扭多少（弧度）
  ry: number;
  near: Pt; // 斜着时最近那一头在哪（那一排左端、上下的正中，没算透视之前的位置）
  flat: Pt; // 摊平以后左端在哪
  flatZ: number;
  rowY: number; // 摊平以后那一排上下的正中在画面哪里
  rowW: number; // 摊平以后看上去多长
  gap: number; // 收回来的和其余的之间空多少（那一排自己的尺寸）
}

class HarvestCut {
  private t: HarvestTimes;
  private el: HTMLDivElement;
  private cv: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private fx: HTMLCanvasElement | null = null; // 2D：牌河上冒的光点、喝下去的那一圈光
  private fxCtx: CanvasRenderingContext2D | null = null;
  private handEl: HTMLDivElement;
  private rowBox: HTMLDivElement;
  private handEls: HTMLElement[] = [];
  private row: { id: TileId; fruit: boolean }[] = [];
  private plate: HTMLDivElement;
  private title: HTMLDivElement;
  private flash: HTMLDivElement;
  private felt: HTMLDivElement | null = null;
  private art: Art = harvestArt();
  private canopy: Canopy | null = null;
  private grapes: HTMLCanvasElement | null = null;
  private view: View = viewOf(1, 1);
  private dpr = 1;
  private hl: HandLay | null = null;
  private dissolves: (SeedDissolve | undefined)[] = [];
  private riverMid: Pt | null = null; // 她牌河的正中（页面上的像素）
  private start = performance.now();
  private born = this.start;
  private held: boolean; // 还在等牌桌（时间停在 0）
  private raf = 0;
  private timer = 0;
  private over = false;
  private released = false;
  private covered = false; // 已经盖严、叫过 onCover 了
  private fed = false; // 手牌送进来了
  private aborted = false; // 盖严以后没等到手牌：只剩淡掉
  private cues: { at: number; cue: HarvestCue }[];
  private cueAt = 0;
  private handShown = true;

  constructor(private o: HarvestCutOpts) {
    this.t = o.times;
    this.held = !!o.wait;
    this.cues = harvestCues(this.t);

    this.el = document.createElement('div');
    this.el.className = 'hv-cut';
    this.cv = document.createElement('canvas');
    this.cv.className = 'hv-scene';
    this.ctx = this.cv.getContext('2d')!;
    // 最后的手牌
    this.handEl = document.createElement('div');
    this.handEl.className = 'hv-hand';
    this.rowBox = document.createElement('div');
    this.rowBox.className = 'hv-rowbox';
    this.handEl.appendChild(this.rowBox);
    this.plate = document.createElement('div');
    this.plate.className = 'hv-plate';
    this.title = document.createElement('div');
    this.title.className = 'hv-title';
    this.flash = document.createElement('div');
    this.flash.className = 'hv-flash';
    this.el.append(this.cv, this.plate, this.handEl, this.title, this.flash);
    if (o.flat && o.river && this.t.sinks.length) {
      this.fx = document.createElement('canvas');
      this.fxCtx = this.fx.getContext('2d')!;
      this.el.insertBefore(this.fx, this.cv);
    }
    // 点一下跳过（这一层盖住整个页面，演出的时候点不到牌桌上的东西）
    this.el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.skip();
    });
    document.body.appendChild(this.el);
    if (o.flat) {
      // 发光的桌布垫在牌桌最底下（牌、牌河都在它上面）
      this.felt = document.createElement('div');
      this.felt.className = 'hv-felt';
      o.host.insertBefore(this.felt, o.host.firstChild);
    }
    this.layout();
    if (o.hand) this.feed(o.hand.hand, o.hand.fruit);
    window.addEventListener('resize', this.onResize);
    this.arm(this.t.total + (o.wait?.() ?? 0));
    this.raf = requestAnimationFrame(this.frame);
  }

  // 页面在后台时不出帧：到点了照样收场，牌局不会卡住
  private arm(left: number): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.finish(), Math.max(0, left) + 120);
  }

  // ---------- 时间 ----------

  private skip(): void {
    if (this.over || this.held) return;
    const t = this.t;
    const real = performance.now();
    const ms = real - this.start;
    let to: number;
    if (ms < t.reveal[0]) to = t.reveal[0];
    else if (ms < t.out[0]) to = t.out[0];
    else return;
    this.jump(to);
  }

  // 直接跳到第 to 毫秒：跳过去的那几下不再响（落在 to 上的那一下照响）
  private jump(to: number): void {
    this.start = performance.now() - to;
    while (this.cueAt < this.cues.length && this.cues[this.cueAt].at < to - 1) this.cueAt++;
    this.arm(this.t.total - to);
  }

  // 发完牌了：她现在的手牌、收回来的那几张
  feed(hand: TileId[], fruit: TileId[]): void {
    if (this.fed) return;
    this.fed = true;
    this.row = harvestRow(hand, fruit);
    this.rowBox.innerHTML = this.row
      .map((r) => `<div class="hv-blk${r.fruit ? ' fruit' : ''}"><i class="k"></i><div class="f">${tileHtml(r.id, { size: 'hand' })}</div><i class="t"></i><i class="b"></i><i class="l"></i><i class="r"></i></div>`)
      .join('');
    this.handEls = [...this.rowBox.querySelectorAll<HTMLElement>('.hv-blk')];
    this.title.innerHTML = `<small>HARVEST TIME</small><b>收获时期</b><span>${this.o.name} · 收回 ${fruit.length} 张</span>`;
    this.layoutHand();
  }

  // 这一层盖严了：牌河那一段收掉，叫底下收桌、发牌；没等到手牌就不往下演，直接淡掉
  private cover(): void {
    if (this.covered) return;
    this.covered = true;
    this.riverEnd();
    this.o.onCover?.();
    if (this.fed || this.over) return;
    this.aborted = true;
    this.cueAt = this.cues.length;
    if (performance.now() - this.start < this.t.out[0]) this.jump(this.t.out[0]);
  }

  // 开始收场：牌局接着走，点得到牌桌了
  private release(): void {
    if (this.released) return;
    this.released = true;
    this.el.classList.add('done');
    this.o.onDone?.();
  }

  private finish(): void {
    if (this.over) return;
    // 还没盖严就要收了（牌桌被换掉、页面在后台到点了）：下一局的牌照样要发
    this.cover();
    this.cancel();
    this.release();
    this.o.onEnd?.();
  }

  // 提前收掉（离开牌桌）：不调 onCover、onDone、onEnd
  cancel(): void {
    if (this.over) return;
    this.over = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.timer);
    window.removeEventListener('resize', this.onResize);
    this.riverEnd();
    this.el.remove();
    this.felt?.remove();
  }

  private onResize = (): void => this.layout();

  private frame = (): void => {
    if (this.over) return;
    let real = performance.now();
    // 牌桌被换掉了（换视角、离开）：直接收场，牌局接着走
    if (!this.o.host.isConnected) {
      this.finish();
      return;
    }
    // 趁还没盖上来，把后面两幕的底先画好（各要几十毫秒）
    if (!this.canopy && this.t.canopy[1] > this.t.canopy[0]) this.canopy = buildCanopy(this.view, this.dpr, this.art, this.o.seed);
    else if (!this.grapes) this.grapes = buildGrapes(this.view, this.dpr, this.art, this.o.seed);
    // 牌桌还在发牌、别人的切入还在放：时间停在开头
    if (this.held) {
      const left = this.o.wait!();
      if (left > WAIT_SLACK && real - this.born < WAIT_MAX) {
        this.start = real;
        this.arm(this.t.total + left);
        this.raf = requestAnimationFrame(this.frame);
        return;
      }
      this.held = false;
      this.start = real;
      this.arm(this.t.total);
    }
    const t = this.t;
    let ms = real - this.start;
    this.o.onTime?.(ms);
    while (this.cueAt < this.cues.length && this.cues[this.cueAt].at <= ms) this.o.onCue?.(this.cues[this.cueAt++].cue);
    if (!this.covered && ms >= t.cover[1]) {
      this.cover();
      if (this.over) return;
      // 发牌要一会儿，没等到手牌时还会直接跳到收场：钟重新看一遍
      real = performance.now();
      ms = real - this.start;
    }
    if (ms >= t.out[0]) this.release();
    this.draw(ms);
    if (ms >= t.total) {
      this.finish();
      return;
    }
    this.raf = requestAnimationFrame(this.frame);
  };

  // ---------- 摆位置 ----------

  private layout(): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const v = (this.view = viewOf(w, h));
    // 大屏幕上不按满分辨率画：最多两百多万像素
    this.dpr = Math.max(0.5, Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2_400_000 / (w * h))));
    for (const c of [this.cv, this.fx]) {
      if (!c) continue;
      c.width = Math.round(w * this.dpr);
      c.height = Math.round(h * this.dpr);
    }
    this.canopy = null;
    this.grapes = null;
    this.el.style.setProperty('--u', `${v.u}px`);
    this.layoutHand();
  }

  // 手牌那一排
  private layoutHand(): void {
    const v = this.view;
    const { w, h, u } = v;
    const wide = w >= h;
    const cnt = this.row.length;
    if (!cnt) {
      this.hl = null;
      return;
    }
    const fruits = this.row.filter((r) => r.fruit).length;
    const gapK = fruits > 0 && fruits < cnt ? 0.45 : 0; // 收回来的和其余的之间空半张
    const rw = Math.min(76, Math.max(14, u * 0.092), (w * 0.93) / (cnt * GAP + gapK + 0.3));
    const rh = rw * 1.38;
    // 斜着时最近那张看上去多高
    const nearH = Math.min(u * 0.4, Math.max(h, w) * 0.3);
    const T = Math.round(Math.max(rw, nearH / 1.38));
    const H = Math.round(T * 1.38);
    const total = cnt * T * GAP;
    // 从左上（近）斜到右下（远）：最远那张只有最近那张的三成大
    const N: Pt = { x: w * (wide ? 0.25 : 0.2), y: h * (wide ? 0.25 : 0.2) };
    const F: Pt = { x: w * (wide ? 0.84 : 0.9), y: h * (wide ? 0.8 : 0.7) };
    const rho = 0.3;
    const O: Pt = { x: w / 2, y: h / 2 };
    const V: Pt = { x: N.x + (F.x - N.x) / (1 - rho), y: N.y + (F.y - N.y) / (1 - rho) }; // 那一排消失在哪一点
    const dist = Math.hypot(V.x - O.x, V.y - O.y);
    const q = 1 / rho - 1;
    const ry = Math.acos(Math.min(0.95, (dist * q) / total));
    const p = (total * Math.sin(ry)) / q;
    const m = rw / T; // 摊平以后缩到多少
    const rowW = cnt * rw * GAP + gapK * rw;
    const rowY = h * (wide ? 0.6 : 0.56);
    const flatScreen: Pt = { x: (w - rowW) / 2 + (rw * (GAP - 1)) / 2, y: rowY };
    const hl: HandLay = {
      T,
      H,
      D: Math.round(T * 0.6),
      p,
      rw,
      rh,
      total,
      rz: Math.atan2(V.y - O.y, V.x - O.x),
      ry,
      near: N,
      flat: { x: O.x + (flatScreen.x - O.x) / m, y: O.y + (flatScreen.y - O.y) / m },
      flatZ: p * (1 - 1 / m),
      rowY,
      rowW,
      gap: gapK * T,
    };
    this.hl = hl;
    this.handEl.style.perspective = `${p}px`;
    const rs = this.rowBox.style;
    rs.setProperty('--bw', `${T}px`);
    rs.setProperty('--bh', `${H}px`);
    rs.setProperty('--bd', `${hl.D}px`);
    const ps = this.plate.style;
    const pad = rw * 0.5;
    ps.left = `${(w - rowW) / 2 - pad}px`;
    ps.top = `${rowY - rh / 2 - pad}px`;
    ps.width = `${rowW + pad * 2}px`;
    ps.height = `${rh + pad * 2}px`;
    const ts = this.title.style;
    ts.left = `${w / 2}px`;
    ts.top = `${rowY - rh / 2 - pad}px`;
  }

  // ---------- 每一帧 ----------

  private draw(ms: number): void {
    const t = this.t;
    const v = this.view;
    const A = this.art;
    const sec = ms / 1000;
    const outLen = t.out[1] - t.out[0];
    // 这一层盖上来多少；收场时淡掉，底下是还泛着光的牌桌
    const cover = smooth(spanT(t.cover, ms)) * (1 - smooth(spanT([t.out[0] + outLen * 0.15, t.out[0] + outLen * 0.85], ms)));
    this.cv.style.opacity = cover.toFixed(3);
    if (this.felt) this.felt.style.opacity = (0.94 * spanT(t.tint, ms) * (1 - spanT([t.out[0] + outLen * 0.5, t.out[1]], ms))).toFixed(3);
    this.riverAt(ms, cover);
    let flash = 0;
    const cut = (at: number, len: number) => (flash = Math.max(flash, 1 - Math.abs(ms - at) / len));
    if (cover > 0.001) {
      const x = this.ctx;
      x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      x.globalAlpha = 1;
      x.globalCompositeOperation = 'source-over';
      if (this.aborted) {
        paintSea(x, v, sec, A);
      } else if (t.full && ms < t.wipe[1]) {
        // 发光的水面：涟漪、芽
        paintSea(x, v, sec, A);
        const sproutLen = t.sprout[1] - t.sprout[0];
        paintRipples(x, v, v.w / 2 + v.u * 0.02, v.h * 0.5, spanT([t.cover[0], t.sprout[0] + sproutLen * 0.75], ms));
        paintSprout(x, v, spanT(t.sprout, ms), spanT(t.wipe, ms), sec, A);
      } else if (t.full && ms < t.grow[1]) {
        // 枝叶从四面八方长进来；接上一个镜头：满屏的树皮退开
        this.canopy ??= buildCanopy(v, this.dpr, A, this.o.seed);
        const k = spanT(t.grow, ms);
        paintCanopyGrow(x, v, k, this.canopy, A, this.dpr);
        paintBark(x, v, A, 1 - smooth(k / 0.14), sec);
      } else if (t.canopy[1] > t.canopy[0] && ms < t.canopy[1]) {
        this.canopy ??= buildCanopy(v, this.dpr, A, this.o.seed);
        paintCanopy(x, v, spanT(t.canopy, ms), sec, this.canopy, A);
        cut(t.canopy[1], 110);
      } else {
        this.grapes ??= buildGrapes(v, this.dpr, A, this.o.seed);
        paintGrapes(x, v, spanT([t.sweep[0], t.reveal[0] + 1400], ms), sec, this.grapes, A, smooth(spanT([t.reveal[0], t.reveal[0] + 260], ms)));
        if (t.sweep[1] > t.sweep[0]) {
          cut(t.sweep[0], 150);
          // 斜着的那一排直接切到摊开的
          cut(t.reveal[0], 190);
        }
      }
    }
    // 换镜头的那一下闪一下白
    this.flash.style.opacity = this.aborted ? '0' : (Math.max(0, flash) * 0.7 * cover).toFixed(3);
    this.handAt(ms);
  }

  // 2D，上一局收场的牌桌：她牌河里的牌，第一张亮一下，一张接一张碎掉、陷下去；冒出光点，都陷下去以后荡开一圈光。
  // 牌桌每次重画都会把牌河换成新的元素，所以每一帧都重新找一遍，照演到哪里摆
  private riverAt(ms: number, cover: number): void {
    const r = this.o.river;
    const f = this.fxCtx;
    if (!r || !this.fx || !f || this.covered) return;
    const t = this.t;
    const v = this.view;
    const host = this.o.host;
    const box = host.getBoundingClientRect();
    const k = host.offsetWidth ? box.width / host.offsetWidth : 1; // 牌桌缩放了多少
    const els = host.querySelectorAll<HTMLElement>(r.sel);
    this.fx.style.opacity = (1 - cover).toFixed(3);
    f.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    f.clearRect(0, 0, v.w, v.h);
    f.save();
    f.beginPath();
    f.rect(box.left, box.top, box.width, box.height);
    f.clip();
    let sx = 0;
    let sy = 0;
    let n = 0;
    els.forEach((el, i) => {
      const sink = t.sinks[i];
      if (!sink) return;
      const rc = el.getBoundingClientRect();
      const cx = rc.left + rc.width / 2;
      const cy = rc.top + rc.height / 2;
      sx += cx;
      sy += cy;
      n++;
      const p = spanT(sink, ms);
      const s = el.style;
      if (p >= 1) s.visibility = 'hidden';
      else {
        s.visibility = '';
        const gk = i === 0 ? smooth(spanT(t.glow, ms)) * (0.7 + 0.3 * Math.sin(ms / 55)) : 0;
        const g = Math.max(gk * (1 - 0.6 * p), p > 0 ? 0.9 * (1 - p * 0.6) : 0);
        s.filter = g > 0.01 ? `drop-shadow(0 0 ${(2 + g * 6).toFixed(1)}px rgba(214, 255, 240, ${(0.4 + g * 0.6).toFixed(2)})) brightness(${(1 + g * 0.18).toFixed(3)})` : '';
        s.scale = p > 0 ? (1 - 0.14 * Math.pow(p, 1.5)).toFixed(3) : '';
        if (p > 0) {
          let hole = el.querySelector<HTMLElement>(':scope > .hv-hole');
          if (!hole) {
            hole = document.createElement('i');
            hole.className = 'hv-hole';
            el.insertBefore(hole, el.firstChild);
          }
          hole.style.opacity = (Math.sin(Math.PI * Math.min(1, p * 1.15)) * 0.95).toFixed(3);
          hole.style.transform = `translate(-50%, -50%) scale(${(0.55 + 0.75 * p).toFixed(3)})`;
          let d = this.dissolves[i];
          if (!d) d = this.dissolves[i] = new SeedDissolve(el, r.tiles[i] ?? 0, k * Math.min(window.devicePixelRatio || 1, 2), this.o.seed + i * 977);
          if (d.canvas.parentElement !== el) {
            el.appendChild(d.canvas);
            el.classList.add('hv-dis');
          }
          d.draw(p * p * (3 - 2 * p));
        }
      }
      // 碎口冒上来的光点
      const tw = Math.min(rc.width, rc.height);
      for (let j = 0; j < 9; j++) {
        const from = sink[0] + (sink[1] - sink[0]) * (j / 13);
        const age = (ms - from) / 1000;
        if (age <= 0 || age > 1.1) continue;
        const a = Math.sin((Math.PI * age) / 1.1);
        const rr = tw * 0.24 * (0.7 + ((j * 37) % 10) / 12);
        const dx = (((j * 53 + i * 17) % 21) / 10 - 1) * tw * 0.5 + Math.sin(age * 4 + j) * tw * 0.18;
        f.globalAlpha = a * 0.95;
        f.drawImage(this.art.white, cx + dx - rr, cy - age * tw * 2.6 - rr, rr * 2, rr * 2);
      }
    });
    if (n) this.riverMid = { x: sx / n, y: sy / n };
    // 桌面喝下去：一圈光从她的牌河荡开
    const wk = spanT(t.swallow, ms);
    const mid = this.riverMid;
    if (mid && wk > 0 && wk < 1) {
      const R = k * (24 + 500 * wk);
      const band = k * 34;
      const g = f.createRadialGradient(mid.x, mid.y, Math.max(0, R - band), mid.x, mid.y, R + band);
      g.addColorStop(0, 'rgba(255, 255, 255, 0)');
      g.addColorStop(0.5, `rgba(246, 255, 250, ${(Math.sin(Math.PI * wk) * 0.9).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      f.globalAlpha = 1;
      f.fillStyle = g;
      f.beginPath();
      f.arc(mid.x, mid.y, R + band, 0, TAU);
      f.fill();
    }
    f.restore();
  }

  // 牌河那一段收掉：牌河里的牌放回原样（牌桌马上要重画，没重画也不留痕迹）
  private riverEnd(): void {
    const r = this.o.river;
    if (!r || !this.fx) return;
    for (const el of this.o.host.querySelectorAll<HTMLElement>(r.sel)) {
      el.style.visibility = el.style.filter = el.style.scale = '';
      el.classList.remove('hv-dis');
      el.querySelector(':scope > .hv-hole')?.remove();
      el.querySelector(':scope > .hv-dis-canvas')?.remove();
    }
    this.dissolves = [];
    this.fx.remove();
    this.fx = this.fxCtx = null;
  }

  // 手牌：从远处斜着一排滑进来 → 停一下 → 直接切到摊开的一排 → 摊着 → 收回她手里
  private handAt(ms: number): void {
    const t = this.t;
    const hl = this.hl;
    const on = !!hl && !this.aborted && ms >= t.sweep[0];
    if (this.handShown !== on) {
      this.handShown = on;
      this.handEl.style.display = on ? '' : 'none';
    }
    const showK = on ? smooth(spanT([t.reveal[0], t.reveal[0] + 300], ms)) * (1 - spanT([t.out[0], t.out[0] + (t.out[1] - t.out[0]) * 0.5], ms)) : 0;
    this.plate.style.opacity = showK.toFixed(3);
    this.title.style.opacity = showK.toFixed(3);
    this.title.style.transform = `translate(-50%, -100%) scale(${(0.92 + 0.08 * smooth(spanT([t.reveal[0], t.reveal[0] + 420], ms))).toFixed(3)})`;
    if (!on || !hl) return;
    const v = this.view;
    const still = t.sweep[1] <= t.sweep[0];
    const flat = ms >= t.reveal[0]; // 摊开了
    // 滑进来：沿着那一排自己的方向，从远处（右下）冲到跟前，越近越慢；停着的时候还在慢慢往前挪
    const sw = spanT(t.sweep, ms);
    const slide = flat ? 0 : Math.pow(1 - sw, 3) * hl.total * 3.4 - spanT(t.pose, ms) * hl.T * 0.12;
    let px = flat ? hl.flat.x : hl.near.x;
    let py = flat ? hl.flat.y : hl.near.y;
    let pz = flat ? hl.flatZ : 0;
    const rz = flat ? 0 : hl.rz;
    const ry = flat ? 0 : hl.ry;
    // 斜着时稍微仰一点，看得到牌顶
    const rx = flat ? 0 : -10 * DEG;
    let alpha = still ? smooth(spanT([t.reveal[0], t.reveal[0] + 300], ms)) : smooth(sw / 0.12);
    // 收场：收回她手里
    const ok = smooth(spanT([t.out[0], t.out[0] + (t.out[1] - t.out[0]) * 0.8], ms));
    if (ok > 0) {
      const to = this.o.handAt?.() ?? { x: v.w / 2, y: v.h * 0.92 };
      const m = hl.rw / hl.T;
      // 那一排的正中挪到她手牌那里，再缩小一半
      const cx = v.w / 2 + (to.x - hl.rowW / 2 + (hl.rw * (GAP - 1)) / 2 - v.w / 2) / m;
      const cy = v.h / 2 + (to.y - v.h / 2) / m;
      px = lerp(px, cx + (hl.total / 2) * 0.5, ok);
      py = lerp(py, cy, ok);
      pz = lerp(pz, hl.flatZ * 1.9, ok);
      alpha *= 1 - ok;
    }
    this.handEl.style.opacity = alpha.toFixed(3);
    this.rowBox.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, ${pz.toFixed(1)}px) rotateZ(${rz.toFixed(4)}rad) rotateY(${ry.toFixed(4)}rad) rotateX(${rx.toFixed(4)}rad) translate3d(${slide.toFixed(1)}px, 0, 0)`;
    const revealAt = t.reveal[0];
    this.handEls.forEach((el, i) => {
      const r = this.row[i];
      // 摊开时收回来的和其余的之间让开一点；摊开以后从左到右一张张跳一下
      const hop = Math.sin(Math.PI * spanT([revealAt + 120 + i * 50, revealAt + 120 + i * 50 + 300], ms)) * hl.H * 0.16;
      const s = el.style;
      s.transform = `translate3d(${(i * hl.T * GAP + (r.fruit || !flat ? 0 : hl.gap)).toFixed(1)}px, ${(-hl.H / 2 - hop).toFixed(1)}px, 0)`;
      if (r.fruit) {
        s.setProperty('--skin', flat ? '0.3' : '0.5');
        s.setProperty('--glow', (0.55 + 0.35 * Math.sin(ms / 240 + i)).toFixed(3));
      }
    });
  }
}

// 放一段收获时期的演出；返回的把手：stop 提前收掉，feed 把发完牌以后她的手牌送进来
export function playHarvestCut(o: HarvestCutOpts): HarvestCutCtl {
  const cut = new HarvestCut(o);
  return { stop: () => cut.cancel(), feed: (hand, fruit) => cut.feed(hand, fruit) };
}
