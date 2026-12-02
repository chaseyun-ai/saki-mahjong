import { TOKI } from '../abilities/toki';
import './tokiEnergy.css';

// 园城寺怜的二巡、三巡先见还剩几点：挂在自己头像左上角的一圈绿色圆弧，一场 TOKI.energy 格（看第二巡用一格，看第三巡再用两格，用掉不回来）。
// 剩下的格子亮绿色，用掉的变暗；正中写还剩几点。用光了换成一只灰色的眼睛加一道斜杠。
// 指着（手机上点一下）弹出说明，一句一行。挂法和透华的水一样（app.ts 的 tokiEnergyHtml：2.5D、2D 的头像框，网麻卡片，3D 名牌上的圆头像）

// 圆心 (18,18)，半径 14：从正上方起顺时针排 max 段，段与段之间留一道缝
const R = 14;
const GAP = 9; // 缝宽（度）
const pt = (deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return `${(18 + R * Math.cos(a)).toFixed(2)} ${(18 + R * Math.sin(a)).toFixed(2)}`;
};
const arc = (from: number, to: number) => `M${pt(from)}A${R} ${R} 0 0 1 ${pt(to)}`;

// 灰色的眼睛加一道斜杠：用光了
const EYE_OFF =
  '<svg class="te-eye" viewBox="0 0 36 36" aria-hidden="true"><circle class="te-bg" cx="18" cy="18" r="17"/><path class="te-lid" d="M6 18c3.4-5.2 7.6-7.8 12-7.8s8.6 2.6 12 7.8c-3.4 5.2-7.6 7.8-12 7.8S9.4 23.2 6 18z"/><circle class="te-iris" cx="18" cy="18" r="3.6"/><path class="te-slash" d="M9 28L27 8"/></svg>';

export function tokiEnergyLines(left: number): string[] {
  const max = TOKI.energy;
  if (left <= 0) return [`${max} 点用光了：这一场不能再看第二巡、第三巡`, '「看下一巡」照样能用'];
  return [`还剩 ${left} 点（一场 ${max} 点，用掉不回来）`, '「看下一巡」不花点', `看完接着看第二巡花 ${TOKI.cost[2]} 点`, `再接着看第三巡花 ${TOKI.cost[3]} 点`];
}

export function tokiEnergyHtml(left: number): string {
  const max = TOKI.energy;
  const lines = tokiEnergyLines(left);
  const pop = `<span class="badge-pop"><b>二巡、三巡先见</b>${lines.map((l) => `<span class="bp-line">${l}</span>`).join('')}</span>`;
  if (left <= 0) return `<span class="tk-energy out" tabindex="0" aria-label="${lines[0]}">${EYE_OFF}${pop}</span>`;
  const step = 360 / max;
  const segs = Array.from({ length: max }, (_, i) => `<path class="${i < left ? 'on' : 'off'}" d="${arc(i * step + GAP / 2, (i + 1) * step - GAP / 2)}"/>`).join('');
  return `<span class="tk-energy" tabindex="0" aria-label="${lines[0]}"><svg class="te-ring" viewBox="0 0 36 36" aria-hidden="true"><circle class="te-bg" cx="18" cy="18" r="17"/>${segs}</svg><span class="te-n">${left}</span>${pop}</span>`;
}

// 第三巡：画面裂开。一道道裂纹从画面中间偏上一点往外放射（中间留一小圈不裂，牌河还看得清），再加两圈断断续续的环纹。
// 用固定的种子画，每次裂的样子一样；视框 100×100 拉满整个画面，线宽不跟着拉（vector-effect）。
// 进第三巡时裂纹从中间一圈圈往外爬满（tokiEnergy.css 的 toki-crack-grow）
function crackPaths(): string[] {
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const cx = 50;
  const cy = 44;
  const out: string[] = [];
  const rays = 11;
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2 + rnd() * 0.35;
    let r = 7 + rnd() * 3;
    let x = cx + Math.cos(a) * r;
    let y = cy + Math.sin(a) * r;
    let d = `M${x.toFixed(1)} ${y.toFixed(1)}`;
    let ang = a;
    while (r < 95) {
      r += 9 + rnd() * 12;
      ang += (rnd() - 0.5) * 0.45;
      x = cx + Math.cos(ang) * r;
      y = cy + Math.sin(ang) * r;
      d += `L${x.toFixed(1)} ${y.toFixed(1)}`;
      // 有时候岔出一小截
      if (rnd() < 0.3) {
        const b = ang + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.4);
        const l = 6 + rnd() * 8;
        out.push(`M${x.toFixed(1)} ${y.toFixed(1)}L${(x + Math.cos(b) * l).toFixed(1)} ${(y + Math.sin(b) * l).toFixed(1)}`);
      }
    }
    out.push(d);
  }
  // 两圈断断续续的环纹
  for (const ring of [16, 31]) {
    for (let i = 0; i < rays; i++) {
      if (rnd() < 0.45) continue;
      const a0 = (i / rays) * Math.PI * 2 + rnd() * 0.2;
      const a1 = a0 + ((Math.PI * 2) / rays) * (0.5 + rnd() * 0.4);
      const r0 = ring + (rnd() - 0.5) * 4;
      const r1 = ring + (rnd() - 0.5) * 4;
      out.push(`M${(cx + Math.cos(a0) * r0).toFixed(1)} ${(cy + Math.sin(a0) * r0).toFixed(1)}L${(cx + Math.cos(a1) * r1).toFixed(1)} ${(cy + Math.sin(a1) * r1).toFixed(1)}`);
    }
  }
  return out;
}

let crackSvg = '';
export function tokiCrackHtml(): string {
  if (!crackSvg) {
    // 每道裂纹画两遍：底下一道粗的暗线（裂缝），上面一道细的亮线（透出来的绿光）
    const d = crackPaths().join('');
    crackSvg = `<div class="crack" aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path class="ck-under" d="${d}"/><path class="ck-line" d="${d}"/></svg></div>`;
  }
  return crackSvg;
}

// 牌桌外面那一层（2D 的 .stage、3D 的 .stage3d）：看第几巡就套上 deep、deep2、deep3；第三巡放进裂纹那一层
export function syncTokiDepth(stage: Element | null | undefined, round: number): void {
  if (!stage) return;
  stage.classList.toggle('deep', round >= 1);
  stage.classList.toggle('deep2', round >= 2);
  stage.classList.toggle('deep3', round >= 3);
  const has = stage.querySelector(':scope > .crack');
  if (round >= 3 && !has) stage.insertAdjacentHTML('beforeend', tokiCrackHtml());
  if (round < 3 && has) has.remove();
}
