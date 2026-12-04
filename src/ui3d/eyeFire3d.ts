import * as THREE from 'three';
import { FLAME_TONES, Flame } from '../ui/eyeFlame';
import type { FireView } from '../ui/nellyFire';
import type { Avatar } from './avatar';

// 3D 牌桌上涅莉眼里的火：两只眼睛前面各一块一直对着镜头的小牌子（Sprite），上面每帧现画火
// （eyeFlame.ts，和头像框、睁眼特写同一份画法）。
// 眼睛在哪、多大看模型的虹膜（绑在眼球骨骼上的那些顶点，见 Avatar.eyeSpots），火苗底下那一团对着瞳孔，
// 和睁眼特写里一样高（虹膜高的一倍）。牌子沿着眼睛到镜头的那条线往镜头挪（画面上位置不变），
// 免得陷进眼皮、睫毛、刘海里。眨眼、笑眯了眼，火跟着淡掉；
// 自己的模型在第一人称视角里头是藏起来的，火也一起藏。离得远、画面上眼睛太小时火至少画 MIN_PX 像素高，不然只剩一个亮点。
// 火的光不跟着灯光变暗（toneMapped: false）：屋里暗下来的时候眼睛里的火还是亮的。

const CW = 128; // 画布宽（像素）
const CH = 448; // 画布高：上面留够火往上窜、小火团飘走的地方
const BASE_Y = 400; // 火苗底下那一团的中心离画布顶多远
const R_PX = 18; // 那一团的半径
const H_PX = 100; // 从中心到火尖（平常大小）
const SIZE = { pupil: 1, rise: 1.1, trail: 1 } as const; // 窜火比平常高多少（和睁眼特写一样，别太大）
const TALL = 1.95; // 火苗（平常大小）从中心到火尖是虹膜一半高的几倍（和睁眼特写一样）
const FRONT = 2.2; // 往镜头挪多少（虹膜一半高的几倍）：挪到睫毛、刘海前面
const FRONT_IN = 6; // 只知道眼球骨骼在哪（点在头里面）时挪多少
const MIN_PX = 9;
const MAX_UP = 2.4; // 太小时最多放大几倍

// 系统设了减少动态效果：火不摆、不飘，静静地烧着
const quiet = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
export const reducedMotion = (): boolean => !!quiet?.matches;

export class EyeFire3D {
  private flames: Flame[];
  private parts: { sprite: THREE.Sprite; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D | null; tex: THREE.CanvasTexture; mat: THREE.SpriteMaterial }[] = [];
  private readonly tmp = new THREE.Vector3();
  private readonly cam = new THREE.Vector3();

  constructor(
    readonly avatar: Avatar,
    private parent: THREE.Object3D,
    seed: number,
    reduced: boolean,
  ) {
    this.flames = [0, 1].map((i) => new Flame({ seed: seed + i * 2.3, reduced }));
    for (let i = 0; i < 2; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = CW;
      canvas.height = CH;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: true, toneMapped: false, fog: false });
      const sprite = new THREE.Sprite(mat);
      sprite.center.set(0.5, (CH - BASE_Y) / CH);
      sprite.renderOrder = 6;
      sprite.visible = false;
      parent.add(sprite);
      this.parts.push({ sprite, canvas, ctx: canvas.getContext('2d'), tex, mat });
    }
  }

  // 这一刻的火（now：一下子变成这样，不慢慢烧起来）
  set(view: FireView, now = false): void {
    for (const f of this.flames) {
      f.set(view.level, now);
      f.style = view.style;
      f.tone = FLAME_TONES[view.palette];
    }
  }

  // 和了三倍满那一下：火往上一窜、变成金色
  flare(): void {
    for (const f of this.flames) if (f.level > 0.05) f.flare();
  }

  // 每帧：火动一动，摆到眼睛前面，画上去。viewH：画面多高（CSS 像素）
  update(dt: number, camera: THREE.PerspectiveCamera, viewH: number, wind: number): void {
    for (const f of this.flames) {
      f.wind = wind;
      f.update(dt);
    }
    const eyes = this.avatar.eyeSpots();
    const open = this.avatar.eyeOpen();
    const alpha = Math.min(1, Math.max(0, (open - 0.12) / 0.5));
    if (!eyes || alpha <= 0 || !this.flames.some((f) => f.alive())) {
      for (const p of this.parts) p.sprite.visible = false;
      return;
    }
    camera.getWorldPosition(this.cam);
    const layer = this.avatar.headLayer();
    this.parts.forEach((p, i) => {
      const f = this.flames[i];
      const eye = eyes[i];
      const size = SIZE[f.style];
      // 画布的一个像素在世界里多长：火苗（平常大小）和睁眼特写里一样，是虹膜一半高的 TALL 倍
      let unit = (eye.ry * TALL) / H_PX;
      // 画面上火苗有几个像素高：太小就放大
      const dist = Math.max(0.01, this.cam.distanceTo(eye.at));
      const perUnit = viewH / (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      const px = H_PX * size * unit * perUnit;
      if (px > 0 && px < MIN_PX * size) unit *= Math.min(MAX_UP, (MIN_PX * size) / px);
      // 沿着眼睛到镜头的那条线往镜头挪
      this.tmp
        .copy(this.cam)
        .sub(eye.at)
        .normalize()
        .multiplyScalar(eye.ry * (eye.inside ? FRONT_IN : FRONT))
        .add(eye.at);
      p.sprite.position.copy(this.parent.worldToLocal(this.tmp));
      p.sprite.scale.set(CW * unit, CH * unit, 1);
      p.sprite.layers.set(layer);
      p.mat.opacity = alpha;
      p.sprite.visible = f.alive();
      const ctx = p.ctx;
      if (!ctx || !p.sprite.visible) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, CW, CH);
      f.draw(ctx, CW / 2, BASE_Y, R_PX, H_PX * size);
      p.tex.needsUpdate = true;
    });
  }

  dispose(): void {
    for (const p of this.parts) {
      this.parent.remove(p.sprite);
      p.tex.dispose();
      p.mat.dispose();
    }
    this.parts = [];
  }
}
