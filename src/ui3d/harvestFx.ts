import * as THREE from 'three';
import { type HarvestTimes, spanT } from '../ui/harvestPlan';

// 涉谷尧深「收获时期」在 3D、2.5D 牌桌里的那一半（分镜见 ui/harvestPlan.ts，葡萄藤、摊牌画在 ui/harvestCut.ts 那一层）：
// - 桌布染成浅浅的荧绿（HarvestTint：桌布材质里加几行，按世界坐标算一圈从她牌河荡开的光）
// - 她牌河里浮出种下的牌，第一张先亮一下，一张张溶进桌面：牌一边往桌面下沉，一边从边上起按噪声一点点碎掉，碎口发绿光，
//   底下的桌面陷下去一个暗涡（荧绿的桌面上看得出是被吞下去的），冒出一串绿色的光点，落下去的地方荡开一圈光（HarvestSeeds）
// - 都喝下去以后她牌河那里一直亮着一摊光，葡萄藤从这里长出来
// 状态全按演出走到第几毫秒算（at），跳过、重放都对得上。

const GREEN = new THREE.Color('#b8ff6a');
const HOLE = new THREE.Color('#0b3812'); // 牌底下往下陷的暗涡

export class HarvestTint {
  private uTint = { value: 0 };
  private uTime = { value: 0 };
  private uOrigin = { value: new THREE.Vector3() };
  private uPulse = { value: new THREE.Vector2(-1, 0) };

  // 给桌布加上「染绿」。接在它原来的 onBeforeCompile 后面（wet 的水面）
  patch<T extends THREE.Material>(m: T): T {
    const prev = m.onBeforeCompile;
    const key = m.customProgramCacheKey();
    m.onBeforeCompile = (sh, r) => {
      prev.call(m, sh, r);
      sh.uniforms.uHvTint = this.uTint;
      sh.uniforms.uHvTime = this.uTime;
      sh.uniforms.uHvO = this.uOrigin;
      sh.uniforms.uHvPulse = this.uPulse;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHvW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvHvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uHvTint;\nuniform float uHvTime;\nuniform vec3 uHvO;\nuniform vec2 uHvPulse;\nvarying vec3 vHvW;')
        .replace(
          '#include <dithering_fragment>',
          /* glsl */ `if (uHvTint > 0.0) {
  // 原来的明暗留着（牌的影子、灯光），颜色换成荧绿：暗处深一点的草绿，亮处发白的嫩绿，慢慢流动的一层光
  float hvL = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
  float hvD = distance(vHvW.xz, uHvO.xz);
  float hvS = 0.5 + 0.5 * sin(vHvW.x * 0.55 + uHvTime * 0.9) * sin(vHvW.z * 0.5 - uHvTime * 0.7 + 1.3);
  vec3 hvG = mix(vec3(0.32, 0.76, 0.32), vec3(0.8, 1.0, 0.52), clamp(hvL * 1.6 + 0.24 + hvS * 0.1 + 0.2 * exp(-hvD * 0.16), 0.0, 1.0));
  // 喝下去的那一圈光：从她的牌河往外荡
  float hvRing = uHvPulse.x > 0.0 ? exp(-pow((hvD - uHvPulse.x) / 1.2, 2.0)) * uHvPulse.y : 0.0;
  hvG += vec3(0.45, 0.7, 0.25) * hvRing;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, hvG, uHvTint);
}
#include <dithering_fragment>`,
        );
    };
    m.customProgramCacheKey = () => `${key}|harvest-tint`;
    return m;
  }

  // tint：染了多少（0 原样）；pulse：那一圈光荡到多远（世界单位，负的是没有）、多亮
  set(tint: number, time: number, origin: THREE.Vector3, pulseR = -1, pulseA = 0): void {
    this.uTint.value = tint;
    this.uTime.value = time;
    this.uOrigin.value.copy(origin);
    this.uPulse.value.set(pulseR, pulseA);
  }

  get on(): boolean {
    return this.uTint.value > 0;
  }
}

// 一点点碎掉的噪声（三维值噪声，两层）
const NOISE = /* glsl */ `
float hvHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float hvNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hvHash(i), hvHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hvHash(i + vec3(0.0, 1.0, 0.0)), hvHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(hvHash(i + vec3(0.0, 0.0, 1.0)), hvHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hvHash(i + vec3(0.0, 1.0, 1.0)), hvHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
`;

interface Dissolve {
  p: { value: number }; // 碎到多少（0 完整，1 全没了）
  glow: { value: number }; // 整张牌发多少绿光
  c: { value: THREE.Vector3 }; // 牌的中心（噪声跟着牌走）
}

// 让材质能一点点碎掉：噪声比 p 小的地方不画，碎口那一圈发绿光
function dissolvable<T extends THREE.MeshStandardMaterial>(m: T, d: Dissolve): T {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uHvP = d.p;
    sh.uniforms.uHvGlow = d.glow;
    sh.uniforms.uHvC = d.c;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHvP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvHvP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE}\nuniform float uHvP;\nuniform float uHvGlow;\nuniform vec3 uHvC;\nvarying vec3 vHvP;`)
      .replace(
        '#include <clipping_planes_fragment>',
        /* glsl */ `#include <clipping_planes_fragment>
vec3 hvQ = vHvP - uHvC;
// 边上先碎，中间最后
float hvN = hvNoise(hvQ * 3.6) * 0.68 + hvNoise(hvQ * 9.5 + 4.0) * 0.17 + 0.15 * (1.0 - clamp(length(hvQ.xz) / 0.85, 0.0, 1.0));
if (hvN < uHvP) discard;
float hvEdge = uHvP > 0.0 ? 1.0 - smoothstep(uHvP, uHvP + 0.07, hvN) : 0.0;`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.62, 1.0, 0.34) * (hvEdge * 2.8 + uHvGlow);');
  };
  m.customProgramCacheKey = () => 'harvest-dissolve';
  return m;
}

// 圆形的软光点（光点、光圈、地上那一摊光共用）
function softTexture(kind: 'dot' | 'ring'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  if (kind === 'dot') {
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.75)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
  } else {
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,0)');
    g.addColorStop(0.72, 'rgba(255,255,255,1)');
    g.addColorStop(0.8, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
  }
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface HarvestSeedSpot {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  face: THREE.BufferGeometry;
}

// 种下的牌长什么样：用牌桌上那套牌的形状、颜色、牌面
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
  sink: number; // 溶进去时往下沉多深
}

const MOTES = 16; // 每张牌冒多少个光点
const MOTE_LIFE = 1.15; // 每个光点飘多久（秒）

interface Seed {
  group: THREE.Group;
  mats: THREE.MeshStandardMaterial[];
  d: Dissolve;
  base: THREE.Vector3;
  ring: THREE.Mesh;
  hole: THREE.Mesh;
  motes: { dx: number; dz: number; v: number; delay: number; sway: number; phase: number }[];
}

export class HarvestSeeds {
  readonly group = new THREE.Group();
  private seeds: Seed[] = [];
  private motes: THREE.Points;
  private motePos: Float32Array;
  private moteCol: Float32Array;
  private pool: THREE.Mesh;
  private textures: THREE.Texture[] = [];
  private ringGeo = new THREE.PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2);
  private holeGeo = new THREE.PlaneGeometry(2.2, 2.2).rotateX(-Math.PI / 2);
  private poolGeo = new THREE.PlaneGeometry(7, 7).rotateX(-Math.PI / 2);

  constructor(
    spots: HarvestSeedSpot[],
    private parts: HarvestTileParts,
    origin: THREE.Vector3,
  ) {
    const dot = softTexture('dot');
    const ring = softTexture('ring');
    this.textures.push(dot, ring);
    let r = 0x9e3779b9;
    const rnd = () => {
      r = (r ^ (r << 13)) >>> 0;
      r = (r ^ (r >>> 17)) >>> 0;
      r = (r ^ (r << 5)) >>> 0;
      return r / 4294967296;
    };
    for (const s of spots) {
      const d: Dissolve = { p: { value: -0.05 }, glow: { value: 0 }, c: { value: s.pos.clone() } };
      const body = dissolvable(new THREE.MeshStandardMaterial({ color: parts.bodyColor, roughness: parts.rough, transparent: true, opacity: 0 }), d);
      const back = dissolvable(new THREE.MeshStandardMaterial({ color: parts.backColor, roughness: parts.rough, transparent: true, opacity: 0 }), d);
      const face = dissolvable(new THREE.MeshStandardMaterial({ map: parts.faceMap, roughness: parts.rough, transparent: true, opacity: 0 }), d);
      const group = new THREE.Group();
      const mb = new THREE.Mesh(parts.body, body);
      mb.position.z = parts.bodyZ;
      const mk = new THREE.Mesh(parts.back, back);
      mk.position.z = parts.backZ;
      const mf = new THREE.Mesh(s.face, face);
      mf.position.z = parts.faceZ;
      group.add(mb, mk, mf);
      group.position.copy(s.pos);
      group.quaternion.copy(s.quat);
      group.visible = false;
      const halo = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ map: ring, color: GREEN, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.position.set(s.pos.x, 0.02, s.pos.z);
      halo.renderOrder = 3;
      halo.visible = false;
      const hole = new THREE.Mesh(this.holeGeo, new THREE.MeshBasicMaterial({ map: dot, color: HOLE, transparent: true, opacity: 0, depthWrite: false }));
      hole.position.set(s.pos.x, 0.012, s.pos.z);
      hole.renderOrder = 2;
      hole.visible = false;
      this.group.add(group, halo, hole);
      const motes = Array.from({ length: MOTES }, () => ({ dx: (rnd() - 0.5) * 0.9, dz: (rnd() - 0.5) * 1.2, v: 1.1 + rnd() * 1.5, delay: rnd() * 0.55, sway: 0.1 + rnd() * 0.25, phase: rnd() * 6.28 }));
      this.seeds.push({ group, mats: [body, back, face], d, base: s.pos.clone(), ring: halo, hole, motes });
    }
    const n = Math.max(1, spots.length * MOTES);
    this.motePos = new Float32Array(n * 3);
    this.moteCol = new Float32Array(n * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.motePos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.moteCol, 3));
    this.motes = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.26, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
    this.motes.frustumCulled = false;
    this.motes.renderOrder = 4;
    // 她牌河那里的一摊光：葡萄藤从这里长出来
    this.pool = new THREE.Mesh(this.poolGeo, new THREE.MeshBasicMaterial({ map: dot, color: GREEN, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.pool.position.set(origin.x, 0.025, origin.z);
    this.pool.renderOrder = 3;
    this.group.add(this.motes, this.pool);
  }

  // 演出走到第 ms 毫秒
  at(ms: number, t: HarvestTimes): void {
    const sec = ms / 1000;
    this.seeds.forEach((s, i) => {
      const sink = t.sinks[i];
      const appear = t.seedsIn < 0 ? 1 : spanT([t.seedsIn + i * 40, t.seedsIn + i * 40 + 380], ms);
      const p = sink ? spanT(sink, ms) : 1;
      const alive = t.seedsIn >= 0 && ms >= t.seedsIn && p < 1;
      s.group.visible = alive;
      if (alive) {
        for (const m of s.mats) m.opacity = appear;
        // 第一张先亮一下（一明一暗两下），溶的时候整张也带一点绿
        const glow = i === 0 ? Math.sin(Math.PI * spanT(t.glow, ms)) * (0.45 + 0.25 * Math.sin(sec * 18)) : 0;
        s.d.glow.value = Math.max(0, glow) + (p > 0 ? 0.25 * (1 - p) : 0);
        // 先慢后快地碎；一边往桌面下沉
        const e = p * p * (3 - 2 * p);
        s.d.p.value = p > 0 ? -0.02 + e * 1.07 : -0.05;
        const y = s.base.y - this.parts.sink * Math.pow(p, 1.6) + (1 - appear) * -0.12;
        s.group.position.set(s.base.x, y, s.base.z);
        s.group.scale.setScalar(0.94 + 0.06 * appear);
        s.d.c.value.copy(s.group.position);
      }
      // 牌底下陷下去一个暗涡：碎得越多越大，吞完了合上
      const hk = sink ? Math.sin(Math.PI * Math.min(1, spanT([sink[0], sink[1] + 250], ms) * 1.1)) : 0;
      s.hole.visible = hk > 0.01;
      if (s.hole.visible) {
        s.hole.scale.setScalar(0.55 + 0.6 * spanT(sink, ms));
        (s.hole.material as THREE.MeshBasicMaterial).opacity = hk * 0.8;
      }
      // 落下去的地方荡开一圈光
      const rp = sink ? spanT([sink[0] + (sink[1] - sink[0]) * 0.55, sink[1] + 450], ms) : 0;
      s.ring.visible = rp > 0 && rp < 1;
      if (s.ring.visible) {
        s.ring.scale.setScalar(0.45 + rp * 1.5);
        (s.ring.material as THREE.MeshBasicMaterial).opacity = Math.sin(Math.PI * Math.min(1, rp * 1.6)) * 0.85 * (1 - rp * 0.5);
      }
      // 光点：从碎口冒出来往上飘
      s.motes.forEach((m, j) => {
        const k = (i * MOTES + j) * 3;
        const from = sink ? sink[0] / 1000 + (sink[1] - sink[0]) / 1000 * m.delay : Infinity;
        const age = sec - from;
        const live = age > 0 && age < MOTE_LIFE;
        const b = live ? Math.sin((Math.PI * age) / MOTE_LIFE) * 0.95 : 0;
        this.motePos[k] = s.base.x + m.dx + Math.sin(m.phase + age * 3) * m.sway;
        this.motePos[k + 1] = live ? 0.25 + m.v * age : -5;
        this.motePos[k + 2] = s.base.z + m.dz + Math.cos(m.phase + age * 2.6) * m.sway;
        this.moteCol[k] = GREEN.r * b;
        this.moteCol[k + 1] = GREEN.g * b;
        this.moteCol[k + 2] = GREEN.b * b;
      });
    });
    this.motes.geometry.attributes.position.needsUpdate = true;
    this.motes.geometry.attributes.color.needsUpdate = true;
    // 地上那摊光：喝下去时亮起来，藤长着的时候一直亮着、慢慢呼吸，摘果子以后淡掉
    const on = t.sinks.length ? spanT(t.swallow, ms) : spanT(t.sprout, ms);
    const off = 1 - spanT([t.pick[0], t.out[1]], ms);
    const a = Math.min(on, off) * (0.62 + 0.12 * Math.sin(sec * 2.2));
    const pm = this.pool.material as THREE.MeshBasicMaterial;
    pm.opacity = a;
    this.pool.visible = a > 0.002;
    this.pool.scale.setScalar(0.7 + 0.3 * on);
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const s of this.seeds) {
      for (const m of s.mats) m.dispose();
      (s.ring.material as THREE.Material).dispose();
      (s.hole.material as THREE.Material).dispose();
    }
    this.motes.geometry.dispose();
    (this.motes.material as THREE.Material).dispose();
    (this.pool.material as THREE.Material).dispose();
    this.ringGeo.dispose();
    this.holeGeo.dispose();
    this.poolGeo.dispose();
    for (const t of this.textures) t.dispose();
  }
}

// 桌布染了多少、那一圈光荡到哪（按演出走到第 ms 毫秒）
export function harvestTintAt(ms: number, t: HarvestTimes): { tint: number; pulseR: number; pulseA: number } {
  const tint = 0.9 * spanT(t.tint, ms) * (1 - spanT([t.out[0] + (t.out[1] - t.out[0]) * 0.2, t.out[1]], ms));
  const k = spanT(t.swallow, ms);
  const pulseR = t.sinks.length && k > 0 && k < 1 ? 0.5 + k * 17 : -1;
  return { tint, pulseR, pulseA: pulseR > 0 ? Math.sin(Math.PI * k) * 0.9 : 0 };
}
