import * as THREE from 'three';

// 大星淡两个主动技能挂在桌上的东西（2.5D、3D；2D 的简化版在 ui/app.ts 和 style.css）：
// - 高维领域：别人的能力被压住、摸牌被挡掉的那一下，牌上闪一个紫色的封印。
//   黑暗从牌桌脚下涨上来、把场地吞掉在 voidDark.ts；牌桌上不再铺网格、不挂四维立方体
// - 加速驱动：另外三家的牌河上方各悬一个慢慢转的粉紫色准星，挂到这一局结束
// 引力波的波纹、加速驱动那一下的拉线是整幅画面的后期（warpFx.ts）；流星、闪光用 starFx.ts 和 effects.ts 现成的

function canvasTexture(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const c = cv.getContext('2d')!;
  c.translate(size / 2, size / 2);
  draw(c, size / 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 封印：两圈环、八角星、中间一个「封」字
function sealTexture(): THREE.CanvasTexture {
  return canvasTexture(256, (c, s) => {
    c.strokeStyle = '#c9a8ff';
    c.fillStyle = '#e8dcff';
    c.shadowColor = '#8a5cff';
    c.shadowBlur = 14;
    c.lineWidth = 5;
    c.beginPath();
    c.arc(0, 0, s * 0.86, 0, Math.PI * 2);
    c.stroke();
    c.lineWidth = 2;
    c.beginPath();
    c.arc(0, 0, s * 0.74, 0, Math.PI * 2);
    c.stroke();
    for (let k = 0; k < 2; k++) {
      c.save();
      c.rotate((k * Math.PI) / 4);
      c.lineWidth = 3;
      c.strokeRect(-s * 0.5, -s * 0.5, s, s);
      c.restore();
    }
    for (let i = 0; i < 8; i++) {
      c.save();
      c.rotate((i * Math.PI) / 4 + Math.PI / 8);
      c.fillRect(-2, -s * 0.86, 4, s * 0.12);
      c.restore();
    }
    c.font = `bold ${Math.round(s * 0.62)}px "Noto Serif SC", "Songti SC", "SimSun", serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('封', 0, s * 0.03);
  });
}

// 准星：一圈断开的环、里面一圈细环、四个朝里的刻度、正中一个小菱形
function reticleTexture(): THREE.CanvasTexture {
  return canvasTexture(256, (c, s) => {
    c.shadowColor = '#ff5fc8';
    c.shadowBlur = 12;
    c.strokeStyle = '#ff9ae0';
    c.lineWidth = 6;
    for (let i = 0; i < 4; i++) {
      c.beginPath();
      c.arc(0, 0, s * 0.82, (i * Math.PI) / 2 + 0.22, ((i + 1) * Math.PI) / 2 - 0.22);
      c.stroke();
    }
    c.strokeStyle = '#c9a0ff';
    c.lineWidth = 2;
    c.setLineDash([10, 9]);
    c.beginPath();
    c.arc(0, 0, s * 0.6, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    c.fillStyle = '#ffd0f0';
    for (let i = 0; i < 4; i++) {
      c.save();
      c.rotate((i * Math.PI) / 2);
      c.beginPath();
      c.moveTo(0, -s * 0.95);
      c.lineTo(s * 0.06, -s * 0.7);
      c.lineTo(-s * 0.06, -s * 0.7);
      c.fill();
      c.fillRect(-1.5, -s * 0.42, 3, s * 0.22);
      c.restore();
    }
    c.rotate(Math.PI / 4);
    c.fillRect(-s * 0.05, -s * 0.05, s * 0.1, s * 0.1);
  });
}

interface Seal {
  sprite: THREE.Sprite;
  t: number;
  delay: number;
  size: number;
}

export class AwaiFx {
  readonly group = new THREE.Group();
  private scale: number;
  private t = 0;
  // 高维领域的封印
  private sealTex: THREE.Texture | null = null;
  private seals: Seal[] = [];
  // 加速驱动
  private reticleTex: THREE.Texture | null = null;
  private reticles: THREE.Mesh[] = [];
  private reticleA = 0;
  private reticleOn = false;
  private reticleCount = 0;

  // scale：东西画多大（2.5D 是 1，3D 略小）
  constructor(scale = 1) {
    this.scale = scale;
  }

  // 封印：在 at 闪一下（delay 秒以后）
  seal(at: THREE.Vector3, size = 2.2, delay = 0): void {
    this.sealTex ??= sealTexture();
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.sealTex, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    sprite.position.copy(at);
    sprite.renderOrder = 9;
    sprite.visible = false;
    this.group.add(sprite);
    this.seals.push({ sprite, t: 0, delay, size: size * this.scale });
  }

  // 加速驱动的准星挂在哪几个点上（一般三个：另外三家的牌河上方）；null 收起来
  setReticles(points: THREE.Vector3[] | null): void {
    this.reticleOn = !!points;
    if (!points) return;
    this.reticleTex ??= reticleTexture();
    while (this.reticles.length < points.length) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: this.reticleTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }),
      );
      m.renderOrder = 5;
      this.reticles.push(m);
      this.group.add(m);
    }
    this.reticleCount = points.length;
    points.forEach((p, i) => this.reticles[i].position.copy(p));
  }

  // 一局结束：全收起来（不等淡出）
  clear(): void {
    this.reticleOn = false;
    this.reticleA = 0;
    for (const m of this.reticles) m.visible = false;
    for (const s of this.seals) {
      s.sprite.removeFromParent();
      s.sprite.material.dispose();
    }
    this.seals.length = 0;
  }

  update(dt: number): void {
    this.t += dt;
    // 封印：盖下来、停一下、散掉
    for (let i = this.seals.length - 1; i >= 0; i--) {
      const s = this.seals[i];
      if (s.delay > 0) {
        s.delay -= dt;
        continue;
      }
      s.t += dt;
      const k = s.t / 1.1;
      if (k >= 1) {
        s.sprite.removeFromParent();
        s.sprite.material.dispose();
        this.seals.splice(i, 1);
        continue;
      }
      s.sprite.visible = true;
      const stamp = 1 + 0.9 * Math.exp(-s.t * 14);
      s.sprite.scale.setScalar(s.size * stamp * (1 + 0.25 * Math.max(0, k - 0.7) / 0.3));
      s.sprite.material.opacity = Math.min(1, s.t / 0.07) * (k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4);
      s.sprite.material.rotation = -0.5 * Math.exp(-s.t * 9);
    }
    // 准星
    this.reticleA += ((this.reticleOn ? 1 : 0) - this.reticleA) * Math.min(1, dt * 4);
    if (!this.reticleOn && this.reticleA < 0.004) this.reticleA = 0;
    this.reticles.forEach((m, i) => {
      m.visible = i < this.reticleCount && this.reticleA > 0;
      if (!m.visible) return;
      // 刚挂上时从大圈收到位；之后慢慢转，轻轻一缩一放
      const lock = 1 + 1.4 * (1 - this.reticleA) + 0.05 * Math.sin(this.t * 2.3 + i * 2.1);
      m.scale.setScalar(2.7 * this.scale * lock);
      m.rotation.y = this.t * 0.5 * (i % 2 ? -1 : 1) + i;
      (m.material as THREE.MeshBasicMaterial).opacity = this.reticleA * (0.7 + 0.2 * Math.sin(this.t * 3.1 + i));
    });
  }

  dispose(): void {
    this.clear();
    this.sealTex?.dispose();
    this.reticleTex?.dispose();
    for (const m of this.reticles) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
