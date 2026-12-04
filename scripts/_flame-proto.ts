// 临时：涅莉眼中火的原型页（打包成一个 HTML 发给用户看）。不提交
import { EYE_TIMES, type EyeState, type FlameHook, drawEyeShot, drawFace, eyeStateAt } from '../src/ui/eyeDraw';
import type { EyeLook } from '../src/ui/eyeLooks';
import { type EyeBox, FLAME_TONES, Flame, type FlameStyle, drawFlameOnEye, drawFlameTrail } from '../src/ui/eyeFlame';

declare const PORTRAIT: string;

// 原作：棕发、蓝紫色的眼睛
const LOOK: EyeLook = { iris: '#6a5fd8', hair: '#6e4433', skin: '#f6e0d2', pupil: 'flame', glint: 'twin', shape: 'round', glow: '#d9a8ff', trail: false };
// 替身头像（512×512）上两只眼睛的框
const STAND_IN: EyeBox[] = [
  { x: 183, y: 159, w: 54, h: 48 },
  { x: 284, y: 158, w: 53, h: 46 },
];

type Mood = 'low' | 'some' | 'good' | 'red' | 'purple';
const LEVEL: Record<Mood, number> = { low: 0, some: 0.55, good: 0.85, red: 1.22, purple: 1.22 };
// 睁眼特写里窜火别太大（格子装不下）
const STRIP_SIZE: Record<FlameStyle, number> = { pupil: 1, rise: 1.4, trail: 1 };

const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const ui = { style: 'pupil' as FlameStyle, mood: 'good' as Mood, paint: 'white' as 'white' | 'warm', fps: 0, sealed: false };
let openAt = -10; // 睁眼特写从什么时候开始放（重放睁眼）
let wind = 0;

interface Surface {
  kind: 'strip' | 'frame';
  canvas: HTMLCanvasElement;
  fixed: FlameStyle | null; // 固定用哪种；null 跟着上面选的
  flames: Flame[];
  img?: () => HTMLImageElement | null;
  boxes?: () => EyeBox[] | null;
  visible: boolean;
  size: [number, number, number];
  face?: HTMLCanvasElement;
  lit: boolean; // 睁眼特写：这一遍睁开以后点着了没有
}

const surfaces: Surface[] = [];
let seed = 1;
const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver((es) => es.forEach((e) => ((e.target as HTMLCanvasElement & { _s?: Surface })._s!.visible = e.isIntersecting))) : null;

function add(kind: Surface['kind'], canvas: HTMLCanvasElement | null, fixed: FlameStyle | null, img?: Surface['img'], boxes?: Surface['boxes']): void {
  if (!canvas) return;
  const s: Surface = { kind, canvas, fixed, flames: [0, 1].map(() => new Flame({ seed: seed++ * 7.3, reduced })), img, boxes, visible: true, size: [0, 0, 1], lit: true };
  for (const f of s.flames) f.set(LEVEL[ui.mood], true);
  (canvas as HTMLCanvasElement & { _s?: Surface })._s = s;
  io?.observe(canvas);
  surfaces.push(s);
}

const styleOf = (s: Surface) => s.fixed ?? ui.style;

function tone() {
  return ui.mood === 'purple' ? FLAME_TONES.purple : FLAME_TONES[ui.paint];
}

function fit(s: Surface): CanvasRenderingContext2D | null {
  const r = s.canvas.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return null;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(r.width * dpr);
  const h = Math.round(r.height * dpr);
  if (s.size[0] !== w || s.size[1] !== h) {
    s.canvas.width = w;
    s.canvas.height = h;
    s.size = [w, h, dpr];
    s.face = undefined;
  }
  return s.canvas.getContext('2d');
}

// 睁眼特写里的火：分三遍画（眼眶里、睫毛上面、眼尾）
function stripHook(s: Surface, style: FlameStyle): FlameHook {
  return (ctx, pass, e) => {
    const f = s.flames[e.index];
    if (!f.alive()) return;
    let [ix] = e.iris;
    const [, iy, rx, ry] = e.iris;
    ctx.save();
    if (pass === 'free' && style === 'trail') drawFlameTrail(ctx, f, e.flick[0] - 0.08, e.flick[1] - 0.16, 1.5, 1, f.time, f.tone);
    if (e.flip) {
      ctx.scale(-1, 1);
      ix = -ix;
    }
    // 火本身分两遍（眼眶里、睫毛上面）；光晕和飘走的小火团、火星、烟不裁，最后画
    f.draw(ctx, ix, iy + ry * 0.08, rx * 0.46, ry * 1.95 * STRIP_SIZE[style], pass === 'free' ? 'glow' : 'body');
    if (pass === 'free') f.draw(ctx, ix, iy + ry * 0.08, rx * 0.46, ry * 1.95 * STRIP_SIZE[style], 'air');
    ctx.restore();
  };
}

function paintStrip(s: Surface, ctx: CanvasRenderingContext2D, now: number): void {
  const [w, h] = s.size;
  if (!s.face) {
    s.face = document.createElement('canvas');
    s.face.width = w;
    s.face.height = h;
    drawFace(s.face.getContext('2d')!, w, h, LOOK, 'nelly');
  }
  const age = now - openAt;
  const style = styleOf(s);
  let st: EyeState;
  if (age < EYE_TIMES.settle + 0.5) {
    st = eyeStateAt(age, LOOK);
    // 闭着的时候没有火；睁开那一下「轰」地点着
    if (age < EYE_TIMES.open + 0.02) {
      s.lit = false;
      for (const f of s.flames) f.set(0, true);
    } else if (!s.lit) {
      s.lit = true;
      for (const f of s.flames) {
        f.set(ui.sealed ? 0 : LEVEL[ui.mood]);
        if (!ui.sealed && LEVEL[ui.mood] > 0) f.flare();
      }
    }
  } else {
    st = { ...eyeStateAt(EYE_TIMES.settle + 0.4, LOOK), time: now, glow: 0.8 + 0.2 * Math.sin(now * 3), flash: 0, ring: -1 };
  }
  st.flames = stripHook(s, style);
  st.fire = Math.min(1, s.flames[0].level);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  drawEyeShot(ctx, w, h, LOOK, st, s.face);
}

function paintFrame(s: Surface, ctx: CanvasRenderingContext2D): void {
  const [w, h, dpr] = s.size;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const img = s.img?.();
  const boxes = s.boxes?.();
  if (!img || !img.naturalWidth) return;
  const W = w / dpr;
  const H = h / dpr;
  // 和牌桌上一样：铺满（cover），裁的时候保住上面的脸（object-position 50% 15%）
  const k = Math.max(W / img.naturalWidth, H / img.naturalHeight);
  const dx = (W - img.naturalWidth * k) * 0.5;
  const dy = (H - img.naturalHeight * k) * 0.15;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, dx, dy, img.naturalWidth * k, img.naturalHeight * k);
  if (!boxes) return;
  ctx.translate(dx, dy);
  const order = boxes.map((b, i) => ({ b, i })).sort((a, b2) => a.b.x - b2.b.x);
  order.forEach(({ b, i }, j) => {
    const f = s.flames[i];
    if (f.alive()) drawFlameOnEye(ctx, f, b, k, j === 0 ? -1 : 1, f.time, 9);
  });
}

let last = performance.now() / 1000;
function tick(): void {
  const now = performance.now() / 1000;
  const dt = now - last;
  last = now;
  // 风：慢慢地左右换（两只眼睛的火一起摆）
  wind = reduced ? -0.4 : Math.sin(now * 0.37) * 0.7 + Math.sin(now * 0.91 + 1) * 0.3 - 0.25;
  const t = tone();
  for (const s of surfaces) {
    for (const f of s.flames) {
      f.style = styleOf(s);
      f.tone = t;
      f.fps = ui.fps;
      f.wind = wind;
      f.update(dt);
    }
    if (!s.visible) continue;
    const ctx = fit(s);
    if (!ctx) continue;
    if (s.kind === 'strip') paintStrip(s, ctx, now);
    else paintFrame(s, ctx);
  }
  requestAnimationFrame(tick);
}

// ---------- 页面 ----------

const stand = new Image();
stand.src = PORTRAIT;
const $ = <T extends Element = HTMLElement>(q: string) => document.querySelector<T>(q);
const $$ = <T extends Element = HTMLElement>(q: string) => [...document.querySelectorAll<T>(q)];

add('strip', $<HTMLCanvasElement>('#main-strip'), null);
for (const c of $$<HTMLCanvasElement>('.main-frames canvas')) add('frame', c, null, () => stand, () => STAND_IN);
for (const col of $$('.cmp-col')) {
  const style = col.dataset.style as FlameStyle;
  add('strip', col.querySelector('canvas.cmp-strip'), style);
  for (const c of col.querySelectorAll<HTMLCanvasElement>('.pf canvas')) add('frame', c, style, () => stand, () => STAND_IN);
}

// 自己的头像
let mine: HTMLImageElement | null = null;
let picks: [number, number][] = [];
const mineBoxes = (): EyeBox[] | null => {
  if (picks.length < 2) return null;
  const d = Math.hypot(picks[0][0] - picks[1][0], picks[0][1] - picks[1][1]);
  const bh = d * 0.46;
  const bw = d * 0.52;
  return picks.map(([x, y]) => ({ x: x - bw / 2, y: y - bh * 0.6, w: bw, h: bh }));
};
for (const c of $$<HTMLCanvasElement>('.mine-frames canvas')) add('frame', c, (c.dataset.style as FlameStyle) || null, () => mine, mineBoxes);

const pick = $<HTMLCanvasElement>('#pick')!;
const tip = $('#pick-tip')!;
function drawPick(): void {
  const r = pick.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  pick.width = Math.round(r.width * dpr);
  pick.height = Math.round(r.height * dpr);
  const ctx = pick.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, r.width, r.height);
  if (!mine) return;
  const k = Math.min(r.width / mine.naturalWidth, r.height / mine.naturalHeight);
  const ox = (r.width - mine.naturalWidth * k) / 2;
  const oy = (r.height - mine.naturalHeight * k) / 2;
  ctx.drawImage(mine, ox, oy, mine.naturalWidth * k, mine.naturalHeight * k);
  for (const [x, y] of picks) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ox + x * k, oy + y * k, 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#e0407a';
    ctx.beginPath();
    ctx.arc(ox + x * k, oy + y * k, 4, 0, Math.PI * 2);
    ctx.stroke();
  }
  tip.textContent = picks.length === 0 ? '点她的一只眼睛（瞳孔正中）' : picks.length === 1 ? '再点另一只眼睛' : '点好了。右边是三种做法放在头像框里的样子；点错了按「重新点眼睛」';
}
pick.addEventListener('click', (e) => {
  if (!mine || picks.length >= 2) return;
  const r = pick.getBoundingClientRect();
  const k = Math.min(r.width / mine.naturalWidth, r.height / mine.naturalHeight);
  const ox = (r.width - mine.naturalWidth * k) / 2;
  const oy = (r.height - mine.naturalHeight * k) / 2;
  const x = (e.clientX - r.left - ox) / k;
  const y = (e.clientY - r.top - oy) / k;
  if (x < 0 || y < 0 || x > mine.naturalWidth || y > mine.naturalHeight) return;
  picks.push([x, y]);
  drawPick();
});
function load(file: File | undefined): void {
  if (!file || !file.type.startsWith('image/')) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    mine = img;
    picks = [];
    document.body.classList.add('has-mine');
    drawPick();
  };
  img.src = url;
}
$<HTMLInputElement>('#file')!.addEventListener('change', (e) => load((e.target as HTMLInputElement).files?.[0]));
pick.addEventListener('dragover', (e) => e.preventDefault());
pick.addEventListener('drop', (e) => {
  e.preventDefault();
  load(e.dataTransfer?.files?.[0]);
});
$('#repick')!.addEventListener('click', () => {
  picks = [];
  drawPick();
});
new ResizeObserver(drawPick).observe(pick);

// ---------- 按钮 ----------

function seg(id: string, on: (v: string) => void): void {
  const box = $(`#${id}`)!;
  box.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-v]');
    if (!b) return;
    for (const x of box.querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === b));
    on(b.dataset.v!);
  });
}
function setMood(m: Mood): void {
  ui.mood = m;
  ui.sealed = false;
  for (const s of surfaces) for (const f of s.flames) f.set(LEVEL[m]);
  $('#state-note')!.textContent = NOTES[m];
}
const NOTES: Record<Mood, string> = {
  low: '运势在零线以下：她趴着忍，眼里没有火，是平常的瞳孔。',
  some: '零线以上一点点：小火苗，摇摇晃晃。',
  good: '运势好：火苗烧起来，火尖窜过上睫毛。',
  red: '正红（这一局一定自摸三倍满）：大火，飘火星。',
  purple: '紫峰：火变成紫色。',
};
seg('style', (v) => {
  ui.style = v as FlameStyle;
  $$('.opt-note').forEach((n) => (n.hidden = n.dataset.style !== v));
});
seg('mood', (v) => setMood(v as Mood));
seg('paint', (v) => (ui.paint = v as 'white' | 'warm'));
seg('fps', (v) => (ui.fps = Number(v)));
$('#seal')!.addEventListener('click', () => {
  ui.sealed = true;
  for (const s of surfaces) for (const f of s.flames) f.set(0);
  $('#state-note')!.textContent = '被封住（爽的蛇神这类）：火一缩就灭了，冒一缕烟，变回平常的瞳孔。点上面「这一局」的任意一项再点着。';
});
$('#flare')!.addEventListener('click', () => {
  for (const s of surfaces) for (const f of s.flames) if (f.level > 0.05) f.flare();
});
$('#replay')!.addEventListener('click', () => {
  openAt = performance.now() / 1000;
});

if (reduced) $('#reduced')!.hidden = false;
openAt = performance.now() / 1000 + 0.3;
requestAnimationFrame(tick);
