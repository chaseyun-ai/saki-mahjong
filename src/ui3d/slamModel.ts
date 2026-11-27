import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { buildHand, handUrl, loadHand } from './awaiCutIn';
import { FINGER_BASES, HandPose, thumbBones } from './slamHand';

// 自摸拍牌换成手模：用出牌时那只手（public/models/hand-awai.glb，素材导入换了手模就用换上的），不再用胶囊拼的手。
// 几套动作（slamSlap.ts、slamEdge.ts、slamFlick.ts）照旧按 slamHand.ts 的「手里坐标」和手型（HandPose）算，
// 这里把手模摆进那个坐标里，再把手型换成手模骨头的转角：
// - 摆法：手模的中指根对到 slamHand 的中指根，中指一样长（手模比例和原来的手差不多，四根手指的根、长短都对得上）。
// - 四根手指：每一节照 slamHand 算出来的方向弯、张开（和原来的手一模一样的角度）。
// - 大拇指：手模的大拇指多一节掌骨、长一些，照角度摆指尖会戳出去；所以先定最后一节（指尖在原来指尖的位置、
//   指甲朝原来指甲朝的方向），前两节用两节骨头的 IK 接上（往原来的拇指关节那边拐）。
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

// 一节骨头朝 d、手背（指甲）朝 n：从绑定姿势（朝 d0、指甲 n0）转过去要转多少
function turn(d0: THREE.Vector3, n0: THREE.Vector3, d: THREE.Vector3, n: THREE.Vector3): THREE.Quaternion {
  const frame = (a: THREE.Vector3, b: THREE.Vector3) => {
    const x = a.clone().normalize();
    const y = b.clone().addScaledVector(x, -b.dot(x)).normalize();
    const z = new THREE.Vector3().crossVectors(x, y);
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  };
  return frame(d, n).multiply(frame(d0, n0).invert());
}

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
  // 大拇指：最后一节照原来的指尖、指甲摆；前两节用 IK 接上
  const want = thumbBones(pose);
  const d = dirToModel(pose.thumb[2]);
  const nail = dirToModel(pose.nail);
  const tip = toModel(fit, want[2].to);
  const { at, len, dir } = fit.thumb;
  const j3 = tip.clone().addScaledVector(d, -len[2]);
  // 两节骨头：从 Thumb1 的根到 j3，中间那个关节往原来拇指第一个关节那边拐
  const a = len[0];
  const b = len[1];
  const span = j3.clone().sub(at[0]);
  const c = THREE.MathUtils.clamp(span.length(), Math.abs(a - b) + 1e-4, a + b - 1e-4);
  const u = span.normalize();
  const hint = toModel(fit, want[0].to).sub(at[0]);
  let side = hint.addScaledVector(u, -hint.dot(u));
  if (side.lengthSq() < 1e-10) side = new THREE.Vector3().crossVectors(u, Y);
  side.normalize();
  const along = (a * a - b * b + c * c) / (2 * c);
  const up = Math.sqrt(Math.max(0, a * a - along * along));
  const knee = at[0].clone().addScaledVector(u, along).addScaledVector(side, up);
  const end = at[0].clone().addScaledVector(u, c);
  const d1 = knee.clone().sub(at[0]).normalize();
  const d2 = end.clone().sub(knee).normalize();
  // 第一节（掌骨）只转方向；后两节照指甲的方向拧，皮肤不拧麻花
  const o1 = new THREE.Quaternion().setFromUnitVectors(dir[0], d1);
  const o2 = turn(dir[1], THUMB_NAIL_REST, d2, nail);
  const o3 = turn(dir[2], THUMB_NAIL_REST, d, nail);
  bones.Thumb1.quaternion.copy(o1);
  bones.Thumb2.quaternion.copy(o1.clone().invert().multiply(o2));
  bones.Thumb3.quaternion.copy(o2.clone().invert().multiply(o3));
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

  dispose(): void {
    for (const m of this.mats) m.dispose();
    for (const g of this.geos) g.dispose();
  }
}
