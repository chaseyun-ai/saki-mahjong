import { AIM_SUITS } from '../abilities/sumire';
import type { SkillButton } from '../abilities/types';
import { suitName } from './sumireMark';
import './sumireAim.css';

// 弘世堇没有技能栏：自己头像右下角原来的「瞄准·某某」小标签就是按钮（app.ts 的 badgeHtml；3D 没有自己的头像框，挂在自己的名牌上）。
// 第一张打出去之前：小标签描金边，带一个转圈的箭头，点一下换成下一家（data-ui="skill"，和原来技能栏上的「换目标」一样走 pressSkill），
// 鼠标指着弹出说明（点了换成谁）；打出第一张以后就是原来的小标签（指着弹出她读到了什么）。
// 名字后面一小块是她猜那家多半会打的那一类牌；拉满弓了小标签描金边（那家头像上的靶子见 sumireMark.ts）

type Aim = NonNullable<SkillButton['aim']>;

// 转圈的箭头：点一下换一家
const CYCLE = '<svg class="aim-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.6-3.7"/><path d="M11.8 1.6v3h-3"/></svg>';

// 猜的那一类牌：名字后面一小块，颜色和那家头像上的靶心一样（万红、筒蓝、索绿、字白，见 sumireMark.css）
const suitChip = (aim: Aim) => (aim.suit === null || aim.suit === undefined ? '' : `<i class="aim-suit s${aim.suit}">${AIM_SUITS[aim.suit]}</i>`);

// 打出第一张以后：小标签指着弹出她读到了什么、拉满弓了没有
function aimPop(aim: Aim): string {
  if (aim.suit === null || aim.suit === undefined) return '';
  const s = suitName(aim.suit);
  const lines = [`猜${aim.name}接下来多半会打${s}`, aim.drawn === 2 ? '你听的正是那家接下来会打的牌' : aim.drawn === 1 ? `你听的牌里有${s}：拉满弓了` : `手牌往听${s}发展`];
  return `<span class="badge-pop"><b>狙击</b>${lines.map((l) => `<span class="bp-line">${l}</span>`).join('')}</span>`;
}

// raised：底下还挂着别的小标签（被七姐妹软封印），往上挪一格（.raised 和美穗子的右眼一起用，见 mihokoEye.css）
export function sumireAimHtml(aim: Aim, raised = false): string {
  if (aim.name === null) return '';
  const up = raised ? ' raised' : '';
  const drawn = aim.drawn ? ' drawn' : '';
  if (!aim.can) {
    const pop = aimPop(aim);
    if (!pop) return `<span class="badge aim-tag${up}">瞄准·${aim.name}</span>`;
    return `<span class="badge has-pop aim-tag${drawn}${up}" tabindex="0" aria-label="瞄准${aim.name}">瞄准·${aim.name}${suitChip(aim)}${pop}</span>`;
  }
  const pop = `<span class="badge-pop"><b>换目标</b><span class="bp-line">点一下改瞄${aim.next}</span><span class="bp-line">下家、对家、上家轮着来</span><span class="bp-line">打第一张之前才能换</span></span>`;
  return `<button class="badge has-pop aim-btn${up}" data-ui="skill" aria-label="瞄准${aim.name}，点一下改瞄${aim.next}">瞄准·${aim.name}${suitChip(aim)}${CYCLE}${pop}</button>`;
}
