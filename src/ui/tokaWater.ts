import { TOKA_CHISUI_TIP } from '../abilities/toka';
import type { SkillButton } from '../abilities/types';
import './tokaWater.css';

// 龙门渊透华没有技能栏：四家点数变动多少，自己头像里的水就涨多高，涨满了下一局起治水
// （app.ts 的 badgeHtml；3D 没有自己的头像框，水放在自己名牌上的圆头像里）。
// 水面是平的，不起浪（治水：牌局平静如水）。平时不写数，鼠标指着头像（手机上点一下）弹出还差多少，一句一行。
// 治水的时候头像里不放水（牌桌铺水、头像换成发动能力那张，和原来一样），头像上挂原来的「治水」小标签，
// 指着弹出说明（tokaOnTagHtml；别人看到的「治水」是 toka.ts 的 badgeTip，说的一样）

type Water = NonNullable<SkillButton['water']>;

const wan = (v: number) => (v / 10000).toFixed(1);

// 指着头像弹出的说明：原来技能栏底下那行灰字和治水是什么都在这里
export function tokaWaterLines(w: Water): string[] {
  if (w.next) return [`点数变动 ${wan(w.moved)} 万，够 ${w.max / 10000} 万了`, '下一局起进入治水，一直到终局', '吃碰杠几乎不出现，别人自摸减半'];
  return [`点数变动 ${wan(w.moved)} 万，再 ${wan(w.max - w.moved)} 万进入治水`, '四家一起算，一家加、一家减只算一次', '进了以后，下一局起一直到终局', '吃碰杠几乎不出现，别人自摸减半'];
}

export function tokaWaterHtml(w: Water): string {
  if (w.on) return '';
  const lv = Math.max(0, Math.min(1, w.moved / w.max));
  const lines = tokaWaterLines(w);
  const pop = `<span class="badge-pop"><b>治水</b>${lines.map((l) => `<span class="bp-line">${l}</span>`).join('')}</span>`;
  // 水：tw-body 是水身，tw-surf 是水面（一道亮线，底下一条水面下的反光）
  return `<span class="tk-water${lv > 0 ? '' : ' dry'}${w.next ? ' full' : ''}" style="--lv:${lv.toFixed(3)}" tabindex="0" aria-label="${lines[0]}"><span class="tw-tank" aria-hidden="true"><i class="tw-body"></i><i class="tw-surf"></i></span>${pop}</span>`;
}

// 治水的时候自己头像上的「治水」小标签：指着（手机上点一下）弹出说明，一句一行。
// raised：底下还挂着别的小标签（被七姐妹软封印），往上挪一格（.raised 见 mihokoEye.css）
export function tokaOnTagHtml(raised = false): string {
  const t = TOKA_CHISUI_TIP;
  const pop = `<span class="badge-pop"><b>${t.title}</b>${t.lines.map((l) => `<span class="bp-line">${l}</span>`).join('')}</span>`;
  return `<span class="badge has-pop tk-on${raised ? ' raised' : ''}" tabindex="0" aria-label="${t.title}">治水${pop}</span>`;
}
