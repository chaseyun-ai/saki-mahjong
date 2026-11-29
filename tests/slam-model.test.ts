import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { COCKED, FLICKED, GRIP, HandPose, OPEN, fingerTip, mixPose, thumbBones, thumbNail } from '../src/ui3d/slamHand';
import { fitModel, modelNail, modelTips, poseModel } from '../src/ui3d/slamModel';
import { SLAP_HAND, TILE_AT } from '../src/ui3d/slamSlap';
import { TILE_H, TILE_T, TILE_W } from '../src/ui3d/tableLayout';

// 自摸拍牌换成手模（slamModel.ts）：读 public/models/hand-awai.glb 里的骨头（不读网格、贴图），照手型摆好，
// 看指尖是不是落在原来那只手（slamHand.ts）的指尖上——几套动作都是照原来的手算牌夹在哪、放在哪的。

interface GltfNode {
  name?: string;
  translation?: number[];
  children?: number[];
}

function loadBones(): { root: THREE.Group; bones: Record<string, THREE.Bone> } {
  const buf = readFileSync(new URL('../public/models/hand-awai.glb', import.meta.url));
  const len = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + len).toString('utf8')) as { nodes: GltfNode[] };
  const objs = json.nodes.map((n) => {
    const b = new THREE.Bone();
    b.name = n.name ?? '';
    b.position.fromArray(n.translation ?? [0, 0, 0]);
    return b;
  });
  const root = new THREE.Group();
  const child = new Set<number>();
  json.nodes.forEach((n, i) => n.children?.forEach((c) => (objs[i].add(objs[c]), child.add(c))));
  objs.forEach((o, i) => !child.has(i) && root.add(o));
  const bones: Record<string, THREE.Bone> = {};
  for (const o of objs) bones[o.name] = o;
  return { root, bones };
}

// 摆好手型，返回各指尖在手里坐标（slamHand 的坐标）的位置
function posed(pose: HandPose) {
  const { root, bones } = loadBones();
  const fit = fitModel(bones);
  const holder = new THREE.Group();
  // 和 ModelArm 一样摆进手里坐标
  const axes = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)));
  root.quaternion.copy(axes);
  root.scale.setScalar(fit.scale);
  root.position.copy(fit.offset);
  holder.add(root);
  poseModel(bones, fit, pose);
  holder.updateMatrixWorld(true);
  return { tips: modelTips(bones, holder), bones, fit };
}

describe('自摸的手换成手模', () => {
  it('手模和原来的手一样大：中指一样长，中指根对在原来的中指根上', () => {
    const { fit } = posed(OPEN);
    // 1 米大约 32 个牌宽（原来的手是照真手比例做的）
    expect(fit.scale).toBeGreaterThan(28);
    expect(fit.scale).toBeLessThan(37);
  });

  it('手模的大拇指不比手掌长：掌骨加第一节短过手腕到中指根（VRoid 原来的长一截，见 scripts/make-hand.py 的 THUMB_LEN）', () => {
    const { root, bones } = loadBones();
    root.updateMatrixWorld(true);
    const at = (b: string) => bones[b].getWorldPosition(new THREE.Vector3());
    const thumb = at('Thumb1').distanceTo(at('Thumb2')) + at('Thumb2').distanceTo(at('Thumb3'));
    // 改之前是 1.12 倍，改之后 0.96 倍
    expect(thumb / at('Hand').distanceTo(at('Middle1'))).toBeLessThan(1);
  });

  for (const [name, pose] of [
    ['张开', OPEN],
    ['夹牌', GRIP],
    ['握拳托牌', COCKED],
    ['弹出去', FLICKED],
    ['张开到夹牌的一半', mixPose(OPEN, GRIP, 0.5)],
  ] as const) {
    it(`${name}：四根手指的指尖离原来的指尖不远，大拇指指尖也在附近`, () => {
      const { tips } = posed(pose);
      ['Index', 'Middle', 'Ring'].forEach((f, i) => expect(tips[f].distanceTo(fingerTip(pose, i))).toBeLessThan(0.25));
      // 小指手模长一点
      expect(tips.Little.distanceTo(fingerTip(pose, 3))).toBeLessThan(0.5);
      // 手模的大拇指长一截，指尖不硬对（硬对拇指根就折了），离原来的指尖不到一节
      expect(tips.Thumb.distanceTo(thumbBones(pose)[2].to)).toBeLessThan(0.8);
    });
  }

  // 竹井久弹牌：握拳托牌 → 弹出去 → 张开，一路上每一帧都看
  const flick = [...Array(11)].flatMap((_, k) => [mixPose(COCKED, FLICKED, k / 10), mixPose(FLICKED, OPEN, k / 10), mixPose(OPEN, COCKED, k / 10), mixPose(OPEN, GRIP, k / 10)]);
  it('大拇指不折、不拧：后两个关节只往手心弯、不超过 70 度，掌骨拧不过 30 度', () => {
    const { bones, fit } = posed(OPEN);
    const nailRest = new THREE.Vector3(-0.41, 0.57, -0.71).normalize();
    for (const p of flick) {
      poseModel(bones, fit, p);
      [2, 3].forEach((k) => {
        const q = bones[`Thumb${k}`].quaternion;
        const axis = new THREE.Vector3(q.x, q.y, q.z);
        const angle = 2 * Math.atan2(axis.length(), q.w);
        expect(angle).toBeLessThan((70 * Math.PI) / 180);
        // 铰链：转轴就是往手心弯的那根轴（和骨头、指甲都垂直）；往手背那边最多翘一点点
        if (angle < 0.02) return;
        const dot = axis.normalize().dot(new THREE.Vector3().crossVectors(nailRest, fit.thumb.dir[k - 1]).normalize());
        expect(Math.abs(dot)).toBeGreaterThan(0.99);
        if (dot < 0) expect(angle).toBeLessThan((12 * Math.PI) / 180);
      });
      const q1 = bones.Thumb1.quaternion;
      const twist = 2 * Math.atan2(new THREE.Vector3(q1.x, q1.y, q1.z).dot(fit.thumb.dir[0]), q1.w);
      expect(Math.abs(twist)).toBeLessThan((30 * Math.PI) / 180);
    }
  });

  it('大拇指跟着手型连贯地动：相邻两帧指尖挪得不多', () => {
    const { bones, fit } = posed(OPEN);
    const holder = bones.Hand;
    let last: THREE.Vector3 | null = null;
    for (let k = 0; k <= 40; k++) {
      poseModel(bones, fit, mixPose(COCKED, FLICKED, k / 40));
      holder.updateMatrixWorld(true);
      const tip = bones.Thumb3.localToWorld(bones.Thumb3.position.clone().multiplyScalar(0.75));
      if (last) expect(tip.distanceTo(last)).toBeLessThan(0.15);
      last = tip;
    }
  });

  it('握拳托牌：牌放的指甲盖就在手模大拇指上', () => {
    const { tips, fit } = posed(COCKED);
    const n = modelNail(fit, COCKED);
    // 指甲盖正中间离指尖不到半节、指甲朝上
    expect(n.at.distanceTo(tips.Thumb)).toBeLessThan(0.5);
    expect(n.up.dot(thumbNail(COCKED).up)).toBeGreaterThan(0.85);
  });

  it('夹牌：中指盖在牌面上，食指、无名指在牌的左右两边', () => {
    const { tips } = posed(GRIP);
    // 牌在手里坐标里（牌面朝 +z、牌顶朝 +y），手放大 SLAP_HAND 倍，牌在手里就小这么多
    const hw = TILE_W / 2 / SLAP_HAND;
    const ht = TILE_H / 2 / SLAP_HAND;
    const face = TILE_AT.z + TILE_T / 2 / SLAP_HAND;
    const mid = tips.Middle;
    expect(Math.abs(mid.x - TILE_AT.x)).toBeLessThan(hw);
    expect(Math.abs(mid.y - TILE_AT.y)).toBeLessThan(ht + 0.3);
    // 指尖（手指中线）在牌面上面一点：不嵌进牌里太多，也不飘起来
    expect(mid.z - face).toBeGreaterThan(0.05);
    expect(mid.z - face).toBeLessThan(0.45);
    expect(tips.Index.x).toBeLessThan(TILE_AT.x - hw + 0.05);
    expect(tips.Ring.x).toBeGreaterThan(TILE_AT.x + hw - 0.05);
  });

  it('握拳托牌：大拇指指甲朝上托着牌（和原来的指甲一个朝向）', () => {
    const { bones } = posed(COCKED);
    const q = bones.Thumb3.getWorldQuaternion(new THREE.Quaternion());
    // 手模大拇指指甲在绑定姿势下的朝向（slamModel.ts 的 THUMB_NAIL_REST）转过去
    const nail = new THREE.Vector3(-0.41, 0.57, -0.71).normalize().applyQuaternion(q);
    // 手里坐标：holder 没转，root 转了 AXES；getWorldQuaternion 已经算上了
    expect(nail.dot(thumbNail(COCKED).up)).toBeGreaterThan(0.85);
  });
});
