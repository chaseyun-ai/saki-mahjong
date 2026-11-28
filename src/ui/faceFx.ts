import './faceFx.css';
import { blinkArt } from '../ui3d/looks';

// 头像框动画系统：让头像框里的头像自己动一动。现在只有眨眼；以后加别的（说话张嘴、表情……）也接在这里。
//
// 一种动画（FaceAnim）说三件事：
//   layers 这个人现在有哪几层图可以叠在头像上（图从素材导入来，没有就不演）；
//   idle   没事的时候隔多久自己演一次（不自己演、等人叫的不写，用 FaceFx.cue 叫）；
//   steps  演一次的时间表：一步一步露出哪一层、停多久。
// 加一种动画：写一个 FaceAnim 放进 FACE_ANIMS；要新的图就在 src/assets/slots.ts 的 ANIM_SLOTS 加格子
// （素材导入页「头像动画」那一类自动多出来），在 looks.ts 里给一个像 blinkArt 那样取图的函数。
//
// 牌桌每有一点动静就整个重画（innerHTML），所以动画不能挂在某一个元素上：
//   FaceFx 自己记着每个头像框演到哪一步，重画时 html() 把这一刻该露的那层直接写进去（不会闪回去），
//   两次重画之间靠一个定时器到点了（等浏览器画下一帧时）去页面上找这个头像框的图层，换露哪一层。

export interface FaceStep {
  show: string | null; // 露出哪一层（layers 里的名字）；null 是都不露，只有底下的头像
  ms: number;
  must?: boolean; // 牌桌卡了一下、来晚了也不能跳的一步（眨眼闭上的那一格）：一定露出来，露够时间
}

export interface FaceAnim {
  id: string;
  name: string;
  layers(id: string): { face: string; layers: Record<string, string> } | null;
  idle?(rnd: () => number): number;
  steps(rnd: () => number, layers: Record<string, string>): FaceStep[];
}

// 眨眼：平均四五秒一次，间隔有长有短；六次里有一次连眨两下。
// 有半闭眼那张就 睁 → 半闭 → 闭 → 半闭 → 睁（动画里一拍两三格的眨法），没有就直接闭一下
export const BLINK: FaceAnim = {
  id: 'blink',
  name: '眨眼',
  layers(id) {
    const art = blinkArt(id);
    if (!art) return null;
    const layers: Record<string, string> = art.half ? { half: art.half, shut: art.shut } : { shut: art.shut };
    return { face: art.face, layers };
  },
  idle: (rnd) => 2200 + rnd() * 4200 + (rnd() < 0.15 ? 2500 : 0),
  steps(rnd, layers) {
    const once: FaceStep[] = layers.half
      ? [
          { show: 'half', ms: 45 },
          { show: 'shut', ms: 85, must: true },
          { show: 'half', ms: 60 },
        ]
      : [{ show: 'shut', ms: 120, must: true }];
    return rnd() < 0.16 ? [...once, { show: null, ms: 140 }, ...once] : once;
  },
};

export const FACE_ANIMS: FaceAnim[] = [BLINK];

// 一个头像框的一种动画演到哪了
export interface Track {
  steps: FaceStep[]; // 正在演的这一次（没在演是空的）
  i: number;
  until: number; // 这一步到什么时候
  next: number; // 没在演：下一次什么时候开始（Infinity 是不自己演）
}

export function newTrack(anim: FaceAnim, now: number, rnd: () => number): Track {
  // 刚出现时别所有人一起眨：第一次的时间错开
  return { steps: [], i: 0, until: 0, next: anim.idle ? now + anim.idle(rnd) * (0.25 + rnd() * 0.75) : Infinity };
}

// 隔了这么久才轮到（页面在后台、整页卡住了）：这一次不演了，重新排下一次
const TOO_LATE = 1500;

// 把这条时间表走到 now：返回这一刻露哪一层。每一步都从真的露出来那一刻算时间，牌桌卡了一下、来晚了的时候：
// 带 must 的一步照样露、露够时间；别的步子整段时间都过去了才跳掉。这样卡的时候眨眼只是少了半闭那一格，不会整个没了
export function advance(t: Track, anim: FaceAnim, layers: Record<string, string>, now: number, rnd: () => number): string | null {
  if (t.steps.length) {
    if (now < t.until) return t.steps[t.i].show;
    for (t.i++; t.i < t.steps.length; t.i++) {
      const st = t.steps[t.i];
      if (st.must) {
        t.until = now + st.ms;
        return st.show;
      }
      t.until += st.ms;
      if (now < t.until) return st.show;
    }
    // 演完了：排下一次
    t.steps = [];
    t.next = anim.idle ? now + anim.idle(rnd) : Infinity;
    return null;
  }
  if (now < t.next) return null;
  const late = now - t.next > TOO_LATE;
  t.steps = late ? [] : anim.steps(rnd, layers);
  t.i = 0;
  if (!t.steps.length) {
    t.next = anim.idle ? now + anim.idle(rnd) : Infinity;
    return null;
  }
  t.until = now + t.steps[0].ms;
  return t.steps[0].show;
}

// 下一次要变是什么时候
export const dueAt = (t: Track): number => (t.steps.length ? t.until : t.next);

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

interface Actor {
  id: string; // 角色
  face: string; // 这些层是照着哪张头像的（头像换了就重来）
  tracks: Map<string, { anim: FaceAnim; layers: Record<string, string>; track: Track; show: string | null }>;
  seen: number; // 上一次重画到它是什么时候
}

export class FaceFx {
  private actors = new Map<string, Actor>();
  private timer: number | null = null;
  private frame: number | null = null;
  private dead = false;

  // root：头像框都画在它里面（它不在页面上了就自己停）；enabled：设置里开着没有（每次问一遍，设置改了马上跟上）
  constructor(
    private root: ParentNode,
    private enabled: () => boolean = () => true,
    private rnd: () => number = Math.random,
  ) {}

  // 画头像框时调：key 是哪个头像框（座位号），id 是谁，src 是头像框里现在放的图。
  // 返回要叠在头像后面的几层 <img>，这一刻该露的已经露着。放的不是换上的那张头像（能力头像、懵逼）、没有图、设置关了，就是空的
  html(key: string, id: string, src: string): string {
    key = key.replace(/[^\w-]/g, '_');
    if (this.dead || !this.enabled() || !src) {
      this.actors.delete(key);
      return '';
    }
    const now = Date.now();
    let out = '';
    let actor = this.actors.get(key);
    for (const anim of FACE_ANIMS) {
      const got = anim.layers(id);
      if (!got || got.face !== src) {
        actor?.tracks.delete(anim.id);
        continue;
      }
      if (!actor || actor.id !== id || actor.face !== got.face) {
        actor = { id, face: got.face, tracks: new Map(), seen: now };
        this.actors.set(key, actor);
      }
      let tr = actor.tracks.get(anim.id);
      if (!tr) {
        tr = { anim, layers: got.layers, track: newTrack(anim, now, this.rnd), show: null };
        actor.tracks.set(anim.id, tr);
        // 先下载、解码好，第一次眨的时候图已经在了
        for (const url of Object.values(got.layers)) void warm(url);
      }
      tr.layers = got.layers;
      tr.show = advance(tr.track, anim, got.layers, now, this.rnd);
      for (const [name, url] of Object.entries(got.layers)) {
        out += `<img class="ffx${tr.show === name ? ' on' : ''}" data-ffx="${key}:${anim.id}:${name}" src="${esc(url)}" alt="" onerror="this.remove()" />`;
      }
    }
    if (actor) {
      actor.seen = now;
      if (!actor.tracks.size) this.actors.delete(key);
    }
    this.arm();
    return out;
  }

  // 叫某个头像框马上演一次（等人叫的动画用；眨眼也能叫，比如刚被点到名时眨一下）
  cue(key: string, animId: string): void {
    key = key.replace(/[^\w-]/g, '_');
    const tr = this.actors.get(key)?.tracks.get(animId);
    if (!tr || tr.track.steps.length) return;
    tr.track.next = Date.now();
    this.disarm();
    this.tick();
  }

  // 离开牌桌：停掉
  stop(): void {
    this.dead = true;
    this.disarm();
    this.actors.clear();
  }

  private disarm(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.timer = this.frame = null;
  }

  // 到点了等浏览器画下一帧的时候再换：这样每换一层都真的画出来过一次，不会连着换两层、中间那层谁也没看见
  private arm(): void {
    this.disarm();
    if (this.dead) return;
    let due = Infinity;
    for (const a of this.actors.values()) for (const t of a.tracks.values()) due = Math.min(due, dueAt(t.track));
    if (due === Infinity) return;
    this.timer = window.setTimeout(
      () => {
        this.timer = null;
        this.frame = requestAnimationFrame(() => this.tick());
      },
      Math.max(0, due - Date.now()),
    );
  }

  private tick(): void {
    this.timer = this.frame = null;
    if (this.dead) return;
    // 整个页面换掉了（回主页、去别的页）：不再转
    if ((this.root as Node).isConnected === false) return this.stop();
    const now = Date.now();
    if (!this.enabled()) {
      this.actors.clear();
      for (const el of this.root.querySelectorAll('img.ffx.on')) el.classList.remove('on');
      return;
    }
    for (const [key, a] of this.actors) {
      // 这个头像框已经不在页面上了（换了人、离开牌桌）：不再管它
      const els = this.root.querySelectorAll<HTMLImageElement>(`img.ffx[data-ffx^="${key}:"]`);
      if (!els.length && now - a.seen > 3000) {
        this.actors.delete(key);
        continue;
      }
      if (els.length) a.seen = now;
      for (const [animId, t] of a.tracks) {
        const show = advance(t.track, t.anim, t.layers, now, this.rnd);
        if (show === t.show) continue;
        t.show = show;
        const on = `${key}:${animId}:${show}`;
        for (const el of els) if (el.dataset.ffx?.startsWith(`${key}:${animId}:`)) el.classList.toggle('on', el.dataset.ffx === on);
      }
    }
    this.arm();
  }
}

const warmed = new Set<string>();
function warm(url: string): Promise<void> {
  if (warmed.has(url) || typeof Image === 'undefined') return Promise.resolve();
  warmed.add(url);
  const img = new Image();
  img.src = url;
  return img.decode().catch(() => {});
}
