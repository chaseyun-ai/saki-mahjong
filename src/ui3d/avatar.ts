import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRM, VRMHumanBoneName, VRMLoaderPlugin, type VRMSpringBoneJointSettings, VRMUtils } from '@pixiv/three-vrm';
import type { RestPose } from './looks';
import { DEFAULT_DISCARD } from './discardMotion';
import { forgetOthers, loadCached, saveCached } from './modelCache';

// 坐在牌桌边的 VRM 角色：坐姿、呼吸、眨眼、视线、表情，以及用右手去拿牌（两段骨骼 IK）。
// 模型面朝本地 -z（牌桌中心）。

export type Mood = 'happy' | 'sad' | 'angry' | 'surprised' | 'relaxed';

const loader = new GLTFLoader();
loader.register((parser) => new VRMLoaderPlugin(parser));

// 同一个模型文件只下载一次，每个座位各自解析一份。先找浏览器本地存的，没有再下载
const fileCache = new Map<string, Promise<ArrayBuffer>>();
// 每个文件下载了几成（0 到 1），不知道文件多大时下完之前一直是 0
const fileProgress = new Map<string, number>();

function fetchModel(url: string): Promise<ArrayBuffer> {
  let p = fileCache.get(url);
  if (!p) {
    fileProgress.set(url, 0);
    // 玩家自己导入的模型（blob: 网址）本来就在浏览器里，不用再存一份
    const local = url.startsWith('blob:');
    p = (async () => {
      const buf = (local ? null : await loadCached(url)) ?? (await download(url, !local));
      fileProgress.set(url, 1);
      return buf;
    })();
    // 下载失败的下次再试
    p.catch(() => fileCache.delete(url));
    fileCache.set(url, p);
  }
  return p;
}

// 发布页不能直接提供 .glb，那里的模型是 base64 文本（.glb.txt），自己解码
async function download(url: string, keep = true): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  // 压缩传输时 Content-Length 是压缩后的大小，和读到的字节数对不上，就不算进度了
  const total = res.headers.get('content-encoding') ? 0 : Number(res.headers.get('content-length')) || 0;
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  const reader = res.body?.getReader();
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.length;
      if (total) fileProgress.set(url, Math.min(0.99, loaded / total));
    }
  } else {
    chunks.push(new Uint8Array(await res.arrayBuffer()));
  }
  let bytes = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.length;
  }
  if (url.endsWith('.txt')) {
    const raw = atob(new TextDecoder().decode(bytes).trim());
    bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  }
  if (keep) void saveCached(url, bytes.buffer);
  return bytes.buffer;
}

// 选人的时候就在后台开始下载，进牌桌时多半已经下好了；顺便删掉浏览器里存的旧版本模型
export function preloadModels(urls: string[]): void {
  for (const url of urls) fetchModel(url).catch(() => {});
  void forgetOthers(urls);
}

// 这几个模型一共下载了几成（0 到 1）
export function modelProgress(urls: string[]): number {
  if (urls.length === 0) return 1;
  return urls.reduce((sum, url) => sum + (fileProgress.get(url) ?? 0), 0) / urls.length;
}

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const axisQ = (axis: THREE.Vector3, a: number) => new THREE.Quaternion().setFromAxisAngle(axis, a);

// 伸手时的前倾：手臂最多伸到几成长（留一点弯，不绷得笔直）、伸手时至少俯多少（弧度）、
// 俯的时候背再跟着弓多少（占前倾的几成）、头往回抬多少（占前倾的几成，免得脸冲着桌面）
const REACH_K = 0.94;
const LEAN_MIN = 0.05;
const LEAN_CURL = 0.12;
const LEAN_HEAD_UP = 0.6;
// 长头发：硬度留几成、重力至少多少（VRM 弹簧骨骼的 stiffness、gravityPower；导出时硬度 0.4–0.9、重力 0–0.08）；
// 一束头发从发根到最后一节骨头不到 HAIR_SHORT 米算短的（不动），超过 HAIR_LONG 米算长的。
// 量过的：刘海 0.05–0.15，披肩发 0.15–0.21，过肩的长发、马尾 0.3 以上
const HAIR_STIFF = 0.3;
const HAIR_GRAVITY = 0.8;
const HAIR_SHORT = 0.16;
const HAIR_LONG = 0.28;

// 弹簧骨骼（头发、裙摆）每一节的运动状态。three-vrm 没有公开存取的接口，调试场景要原样存下来再放回去
interface SpringState {
  bone: THREE.Object3D;
  _currentTail: THREE.Vector3;
  _prevTail: THREE.Vector3;
}

export class Avatar {
  readonly root = new THREE.Group();
  readonly lookTarget = new THREE.Object3D();
  private time = Math.random() * 10;
  private nextBlink = 2;
  private blinkT = -1;
  // 视线：想看的点、眼睛实际看着的点（平滑移过去）、头转了多少
  private lookWant = new THREE.Vector3(0, 0, -10);
  private lookNow = new THREE.Vector3(0, 0, -10);
  private lookHoldUntil = 0;
  private headYaw = 0;
  private headPitch = 0;
  // 没事做时视线的落点：自己的手牌，偶尔瞟一眼别人
  home: THREE.Vector3 | null = null;
  glances: THREE.Vector3[] = [];
  private nextGlance = 3 + Math.random() * 4;
  private mood: { name: Mood; until: number } | null = null;
  private moodWeights = new Map<Mood, number>();
  private base = new Map<VRMHumanBoneName, THREE.Quaternion>();
  // VRM 0.x 模型本身朝 -z，所有姿势旋转要绕 y 轴翻转半圈再用
  private flip: THREE.Quaternion | null = null;
  // 右手要去的位置（世界坐标）和权重，0 是手放在休息的位置，1 是完全伸到目标
  reachTarget: THREE.Vector3 | null = null;
  reachWeight = 0;
  // 伸手时的弧线高度、前倾上限、手腕弯曲，出牌时由出牌参数决定
  tuning: { arcMax: number; leanMax: number; wristBend: number } = DEFAULT_DISCARD;
  // 双手休息的位置（模型自身坐标，右手 +x）：桌沿上，或者放在腿上
  private rest: { left: THREE.Vector3; right: THREE.Vector3 } | null = null;
  private restPose: RestPose = 'edge';
  // 桌面在哪（模型自身坐标）：高度、桌沿、胳膊肘在桌子上方时至少比桌面高多少
  private table: { y: number; edgeZ: number; clear: number } | null = null;
  private fpReady = false;
  // 站立时髋部离脚底的高度（模型自身单位），用来把角色放到椅子高度
  readonly hipHeight: number;
  readonly stature: number;
  // 坐高：髋到头骨根部（模型自身单位）。入座时按它把高矮不一的模型缩放到一样高（tableLayout.ts 的 fitScale）
  readonly sitHeight: number;
  // 伸手够牌要用的身材：髋和右肩关节坐好时的位置（模型自身坐标）、肩到腕的手臂长度
  private hipRest = new THREE.Vector3(0, 0.9, 0);
  private shoulderRest: THREE.Vector3 | null = null;
  private armLength = 0.43;
  // 这一帧身体从髋部往前倾了多少（弧度），头要往回抬一些
  private leanNow = 0;
  // 弹簧骨骼（头发、裙摆）每一节原来的硬度、重力、碰撞半径，和现在是按放大多少倍算的（见 fitSprings）
  private springBase: { settings: VRMSpringBoneJointSettings; stiffness: number; gravityPower: number; hitRadius: number }[] = [];
  private springScale = 1;
  // 动作调试场景每次重放的起点：头的朝向、视线，还有头发、衣服这些弹簧骨骼当时的状态
  private idle: {
    lookNow: THREE.Vector3;
    lookWant: THREE.Vector3;
    headYaw: number;
    headPitch: number;
    springs: { joint: SpringState; quat: THREE.Quaternion; cur: THREE.Vector3; prev: THREE.Vector3 }[];
  } | null = null;

  private constructor(readonly vrm: VRM) {
    VRMUtils.removeUnnecessaryVertices(vrm.scene);
    VRMUtils.combineSkeletons(vrm.scene);
    vrm.scene.traverse((o) => {
      o.frustumCulled = false;
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    const vrm0 = vrm.meta?.metaVersion === '0';
    if (vrm0) this.flip = axisQ(Y, Math.PI);
    // VRM 1.0 模型面朝 +z，转过来朝向桌子中心；0.x 本来就朝 -z
    vrm.scene.rotation.y = vrm0 ? 0 : Math.PI;
    this.root.add(vrm.scene);
    if (vrm.lookAt) vrm.lookAt.target = this.lookTarget;
    this.sitDown();
    vrm.scene.updateMatrixWorld(true);
    const hips = this.bone('hips');
    this.hipHeight = hips ? hips.getWorldPosition(new THREE.Vector3()).y : 0.9;
    // 大约的身高：头骨根部的高度再加上脑袋（二次元的头大，按 14% 算）
    const head = this.bone('head');
    const headY = head ? head.getWorldPosition(new THREE.Vector3()).y : 1.4;
    this.stature = headY * 1.14;
    this.sitHeight = Math.max(0.2, headY - this.hipHeight);
    // 这时候 root 还没放进场景（没有位移和缩放），骨骼的世界坐标就是模型自身坐标
    const at = (n: VRMHumanBoneName) => this.bone(n)?.getWorldPosition(new THREE.Vector3()) ?? null;
    const [sh, el, wr] = [at('rightUpperArm'), at('rightLowerArm'), at('rightHand')];
    if (hips) this.hipRest.copy(hips.getWorldPosition(new THREE.Vector3()));
    if (sh && el && wr) {
      this.shoulderRest = sh;
      this.armLength = sh.distanceTo(el) + el.distanceTo(wr);
    }
    // 头发：VRoid 导出的发束几乎没有重力（多数是 0），全靠硬度撑着站立时相对头的形状。
    // 牌桌上人是低着头看牌、俯身出牌的，照那样长头发会整片翘在脑后。长的发束改成以下垂为主：硬度减到三成，重力加够。
    // 刘海、短发这些短的发束不动（改了会垂下来挡住脸），长短之间平滑过渡
    const isHair = (o: THREE.Object3D | null) => !!o && /hair/i.test(o.name);
    const lengths = new Map<THREE.Object3D, number>();
    const hairLength = (bone: THREE.Object3D): number => {
      let top = bone;
      while (isHair(top.parent)) top = top.parent!;
      let len = lengths.get(top);
      if (len === undefined) {
        const from = top.getWorldPosition(new THREE.Vector3());
        const p = new THREE.Vector3();
        len = 0;
        top.traverse((o) => (len = Math.max(len!, o.getWorldPosition(p).distanceTo(from))));
        lengths.set(top, len);
      }
      return len;
    };
    for (const j of vrm.springBoneManager?.joints ?? []) {
      const s = j.settings;
      const long = isHair(j.bone) ? THREE.MathUtils.smoothstep(hairLength(j.bone), HAIR_SHORT, HAIR_LONG) : 0;
      this.springBase.push({
        settings: s,
        stiffness: s.stiffness * THREE.MathUtils.lerp(1, HAIR_STIFF, long),
        gravityPower: Math.max(s.gravityPower, HAIR_GRAVITY * long),
        hitRadius: s.hitRadius,
      });
    }
  }

  // 弹簧骨骼的硬度、重力、碰撞半径在 three-vrm 里是世界单位的量，不跟着模型放大：牌桌上人物放大了二十多倍，
  // 骨头长了二十多倍，回弹和重力还是原来那么点，头发就又软又没分量，身子一动飘半天落不下来。
  // 按放大倍数乘回去，动起来和模型在 VRoid 里设计的一样
  private fitSprings(): void {
    const k = this.root.scale.x;
    if (k === this.springScale) return;
    this.springScale = k;
    for (const b of this.springBase) {
      b.settings.stiffness = b.stiffness * k;
      b.settings.gravityPower = b.gravityPower * k;
      b.settings.hitRadius = b.hitRadius * k;
    }
  }

  static async load(url: string): Promise<Avatar> {
    const buf = await fetchModel(url);
    const gltf = await loader.parseAsync(buf, '');
    return new Avatar(gltf.userData.vrm as VRM);
  }

  // 没事做时手放哪。tableY、edgeZ 是桌面高度和桌沿位置（模型自身坐标，-z 朝桌子）；
  // clear 是伸到桌子上方的胳膊肘至少比桌面高多少（要越过立着的手牌和牌山）
  setRestPose(tableY: number, edgeZ: number, pose: RestPose, clear = 0): void {
    this.table = { y: tableY, edgeZ, clear };
    this.restPose = pose;
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const hip = this.hipHeight;
    if (pose === 'offscreen') {
      // 自己：手在桌沿外侧，刚好在镜头外
      this.rest = { left: v(-0.17, tableY - 0.01, edgeZ + 0.15), right: v(0.17, tableY - 0.01, edgeZ + 0.15) };
    } else if (pose === 'lap') {
      // 双手搭在大腿上
      this.rest = { left: v(-0.11, hip + 0.08, -0.2), right: v(0.11, hip + 0.08, -0.2) };
    } else if (pose === 'crossed') {
      // 抱胸：两只手腕在胸前交叉，一前一后
      // 抱胸：前臂在胸前交叉，手腕搭到另一边的胳膊肘上
      this.rest = { left: v(0.15, hip + 0.3, -0.17), right: v(-0.15, hip + 0.33, -0.14) };
    } else {
      // 双手轻轻扶着桌沿
      this.rest = { left: v(-0.19, tableY + 0.015, edgeZ - 0.01), right: v(0.19, tableY + 0.015, edgeZ - 0.01) };
    }
  }

  // 动作调试场景用：记下现在静止的样子，之后每次重放都从这里开始
  captureIdle(): void {
    const joints = [...(this.vrm.springBoneManager?.joints ?? [])] as unknown as SpringState[];
    this.idle = {
      lookNow: this.lookNow.clone(),
      lookWant: this.lookWant.clone(),
      headYaw: this.headYaw,
      headPitch: this.headPitch,
      springs: joints.map((joint) => ({ joint, quat: joint.bone.quaternion.clone(), cur: joint._currentTail.clone(), prev: joint._prevTail.clone() })),
    };
  }

  // 回到记下的样子，呼吸、眨眼、瞟人的时机也从零算起，同一时刻的画面每次重放都一样
  resetIdle(): void {
    const s = this.idle;
    if (s) {
      this.lookNow.copy(s.lookNow);
      this.lookWant.copy(s.lookWant);
      this.headYaw = s.headYaw;
      this.headPitch = s.headPitch;
    }
    this.time = 0;
    this.nextBlink = 2.5;
    this.blinkT = -1;
    this.nextGlance = 8;
    this.lookHoldUntil = 0;
    this.mood = null;
    this.moodWeights.clear();
    if (!s) return;
    // 先不推进时间摆回休息姿势，再放回头发的状态，最后整体刷新一遍位置：
    // 物理第一步用到的骨骼位置就和上一次重放停在哪里无关了
    this.reachWeight = 0;
    this.update(0);
    for (const { joint, quat, cur, prev } of s.springs) {
      // 弹簧骨骼不自动更新局部矩阵，要手动算一次
      joint.bone.quaternion.copy(quat);
      joint.bone.updateMatrix();
      joint._currentTail.copy(cur);
      joint._prevTail.copy(prev);
    }
    // 逐个刷新（不用 updateMatrixWorld）：弹簧骨骼的碰撞体只在 updateWorldMatrix 里更新自己的位置
    this.root.updateMatrixWorld(true);
    this.vrm.scene.traverse((o) => o.updateWorldMatrix(false, false));
  }

  // 第一人称：藏起自己的头，不挡镜头；on 为 false 时换回第三人称，从外面看整个人
  setFirstPerson(camera: THREE.Camera, on = true): void {
    const fp = this.vrm.firstPerson;
    if (!fp) return;
    if (!this.fpReady) fp.setup();
    this.fpReady = true;
    camera.layers.set(0);
    camera.layers.enable(on ? fp.firstPersonOnlyLayer : fp.thirdPersonOnlyLayer);
  }

  // 右手 IK 这一帧实际要去的位置（休息位置和目标按权重混合、加上弧线之后）
  readonly rightGoal = new THREE.Vector3();

  // 右臂各关节现在的世界坐标：肩、肘、手腕、食指指尖
  rightArm(): { shoulder: THREE.Vector3; elbow: THREE.Vector3; wrist: THREE.Vector3; tip: THREE.Vector3 } {
    const at = (o: THREE.Object3D | null | undefined) => (o ? o.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3());
    const raw = (n: VRMHumanBoneName) => this.vrm.humanoid?.getRawBoneNode(n) ?? null;
    const wrist = at(raw('rightHand'));
    // 指尖：最后一节食指往外的端点；模型没有端点就按最后一节的方向延长
    const distal = raw('rightIndexDistal');
    let tip = wrist.clone();
    if (distal) {
      const end = distal.children.find((c) => !(c as THREE.Bone).isBone || c.children.length === 0);
      const d = at(distal);
      if (end) tip = at(end);
      else {
        const mid = at(raw('rightIndexIntermediate'));
        tip = d.clone().add(d.clone().sub(mid).multiplyScalar(0.8));
      }
    }
    return { shoulder: at(raw('rightUpperArm')), elbow: at(raw('rightLowerArm')), wrist, tip };
  }

  // 试用手模的时候把自己的右臂（连手）缩到肩膀上藏起来
  hideRightArm(on: boolean): void {
    this.vrm.humanoid?.getRawBoneNode('rightUpperArm')?.scale.setScalar(on ? 0.001 : 1);
  }

  private bone(name: VRMHumanBoneName): THREE.Object3D | null {
    return this.vrm.humanoid?.getNormalizedBoneNode(name) ?? null;
  }

  private local(q: THREE.Quaternion): THREE.Quaternion {
    if (!this.flip) return q;
    return this.flip.clone().multiply(q).multiply(this.flip.clone().invert());
  }

  private pose(name: VRMHumanBoneName, q: THREE.Quaternion): void {
    const b = this.bone(name);
    if (!b) return;
    const lq = this.local(q);
    b.quaternion.copy(lq);
    this.base.set(name, lq.clone());
  }

  // 坐姿：大腿向前、小腿向下，双手放在桌沿
  private sitDown(): void {
    const q = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
    const armDown = (side: 1 | -1) => axisQ(X, -0.85).multiply(axisQ(Z, -side * 1.2));
    this.pose('leftUpperLeg', q(-Math.PI / 2, 0, 0.08));
    this.pose('rightUpperLeg', q(-Math.PI / 2, 0, -0.08));
    this.pose('leftLowerLeg', q(Math.PI / 2, 0, 0));
    this.pose('rightLowerLeg', q(Math.PI / 2, 0, 0));
    this.pose('spine', q(0.1, 0, 0));
    this.pose('leftUpperArm', armDown(1));
    this.pose('rightUpperArm', armDown(-1));
    this.pose('leftLowerArm', q(0, -1.25, 0));
    this.pose('rightLowerArm', q(0, 1.25, 0));
  }

  // 视线看向世界坐标里的一点
  // 视线看向世界坐标里的一点，hold 秒内不会自己移开
  lookAtPoint(p: THREE.Vector3, hold = 2): void {
    this.lookWant.copy(p);
    this.lookHoldUntil = this.time + hold;
  }

  // 世界坐标的点换算成以模型自身朝向为准的偏航、俯仰角（+z 朝前，按 VRM 1.0 的约定）
  private aimAngles(p: THREE.Vector3, from: THREE.Object3D): { yaw: number; pitch: number } {
    const origin = from.getWorldPosition(new THREE.Vector3());
    const d = this.root.worldToLocal(p.clone()).sub(this.root.worldToLocal(origin));
    // 本地 -z 是前方；换成模型的 +z 朝前
    const mx = -d.x;
    const mz = -d.z;
    return { yaw: Math.atan2(mx, mz), pitch: Math.atan2(-d.y, Math.hypot(mx, mz)) };
  }

  setMood(name: Mood, seconds: number): void {
    this.mood = { name, until: this.time + seconds };
  }

  // 让骨骼 bone 转动，使它的子骨骼 child 指向世界坐标 goal
  private aim(bone: THREE.Object3D, child: THREE.Object3D, goal: THREE.Vector3): void {
    const from = bone.getWorldPosition(new THREE.Vector3());
    const cur = child.getWorldPosition(new THREE.Vector3()).sub(from).normalize();
    const want = goal.clone().sub(from).normalize();
    const delta = new THREE.Quaternion().setFromUnitVectors(cur, want);
    const world = delta.multiply(bone.getWorldQuaternion(new THREE.Quaternion()));
    const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
    bone.quaternion.copy(parent.multiply(world));
    bone.updateMatrixWorld(true);
  }

  // 两段骨骼 IK：肩、肘、手腕，肘部朝下外侧
  private solveArm(side: 'left' | 'right', target: THREE.Vector3): void {
    const upper = this.bone(`${side}UpperArm`);
    const lower = this.bone(`${side}LowerArm`);
    const hand = this.bone(`${side}Hand`);
    if (!upper || !lower || !hand) return;
    this.root.updateMatrixWorld(true);
    const s = upper.getWorldPosition(new THREE.Vector3());
    const e = lower.getWorldPosition(new THREE.Vector3());
    const h = hand.getWorldPosition(new THREE.Vector3());
    const a = s.distanceTo(e);
    const b = e.distanceTo(h);
    const toT = target.clone().sub(s);
    const d = THREE.MathUtils.clamp(toT.length(), Math.abs(a - b) + 1e-4, (a + b) * 0.999);
    const dir = toT.normalize();
    // 用坐姿里肘部的方向当参考，再往下压一点，避免手臂翻转
    // 肘部往外侧、往下：外侧是从身体中线指向这只手的方向
    const out = s.clone().sub(this.root.getWorldPosition(new THREE.Vector3())).setY(0).normalize();
    const hint = out.multiplyScalar(a).add(new THREE.Vector3(0, -a * 0.8, 0));
    const perp = hint.sub(dir.clone().multiplyScalar(hint.dot(dir))).normalize();
    const cosA = THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
    const sinA = Math.sqrt(1 - cosA * cosA);
    this.liftElbow(perp, s, dir, cosA * a, sinA * a);
    const elbow = s.clone().addScaledVector(dir, cosA * a).addScaledVector(perp, sinA * a);
    this.aim(upper, lower, elbow);
    this.aim(lower, hand, s.clone().addScaledVector(dir, d));
    // 前臂绕自身转，让手心朝下；手腕再往下弯一点，手指搭在桌上
    const handPos = hand.getWorldPosition(new THREE.Vector3());
    const axis = handPos.clone().sub(lower.getWorldPosition(new THREE.Vector3())).normalize();
    const flat = (v: THREE.Vector3) => v.sub(axis.clone().multiplyScalar(v.dot(axis))).normalize();
    const palm = flat(new THREE.Vector3(0, -1, 0).applyQuaternion(hand.getWorldQuaternion(new THREE.Quaternion())));
    const down = flat(new THREE.Vector3(0, -1, 0));
    const twist = Math.atan2(new THREE.Vector3().crossVectors(palm, down).dot(axis), palm.dot(down));
    this.rotateWorld(lower, axisQ(axis, twist));
    const bendAxis = new THREE.Vector3().crossVectors(axis, new THREE.Vector3(0, -1, 0)).normalize();
    this.rotateWorld(hand, axisQ(bendAxis, side === 'right' ? this.tuning.wristBend : DEFAULT_DISCARD.wristBend));
  }

  // 胳膊伸到桌子上方时肘部别沉到牌山以下：上身俯得低的时候，肘往外撑起来，不往下掉。
  // perp 是肘部偏离肩腕连线的方向（垂直于 dir，直接改它）；肩在 s，肘在连线上 along 处、偏出去 off 那么远（世界单位）
  private liftElbow(perp: THREE.Vector3, s: THREE.Vector3, dir: THREE.Vector3, along: number, off: number): void {
    const t = this.table;
    if (!t || t.clear <= 0 || off < 1e-5) return;
    const base = s.clone().addScaledVector(dir, along);
    // 肘在桌子上方才管：从桌沿外一拃的地方开始慢慢管起来，免得手一过桌沿肘突然一跳
    const z = this.root.worldToLocal(base.clone()).z;
    const over = THREE.MathUtils.smoothstep(t.edgeZ + 0.14 - z, 0, 0.1);
    if (over <= 0) return;
    // 垂直于 dir 的“上”
    const up = new THREE.Vector3(0, 1, 0).addScaledVector(dir, -dir.y);
    if (up.length() < 0.2) return;
    up.normalize();
    const floor = this.root.localToWorld(new THREE.Vector3(0, t.y + t.clear, z)).y;
    const now = perp.dot(up);
    const need = THREE.MathUtils.clamp((floor - base.y) / (off * up.y), -1, 1);
    if (need <= now) return;
    const sin = THREE.MathUtils.lerp(now, need, over);
    // 往外的那一半方向不变，只把上下的分量换掉
    const side = perp.clone().addScaledVector(up, -now);
    if (side.length() < 1e-4) side.crossVectors(dir, up);
    side.normalize();
    perp.copy(side.multiplyScalar(Math.sqrt(Math.max(0, 1 - sin * sin)))).addScaledVector(up, sin);
  }

  // 手要伸到 target（模型自身坐标，-z 朝桌子）时上身从髋部往前俯多少（弧度）：
  // 俯到肩离目标不超过手臂长度的 REACH_K 成为止（胳膊还留一点弯），本来就够得着是 0，俯到 max 还够不着就是 max
  private leanFor(target: THREE.Vector3, max: number): number {
    const sh = this.shoulderRest;
    if (!sh) return 0;
    const reach = this.armLength * REACH_K;
    const up = sh.y - this.hipRest.y;
    const fwd = this.hipRest.z - sh.z;
    // 肩绕髋部那条左右方向的轴转 a 之后离目标多远
    const gap = (a: number): number => {
      const y = this.hipRest.y + up * Math.cos(a) - fwd * Math.sin(a);
      const z = this.hipRest.z - (up * Math.sin(a) + fwd * Math.cos(a));
      return Math.hypot(target.x - sh.x, target.y - y, target.z - z);
    };
    if (gap(0) <= reach) return 0;
    if (gap(max) > reach) return max;
    let lo = 0;
    let hi = max;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (gap(mid) > reach) lo = mid;
      else hi = mid;
    }
    return hi;
  }

  // 在世界坐标里给骨骼再加一个旋转
  private rotateWorld(bone: THREE.Object3D, q: THREE.Quaternion): void {
    const world = q.multiply(bone.getWorldQuaternion(new THREE.Quaternion()));
    const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
    bone.quaternion.copy(parent.multiply(world));
    bone.updateMatrixWorld(true);
  }

  private updateGaze(dt: number): void {
    const t = this.time;
    // 没人吸引注意时：大部分时间看自己的牌，偶尔瞟一眼别人
    if (t > this.lookHoldUntil && this.home) {
      if (t > this.nextGlance && this.glances.length) {
        this.lookWant.copy(this.glances[Math.floor(Math.random() * this.glances.length)]);
        this.lookHoldUntil = t + 0.8 + Math.random() * 0.9;
        this.nextGlance = t + 4 + Math.random() * 6;
      } else {
        this.lookWant.copy(this.home);
      }
    }
    this.lookNow.lerp(this.lookWant, 1 - Math.exp(-dt * 7));
    this.lookTarget.position.copy(this.lookNow);

    // 头跟着视线转一部分，转得比眼睛慢
    const head = this.bone('head');
    if (!head) return;
    const { yaw, pitch } = this.aimAngles(this.lookNow, head);
    const k = 1 - Math.exp(-dt * 3.5);
    this.headYaw += (THREE.MathUtils.clamp(yaw * 0.55, -0.7, 0.7) - this.headYaw) * k;
    this.headPitch += (THREE.MathUtils.clamp(pitch * 0.5, -0.25, 0.45) - this.headPitch) * k;
    const sway = Math.sin(t * 0.6) * 0.035;
    // 上身往前俯的时候头往回抬一些，脖子和头各抬一半
    const up = this.leanNow * LEAN_HEAD_UP * 0.5;
    const q = axisQ(Y, this.headYaw * 0.6).multiply(axisQ(X, this.headPitch * 0.6 - up)).multiply(axisQ(Z, sway));
    this.bone('neck')?.quaternion.copy(this.local(axisQ(Y, this.headYaw * 0.4).multiply(axisQ(X, this.headPitch * 0.4 - up))));
    head.quaternion.copy(this.local(q));
  }

  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    this.root.updateMatrixWorld(true);

    // 身体：呼吸、轻微晃动；伸手时往前倾，并往手的方向转一点。
    // 前倾是整个上身从髋部往前俯（大腿留在椅子上），俯多少看手要伸多远：刚好够得着就行，够得着的不多俯
    let lean = 0;
    let twist = 0;
    if (this.reachTarget && this.reachWeight > 0) {
      const local = this.root.worldToLocal(this.reachTarget.clone());
      lean = this.reachWeight * Math.max(LEAN_MIN, this.leanFor(local, this.tuning.leanMax));
      twist = this.reachWeight * THREE.MathUtils.clamp(Math.atan2(-local.x, -local.z) * 0.35, -0.3, 0.3);
    }
    this.leanNow = lean;
    const hips = this.bone('hips');
    if (hips) {
      hips.quaternion.copy(this.local(axisQ(X, lean)));
      const back = this.local(axisQ(X, -lean));
      for (const n of ['leftUpperLeg', 'rightUpperLeg'] as VRMHumanBoneName[]) {
        const leg = this.bone(n);
        const q = this.base.get(n);
        if (leg && q) leg.quaternion.copy(back).multiply(q);
      }
    }
    const breath = Math.sin(t * 1.6);
    const spine = this.bone('spine');
    const spineBase = this.base.get('spine');
    if (spine && spineBase) {
      // 背再跟着弓一点，不是直挺挺地俯下去
      const q = axisQ(X, breath * 0.012 + Math.sin(t * 0.37) * 0.015 + lean * LEAN_CURL)
        .multiply(axisQ(Y, twist * 0.6))
        .multiply(axisQ(Z, Math.sin(t * 0.23) * 0.02));
      spine.quaternion.copy(spineBase).multiply(this.local(q));
    }
    const chest = this.bone('chest');
    if (chest) chest.quaternion.copy(this.local(axisQ(X, breath * 0.015).multiply(axisQ(Y, twist * 0.4))));
    // 伸手时右肩微微抬起
    const shoulder = this.bone('rightShoulder');
    if (shoulder) shoulder.quaternion.copy(this.local(axisQ(Z, this.reachWeight * 0.12)));
    this.updateGaze(dt);

    // 双手：先回到坐姿，再用 IK 放到休息位置；右手按权重移向目标
    for (const n of ['leftUpperArm', 'leftLowerArm', 'rightUpperArm', 'rightLowerArm'] as VRMHumanBoneName[]) {
      const b = this.bone(n);
      const q = this.base.get(n);
      if (b && q) b.quaternion.copy(q);
    }
    this.bone('leftHand')?.quaternion.identity();
    this.bone('rightHand')?.quaternion.identity();
    if (this.rest) {
      this.root.updateMatrixWorld(true);
      const left = this.root.localToWorld(this.rest.left.clone());
      const right = this.root.localToWorld(this.rest.right.clone());
      // 手放着也不是完全不动：手指偶尔轻轻挪一下
      left.y += Math.max(0, Math.sin(t * 0.8 + 1)) * 0.003 * this.root.scale.x;
      if (this.reachTarget && this.reachWeight > 0) {
        // 从休息位置到目标走一条往上拱的弧线，越过桌沿和手牌，不从牌里穿过去
        // 手从腿上、胸前出发时先抬高，越过桌沿再往前伸
        const dist = Math.hypot(this.reachTarget.x - right.x, this.reachTarget.z - right.z);
        const w = this.reachWeight;
        const y = THREE.MathUtils.lerp(right.y, this.reachTarget.y, 1 - (1 - w) ** 3);
        right.lerp(this.reachTarget, w).setY(y);
        right.y += Math.sin(w * Math.PI) * Math.min(dist * 0.3, this.tuning.arcMax * this.root.scale.x);
      }
      this.rightGoal.copy(right);
      this.solveArm('left', left);
      this.solveArm('right', right);
      if (this.restPose === 'crossed') {
        // 抱胸时手掌往回收，抓住另一边的胳膊，而不是伸在外面
        const curl = 1.3;
        const lh = this.bone('leftHand');
        const rh = this.bone('rightHand');
        if (lh) this.rotateWorld(lh, axisQ(Y, -curl));
        if (rh) this.rotateWorld(rh, axisQ(Y, curl * (1 - this.reachWeight)));
      }
    }

    this.updateFace(dt);
    this.fitSprings();
    this.vrm.update(dt);
  }

  private updateFace(dt: number): void {
    const t = this.time;
    const em = this.vrm.expressionManager;
    if (!em) return;
    // 眨眼：闭眼快、睁眼慢，偶尔连眨两下
    if (t > this.nextBlink) {
      this.blinkT = 0;
      this.nextBlink = t + (Math.random() < 0.15 ? 0.35 : 2.5 + Math.random() * 3.5);
    }
    let blink = 0;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      blink = this.blinkT < 0.06 ? this.blinkT / 0.06 : Math.max(0, 1 - (this.blinkT - 0.06) / 0.12);
      if (this.blinkT > 0.18) this.blinkT = -1;
    }
    const moodActive = this.mood && t < this.mood.until ? this.mood.name : null;
    for (const m of ['happy', 'sad', 'angry', 'surprised', 'relaxed'] as Mood[]) {
      const cur = this.moodWeights.get(m) ?? 0;
      const goal = m === moodActive ? 1 : 0;
      const next = cur + (goal - cur) * Math.min(1, dt * 6);
      this.moodWeights.set(m, next);
      // VRM 0.x 没有“吃惊”，用张嘴代替
      if (m === 'surprised' && !em.getExpression('surprised')) em.setValue('oh', next * 0.7);
      else em.setValue(m, next);
    }
    // 笑的时候本来就眯眼，不再叠加眨眼
    em.setValue('blink', moodActive === 'happy' ? 0 : blink);
  }
}
