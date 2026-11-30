import type { SkillButton } from '../abilities/types';
import './sumireAim.css';

// 弘世堇没有技能栏：自己头像右下角原来的「瞄准·某某」小标签就是按钮（app.ts 的 badgeHtml；3D 没有自己的头像框，挂在自己的名牌上）。
// 第一张打出去之前：小标签描金边，带一个转圈的箭头，点一下换成下一家（data-ui="skill"，和原来技能栏上的「换目标」一样走 pressSkill），
// 鼠标指着弹出说明（点了换成谁）；打出第一张以后就是原来的小标签

type Aim = NonNullable<SkillButton['aim']>;

// 转圈的箭头：点一下换一家
const CYCLE = '<svg class="aim-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.6-3.7"/><path d="M11.8 1.6v3h-3"/></svg>';

// raised：底下还挂着别的小标签（被七姐妹软封印），往上挪一格（.raised 和美穗子的右眼一起用，见 mihokoEye.css）
export function sumireAimHtml(aim: Aim, raised = false): string {
  if (aim.name === null) return '';
  const up = raised ? ' raised' : '';
  if (!aim.can) return `<span class="badge aim-tag${up}">瞄准·${aim.name}</span>`;
  const pop = `<span class="badge-pop"><b>换目标</b><span class="bp-line">点一下改瞄${aim.next}</span><span class="bp-line">下家、对家、上家轮着来</span><span class="bp-line">打第一张之前才能换</span></span>`;
  return `<button class="badge has-pop aim-btn${up}" data-ui="skill" aria-label="瞄准${aim.name}，点一下改瞄${aim.next}">瞄准·${aim.name}${CYCLE}${pop}</button>`;
}
