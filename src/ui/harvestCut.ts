import './harvestCut.css';
import type { Kind, TileId } from '../engine/tiles';
import { tileHtml } from './tile';
import { type Art, type Canopy, type View, buildCanopy, buildGrapes, clamp01, harvestArt, lerp, paintBark, paintBeam, paintCanopy, paintGrapes, paintRipples, paintSea, paintSprout, paintTree, smooth, viewOf } from './harvestArt';
import { HARVEST_LINES, type HarvestCue, type HarvestTimes, type Pt, type TreeLayout, harvestCues, harvestRow, harvestTimes, harvestTree, plainTile, spanT } from './harvestPlan';

// 涉谷尧深「收获时期」的那一层（分镜见 harvestPlan.ts），三种视角共用：盖住整个页面，一个镜头一个镜头放。
// 景画在一张 canvas 上（harvestArt.ts）；种子那一排和最后的手牌是立体的牌（DOM，和牌桌上的牌一样的牌面，CSS 3D 摆镜头）；
// 第一张化成的光画在牌上面的另一张 canvas。牌桌本身只在开头泛光、收场时褪色（3D、2.5D 是桌布的着色器，跟着 onTime 走；
// 2D 是垫在牌桌底下的一层，也在这里管）。
// 点一下：还没摊牌就直接跳到摊牌，摊着的时候再点就收场。

export interface HarvestCutOpts {
  host: HTMLElement; // 牌桌（.stage3d，或者 2D 的 .stage .table）：它被换掉了就收场；2D 发光的桌布垫在它里面
  flat: boolean; // 2D 牌桌
  seeds: Kind[]; // 种下的牌，按种下的顺序（放短的那种时是空的）
  fruit: TileId[]; // 收回来的牌
  hand: TileId[]; // 她现在的手牌：摊开给大家看
  name: string;
  times: HarvestTimes; // 用 harvestCutTimes 算（系统设了减少动态效果时是定住的那种）
  seed: number;
  handAt?: () => Pt | null; // 她手牌的中心（页面上的像素）：摊开的那一排最后收回这里
  wait?: () => number; // 还要等多少毫秒才开演（3D 牌桌的发牌动画、别人的切入）；等的时候演出停在开头
  onTime?: (ms: number) => void; // 每一帧：演出走到第几毫秒（3D 牌桌的桌布跟着走）
  onCue?: (cue: HarvestCue) => void;
  onDone?: () => void; // 开始收场：牌局可以接着走（只叫一次）
  onEnd?: () => void; // 整个收掉了
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// 这一次演出的时间表：种下了几张、是不是放短的（连庄又收获）；系统设了“减少动态效果”就只定住摊牌那一幕
export const harvestCutTimes = (seeds: number, short: boolean): HarvestTimes => harvestTimes(seeds, { short, still: reduced() });

// 等牌桌：动画还剩这么久就开演；最多等这么久（牌桌一直说忙也照样开演）
const WAIT_SLACK = 250;
const WAIT_MAX = 15000;

const DEG = Math.PI / 180;
const GAP = 1.04; // 牌挨着牌：一张牌占多宽（按牌宽算）

// 种子那一排怎么摆、镜头怎么走（都按画面大小算好）
interface SeedLay {
  tw: number; // 牌在「桌面」上多宽（特写时看上去就这么大，往后只缩不放，不会糊）
  th: number;
  td: number;
  p: number; // 透视距离
  a1: number; // 镜头升起来以后牌看上去多宽
  a2: number; // 其余的牌变白时看上去多宽
  s0: Pt; // 特写时镜头盯着的那一点落在画面哪里
  s1: Pt;
  s2: Pt;
  f2: number; // 其余的牌的正中（桌面上的 x）
}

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
  private fx: HTMLCanvasElement;
  private fxCtx: CanvasRenderingContext2D;
  private seedsEl: HTMLDivElement;
  private world: HTMLDivElement;
  private shade: HTMLElement;
  private seedEls: HTMLElement[] = [];
  private handEl: HTMLDivElement;
  private rowBox: HTMLDivElement;
  private handEls: HTMLElement[] = [];
  private row: { id: TileId; fruit: boolean }[];
  private plate: HTMLDivElement;
  private title: HTMLDivElement;
  private cap: HTMLDivElement;
  private capLine = -1;
  private felt: HTMLDivElement | null = null;
  private art: Art = harvestArt();
  private tree: TreeLayout;
  private canopy: Canopy | null = null;
  private grapes: HTMLCanvasElement | null = null;
  private view: View = viewOf(1, 1);
  private dpr = 1;
  private sl: SeedLay | null = null;
  private hl: HandLay | null = null;
  private beamBox: { x: number; y: number; w: number; h: number } | null = null;
  private start = performance.now();
  private born = this.start;
  private held: boolean; // 还在等牌桌（时间停在 0）
  private raf = 0;
  private timer = 0;
  private over = false;
  private released = false;
  private cues: { at: number; cue: HarvestCue }[];
  private cueAt = 0;
  private shown = { seeds: true, hand: true, fx: true };

  constructor(private o: HarvestCutOpts) {
    this.t = o.times;
    this.held = !!o.wait;
    this.cues = harvestCues(this.t);
    this.tree = harvestTree((o.seed % 9973) + 3);
    this.row = harvestRow(o.hand, o.fruit);

    this.el = document.createElement('div');
    this.el.className = 'hv-cut';
    this.cv = document.createElement('canvas');
    this.ctx = this.cv.getContext('2d')!;
    this.fx = document.createElement('canvas');
    this.fxCtx = this.fx.getContext('2d')!;
    // 种子那一排
    this.seedsEl = document.createElement('div');
    this.seedsEl.className = 'hv-seeds';
    this.world = document.createElement('div');
    this.world.className = 'hv-world';
    this.world.innerHTML =
      '<i class="hv-shade"></i>' +
      o.seeds.map((k, i) => `<div class="hv-blk${i === 0 ? ' first' : ''}"><div class="f">${tileHtml(plainTile(k), { size: 'hand' })}<i class="w"></i></div><i class="t"></i><i class="b"></i><i class="l"></i><i class="r"></i></div>`).join('');
    this.seedsEl.appendChild(this.world);
    this.shade = this.world.querySelector<HTMLElement>('.hv-shade')!;
    this.seedEls = [...this.world.querySelectorAll<HTMLElement>('.hv-blk')];
    // 最后的手牌
    this.handEl = document.createElement('div');
    this.handEl.className = 'hv-hand';
    this.rowBox = document.createElement('div');
    this.rowBox.className = 'hv-rowbox';
    this.rowBox.innerHTML = this.row
      .map((r) => `<div class="hv-blk${r.fruit ? ' fruit' : ''}"><i class="k"></i><div class="f">${tileHtml(r.id, { size: 'hand' })}</div><i class="t"></i><i class="b"></i><i class="l"></i><i class="r"></i></div>`)
      .join('');
    this.handEl.appendChild(this.rowBox);
    this.handEls = [...this.rowBox.querySelectorAll<HTMLElement>('.hv-blk')];
    this.plate = document.createElement('div');
    this.plate.className = 'hv-plate';
    this.title = document.createElement('div');
    this.title.className = 'hv-title';
    this.title.innerHTML = `<small>HARVEST TIME</small><b>收获时期</b><span>${o.name} · 收回 ${o.fruit.length} 张</span>`;
    this.cap = document.createElement('div');
    this.cap.className = 'hv-cap';
    this.el.append(this.cv, this.seedsEl, this.fx, this.plate, this.handEl, this.title, this.cap);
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
    this.start = real - to;
    // 跳过去的那几下不再响（摊牌那一下照响）
    while (this.cueAt < this.cues.length && this.cues[this.cueAt].at < to - 1) this.cueAt++;
    this.arm(t.total - to);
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
    this.cancel();
    this.release();
    this.o.onEnd?.();
  }

  // 提前收掉（离开牌桌、换了视角）：不调 onDone、onEnd
  cancel(): void {
    this.over = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.timer);
    window.removeEventListener('resize', this.onResize);
    this.el.remove();
    this.felt?.remove();
  }

  private onResize = (): void => this.layout();

  private frame = (): void => {
    if (this.over) return;
    const real = performance.now();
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
    const ms = real - this.start;
    this.o.onTime?.(ms);
    while (this.cueAt < this.cues.length && this.cues[this.cueAt].at <= ms) this.o.onCue?.(this.cues[this.cueAt++].cue);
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
    const u = v.u;
    const wide = w >= h;
    // 大屏幕上不按满分辨率画：最多两百多万像素
    this.dpr = Math.max(0.5, Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2_400_000 / (w * h))));
    for (const c of [this.cv, this.fx]) {
      c.width = Math.round(w * this.dpr);
      c.height = Math.round(h * this.dpr);
    }
    this.canopy = null;
    this.grapes = null;
    this.beamBox = null;
    this.el.style.setProperty('--u', `${u}px`);

    // 种子那一排
    const n = this.o.seeds.length;
    if (n) {
      const tw = Math.round(Math.min(260, Math.max(90, u * 0.25)));
      // 镜头升起来以后整排都在画面里：太长就缩小，靠右放不下就往左挪
      const a1 = Math.min(96, Math.max(30, u * 0.088), (w * 0.9) / (n * GAP));
      const left1 = Math.max(w * 0.05, Math.min(w * (wide ? 0.44 : 0.3) - a1 / 2, w * 0.95 - n * GAP * a1));
      const rest = Math.max(1, n - 1);
      const a2 = Math.min(a1, ((wide ? 0.5 : 0.86) * w) / (rest * GAP));
      const sl: SeedLay = {
        tw,
        th: Math.round(tw * 1.36),
        td: Math.round(tw * 0.6),
        p: Math.max(700, u * 1.5),
        a1,
        a2,
        s0: { x: w * 0.47, y: h * 0.57 },
        s1: { x: left1 + a1 / 2, y: h * 0.63 },
        s2: { x: w * (wide ? 0.69 : 0.5), y: h * (wide ? 0.58 : 0.73) },
        f2: ((n / 2) * GAP + 0.5) * tw,
      };
      this.sl = sl;
      this.seedsEl.style.perspective = `${sl.p}px`;
      const ws = this.world.style;
      ws.setProperty('--bw', `${sl.tw}px`);
      ws.setProperty('--bh', `${sl.th}px`);
      ws.setProperty('--bd', `${sl.td}px`);
      // 那几张暗下去的牌背后的影子：从第二张起往右一直铺出画面，往上（远处）虚掉
      const sh = this.shade.style;
      sh.left = `${sl.tw * 0.98}px`;
      sh.top = `${-sl.th * 1.25}px`;
      sh.width = `${(rest * GAP + 14) * sl.tw}px`;
      sh.height = `${sl.th * 2.32}px`;
      sh.display = n > 1 ? '' : 'none';
    }

    // 手牌那一排
    const cnt = Math.max(1, this.row.length);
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

  private show(key: 'seeds' | 'hand' | 'fx', el: HTMLElement, on: boolean): void {
    if (this.shown[key] === on) return;
    this.shown[key] = on;
    el.style.display = on ? '' : 'none';
  }

  private draw(ms: number): void {
    const t = this.t;
    const v = this.view;
    const A = this.art;
    const sec = ms / 1000;
    const outLen = t.out[1] - t.out[0];
    // 这一层盖上来多少；收场时淡掉，底下是还泛着光的牌桌
    const cover = smooth(spanT(t.cover, ms)) * (1 - smooth(spanT([t.out[0] + outLen * 0.15, t.out[0] + outLen * 0.85], ms)));
    this.el.style.opacity = cover.toFixed(3);
    if (this.felt) this.felt.style.opacity = (0.94 * spanT(t.tint, ms) * (1 - spanT([t.out[0] + outLen * 0.5, t.out[1]], ms))).toFixed(3);
    if (cover <= 0.001) return;

    const x = this.ctx;
    x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    x.globalAlpha = 1;
    x.globalCompositeOperation = 'source-over';
    let flash = 0;
    const cut = (at: number, len: number) => (flash = Math.max(flash, 1 - Math.abs(ms - at) / len));
    if (t.full && ms < t.wipe[1]) {
      // 发光的水面：种子、涟漪、芽
      paintSea(x, v, sec, A);
      const sproutLen = t.sprout[1] - t.sprout[0];
      paintRipples(x, v, v.w / 2 + v.u * 0.02, v.h * 0.5, spanT([t.sow[0] + (t.sow[1] - t.sow[0]) * 0.5, t.sprout[0] + sproutLen * 0.75], ms));
      paintSprout(x, v, spanT(t.sprout, ms), spanT(t.wipe, ms), sec, A);
    } else if (t.full && ms < t.tree[1]) {
      const k = spanT(t.tree, ms);
      paintTree(x, v, k, sec, this.tree, A);
      // 接上一个镜头：满屏的树皮退开
      paintBark(x, v, A, 1 - smooth(k / 0.09), sec);
      cut(t.tree[1], 130);
    } else if (t.canopy[1] > t.canopy[0] && ms < t.canopy[1]) {
      this.canopy ??= buildCanopy(v, this.dpr, A, this.o.seed);
      paintCanopy(x, v, spanT(t.canopy, ms), sec, this.canopy, A);
      if (t.full) cut(t.canopy[0], 150);
      cut(t.canopy[1], 110);
    } else {
      this.grapes ??= buildGrapes(v, this.dpr, A, this.o.seed);
      paintGrapes(x, v, spanT([t.sweep[0], t.reveal[0] + 1400], ms), sec, this.grapes, A, smooth(spanT(t.turn, ms)));
      if (t.sweep[1] > t.sweep[0]) cut(t.sweep[0], 150);
    }
    // 换镜头的那一下闪一下白
    if (flash > 0) {
      x.fillStyle = `rgba(255, 255, 246, ${(flash * 0.7).toFixed(3)})`;
      x.fillRect(0, 0, v.w, v.h);
    }
    this.seedsAt(ms);
    this.handAt(ms);
    this.captions(ms);
  }

  // 种子那一排：镜头从贴着桌面升到俯视，其余的暗下去；第一张化成光；其余的变白、缩成光点、沉下去
  private seedsAt(ms: number): void {
    const t = this.t;
    const sl = this.sl;
    const on = !!sl && t.full && ms < t.sow[1];
    this.show('seeds', this.seedsEl, on);
    const bk = on ? spanT(t.beam, ms) : 0;
    const beamOn = bk > 0 && bk < 1;
    this.show('fx', this.fx, beamOn);
    if (!on || !sl) return;
    const v = this.view;
    const rk = smooth(spanT(t.row, ms));
    const sk = spanT(t.sow, ms);
    const down = smooth(sk / 0.28); // 其余的牌变白之前，镜头转到正上方、对准它们
    // 镜头：俯仰、在桌面上转多少、牌看上去多宽、盯着桌面上哪一点、那一点落在画面哪里
    const pitch = lerp(lerp(66, 24, rk), 0, down);
    const yaw = lerp(16, 0, rk);
    const a = lerp(lerp(sl.tw, sl.a1, rk), sl.a2, down);
    const fx = lerp(lerp(sl.tw * 0.9, sl.tw * 0.5, rk), sl.f2, down);
    const fy = sl.th * lerp(0.6, 0.5, rk);
    const sx = lerp(lerp(sl.s0.x, sl.s1.x, rk), sl.s2.x, down);
    const sy = lerp(lerp(sl.s0.y, sl.s1.y, rk), sl.s2.y, down);
    const m = a / sl.tw;
    const z = sl.p * (1 - 1 / m);
    // 透视是朝画面正中收的：要让那一点落在 (sx, sy)，先把它往外挪回去
    const px = v.w / 2 + (sx - v.w / 2) / m;
    const py = v.h / 2 + (sy - v.h / 2) / m;
    this.world.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, ${z.toFixed(1)}px) rotateX(${pitch.toFixed(2)}deg) rotateZ(${yaw.toFixed(2)}deg) translate3d(${(-fx).toFixed(1)}px, ${(-fy).toFixed(1)}px, 0)`;

    const rowLen = t.row[1] - t.row[0];
    const dark = 0.88 * smooth(spanT([t.row[0] + rowLen * 0.42, t.row[1]], ms));
    const lit = smooth(spanT([t.row[0] + rowLen * 0.5, t.row[1]], ms)) * (0.75 + 0.25 * Math.sin(ms / 90));
    this.shade.style.opacity = (dark * (1 - smooth((sk - 0.1) / 0.2))).toFixed(3);
    this.seedEls.forEach((el, i) => {
      const s = el.style;
      const base = `translate3d(${(i * sl.tw * GAP).toFixed(1)}px, 0, 0)`;
      if (i === 0) {
        // 第一张：亮着，化成光（先成一块白，再缩掉）
        const white = smooth(bk / 0.14);
        const gone = smooth((bk - 0.12) / 0.2);
        s.setProperty('--lit', (lit * (1 - gone)).toFixed(3));
        s.setProperty('--wt', white.toFixed(3));
        s.opacity = (1 - gone).toFixed(3);
        s.transform = gone > 0 ? `${base} translate3d(0, 0, ${(gone * sl.td * 0.6).toFixed(1)}px) scale(${(1 - 0.25 * gone).toFixed(3)})` : base;
        s.visibility = gone >= 1 ? 'hidden' : 'visible';
        return;
      }
      // 其余的：暗着 → 一下子变成发白的影子、外面一圈青色的光 → 缩成一粒光点 → 没了
      const j = i - 1;
      const white = smooth((sk - 0.2 - j * 0.012) / 0.1);
      const shrink = smooth((sk - 0.34 - j * 0.018) / 0.5);
      const gone = smooth((sk - 0.84) / 0.16);
      s.setProperty('--dk', (dark * (1 - white)).toFixed(3));
      s.setProperty('--wt', white.toFixed(3));
      s.setProperty('--halo', (white * (1 - gone) * 0.95).toFixed(3));
      s.setProperty('--br', `${(7 + 38 * shrink).toFixed(1)}%`);
      s.opacity = (1 - gone).toFixed(3);
      const sc = 1 - 0.86 * Math.pow(shrink, 1.15);
      s.transform = shrink > 0 ? `${base} translate3d(0, ${(shrink * sl.th * 0.08 * (j % 2 ? 1 : -1)).toFixed(1)}px, 0) scale(${sc.toFixed(3)}, ${(sc * (1 - 0.12 * shrink)).toFixed(3)})` : base;
    });

    // 第一张化成的那道光（画在牌上面）
    if (beamOn) {
      if (!this.beamBox) {
        const r = this.seedEls[0]?.querySelector('.f')?.getBoundingClientRect();
        if (r && r.width > 0) this.beamBox = { x: r.left, y: r.top, w: r.width, h: r.height };
      }
      const f = this.fxCtx;
      f.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      f.clearRect(0, 0, v.w, v.h);
      if (this.beamBox) paintBeam(f, v, this.beamBox, bk, ms / 1000, this.art);
    }
  }

  // 手牌：从远处斜着一排滑进来 → 停一下 → 转正摊平 → 摊着 → 收回她手里
  private handAt(ms: number): void {
    const t = this.t;
    const hl = this.hl;
    const on = !!hl && ms >= t.sweep[0];
    this.show('hand', this.handEl, on);
    const showK = on ? smooth(spanT([t.reveal[0] - 80, t.reveal[0] + 380], ms)) * (1 - spanT([t.out[0], t.out[0] + (t.out[1] - t.out[0]) * 0.5], ms)) : 0;
    this.plate.style.opacity = showK.toFixed(3);
    this.title.style.opacity = showK.toFixed(3);
    this.title.style.transform = `translate(-50%, -100%) scale(${(0.92 + 0.08 * smooth(spanT([t.reveal[0], t.reveal[0] + 500], ms))).toFixed(3)})`;
    if (!on || !hl) return;
    const v = this.view;
    const still = t.sweep[1] <= t.sweep[0];
    // 滑进来：沿着那一排自己的方向，从远处（右下）冲到跟前，越近越慢
    const sw = spanT(t.sweep, ms);
    const slide = still ? 0 : Math.pow(1 - sw, 3) * hl.total * 3.4 - spanT(t.pose, ms) * hl.T * 0.12;
    const tk = smooth(spanT(t.turn, ms));
    let px = lerp(hl.near.x, hl.flat.x, tk);
    let py = lerp(hl.near.y, hl.flat.y, tk);
    let pz = lerp(0, hl.flatZ, tk);
    const rz = lerp(hl.rz, 0, tk);
    const ry = lerp(hl.ry, 0, tk);
    // 斜着时稍微仰一点，看得到牌顶
    const rx = lerp(-10 * DEG, 0, tk);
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
      // 摊平时收回来的和其余的之间让开一点；摊开以后从左到右一张张跳一下
      const hop = Math.sin(Math.PI * spanT([revealAt + 200 + i * 55, revealAt + 200 + i * 55 + 320], ms)) * hl.H * 0.16;
      const s = el.style;
      s.transform = `translate3d(${(i * hl.T * GAP + (r.fruit ? 0 : hl.gap * tk)).toFixed(1)}px, ${(-hl.H / 2 - hop).toFixed(1)}px, 0)`;
      if (r.fruit) {
        s.setProperty('--skin', lerp(0.5, 0.3, tk).toFixed(3));
        s.setProperty('--glow', (0.55 + 0.35 * Math.sin(ms / 240 + i)).toFixed(3));
      }
    });
  }

  // 字幕：原作里的两句旁白
  private captions(ms: number): void {
    const t = this.t;
    let line = -1;
    let a = 0;
    if (t.full) {
      const spans: [number, number][] = [
        [t.sow[0] + (t.sow[1] - t.sow[0]) * 0.15, t.sprout[0] + (t.sprout[1] - t.sprout[0]) * 0.72],
        [t.sprout[1] - 160, t.tree[0] + (t.tree[1] - t.tree[0]) * 0.6],
      ];
      spans.forEach(([from, to], i) => {
        const k = Math.min(clamp01((ms - from) / 160), clamp01((to - ms) / 160));
        if (k > a) {
          a = k;
          line = i;
        }
      });
    }
    if (line >= 0 && line !== this.capLine) {
      this.capLine = line;
      this.cap.textContent = HARVEST_LINES[line];
    }
    this.cap.style.opacity = a.toFixed(3);
  }
}

// 放一段收获时期的演出；返回收掉它的函数（收掉时不调 onDone、onEnd）
export function playHarvestCut(o: HarvestCutOpts): () => void {
  const cut = new HarvestCut(o);
  return () => cut.cancel();
}
