import type { HuiyuCard } from '../abilities/huiyu';
import { tileHtml } from './tile';
import './gbPick.css';

// 郝慧宇没有技能栏：「换番种」并进手牌上面的番种栏（app.ts 的 gbBarHtml）。
// 番种栏右上角一个「换番种」，点开往上展开候补的番种，一行一个：番种名（写全）、示意的 14 张牌（已有的亮、缺的暗）、
// 还差几张、国标约几番 / 日麻约几点。点一行就换（data-ui="skill"，和原来技能栏上的按钮一样走 pressSkill）

// 小箭头：收着时朝上（候补往上展开），展开了转过来朝下
const CHEVRON = '<svg viewBox="0 0 10 6" aria-hidden="true"><path d="M1.5 5 5 1.5 8.5 5"/></svg>';

export function gbSwitchHtml(open: boolean, enabled: boolean): string {
  return `<button class="gb-switch${open ? ' on' : ''}" data-ui="gb-pick" aria-expanded="${open}"${enabled ? '' : ' disabled'}>换番种${CHEVRON}</button>`;
}

export function gbPickHtml(alts: readonly HuiyuCard[]): string {
  const rows = alts
    .map((c) => {
      const tiles = c.tiles.map((k, i) => tileHtml(k * 4 + 1, { size: 'mini', classes: [c.lit[i] ? 'gb-lit' : 'gb-dim'] })).join('');
      const riichi = c.points ? `日麻约 ${c.points} 点` : '日麻无役';
      return `<button class="gb-alt" data-ui="skill" data-choice="${c.key}"><b class="gb-alt-name">${c.name}</b><span class="gb-tiles">${tiles}</span><span class="gb-alt-num"><span class="gb-alt-miss">还差 ${c.missing} 张</span><span class="gb-vs"><em>国标约 ${c.gb} 番</em> / ${riichi}${c.ronOk ? '' : ' · <i>荣和无役</i>'}</span></span></button>`;
    })
    .join('');
  return `<div class="gb-pick"><div class="gb-pick-cap">换一个番种<small>换了以后下一次摸牌不送牌</small></div>${rows}</div>`;
}
