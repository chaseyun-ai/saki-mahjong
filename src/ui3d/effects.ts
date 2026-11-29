import * as THREE from 'three';

// 牌桌上的通用特效：冲击波、火花、闪光、闪电，外加一盏跟着特效亮一下的灯（桌面、牌、人都被照到）。
// 手法参考 Humpalumps/ultra-elements（MIT）：
//   冲击波照 Shockwaves.js：半径按爆炸波 r0 + (r1 - r0) x^0.4 走，前沿锐利、后面拖一道柔和的尾迹，越扩越暗
//   火花照 Particles.js 的 glow 粒子：每颗按自己的速度拉成一道流光，头亮尾淡，刚迸出来白热、慢慢变成本色；
//     阻力加重力的轨迹直接在顶点着色器里按时间算，细到不足 1.5 个像素时变暗不变细
//   闪电照 Bolts.js：分形折线（Reed & Wyvill 1994，一层噪声就是一层中点位移，两头钉住），
//     先导一步步摸下来、回击一下打亮、复击时主干不变只换分叉，最后余辉冷却、断成一串珠子；芯里一根游动的白丝
// （和牌原来的光柱撤掉了，换成 winSpots.ts 的聚光灯）
// 代码是照这些思路为牌桌重写的。都是加法混合，播完自己移除

interface Effect {
  obj: THREE.Object3D;
  t: number;
  duration: number;
  update: (k: number) => void;
}

interface Pulse {
  pos: THREE.Vector3;
  color: THREE.Color;
  peak: number;
  tau: number;
  t: number;
}

// 闪电先导摸下来要多久：调用的人要早这么久叫 bolt，打中的时刻才对得上
export const BOLT_LEADER = 0.16;

function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.22)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

// ---------- 闪电的分形折线 ----------

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
// 整数格点上的分段线性噪声，-1..1
function lnoise(x: number, salt: number): number {
  const i = Math.floor(x);
  const a = hash(i + salt * 57.31);
  const b = hash(i + 1 + salt * 57.31);
  return (a + (b - a) * (x - i)) * 2 - 1;
}
const UP = new THREE.Vector3(0, 1, 0);
const RIGHT = new THREE.Vector3(1, 0, 0);
function perp(t: THREE.Vector3): THREE.Vector3 {
  return new THREE.Vector3().crossVectors(t, Math.abs(t.y) < 0.99 ? UP : RIGHT).normalize();
}
// A 到 B 的一条闪电上 t（0..1）处的点：几层噪声叠起来，每层频率翻倍、幅度乘 gain；
// 包络 sqrt(sin(πt)) 把两头钉住，freeEnd 时只钉起点（分叉的梢可以乱跑）
function boltPath(A: THREE.Vector3, B: THREE.Vector3, t: number, seed: number, jag: number, freq: number, oct: number, freeEnd = 0, gain = 0.6): THREE.Vector3 {
  const d = B.clone().sub(A);
  const L = d.length();
  d.divideScalar(Math.max(L, 1e-6));
  const u = perp(d);
  const v = new THREE.Vector3().crossVectors(d, u);
  let n1 = 0;
  let n2 = 0;
  let amp = 1;
  let f = freq;
  for (let k = 0; k < oct; k++) {
    const s = seed + k * 17.13;
    n1 += amp * lnoise(t * f, s);
    n2 += amp * lnoise(t * f, s + 5.71);
    amp *= gain;
    f *= 2;
  }
  const env = Math.sqrt(Math.max(Math.sin(Math.PI * t * (1 - 0.5 * freeEnd)), 0));
  return A.clone()
    .lerp(B, t)
    .addScaledVector(u, n1 * L * jag * env)
    .addScaledVector(v, n2 * L * jag * env);
}
// 从母枝的方向偏开 25°~50°，方位随机
function deviate(T: THREE.Vector3, h: number): THREE.Vector3 {
  const th = THREE.MathUtils.degToRad(25 + 25 * hash(h + 1));
  const ph = Math.PI * 2 * hash(h + 2);
  const u = perp(T);
  const v = new THREE.Vector3().crossVectors(T, u);
  return T.clone()
    .multiplyScalar(Math.cos(th))
    .addScaledVector(u, Math.sin(th) * Math.cos(ph))
    .addScaledVector(v, Math.sin(th) * Math.sin(ph));
}

interface Strand {
  pts: THREE.Vector3[];
  t0: number; // 先导走到这根的起点时，在主干上走到了哪（0..1）
  tScale: number; // 这根的长度占主干的多少：先导在每根上走得一样快
  inten: number;
  width: number;
  branch: boolean;
}

// 一整道闪电（主干 + 分叉）铺成一组朝镜头的光带：位置是中线，aSide 是半宽方向，
// uv = (先导到这里的时刻, 横向 -1..1)，aMisc = (亮度, 沿这根走了几米, 是不是分叉)
function boltGeometry(strands: Strand[], eye: THREE.Vector3): THREE.BufferGeometry {
  const pos: number[] = [];
  const side: number[] = [];
  const uv: number[] = [];
  const misc: number[] = [];
  const index: number[] = [];
  for (const s of strands) {
    const n = s.pts.length - 1;
    const base = pos.length / 3;
    let metres = 0;
    for (let i = 0; i <= n; i++) {
      const p = s.pts[i];
      if (i > 0) metres += p.distanceTo(s.pts[i - 1]);
      // 用前后各两段的方向定光带的朝向，折线再碎光带也不会拧麻花
      const along = s.pts[Math.min(i + 2, n)].clone().sub(s.pts[Math.max(i - 2, 0)]);
      const u = i / n;
      const w = s.width * (s.branch ? 1 - 0.6 * u : 1);
      const sd = along.cross(eye.clone().sub(p)).normalize().multiplyScalar(w);
      const t = s.t0 + u * s.tScale;
      const inten = s.inten * (s.branch ? 1 - 0.7 * u : 1);
      for (const y of [-1, 1]) {
        pos.push(p.x, p.y, p.z);
        side.push(sd.x, sd.y, sd.z);
        uv.push(t, y);
        misc.push(inten, metres, s.branch ? 1 : 0);
      }
      if (i > 0) {
        const k = base + i * 2;
        index.push(k - 2, k - 1, k, k - 1, k + 1, k);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aMisc', new THREE.Float32BufferAttribute(misc, 3));
  geo.setIndex(index);
  return geo;
}

const BOLT_VERT = /* glsl */ `
attribute vec3 aSide;
attribute vec3 aMisc;
uniform float uWidth;
varying vec2 vUv;
varying vec3 vMisc;
void main() {
  vUv = uv;
  vMisc = aMisc;
  vec3 p = position + aSide * uv.y * uWidth;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

// 先导没走到的地方不画、梢上更亮；余辉时按沿途的噪声断成一颗颗珠子
const BOLT_COMMON = /* glsl */ `
uniform float uReveal;
uniform float uIntensity;
uniform float uBranch;
uniform float uResidual;
uniform float uLen;
uniform float uSeed;
uniform vec3 uCore;
uniform vec3 uEdge;
varying vec2 vUv;
varying vec3 vMisc;
float h1(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
float ln(float x, float s) { float i = floor(x); return mix(h1(i + s * 57.31), h1(i + 1.0 + s * 57.31), x - i) * 2.0 - 1.0; }
float strength() {
  float t = vUv.x;
  if (t > uReveal + 1e-4) return -1.0;
  float I = uIntensity * vMisc.x * mix(1.0, uBranch, vMisc.z);
  if (uReveal < 1.0) I *= 1.0 + 3.0 * exp(-(uReveal - t) * uLen / 0.6);
  if (uResidual > 0.0) {
    float s = vMisc.y;
    float b = 0.5 + 0.35 * ln(s * 1.3, uSeed) + 0.15 * ln(s * 4.1, uSeed + 7.0);
    I *= smoothstep(uResidual * 1.15 - 0.3, uResidual * 1.15 + 0.05, b);
  }
  return I;
}
`;

// 芯：一根游动的白热细丝，裹在柔和的光身里，外面一层饱和的颜色
const BOLT_CORE_FRAG = /* glsl */ `
${BOLT_COMMON}
void main() {
  float I = strength();
  if (I <= 0.0) discard;
  float y = vUv.y, r2 = y * y, env = 1.0 - r2, s = vMisc.y;
  float o = y - 0.3 * sin(s * 9.0 + 2.1 * sin(s * 3.7));
  float body = exp(-r2 * 5.0);
  vec3 c = (uCore * (0.62 * exp(-o * o * 26.0) + 0.38 * body) + uEdge * 2.0 * (1.0 - body)) * env * env * I;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`;

// 外面的光晕：贴着芯的一圈加上宽的一片，到边上都是 0
const BOLT_GLOW_FRAG = /* glsl */ `
${BOLT_COMMON}
void main() {
  float I = strength();
  if (I <= 0.0) discard;
  float v2 = vUv.y * vUv.y;
  float g = 0.55 * (exp(-v2 * 3.0) - 0.0498) + 0.45 * exp(-v2 * 18.0);
  // 两头不留平的截口
  float ends = smoothstep(0.0, 0.04, vUv.x) * smoothstep(0.0, 0.03, uReveal - vUv.x + 0.03);
  gl_FragColor = vec4(uEdge * max(g, 0.0) * I * ends, 1.0);
  #include <colorspace_fragment>
}
`;

// ---------- 冲击波 ----------

const RING_VERT = /* glsl */ `
varying vec2 vP;
void main() {
  vP = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// 前沿锐利、后面拖一道柔和的尾迹；一圈上亮度有点起伏，最亮的地方透出白芯
const RING_FRAG = /* glsl */ `
uniform float uR;
uniform float uTh;
uniform float uE;
uniform float uWhite;
uniform float uSeed;
uniform vec3 uColor;
varying vec2 vP;
void main() {
  float d = length(vP);
  float x = (d - uR) / (0.5 * uTh);
  float prof = exp(-x * x * (x > 0.0 ? 6.0 : 0.8));
  if (prof < 1e-3) discard;
  float a = atan(vP.y, vP.x);
  float brk = 0.82 + 0.18 * sin(a * 7.0 + uSeed) * sin(a * 13.0 - uSeed * 1.7);
  float p2 = prof * prof;
  vec3 c = (uColor * prof * brk + vec3(uWhite) * p2 * p2) * uE;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`;

// ---------- 牌底下的一片光 ----------

// 贴着桌面的一块圆角长方形光：边上一圈亮线，里面、外面都柔柔地透一点（鸣出来的副露、立直宣言牌底下亮一下）
const POOL_VERT = /* glsl */ `
varying vec2 vP;
void main() {
  vP = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const POOL_FRAG = /* glsl */ `
uniform vec2 uHalf;
uniform float uSoft;
uniform float uE;
uniform vec3 uColor;
varying vec2 vP;
void main() {
  vec2 q = abs(vP) - uHalf;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  // 往外晕开，到面片边上正好淡到 0（加法混合，留一点点就看得出一条直边）
  float far = max(d, 0.0) / uSoft;
  float fall = max(0.0, 1.0 - far / 3.4);
  float glow = exp(-far) * fall * fall;
  float rim = exp(-abs(d) / 0.1);
  vec3 c = uColor * (0.55 * glow + 0.8 * rim) + vec3(rim * rim * 0.3);
  gl_FragColor = vec4(c * uE, 1.0);
  #include <colorspace_fragment>
}
`;

// 光柱的贴图：横着是中间一道亮芯、两边柔和，竖着底下最亮、往上淡掉
function beamTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(32, 128);
  for (let y = 0; y < 128; y++) {
    // 画布最底下一行贴在光柱的根上（贴图上下翻过来以后在下面）
    const up = Math.pow(y / 127, 1.6);
    for (let x = 0; x < 32; x++) {
      const u = (x + 0.5) / 32 - 0.5;
      const core = Math.exp(-u * u * 120);
      const soft = Math.exp(-u * u * 14);
      const a = Math.min(1, (0.7 * core + 0.5 * soft) * up);
      const i = (y * 32 + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- 火花 ----------

// 每颗火花：起点 aP0、初速 aVel、aLook = (寿命秒, 粗细, 种子, -)。阻力 k、重力 g 下的位置有解析解：
//   p(t) = p0 + (g/k) t + (v0 - g/k)(1 - e^{-kt}) / k
// 头在 p(t)，尾在 p(t - stretch)，在相机空间里铺成一个胶囊形的四边形
const SPARK_VERT = /* glsl */ `
attribute vec3 aP0;
attribute vec3 aVel;
attribute vec4 aLook;
uniform float uT;
uniform float uDrag;
uniform float uGrav;
uniform float uStretch;
uniform float uResY;
uniform vec3 uOrigin;
uniform vec3 uColor;
uniform vec3 uHot;
varying vec2 vUv;
varying vec3 vCol;
varying float vSoft;
vec3 at(float t) {
  vec3 gk = vec3(0.0, -uGrav, 0.0) / uDrag;
  return uOrigin + aP0 + gk * t + (aVel - gk) * (1.0 - exp(-uDrag * t)) / uDrag;
}
void main() {
  vUv = vec2(0.0);
  vCol = vec3(0.0);
  vSoft = 0.0;
  float t = uT, x = t / aLook.x;
  if (x >= 1.0 || t <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 hv = (viewMatrix * vec4(at(t), 1.0)).xyz;
  vec3 tv = (viewMatrix * vec4(at(max(t - uStretch, 0.0)), 1.0)).xyz;
  float vz = max(-hv.z, 0.05);
  float pxW = 2.0 * vz / (projectionMatrix[1][1] * uResY);
  float size = aLook.y * (1.0 - 0.5 * x);
  float w = max(size, 1.5 * pxW);
  float aa = size / w;
  vec2 axis = tv.xy - hv.xy;
  float len = length(axis);
  vec2 dir = len > 1e-4 ? axis / len : vec2(1.0, 0.0);
  vec2 pp = vec2(-dir.y, dir.x);
  vec2 off = dir * (position.x < 0.0 ? -w : len + w) + pp * position.y * w;
  gl_Position = projectionMatrix * vec4(hv + vec3(off, 0.0), 1.0);
  vUv = vec2(position.x < 0.0 ? -1.0 : 1.0, position.y);
  vSoft = len / (len + 2.0 * w);
  float hot = 1.0 - smoothstep(0.0, 0.35, x);
  float fade = (1.0 - x) * (1.0 - x) * smoothstep(0.0, 0.03, t);
  float flick = 0.8 + 0.2 * sin(aLook.z * 97.0 + t * 23.0);
  // 拉得越长，同样的光摊得越开
  vCol = mix(uColor, uHot, hot) * (1.0 + 1.5 * hot) * fade * flick * aa * sqrt(2.0 * w / (len + 2.0 * w));
}
`;

const SPARK_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec3 vCol;
varying float vSoft;
void main() {
  float x = vUv.x * 0.5 + 0.5;
  float ends = 1.0 - vSoft;
  float dx = x < ends * 0.5 ? (ends * 0.5 - x) / max(ends * 0.5, 1e-3) : x > 1.0 - ends * 0.5 ? (x - 1.0 + ends * 0.5) / max(ends * 0.5, 1e-3) : 0.0;
  float d2 = dx * dx + vUv.y * vUv.y;
  gl_FragColor = vec4(vCol * exp(-d2 * 4.0) * mix(1.0, 0.3, x), 1.0);
  #include <colorspace_fragment>
}
`;

export interface SparkOpts {
  count: number;
  life: [number, number]; // 秒
  vel: (v: THREE.Vector3, i: number) => void; // 填每颗的初速（米/秒）
  gravity?: number;
  drag?: number;
  size?: [number, number];
  stretch?: number; // 尾巴拖多少秒的路
  jitter?: number; // 起点散开多大
  hot?: THREE.ColorRepresentation;
}

const glowMat = (frag: string, uniforms: Record<string, THREE.IUniform>, vert: string) =>
  new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

const col = (c: THREE.ColorRepresentation) => new THREE.Color(c);

export class Effects {
  private list: Effect[] = [];
  private timers: { t: number; fn: () => void }[] = [];
  private pulses: Pulse[] = [];
  private glow = glowTexture();
  private beam: THREE.CanvasTexture | null = null;
  // 特效亮起来时照亮四周的灯：一直在场景里（中途加灯会让所有材质重新编译），平时是 0
  private light = new THREE.PointLight('#ffffff', 0, 0, 2);
  // 每种着色器留一份放完的材质不扔：three.js 在最后一个用着某个着色器的材质扔掉时会把编译好的程序删掉，
  // 下一次再放同样的特效（比如每次鸣牌）就得当场重新编译、画面卡一下。留着一份，程序就一直在
  private kept = new Map<string, THREE.Material>();

  constructor(private scene: THREE.Scene) {
    this.scene.add(this.light);
  }

  private add(obj: THREE.Object3D, duration: number, update: (k: number) => void): void {
    obj.frustumCulled = false;
    this.scene.add(obj);
    this.list.push({ obj, t: 0, duration, update });
    update(0);
  }

  // 过一会儿再放
  later(delay: number, fn: () => void): void {
    if (delay <= 0) fn();
    else this.timers.push({ t: delay, fn });
  }

  // 放完的材质：同一种着色器留最后一份（编译好的程序跟着它留着），前一份才扔掉
  private retire(m: THREE.Material): void {
    const sh = m as THREE.ShaderMaterial;
    const key = sh.isShaderMaterial ? sh.fragmentShader : `${m.type}:${m.blending}:${(m as THREE.SpriteMaterial).map ? 1 : 0}:${m.toneMapped ? 1 : 0}:${(m as THREE.SpriteMaterial).fog ? 1 : 0}`;
    const prev = this.kept.get(key);
    this.kept.set(key, m);
    if (prev && prev !== m) prev.dispose();
  }

  // 开局时把常用的特效各放一个看不见的，让着色器在没人操作的时候先编译好（第一次鸣牌、立直不卡）
  warm(at: THREE.Vector3): void {
    const p = at.clone().setY(-50);
    this.ring(p, '#000000', 1, 0.2, 0);
    this.pool(p, '#000000', 1, 1, 0.2, 0);
    this.shaft(p, '#000000', 1, 0.2, 0, 0.2, 0);
    this.flash(p, '#000000', 0.01, 0.2);
    this.sparks(p, '#000000', { count: 1, life: [0.2, 0.2], vel: (v) => v.set(0, 0, 0) });
    this.painted(p, 0.01, 4, 0.2, () => {});
  }

  // 一张每帧现画的贴图挂在 at，一直朝着镜头、盖在最上面（不被牌、人挡住）：draw(ctx, t) 画这一帧（t 是放了多少秒），
  // 画布 px × px，挂出来 size 米见方。画的是普通的半透明画（可以压暗后面），不是加法的光
  painted(at: THREE.Vector3, size: number, px: number, duration: number, draw: (ctx: CanvasRenderingContext2D, t: number) => void, delay = 0): void {
    this.later(delay, () => {
      const c = document.createElement('canvas');
      c.width = c.height = px;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
      const sprite = new THREE.Sprite(mat);
      sprite.renderOrder = 20;
      sprite.position.copy(at);
      sprite.scale.set(size, size, 1);
      this.add(sprite, duration, (k) => {
        ctx.clearRect(0, 0, px, px);
        draw(ctx, k * duration);
        tex.needsUpdate = true;
        if (k >= 1) tex.dispose();
      });
    });
  }

  // 每一帧调一次 fn（k 从 0 走到 1），走完就停：跟着会动的东西放特效用（比如鸣牌时被拿走的那张牌一路拖光）
  track(duration: number, fn: (k: number) => void): void {
    this.add(new THREE.Object3D(), duration, fn);
  }

  // 贴着桌面的一块长方形光：边上一道亮线，四周晕开 soft 米，w × d 是里面那块的大小（米）；一下亮起来、很快暗下去
  pool(at: THREE.Vector3, color: THREE.ColorRepresentation, w: number, d: number, duration = 0.4, intensity = 1, soft = 0.35): void {
    const u = {
      uHalf: { value: new THREE.Vector2(w / 2, d / 2) },
      uSoft: { value: soft },
      uE: { value: 0 },
      uColor: { value: col(color) },
    };
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w + soft * 7, d + soft * 7), glowMat(POOL_FRAG, u, POOL_VERT));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(at).setY(at.y + 0.03);
    this.add(mesh, duration, (k) => {
      u.uE.value = intensity * Math.min(1, k / 0.06) * Math.pow(1 - k, 1.6);
      u.uHalf.value.set(w / 2 + 0.15 * k, d / 2 + 0.15 * k);
    });
  }

  // 从 at 往上冲的一道光柱（一直朝着镜头）：一下子长到 height 高，底下最亮，很快淡掉
  shaft(at: THREE.Vector3, color: THREE.ColorRepresentation, height: number, width: number, delay = 0, duration = 0.45, intensity = 1): void {
    this.later(delay, () => {
      this.beam ??= beamTexture();
      const mat = new THREE.SpriteMaterial({ map: this.beam, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
      const sprite = new THREE.Sprite(mat);
      sprite.center.set(0.5, 0);
      sprite.position.copy(at);
      this.add(sprite, duration, (k) => {
        const grow = 1 - Math.pow(1 - Math.min(1, k / 0.25), 3);
        sprite.scale.set(width * (1 - 0.4 * k), height * (0.35 + 0.65 * grow), 1);
        mat.opacity = intensity * Math.min(1, k / 0.05) * Math.pow(1 - k, 1.4);
      });
    });
  }

  // 一点光从 a 滑到 b（一排牌上扫过去的那道反光）：先快后慢，中间最亮
  glint(a: THREE.Vector3, b: THREE.Vector3, color: THREE.ColorRepresentation, size = 2, duration = 0.22, delay = 0): void {
    this.later(delay, () => {
      const mat = new THREE.SpriteMaterial({ map: this.glow, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
      const sprite = new THREE.Sprite(mat);
      this.add(sprite, duration, (k) => {
        sprite.position.lerpVectors(a, b, 1 - Math.pow(1 - k, 2));
        sprite.scale.set(size * 0.7, size, 1);
        mat.opacity = Math.sin(Math.PI * k);
      });
    });
  }

  // 四周被这团光照亮一下：一下子亮起来，按 tau 秒指数暗下去（几团光同时在，灯跟着最亮的那团）
  pulse(at: THREE.Vector3, color: THREE.ColorRepresentation, peak: number, tau = 0.25): void {
    this.pulses.push({ pos: at.clone(), color: col(color), peak, tau, t: 0 });
  }

  // 贴着桌面向外推的冲击波：半径按爆炸波曲线，一开始冲得快、越往外越慢，前沿锐利、后面拖着尾迹，越扩越暗
  ring(at: THREE.Vector3, color: THREE.ColorRepresentation, radius = 6, duration = 0.7, intensity = 1): void {
    const th0 = Math.max(0.5, radius * 0.12);
    const u = {
      uR: { value: 0 },
      uTh: { value: th0 },
      uE: { value: 0 },
      uWhite: { value: 0.7 },
      uSeed: { value: Math.random() * 10 },
      uColor: { value: col(color) },
    };
    const size = (radius + th0 * 1.5) * 2;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), glowMat(RING_FRAG, u, RING_VERT));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(at).setY(at.y + 0.05);
    const r0 = radius * 0.04;
    this.add(mesh, duration, (k) => {
      u.uR.value = r0 + (radius - r0) * Math.pow(k, 0.4);
      u.uTh.value = th0 * (0.5 + 0.5 * k);
      u.uE.value = intensity * Math.pow(1 - k, 2.2) * Math.min(1, k / 0.04);
    });
  }

  // 一把火花：每颗按速度拉成一道流光，刚迸出来白热、慢慢变成本色，受阻力和重力
  sparks(at: THREE.Vector3, color: THREE.ColorRepresentation, o: SparkOpts): void {
    const n = o.count;
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const p0 = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3);
    const look = new Float32Array(n * 4);
    const v = new THREE.Vector3();
    const [s0, s1] = o.size ?? [0.05, 0.1];
    let maxLife = 0;
    for (let i = 0; i < n; i++) {
      o.vel(v, i);
      vel.set([v.x, v.y, v.z], i * 3);
      const j = o.jitter ?? 0.3;
      p0.set([rand(-j, j), rand(0, j * 0.5), rand(-j, j)], i * 3);
      const life = rand(o.life[0], o.life[1]);
      maxLife = Math.max(maxLife, life);
      look.set([life, rand(s0, s1), Math.random(), 0], i * 4);
    }
    geo.setAttribute('aP0', new THREE.InstancedBufferAttribute(p0, 3));
    geo.setAttribute('aVel', new THREE.InstancedBufferAttribute(vel, 3));
    geo.setAttribute('aLook', new THREE.InstancedBufferAttribute(look, 4));
    geo.instanceCount = n;
    const u = {
      uT: { value: 0 },
      uDrag: { value: Math.max(o.drag ?? 1, 0.01) },
      uGrav: { value: o.gravity ?? 6 },
      uStretch: { value: o.stretch ?? 0.05 },
      uResY: { value: window.innerHeight * Math.min(window.devicePixelRatio || 1, 2) },
      uOrigin: { value: at.clone() },
      uColor: { value: col(color) },
      uHot: { value: col(o.hot ?? '#fffaf0') },
    };
    const mesh = new THREE.Mesh(geo, glowMat(SPARK_FRAG, u, SPARK_VERT));
    this.add(mesh, maxLife, (k) => (u.uT.value = k * maxLife));
  }

  // 往上飘散的一把光点（和牌、初美砸牌时撒的那种）：往上冲、往外散，慢慢落一点
  sparkles(at: THREE.Vector3, color: THREE.ColorRepresentation, count = 40, spread = 4, duration = 1.6): void {
    this.sparks(at, color, {
      count,
      life: [duration * 0.5, duration],
      vel: (v) => {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * spread * 1.4;
        v.set(Math.cos(a) * r, rand(4, 11), Math.sin(a) * r);
      },
      gravity: 4,
      drag: 1.3,
      size: [0.05, 0.11],
      stretch: 0.07,
      jitter: 0.6,
    });
  }

  // 一下子迸开的火星：往上半边四面八方飞，阻力大、落得快
  burst(at: THREE.Vector3, color: THREE.ColorRepresentation, count = 60, speed = 12, duration = 0.9): void {
    this.sparks(at, color, {
      count,
      life: [duration * 0.45, duration],
      vel: (v) => {
        v.set(rand(-1, 1), rand(0.15, 1), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.35, 1));
      },
      gravity: 14,
      drag: 3,
      size: [0.04, 0.08],
      stretch: 0.045,
      jitter: 0.15,
    });
  }

  // 一闪：一下子亮到顶，前一小段很快暗下去、后面拖一点余光；streak 再加一道横着的光痕
  flash(at: THREE.Vector3, color: THREE.ColorRepresentation, size = 8, duration = 0.45, streak = false): void {
    const mat = new THREE.SpriteMaterial({ map: this.glow, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    const sprite = new THREE.Sprite(mat);
    sprite.position.copy(at);
    const group = new THREE.Group();
    group.add(sprite);
    let line: THREE.Sprite | null = null;
    let lineMat: THREE.SpriteMaterial | null = null;
    if (streak) {
      lineMat = mat.clone();
      line = new THREE.Sprite(lineMat);
      line.position.copy(at);
      group.add(line);
    }
    this.add(group, duration, (k) => {
      const env = (0.7 * Math.exp(-k * 7) + 0.3 * Math.exp(-k * 2.5)) * (1 - k);
      sprite.scale.setScalar(size * (0.55 + 0.45 * (1 - Math.exp(-k * 8))) * (1 + 0.25 * k));
      mat.opacity = env;
      if (line && lineMat) {
        line.scale.set(size * 3.4 * (0.7 + 0.3 * k), size * 0.1, 1);
        lineMat.opacity = Math.exp(-k * 6) * (1 - k);
      }
    });
  }

  // 从天上 top 劈到 at 的闪电。先导先一步一步摸下来（暗、梢上亮），摸到地的那一下回击把整条打亮，
  // 再复击两下：主干还是那条、分叉换了，一下比一下弱；最后余辉从白冷成暖色，断成一串珠子散掉。
  // 回击那一下打中的地方炸开光、冲击波和火星，四周亮一下；复击时再亮两下（一共不超过三下闪）。eye 是镜头位置
  bolt(top: THREE.Vector3, at: THREE.Vector3, color: THREE.ColorRepresentation, eye: THREE.Vector3, duration = 0.95): void {
    const L = top.distanceTo(at);
    const seed = Math.floor(Math.random() * 1000);
    const jag = 0.075;
    const main: Strand = {
      pts: Array.from({ length: 97 }, (_, i) => boltPath(top, at, i / 96, seed, jag, 2, 6)),
      t0: 0,
      tScale: 1,
      inten: 1,
      width: 0.15,
      branch: false,
    };
    const strands = (bseed: number, nb: number): Strand[] => {
      const out = [main];
      for (let b = 0; b < nb; b++) {
        const h = bseed + b * 13.7;
        const tb = 0.08 + 0.62 * hash(h);
        const sA = boltPath(top, at, tb, seed, jag, 2, 6);
        const T = boltPath(top, at, tb + 0.05, seed, jag, 2, 6).sub(sA).normalize();
        const len = (0.15 + 0.25 * hash(h + 3)) * L;
        const sB = sA.clone().addScaledVector(deviate(T, h), len);
        const pts = Array.from({ length: 21 }, (_, i) => boltPath(sA, sB, i / 20, h * 7.1, jag * 1.3, 2, 4, 1));
        out.push({ pts, t0: tb, tScale: len / L, inten: 0.55, width: 0.09, branch: true });
        if (hash(h + 9) < 0.5) {
          const ts = 0.15 + 0.5 * hash(h + 11);
          const q0 = pts[Math.round(ts * 20)];
          const Tq = pts[Math.min(20, Math.round(ts * 20) + 2)].clone().sub(q0).normalize();
          const len2 = (0.3 + 0.3 * hash(h + 12)) * len;
          const q1 = q0.clone().addScaledVector(deviate(Tq, h + 21), len2);
          const sub = Array.from({ length: 11 }, (_, i) => boltPath(q0, q1, i / 10, h * 3.3, jag * 1.4, 1.5, 3, 1));
          out.push({ pts: sub, t0: tb + (ts * len) / L, tScale: len2 / L, inten: 0.35, width: 0.06, branch: true });
        }
      }
      return out;
    };
    const base = col(color);
    const white = col('#fffaf0');
    const ember = col('#ff6a3d');
    const shared = {
      uReveal: { value: 0 },
      uIntensity: { value: 0 },
      uBranch: { value: 1 },
      uResidual: { value: 0 },
      uLen: { value: L },
      uSeed: { value: seed },
      uCore: { value: white.clone() },
      uEdge: { value: base.clone() },
    };
    const coreU = { ...shared, uWidth: { value: 1 } };
    const glowU = { ...shared, uWidth: { value: 7 } };
    let geo = boltGeometry(strands(seed * 3.1, 7), eye);
    const core = new THREE.Mesh(geo, glowMat(BOLT_CORE_FRAG, coreU, BOLT_VERT));
    const glow = new THREE.Mesh(geo, glowMat(BOLT_GLOW_FRAG, glowU, BOLT_VERT));
    const group = new THREE.Group();
    group.add(glow, core);
    // 先导的每一步长短不一，像在一顿一顿地往下探
    const STEPS = 9;
    const rev: number[] = [];
    let acc = 0;
    for (let i = 0; i < STEPS; i++) rev.push((acc += 0.35 + 1.3 * Math.random()));
    for (let i = 0; i < STEPS; i++) rev[i] = (rev[i] / acc) * 0.92;
    rev[STEPS - 1] = 0.92;
    const at0 = BOLT_LEADER;
    const strikes = [at0, at0 + 0.13 + 0.04 * Math.random(), at0 + 0.25 + 0.04 * Math.random()];
    const peaks = [1, 0.6, 0.42];
    let struck = 0;
    const leader = base.clone().multiplyScalar(0.55).lerp(col('#b9a6ff'), 0.35);
    this.add(group, duration, (k) => {
      const s = k * duration;
      if (s < at0) {
        const x = (s / at0) * STEPS;
        const i = Math.min(STEPS - 1, Math.floor(x));
        const pulse = Math.exp(-(x - i) * 2.2);
        shared.uReveal.value = rev[i];
        shared.uIntensity.value = 0.22 + 0.55 * pulse;
        shared.uBranch.value = 0.8;
        shared.uEdge.value.copy(leader);
        shared.uCore.value.copy(white).multiplyScalar(0.7);
        glowU.uWidth.value = 4;
        return;
      }
      while (struck < strikes.length && s >= strikes[struck]) {
        // 复击：主干不变，分叉换一套
        if (struck > 0) {
          const next = boltGeometry(strands(seed * 3.1 + struck * 101, 4 - struck), eye);
          geo.dispose();
          geo = next;
          core.geometry = glow.geometry = geo;
        }
        this.strike(at, base, struck);
        struck++;
      }
      const i = struck - 1;
      const since = s - strikes[i];
      const last = struck === strikes.length;
      const env = 0.75 * Math.exp(-since / 0.035) + 0.25 * Math.exp(-since / 0.12);
      const glowing = 0.4 * Math.exp(-since / (last ? 0.45 : 0.25));
      const cool = last ? THREE.MathUtils.clamp((since - 0.05) / 0.35, 0, 1) : 0;
      shared.uReveal.value = 1;
      shared.uIntensity.value = peaks[i] * env * 1.25 + glowing;
      shared.uBranch.value = i === 0 ? 0.25 + 0.75 * Math.exp(-since / 0.09) : 0.15 + 0.6 * Math.exp(-since / 0.05);
      shared.uResidual.value = last ? THREE.MathUtils.clamp((since - 0.08) / (duration - strikes[i] - 0.08), 0, 1) : 0;
      shared.uCore.value.copy(white).lerp(base, cool * 0.7);
      shared.uEdge.value.copy(base).lerp(ember, cool * 0.8);
      glowU.uWidth.value = 4.5 + (i === 0 ? 4 : 2.5) * env;
    });
  }

  // 一小道电弧（宫永照的龙卷风上爬的电、往天上劈的、风散以后的残电）：a 到 b 一道分形折线带几根分叉，
  // 很快摸过去，一闪一闪亮 duration 秒，最后断成一串珠子散掉。不放回击的光、冲击波和火星（要的话自己放）。
  // width 是粗细的倍数，eye 是镜头位置
  arc(a: THREE.Vector3, b: THREE.Vector3, color: THREE.ColorRepresentation, eye: THREE.Vector3, duration = 0.2, width = 1, branches = 2): void {
    const L = a.distanceTo(b);
    if (L < 1e-3) return;
    const seed = Math.floor(Math.random() * 1000);
    const jag = 0.12;
    const strands: Strand[] = [{ pts: Array.from({ length: 41 }, (_, i) => boltPath(a, b, i / 40, seed, jag, 2, 5)), t0: 0, tScale: 1, inten: 1, width: 0.06 * width, branch: false }];
    for (let k = 0; k < branches; k++) {
      const h = seed * 1.7 + k * 13.1;
      const tb = 0.15 + 0.6 * hash(h);
      const sA = boltPath(a, b, tb, seed, jag, 2, 5);
      const T = boltPath(a, b, tb + 0.06, seed, jag, 2, 5).sub(sA).normalize();
      const len = (0.2 + 0.3 * hash(h + 3)) * L;
      const sB = sA.clone().addScaledVector(deviate(T, h), len);
      strands.push({ pts: Array.from({ length: 13 }, (_, i) => boltPath(sA, sB, i / 12, h * 5.3, jag * 1.3, 2, 3, 1)), t0: tb, tScale: len / L, inten: 0.55, width: 0.04 * width, branch: true });
    }
    const geo = boltGeometry(strands, eye);
    const base = col(color);
    const shared = {
      uReveal: { value: 0 },
      uIntensity: { value: 0 },
      uBranch: { value: 1 },
      uResidual: { value: 0 },
      uLen: { value: L },
      uSeed: { value: seed },
      uCore: { value: col('#fbf6ff') },
      uEdge: { value: base },
    };
    const core = new THREE.Mesh(geo, glowMat(BOLT_CORE_FRAG, { ...shared, uWidth: { value: 1 } }, BOLT_VERT));
    const glow = new THREE.Mesh(geo, glowMat(BOLT_GLOW_FRAG, { ...shared, uWidth: { value: 5 } }, BOLT_VERT));
    // 画在龙卷风的风带（renderOrder 7–9）后面才画：电弧在风带前面时不被风带盖住
    glow.renderOrder = 10;
    core.renderOrder = 11;
    const group = new THREE.Group();
    group.add(glow, core);
    // 一闪一闪：第一下最亮，后面两下弱一点
    const flick = [0.3, 0.55 + 0.1 * Math.random(), 0.78 + 0.08 * Math.random()];
    this.add(group, duration, (k) => {
      shared.uReveal.value = Math.min(1, k / 0.18);
      let env = 0;
      for (let i = 0; i < flick.length; i++) {
        const d = k - (i === 0 ? 0.15 : flick[i]);
        if (d >= 0) env = Math.max(env, (i === 0 ? 1 : 0.6) * Math.exp(-d / 0.09));
      }
      shared.uIntensity.value = (k < 0.18 ? 0.5 + 0.5 * (k / 0.18) : env) * 1.3 + 0.1;
      shared.uBranch.value = 0.4 + 0.6 * Math.exp(-k / 0.3);
      shared.uResidual.value = THREE.MathUtils.clamp((k - 0.6) / 0.4, 0, 1);
    });
  }

  // 回击、复击打中地面的那一下
  private strike(at: THREE.Vector3, color: THREE.Color, n: number): void {
    const up = at.clone().setY(at.y + 1);
    if (n === 0) {
      // 打中的光不要太大，那张牌还看得见
      this.flash(up, '#ffffff', 4, 0.3);
      this.flash(up, color, 8, 0.6, true);
      this.ring(at, color, 7, 0.7);
      this.ring(at, '#ffffff', 4, 0.45, 0.8);
      this.burst(at, color, 70, 13, 0.9);
      this.pulse(up.clone().setY(at.y + 2.5), color, 90, 0.12);
    } else {
      this.flash(up, color, n === 1 ? 6 : 5, 0.35);
      this.pulse(up.clone().setY(at.y + 2.5), color, n === 1 ? 50 : 35, 0.08);
    }
  }

  update(dt: number): void {
    // 放着的特效可能在这一帧里又叫出新的特效、新的定时（闪电打中地面、光柱落地），新加的留到下一帧再走
    const timers = this.timers;
    this.timers = [];
    for (const t of timers) {
      t.t -= dt;
      if (t.t > 0) this.timers.push(t);
      else t.fn();
    }
    const n = this.list.length;
    const done = new Set<Effect>();
    for (let i = 0; i < n; i++) {
      const e = this.list[i];
      e.t += dt;
      const k = Math.min(1, e.t / e.duration);
      e.update(k);
      if (k < 1) continue;
      done.add(e);
      this.scene.remove(e.obj);
      const geos = new Set<THREE.BufferGeometry>();
      e.obj.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) geos.add(m.geometry);
        const mat = m.material as THREE.Material | undefined;
        if (mat) this.retire(mat);
      });
      for (const g of geos) g.dispose();
    }
    if (done.size) this.list = this.list.filter((e) => !done.has(e));
    // 灯跟着最亮的那团光
    let best: Pulse | null = null;
    let bestI = 0;
    this.pulses = this.pulses.filter((p) => {
      p.t += dt;
      const i = p.peak * Math.exp(-p.t / p.tau);
      if (i > bestI) {
        best = p;
        bestI = i;
      }
      return i > p.peak * 0.01;
    });
    const b = best as Pulse | null;
    this.light.intensity = bestI;
    if (b) {
      this.light.position.copy(b.pos);
      this.light.color.copy(b.color);
    }
  }
}
