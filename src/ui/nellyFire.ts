import type { Game } from '../engine/game';
import { NELLY_FIRE, type NellyFire, nellyFire } from '../abilities/nelly';
import type { FlamePalette, FlameStyle } from './eyeFlame';

// 涅莉眼中的火，画面上这一刻该画成什么样（头像框 portraitFire.ts、睁眼特写 eyeShot.ts、3D ui3d/eyeFire3d.ts 都照这个）。
// 这一局的运势怎么换成火的大小见 abilities/nelly.ts 的 nellyFire。
// 平时是「瞳火」（瞳孔本身是一团白火，火尖刚好窜过上睫毛）；她自己正红（三倍满的局）时换「窜火」：高一截的红火，带光晕、火星；
// 紫峰那一局是紫火。和了那一下火往上一窜、变成金色（eyeFlame.ts 的 Flame.flare）。

export interface FireView {
  level: number; // 火多大：0 灭（灭的时候冒一缕烟），1 平常
  style: FlameStyle;
  palette: FlamePalette;
}

// 别人的涅莉（不是你在打的那一位）眼里的火怎么给你看：
//   full  和她自己看到的一样：正红是红色的窜火、紫峰是紫色的窜火；
//   plain 有火、跟着运势变大变小，但正红、紫峰的局看着和运势好的局一样（电脑的涅莉本来就不报这一局押没押运势）；
//   none  别人的涅莉眼里没有火
export const NELLY_FIRE_SHOW: { others: 'full' | 'plain' | 'none' } = { others: 'plain' };

// 这个座位这一刻的火：undefined 是这个座位没有火可画（不是涅莉、别人的火不给看），null 是局与局之间（照上一刻的留着）。
// force：测试场景里直接指定这一局的火（nellyFireTest.ts），不看牌局
export function fireView(g: Game, seat: number, own: boolean, force?: NellyFire | null): FireView | null | undefined {
  if (g.abilities[seat]?.id !== 'nelly') return undefined;
  const show = own ? 'full' : NELLY_FIRE_SHOW.others;
  if (show === 'none') return undefined;
  const f = force ?? nellyFire(g, seat);
  if (!f) return null;
  if (show === 'plain') return { level: Math.min(f.level, NELLY_FIRE.high), style: 'pupil', palette: 'white' };
  return { level: f.level, style: f.big ? 'rise' : 'pupil', palette: f.purple ? 'purple' : f.big ? 'red' : 'white' };
}

// 她这一局和了三倍满的那一下，火往上一窜、变成金色（和牌是大家都看得到的，别人的涅莉也窜）
export function fireFlares(g: Game, seat: number, force?: NellyFire | null): boolean {
  return g.abilities[seat]?.id === 'nelly' && !!(force ?? nellyFire(g, seat))?.big;
}
