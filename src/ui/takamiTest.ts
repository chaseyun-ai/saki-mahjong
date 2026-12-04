import type { Action, Game } from '../engine/game';
import { takamiHarvestNext } from '../abilities/takami';
import { HARVEST_VERSIONS, type MatchSettings, optsHtml, panelHtml, rowHtml, section } from './matchSetup';

// 「涉谷尧深 · 收获时期测试」（选角色页右上角「…」里）：挑她坐哪一家，开一场牌局，
// 电脑替四家一口气打到南 3 局（东风战东 3 局）收场，停在这一局的结算上——点「下一局」就演收获时期：
// 简单版南 4 局发完牌才演，完整版从这张牌桌演起（面板上的「演哪一版」和视觉设置里「尧深的收获时期」是同一个开关）。
// 别家坐三位没有能力的人；不击飞。演完南 4 局照常打，牌桌上方一直有「再来一遍」

const SEATS = ['自己', '下家', '对家', '上家'];

export function takamiTestPanelHtml(version: MatchSettings['takamiHarvest']): string {
  const go = (rel: number) => `<button class="rii-go" data-ui="takami-test-go" data-v="${rel}">${SEATS[rel]}</button>`;
  const body =
    section('电脑替四家打到南三局收场，停在结算上；点「下一局」看收获时期') +
    rowHtml('演哪一版', optsHtml('setup-opt', 'takamiHarvest', HARVEST_VERSIONS, version), '和「视觉设置」里「尧深的收获时期」是同一个开关') +
    rowHtml('她坐哪一家', [0, 1, 2, 3].map(go).join(''), '坐自己：南四局你来打尧深；坐别家：挂机看（点「挂机中」可以接管）') +
    rowHtml(
      '怎么看',
      '',
      (version === 'full'
        ? '完整版从南三局收场的牌桌演起：点画面任何地方跳到手牌摆好，再点一下收场'
        : '简单版南四局发完牌才演：点一下跳到葡萄都化成牌，再点一下收场') + '；牌桌上方的「再来一遍」重新打到南三局收场',
    ) +
    rowHtml('牌桌', '', '视角照「视觉设置」，进了牌桌也能在右上角的牌桌设置里换：2D、2.5D、3D、俯视都演') +
    rowHtml('对局', '', '照「对局设置」的长度（东风战是东三局收场、东四局收获；一局战按半庄算）；别家没有能力、不击飞');
  return panelHtml('takami-test', '涉谷尧深 · 收获时期测试', '每局第一巡打出的牌种下，最后一局收获；这里直接打到收获的前一局', body, '');
}

// 电脑替四家打，打到「下一局是她头一回收获的那一局」的结算为止（南 3 局收场；连庄了就接着打）。
// 中途这场打完了（东风战提前结束之类）返回 false
export function playToHarvestEve(g: Game, seat: number, move: (g: Game, s: number) => Action): boolean {
  for (let guard = 0; guard < 20000; guard++) {
    if (g.phase === 'turn') g.act(g.turn, move(g, g.turn));
    else if (g.phase === 'calls') for (const s of g.waitingSeats()) g.act(s, move(g, s));
    else if (g.phase === 'roundEnd') {
      if (takamiHarvestNext(g, seat)) return true;
      g.nextRound();
    } else if (g.phase === 'predeal' || g.phase === 'postdeal') g.deal();
    else return false;
  }
  return false;
}

// 牌桌上方那一条：「收获时期测试 · 再来一遍」。挂在 body 上（牌桌整页重画也不掉），演出那一层盖在它上面
export function takamiTestBar(again: () => void): () => void {
  const bar = document.createElement('div');
  bar.className = 'hv-test-bar';
  bar.innerHTML = '<span>收获时期测试</span><button type="button">再来一遍</button>';
  bar.querySelector('button')!.addEventListener('click', again);
  document.body.append(bar);
  return () => bar.remove();
}
