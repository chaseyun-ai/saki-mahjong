import './harvestCut.css';
import { type TileId, isRed, kindOf } from '../engine/tiles';
import { faceSvg } from './tileArt';
import { type Art, type View, buildVineyard, harvestArt, lerp, paintFruit, paintMotes, paintShoot, smooth, viewOf } from './harvestArt';
import { BUNCH_STEP_X, BUNCH_TILE_W, type BunchSlot, type HarvestCue, type HarvestTimes, type Pt, bunchSlots, grapeLook, harvestCues, harvestRng, harvestTimes, spanT } from './harvestPlan';

// 涉谷尧深「收获时期」的那一层（分镜见 harvestPlan.ts），三种视角共用：南 4 局发完牌，盖住整个页面——
// 葡萄园的景一次画好（harvestArt.ts 的 buildVineyard），正中间那一串每一帧照演到哪里画：抽芽、冒青果、转熟、一颗颗化成牌，
// 停一下，一齐往下掉进她的手牌；掉的时候景淡掉，看得到底下的牌桌。
// 点一下：还没化完就直接跳到化好了的那一刻，之后再点就收场。

export interface HarvestCutOpts {
  host: HTMLElement; // 牌桌（.stage3d，或者 2D 的 .stage .table）：它被换掉了就收场
  tiles: TileId[]; // 她收回来的那几张（一颗葡萄一张）
  name: string;
  times: HarvestTimes; // 用 harvestCutTimes 算（系统设了减少动态效果时是定住的那种）
  seed: number;
  handAt?: () => (Pt & { w?: number }) | null; // 她手牌的中心（页面上的像素）：那一串掉到这里；w 那一排手牌多长（知道的话，落下去的牌缩到和手牌一样大）
  wait?: () => number; // 还要等多少毫秒才开演（3D 牌桌的发牌动画、别人的切入）；等的时候什么都不画
  onCue?: (cue: HarvestCue) => void;
  onDone?: () => void; // 落进手牌了：牌局可以接着走（只叫一次）
  onEnd?: () => void; // 整个收掉了
}

export interface HarvestCutCtl {
  stop(): void; // 提前收掉（不调 onDone、onEnd）
}

// 系统设了“减少动态效果”：不长、不掉，正中直接是那一串牌，停一会儿淡掉
export const harvestReduced = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const harvestCutTimes = (): HarvestTimes => harvestTimes({ still: harvestReduced() });

// 等牌桌：动画还剩这么久就开演；最多等这么久（牌桌一直说忙也照样开演）
const WAIT_SLACK = 250;
const WAIT_MAX = 15000;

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

// 正中那一串在画面上多大、挂在哪：串高大约占画面四成，牌不比牌桌上的手牌小太多
function frameOf(v: View, slots: BunchSlot[]): { cx: number; top: number; th: number } {
  const rows = Math.max(1, ...slots.map((s) => s.row + 1));
  const across = Math.max(1, ...slots.map((s) => Math.abs(s.x) * 2 + 1));
  const th = Math.min((v.h * 0.58) / (rows + 0.7), (v.w * 0.7) / (across * BUNCH_STEP_X), v.u * 0.2, 150);
  const height = (rows + 0.7) * th;
  const top = Math.max(v.h * 0.18, (v.h - height) / 2 - th * 0.1);
  return { cx: v.w / 2, top, th };
}

export function playHarvestCut(o: HarvestCutOpts): HarvestCutCtl {
  const t = o.times;
  const A: Art = harvestArt();
  const rnd = harvestRng(o.seed);
  const slots = bunchSlots(o.tiles.length, rnd);
  // 一颗一张：从上到下、从左到右排好的牌
  const tiles = [...o.tiles].sort((a, b) => a - b);
  const faces = tiles.map(faceImage);
  const tileFace = getComputedStyle(o.host).getPropertyValue('--tile-face').trim() || '#f8f4e9';
  const faceHex = /^#[0-9a-f]{6}$/i.test(tileFace) ? tileFace : '#f8f4e9';

  const el = document.createElement('div');
  el.className = 'hv-cut';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', `${o.name}：收获时期，收回 ${tiles.length} 张`);
  el.innerHTML = `<canvas class="hv-scene"></canvas><div class="hv-name"><b>收获时期</b><span>${o.name} · 收回 ${tiles.length} 张</span></div>`;
  document.body.append(el);
  const cv = el.querySelector('canvas')!;
  const x = cv.getContext('2d')!;
  const name = el.querySelector<HTMLElement>('.hv-name')!;

  let v: View = viewOf(1, 1);
  let dpr = 1;
  let frame = { cx: 0, top: 0, th: 1 };
  let layer: HTMLCanvasElement | null = null;
  const layout = (): void => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    if (layer && v.w === w && v.h === h) return;
    v = viewOf(w, h);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    frame = frameOf(v, slots);
    layer = buildVineyard(v, dpr, A, o.seed, frame);
  };

  // 落到手牌里排成一行：落下去时牌缩到多大、各自落到哪
  const landAt = (): { pts: Pt[]; th: number } => {
    const hand = o.handAt?.() ?? null;
    // 一手牌十四张上下：照那一排多长算一张多高；不知道就按画面估
    const th = hand?.w ? Math.min(frame.th, hand.w / 14 / BUNCH_TILE_W) : Math.min(frame.th * 0.6, v.u * 0.08);
    const cx = hand?.x ?? v.w / 2;
    const cy = hand?.y ?? v.h + th;
    const step = th * BUNCH_TILE_W * 1.03;
    return { pts: tiles.map((_, i) => ({ x: cx + (i - (tiles.length - 1) / 2) * step, y: cy })), th };
  };
  let land: { pts: Pt[]; th: number } | null = null;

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
    o.onEnd?.();
  };

  const draw = (): void => {
    const W = cv.width;
    const H = cv.height;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, W, H);
    if (!started || !layer) return;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    const show = smooth(spanT(t.open, ms));
    const bg = show * (1 - smooth(spanT(t.out, ms)));
    // 景慢慢推近一点点（正中那一串跟着一起）
    const z = 1 + 0.035 * smooth(ms / Math.max(1, t.fall[0]));
    x.save();
    x.translate(v.w / 2, v.h / 2);
    x.scale(z, z);
    x.translate(-v.w / 2, -v.h / 2);
    if (bg > 0.01) {
      x.globalAlpha = bg;
      x.drawImage(layer, 0, 0, v.w, v.h);
      x.globalAlpha = 1;
      paintMotes(x, v, ms / 1000, A, bg);
    }
    const top = { x: frame.cx, y: frame.top };
    const sprout = t.still ? 1 : spanT(t.sprout, ms);
    const snap = spanT(t.fall, ms);
    paintShoot(x, top, frame.th, slots, sprout, snap, A, bg);
    x.restore();
    // 一颗颗：没掉之前跟着景推近；掉的时候往手牌那里落，缩成手牌那么大
    const fallK = spanT(t.fall, ms);
    if (!t.still && fallK > 0 && !land) land = landAt();
    const fade = t.still ? 1 - smooth(spanT(t.out, ms)) : 1 - smooth(spanT(t.land, ms));
    const flash = t.still ? 0 : Math.sin(Math.PI * spanT(t.land, ms));
    slots.forEach((s, i) => {
      const g = grapeLook(t, s, ms);
      const hx = v.w / 2 + (frame.cx + s.x * frame.th - v.w / 2) * z;
      const hy = v.h / 2 + (frame.top + s.y * frame.th - v.h / 2) * z;
      let px = hx;
      let py = hy;
      let th = frame.th * z;
      let rot = s.rot;
      if (land && g.fall > 0) {
        const raw = Math.sqrt(g.fall);
        px = lerp(hx, land.pts[i].x, smooth(raw));
        // 先往上弹一点点再落（果梗断开的那一下）
        py = lerp(hy, land.pts[i].y, g.fall) - Math.sin(Math.PI * Math.min(1, raw * 2.2)) * frame.th * 0.12 * (1 - raw);
        th = lerp(th, land.th, smooth(raw));
        rot = lerp(s.rot, 0, raw) + Math.sin(raw * Math.PI) * (i % 2 ? 0.12 : -0.12);
      }
      paintFruit(x, px, py, th, { size: g.size, ripe: g.ripe, tile: g.tile, rot }, faces[i].complete && faces[i].naturalWidth ? faces[i] : null, faceHex, A, show * fade);
      if (flash > 0.02) {
        x.save();
        x.globalCompositeOperation = 'lighter';
        x.globalAlpha = flash * 0.7;
        x.drawImage(A.white, px - th * 0.8, py - th * 0.8, th * 1.6, th * 1.6);
        x.restore();
      }
    });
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
    },
  };
}
