import * as THREE from 'three';

// 大星淡的高维领域：黑暗从牌桌脚下涨上来，像一个黑色的球把人和牌桌包在里面，球外面的场地一点都看不到。
// 做法：一个球心深埋在牌桌正下方地底下的大球慢慢变大（露出地面的是它的顶，所以那条边是往上涨的），场地（venue.ts）和无边地面的材质里各加几行：落在球里的地方画成黑的。
// 牌桌、牌、人物的材质不加，所以它们照常亮着。地上先是一摊黑从桌脚下漫开，漫到墙根再顺着墙往上涨，最后头顶也合上。
// 涨满以后场地整个不画（比平时还少几次绘制），背景、雾都是黑的；一局结束时退回地底下。
// 不加网格、不加后期：只多一个 varying 和每个像素一次 length、几次 sin。

// 都按米算（牌桌的 dim.scale 是一米多少个世界单位）
export const VOID = {
  depth: 6, // 球心在地面以下多深：越深，涨上来的那条边越平（牌桌正下方最高，越远越低，像一个很大的球的顶）
  speed: 0.45, // 黑暗每秒涨多高：眼前这一圈（地面、身后的墙和家具）慢慢涨，三四秒涨完
  surgeAt: 3, // 这么多秒以后越涨越快：远处的看台、大厅再过两三秒也吞完
  surge: 0.1, // 快多少（乘超出秒数的三次方）
  soft: 0.34, // 边缘从全黑到原样有多宽
  wobble: 0.13, // 边缘起伏多大
  wave: 0.8, // 起伏的波长
  ebb: 6, // 退回去时每秒落多少
  ebbFrom: 5, // 退的时候从多高开始落（涨满时高得多，从那里落要等很久才看得到；这么高已经盖住眼前看得见的全部）
  skyFrom: 0.9, // 涨到这么高，背景和雾开始变黑
  skyTo: 2.4, // 到这么高全黑
  dim: 0.14, // 涨满以后牌桌上的灯暗多少
};

// 涨了 t 秒时黑暗在牌桌正下方有多高（米，从地面量）
export function voidLevel(t: number): number {
  return VOID.speed * t + VOID.surge * Math.max(0, t - VOID.surgeAt) ** 3;
}

const VERT_DECL = /* glsl */ `
varying vec3 vVoidW;
`;
const VERT_BODY = /* glsl */ `
vVoidW = (modelMatrix * vec4(transformed, 1.0)).xyz;
`;
const FRAG_DECL = /* glsl */ `
uniform vec4 uVoid; // 球心、半径（半径 0 是没开）
uniform vec4 uVoidK; // 边缘多宽、时间、起伏多大、起伏的频率
varying vec3 vVoidW;
`;
const FRAG_BODY = /* glsl */ `
if (uVoid.w > 0.0) {
  // 边缘的起伏：几道互相带着扭的波（不看高度，所以是一条条往上舔的黑舌头），跟着时间慢慢变
  vec3 voidP = vVoidW * uVoidK.w;
  float voidT = uVoidK.y;
  float voidN = sin(voidP.x + 1.7 * sin(voidP.z * 0.6 + voidT * 0.5) + voidT * 0.9) * cos(voidP.z * 0.8 + 1.3 * sin(voidP.x * 0.7 - voidT * 0.4))
    + 0.45 * sin(voidP.x * 2.3 - voidP.z * 1.1 + voidT * 1.6) * sin(voidP.z * 2.6 + voidP.x * 0.7 - voidT * 1.2);
  float voidK = smoothstep(uVoid.w - uVoidK.x, uVoid.w, distance(vVoidW, uVoid.xyz) + voidN * uVoidK.z);
  // 球里全黑；边缘那一条带一点很暗的紫
  gl_FragColor.rgb = gl_FragColor.rgb * voidK + vec3(0.07, 0.025, 0.16) * (voidK * (1.0 - voidK));
}
`;

export class VoidDark {
  private uVoid = { value: new THREE.Vector4(0, 0, 0, 0) };
  private uVoidK = { value: new THREE.Vector4(1, 0, 0, 1) };
  private scale = 1;
  private reach = 10;
  private on = false;
  private t = 0; // 涨了多久
  private h = -1; // 现在涨到多高（米，牌桌正下方从地面量）；负的是没有
  private clock = 0;

  // 给材质加上「落在球里就画黑」。在材质第一次编译之前调；接在它原来的 onBeforeCompile 后面
  patch<T extends THREE.Material>(m: T): T {
    const prev = m.onBeforeCompile;
    const key = m.customProgramCacheKey();
    m.onBeforeCompile = (sh, r) => {
      prev.call(m, sh, r);
      sh.uniforms.uVoid = this.uVoid;
      sh.uniforms.uVoidK = this.uVoidK;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>${VERT_DECL}`).replace('#include <project_vertex>', `#include <project_vertex>${VERT_BODY}`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>${FRAG_DECL}`).replace('#include <dithering_fragment>', `${FRAG_BODY}#include <dithering_fragment>`);
    };
    m.customProgramCacheKey = () => `${key}|void-dark`;
    return m;
  }

  // 牌桌摆好以后：一米多少个世界单位、地面多高、最远要吞到多远（世界单位，从桌子中心量）
  place(scale: number, floorY: number, far: number): void {
    this.scale = scale;
    this.uVoid.value.set(0, floorY - VOID.depth * scale, 0, 0);
    this.uVoidK.value.set(VOID.soft * scale, this.clock, VOID.wobble * scale, (Math.PI * 2) / (VOID.wave * scale));
    // 最远、最高的地方离球心多远：涨到那里才算满
    this.reach = Math.hypot(far / scale, far / scale + VOID.depth) - VOID.depth + VOID.soft + VOID.wobble * 2;
    this.push();
  }

  // 按下的那一下：从地底下开始涨
  rise(): void {
    this.on = true;
    this.t = 0;
    this.h = 0;
    this.push();
  }

  // 开着没有。不经过 rise 直接开（中途重画、换视角重建牌桌）就直接是涨满的；关掉是退回地底下
  set(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    if (on) {
      this.h = this.reach;
      this.t = 1e3;
    } else this.h = Math.min(this.h, VOID.ebbFrom);
    this.push();
  }

  // 一局结束：马上收掉（不等它退）
  clear(): void {
    this.on = false;
    this.h = -1;
    this.push();
  }

  update(dt: number): void {
    if (!this.active) return;
    this.clock += dt;
    if (this.on) {
      if (this.h < this.reach) {
        this.t += dt;
        this.h = Math.min(this.reach, voidLevel(this.t));
      }
    } else {
      this.h -= VOID.ebb * dt;
      if (this.h <= -(VOID.soft + VOID.wobble * 2)) this.h = -1;
    }
    this.push();
  }

  private push(): void {
    this.uVoid.value.w = this.h < 0 ? 0 : (VOID.depth + this.h) * this.scale;
    this.uVoidK.value.y = this.clock;
  }

  // 有没有在起作用（没有的话什么都不用管）
  get active(): boolean {
    return this.on || this.h >= 0;
  }

  // 涨满了：球外面什么都看不到，场地可以整个不画
  get full(): boolean {
    return this.on && this.h >= this.reach;
  }

  // 背景、雾黑了多少（0 原样，1 全黑）
  get sky(): number {
    return THREE.MathUtils.smoothstep(this.h, VOID.skyFrom, VOID.skyTo);
  }

  // 牌桌上的灯剩多少（1 原样）
  get light(): number {
    return 1 - VOID.dim * this.sky;
  }

  // 现在涨到多高（米；没有是负的）
  get level(): number {
    return this.h;
  }
}
