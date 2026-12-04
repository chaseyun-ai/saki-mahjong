import './harvestFull.css';
import type { TileId } from '../engine/tiles';
import { tileHtml } from './tile';
import { type Art, type Canopy, type View, buildCanopy, buildGrapes, harvestArt, paintBeam, paintCanopy, paintGrapes, paintRipples, paintSea, paintSink, paintSprout, smooth, viewOf } from './harvestFullArt';
import { HARVEST_TITLE, type HarvestCue, type HarvestTimes, type Pt, harvestCues, harvestRow, harvestTileLook, harvestTimes, spanT } from './harvestFullPlan';

// 涉谷尧深「收获时期」完整版的那一层（视觉设置「尧深的收获时期」选「完整版」时放；简单版是 harvestCut.ts。分镜见 harvestFullPlan.ts），三种视角共用：盖住整个页面，一个镜头一个镜头放。
// 景画在一张 canvas 上（harvestFullArt.ts）；最后的手牌是立体的牌（DOM，和牌桌上的牌一样的牌面，CSS 3D 摆镜头）。
// 完整的那种分两段：前一段在上一局收场的牌桌上（牌桌还没收）——桌面泛光，她牌河里其余的牌暗下去，第一张化成一道往上的光，
// 其余的一起变白、从底边起慢慢沉进桌面（牌：3D、2.5D 是牌桌自己画的，跟着 onTime 走；2D 是这里把牌河里的那几张换成画在这一层上的白影；那道光都画在这一层上）；
// 这一层盖严的那一刻叫 onCover，
// 底下收桌、发下一局的牌，她的新手牌从 feed 送进来；后一段在这一层上放完：抽芽、树冠上的果子一串串长大、转熟，
// 手牌斜着一排滑进来，摆好以后上方出「HARVEST TIME 收获时期」，停一会儿，整层淡掉、直接回到牌桌。
// 发完牌才放的短的那种没有前一段：开头牌桌泛一下光就盖上来，手牌一开始就给。
// 点一下：手牌还没摆好就直接跳到摆好，停着的时候再点就收场。

export interface HarvestFullOpts {
  host: HTMLElement; // 牌桌（.stage3d，或者 2D 的 .stage .table）：它被换掉了就收场；2D 发光的桌布垫在它里面
  flat: boolean; // 2D 牌桌
  // 2D，从上一局收场的牌桌演起：她牌河里的牌（sel：在 host 里找它们的选择器，按打出的顺序），照 harvestTileLook 暗下去、变白、沉下去
  river?: { sel: string };
  // 3D、2.5D，从上一局收场的牌桌演起：她牌河里第一张在页面上的框（它化成的那道光从这里往上冲）
  beamAt?: () => Box | null;
  hand?: { hand: TileId[]; fruit: TileId[] }; // 她的手牌、收回来的那几张；从上一局演起的那种这时还没发牌，等 onCover 里 feed
  name: string;
  times: HarvestTimes; // 用 harvestFullTimes 算（系统设了减少动态效果时是定住的那种）
  seed: number;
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

// 系统设了“减少动态效果”：不从上一局的牌桌演起，发完牌只把斜着的那排手牌和字定住放一会儿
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

// 手牌那一排：从左上（近）斜到右下（远）
interface HandLay {
  T: number; // 牌在它自己那一排里多宽（离镜头最近的那张看上去就这么大）
  H: number;
  D: number;
  total: number; // 那一排多长
  rz: number; // 在画面里转多少、往里扭多少（弧度）
  ry: number;
  near: Pt; // 最近那一头在哪（那一排左端、上下的正中，没算透视之前的位置）
}

class HarvestFull {
  private t: HarvestTimes;
  private el: HTMLDivElement;
  private cv: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private fx: HTMLCanvasElement | null = null; // 牌桌上那一段：沉下去的牌（2D）、第一张化成的那道光（画在牌桌上面、全屏的景下面）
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
    if (ms < t.pose[0]) to = t.pose[0];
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

  // 手牌那一排，和它上方的字
  private layoutHand(): void {
    const v = this.view;
    const { w, h, u } = v;
    const wide = w >= h;
    const cnt = this.row.length;
    if (!cnt) {
      this.hl = null;
      return;
    }
    const rw = Math.min(76, Math.max(14, u * 0.092), (w * 0.93) / (cnt * GAP + 0.3));
    // 最近那张看上去多高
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
    const hl: HandLay = { T, H, D: Math.round(T * 0.6), total, rz: Math.atan2(V.y - O.y, V.x - O.x), ry, near: N };
    this.hl = hl;
    this.handEl.style.perspective = `${p}px`;
    const rs = this.rowBox.style;
    rs.setProperty('--bw', `${T}px`);
    rs.setProperty('--bh', `${H}px`);
    rs.setProperty('--bd', `${hl.D}px`);
    // 字放在那一排的上方（右上那一块空着的地方）：照那一排牌顶的那条线量，字的左下角离它一小段，整块不出画面
    const nx = Math.sin(hl.rz); // 牌的「上」在画面上朝哪（右上）
    const ny = -Math.cos(hl.rz);
    const a0: Pt = { x: N.x + (nx * H) / 2, y: N.y + (ny * H) / 2 }; // 牌顶那条线：近的一头、远的一头
    const a1: Pt = { x: F.x + (nx * H * rho) / 2, y: F.y + (ny * H * rho) / 2 };
    const al = Math.hypot(a1.x - a0.x, a1.y - a0.y) || 1;
    const ex = (a1.x - a0.x) / al;
    const ey = (a1.y - a0.y) / al;
    const bw = this.title.offsetWidth || u * 0.36;
    const bh = this.title.offsetHeight || u * 0.17;
    const pad = u * 0.03;
    const off = pad + (ey * bw) / 2 + (ex * bh) / 2; // 字的正中离那条线多远，左下角才刚好离开 pad
    const fits: Pt[] = [];
    for (let f = 0.1; f <= 0.9; f += 0.04) {
      const c: Pt = { x: a0.x + ex * al * f + ey * off, y: a0.y + ey * al * f - ex * off };
      if (c.x - bw / 2 >= pad && c.x + bw / 2 <= w - pad && c.y - bh / 2 >= pad && c.y + bh / 2 <= h - pad) fits.push(c);
    }
    // 放得下的位置里取中间的；一个都放不下（画面太怪）就贴着顶边放在右半边
    const at = fits.length ? fits[fits.length >> 1] : { x: Math.max(pad + bw / 2, w - pad - bw / 2), y: pad + bh / 2 };
    const ts = this.title.style;
    ts.left = `${at.x.toFixed(1)}px`;
    ts.top = `${at.y.toFixed(1)}px`;
    // 字背后垫一团暗的，葡萄再亮也看得清
    const ps = this.plate.style;
    ps.left = `${(at.x - bw * 0.85).toFixed(1)}px`;
    ps.top = `${(at.y - bh * 0.95).toFixed(1)}px`;
    ps.width = `${(bw * 1.7).toFixed(1)}px`;
    ps.height = `${(bh * 1.9).toFixed(1)}px`;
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
    const still = t.sweep[1] <= t.sweep[0];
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
      } else if (t.canopy[1] > t.canopy[0] && ms < t.canopy[1]) {
        // 树冠已经长好，看果子怎么长（接上一个镜头：满屏的树皮退开；短的那种前面没有树皮）
        this.canopy ??= buildCanopy(v, this.dpr, A, this.o.seed);
        paintCanopy(x, v, spanT(t.canopy, ms), sec, this.canopy, A, t.full);
        cut(t.canopy[1], 110);
      } else {
        // 绿提的特写：手牌斜着滑进来、摆好；字出来时背后压暗一点
        this.grapes ??= buildGrapes(v, this.dpr, A, this.o.seed);
        paintGrapes(x, v, still ? 1 : spanT([t.sweep[0], t.pose[1]], ms), sec, this.grapes, A, this.titleK(ms) * 0.42);
        if (!still) cut(t.sweep[0], 150);
      }
    }
    // 换镜头的那一下闪一下白
    this.flash.style.opacity = this.aborted ? '0' : (Math.max(0, flash) * 0.7 * cover).toFixed(3);
    this.handAt(ms);
  }

  // 上方的字出来了多少：那一排摆好以后才出
  private titleK(ms: number): number {
    const t = this.t;
    const from = t.pose[0] + (t.sweep[1] > t.sweep[0] ? HARVEST_TITLE.delay : 0);
    return smooth(spanT([from, from + HARVEST_TITLE.len], ms));
  }

  // 上一局收场的牌桌：她牌河里其余的牌暗下去，第一张亮着、化成一道往上的光，其余的一起变白、从底边起慢慢沉进桌面。
  // 2D 的牌在这里动：牌桌每次重画都会把牌河换成新的元素，所以每一帧都重新找一遍，照演到哪里摆。
  // 暗下去、亮着是动牌自己；变白以后换成画在这一层上的白影（paintSink），牌自己藏起来
  private riverAt(ms: number, cover: number): void {
    const f = this.fxCtx;
    if (!this.fx || !f || this.covered) return;
    const t = this.t;
    const v = this.view;
    const r = this.o.river;
    const sec = ms / 1000;
    const bk = spanT(t.beam, ms);
    const beamOn = bk > 0 && bk < 1;
    this.fx.style.opacity = (1 - cover).toFixed(3);
    f.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    f.clearRect(0, 0, v.w, v.h);
    if (r) {
      const host = this.o.host;
      const k = host.offsetWidth ? host.getBoundingClientRect().width / host.offsetWidth : 1; // 牌桌缩放了多少
      let down: Pt | null = null; // 牌的底边（朝她自己的那一边）在页面上朝哪
      f.save();
      // 技能栏盖在牌河上面：白影不画到它上头
      const panel = host.querySelector<HTMLElement>('.ability-panel')?.getBoundingClientRect();
      if (panel && panel.width > 0) {
        f.beginPath();
        f.rect(0, 0, v.w, v.h);
        f.rect(panel.left, panel.top, panel.width, panel.height);
        f.clip('evenodd');
      }
      host.querySelectorAll<HTMLElement>(r.sel).forEach((el, i) => {
        if (i >= t.river) return;
        const look = harvestTileLook(t, i, ms);
        let base = this.baseAlpha.get(el);
        if (base === undefined) {
          base = parseFloat(getComputedStyle(el).opacity);
          if (!Number.isFinite(base)) base = 1;
          this.baseAlpha.set(el, base);
        }
        const s = el.style;
        const fl: string[] = [];
        if (look.dark > 0.01) fl.push(`brightness(${(1 - 0.6 * look.dark).toFixed(3)}) saturate(${(1 - 0.4 * look.dark).toFixed(3)})`);
        if (look.lit > 0.01) fl.push(`drop-shadow(0 0 ${(k * 7).toFixed(1)}px rgba(186, 255, 140, ${look.lit.toFixed(2)}))`);
        s.filter = fl.join(' ');
        s.opacity = look.alpha < 1 ? (base * look.alpha).toFixed(3) : '';
        // 全白了：牌自己不画了，只剩白影
        s.visibility = look.alpha <= 0.002 || look.white >= 0.995 ? 'hidden' : '';
        if (look.white <= 0.002 && !(i === 0 && beamOn && !this.beamBox)) return;
        const rc = el.getBoundingClientRect();
        if (rc.width <= 0) return;
        const box: Box = { x: rc.left, y: rc.top, w: rc.width, h: rc.height };
        // 光从第一张这里冲上去
        if (i === 0 && beamOn && !this.beamBox) this.beamBox = box;
        if (!down) {
          down = { x: 0, y: 1 };
          const tf = el.parentElement ? getComputedStyle(el.parentElement).transform : '';
          const m = /^matrix\(([^)]+)\)/.exec(tf)?.[1].split(',').map(Number);
          if (m && m.length >= 4 && Number.isFinite(m[2]) && Number.isFinite(m[3]) && Math.hypot(m[2], m[3]) > 0.01) down = { x: m[2], y: m[3] };
        }
        paintSink(f, box, down, look.white, look.sink, look.halo, look.alpha * base, sec, i, this.art);
      });
      f.restore();
    } else if (beamOn && !this.beamBox) this.beamBox = this.o.beamAt?.() ?? null;
    if (beamOn && this.beamBox) paintBeam(f, v, this.beamBox, bk, sec, this.art);
  }

  // 牌河那一段收掉：牌河里的牌放回原样（牌桌马上要重画，没重画也不留痕迹）
  private riverEnd(): void {
    if (!this.fx) return;
    const r = this.o.river;
    if (r) for (const el of this.o.host.querySelectorAll<HTMLElement>(r.sel)) el.style.visibility = el.style.opacity = el.style.filter = '';
    this.fx.remove();
    this.fx = this.fxCtx = null;
  }

  // 手牌：从远处斜着一排滑进来 → 摆好，上方出字，停着（还在慢慢往前挪）→ 跟着整层淡掉
  private handAt(ms: number): void {
    const t = this.t;
    const hl = this.hl;
    const on = !!hl && !this.aborted && ms >= t.sweep[0];
    if (this.handShown !== on) {
      this.handShown = on;
      this.handEl.style.display = on ? '' : 'none';
    }
    const outLen = t.out[1] - t.out[0];
    const tk = on ? this.titleK(ms) : 0;
    const showK = tk * (1 - spanT([t.out[0], t.out[0] + outLen * 0.5], ms));
    this.plate.style.opacity = showK.toFixed(3);
    this.title.style.opacity = showK.toFixed(3);
    this.title.style.transform = `translate(-50%, -50%) scale(${(0.9 + 0.1 * tk).toFixed(3)})`;
    if (!on || !hl) return;
    const still = t.sweep[1] <= t.sweep[0];
    // 滑进来：沿着那一排自己的方向，从远处（右下）冲到跟前，越近越慢；停着的时候还在慢慢往前挪；收场时接着往前滑一点、淡掉
    const sw = spanT(t.sweep, ms);
    const ok = smooth(spanT([t.out[0], t.out[0] + outLen * 0.7], ms));
    const slide = still ? 0 : Math.pow(1 - sw, 3) * hl.total * 3.4 - spanT(t.pose, ms) * hl.T * 0.12 - ok * hl.T * 0.35;
    const alpha = (still ? smooth(spanT([t.pose[0], t.pose[0] + 300], ms)) : smooth(sw / 0.12)) * (1 - ok);
    this.handEl.style.opacity = alpha.toFixed(3);
    // 稍微仰一点，看得到牌顶
    this.rowBox.style.transform = `translate3d(${hl.near.x.toFixed(1)}px, ${hl.near.y.toFixed(1)}px, 0) rotateZ(${hl.rz.toFixed(4)}rad) rotateY(${hl.ry.toFixed(4)}rad) rotateX(${(-10 * DEG).toFixed(4)}rad) translate3d(${slide.toFixed(1)}px, 0, 0)`;
    const p0 = t.pose[0];
    this.handEls.forEach((el, i) => {
      const r = this.row[i];
      // 摆好的那一下，收回来的那几张从近到远挨个跳一下
      const hop = r.fruit && !still ? Math.sin(Math.PI * spanT([p0 + i * 55, p0 + i * 55 + 300], ms)) * hl.H * 0.1 : 0;
      const s = el.style;
      s.transform = `translate3d(${(i * hl.T * GAP).toFixed(1)}px, ${(-hl.H / 2 - hop).toFixed(1)}px, 0)`;
      if (r.fruit) s.setProperty('--glow', (0.55 + 0.35 * Math.sin(ms / 240 + i)).toFixed(3));
    });
  }
}

// 放一段收获时期的演出；返回的把手：stop 提前收掉，feed 把发完牌以后她的手牌送进来
export function playHarvestFull(o: HarvestFullOpts): HarvestFullCtl {
  const cut = new HarvestFull(o);
  return { stop: () => cut.cancel(), feed: (hand, fruit) => cut.feed(hand, fruit) };
}
