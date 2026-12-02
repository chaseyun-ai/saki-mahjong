import type * as THREE from 'three';
import { type HarvestTimes, spanT } from '../ui/harvestPlan';

// 涉谷尧深「收获时期」在 3D、2.5D 牌桌里的那一半（分镜见 ui/harvestPlan.ts，整段演出画在 ui/harvestCut.ts 盖住页面的那一层）：
// 开头桌布泛出荧光，亮成一片发白的水色（那一层这时才慢慢盖上来）；收场时那一层淡掉，底下的桌布还亮着，再褪回原色。
// 桌布材质里加几行（HarvestTint），亮多少按演出走到第几毫秒算，跳过、重放都对得上。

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

// 桌布亮了多少（按演出走到第 ms 毫秒）：开头亮起来，收场的后一半褪掉
export function harvestTintAt(ms: number, t: HarvestTimes): number {
  return 0.92 * spanT(t.tint, ms) * (1 - spanT([t.out[0] + (t.out[1] - t.out[0]) * 0.5, t.out[1]], ms));
}
