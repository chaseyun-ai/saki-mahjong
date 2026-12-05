import './teruWind.css';

// 宫永照连续和了的计数器（打点递增的连和；原来的天梯还用头像旁边的宝塔，见 app.ts 的 towerHtml）。
// 自己打照：头像上面一股龙卷风（teruWindHtml），和一次多一圈、越卷越高，和旋风自摸是同一样东西；
//   底下一枚标签写连和几次、这一局要超过多少点，再下面八颗叽叽叽；没起胡、连和断了时风散掉，只剩标签。
// 别家的照：头像上一枚小标签（teruTagHtml），写连和几次、要超过多少点；3D 里别家没有头像框，挂在名牌里。
// 两种指着（手机上点）都弹出每一次和了多少点、叽叽叽几次。
// 牌桌每有动静就整个重画，转着的风、闪着的那一圈照着时钟接着放（animation-delay 取负的），不从头来。

export interface TeruCount {
  level: number; // 连和了几次（0 是没起胡，最多 8）
  last: number; // 上一次和了多少点：这一局要比它高
  streak: number[]; // 这一轮每一次和了多少点
  kiki: number; // 叽叽叽：自摸了几次
  kikiMax: number; // 满几次下一局九莲宝灯
  broke: string | null; // 上一次连和断掉的原因
}

// 画几圈风：一次连和一圈，最多八圈
const RINGS = 8;
// 龙卷风的画布（电脑上的像素；手机上整个缩小，见 teruWind.css）：最下面一圈多宽、每一圈宽多少、圈和圈隔多远
const FUNNEL = { w: 86, r0: 8.5, dr: 4.2, gap: 10, flat: 0.3 };

// 转一圈、晃一下、闪一下各多久（秒）；照着时钟接着放
const phase = (period: number): string => `${(-((Date.now() / 1000) % period)).toFixed(3)}s`;
const SWAY = 3.2;
const BLINK = 1.3;

// 弹出来的说明：标题和几行字
export function teruCountPop(v: TeruCount): { title: string; lines: string[] } {
  const kiki =
    v.kiki >= v.kikiMax
      ? `叽叽叽 ${v.kikiMax}/${v.kikiMax}：下一局配牌就是九莲宝灯的听牌`
      : `叽叽叽 ${v.kiki}/${v.kikiMax}：自摸满 ${v.kikiMax} 次，下一局配牌九莲宝灯听牌`;
  if (!v.level) {
    return v.broke
      ? { title: '连和断了', lines: [`${v.broke}。和多少点都算重新起胡`, kiki] }
      : { title: '还没起胡', lines: ['和多少点都算，越便宜后面越好接', kiki] };
  }
  const lines = [`这一局要和出比 ${v.last} 点高的才接得上（本场、立直棒不算）`, kiki];
  if (v.streak.length) lines.unshift(v.streak.join(' → '));
  return { title: `连和 ${v.level} 次`, lines };
}

const popHtml = (v: TeruCount, cls: string): string => {
  const { title, lines } = teruCountPop(v);
  return `<span class="${cls}"><b>${title}</b>${lines.map((l) => `<span class="bp-line">${l}</span>`).join('')}</span>`;
};

// 标签里的字：连和几次、要超过多少；没起胡、断了各一句（wide：自己头像上面那一枚地方够，后面多写半句）
const chipText = (v: TeruCount, wide = false): string => {
  if (v.level) return `<b>${v.level}</b>连和<em>&gt;${v.last}</em>`;
  const more = wide ? `<span class="tw-sub">${v.broke ? '重新起胡' : '多少点都行'}</span>` : '';
  return `${v.broke ? '连和断了' : '起胡'}${more}`;
};

// 龙卷风：一圈一圈往上摞，越往上越宽；最上面再虚着闪一圈，是下一次和了要添的那一圈（满八圈就没有了）
function funnelSvg(level: number): string {
  const n = Math.min(level, RINGS);
  if (n <= 0) return '';
  const { w, r0, dr, gap, flat } = FUNNEL;
  const more = n < RINGS ? 1 : 0;
  const top = n - 1 + more;
  const h = Math.round(8 + top * gap + (r0 + top * dr) * flat + 3);
  const cx = w / 2;
  const y = (k: number): number => h - 5 - k * gap;
  const r = (k: number): number => r0 + k * dr;
  const f = (x: number): string => x.toFixed(1);
  const parts: string[] = [
    '<defs><linearGradient id="tw-cone" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#b9b2ff" stop-opacity="0.05"/><stop offset="1" stop-color="#e9e6ff" stop-opacity="0.3"/></linearGradient></defs>',
    `<path class="tw-cone" d="M${f(cx - r0 * 0.5)} ${h - 2} L${f(cx - r(n - 1))} ${f(y(n - 1))} A${f(r(n - 1))} ${f(r(n - 1) * flat)} 0 0 1 ${f(cx + r(n - 1))} ${f(y(n - 1))} L${f(cx + r0 * 0.5)} ${h - 2} Z"/>`,
  ];
  for (let k = 0; k < n; k++) {
    const at = `cx="${f(cx)}" cy="${f(y(k))}" rx="${f(r(k))}" ry="${f(r(k) * flat)}"`;
    // 越往上转得越慢一点，一圈一圈错开
    const t = 1.1 + k * 0.16;
    parts.push(`<ellipse class="tw-back" ${at}/>`);
    parts.push(`<ellipse class="tw-arc${k === n - 1 ? ' top' : ''}" pathLength="100" style="--t:${t.toFixed(2)}s;--d:${phase(t)}" ${at}/>`);
  }
  if (more) parts.push(`<ellipse class="tw-next" style="--d:${phase(BLINK)}" cx="${f(cx)}" cy="${f(y(n))}" rx="${f(r(n))}" ry="${f(r(n) * flat)}"/>`);
  return `<svg class="tw-fun" viewBox="0 0 ${w} ${h}" style="--h:${h};--d:${phase(SWAY)}" aria-hidden="true">${parts.join('')}</svg>`;
}

// 自己打照：头像上面的龙卷风、标签、八颗叽叽叽
export function teruWindHtml(v: TeruCount): string {
  const pips = Array.from({ length: v.kikiMax }, (_, i) => `<i${i < v.kiki ? ' class="on"' : ''}></i>`).join('');
  const cls = `teru-wind${v.level ? '' : v.broke ? ' broken' : ' idle'}`;
  return `<span class="${cls}" tabindex="0" aria-label="${teruCountPop(v).title}">${funnelSvg(v.level)}<span class="tw-chip">${chipText(v, true)}</span><span class="tw-kiki${v.kiki >= v.kikiMax ? ' full' : ''}">${pips}</span>${popHtml(v, 'tw-pop')}</span>`;
}

// 别家的照：头像上的小标签（和别人的能力小标签同一个位置）；plate 是 3D 里挂在名牌里的那一枚
export function teruTagHtml(v: TeruCount, plate = false): string {
  const cls = `${plate ? 'teru-tag tt-plate' : 'badge teru-tag'} has-pop${v.level ? '' : v.broke ? ' broken' : ' idle'}`;
  return `<span class="${cls}" tabindex="0" aria-label="${teruCountPop(v).title}">${chipText(v)}${popHtml(v, 'badge-pop')}</span>`;
}
