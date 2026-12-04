import type { Action, Game } from '../engine/game';
import { MOMO } from '../abilities/momo';

// 「东横桃子 · 隐身测试」（选角色页右上角「…」里；网址加 #momo 直接开）：看她隐身时头像框也跟着隐身。
// 别家坐三位没有能力的人；电脑替四家一口气打到她快隐身的时候停下：
// - 她坐对家：停在她打第 MOMO.from - 2 张之前，挂机看两巡，她打第 MOMO.from 张时牌河、手牌、头像框一起淡掉
// - 自己打桃子：停在轮到你打第 MOMO.from 张，你一打出去就隐身（自己看自己的头像框是半透明的）
// 牌桌上方一条「隐身测试」，能再来一遍、换坐法

// 电脑替四家打，打到 seat 轮到打第 nth 张（她摸了牌、该她打）为止。这一局先结束了（有人和了、流局）返回 false
export function playToMomoTurn(g: Game, seat: number, nth: number, move: (g: Game, s: number) => Action): boolean {
  for (let guard = 0; guard < 2000; guard++) {
    if (g.phase === 'turn' && g.turn === seat && g.players[seat].discards.length === nth - 1 && g.players[seat].drawn !== null) return true;
    if (g.phase === 'turn') g.act(g.turn, move(g, g.turn));
    else if (g.phase === 'calls') for (const s of g.waitingSeats()) g.act(s, move(g, s));
    else if (g.phase === 'predeal' || g.phase === 'postdeal') g.deal();
    else return false;
    if (g.players[seat].discards.length >= nth) return false;
  }
  return false;
}

// 她坐对家时停得早两张，自己打的时候停在隐身的那一张
export const momoTestStop = (self: boolean) => (self ? MOMO.from : MOMO.from - 2);

// 牌桌上方那一条：「隐身测试 · 再来一遍 · 自己打桃子 / 她坐对家」。挂在 body 上（牌桌整页重画也不掉）
export function momoTestBar(self: boolean, go: (self: boolean) => void): () => void {
  const bar = document.createElement('div');
  bar.className = 'hv-test-bar mm-test-bar';
  bar.innerHTML = `<span>隐身测试 · ${self ? '自己打桃子' : '她坐对家'}</span><button type="button" data-self="${self ? 1 : 0}">再来一遍</button><button type="button" data-self="${self ? 0 : 1}">${self ? '换成她坐对家' : '换成自己打桃子'}</button>`;
  for (const b of bar.querySelectorAll<HTMLButtonElement>('button')) b.addEventListener('click', () => go(b.dataset.self === '1'));
  document.body.append(bar);
  return () => bar.remove();
}
