// 大星淡「时间迟滞」的表盘：另外三家每家浮出一面，三种视角画的是同一面（2D 画在 stars2d.ts 的 canvas 上；
// 3D、2.5D 每面表一张小 canvas，每帧画好当贴图挂在那一家手牌上方，见 Effects.painted）。
//   外面两道表圈从 12 点顺时针画出来，刻度、罗马数字跟着一格格亮起；
//   秒针一开始飞快地转（拖着一串残影），分针、时针也跟着跑，越转越慢；
//   快停的时候秒针卡住，再一顿一顿走两格，停死：那一下表盘一闪、冷成冰白色，
//   四周一直往外飘的星屑也跟着定在半空、不再闪；然后整面表淡掉。
// t 是这面表放了多少秒，seed 决定指针从几点开始、星屑撒在哪（每面表不一样）。

export const CLOCK_TIME = 2.4; // 一面表从出现到淡完多少秒
export const CLOCK_FREEZE = 1.42; // 秒针停死、表盘一闪的那一刻
const REVEAL = 0.34; // 表圈画完一圈
const SPIN = 4.2 * Math.PI * 2; // 秒针一开始的角速度（弧度/秒）
const TAU = 0.25; // 秒针减速的时间常数：越转越慢
const JAM = 0.98; // 秒针卡住的那一刻；后面一顿一顿走两格
const TICKS = [1.14, CLOCK_FREEZE];
const FADE = 1.88; // 从这时开始淡掉
const DUST = 28;
const NUMERALS = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];

function rng(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};

// 秒针转过的角度（弧度，从开始那一刻算）：指数减速，卡住以后一顿一顿走两格（每格 6°，落下去回弹一点）
function spun(t: number): number {
  let a = SPIN * TAU * (1 - Math.exp(-Math.min(t, JAM) / TAU));
  for (const at of TICKS) {
    const u = t - at;
    if (u > 0) a += (Math.PI / 30) * (1 - Math.exp(-u * 40) * Math.cos(u * 55));
  }
  return a;
}

// 冷蓝 → 冰白（冻住以后）
function tint(frozen: number, a: number): string {
  const r = Math.round(150 + (232 - 150) * frozen);
  const g = Math.round(196 + (246 - 196) * frozen);
  return `rgba(${r},${g},255,${clamp01(a).toFixed(3)})`;
}

function hand(ctx: CanvasRenderingContext2D, ang: number, len: number, tail: number, width: number, color: string): void {
  const dx = Math.sin(ang);
  const dy = -Math.cos(ang);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(-dx * tail, -dy * tail);
  ctx.lineTo(dx * len, dy * len);
  ctx.stroke();
}

// 一颗四芒星（秒针尖上那颗、冻住时 12 点那颗）
function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, a: number, color: string): void {
  if (a <= 0.01) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, size);
  g.addColorStop(0, `rgba(255,255,255,${clamp01(a).toFixed(3)})`);
  g.addColorStop(0.3, color);
  g.addColorStop(1, 'rgba(120,170,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  const w = size * 0.16;
  ctx.moveTo(x, y - size);
  ctx.quadraticCurveTo(x + w, y - w, x + size, y);
  ctx.quadraticCurveTo(x + w, y + w, x, y + size);
  ctx.quadraticCurveTo(x - w, y + w, x - size, y);
  ctx.quadraticCurveTo(x - w, y - w, x, y - size);
  ctx.fill();
}

// 在 (cx, cy) 画半径 R 的一面表（R 是外表圈的半径；星屑最远飘到 1.35R 左右）。画在什么上面都行：
// 先用 source-over 铺一层半透明的深蓝表面，再用 lighter 叠发光的线；画完把合成方式改回 source-over
export function drawTimeClock(ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number, t: number, seed: number): void {
  if (t < 0 || t >= CLOCK_TIME) return;
  const r = rng(seed);
  const a0 = r() * Math.PI * 2; // 秒针从哪里开始
  const m0 = r() * Math.PI * 2;
  const h0 = r() * Math.PI * 2;
  const rev = smooth(t / REVEAL); // 表圈画到哪
  const sweep = rev * Math.PI * 2;
  const life = Math.min(1, t / 0.12) * (1 - smooth((t - FADE) / (CLOCK_TIME - FADE)));
  const frozen = smooth((t - CLOCK_FREEZE) / 0.18);
  const flash = t >= CLOCK_FREEZE ? Math.exp(-(t - CLOCK_FREEZE) / 0.1) : 0;
  const scale = 1 + 0.06 * smooth((t - FADE) / (CLOCK_TIME - FADE)) - 0.04 * Math.exp(-t / 0.08);
  const live = Math.min(t, CLOCK_FREEZE); // 星屑的时间：冻住以后不再走

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // 表面：一层半透明的深蓝，压暗后面一点，线才显得亮
  ctx.globalCompositeOperation = 'source-over';
  const face = ctx.createRadialGradient(0, 0, R * 0.2, 0, 0, R * 1.02);
  face.addColorStop(0, `rgba(10,18,44,${(0.42 * life * rev).toFixed(3)})`);
  face.addColorStop(0.85, `rgba(14,28,70,${(0.5 * life * rev).toFixed(3)})`);
  face.addColorStop(1, 'rgba(14,28,70,0)');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(0, 0, R * 1.02, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  const base = -Math.PI / 2;
  // 表圈：外面一道粗的、里面一道细的，都从 12 点顺时针画出来；每道先画一层宽的淡光，再画细的亮线
  const ring = (rad: number, w: number, a: number) => {
    ctx.beginPath();
    ctx.arc(0, 0, rad, base, base + sweep);
    ctx.strokeStyle = tint(frozen, a * 0.22);
    ctx.lineWidth = w * 4;
    ctx.stroke();
    ctx.strokeStyle = tint(frozen, a);
    ctx.lineWidth = w;
    ctx.stroke();
  };
  ring(R, R * 0.035, 0.9 * life);
  ring(R * 0.86, R * 0.014, 0.75 * life);
  // 冻住那一下：表圈一闪白
  if (flash > 0.01) {
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255,255,255,${(0.9 * flash * life).toFixed(3)})`;
    ctx.lineWidth = R * 0.08;
    ctx.stroke();
  }
  // 刻度：60 格小的、12 格大的，表圈画过去才亮
  for (let i = 0; i < 60; i++) {
    const ang = (i / 60) * Math.PI * 2;
    const on = clamp01((sweep - ang) / 0.5) * life;
    if (on <= 0) continue;
    const major = i % 5 === 0;
    const r0 = R * 0.84;
    const r1 = R * (major ? 0.72 : 0.79);
    const dx = Math.sin(ang);
    const dy = -Math.cos(ang);
    ctx.strokeStyle = tint(frozen, on * (major ? 0.95 : 0.55));
    ctx.lineWidth = R * (major ? 0.026 : 0.011);
    ctx.beginPath();
    ctx.moveTo(dx * r0, dy * r0);
    ctx.lineTo(dx * r1, dy * r1);
    ctx.stroke();
  }
  // 罗马数字
  ctx.font = `600 ${Math.max(6, R * 0.15).toFixed(1)}px "Times New Roman", Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const on = clamp01((sweep - ang) / 0.6) * life;
    if (on <= 0) continue;
    ctx.fillStyle = tint(frozen, on * 0.85);
    ctx.fillText(NUMERALS[i], Math.sin(ang) * R * 0.6, -Math.cos(ang) * R * 0.6 + R * 0.01);
  }

  // 指针。分针、时针跟着秒针一起跑（比真的快，看得出“时间在走”），越来越慢
  const run = spun(t);
  const hands = clamp01((t - 0.06) / 0.2) * life;
  if (hands > 0) {
    hand(ctx, h0 + run / 40, R * 0.36, R * 0.06, R * 0.05, tint(frozen, 0.8 * hands));
    hand(ctx, m0 + run / 8, R * 0.56, R * 0.08, R * 0.032, tint(frozen, 0.85 * hands));
    // 秒针扫过的一片残影：转得快时拉成一把扇子（越靠后越淡），慢下来收拢、看不见
    const sec = a0 + run;
    let prev = sec;
    for (let j = 1; j <= 8; j++) {
      const back = a0 + spun(Math.max(0, t - j * 0.024));
      const gap = prev - back;
      const fade = Math.pow(1 - j / 9, 1.5) * Math.min(1, gap / 0.04);
      if (fade > 0.02) {
        ctx.fillStyle = tint(0, 0.26 * fade * hands);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, R * 0.8, base + back, base + prev);
        ctx.closePath();
        ctx.fill();
        hand(ctx, back, R * 0.8, 0, R * 0.01, tint(0, 0.35 * fade * hands));
      }
      prev = back;
    }
    hand(ctx, sec, R * 0.8, R * 0.18, R * 0.016, `rgba(255,255,255,${(0.95 * hands).toFixed(3)})`);
    hand(ctx, sec, R * 0.8, R * 0.18, R * 0.05, tint(frozen, 0.25 * hands));
    // 秒针尖上一颗小星；冻住那一下亮一下
    const tip = R * 0.8;
    sparkle(ctx, Math.sin(sec) * tip, -Math.cos(sec) * tip, R * (0.09 + 0.12 * flash), hands * (0.8 + 0.6 * flash), tint(frozen, 0.8));
    // 轴
    const hub = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.07);
    hub.addColorStop(0, `rgba(255,255,255,${(0.95 * hands).toFixed(3)})`);
    hub.addColorStop(1, tint(frozen, 0));
    ctx.fillStyle = hub;
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.07, 0, Math.PI * 2);
    ctx.fill();
  }

  // 星屑：从表圈上一颗颗往外飘、越飘越慢；冻住以后定在原处、不再闪
  for (let i = 0; i < DUST; i++) {
    const born = 0.08 + r() * 0.95;
    const ang = r() * Math.PI * 2;
    const r0 = R * (0.92 + 0.12 * r());
    const v = R * (0.35 + 0.55 * r());
    const swirl = 0.25 + 0.35 * r();
    const size = R * (0.008 + 0.014 * r());
    const tw = 7 + 9 * r();
    const ph = r() * 6.28;
    const u = live - born;
    if (u <= 0) continue;
    const go = 1 - Math.exp(-u / 0.42);
    const rad = r0 + v * 0.42 * go;
    const a = ang + swirl * go;
    const twinkle = t < CLOCK_FREEZE ? 0.55 + 0.45 * Math.sin(u * tw + ph) : 0.75;
    const al = Math.min(1, u / 0.1) * twinkle * life;
    const x = Math.sin(a) * rad;
    const y = -Math.cos(a) * rad;
    const g = ctx.createRadialGradient(x, y, 0, x, y, size * 4);
    g.addColorStop(0, `rgba(255,255,255,${al.toFixed(3)})`);
    g.addColorStop(0.25, tint(frozen, 0.6 * al));
    g.addColorStop(1, tint(frozen, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - size * 4, y - size * 4, size * 8, size * 8);
  }

  // 冻住那一下：表心一团白光，12 点上亮一颗星
  if (flash > 0.01) {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 1.05);
    g.addColorStop(0, `rgba(235,248,255,${(0.55 * flash * life).toFixed(3)})`);
    g.addColorStop(1, 'rgba(160,200,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, R * 1.05, 0, Math.PI * 2);
    ctx.fill();
    sparkle(ctx, 0, -R, R * 0.32 * (0.6 + 0.4 * flash), flash * life, 'rgba(220,240,255,0.8)');
  }

  ctx.restore();
  ctx.globalCompositeOperation = 'source-over';
}
