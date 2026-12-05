import './komakiFx.css';
import { GOD_LOOK, GOD_MOTE, bellsSvg, crestSvg, goheiSvg, moteSvg, ropeSvg } from './komakiArt';
import { KOMAKI_GODS, type GodId } from '../abilities/komaki';

// 神代小莳的「神降」（演出画在牌桌上面一层，不挡点击）：
// 她伏在桌上睡着（3D 人物低头闭眼，头像框暗下去），全桌跟着暗一下；身后亮起神光，御币左右挥两下，
// 头像框顶上落下一根注连绳；接着降下来的那位神的纹样从天上顺着一道光柱落到她身上，落地一闪，那位神的东西（樱花、光点、雷火……）落下来。
// 神纹最后缩成一枚小纹，挂在注连绳正中，睡着的这几局一直挂着（头像框上的注连绳、小纹、暗下去的那层见 komakiDecoHtml）。
// 神乐降新神：先在她头顶摇一阵神乐铃（天宇受卖命），再照上面降下新神。醒来：小纹往上飘走，注连绳收起，头像亮回来。
// 每一段从几秒开始（秒，从演出开始算）。样式里的时间是照这里写进去的变量（--km-*）

export const KM_TIME = {
  veil: 0.45, // 全桌暗下去
  light: 0.35, // 身后的光亮起来
  rope: 0.5, // 注连绳落下来（落 0.55 秒）
  gohei: 0.55, // 御币出来
  swing: 0.75, // 御币开始挥（挥两下，0.8 秒）
  drop: 1.3, // 神纹从天上开始落
  land: 2.2, // 落到她身上
  settle: 3.0, // 缩成小纹、挂到注连绳上
  out: 3.6, // 整层淡完
};
// 神乐铃先摇多久，降神才开始
export const KM_KAGURA = 1.5;
// 醒来那一段多长
export const KM_WAKE = 1.6;

// 演出对准谁：frame 头像框（2.5D、2D、网麻），plate 名牌上的小圆头像（3D），head 3D 人物的头（画面上的位置）。
// x、y 中心，w、h 大小，都是画演出那一层自己的像素（2D 牌桌整个缩放过，换算好了再给）
export interface KmAnchor {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'frame' | 'plate' | 'head';
}

const round = (v: number, n = 2) => Number(v.toFixed(n));
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export const godName = (god: GodId) => KOMAKI_GODS.find((x) => x.id === god)!.name;
export const godSkill = (god: GodId) => KOMAKI_GODS.find((x) => x.id === god)!.skill;

// 这一层里各样东西多大（像素）：神纹、光的半径、御币、落下来的小东西都照「她」的大小走，太小的（名牌上的小圆头像）有个底
export function kmLayout(a: KmAnchor, stage: { w: number; h: number }) {
  // 3D 的头：w、h 是头在画面上的直径
  const size = a.kind === 'head' ? a.w * 0.95 : Math.max(a.w, a.h * 0.82);
  const p = Math.max(a.kind === 'plate' ? 72 : 56, Math.min(size, 190));
  const crest = round(Math.min(p * 1.3, Math.min(stage.w, stage.h) * 0.42));
  // 神纹落在哪（落地的光圈、御币、神乐铃、字都跟着它）：对准她，但整枚留在画面里。
  // 3D 里对家的头常常贴着画面上沿、左右两家的头贴着画面两边：神纹往里挪，盖在她脸前
  const inside = (v: number, max: number) => round(Math.min(Math.max(v, crest / 2 + 6), max - crest / 2 - 6));
  const lx = inside(a.x, stage.w);
  const ly = inside(a.y, stage.h);
  // 字放在靠牌桌中间的那一边，和神纹一样高，不出画面
  const right = a.x < stage.w / 2;
  const capX = round(right ? lx + crest * 0.62 + 10 : lx - crest * 0.62 - 10);
  const capY = round(Math.min(Math.max(ly, 46), stage.h - 46));
  // 注连绳挂在哪：头像框、小圆头像的上沿；3D 的头顶（离画面上沿太近就往下挪，别出画面）
  const ropeY = round(a.kind === 'head' ? Math.max(a.y - a.h / 2, p * 0.16) : a.y - a.h / 2);
  return {
    p: round(p),
    crest,
    lx,
    ly,
    // 神纹从画面上沿外面落下来
    fall: round(ly + crest),
    right,
    capX,
    capY,
    // 字那一侧还剩多宽（到画面边上留 8 像素）
    capRoom: round(right ? stage.w - capX - 8 : capX - 8),
    ropeY,
    // 御币立在神纹旁边（靠牌桌中间的那一边）；神乐铃也在这里摇（摇完才出御币）
    goheiX: round(right ? lx + p * 0.86 : lx - p * 0.86),
    // 「神乐」两个字在铃的外边
    kaguraX: round(right ? lx + p * 1.5 : lx - p * 1.5),
  };
}

// 神名那一行的字号：照她的大小（24–44 像素），但整行要放得下（手机竖屏上五个字的「木花咲耶姬」会挤出画面），最小 16
export function kmCapFont(L: ReturnType<typeof kmLayout>, chars: number): number {
  const base = Math.min(Math.max(L.p * 0.34, 24), 44);
  return round(Math.max(16, Math.min(base, L.capRoom / (chars * 1.04 + 0.3))));
}

// 落下来的小东西：散在她两边，错开着落。种子固定（同一位神每次都一样，截图好对照）
export function kmMotes(n: number, seed: number, lean = 0) {
  let s = seed >>> 0 || 1;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
  return Array.from({ length: n }, (_, i) => ({
    x: round((rnd() * 2 - 1) * 2.2 + lean, 3), // 横着离她几个 p（lean：往牌桌中间那边偏）
    y0: round(-1.6 - rnd() * 2.2, 3), // 从她上方几个 p 开始
    y1: round(0.2 + rnd() * 1.1, 3), // 落到她下方几个 p
    d: round(1.3 + rnd() * 0.9, 3), // 落多久
    at: round(KM_TIME.drop - 0.1 + (i / n) * 1.5 + rnd() * 0.25, 3), // 什么时候开始落
    r: round((rnd() * 2 - 1) * 260), // 一路转几度
    s: round(0.7 + rnd() * 0.7, 3),
    sway: round((rnd() * 2 - 1) * 0.45, 3),
  }));
}

let uidSeq = 0;
const uid = () => `k${(uidSeq++).toString(36)}`;

// 这一层的时间、位置写成变量
function vars(a: KmAnchor, L: ReturnType<typeof kmLayout>, t0: number): string {
  const k = KM_TIME;
  return [
    `--x:${round(a.x)}px`,
    `--y:${round(a.y)}px`,
    `--lx:${L.lx}px`,
    `--ly:${L.ly}px`,
    `--w:${round(a.w)}px`,
    `--h:${round(a.h)}px`,
    `--p:${L.p}px`,
    `--crest:${L.crest}px`,
    `--fall:${L.fall}px`,
    `--rope-y:${L.ropeY}px`,
    `--gx:${L.goheiX}px`,
    `--cx:${L.capX}px`,
    `--cy:${L.capY}px`,
    `--kx:${L.kaguraX}px`,
    `--t0:${round(t0, 3)}s`,
    `--km-veil:${k.veil}s`,
    `--km-light:${k.light}s`,
    `--km-rope:${k.rope}s`,
    `--km-gohei:${k.gohei}s`,
    `--km-swing:${k.swing}s`,
    `--km-drop:${k.drop}s`,
    `--km-land:${k.land}s`,
    `--km-settle:${k.settle}s`,
    `--km-out:${k.out}s`,
    `--km-kagura:${KM_KAGURA}s`,
  ].join(';');
}

function mount(host: HTMLElement, before: Element | null, el: HTMLElement, seconds: number): () => void {
  host.insertBefore(el, before && before.parentElement === host ? before : null);
  const timer = window.setTimeout(() => el.remove(), seconds * 1000 + 120);
  return () => {
    clearTimeout(timer);
    el.remove();
  };
}

// 神降：god 降下来的神；kagura 先摇一阵神乐铃（神乐降新神）。返回收掉它的函数
export function playKomakiDescent(host: HTMLElement, before: Element | null, a: KmAnchor, stage: { w: number; h: number }, o: { god: GodId; kagura?: boolean }): () => void {
  const L = kmLayout(a, stage);
  const look = GOD_LOOK[o.god];
  const t0 = o.kagura ? KM_KAGURA : 0;
  const id = uid();
  const el = document.createElement('div');
  el.className = `km-fx km-${a.kind}${L.right ? ' to-right' : ' to-left'}${o.kagura ? ' kagura' : ''}`;
  el.setAttribute('style', `${vars(a, L, t0)};--cap-fs:${kmCapFont(L, [...godName(o.god)].length)}px;--glow:${look.glow};--light:${look.light};--tint:${look.tint};--deep:${look.deep}`);
  const motes = kmMotes(24, o.god.length * 977 + o.god.charCodeAt(0), L.right ? 0.9 : -0.9)
    .map(
      (m, i) =>
        `<i class="km-mote" style="--mx:${m.x};--my0:${m.y0};--my1:${m.y1};--md:${m.d}s;--mt:${m.at}s;--mr:${m.r}deg;--ms:${m.s};--msw:${m.sway};--n:${i}">${moteSvg(GOD_MOTE[o.god], look)}</i>`,
    )
    .join('');
  // 3D 的头上没有头像框可挂注连绳：这一层自己在头顶上挂一根
  const rope = a.kind === 'head' ? `<div class="km-rope-fly">${ropeSvg(`${id}r`)}</div>` : '';
  const bells = o.kagura ? `<div class="km-bells">${bellsSvg(`${id}b`)}</div><div class="km-cap km-cap-kagura"><b>神乐</b><small>天宇受卖命 · 请新神</small></div>` : '';
  el.innerHTML = `<i class="km-veil"></i>
    ${bells}
    <i class="km-pillar"></i>
    <i class="km-glow"></i><i class="km-rays"></i>
    <div class="km-gohei">${goheiSvg()}</div>
    ${rope}
    <div class="km-motes">${motes}</div>
    <div class="km-crest"><span class="km-c1"><span class="km-c2">${crestSvg(o.god, id)}</span></span></div>
    <i class="km-ring"></i><i class="km-ring b"></i><i class="km-flash"></i>
    <div class="km-cap km-cap-god"><b>${esc(godName(o.god))}</b><small>${o.kagura ? '神乐降神' : '神降'} · ${esc(godSkill(o.god))}</small></div>`;
  return mount(host, before, el, t0 + KM_TIME.out);
}

// 醒来：神离开了。小纹往上飘走，一圈淡淡的光，一行「醒来」（注连绳收起、头像亮回来是头像框那层自己演，见 komakiDecoHtml）
export function playKomakiWake(host: HTMLElement, before: Element | null, a: KmAnchor, stage: { w: number; h: number }, god: GodId | null): () => void {
  const L = kmLayout(a, stage);
  const look = GOD_LOOK[god ?? 'uzume'];
  const el = document.createElement('div');
  el.className = `km-fx km-wake km-${a.kind}${L.right ? ' to-right' : ' to-left'}`;
  el.setAttribute('style', `${vars(a, L, 0)};--glow:${look.glow};--light:${look.light};--tint:${look.tint};--deep:${look.deep};--km-wake:${KM_WAKE}s`);
  el.innerHTML = `<i class="km-glow"></i>${god ? `<div class="km-crest km-leave">${crestSvg(god, uid(), false)}</div>` : ''}<i class="km-ring"></i><div class="km-cap km-cap-wake"><b>醒来</b><small>${god ? `${esc(godName(god))}离开了` : '神离开了'}</small></div>`;
  return mount(host, before, el, KM_WAKE);
}

// ---------- 头像框上一直挂着的：注连绳、小纹、暗下去的那一层 ----------

// 头像框（或名牌上的小圆头像）里加的东西。牌桌每次重画都整个换掉，所以动画演到哪不记在元素上，重画时把过去的时间写成负的延迟：
// since 降神开始了几秒（很久以前降的、或者看不到降神那一下的，给 null：一出来就是挂好的样子），
// leaving 醒来以后过了几秒（醒来时注连绳往上收、小纹飘走、暗的那层退掉；不是在醒来是 null）。
// god 是 null（醒着）又不在醒来那一段就什么都不挂。返回两段：deco 放在框的最后，dim 紧贴在头像图后面（垫在角上的小标签底下）
export function komakiDecoHtml(god: GodId | null, o: { since: number | null; leaving: number | null; sealed: boolean; plate: boolean }): { deco: string; dim: string } | null {
  if (!god && o.leaving === null) return null;
  const k = KM_TIME;
  const ago = o.since ?? 60;
  const t = (v: number) => `${round(v, 3)}s`;
  const id = uid();
  const st = [
    `--km-dim-in:${t(-ago)}`,
    `--km-rope-in:${t(k.rope - ago)}`,
    `--km-mark-in:${t(k.settle + 0.2 - ago)}`,
    `--km-leave:${t(-(o.leaving ?? 0))}`,
    `--km-idle:${t(-((Date.now() / 1000) % 12))}`,
  ].join(';');
  const cls = `${o.plate ? ' plate' : ''}${o.leaving !== null ? ' leaving' : ''}${o.sealed ? ' sealed' : ''}`;
  const mark = god ? `<span class="km-mark" style="--glow:${GOD_LOOK[god].glow}">${crestSvg(god, `${id}m`, false)}</span>` : '';
  return {
    deco: `<i class="km-deco${cls}" style="${st}" aria-hidden="true"><span class="km-rope">${ropeSvg(id, !god)}</span>${mark}</i>`,
    dim: `<i class="km-dim${cls}" style="${st}" aria-hidden="true"></i>`,
  };
}

// 神乐铃先摇的那一段（3D 人物、头像框都一样）：摇三下的时刻（秒），声音照这个响
export const KM_SHAKES = [0.2, 0.6, 1.0];
