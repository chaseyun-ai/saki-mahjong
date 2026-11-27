import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { buildHand, handUrl, loadHand } from './awaiCutIn';
import { FINGER_BASES, HandPose, thumbBones } from './slamHand';

// 自摸拍牌换成手模：用出牌时那只手（public/models/hand-awai.glb，素材导入换了手模就用换上的），不再用胶囊拼的手。
// 几套动作（slamSlap.ts、slamEdge.ts、slamFlick.ts）照旧按 slamHand.ts 的「手里坐标」和手型（HandPose）算，
// 这里把手模摆进那个坐标里，再把手型换成手模骨头的转角：
// - 摆法：手模的中指根对到 slamHand 的中指根，中指一样长（手模比例和原来的手差不多，四根手指的根、长短都对得上）。
// - 四根手指：每一节照 slamHand 算出来的方向弯、张开（和原来的手一模一样的角度）。
// - 大拇指：手模的大拇指多一节掌骨、长一些，见 solveThumb（三个关节一起凑，只往手心弯，不折过头）。
//   竹井久的牌放在指甲盖上：放在手模自己的指甲盖上（nail），不是原来那只手的。
// - 袖子：和出牌的手一样，淡的大袖口换成一截细的白袖子，一直伸到画面外面。手不投影子（和原来一样）。
//
// 手模的坐标：手臂沿 +X，手背朝 +Y，拇指朝 -Z，手腕在原点，单位是米（见 awaiCutIn.ts）。
// slamHand 的手里坐标：原点在手掌中心，手指朝 +y，手背朝 +z，拇指在 -x，单位是手模型的牌宽。
// 两个对起来：手模的 X → y，Y → z，Z → x。

const FINGERS = ['Index', 'Middle', 'Ring', 'Little'] as const;
// 中指在 slamHand 里多长（牌宽），手模按这个放大
const MIDDLE_LEN = 2.72;
// 手模最后一节骨头的根到指尖：比上一节长这么多（手模的骨头只到最后一个关节，指尖要自己补）
const TIP_EXT = 1.07;
const THUMB_TIP_EXT = 0.75;
// 袖子：从手腕后面多远开始、多长、多粗（米，和出牌的手一样）
const SLEEVE_FROM = -0.045;
const SLEEVE_LEN = 0.6;
const SLEEVE_R = 0.036;
// 手模大拇指最后一节，指甲在绑定姿势下朝哪（手模坐标；照贴图上指甲那块颜色量出来的）
const THUMB_NAIL_REST = new THREE.Vector3(-0.41, 0.57, -0.71).normalize();
// 指甲盖正中间：在最后一节从根往指尖多远（占这一节到指尖的几成）、高出骨头多少（米）。照网格量的
const THUMB_NAIL_T = 0.62;
const THUMB_NAIL_H = 0.0053;

// 手模的 X、Y、Z 在 slamHand 手里坐标里是哪个方向
const AXES = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0));
const AXES_Q = new THREE.Quaternion().setFromRotationMatrix(AXES);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

// 骨头在绑定姿势下相对手腕（Hand 那根骨头）的位置（手模坐标，米）
function restAt(bones: Record<string, THREE.Bone>, name: string): THREE.Vector3 {
  const p = new THREE.Vector3();
  let b: THREE.Object3D | null = bones[name];
  while (b && b !== bones.Hand) {
    p.add(b.position);
    b = b.parent;
  }
  return p;
}

// 手模和 slamHand 手里坐标怎么对：手模放大多少、挪多少，大拇指几节的长短和朝向
export interface ModelFit {
  scale: number; // 1 米是手里坐标的多少
  offset: THREE.Vector3; // 手腕（手模原点）在手里坐标的哪
  thumb: { at: THREE.Vector3[]; len: number[]; dir: THREE.Vector3[] }; // 手模坐标：Thumb1、2、3 的根，三节多长（最后一节到指尖），绑定姿势下朝哪
  // 四根手指头两节在绑定姿势下的朝向（手模的手指本来就有一点弯、一点张开；最后一节和第二节一个方向）。摆手型时先扣掉
  fingers: THREE.Quaternion[][];
}

// 一节手指往手心弯 curl、往拇指那边张开 spread 时的朝向（手模坐标：绕 Y 张开、绕 Z 弯）
const aim = (spread: number, curl: number) => new THREE.Quaternion().setFromAxisAngle(Y, spread).multiply(new THREE.Quaternion().setFromAxisAngle(Z, -curl));

export function fitModel(bones: Record<string, THREE.Bone>): ModelFit {
  const m1 = restAt(bones, 'Middle1');
  const m2 = restAt(bones, 'Middle2');
  const m3 = restAt(bones, 'Middle3');
  const len = m1.distanceTo(m2) + m2.distanceTo(m3) * (1 + TIP_EXT);
  const scale = MIDDLE_LEN / len;
  const offset = FINGER_BASES[1].clone().sub(m1.clone().applyMatrix4(AXES).multiplyScalar(scale));
  const at = ['Thumb1', 'Thumb2', 'Thumb3'].map((n) => restAt(bones, n));
  const d3 = at[2].clone().sub(at[1]);
  const tip = at[2].clone().addScaledVector(d3, THUMB_TIP_EXT);
  const ends = [at[1], at[2], tip];
  // 绑定姿势下的朝向：照骨头的方向量出张开、弯了多少
  const fingers = FINGERS.map((f) => {
    const b = [1, 2, 3].map((k) => restAt(bones, `${f}${k}`));
    return [0, 1].map((i) => {
      const d = b[i + 1].clone().sub(b[i]).normalize();
      return aim(Math.atan2(-d.z, d.x), Math.atan2(-d.y, Math.hypot(d.x, d.z)));
    });
  });
  return {
    scale,
    offset,
    fingers,
    thumb: {
      at,
      len: at.map((a, i) => a.distanceTo(ends[i])),
      dir: at.map((a, i) => ends[i].clone().sub(a).normalize()),
    },
  };
}

// 手里坐标 ↔ 手模坐标
const toModel = (fit: ModelFit, p: THREE.Vector3) => p.clone().sub(fit.offset).multiplyScalar(1 / fit.scale).applyQuaternion(AXES_Q.clone().invert());
const dirToModel = (d: THREE.Vector3) => d.clone().applyQuaternion(AXES_Q.clone().invert()).normalize();

// 照 slamHand 的手型摆手模的骨头
export function poseModel(bones: Record<string, THREE.Bone>, fit: ModelFit, pose: HandPose): void {
  bones.Hand.quaternion.identity();
  // 四根手指：slamHand 里每一节是先绕 x（手里坐标）往手心弯、再绕 z 张开；换到手模就是绕 Z 弯、绕 Y 张开。
  // 每一节要朝的方向照 slamHand 算，扣掉手模这一节本来的朝向，再换成相对上一节的转角
  FINGERS.forEach((f, i) => {
    const [c0, c1, c2] = pose.curl[i];
    const sp = pose.spread[i];
    const [r1, r2] = fit.fingers[i];
    const w1 = aim(sp, c0).multiply(r1.clone().invert());
    const w2 = aim(sp, c0 + c1).multiply(r2.clone().invert());
    const w3 = aim(sp, c0 + c1 + c2).multiply(r2.clone().invert());
    bones[`${f}1`].quaternion.copy(w1);
    bones[`${f}2`].quaternion.copy(w1.clone().invert().multiply(w2));
    bones[`${f}3`].quaternion.copy(w2.clone().invert().multiply(w3));
  });
  // 大拇指：见 solveThumb
  const [q1, q2, q3] = solveThumb(fit, pose);
  bones.Thumb1.quaternion.copy(q1);
  bones.Thumb2.quaternion.copy(q2);
  bones.Thumb3.quaternion.copy(q3);
}

// 大拇指：手模的拇指比原来的长一截（多一节掌骨）。原来硬把指尖、指甲都对死在原来的位置上，中间那个关节得往回折一百来度，
// 看着像拇指根折断了（竹井久握拳托牌、弹牌时最明显）。现在三个关节一起凑：
// - 掌骨（Thumb1）可以往各个方向转，但不太拧；后两个关节只像真的拇指那样往手心弯（铰链），弯多少有上限。
// - 每一节尽量朝原来那一节的方向，指尖尽量靠近原来的指尖，指甲大致朝原来的方向；凑不齐就各让一点（拇指长，指尖会远一点）。
// 用几步最小二乘凑出来；每次从同一个起点算，同一个手型摆出来一样，动起来也连贯。
const THUMB_W_TIP = 0.6; // 指尖差多少（牌宽）
const THUMB_W_DIR = [0.3, 0.6, 0.6]; // 每一节朝的方向差多少
const THUMB_W_NAIL = 0.5; // 指甲朝向差多少
const THUMB_W_LIMIT = 4; // 关节弯过头
const THUMB_W_REST = 0.08; // 掌骨别转太多
const THUMB_BEND = [
  [-0.1, 1.15],
  [-0.2, 1.4],
]; // 后两个关节能弯多少（弧度，正的往手心）
const THUMB_TWIST = 0.45; // 掌骨最多拧多少

function solveThumb(fit: ModelFit, pose: HandPose): THREE.Quaternion[] {
  const { at, len, dir } = fit.thumb;
  const s = fit.scale;
  const tipWant = toModel(fit, thumbBones(pose)[2].to);
  const dirWant = pose.thumb.map(dirToModel);
  const nailWant = dirToModel(pose.nail);
  const seg1 = at[1].clone().sub(at[0]);
  const seg2 = at[2].clone().sub(at[1]);
  // 往手心弯的铰链轴：绕它正着转，骨头往指甲的反方向倒
  const hinge = [1, 2].map((i) => new THREE.Vector3().crossVectors(THUMB_NAIL_REST, dir[i]).normalize());
  const q1 = new THREE.Quaternion();
  const q2 = new THREE.Quaternion();
  const q3 = new THREE.Quaternion();
  const r = new THREE.Vector3();
  const rot = (x: number[]) => {
    r.set(x[0], x[1], x[2]);
    const a = r.length();
    if (a < 1e-9) q1.identity();
    else q1.setFromAxisAngle(r.divideScalar(a), a);
    q2.setFromAxisAngle(hinge[0], x[3]);
    q3.setFromAxisAngle(hinge[1], x[4]);
  };
  const w2 = new THREE.Quaternion();
  const w3 = new THREE.Quaternion();
  const res = (x: number[]): number[] => {
    rot(x);
    w2.copy(q1).multiply(q2);
    w3.copy(w2).multiply(q3);
    const tip = at[0].clone().add(seg1.clone().applyQuaternion(q1)).add(seg2.clone().applyQuaternion(w2)).addScaledVector(dir[2].clone().applyQuaternion(w3), len[2]);
    const nail = THUMB_NAIL_REST.clone().applyQuaternion(w3);
    const dirs = [q1, w2, w3].map((q, i) => dir[i].clone().applyQuaternion(q).sub(dirWant[i]).multiplyScalar(THUMB_W_DIR[i]).toArray());
    const twist = x[0] * dir[0].x + x[1] * dir[0].y + x[2] * dir[0].z;
    const over = (v: number, lo: number, hi: number) => Math.max(0, lo - v, v - hi);
    return [
      ...tip.sub(tipWant).multiplyScalar(s * THUMB_W_TIP).toArray(),
      ...nail.sub(nailWant).multiplyScalar(THUMB_W_NAIL).toArray(),
      ...dirs.flat(),
      over(x[3], THUMB_BEND[0][0], THUMB_BEND[0][1]) * THUMB_W_LIMIT,
      over(x[4], THUMB_BEND[1][0], THUMB_BEND[1][1]) * THUMB_W_LIMIT,
      over(twist, -THUMB_TWIST, THUMB_TWIST) * THUMB_W_LIMIT,
      x[0] * THUMB_W_REST,
      x[1] * THUMB_W_REST,
      x[2] * THUMB_W_REST,
    ];
  };
  // Levenberg–Marquardt，五个数：掌骨的转轴×角度、后两个关节弯多少
  let x = [0, 0, 0, 0.35, 0.35];
  let f = res(x);
  let cost = f.reduce((a, v) => a + v * v, 0);
  let lambda = 1e-2;
  for (let it = 0; it < 40; it++) {
    const J = x.map((_, k) => {
      const y = x.slice();
      y[k] += 1e-5;
      return res(y).map((v, i) => (v - f[i]) / 1e-5);
    });
    const A = x.map((_, i) => x.map((_, j) => J[i].reduce((a, v, m) => a + v * J[j][m], 0)));
    const g = x.map((_, i) => J[i].reduce((a, v, m) => a + v * f[m], 0));
    let moved = false;
    for (let tries = 0; tries < 6 && !moved; tries++) {
      const M = A.map((row, i) => row.map((v, j) => v + (i === j ? lambda * (1 + A[i][i]) : 0)));
      const step = solve(M, g.map((v) => -v));
      const y = x.map((v, i) => v + step[i]);
      const fy = res(y);
      const cy = fy.reduce((a, v) => a + v * v, 0);
      if (cy < cost) {
        x = y;
        f = fy;
        cost = cy;
        lambda = Math.max(1e-6, lambda / 3);
        moved = true;
      } else lambda *= 4;
    }
    if (!moved) break;
  }
  rot(x);
  return [q1.clone(), q2.clone(), q3.clone()];
}

// 大拇指摆成 pose 时指甲盖正中间在手里坐标的哪、指甲朝哪
export function modelNail(fit: ModelFit, pose: HandPose): { at: THREE.Vector3; up: THREE.Vector3 } {
  const [q1, q2, q3] = solveThumb(fit, pose);
  const { at, len, dir } = fit.thumb;
  const w2 = q1.clone().multiply(q2);
  const w3 = w2.clone().multiply(q3);
  const up = THUMB_NAIL_REST.clone().applyQuaternion(w3);
  const p = at[0]
    .clone()
    .add(at[1].clone().sub(at[0]).applyQuaternion(q1))
    .add(at[2].clone().sub(at[1]).applyQuaternion(w2))
    .addScaledVector(dir[2].clone().applyQuaternion(w3), len[2] * THUMB_NAIL_T)
    .addScaledVector(up, THUMB_NAIL_H);
  return { at: p.applyMatrix4(AXES).multiplyScalar(fit.scale).add(fit.offset), up: up.applyQuaternion(AXES_Q) };
}

// 小方程组（高斯消元）
function solve(M: number[][], b: number[]): number[] {
  const n = b.length;
  const a = M.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    const d = a[c][c] || 1e-12;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const k = a[r][c] / d;
      for (let j = c; j <= n; j++) a[r][j] -= k * a[c][j];
    }
  }
  return a.map((row, i) => row[n] / (row[i] || 1e-12));
}

// 手模上各指尖现在在手里坐标的哪（测试、调试用；要先 updateMatrixWorld）
export function modelTips(bones: Record<string, THREE.Bone>, root: THREE.Object3D): Record<string, THREE.Vector3> {
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const out: Record<string, THREE.Vector3> = {};
  for (const f of [...FINGERS, 'Thumb']) {
    const b3 = bones[`${f}3`];
    const ext = b3.position.clone().multiplyScalar(f === 'Thumb' ? THUMB_TIP_EXT : TIP_EXT);
    out[f] = b3.localToWorld(ext).applyMatrix4(inv);
  }
  return out;
}

// ---------- 读手模 ----------

let source: Promise<THREE.Group | null> | null = null;
let sourceFor = '';
let loaded: THREE.Group | null = null;

// 先把手模读好（开局就调），自摸时直接用；没读好（或者读不出来）就还是用原来的手
export function preloadSlamModel(): Promise<THREE.Group | null> {
  const url = handUrl();
  if (!source || sourceFor !== url) {
    sourceFor = url;
    loaded = null;
    source = loadHand(url)
      .then((g) => {
        if (sourceFor === url) loaded = g;
        return g;
      })
      .catch(() => null);
  }
  return source;
}

// 读好的手模（换了手模、还没读好的算没有）
export function slamModel(): THREE.Group | null {
  return loaded && sourceFor === handUrl() ? loaded : null;
}

// 一只自摸用的手：group 在 slamHand 的手里坐标里（和 buildArm 那只一样用：摆位置、朝向、放大），pose 摆手型
export class ModelArm {
  readonly group = new THREE.Group();
  private bones: Record<string, THREE.Bone>;
  private fit: ModelFit;
  private last: HandPose | null = null;
  private mats: THREE.Material[] = [];
  private geos: THREE.BufferGeometry[] = [];

  constructor(src: THREE.Group) {
    const copy = cloneSkinned(src) as THREE.Group;
    // 淡的大袖口从上面看会挡住一大片，还露出切口：藏起来（连描边），换成一截细的袖子
    const sleeves = new Set<THREE.BufferGeometry>();
    copy.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.material as THREE.Material).name === 'sleeve') sleeves.add(m.geometry);
    });
    const rig = buildHand(copy, 1);
    let gradient: THREE.Texture | null = null;
    copy.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = false;
      this.mats.push(m.material as THREE.Material);
      if (sleeves.has(m.geometry)) m.visible = false;
      else if (!o.userData.outline) gradient ??= (m.material as THREE.MeshToonMaterial).gradientMap ?? null;
    });
    const geo = new THREE.CylinderGeometry(SLEEVE_R, SLEEVE_R * 1.25, 1, 20, 1, true);
    geo.rotateZ(Math.PI / 2);
    geo.translate(-0.5, 0.002, 0);
    this.geos.push(geo);
    const cloth = new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: gradient, side: THREE.DoubleSide });
    const line = new THREE.MeshBasicMaterial({ color: '#3b4a78', side: THREE.BackSide });
    this.mats.push(cloth, line);
    const sleeve = new THREE.Group();
    const outline = new THREE.Mesh(geo, line);
    outline.scale.set(1, 1.08, 1.08);
    sleeve.add(new THREE.Mesh(geo, cloth), outline);
    sleeve.position.x = SLEEVE_FROM;
    sleeve.scale.x = SLEEVE_LEN;
    copy.add(sleeve);
    this.bones = rig.bones;
    const need = ['Hand', 'Thumb1', 'Thumb2', 'Thumb3', ...FINGERS.flatMap((f) => [1, 2, 3].map((k) => `${f}${k}`))];
    if (need.some((n) => !rig.bones[n])) throw new Error('手模的骨头对不上');
    this.fit = fitModel(rig.bones);
    // 摆进手里坐标：转轴、放大、手腕挪到该在的地方
    rig.root.quaternion.copy(AXES_Q);
    rig.root.scale.setScalar(this.fit.scale);
    rig.root.position.copy(this.fit.offset);
    this.group.add(rig.root);
  }

  pose(p: HandPose): void {
    if (p === this.last) return;
    this.last = p;
    poseModel(this.bones, this.fit, p);
  }

  // 手型 p 时大拇指指甲盖正中间（指甲面上）在手里坐标的哪、指甲朝哪（和 slamHand 的 thumbNail 一样用：竹井久的牌放在这）
  nail(p: HandPose): { at: THREE.Vector3; up: THREE.Vector3 } {
    return modelNail(this.fit, p);
  }

  dispose(): void {
    for (const m of this.mats) m.dispose();
    for (const g of this.geos) g.dispose();
  }
}
