import './harvestCut.css';
import { type TileId, isRed, kindOf } from '../engine/tiles';
import { faceSvg } from './tileArt';
import { type Art, type BunchFrame, type StemTip, type View, type Vineyard, buildVineyard, harvestArt, lerp, paintBerry, paintMotes, paintNode, paintStems, paintTile, smooth, viewOf } from './harvestArt';
import { BUNCH_TILE_W, GRAPE_R, type BunchSlot, type HarvestCue, type HarvestTimes, type Pt, bunchFill, bunchSlots, fallPos, fallTime, grapeLook, harvestCues, harvestRng, harvestTimes, spanT } from './harvestPlan';

// 涉谷尧深「收获时期」的那一层（分镜见 harvestPlan.ts），三种视角共用：南 4 局发完牌，盖住整个页面——
// 葡萄园的景一次画好分成远、中、近三层（harvestArt.ts 的 buildVineyard），镜头慢慢推近、轻轻晃，三层错开着动；
// 正中间那一串每一帧照演到哪里画：节上抽芽、穗轴弯弯地长、分出果梗，冒一簇花苞、鼓成挤在一起的青果、转熟，
// 一串越来越沉、挂在枝上轻轻晃；一颗颗化成牌，停一下，果梗断开，牌照重力往下掉，各自落到她手牌里那一张的位置
// （手牌里那几张先藏着，落到哪一张那一张才出来）；掉的时候景淡掉，看得到底下的牌桌。
// 点一下：还没化完就直接跳到化好了的那一刻，之后再点就收场。

// 一张牌在页面上的中心和大小（像素）
export interface TileBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface HarvestCutOpts {
  host: HTMLElement; // 牌桌（.stage3d，或者 2D 的 .stage .table）：它被换掉了就收场
  tiles: TileId[]; // 她收回来的那几张（一颗葡萄一张）
  name: string;
  times: HarvestTimes; // 用 harvestCutTimes 算（系统设了减少动态效果时是定住的那种）
  seed: number;
  tileAt?: (id: TileId) => TileBox | null; // 她手牌里这一张在哪、多大：那一张掉到这里，缩成这么大
  handAt?: () => (Pt & { w?: number; h?: number }) | null; // 不知道那一张在哪时：她手牌那一条的中心、宽高，掉到这里排成一行
  hide?: (ids: TileId[]) => void; // 手牌里这几张先别画（还挂在那一串上）；空的就是都画出来
  wait?: () => number; // 还要等多少毫秒才开演（3D 牌桌的发牌动画、别人的切入）；等的时候什么都不画
  onCue?: (cue: HarvestCue) => void;
  onDone?: () => void; // 落进手牌了：牌局可以接着走（只叫一次）
  onEnd?: () => void; // 整个收掉了
}

export interface HarvestCutCtl {
  stop(): void; // 提前收掉（不调 onDone、onEnd）
}

// 系统设了“减少动态效果”：不长、不晃、不掉，正中直接是那一串牌，停一会儿淡掉
export const harvestReduced = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const harvestCutTimes = (): HarvestTimes => harvestTimes({ still: harvestReduced() });

// 等牌桌：动画还剩这么久就开演；最多等这么久（牌桌一直说忙也照样开演）
const WAIT_SLACK = 250;
const WAIT_MAX = 15000;
// 往下掉：各自晚一点点（最多晚这么久）；最快多久落到；落到以后压扁一下、这一张淡掉（底下手牌里那张露出来）
const STAGGER = 90;
const FALL_MIN = 380;
const SQUASH = 140;
const LAND_FADE = 220;
// 远、中、近三层跟着镜头动多少（正中那一串挂在中间那层的老枝上）
const PARALLAX = { back: 0.4, mid: 1, front: 1.8 } as const;

// 牌面：和牌桌上的一样（tileArt.ts 的 SVG），做成图片给 canvas 画
const faceImgs = new Map<number, HTMLImageElement>();
function faceImage(id: TileId): HTMLImageElement {
  const key = kindOf(id) * 2 + (isRed(id) ? 1 : 0);
  let img = faceImgs.get(key);
  if (!img) {
    const svg = faceSvg(kindOf(id), isRed(id)).replace('width="100%" height="100%"', 'width="80" height="112"');
    img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    faceImgs.set(key, img);
  }
  return img;
}

// 正中那一串在画面上多大、挂在哪：化成牌以后整串大约占画面六成高，牌不比牌桌上的手牌小太多
function frameOf(v: View, slots: BunchSlot[]): BunchFrame {
  const bottom = Math.max(1, ...slots.map((s) => s.y + 0.5)) + 0.12;
  const across = Math.max(1, ...slots.map((s) => Math.abs(s.x) * 2 + BUNCH_TILE_W));
  const th = Math.min((v.h * 0.6) / bottom, (v.w * 0.72) / across, v.u * 0.2, 150);
  const top = Math.max(v.h * 0.16, (v.h - bottom * th) / 2 - th * 0.15);
  return { cx: v.w / 2, top, th };
}

const cssColor = (el: HTMLElement, name: string, fallback: string): string => {
  const c = getComputedStyle(el).getPropertyValue(name).trim();
  return /^#[0-9a-f]{6}$/i.test(c) ? c : fallback;
};

// 一颗（一张）这一帧在串上的样子：串上的位置都以牌高为单位，串顶在 (0, 0)
interface Hang {
  c: Pt; // 正中
  top: Pt; // 果梗接上来的地方（顶上）
  r: number; // 还是葡萄时的半径
  rot: number; // 挂着歪多少（绕顶上转）
}

// 往下掉的一张：从哪掉、掉的时候多大、歪多少，什么时候开始、掉多久、重力
interface Drop {
  from: Pt;
  th: number;
  rot: number;
  start: number;
  dur: number;
  g: number;
  landed: boolean;
}

export function playHarvestCut(o: HarvestCutOpts): HarvestCutCtl {
  const t = o.times;
  const A: Art = harvestArt();
  const rnd = harvestRng(o.seed);
  const slots = bunchSlots(o.tiles.length, rnd);
  const fill = bunchFill(slots, rnd);
  const n = slots.length;
  // 哪一颗是哪一张：从左到右按牌排（手牌也是从左到右按牌排的，往下掉时各落各的，不交叉）
  const sorted = [...o.tiles].sort((a, b) => a - b);
  const byX = slots.map((_, i) => i).sort((a, b) => slots[a].x - slots[b].x || slots[a].y - slots[b].y);
  const tileOf: TileId[] = [];
  byX.forEach((si, rank) => (tileOf[si] = sorted[rank]));
  const rankOf = (i: number): number => byX.indexOf(i);
  const faces = tileOf.map(faceImage);
  const faceColor = cssColor(o.host, '--tile-face', '#f8f4e9');
  const faceOf = tileOf.map((id) => (isRed(id) ? '#fff1ec' : faceColor));
  const edgeColor = cssColor(o.host, '--tile-edge', '#d9ceb4');
  // 挤在一起时谁压着谁：后面的先画，暗一点
  const zOrder = slots.map((_, i) => i).sort((a, b) => slots[a].z - slots[b].z);
  const deep = slots.map((_, i) => (n > 1 ? (1 - zOrder.indexOf(i) / (n - 1)) * 0.6 : 0));

  const el = document.createElement('div');
  el.className = 'hv-cut';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', `${o.name}：收获时期，收回 ${n} 张`);
  el.innerHTML = `<canvas class="hv-scene"></canvas><div class="hv-name"><b>收获时期</b><span>${o.name} · 收回 ${n} 张</span></div>`;
  document.body.append(el);
  const cv = el.querySelector('canvas')!;
  const x = cv.getContext('2d')!;
  const name = el.querySelector<HTMLElement>('.hv-name')!;

  let v: View = viewOf(1, 1);
  let dpr = 1;
  let frame: BunchFrame = { cx: 0, top: 0, th: 1 };
  let scene: Vineyard | null = null;
  const layout = (): void => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    if (scene && v.w === w && v.h === h) return;
    v = viewOf(w, h);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    frame = frameOf(v, slots);
    scene = buildVineyard(v, dpr, A, o.seed, frame);
  };

  // ---- 镜头：慢慢推近，轻轻晃 ----
  const camAt = (ms: number): { z: number; dx: number; dy: number } => {
    if (t.still) return { z: 1, dx: 0, dy: 0 };
    const sec = ms / 1000;
    return {
      z: 1 + 0.03 * smooth(ms / Math.max(1, t.fall[0])),
      dx: (Math.sin(sec * 0.55 + 0.4) * 0.07 + Math.sin(sec * 1.3) * 0.012) * v.d,
      dy: Math.cos(sec * 0.42 + 0.3) * 0.035 * v.d,
    };
  };
  // 某一层（跟着镜头动 f 那么多）上的一点在画面上的哪里
  const onScreen = (p: Pt, f: number, cam: { z: number; dx: number; dy: number }): Pt => {
    const k = 1 + (cam.z - 1) * f;
    return { x: v.w / 2 + cam.dx * f + (p.x - v.w / 2) * k, y: v.h / 2 + cam.dy * f + (p.y - v.h / 2) * k };
  };
  const layer = (c: HTMLCanvasElement, f: number, cam: { z: number; dx: number; dy: number }, alpha: number): void => {
    if (alpha <= 0.01 || !scene) return;
    const k = 1 + (cam.z - 1) * f;
    const p = scene.pad;
    x.save();
    x.globalAlpha = alpha;
    x.translate(v.w / 2 + cam.dx * f, v.h / 2 + cam.dy * f);
    x.scale(k, k);
    x.drawImage(c, -v.w / 2 - p, -v.h / 2 - p, v.w + p * 2, v.h + p * 2);
    x.restore();
  };

  // ---- 一串这一帧的样子 ----
  // 抽芽时：果梗一根根长出来，梢上顶着一粒小小的花苞（这一根的 o 排第几，上面的先）
  const stemGrowAt = (o_: number, ms: number): number => (t.still ? 1 : smooth((spanT(t.sprout, ms) - 0.3 - o_ * 0.4) / 0.3));
  // 一串一直是挤着的：还小的时候整串缩在穗轴上头，一颗颗鼓起来，整串跟着撑开（挨着的一直贴着）；
  // 化成牌时一串松开、往下沉，一张张排开
  const clusterAt = (gx: number, gy: number, swell: number): Pt => {
    const k = lerp(0.42, 1, swell);
    return { x: gx * k, y: 0.2 + (gy - 0.2) * k };
  };
  const berryR = (gr: number, bud: number, swell: number, bead: number): number => GRAPE_R * gr * (swell + (0.14 * bead + 0.2 * bud) * (1 - swell));
  const hangOf = (i: number, ms: number): Hang => {
    const s = slots[i];
    const g = grapeLook(t, s, ms);
    const r = berryR(s.gr, g.bud, g.swell, smooth((stemGrowAt(s.o, ms) - 0.55) / 0.45));
    const gp = clusterAt(s.gx, s.gy, g.swell);
    const pk = smooth(Math.min(1, g.tile * 1.2));
    const c = { x: lerp(gp.x, s.x, pk), y: lerp(gp.y, s.y, pk) };
    const half = lerp(r, 0.5, g.tile);
    // 化成牌以后挂在果梗上各自轻轻摆
    const rot = t.still ? s.rot : g.tile * (s.rot + 0.035 * Math.sin((ms / 1000) * 2.6 + i * 1.3));
    const top = { x: c.x, y: c.y - half };
    return { c: { x: top.x - Math.sin(rot) * half, y: top.y + Math.cos(rot) * half }, top, r, rot };
  };
  // 一串多沉（0–1）：越沉晃得越厉害
  const massAt = (ms: number): number => {
    let m = 0;
    for (const s of slots) {
      const g = grapeLook(t, s, ms);
      m += g.swell * (0.75 + 0.25 * g.tile);
    }
    return n ? m / n : 0;
  };
  // 一串绕串顶晃多少（弧度）；化完那一下往下一沉再弹回来（牌高为单位）
  const swayAt = (ms: number): number => {
    if (t.still) return 0;
    const sec = ms / 1000;
    const m = massAt(ms);
    return (0.008 + 0.03 * m) * Math.sin(sec * 2.2 + 0.7) + 0.006 * m * Math.sin(sec * 3.7 + 2.1);
  };
  const dipAt = (ms: number): number => {
    if (t.still) return 0;
    const tau = ms - t.morph[1];
    return tau > 0 ? 0.06 * Math.exp(-tau / 220) * Math.sin(tau / 70) : 0;
  };
  // 串上一点（牌高为单位）到画面上
  const bunchToScreen = (p: Pt, hang: Pt, unit: number, rot: number, dip: number): Pt => {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const py = p.y + dip;
    return { x: hang.x + (p.x * c - py * s) * unit, y: hang.y + (p.x * s + py * c) * unit };
  };

  // ---- 往下掉 ----
  // 这一张落到哪、多大、落下去时转成什么方向：手牌里那一张；不知道就照她手牌那一条排成一行
  // （坐左右两边的是立着的一条：牌横过来朝着她，从她的左手往右手排；坐对家的倒过来）
  const aim = (i: number): { x: number; y: number; th: number; rot: number } => {
    const b = o.tileAt?.(tileOf[i]);
    if (b && b.w > 2 && b.h > 2) return { x: b.x, y: b.y, th: Math.min(b.h, b.w / BUNCH_TILE_W), rot: 0 };
    const hand = o.handAt?.() ?? null;
    const at = rankOf(i) - (n - 1) / 2;
    if (hand?.w && hand.h) {
      const side = hand.h > hand.w * 1.6;
      const th = Math.min(frame.th, (side ? hand.w : hand.h) * 0.95, (side ? hand.h : hand.w) / 14 / (BUNCH_TILE_W * 1.03));
      const step = th * BUNCH_TILE_W * 1.03;
      if (side) {
        const right = hand.x > v.w / 2;
        return { x: hand.x, y: hand.y + at * step * (right ? -1 : 1), th, rot: right ? -Math.PI / 2 : Math.PI / 2 };
      }
      const top = hand.y < v.h * 0.4;
      return { x: hand.x + at * step * (top ? -1 : 1), y: hand.y, th, rot: top ? Math.PI : 0 };
    }
    const th = Math.min(frame.th * 0.6, v.u * 0.08);
    return { x: (hand?.x ?? v.w / 2) + at * th * BUNCH_TILE_W * 1.03, y: hand?.y ?? v.h + th, th, rot: 0 };
  };
  let drops: Drop[] | null = null;
  let stemsAtFall: StemTip[] | null = null;
  let hidden: TileId[] = [];
  const hideOnly = (ids: TileId[]): void => {
    if (ids.length === hidden.length && ids.every((id, i) => id === hidden[i])) return;
    hidden = ids;
    o.hide?.(ids);
  };

  let ms = 0;
  let last = performance.now();
  let waited = 0;
  let started = false;
  let raf = 0;
  let done = false;
  let ended = false;
  let cueAt = 0;
  const cues = harvestCues(t);

  const finish = (): void => {
    if (done) return;
    done = true;
    o.onDone?.();
  };
  const end = (): void => {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', layout);
    el.remove();
    hideOnly([]);
    o.onEnd?.();
  };

  const draw = (): void => {
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, cv.width, cv.height);
    if (!started || !scene) return;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    const show = smooth(spanT(t.open, ms));
    const bg = show * (1 - smooth(spanT(t.out, ms)));
    const cam = camAt(ms);
    // 景：远的、中间的（正中那根老枝），光点飘在中间
    layer(scene.back, PARALLAX.back, cam, bg);
    paintMotes(x, v, ms / 1000, A, bg);
    layer(scene.mid, PARALLAX.mid, cam, bg);

    // 正中那一串：挂在中间那层老枝上的串顶，跟着中间那层动
    const unit = frame.th * (1 + (cam.z - 1) * PARALLAX.mid);
    const hang = onScreen({ x: frame.cx, y: frame.top }, PARALLAX.mid, cam);
    const rot = swayAt(ms);
    const dip = dipAt(ms);
    const sp = t.still ? 1 : spanT(t.sprout, ms);
    const sproutLen = t.sprout[1] - t.sprout[0];
    const nodeK = t.still ? [1, 1, 1] : [smooth(sp / 0.15), smooth(spanT([t.sprout[0] + sproutLen * 0.2, t.berry[1]], ms)), smooth(spanT([t.sprout[0] + sproutLen * 0.25, t.sprout[1] + 300], ms))];
    paintNode(x, hang, unit, nodeK[0], nodeK[1], nodeK[2], A, bg);

    const falling = !t.still && ms >= t.fall[0];
    if (falling && !drops) {
      // 果梗断开的那一刻：记下每一张在画面上的位置、大小、歪多少，算好各自怎么掉
      const span = t.fall[1] - t.fall[0];
      const maxDur = span - STAGGER;
      const from = slots.map((_, i) => {
        const h = hangOf(i, ms);
        return { p: bunchToScreen(h.c, hang, unit, rot, dip), rot: rot + h.rot };
      });
      stemsAtFall = slots.map((_, i) => ({ ...hangOf(i, ms).top, grow: 1 }));
      const dyMax = Math.max(0, ...from.map((f, i) => aim(i).y - f.p.y));
      const g = Math.max((2 * dyMax) / (maxDur * maxDur), (1.2 * v.h) / (maxDur * maxDur));
      drops = from.map((f, i) => {
        const to = aim(i);
        const gi = to.y > f.p.y ? g : g * 0.5;
        return { from: f.p, th: unit, rot: f.rot, start: t.fall[0] + slots[i].delay * STAGGER, dur: fallTime(f.p, to, gi, FALL_MIN, maxDur), g: gi, landed: false };
      });
    }

    // 梗、节上的东西：一串还挂着的时候跟着画；断开以后果梗缩回去、穗轴跟着景一起淡掉
    const ripeAll = slots.reduce((a, s) => a + grapeLook(t, s, ms).ripe, 0) / Math.max(1, n);
    const cut = falling ? smooth(spanT([t.fall[0], t.fall[0] + 240], ms)) : 0;
    const shrink = smooth(spanT([t.morph[0], t.morph[0] + (t.morph[1] - t.morph[0]) * 0.55], ms));
    // 后面挤着的那几颗：鼓起来、转熟；化成牌时缩回去；没长成的那几颗转熟的时候掉了
    const fills = fill.map((f) => {
      const g = grapeLook(t, { o: f.o, lag: f.o }, ms);
      const sw = f.drop ? 0 : g.swell;
      const grow = stemGrowAt(f.o, ms);
      const r = berryR(f.gr, g.bud, sw, smooth((grow - 0.55) / 0.45)) * (1 - shrink);
      // 没长成的那几颗跟着这一串撑开（还挂着的时候）
      const c = clusterAt(f.gx, f.gy, f.drop ? massAt(ms) : sw);
      let a = 1;
      let fall = 0;
      if (f.drop) {
        const at = t.ripen[0] + (t.ripen[1] - t.ripen[0]) * f.at;
        const tau = Math.max(0, ms - at) / 1000;
        fall = 2.6 * tau * tau;
        a = 1 - smooth(tau / 0.5);
      }
      return { c, r, ripe: g.ripe, a, fall, grow: grow * (f.drop ? (fall > 0 ? 0 : 1) : 1 - shrink) };
    });

    const stems: StemTip[] = stemsAtFall ?? [
      ...slots.map((s, i) => ({ ...hangOf(i, ms).top, grow: stemGrowAt(s.o, ms) })),
      ...fills.map((f) => ({ x: f.c.x, y: f.c.y - f.r, grow: f.grow })),
    ];
    x.save();
    x.translate(hang.x, hang.y);
    x.rotate(rot);
    x.translate(0, dip * unit);
    paintStems(x, unit, stems, t.still ? 1 : smooth(sp / 0.6), ripeAll, cut, bg);
    fills.forEach((f) => {
      if (f.r <= 0.005 || f.a <= 0.01) return;
      paintBerry(x, f.c.x * unit, (f.c.y + f.fall) * unit, f.r * unit, f.ripe, 0, 0.85, f.fall > 0 ? 0 : 1, show * f.a);
    });
    if (!falling) {
      for (const i of zOrder) {
        const s = slots[i];
        const g = grapeLook(t, s, ms);
        const h = hangOf(i, ms);
        if (h.r <= 0.005 && g.tile <= 0) continue;
        if (g.tile <= 0.001) paintBerry(x, h.c.x * unit, h.c.y * unit, h.r * unit, g.ripe, s.hue, deep[i], 1, show);
        else {
          const look = { k: g.tile, r: h.r, ripe: g.ripe, hue: s.hue, deep: deep[i], shine: g.shine, rot: h.rot, squash: 0, cap: 1 };
          paintTile(x, h.c.x * unit, h.c.y * unit, unit, look, faces[i].complete && faces[i].naturalWidth ? faces[i] : null, faceOf[i], edgeColor, A, show);
        }
      }
    }
    x.restore();

    // 最前面虚着的大叶子
    layer(scene.front, PARALLAX.front, cam, bg);

    // 往下掉的牌：在最上面
    if (drops) {
      const pending: TileId[] = [];
      for (const i of zOrder) {
        const d = drops[i];
        const to = aim(i);
        const tau = ms - d.start;
        const u = Math.min(1, Math.max(0, tau / d.dur));
        const p = tau <= 0 ? d.from : fallPos(d.from, to, d.g, d.dur, tau);
        if (u >= 1 && !d.landed) d.landed = true;
        if (!d.landed) pending.push(tileOf[i]);
        const after = Math.max(0, tau - d.dur);
        const a = d.landed ? 1 - smooth(after / LAND_FADE) : 1;
        if (a <= 0.01) continue;
        const e = smooth(u);
        const th = lerp(d.th, to.th, e);
        const wob = Math.sin(u * Math.PI * 1.5) * 0.12 * (1 - u) * (i % 2 ? 1 : -1);
        const squash = d.landed ? Math.sin(Math.PI * Math.min(1, after / SQUASH)) : 0;
        const look = { k: 1, r: GRAPE_R, ripe: 1, hue: slots[i].hue, deep: 0, shine: 0, rot: lerp(d.rot, to.rot, e) + wob, squash, cap: 1 - smooth(u * 4) };
        paintTile(x, p.x, p.y, th, look, faces[i].complete && faces[i].naturalWidth ? faces[i] : null, faceOf[i], edgeColor, A, a);
        // 落到的那一下亮一闪
        if (d.landed && after < LAND_FADE) {
          const fl = Math.sin(Math.PI * (after / LAND_FADE)) * 0.6;
          x.save();
          x.globalCompositeOperation = 'lighter';
          x.globalAlpha = fl;
          x.drawImage(A.white, p.x - th * 0.75, p.y - th * 0.75, th * 1.5, th * 1.5);
          x.restore();
        }
      }
      // 落到的那一张，手牌里那张才画出来
      hideOnly(pending.sort((a, b) => a - b));
      // 都落到了：牌局接着走，这一层不再挡着点牌桌
      if (!pending.length && ms >= t.fall[1]) el.style.pointerEvents = 'none';
    }

    // 名字：化成牌时浮上来，往下掉时淡掉
    const nk = t.still ? show * (1 - spanT(t.out, ms)) : smooth(spanT([t.morph[0] + (t.morph[1] - t.morph[0]) * 0.4, t.morph[1]], ms)) * (1 - smooth(spanT([t.fall[0], t.fall[0] + 300], ms)));
    name.style.opacity = nk.toFixed(3);
  };

  const tick = (now: number): void => {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(100, now - last);
    last = now;
    if (!o.host.isConnected) {
      finish();
      end();
      return;
    }
    if (!started) {
      waited += dt;
      const busy = o.wait?.() ?? 0;
      if (busy > WAIT_SLACK && waited < WAIT_MAX) return;
      started = true;
      layout();
    } else ms += dt;
    while (cueAt < cues.length && cues[cueAt].at <= ms) o.onCue?.(cues[cueAt++].cue);
    // 一层盖严了：她手牌里收回来的那几张先藏起来（挂在这一串上），落到哪一张那一张才出来
    if (!t.still && !drops && ms >= t.open[1]) hideOnly([...sorted]);
    if (ms >= t.land[0] || (t.still && ms >= t.out[1])) finish();
    draw();
    if (ms >= t.total) end();
  };

  // 点一下：还没化完就跳到化好了；之后再点就收场
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!started) return;
    if (ms < t.hold[0]) {
      ms = t.hold[0];
      // 跳过去的那几下不响
      while (cueAt < cues.length && cues[cueAt].at <= ms) cueAt++;
      return;
    }
    finish();
    end();
  });
  window.addEventListener('resize', layout);
  raf = requestAnimationFrame(tick);

  return {
    stop: () => {
      done = true;
      ended = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', layout);
      el.remove();
      hideOnly([]);
    },
  };
}
