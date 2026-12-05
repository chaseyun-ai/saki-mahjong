import type { GodId } from '../abilities/komaki';

// 神代小莳「神降」用到的图（komakiFx.ts 摆、komakiFx.css 动）：八位神各一枚神纹、天宇受卖命的神乐铃、注连绳、御币、落下来的小东西。
// 都画成家纹那样的平涂剪影，外面一圈双线：小到头像框角上也认得出，放大了是一枚发光的纹。
// 神纹的坐标是 -50 到 50 的方框，圆心在正中；渐变的 id 带上 uid，同一页上好几枚也不串。

export interface GodLook {
  light: string; // 纹的亮面
  tint: string; // 纹的底色
  deep: string; // 描边、细节
  glow: string; // 外面的光
}

// 每位神的颜色：樱粉、朝霞金、岩灰紫、日金、暴风蓝、桃色、稻金、红白绳、雷光青白
export const GOD_LOOK: Record<GodId, GodLook> = {
  ninigi: { light: '#fff6d8', tint: '#f3c96b', deep: '#8a5a12', glow: '#ffd36a' },
  sakuya: { light: '#fff2f7', tint: '#f7a8c8', deep: '#a2355f', glow: '#ff8fc0' },
  iwanaga: { light: '#efeaf6', tint: '#a99cc4', deep: '#463a63', glow: '#a48ee0' },
  amaterasu: { light: '#fffbe6', tint: '#ffd257', deep: '#a8530b', glow: '#ffb02e' },
  susanoo: { light: '#eef7ff', tint: '#86bdf2', deep: '#1f4d86', glow: '#5aa8ff' },
  uzume: { light: '#fff4ea', tint: '#f6c58f', deep: '#8f4a1b', glow: '#ffb27a' },
  inari: { light: '#fff8dc', tint: '#f0c447', deep: '#8a5d0c', glow: '#ffcf3d' },
  okuni: { light: '#fff3f5', tint: '#f08a9b', deep: '#9d1f35', glow: '#ff6f8e' },
  take: { light: '#f4f9ff', tint: '#a9cdfa', deep: '#2b3f8f', glow: '#8ec5ff' },
};

// 落下来的小东西是什么样：花瓣、光点、火花、雨、稻谷、红线头、碎石
export type Mote = 'petal' | 'light' | 'spark' | 'rain' | 'grain' | 'thread' | 'pebble';
export const GOD_MOTE: Record<GodId, Mote> = {
  ninigi: 'light',
  sakuya: 'petal',
  iwanaga: 'pebble',
  amaterasu: 'light',
  susanoo: 'rain',
  uzume: 'light',
  inari: 'grain',
  okuni: 'thread',
  take: 'spark',
};

const f = (v: number) => Number(v.toFixed(2));
const rot = (n: number, step: number, body: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => `<g transform="rotate(${f(i * step)})">${body(i)}</g>`).join('');

// ---------- 八位神的纹 ----------

// 木花咲耶姬：山樱。五片带缺口的花瓣，花心一圈花蕊
const PETAL = 'M0,-6 C-6,-10 -16,-19 -15,-29 C-14,-36 -7,-40.5 -2.6,-38.4 L0,-34.6 L2.6,-38.4 C7,-40.5 14,-36 15,-29 C16,-19 6,-10 0,-6 Z';
function sakura(fill: string, deep: string): string {
  const petals = rot(5, 72, () => `<path d="${PETAL}" fill="${fill}" stroke="${deep}" stroke-width="1.2" stroke-linejoin="round"/>`);
  const stamens = rot(5, 72, () => `<path d="M0,-5 L0,-14" stroke="${deep}" stroke-width="1.1" stroke-linecap="round"/><circle cy="-15.4" r="1.9" fill="${deep}"/>`);
  return `${petals}<g transform="rotate(36)">${stamens}</g><circle r="5.2" fill="${deep}"/><circle r="2.4" fill="${fill}"/>`;
}

// 天照：八咫镜。一面圆镜（镜缘、镜心），外面十二道火焰（长短相间，不画成放射的光条）
function sun(fill: string, deep: string): string {
  const long = 'M0,-22.5 C6.5,-26 7,-33.5 1.5,-44 C0,-37.5 -6.5,-34 -5,-27.5 C-4.2,-25.2 -2.3,-23.4 0,-22.5 Z';
  const short = 'M0,-22.5 C5.4,-25.4 5.8,-31 1.2,-38.5 C0,-33.4 -5.4,-30.6 -4.2,-26.6 C-3.5,-24.8 -1.9,-23.2 0,-22.5 Z';
  const flames = rot(12, 30, (i) => `<path d="${i % 2 ? short : long}" fill="${fill}" stroke="${deep}" stroke-width="1" stroke-linejoin="round"/>`);
  const knobs = rot(8, 45, () => `<circle cy="-17.2" r="1.3" fill="${deep}"/>`);
  return `${flames}<circle r="20.5" fill="${fill}" stroke="${deep}" stroke-width="2"/><circle r="14.6" fill="none" stroke="${deep}" stroke-width="1.1"/>${knobs}<circle r="8.5" fill="#fff" opacity="0.85"/><circle r="4.2" fill="${deep}" opacity="0.55"/>`;
}

// 一枚巴：头是一个圆（贴着外圈），尾巴顺着外圈顺时针收成尖。内侧那道弧和头外切、和外圈内切，算出来的
export function tomoePath(R = 40, a = 15, tail = 110): string {
  const d = R - a;
  const ux = Math.sin((tail * Math.PI) / 180);
  const uy = -Math.cos((tail * Math.PI) / 180);
  // 内侧弧的圆心 c 在圆心到尾尖的那条线上，离圆心 kk，半径 ri = R - kk（和外圈在尾尖内切）；
  // 和头外切：|c - 头心| = ri + a，即 (kk·ux)² + (kk·uy + d)² = (R - kk + a)²，解出来是
  const kk = ((R + a) ** 2 - d * d) / (2 * (R + a) + 2 * uy * d);
  const ri = R - kk;
  const cx = kk * ux;
  const cy = kk * uy;
  const tx = R * ux;
  const ty = R * uy;
  const dx = cx;
  const dy = cy + d;
  const len = Math.hypot(dx, dy);
  const qx = (a * dx) / len;
  const qy = -d + (a * dy) / len;
  return `M0,${f(-R)} A${R},${R} 0 0,1 ${f(tx)},${f(ty)} A${f(ri)},${f(ri)} 0 0,0 ${f(qx)},${f(qy)} A${a},${a} 0 1,1 0,${f(-R)} Z`;
}

// 须佐之男：三巴（暴风雨、雷鸣）
function tomoe(fill: string, deep: string): string {
  const p = tomoePath(40, 13.5, 104);
  return rot(3, 120, () => `<path d="${p}" fill="${fill}" stroke="${deep}" stroke-width="1.3" stroke-linejoin="round"/>`);
}

// 建御雷神：剑（布都御魂）和一道闪电
function thunder(fill: string, deep: string): string {
  const bolt = `<path d="M27,-43 L5,-6 L17,-5 L-12,43 L-3,3 L-15,2 Z" fill="${fill}" stroke="${deep}" stroke-width="1.4" stroke-linejoin="round"/>`;
  const blade = `<path d="M0,-42 L5.2,-33 L5.2,14 L-5.2,14 L-5.2,-33 Z" fill="${fill}" stroke="${deep}" stroke-width="1.5" stroke-linejoin="round"/><path d="M0,-38 L0,12" stroke="${deep}" stroke-width="0.9" opacity="0.75"/>`;
  const guard = `<rect x="-14" y="14" width="28" height="5.6" rx="2.6" fill="${fill}" stroke="${deep}" stroke-width="1.4"/>`;
  const hilt = `<rect x="-3.4" y="19.6" width="6.8" height="15.5" rx="1.4" fill="${deep}"/><path d="M-3.4,23.5 L3.4,26.5 M-3.4,27.5 L3.4,30.5 M-3.4,31.5 L3.4,34" stroke="${fill}" stroke-width="1"/><circle cy="39" r="3.8" fill="none" stroke="${deep}" stroke-width="2"/>`;
  return `${bolt}${blade}${guard}${hilt}`;
}

// 一个弧上的点和那里的方向（二次贝塞尔）
function quad(p0: [number, number], c: [number, number], p1: [number, number], t: number) {
  const m = 1 - t;
  const x = m * m * p0[0] + 2 * m * t * c[0] + t * t * p1[0];
  const y = m * m * p0[1] + 2 * m * t * c[1] + t * t * p1[1];
  const dx = 2 * m * (c[0] - p0[0]) + 2 * t * (p1[0] - c[0]);
  const dy = 2 * m * (c[1] - p0[1]) + 2 * t * (p1[1] - c[1]);
  return { x, y, a: (Math.atan2(dy, dx) * 180) / Math.PI };
}

// 稻荷神：抱稻。两根稻子从底下绕上来，沉甸甸的穗头在顶上往里垂、穗尖交叉；中间一颗宝珠
function rice(fill: string, deep: string): string {
  const side = (s: 1 | -1) => {
    const x = (v: number) => f(v * s);
    const stalk = `<path d="M${x(4)},40 C${x(34)},34 ${x(43)},4 ${x(28)},-24" fill="none" stroke="${deep}" stroke-width="2.4" stroke-linecap="round"/>`;
    const leaf = `<path d="M${x(13)},37 C${x(26)},33 ${x(34)},24 ${x(37)},10 C${x(30)},20 ${x(23)},28 ${x(13)},37 Z" fill="${fill}" stroke="${deep}" stroke-width="0.9" stroke-linejoin="round"/>`;
    // 穗头：从茎的顶上往里弯过去、往下垂，谷粒两边交错着挂
    const p0: [number, number] = [28 * s, -24];
    const c: [number, number] = [12 * s, -52];
    const p1: [number, number] = [-6 * s, -18];
    const grains: string[] = [];
    for (let i = 0; i < 8; i++) {
      const t = 0.16 + i * 0.115;
      const q = quad(p0, c, p1, t);
      const off = (i % 2 ? 1 : -1) * 3.4;
      const nx = -Math.sin((q.a * Math.PI) / 180) * off;
      const ny = Math.cos((q.a * Math.PI) / 180) * off;
      const tilt = q.a + (i % 2 ? 34 : -34);
      grains.push(`<ellipse cx="${f(q.x + nx)}" cy="${f(q.y + ny)}" rx="${f(4.6 - i * 0.18)}" ry="2.5" transform="rotate(${f(tilt)} ${f(q.x + nx)} ${f(q.y + ny)})" fill="${fill}" stroke="${deep}" stroke-width="0.8"/>`);
    }
    const ear = `<path d="M${p0[0]},${p0[1]} Q${c[0]},${c[1]} ${p1[0]},${p1[1]}" fill="none" stroke="${deep}" stroke-width="1.3"/>`;
    return stalk + leaf + ear + grains.join('');
  };
  const tie = `<path d="M-9,35 Q0,30 9,35 L7.5,40.5 Q0,36 -7.5,40.5 Z" fill="${deep}"/>`;
  const jewel = `<path d="M0,0 C3,4 11,8 11,15 C11,21 6,24.5 0,24.5 C-6,24.5 -11,21 -11,15 C-11,8 -3,4 0,0 Z" fill="${fill}" stroke="${deep}" stroke-width="1.4"/><path d="M-7.5,16.5 C-4,20 4,20 7.5,16.5" fill="none" stroke="${deep}" stroke-width="0.9"/><path d="M0,0 C-1,-3 1,-5 0,-8 C2.6,-5.5 2.6,-2.5 0,0 Z" fill="${deep}"/>`;
  return side(1) + side(-1) + tie + jewel;
}

// 大国主神：结缘。红白两股水引打成的淡路结（左右两个环、上面一个小环），下面两条结尾
function knot(fill: string, deep: string): string {
  const loops = [
    'M-3,-2 C-13,-21 -39,-22 -39,-5 C-39,10 -17,9 -3,2',
    'M3,-2 C13,-21 39,-22 39,-5 C39,10 17,9 3,2',
    'M-4,-4 C-12,-25 12,-25 4,-4',
    'M-3,3 C-9,17 -17,27 -26,38',
    'M3,3 C9,17 17,27 26,38',
  ];
  const cord = (d: string) =>
    `<path d="${d}" fill="none" stroke="${deep}" stroke-width="7.4" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${fill}" stroke-width="5" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" opacity="0.9"/>`;
  return loops.map(cord).join('') + `<rect x="-6.5" y="-6" width="13" height="12" rx="3.4" fill="${fill}" stroke="${deep}" stroke-width="1.6"/><path d="M-6.5,0 H6.5" stroke="${deep}" stroke-width="1"/>`;
}

// 磐长姬：磐座。一块大石头，腰上系着注连绳，挂两条纸垂
function rock(fill: string, deep: string): string {
  // 一块立着的大石头（磐座），有棱有角
  const outline = 'M-31,29 L-34,10 L-28,-12 L-17,-31 L-2,-40 L11,-34 L22,-18 L31,2 L33,29 Q0,34 -31,29 Z';
  const stone = `<path d="${outline}" fill="${fill}" stroke="${deep}" stroke-width="1.6" stroke-linejoin="round"/>`;
  // 几个面：右边暗、左边稍暗，像一块有棱角的石头
  const facets = `<path d="M11,-34 L22,-18 L31,2 L33,29 Q20,32 8,32 L12,6 L4,-14 Z" fill="${deep}" opacity="0.3"/><path d="M-34,10 L-28,-12 L-17,-31 L-10,-8 L-16,20 L-31,29 Z" fill="${deep}" opacity="0.14"/>`;
  const edges = `<path d="M-2,-40 L4,-14 L-10,-8 L-17,-31 M4,-14 L12,6 L8,32 M-10,-8 L-16,20 L-31,29 M12,6 L31,2" fill="none" stroke="${deep}" stroke-width="0.9" stroke-linejoin="round" opacity="0.5"/>`;
  const band = 'M-33,0 Q0,9 33,0';
  const rope = `<path d="${band}" fill="none" stroke="${deep}" stroke-width="7.4" stroke-linecap="round"/><path d="${band}" fill="none" stroke="#f1dfa6" stroke-width="5.2" stroke-linecap="round" stroke-dasharray="2.2 2.4"/>`;
  return stone + facets + edges + rope + shide(-12, 5.6, 0.72) + shide(12, 5.6, 0.72);
}

// 琼琼杵尊：天孙降临。天逆鉾从云上插下来
function spear(fill: string, deep: string): string {
  const shaft = `<rect x="-2.2" y="-17" width="4.4" height="44" fill="${deep}"/>`;
  const tip = `<path d="M0,-45 C4.6,-37 5.6,-28 3.4,-20 L-3.4,-20 C-5.6,-28 -4.6,-37 0,-45 Z" fill="${fill}" stroke="${deep}" stroke-width="1.3"/><path d="M0,-41 L0,-22" stroke="${deep}" stroke-width="0.8" opacity="0.7"/>`;
  const guard = `<path d="M-15,-11 C-17,-19 -9,-21 -8,-15 L-3,-17 L3,-17 L8,-15 C9,-21 17,-19 15,-11 C13,-8 10,-10 10,-12 L3,-13 L-3,-13 L-10,-12 C-10,-10 -13,-8 -15,-11 Z" fill="${fill}" stroke="${deep}" stroke-width="1.3" stroke-linejoin="round"/>`;
  const cloud = `<path d="M-41,31 C-42,23 -33,19 -27,24 C-25,14 -11,12 -6,21 C-2,13 12,13 15,22 C21,16 33,18 33,27 C40,27 43,35 37,39 L-36,39 C-44,39 -46,32 -41,31 Z" fill="${fill}" stroke="${deep}" stroke-width="1.5" stroke-linejoin="round"/>`;
  const curls = `<path d="M-21,31 c0,-4 5,-5 6,-2 M3,29 c0,-4 5,-5 6,-2 M24,32 c0,-3 4,-4 5,-1" fill="none" stroke="${deep}" stroke-width="1.1" stroke-linecap="round"/>`;
  const rays = [0, 1, 2, 3, 4].map((i) => `<path d="M${-18 + i * 9},-30 L${f(-21.5 + i * 10.75)},-44" stroke="${fill}" stroke-width="1.6" stroke-linecap="round" opacity="0.65"/>`).join('');
  return rays + shaft + tip + guard + cloud + curls;
}

// 天宇受卖命：神乐铃。三层铃（上三、中五、下七），底下垂五色布条（布条各自会飘，见 .km-ribbon）
export function bellsSvg(uid: string): string {
  const L = GOD_LOOK.uzume;
  const bell = (x: number, y: number) =>
    `<g transform="translate(${f(x)} ${f(y)})"><circle r="4.4" fill="url(#km-b-${uid})" stroke="${L.deep}" stroke-width="0.9"/><path d="M-2.6,1.6 H2.6" stroke="${L.deep}" stroke-width="1" stroke-linecap="round"/><circle cx="-1.4" cy="-1.6" r="1.1" fill="#fff" opacity="0.9"/></g>`;
  const tier = (n: number, y: number, w: number) => {
    const xs = Array.from({ length: n }, (_, i) => (n === 1 ? 0 : -w / 2 + (w * i) / (n - 1)));
    const wire = `<path d="M${f(-w / 2)},${y} Q0,${y + 7} ${f(w / 2)},${y}" fill="none" stroke="${L.deep}" stroke-width="1.1"/>`;
    return wire + xs.map((x) => bell(x, y + 2 + 6 * (1 - (2 * x) ** 2 / w ** 2) * 0.55)).join('');
  };
  const ribbons = ['#2f8f5b', '#f2c230', '#d8343a', '#f7f3ea', '#7a4cc2']
    .map((c, i) => `<path class="km-ribbon" style="--i:${i}" d="M${-4 + i * 2},8 C${-10 + i * 5},20 ${-2 + i * 2},30 ${-12 + i * 6},46" fill="none" stroke="${c}" stroke-width="3.2" stroke-linecap="round"/>`)
    .join('');
  return `<svg class="km-art" viewBox="-50 -50 100 100" aria-hidden="true"><defs><radialGradient id="km-b-${uid}" cx="35%" cy="35%" r="70%"><stop offset="0" stop-color="#fff6d6"/><stop offset="0.6" stop-color="#e7b94a"/><stop offset="1" stop-color="#9a6a12"/></radialGradient></defs>
    ${ribbons}<path d="M0,-34 L0,8" stroke="${L.deep}" stroke-width="1.4"/><rect x="-2.6" y="6" width="5.2" height="36" rx="2.2" fill="#b8742c" stroke="${L.deep}" stroke-width="1"/><circle cy="44" r="3" fill="${L.deep}"/>
    ${tier(3, -36, 16)}${tier(5, -22, 30)}${tier(7, -6, 46)}</svg>`;
}

// 一条纸垂（紫垂）：一条白纸剪成锯齿往下折四折。x、y 是挂的地方，s 大小。
// 里面套一层 .km-sw：头像框上那根注连绳的纸垂在这一层上轻轻晃（样式里的 transform 不能直接写在带 transform 属性的那层上）
export function shide(x: number, y: number, s = 1, cls = ''): string {
  const o = [0, 3, -1, 2];
  const h = 6;
  const w = 6;
  const right = o.map((v, i) => `L${v + w},${i * h} L${v + w},${(i + 1) * h}`).join(' ');
  const left = o
    .map((v, i) => `L${v},${(i + 1) * h} L${v},${i * h}`)
    .reverse()
    .join(' ');
  const d = `M${o[0]},0 ${right.slice(1)} L${o[3]},${4 * h} ${left} Z`;
  return `<g class="km-shide${cls ? ` ${cls}` : ''}" transform="translate(${f(x)} ${f(y)}) scale(${s}) translate(-3 0)"><g class="km-sw"><path d="${d}" fill="#fffdf4" stroke="#b9ae93" stroke-width="0.8" stroke-linejoin="round"/></g></g>`;
}

const EMBLEM: Record<Exclude<GodId, 'uzume'>, (fill: string, deep: string) => string> = {
  ninigi: spear,
  sakuya: sakura,
  iwanaga: rock,
  amaterasu: sun,
  susanoo: tomoe,
  inari: rice,
  okuni: knot,
  take: thunder,
};

// 一枚神纹（整个 svg）。ring：外面那圈双线（头像框上的小纹不要）
export function crestSvg(god: GodId, uid: string, ring = true): string {
  if (god === 'uzume') return bellsSvg(uid);
  const L = GOD_LOOK[god];
  const fill = `url(#km-g-${uid})`;
  const rings = ring ? `<circle r="47" fill="none" stroke="${L.light}" stroke-width="2.2" opacity="0.95"/><circle r="43.2" fill="none" stroke="${L.light}" stroke-width="0.8" opacity="0.75"/>` : '';
  return `<svg class="km-art" viewBox="-50 -50 100 100" aria-hidden="true"><defs><radialGradient id="km-g-${uid}" cx="50%" cy="42%" r="62%"><stop offset="0" stop-color="#fff"/><stop offset="0.45" stop-color="${L.light}"/><stop offset="1" stop-color="${L.tint}"/></radialGradient></defs>${rings}<g transform="scale(${ring ? 0.88 : 1})">${EMBLEM[god](fill, L.deep)}</g></svg>`;
}

// ---------- 注连绳、御币 ----------

// 注连绳：一根稻草拧的粗绳从左往右垂一点，挂三条纸垂，中间夹几束稻草（〆の子）。宽 120、高 44。
// middle：中间那条纸垂要不要（头像框上的那根，正中挂着小纹，不要）
export function ropeSvg(uid: string, middle = true): string {
  const path = 'M3,10 Q60,22 117,10';
  const tufts = [18, 44, 76, 102].map((x, i) => {
    const y = 10 + 12 * (1 - ((x - 60) / 57) ** 2) * 0.86;
    const n = [3, 5, 5, 3][i];
    return Array.from({ length: n }, (_, k) => `<path d="M${f(x - (n - 1) * 0.6 + k * 1.2)},${f(y + 2)} l${f((k - (n - 1) / 2) * 0.5)},${6 + (k % 2) * 2}" stroke="#c9a85a" stroke-width="0.9" stroke-linecap="round"/>`).join('');
  });
  const sag = (x: number) => 10 + 12 * (1 - ((x - 60) / 57) ** 2) * 0.86;
  return `<svg class="km-rope-art" viewBox="0 0 120 44" aria-hidden="true"><defs>
      <pattern id="km-tw-${uid}" patternUnits="userSpaceOnUse" width="4.6" height="4.6" patternTransform="rotate(58)"><rect width="4.6" height="4.6" fill="#ead69b"/><rect width="1.5" height="4.6" fill="#b08d42"/></pattern>
    </defs>
    ${tufts.join('')}
    <path d="${path}" fill="none" stroke="#6f5320" stroke-width="9.6" stroke-linecap="round"/>
    <path d="${path}" fill="none" stroke="url(#km-tw-${uid})" stroke-width="7.8" stroke-linecap="round"/>
    <path d="${path}" fill="none" stroke="#fff8dc" stroke-width="1.6" stroke-linecap="round" opacity="0.55" transform="translate(0 -2.2)"/>
    ${shide(30, sag(30) + 3, 0.95, 'a')}${middle ? shide(60, sag(60) + 3, 1.05, 'b') : ''}${shide(90, sag(90) + 3, 0.95, 'c')}
  </svg>`;
}

// 御币：一根木棒，顶上夹着两条纸垂往两边垂下。宽 40、高 100，木棒的顶在 (20, 8)
export function goheiSvg(): string {
  const left = shide(0, 0, 1.15);
  const right = shide(0, 0, 1.15);
  return `<svg class="km-gohei-art" viewBox="0 0 40 100" aria-hidden="true">
    <path d="M20,6 L20,98" stroke="#7b4f22" stroke-width="3.4" stroke-linecap="round"/><path d="M19.2,8 L19.2,96" stroke="#c99a5c" stroke-width="1" opacity="0.8"/>
    <path d="M17,4 L20,0 L23,4 L23,9 L17,9 Z" fill="#e7c77c" stroke="#7b4f22" stroke-width="0.8"/>
    <g transform="translate(17 8) rotate(24)">${left}</g><g transform="translate(23 8) rotate(-24) scale(-1 1)">${right}</g>
  </svg>`;
}

// ---------- 落下来的小东西 ----------

export function moteSvg(kind: Mote, look: GodLook): string {
  const v = 'viewBox="-10 -10 20 20" aria-hidden="true"';
  if (kind === 'petal') return `<svg ${v}><path d="M0,8 C-6,4 -7,-3 -3,-8 L0,-5 L3,-8 C7,-3 6,4 0,8 Z" fill="${look.tint}" stroke="${look.light}" stroke-width="0.8"/></svg>`;
  if (kind === 'spark') return `<svg ${v}><path d="M3,-9 L-3,-1 L1.5,-1 L-3,9 L4,-2 L-0.5,-2 Z" fill="${look.light}"/></svg>`;
  if (kind === 'rain') return `<svg ${v}><path d="M2,-9 L-2,9" stroke="${look.light}" stroke-width="1.6" stroke-linecap="round"/></svg>`;
  if (kind === 'grain') return `<svg ${v}><ellipse rx="3.2" ry="5.6" fill="${look.tint}" stroke="${look.deep}" stroke-width="0.8"/></svg>`;
  if (kind === 'thread') return `<svg ${v}><path d="M-7,4 C-3,-6 3,6 7,-4" fill="none" stroke="#e8394f" stroke-width="1.6" stroke-linecap="round"/></svg>`;
  if (kind === 'pebble') return `<svg ${v}><path d="M-5,-2 L-1,-6 L5,-3 L6,3 L0,6 L-6,3 Z" fill="${look.tint}" stroke="${look.deep}" stroke-width="0.8"/></svg>`;
  return `<svg ${v}><path d="M0,-8 L2,-2 L8,0 L2,2 L0,8 L-2,2 L-8,0 L-2,-2 Z" fill="${look.light}"/></svg>`;
}
