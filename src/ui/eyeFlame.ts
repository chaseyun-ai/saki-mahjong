// 涅莉眼中的火：一团现画、会动的火苗。睁眼特写（eyeDraw.ts）、头像框、3D 模型的眼睛都用这一份。
//
// 原作（咲-Saki-）里她的瞳孔本身就画成一团白火：底下是圆圆的一团，往上收成一条弯弯的火舌，
// 火尖窜出虹膜、压过上睫毛；彩图里白芯、粉紫色的边。游戏里火多大照这一局的运势
// （abilities/nelly.ts 的 nellyFire），能力被封住时火就灭了。
//
// 画法照着动画的火：赛璐璐平涂、硬边，三层（外层边色、中层、白芯），不用柔光堆质感；
// 「灵动」靠形状自己在动：整条火舌跟着风左右摆，一道波纹从下往上爬（火舌舔上去），两边各自抖，
// 火尖忽高忽低、偶尔分出一小股；隔一会儿从火尖断下一小团火，往上飘着变小（动画里火的画法）。
// 两只眼睛各一个 Flame，种子不同，不会一起动；风向是同一个。
//
// 坐标：传进来的 ctx 已经摆好（像素或者眼睛自己的单位都行），draw(x, y, r, h) 里 (x, y) 是火苗底下那一团的中心
// （瞳孔的位置），r 是那一团的半径，h 是从中心到火尖的高度。往上是 -y。

import type { FlameHook } from './eyeDraw';
import { DEFAULT_TUNE, HALF_AT, lidEdge } from '../assets/blinkGen';

export type FlameStyle = 'pupil' | 'rise' | 'trail';
export type FlamePalette = 'white' | 'red' | 'purple' | 'gold';

export interface FlameTone {
  rim: string; // 外层
  mid: string; // 中层
  core: string; // 白芯
  glow: [number, number, number]; // 光晕
  spark: string; // 火星
}

export const FLAME_TONES: Record<FlamePalette, FlameTone> = {
  // 平常：原作的彩图，白芯、粉色、紫色的边
  white: { rim: '#b98cff', mid: '#ffd2f1', core: '#ffffff', glow: [205, 150, 255], spark: '#fff0fb' },
  // 正红：红火，芯是暖白
  red: { rim: '#d8102c', mid: '#ff5a3c', core: '#ffe4d2', glow: [255, 40, 50], spark: '#ffb8a0' },
  // 紫峰：从边到芯都是紫的（和平常那团白芯粉边的火分得开）
  purple: { rim: '#5a12d8', mid: '#9d55ff', core: '#e6d2ff', glow: [125, 45, 255], spark: '#d2b2ff' },
  // 和了那一下：火一下子变成金色，再慢慢变回来（Flame.flare）
  gold: { rim: '#ff9a00', mid: '#ffd640', core: '#fffbe2', glow: [255, 185, 30], spark: '#fff0a0' },
};

// 三种做法：
//   pupil 瞳火：照原作，瞳孔就是火，火尖刚好窜过上睫毛
//   rise  窜火：比瞳火高一截，带火星和更亮的光晕
//   trail 火尾：瞳孔是火，眼尾往外拖出一道火（像跑起来带出的火）
export const STYLE_SIZE: Record<FlameStyle, number> = { pupil: 1, rise: 1.15, trail: 1 };

type P = [number, number];

// 火舌底下比瞳孔那一团窄多少
const NECK = 0.72;

// 一维平滑噪声，-1～1
function noise(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const h = (n: number) => {
    const s = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  };
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

// 和牌、睁眼那一下火往上窜多少（1 是一下子高出这么多倍，再慢慢落回来）
const BURST_UP = 0.35;

// 两种颜色按比例混（#rrggbb）
function mixHex(a: string, b: string, t: number): string {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const ch = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgb(${[0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t)).join(',')})`;
}

function mixTone(a: FlameTone, b: FlameTone, t: number): FlameTone {
  if (t <= 0) return a;
  return {
    rim: mixHex(a.rim, b.rim, t),
    mid: mixHex(a.mid, b.mid, t),
    core: mixHex(a.core, b.core, t),
    glow: [0, 1, 2].map((i) => Math.round(a.glow[i] + (b.glow[i] - a.glow[i]) * Math.min(1, t))) as [number, number, number],
    spark: mixHex(a.spark, b.spark, t),
  };
}

interface Wisp {
  x: number; // 相对火苗底下的中心，单位是 h
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number; // 单位是 r
  tilt: number;
  bend: number; // 小火舌的尖往哪边弯
}

interface Smoke {
  age: number;
  life: number;
  x: number;
  seed: number;
}

export interface FlameOptions {
  seed: number;
  tone?: FlameTone;
  style?: FlameStyle;
  fps?: number; // 0：顺滑；8、12：动画那样一拍两三格，一张张跳
  reduced?: boolean; // 系统设了减少动态效果：火不摆、不飘火星，只轻轻明暗
}

export class Flame {
  tone: FlameTone;
  style: FlameStyle;
  fps: number;
  reduced: boolean;
  level = 0; // 现在有多大（0 灭，1 平常，正红 1.05）
  target = 0;
  burst = 0; // 和牌、睁眼那一下往上一窜，慢慢落回来
  win = 0; // 和牌那一下火变成金色（1），慢慢变回原来的颜色
  wind = 0; // 风：-1 往画面左边吹，1 往右（两只眼睛共用一个就一起摆）
  private t = 0;
  private shown = 0; // 抽帧时，画面上这一张是哪个时刻的
  private wisps: Wisp[] = [];
  private sparks: Wisp[] = [];
  private smoke: Smoke[] = [];
  private nextWisp = 0.4;
  private nextSpark = 0;
  private rnd: () => number;

  constructor(private o: FlameOptions) {
    this.tone = o.tone ?? FLAME_TONES.white;
    this.style = o.style ?? 'pupil';
    this.fps = o.fps ?? 0;
    this.reduced = !!o.reduced;
    let s = (o.seed * 9301 + 49297) % 233280 || 7;
    this.rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  }

  // 要多大：0 就是灭掉（会冒一缕烟），1 平常
  set(level: number, now = false): void {
    if (level <= 0.02 && this.target > 0.02 && this.level > 0.15) this.smoke.push({ age: 0, life: 1.3, x: 0, seed: this.rnd() * 100 });
    this.target = Math.max(0, level);
    if (now) this.level = this.target;
  }

  // 和牌那一下：火往上一窜、变成金色，再慢慢落回来、变回原来的颜色
  flare(): void {
    this.burst = 1;
    this.win = 1;
    for (let i = 0; i < 6; i++) this.spawnSpark(true);
  }

  // 睁眼那一下「轰」地点着：小小一窜，颜色不变
  ignite(): void {
    this.burst = Math.max(this.burst, 0.6);
  }

  // 这一刻画成什么颜色：和牌后先金一会儿，再慢慢变回来
  colorsNow(): FlameTone {
    return mixTone(this.tone, FLAME_TONES.gold, Math.min(1, this.win / 0.7));
  }

  // 画面上这一张是哪个时刻的（抽帧时一张张跳）：眼尾的火跟着它摆
  get time(): number {
    return this.shown;
  }

  // 还有东西要画（火没灭，或者烟、火星还没散）
  alive(): boolean {
    return this.level > 0.01 || this.target > 0.01 || this.smoke.length > 0 || this.sparks.length > 0 || this.wisps.length > 0;
  }

  update(dt: number): void {
    dt = Math.min(0.1, Math.max(0, dt));
    this.t += dt;
    // 变大快、变小慢一点；灭的时候先缩一下再灭
    const k = this.target > this.level ? 5 : 3.2;
    this.level += (this.target - this.level) * (1 - Math.exp(-k * dt));
    if (this.target <= 0.02 && this.level < 0.04) this.level = 0;
    this.burst = Math.max(0, this.burst - dt * 1.4);
    this.win = Math.max(0, this.win - dt * 0.5);
    if (this.fps > 0) {
      const step = 1 / this.fps;
      if (this.t - this.shown >= step) this.shown = Math.floor(this.t / step) * step;
    } else this.shown = this.t;
    const lit = this.level > 0.08 && !this.reduced;
    // 火尖断下来的一小团火
    this.nextWisp -= dt;
    if (lit && this.nextWisp <= 0) {
      this.nextWisp = 0.45 + this.rnd() * 0.9 - this.burst * 0.3;
      const lv = this.level * (1 + BURST_UP * this.burst);
      const tip = this.tipAt(this.shown);
      this.wisps.push({
        x: tip[0] * lv,
        y: tip[1] * lv * 0.97,
        vx: this.wind * 0.12 + (this.rnd() - 0.5) * 0.2,
        vy: -(0.5 + this.rnd() * 0.35),
        age: 0,
        life: 0.3 + this.rnd() * 0.22,
        size: 0.32 + this.rnd() * 0.2,
        tilt: (this.rnd() - 0.5) * 0.5,
        bend: (this.rnd() - 0.5) * 0.7,
      });
    }
    // 火星：窜火一直有；别的做法大火、和牌那一下才有
    const sparky = this.style === 'rise' ? 1 : this.level > 1 ? 0.6 : 0;
    this.nextSpark -= dt * (sparky + this.burst * 3);
    if (lit && this.nextSpark <= 0) {
      this.nextSpark = 0.12 + this.rnd() * 0.22;
      if (sparky > 0 || this.burst > 0) this.spawnSpark(false);
    }
    for (const list of [this.wisps, this.sparks]) {
      for (const w of list) {
        w.age += dt;
        w.x += w.vx * dt;
        w.y += w.vy * dt;
        w.vx += this.wind * 0.3 * dt;
      }
    }
    this.wisps = this.wisps.filter((w) => w.age < w.life);
    this.sparks = this.sparks.filter((w) => w.age < w.life);
    for (const s of this.smoke) s.age += dt;
    this.smoke = this.smoke.filter((s) => s.age < s.life);
  }

  private spawnSpark(big: boolean): void {
    const a = (this.rnd() - 0.5) * 0.9;
    const lv = Math.max(0.5, this.level * (1 + BURST_UP * this.burst));
    this.sparks.push({
      x: (this.rnd() - 0.5) * 0.5 * lv,
      y: (-0.2 - this.rnd() * 0.6) * lv,
      vx: Math.sin(a) * 0.6 + this.wind * 0.2,
      vy: -(0.7 + this.rnd() * (big ? 1.6 : 0.9)),
      age: 0,
      life: 0.5 + this.rnd() * 0.6,
      size: 0.12 + this.rnd() * 0.12,
      tilt: this.rnd() * Math.PI,
      bend: 0,
    });
  }

  // 火舌的中线在高度 s（0 底下那团的中心，1 火尖）处往旁边偏多少（单位是 h）。t 是时间
  private sway(s: number, t: number): number {
    if (this.reduced) return this.wind * 0.08 * s * s;
    const sd = this.o.seed;
    const lean = this.wind * 0.12 * s * s;
    const big = s ** 1.5 * (0.1 * Math.sin(t * 2.3 + sd) + 0.08 * noise(t * 1.1, sd));
    // 从下往上爬的一道波纹：火舌舔上去
    const lick = s ** 1.15 * 0.055 * Math.sin(s * 7.5 - t * 9.5 + sd * 2);
    return lean + big + lick;
  }

  private heightAt(t: number): number {
    if (this.reduced) return 1;
    const sd = this.o.seed;
    return 1 + 0.13 * noise(t * 4.2, sd + 3) + 0.05 * Math.sin(t * 15 + sd);
  }

  // 火尖在哪（单位是 h）
  private tipAt(t: number): P {
    return [this.sway(1, t), -this.heightAt(t)];
  }

  // 一层火的轮廓（单位是 H：整团火从中心到火尖的高度）。rr 底下那一团的半径，hh 这一层多高（里面几层矮一点），
  // dy 往下挪多少。形状是原作那样：瞳孔的位置一团圆的，上面接一条窄一点的火舌，弯弯地往上收成尖。
  // ball 是 false 时没有底下那一团（分出来的一小股）
  private shape(t: number, rr: number, hh: number, dy: number, phase: number, ball = true): P[] {
    const N = 30;
    const sd = this.o.seed + phase;
    const H = hh * this.heightAt(t + phase * 0.13);
    const left: P[] = [];
    const right: P[] = [];
    for (let i = 0; i <= N; i++) {
      // 底下那一团转弯的地方点密一点
      const s = (i / N) ** 1.25;
      const y = s * H;
      // 那一团（圆）在这个高度有多宽
      const round = ball && y < rr ? Math.sqrt(rr * rr - y * y) : 0;
      // 火舌：比那一团窄，往上先微微鼓一点再收成尖
      const tongue = rr * (ball ? NECK : 1) * (1 + 0.2 * Math.sin(Math.PI * Math.min(1, s * 1.8))) * (1 - s) ** 1.1;
      // 两个取大的，接口那里软一点
      const w = (round ** 4 + tongue ** 4) ** 0.25;
      // 中线跟着外层同一个高度的地方走
      const c = this.sway(s * hh, t + phase * 0.05);
      // 两边各自抖：一道道往上爬的小波（底下那一团不抖）
      const eL = this.reduced ? 0 : 0.22 * s * Math.sin(s * 11 - t * 12.5 + sd);
      const eR = this.reduced ? 0 : 0.22 * s * Math.sin(s * 10 - t * 11.5 + sd + 1.9);
      left.push([c - w * (1 + eL), dy - y]);
      right.push([c + w * (1 + eR), dy - y]);
    }
    // 底下那一团的下半圈（从右边绕到左边）
    const bottom: P[] = [];
    for (let i = 1; i < 12; i++) {
      const a = (i / 12) * Math.PI;
      bottom.push([Math.cos(a) * rr, dy + Math.sin(a) * rr * 0.92]);
    }
    // 从火尖顺着右边下来，绕过底，再顺着左边回到火尖
    return [...right.reverse(), ...bottom, ...left];
  }

  // 分出来的一小股火舌：在火舌旁边，时有时无
  private forkAmount(t: number): number {
    if (this.reduced) return 0;
    const n = noise(t * 0.8, this.o.seed + 9);
    return clamp01((n - 0.05) * 2.2) + this.burst * 0.6;
  }

  // 画：x, y 是底下那一团的中心（瞳孔），r 那一团的半径，h 中心到火尖。
  // part：'all' 都画；'body' 只画火本身（睁眼特写里分两遍画，一遍在眼眶里，一遍在睫毛上面）；'glow' 只画光晕
  draw(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, h: number, part: 'all' | 'body' | 'glow' | 'air' = 'all'): void {
    const lv = this.level * (1 + BURST_UP * this.burst);
    const t = this.shown;
    const tone = this.colorsNow();
    ctx.save();
    ctx.translate(x, y);
    const H = h * lv;
    const R = r * Math.min(1.25, 0.55 + 0.45 * lv);
    if (lv > 0.03 && (part === 'all' || part === 'glow')) this.drawGlow(ctx, R, H, lv, tone);
    if (lv > 0.03 && (part === 'all' || part === 'body')) {
      const flick = this.reduced ? 1 : 0.92 + 0.08 * Math.sin(t * 23 + this.o.seed);
      const unit = (pts: P[]) => pts.map(([px, py]) => [px * H, py * H] as P);
      const fork = this.forkAmount(t);
      const side = noise(t * 0.3, this.o.seed + 21) > 0 ? 1 : -1;
      const layer = (color: string, kr: number, kh: number, dy: number, phase: number, withFork: boolean) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        smoothPoly(ctx, unit(this.shape(t, (R * kr) / H, kh, dy / H, phase)));
        ctx.fill();
        if (withFork && fork > 0.02) {
          // 一小股：从火舌半腰往旁边斜着分出去
          ctx.save();
          ctx.translate(side * R * 0.42 * kr, -H * 0.3 * kh);
          ctx.rotate(side * 0.3);
          ctx.beginPath();
          smoothPoly(ctx, unit(this.shape(t + 0.37, (R * kr * 0.42) / H, kh * 0.5 * fork, 0, phase + 5, false)));
          ctx.fill();
          ctx.restore();
        }
      };
      layer(tone.rim, 1, 1, 0, 0, true);
      layer(tone.mid, 0.78, 0.84 * flick, R * 0.1, 0.6, true);
      layer(tone.core, 0.56, 0.6 * flick, R * 0.22, 1.2, false);
    }
    if (part === 'all' || part === 'air') this.drawAir(ctx, r, h, tone);
    ctx.restore();
  }

  private drawGlow(ctx: CanvasRenderingContext2D, R: number, H: number, lv: number, tone: FlameTone): void {
    const [a, b, c] = tone.glow;
    const strong = this.style === 'rise' ? 1 : 0.65;
    const k = Math.min(1, 0.35 + 0.4 * lv) * strong * (this.reduced ? 1 : 0.9 + 0.1 * Math.sin(this.shown * 7 + this.o.seed));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const cy = -H * 0.35;
    const rad = Math.max(R * 2.2, H * 0.85);
    const g = ctx.createRadialGradient(0, cy, 0, 0, cy, rad);
    g.addColorStop(0, `rgba(${a},${b},${c},${0.55 * k})`);
    g.addColorStop(0.45, `rgba(${a},${b},${c},${0.22 * k})`);
    g.addColorStop(1, `rgba(${a},${b},${c},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, cy, rad * 0.8, rad, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 飘走的小团火、火星、烟（外面设了 globalAlpha 的，跟着一起淡）
  private drawAir(ctx: CanvasRenderingContext2D, r: number, h: number, tone: FlameTone): void {
    const a0 = ctx.globalAlpha;
    for (const w of this.wisps) {
      const p = w.age / w.life;
      const s = r * w.size * (1 - p * 0.8);
      ctx.save();
      ctx.translate(w.x * h, w.y * h);
      ctx.rotate(w.tilt + w.bend * p * 0.6);
      ctx.globalAlpha = a0 * (p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3);
      ctx.fillStyle = tone.rim;
      lick(ctx, s, s * 3.6, w.bend);
      ctx.fill();
      ctx.fillStyle = tone.mid;
      ctx.translate(0, s * 0.3);
      lick(ctx, s * 0.55, s * 2, w.bend);
      ctx.fill();
      ctx.restore();
    }
    for (const w of this.sparks) {
      const p = w.age / w.life;
      const s = r * w.size * 1.6 * (1 - p * 0.6);
      ctx.save();
      ctx.translate(w.x * h, w.y * h);
      ctx.rotate(w.tilt + p * 3);
      ctx.globalAlpha = a0 * (1 - p) * (0.75 + 0.25 * Math.sin(w.age * 40));
      ctx.fillStyle = tone.spark;
      fourStar(ctx, 0, 0, s);
      ctx.fill();
      ctx.restore();
    }
    for (const sm of this.smoke) {
      const p = sm.age / sm.life;
      ctx.save();
      ctx.globalAlpha = a0 * 0.55 * (1 - p);
      ctx.strokeStyle = 'rgba(150,145,170,1)';
      ctx.lineWidth = Math.max(0.6, r * 0.22 * (1 - p * 0.5));
      ctx.lineCap = 'round';
      ctx.beginPath();
      const top = -h * (0.3 + p * 1.2);
      for (let i = 0; i <= 12; i++) {
        const q = i / 12;
        const yy = -h * 0.1 + (top + h * 0.1) * q;
        const xx = Math.sin(q * 6 + sm.age * 3 + sm.seed) * r * 0.8 * q + this.wind * q * r;
        if (i) ctx.lineTo(xx, yy);
        else ctx.moveTo(xx, yy);
      }
      ctx.stroke();
      ctx.restore();
    }
  }
}

// 一圈点连成平滑的闭合曲线（相邻两点的中点之间用二次曲线）
function smoothPoly(ctx: CanvasRenderingContext2D, pts: P[]): void {
  const n = pts.length;
  if (n < 3) return;
  const mid = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let m = mid(pts[n - 1], pts[0]);
  ctx.moveTo(m[0], m[1]);
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    m = mid(p, pts[(i + 1) % n]);
    ctx.quadraticCurveTo(p[0], p[1], m[0], m[1]);
  }
  ctx.closePath();
}

// 一小股火舌：圆底，尖往一边弯（bend：尖往旁边偏多少，单位是高度）
function lick(ctx: CanvasRenderingContext2D, r: number, h: number, bend: number): void {
  const bx = bend * h;
  ctx.beginPath();
  ctx.moveTo(bx, -h);
  ctx.bezierCurveTo(bx * 0.2 + r * 0.5, -h * 0.6, r * 1.05, -r * 0.7, r, 0);
  ctx.arc(0, 0, r, 0, Math.PI);
  ctx.bezierCurveTo(-r * 1.05, -r * 0.7, -r * 0.3 + bx * 0.6, -h * 0.55, bx, -h);
  ctx.closePath();
}

function fourStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rr = i % 2 ? r * 0.28 : r;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  }
  ctx.closePath();
}

// ---------- 火尾（方案三）：眼尾往外拖出去的一道火 ----------

// 一串斜着往外、往上飘的火舌，根部在眼尾。dir：1 往画面右边拖，-1 往左。len 是拖多长（像素或者眼睛单位）
export function drawFlameTrail(ctx: CanvasRenderingContext2D, f: Flame, x: number, y: number, len: number, dir: number, t: number, tone: FlameTone): void {
  const lv = f.level;
  if (lv <= 0.05) return;
  const L = len * Math.min(1.3, lv);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  // 三股：一股长的在中间，上下各一股短的，各自摆
  const tongues = [
    { a: -0.32, l: 1, w: 0.2, ph: 0 },
    { a: -0.62, l: 0.62, w: 0.14, ph: 1.7 },
    { a: -0.08, l: 0.55, w: 0.12, ph: 3.1 },
  ];
  for (const [color, k] of [
    [tone.rim, 1],
    [tone.mid, 0.62],
    [tone.core, 0.3],
  ] as [string, number][]) {
    ctx.fillStyle = color;
    for (const g of tongues) {
      const N = 18;
      const top: P[] = [];
      const bot: P[] = [];
      for (let i = 0; i <= N; i++) {
        const s = i / N;
        const wav = Math.sin(s * 6 - t * 9 + g.ph) * 0.08 * s + Math.sin(t * 2.2 + g.ph) * 0.06 * s * s;
        const ang = g.a + wav;
        const px = Math.cos(ang) * s * L * g.l * (k > 0.5 ? 1 : 0.85);
        const py = Math.sin(ang) * s * L * g.l;
        const w = L * g.w * k * (1 - s) ** 1.2 * (0.6 + 0.4 * Math.sin(Math.PI * Math.min(1, s * 2.5)));
        top.push([px, py - w]);
        bot.push([px, py + w * 0.7]);
      }
      ctx.beginPath();
      smoothPoly(ctx, [...top, ...bot.reverse()]);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ---------- 头像框上：照眼睛的框画两团火 ----------

// 眼睛的框（头像图的像素坐标）：上睫毛到下眼睑、内眼角到外眼角，和「做眨眼」框的一样。
// fx、fy 是火苗底下那一团在框里的哪儿（框的几成），fs 是火多大；没有就是横着正中、竖着偏下一点（上面是睫毛）、1
export interface EyeBox {
  x: number;
  y: number;
  w: number;
  h: number;
  fx?: number;
  fy?: number;
  fs?: number;
}

// 火苗底下那一团在头像图上的哪儿（像素坐标）
export const fireSpot = (box: EyeBox): [number, number] => [box.x + box.w * (box.fx ?? 0.5), box.y + box.h * (box.fy ?? 0.6)];

// 在头像图上画：k 是图的像素到画布像素的比例。
// 太小的头像框上火照比例会只有一两个像素，看不出来：火苗至少画 minPx 那么高
export function drawFlameOnEye(ctx: CanvasRenderingContext2D, f: Flame, box: EyeBox, k: number, outward: number, t: number, minPx = 9): void {
  const [sx, sy] = fireSpot(box);
  const cx = sx * k;
  const cy = sy * k;
  const size = STYLE_SIZE[f.style];
  const fs = box.fs ?? 1;
  let h = box.h * 0.95 * k * size * fs;
  let r = box.h * 0.17 * k * fs;
  if (h < minPx * size) {
    const up = (minPx * size) / h;
    h *= up;
    r *= Math.min(up, 1.6);
  }
  if (f.style === 'trail') drawFlameTrail(ctx, f, (box.x + (outward > 0 ? box.w * 0.92 : box.w * 0.08)) * k, cy - r * 0.6, Math.max(box.w * 1.1 * k, minPx * 1.4), outward, t, f.tone);
  f.draw(ctx, cx, cy, r, h);
}

// 头像这一刻眨到哪了（faceFx.ts 的眨眼）：睁着、半闭、闭上
export type LidState = 'open' | 'half' | 'shut';

// 头像上两只眼睛的火：头像框（portraitFire.ts）和「做眨眼」的预览（blinkMaker.ts）都照这个画，眨眼时一样合上。
// eyes 和 flames 一一对应（flames 不够就轮着用）；画面左边那只的火尾往左拖。
// 半闭眼那一格：上眼皮盖下来，火只露出眼皮底下那一截（眼皮的边照「做眨眼」的半闭眼：blinkGen.ts 的 lidEdge）；闭上就不画
export function drawEyeFires(ctx: CanvasRenderingContext2D, flames: Flame[], eyes: EyeBox[], k: number, lid: LidState, minPx = 9): void {
  if (lid === 'shut' || !flames.length) return;
  const order = eyes.map((b, i) => ({ b, i })).sort((a, b) => a.b.x - b.b.x);
  order.forEach(({ b, i }, j) => {
    const f = flames[i % flames.length];
    if (!f.alive()) return;
    ctx.save();
    if (lid === 'half') {
      // 眼皮的边：一条两头落在眼角上的弧，往两边多伸出去一点；底下那一大块露着
      ctx.beginPath();
      const N = 12;
      const edge = (u: number) => (b.y + b.h * lidEdge(Math.max(0, Math.min(1, u)), HALF_AT, DEFAULT_TUNE)) * k;
      ctx.moveTo((b.x - b.w) * k, edge(0));
      for (let n = 0; n <= N; n++) ctx.lineTo((b.x + (b.w * n) / N) * k, edge(n / N));
      ctx.lineTo((b.x + b.w * 2) * k, edge(1));
      ctx.lineTo((b.x + b.w * 2) * k, (b.y + b.h * 4) * k);
      ctx.lineTo((b.x - b.w) * k, (b.y + b.h * 4) * k);
      ctx.closePath();
      ctx.clip();
    }
    drawFlameOnEye(ctx, f, b, k, j === 0 ? -1 : 1, f.time, minPx);
    ctx.restore();
  });
}

// ---------- 睁眼特写里：照虹膜画（eyeDraw.ts 的 EyeState.flames） ----------

// 睁眼特写里窜火别太大（格子装不下）
const SHOT_SIZE: Record<FlameStyle, number> = { pupil: 1, rise: 1.1, trail: 1 };

// 每只眼睛画三遍：火本身在眼眶里画一遍、睫毛上面再画一遍（火尖压过上睫毛），光晕和飘走的小火团、火星、烟最后画、不裁。
// flames[0] 是画面左边那只眼睛的火
export function eyeShotFlames(flames: Flame[], style: FlameStyle): FlameHook {
  return (ctx, pass, e) => {
    const f = flames[e.index % flames.length];
    if (!f?.alive()) return;
    let [ix] = e.iris;
    const [, iy, rx, ry] = e.iris;
    ctx.save();
    if (pass === 'free' && style === 'trail') drawFlameTrail(ctx, f, e.flick[0] - 0.08, e.flick[1] - 0.16, 1.5, 1, f.time, f.tone);
    // 翻过来画的那只眼睛：火要正着烧，再翻回来
    if (e.flip) {
      ctx.scale(-1, 1);
      ix = -ix;
    }
    const y = iy + ry * 0.08;
    const r = rx * 0.46;
    const h = ry * 1.95 * SHOT_SIZE[style];
    f.draw(ctx, ix, y, r, h, pass === 'free' ? 'glow' : 'body');
    if (pass === 'free') f.draw(ctx, ix, y, r, h, 'air');
    ctx.restore();
  };
}
