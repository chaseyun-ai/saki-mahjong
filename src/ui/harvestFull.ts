import './harvestFull.css';
import type { TileId } from '../engine/tiles';
import { tileHtml } from './tile';
import { type Art, type Canopy, type View, buildCanopy, buildGrapes, harvestArt, lerp, paintBark, paintBeam, paintCanopy, paintCanopyGrow, paintGrapes, paintRipples, paintSea, paintSprout, smooth, viewOf } from './harvestFullArt';
import { type HarvestCue, type HarvestTimes, type Pt, harvestCues, harvestRow, harvestTileLook, harvestTimes, spanT } from './harvestFullPlan';

// 涉谷尧深「收获时期」完整版的那一层（视觉设置「尧深的收获时期」选「完整版」时放；简单版是 harvestCut.ts。分镜见 harvestFullPlan.ts），三种视角共用：盖住整个页面，一个镜头一个镜头放。
// 景画在一张 canvas 上（harvestFullArt.ts）；最后的手牌是立体的牌（DOM，和牌桌上的牌一样的牌面，CSS 3D 摆镜头）。
// 完整的那种分两段：前一段在上一局收场的牌桌上（牌桌还没收）——桌面泛光，她牌河里其余的牌暗下去，第一张化成一道往上的光，
// 其余的一起变白、慢慢消失（牌：3D、2.5D 是牌桌自己画的，跟着 onTime 走，2D 是这里直接动牌河里的那几张；那道光都画在这一层上）；
// 这一层盖严的那一刻叫 onCover，
// 底下收桌、发下一局的牌，她的新手牌从 feed 送进来；后一段在这一层上放完，摊开手牌，再淡掉。
// 发完牌才放的短的那种没有前一段：开头牌桌泛一下光就盖上来，手牌一开始就给。
// 点一下：还没摊牌就直接跳到摊牌，摊着的时候再点就收场。

export interface HarvestFullOpts {
  host: HTMLElement; // 牌桌（.stage3d，或者 2D 的 .stage .table）：它被换掉了就收场；2D 发光的桌布垫在它里面
  flat: boolean; // 2D 牌桌
  // 2D，从上一局收场的牌桌演起：她牌河里的牌（sel：在 host 里找它们的选择器，按打出的顺序），照 harvestTileLook 暗下去、变白、消失
  river?: { sel: string };
  // 3D、2.5D，从上一局收场的牌桌演起：她牌河里第一张在页面上的框（它化成的那道光从这里往上冲）
  beamAt?: () => Box | null;
  hand?: { hand: TileId[]; fruit: TileId[] }; // 她的手牌、收回来的那几张；从上一局演起的那种这时还没发牌，等 onCover 里 feed
  name: string;
  times: HarvestTimes; // 用 harvestFullTimes 算（系统设了减少动态效果时是定住的那种）
  seed: number;
  handAt?: () => Pt | null; // 她手牌的中心（页面上的像素）：摊开的那一排最后收回这里
  wait?: () => number; // 还要等多少毫秒才开演（3D 牌桌的发牌动画、别人的切入）；等的时候演出停在开头
  onTime?: (ms: number) => void; // 每一帧：演出走到第几毫秒（3D 牌桌的桌布、牌河里的牌跟着走）
  onCue?: (cue: HarvestCue) => void;
  // 这一层盖严了（只叫一次；跳过、提前收场时也先叫）：在这里收桌、发下一局的牌，把她的手牌 feed 进来。
  // 没 feed（下一局要先选技能、没收获到）就不往下演，这一层直接淡掉
  onCover?: () => void;
  onDone?: () => void; // 开始收场：牌局可以接着走（只叫一次）
  onEnd?: () => void; // 整个收掉了
}

export interface HarvestFullCtl {
  stop(): void; // 提前收掉（不调 onCover、onDone、onEnd）
  feed(hand: TileId[], fruit: TileId[]): void; // 发完牌了：她现在的手牌、收回来的那几张
}

// 系统设了“减少动态效果”：不从上一局的牌桌演起，发完牌只把摊开的手牌定住放一会儿
export const harvestReduced = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// 这一次演出的时间表。river：她牌河里有几张牌（从上一局收场的牌桌演起的那种）；short：发完牌才放的短的
export const harvestFullTimes = (river: number, short: boolean): HarvestTimes => harvestTimes(river, { short, still: harvestReduced() });

// 等牌桌：动画还剩这么久就开演；最多等这么久（牌桌一直说忙也照样开演）
const WAIT_SLACK = 250;
const WAIT_MAX = 15000;

const DEG = Math.PI / 180;
const GAP = 1.04; // 牌挨着牌：一张牌占多宽（按牌宽算）

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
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

class HarvestFull {
  private t: HarvestTimes;
  private el: HTMLDivElement;
  private cv: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private fx: HTMLCanvasElement | null = null; // 牌河里第一张化成的那道光（画在牌桌上面、全屏的景下面）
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
  private beamBox: Box | null = null; // 第一张在页面上的框（光开始冲的那一刻量好）
  private baseAlpha = new WeakMap<HTMLElement, number>(); // 2D：牌河里的牌本来多透（被鸣走的是淡的）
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

  constructor(private o: HarvestFullOpts) {
    this.t = o.times;
    this.held = !!o.wait;
    this.cues = harvestCues(this.t);

    this.el = document.createElement('div');
    this.el.className = 'hv-full';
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
    if (this.t.full && this.t.river > 0 && (o.river || o.beamAt)) {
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
    this.beamBox = null;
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
        // 涟漪等这一层盖严了才荡开（牌桌上不出圆圈）
        paintRipples(x, v, v.w / 2 + v.u * 0.02, v.h * 0.5, spanT([t.cover[1], t.sprout[0] + sproutLen * 0.85], ms));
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

  // 上一局收场的牌桌：她牌河里其余的牌暗下去，第一张亮着、化成一道往上的光，其余的一起变白、慢慢消失。
  // 2D 的牌在这里动：牌桌每次重画都会把牌河换成新的元素，所以每一帧都重新找一遍，照演到哪里摆
  private riverAt(ms: number, cover: number): void {
    const f = this.fxCtx;
    if (!this.fx || !f || this.covered) return;
    const t = this.t;
    const v = this.view;
    const r = this.o.river;
    const bk = spanT(t.beam, ms);
    const beamOn = bk > 0 && bk < 1;
    if (r) {
      const host = this.o.host;
      const k = host.offsetWidth ? host.getBoundingClientRect().width / host.offsetWidth : 1; // 牌桌缩放了多少
      host.querySelectorAll<HTMLElement>(r.sel).forEach((el, i) => {
        if (i >= t.river) return;
        // 光从第一张原来的地方冲上去（它自己马上要缩掉）
        if (i === 0 && beamOn && !this.beamBox) {
          const rc = el.getBoundingClientRect();
          if (rc.width > 0) this.beamBox = { x: rc.left, y: rc.top, w: rc.width, h: rc.height };
        }
        const look = harvestTileLook(t, i, ms);
        let base = this.baseAlpha.get(el);
        if (base === undefined) {
          base = parseFloat(getComputedStyle(el).opacity);
          if (!Number.isFinite(base)) base = 1;
          this.baseAlpha.set(el, base);
        }
        const s = el.style;
        s.visibility = look.alpha <= 0.002 ? 'hidden' : '';
        s.opacity = look.alpha < 1 ? (base * look.alpha).toFixed(3) : '';
        s.scale = look.scale < 1 ? look.scale.toFixed(3) : '';
        const fl: string[] = [];
        if (look.dark > 0.01) fl.push(`brightness(${(1 - 0.6 * look.dark).toFixed(3)}) saturate(${(1 - 0.4 * look.dark).toFixed(3)})`);
        if (look.lit > 0.01) fl.push(`drop-shadow(0 0 ${(k * 7).toFixed(1)}px rgba(186, 255, 140, ${look.lit.toFixed(2)}))`);
        if (look.halo > 0.01) fl.push(`drop-shadow(0 0 ${(k * 5).toFixed(1)}px rgba(36, 204, 214, ${(look.halo * 0.95).toFixed(2)}))`);
        s.filter = fl.join(' ');
        let w = el.querySelector<HTMLElement>(':scope > .hv-wt');
        if (look.white > 0.005) {
          if (!w) {
            w = document.createElement('i');
            w.className = 'hv-wt';
            el.appendChild(w);
          }
          w.style.opacity = look.white.toFixed(3);
        } else w?.remove();
      });
    } else if (beamOn && !this.beamBox) this.beamBox = this.o.beamAt?.() ?? null;
    this.fx.style.opacity = (1 - cover).toFixed(3);
    f.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    f.clearRect(0, 0, v.w, v.h);
    if (beamOn && this.beamBox) paintBeam(f, v, this.beamBox, bk, ms / 1000, this.art);
  }

  // 牌河那一段收掉：牌河里的牌放回原样（牌桌马上要重画，没重画也不留痕迹）
  private riverEnd(): void {
    if (!this.fx) return;
    const r = this.o.river;
    if (r) {
      for (const el of this.o.host.querySelectorAll<HTMLElement>(r.sel)) {
        el.style.visibility = el.style.opacity = el.style.filter = el.style.scale = '';
        el.querySelector(':scope > .hv-wt')?.remove();
      }
    }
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
export function playHarvestFull(o: HarvestFullOpts): HarvestFullCtl {
  const cut = new HarvestFull(o);
  return { stop: () => cut.cancel(), feed: (hand, fruit) => cut.feed(hand, fruit) };
}
