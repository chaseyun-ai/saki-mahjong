import type { SkillButton } from '../abilities/types';
import './mihokoEye.css';

// 福路美穗子没有技能栏：右眼挂在自己头像右下角，就是原来挂「右眼2」小标签的地方（app.ts 的 badgeHtml；3D 没有自己的头像框，挂在自己的名牌上）。
// 这一场还能睁：一个带闭着的眼睛的「睁开右眼」按钮（data-ui="skill"，和原来技能栏上的按钮一样走 pressSkill；现在按不了时灰着）；
// 睁着：带睁开的眼睛的「右眼 N」小标签；这一场睁过了：什么都不挂。
// 鼠标指着（手机上点一下）弹出说明和四种牌背的颜色，和别的小标签一样用 .badge-pop

type Eye = NonNullable<SkillButton['eye']>;

const LASHES = [
  [-13, 3, -16, 7],
  [-7, 5, -8, 10],
  [0, 6, 0, 11],
  [7, 5, 8, 10],
  [13, 3, 16, 7],
]
  .map(([x1, y1, x2, y2]) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`)
  .join('');
// 闭着：一道弧加几根睫毛
const SHUT = `<svg class="eye-ico shut" viewBox="-20 -12 40 24" aria-hidden="true"><path class="line" d="M-17 0Q0 9 17 0"/><g class="lash">${LASHES}</g></svg>`;
// 睁着：蓝色的瞳孔
const OPEN =
  '<svg class="eye-ico open" viewBox="-20 -12 40 24" aria-hidden="true"><path class="lid" d="M-17 0Q0-14 17 0Q0 14-17 0Z"/><circle class="iris" r="7"/><circle class="pupil" r="3"/><circle class="hl" cx="-2.4" cy="-2.6" r="1.4"/></svg>';

// 四种牌背的颜色各是哪种花色（万红、筒蓝、索绿、字牌白，和 tile.ts 的 tintOf 一样）
const SUITS = [
  ['m', '万'],
  ['p', '筒'],
  ['s', '索'],
  ['z', '字'],
] as const;
const LEGEND = `<span class="eye-legend">${SUITS.map(([t, n]) => `<i class="tile back t-mini tint tint-${t}"></i><em>${n}</em>`).join('')}</span>`;

const pop = (title: string, line: string) =>
  `<span class="badge-pop"><b>${title}</b><span class="bp-line">${line}</span><span class="bp-line">别人的牌背按花色上色：</span>${LEGEND}</span>`;

// raised：底下还挂着别的小标签（被七姐妹软封印时照样能睁），往上挪一格
export function mihokoEyeHtml(eye: Eye, raised = false): string {
  if (eye.state === 'used') return '';
  const up = raised ? ' raised' : '';
  if (eye.state === 'open') {
    const left = eye.left === 1 ? '这是最后一局（连庄不算）' : `算上这一局还剩 ${eye.left} 局（连庄不算）`;
    return `<span class="badge has-pop eye-badge${up}" tabindex="0" aria-label="右眼睁着，${left}">${OPEN}右眼 ${eye.left}${pop('右眼睁着', left)}</span>`;
  }
  const can = eye.state === 'can';
  const line = `一场只能睁一次，睁开以后维持 ${eye.hands} 局（连庄不算）`;
  return `<button class="badge has-pop eye-btn${up}" data-ui="skill" aria-label="睁开右眼"${can ? '' : ' disabled'}>${SHUT}睁开右眼${pop('睁开右眼', can ? line : `${line}。摸牌、打牌的时候才能睁`)}</button>`;
}
