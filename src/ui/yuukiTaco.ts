import type { SkillButton } from '../abilities/types';
import './yuukiTaco.css';

// 片冈优希没有技能栏：自己头像右上角挂一个塔可饼（app.ts 的 ownTagHtml；3D 没有自己的头像框，挂在自己的名牌上）。
// 还没吃：一整个塔可饼；这一局吃了：咬掉一口，蓝光、一缕东风，下面写「这一局」；吃过了：只剩包装纸。
// 指着（手机上点一下）弹出说明（和别的小标签一样用 .badge-pop）。
// 南场发牌前问吃不吃：塔可饼一跳一跳，旁边冒一句「南一局 · 吃塔可饼吗？」和两个按钮（代替那一大块发牌前的面板）

type Taco = NonNullable<SkillButton['taco']>;

let ids = 0;

// 塔可饼：饼皮、生菜、番茄、肉；bite 咬掉右上角一口（遮罩的 id 每次换一个，同一页上有几个也不打架）
function tacoSvg(bite: boolean): string {
  const id = `yt-bite-${ids++}`;
  const mask = bite ? `<mask id="${id}"><rect width="64" height="44" fill="#fff"/><circle cx="60" cy="17" r="8"/><circle cx="53" cy="9" r="6.5"/><circle cx="62" cy="29" r="5"/></mask>` : '';
  return (
    `<svg class="yt-ico" viewBox="0 0 64 44" aria-hidden="true">${mask}<g${bite ? ` mask="url(#${id})"` : ''}>` +
    '<path d="M5 19A27 23 0 0 0 59 19Z" fill="#e3a13a"/>' +
    '<path d="M6 20C8 10 13 9 16 15C18 6 24 6 27 13C29 5 36 5 38 13C40 6 46 6 48 14C51 8 56 10 58 20Z" fill="#5fbf45" stroke="#3d8f2a" stroke-width="0.8"/>' +
    '<g fill="#e5483b" stroke="#a8261c" stroke-width="0.6"><circle cx="19" cy="13.5" r="3.4"/><circle cx="32" cy="11.5" r="3.6"/><circle cx="45" cy="13.5" r="3.2"/></g>' +
    '<path d="M8 19Q32 13.5 56 19L56 22Q32 16.5 8 22Z" fill="#8a4b24"/>' +
    '<path d="M3 20.5A29 21.5 0 0 0 61 20.5Q32 26.5 3 20.5Z" fill="#f5c651" stroke="#b97a1d" stroke-width="1.6"/>' +
    '<g fill="#d9952f"><circle cx="17" cy="30" r="1.5"/><circle cx="27" cy="36" r="1.3"/><circle cx="40" cy="33" r="1.6"/><circle cx="49" cy="28" r="1.2"/><circle cx="33" cy="28.5" r="1.1"/></g>' +
    '</g></svg>'
  );
}

// 吃完了：揉皱的包装纸，上面几粒碎屑
const WRAPPER =
  '<svg class="yt-ico" viewBox="0 0 64 44" aria-hidden="true"><path d="M6 22Q12 14 20 21Q27 13 34 21Q42 14 48 21Q55 15 58 22L54 40Q32 46 10 40Z" fill="#cfd2d6" stroke="#8b9096" stroke-width="1.4"/>' +
  '<path d="M14 27L50 27M16 33L48 33" stroke="#a7acb2" stroke-width="1.2"/><g fill="#c9a25a"><circle cx="22" cy="12" r="1.6"/><circle cx="40" cy="9" r="1.3"/><circle cx="31" cy="14" r="1"/></g></svg>';

// 一缕东风
const WIND =
  '<svg class="yt-wind" viewBox="0 0 40 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round"><path d="M2 9H24C30 9 32 2 27 1.5C23 1 22 5 24 6" stroke-width="2.4"/>' +
  '<path d="M6 15H32C38 15 39 22 34 22.5C31 23 29 20 31 18.5" stroke-width="2.4"/><path d="M12 21H22" stroke-width="2"/></svg>';

// ask：南场发牌前问吃不吃（round 是「南一局」这样的局名）。两个按钮走 pd-go，data-pd-pick 是这一局选了什么（data-pick 是选人页的，不能用）
export function yuukiTacoHtml(t: Taco, ask: { round: string } | null): string {
  const ico = t.state === 'used' ? WRAPPER : tacoSvg(t.state === 'now');
  const now = t.state === 'now' ? `${WIND}<span class="yt-tag">这一局</span>` : '';
  const pop = `<span class="badge-pop"><b>${t.title}</b>${t.lines.map((l) => `<span class="bp-line">${l}</span>`).join('')}</span>`;
  const bubble = ask
    ? `<span class="yt-ask"><b>${ask.round} · 吃塔可饼吗？</b><span>吃一个，这一局恢复东场的状态（一场一次）</span>` +
      `<span class="yt-btns"><button data-ui="pd-go" data-pd-pick="">不吃，发牌</button><button class="go" data-ui="pd-go" data-pd-pick="taco">吃一个！</button></span></span>`
    : '';
  return `<span class="yt-chip ${t.state}${ask ? ' ask' : ''}" tabindex="0" aria-label="${t.title}">${ico}${now}${pop}${bubble}</span>`;
}
