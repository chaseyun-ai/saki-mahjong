import * as THREE from 'three';
import { type HarvestTimes, harvestTileLook, spanT } from '../ui/harvestFullPlan';

// 涉谷尧深「收获时期」在 3D、2.5D 牌桌里的那一半（分镜见 ui/harvestFullPlan.ts，全屏的那一段画在 ui/harvestFull.ts 盖住页面的那一层）：
// - 桌布泛出荧光，亮成一片发白的水色（HarvestTint：桌布材质里加几行）；
//   收场时那一层淡掉，底下的桌布还亮着，再褪回原色
// - 上一局收场的牌桌还没收：她牌河里的牌换成替身（HarvestSeeds），照 harvestTileLook 画——其余的暗下去，第一张亮着；
//   第一张变白、化掉（那道往上的光画在 harvestFull.ts 的那一层上）；其余的一起变成白影，朝她的那一边先往下一栽，
//   整张斜着慢慢沉进桌面（不缩小），贴着水面的那一截淡进水里，水面上留一片青，沉没了才散
// 状态全按演出走到第几毫秒算（at），跳过、重放都对得上。

const LIT = new THREE.Color('#baff8c'); // 第一张亮着的嫩绿
const HALO = new THREE.Color('#24ccd6'); // 白影外面那一圈青

export class HarvestTint {
  private uTint = { value: 0 };
  private uTime = { value: 0 };

  // 给桌布加上「泛光」。接在它原来的 onBeforeCompile 后面（wet 的水面）
  patch<T extends THREE.Material>(m: T): T {
    const prev = m.onBeforeCompile;
    const key = m.customProgramCacheKey();
    m.onBeforeCompile = (sh, r) => {
      prev.call(m, sh, r);
      sh.uniforms.uHvTint = this.uTint;
      sh.uniforms.uHvTime = this.uTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHvW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvHvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uHvTint;\nuniform float uHvTime;\nvarying vec3 vHvW;')
        .replace(
          '#include <dithering_fragment>',
          /* glsl */ `if (uHvTint > 0.0) {
  // 原来的明暗留着（牌的影子、灯光），颜色换成发光的水色：暗处是青的，亮处发白，上面一层慢慢流动的光，桌子中间最亮
  float hvL = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
  float hvS = 0.5 + 0.5 * sin(vHvW.x * 0.55 + uHvTime * 0.9) * sin(vHvW.z * 0.5 - uHvTime * 0.7 + 1.3);
  vec3 hvG = mix(vec3(0.2, 0.66, 0.68), vec3(0.88, 1.0, 0.98), clamp(hvL * 1.7 + 0.3 + hvS * 0.12 + 0.22 * exp(-length(vHvW.xz) * 0.11), 0.0, 1.0));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, hvG, uHvTint);
}
#include <dithering_fragment>`,
        );
    };
    m.customProgramCacheKey = () => `${key}|harvest-tint`;
    return m;
  }

  // tint：亮了多少（0 原样）
  set(tint: number, time: number): void {
    this.uTint.value = tint;
    this.uTime.value = time;
  }

  get on(): boolean {
    return this.uTint.value > 0;
  }
}

// 白影外面那一圈光：一块圆角的软边
function haloTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 128;
  const x = c.getContext('2d')!;
  x.shadowColor = '#fff';
  x.shadowBlur = 16;
  x.fillStyle = '#fff';
  x.beginPath();
  x.roundRect(28, 30, 40, 68, 6);
  x.fill();
  x.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 牌河里的一张牌：现在摆在哪、牌面是哪一张
export interface HarvestSeedSpot {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  face: THREE.BufferGeometry;
}

// 替身长什么样：用牌桌上那套牌的形状、颜色、牌面
export interface HarvestTileParts {
  body: THREE.BufferGeometry;
  back: THREE.BufferGeometry;
  bodyZ: number;
  backZ: number;
  faceZ: number;
  bodyColor: THREE.ColorRepresentation;
  backColor: THREE.ColorRepresentation;
  faceMap: THREE.Texture | null;
  rough: number;
  w: number; // 牌多宽、多高、多厚
  h: number;
  thick: number;
}

// 沉下去的牌：水面（桌面）在哪、贴着水面多高的一截淡进水里、水面的起伏走到哪
interface SinkUniforms {
  surf: { value: number };
  soft: { value: number };
  time: { value: number };
}

// 替身的材质：还露在水面上的照常画；贴着水面的那一截染上水色、淡进水里（水面带一点起伏），不是被桌面一刀切掉。
// 水面底下的本来就被桌布挡住
function sinkPatch(m: THREE.MeshStandardMaterial, u: SinkUniforms): THREE.MeshStandardMaterial {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uHvSurf = u.surf;
    sh.uniforms.uHvSoft = u.soft;
    sh.uniforms.uHvWave = u.time;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHvP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvHvP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uHvSurf;\nuniform float uHvSoft;\nuniform float uHvWave;\nvarying vec3 vHvP;')
      .replace(
        '#include <dithering_fragment>',
        /* glsl */ `if (uHvSoft > 0.0) {
  float hvY = vHvP.y - uHvSurf - 0.035 * sin(vHvP.x * 6.3 + uHvWave * 5.2) * sin(vHvP.z * 5.1 - uHvWave * 4.1);
  float hvK = clamp(hvY / uHvSoft, 0.0, 1.0);
  gl_FragColor.rgb = mix(vec3(0.74, 1.0, 0.97), gl_FragColor.rgb, 0.25 + 0.75 * hvK);
  gl_FragColor.a *= hvK * hvK * (3.0 - 2.0 * hvK);
}
#include <dithering_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'harvest-sink';
  return m;
}

interface Seed {
  group: THREE.Group;
  body: THREE.Mesh;
  mats: { m: THREE.MeshStandardMaterial; base: THREE.Color }[];
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  halo: THREE.Mesh;
  u: SinkUniforms;
}

const TILT = 0.3; // 沉的时候朝她那边栽下去多少（弧度）
const smooth = (k: number): number => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};

export class HarvestSeeds {
  readonly group = new THREE.Group();
  private seeds: Seed[] = [];
  private haloMap = haloTexture();
  private haloGeo: THREE.PlaneGeometry;
  private on = false;
  private axis: THREE.Vector3; // 绕着它栽下去：朝她的那一边往下
  private depth: number; // 整张没进桌面要往下走多少
  private tiltQ = new THREE.Quaternion();

  // toward：她坐在哪一边（从牌桌中间朝她的方向，水平的）——牌的底边朝着她，沉的时候这一边先下去
  constructor(
    spots: HarvestSeedSpot[],
    private parts: HarvestTileParts,
    private toward: THREE.Vector3,
  ) {
    this.axis = new THREE.Vector3(0, 1, 0).cross(toward).normalize();
    this.depth = parts.thick + (parts.h / 2) * Math.sin(TILT) + 0.08;
    // 那一圈光平铺在牌底下，比牌大一圈（贴图里牌占中间 40×68）
    this.haloGeo = new THREE.PlaneGeometry((parts.w * 96) / 40, (parts.h * 128) / 68);
    for (const s of spots) {
      const u: SinkUniforms = { surf: { value: s.pos.y - parts.thick / 2 }, soft: { value: 0 }, time: { value: 0 } };
      const mats = [
        new THREE.MeshStandardMaterial({ color: parts.bodyColor, roughness: parts.rough, transparent: true }),
        new THREE.MeshStandardMaterial({ color: parts.backColor, roughness: parts.rough, transparent: true }),
        new THREE.MeshStandardMaterial({ map: parts.faceMap, roughness: parts.rough, transparent: true }),
      ].map((m) => sinkPatch(m, u));
      const group = new THREE.Group();
      const mb = new THREE.Mesh(parts.body, mats[0]);
      mb.position.z = parts.bodyZ;
      mb.castShadow = true;
      mb.receiveShadow = true;
      const mk = new THREE.Mesh(parts.back, mats[1]);
      mk.position.z = parts.backZ;
      const mf = new THREE.Mesh(s.face, mats[2]);
      mf.position.z = parts.faceZ;
      // 比水面上那片光晚画：牌淡进水里的那一截底下透出那片青
      for (const m of [mb, mk, mf]) m.renderOrder = 3;
      group.add(mb, mk, mf);
      group.position.copy(s.pos);
      group.quaternion.copy(s.quat);
      group.visible = false;
      const halo = new THREE.Mesh(this.haloGeo, new THREE.MeshBasicMaterial({ map: this.haloMap, color: HALO, transparent: true, opacity: 0, depthWrite: false }));
      // 和牌朝一个方向，贴着桌面（牌沉下去了它还留在水面上：水亮，这片青深一点，像牌压在水里的影子）
      halo.quaternion.copy(s.quat);
      halo.position.set(s.pos.x, s.pos.y - parts.thick / 2 + 0.012, s.pos.z);
      halo.renderOrder = 2;
      halo.visible = false;
      this.group.add(group, halo);
      this.seeds.push({ group, body: mb, mats: mats.map((m) => ({ m, base: m.color.clone() })), pos: s.pos.clone(), quat: s.quat.clone(), halo, u });
    }
  }

  // 已经换成替身了：牌桌上原来那几张不画
  get taken(): boolean {
    return this.on;
  }

  // 演出走到第 ms 毫秒
  at(ms: number, t: HarvestTimes): void {
    this.on = ms >= t.dim[0];
    this.seeds.forEach((s, i) => {
      const k = harvestTileLook(t, i, ms);
      const alive = this.on && k.alpha > 0.002;
      s.group.visible = alive;
      s.halo.visible = alive && k.halo > 0.01;
      if (!alive) return;
      const dim = 1 - 0.8 * k.dark;
      for (const { m, base } of s.mats) {
        m.color.copy(base).multiplyScalar(dim);
        m.emissive.setRGB(k.white * 1.05 + LIT.r * k.lit * 0.5, k.white * 1.05 + LIT.g * k.lit * 0.5, k.white * 1.05 + LIT.b * k.lit * 0.5);
        m.opacity = k.alpha;
      }
      // 不缩小：朝她的那一边先往下一栽，整张斜着慢慢沉进桌面，顺着往她那边滑一点点
      const tilt = TILT * smooth(k.sink / 0.3);
      const slip = this.parts.h * 0.07 * k.sink;
      s.group.quaternion.copy(this.tiltQ.setFromAxisAngle(this.axis, tilt)).multiply(s.quat);
      s.group.position.set(s.pos.x + this.toward.x * slip, s.pos.y - this.depth * k.sink, s.pos.z + this.toward.z * slip);
      s.u.soft.value = 0.3 * smooth(k.sink / 0.1);
      s.u.time.value = ms / 1000 + i * 0.7;
      s.body.castShadow = k.alpha > 0.6 && k.white < 0.5;
      // 水面上那片青：牌越沉越深，它跟着淡一点
      if (s.halo.visible) (s.halo.material as THREE.MeshBasicMaterial).opacity = k.halo * (0.9 - 0.3 * k.sink);
    });
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const s of this.seeds) {
      for (const { m } of s.mats) m.dispose();
      (s.halo.material as THREE.Material).dispose();
    }
    this.haloGeo.dispose();
    this.haloMap.dispose();
  }
}

// 桌布亮了多少（按演出走到第 ms 毫秒）：开头亮起来，收场的后一半褪掉
export function harvestTintAt(ms: number, t: HarvestTimes): number {
  return 0.92 * spanT(t.tint, ms) * (1 - spanT([t.out[0] + (t.out[1] - t.out[0]) * 0.5, t.out[1]], ms));
}
