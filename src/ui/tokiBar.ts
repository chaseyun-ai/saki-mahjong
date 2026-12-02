import type { TileId } from '../engine/tiles';
import type { SeenStep } from './foresee';
import { tileHtml } from './tile';
import './tokiBar.css';

// 园城寺怜的一巡先见没有技能栏：手牌上面一条（郝慧宇的番种栏、爱丽丝的手绘板那个位置）。
// 平时是「你下一张」；演算中、演算结束是这一巡的经过；退出以后「你下一张」后面接着上次演算（变暗）。
// 「看下一巡」「再看一次」「退出演算」放在手牌右上方立直、自摸那一排的最前面（app.ts 的 tokiActs，和梅根的暗阁一样）。
// 原来角上底下那句说明挪进指着这一条时弹出的小框

// 演算的经过：一格一件事（谁、打/摸/鸣、哪张）
export function tokiStepsHtml(steps: SeenStep[], name: (seat: number) => string, me: number, tsumo: boolean): string {
  const mini = (t: TileId) => tileHtml(t, { size: 'mini' });
  const chip = (cls: string, who: string, body: string) => `<span class="tk-step${cls ? ` ${cls}` : ''}"><em>${who}</em>${body}</span>`;
  return steps
    .map((st) => {
      if (st.kind === 'discard') return chip(st.seat === me ? 'mine' : '', name(st.seat), `${st.riichi ? '<b>立直</b>' : ''}打${mini(st.tile)}`);
      if (st.kind === 'call') return chip('hot', name(st.seat), `<b>${st.call}！</b>`);
      if (st.kind === 'ability') return chip('quiet', name(st.seat), st.text);
      if (st.kind === 'canRon') return chip('good', '你', `<b>能荣和</b>${mini(st.tile)}`);
      if (st.kind === 'draw') return chip('mine', '你', `${tsumo ? '<b>自摸！</b>' : ''}摸${mini(st.tile)}`);
      const r = st.result;
      if (r.kind !== 'win') return chip('quiet', '流局', r.kind === 'exhaustive' ? '荒牌流局' : (r.reason ?? ''));
      return r.wins
        .map((w) => {
          const how = w.from === null ? '自摸' : w.from === me ? '荣和（你放铳）' : `荣和 ${name(w.from)}`;
          return chip(w.from === me ? 'bad' : 'hot', name(w.seat), `<b>${how}</b>`);
        })
        .join('');
    })
    .join('');
}

export interface TokiBar {
  // 「你下一张」那一格里的东西（app.ts 的 nextDrawHtml；指着手牌时换成打那张以后的下一张，包在 data-r="fs" 里）
  next?: string;
  // 跟在「你下一张」后面的一句小字：上一局同一回合看了两次，这一局按钮没有了，写明为什么
  off?: string;
  // 经过前面的小标题：演算中、演算结束、上次演算
  head?: string;
  // tokiStepsHtml 画好的经过
  steps?: string;
  // 上次演算：变暗
  last?: boolean;
  // 演算中：描绿边
  on?: boolean;
  // 指着这一条弹出的说明
  tip: string;
}

export function tokiBarHtml(b: TokiBar): string {
  const next = b.next === undefined ? '' : `<span class="tk-next" data-r="fs">${b.next}</span>${b.off ? `<small class="tk-off">${b.off}</small>` : ''}`;
  const steps = b.head ? `<span class="tk-steps${b.last ? ' dim' : ''}"><b>${b.head}</b>${b.steps ?? ''}</span>` : '';
  const sep = next && steps ? '<i class="tk-sep"></i>' : '';
  return `<div class="tk-bar${b.on ? ' on' : ''}" tabindex="0">${next}${sep}${steps}<span class="tk-tip">${b.tip}</span></div>`;
}

// 立直那一排里的按钮：看下一巡；同一回合第二次是再看一次（下一局不能用）；演算中是退出演算；
// 这一巡演算完了还能接着看：看第二巡（花 1 点）、看第三巡（再花 2 点）。more 是接着看第几巡、花几点
export function tokiActHtml(kind: 'look' | 'again' | 'exit' | 'more', more?: { round: number; cost: number }): string {
  if (kind === 'exit') return '<button class="act skill-act toki" data-ui="deep-exit" title="退出演算，牌局恢复原样">退出演算</button>';
  if (kind === 'more' && more) {
    const n = '一二三'[more.round - 1];
    return `<button class="act skill-act toki more r${more.round}" data-ui="deep-more" title="接着看第${n}巡，花 ${more.cost} 点（一场的点数用掉不回来）">看第${n}巡<small>花 ${more.cost} 点</small></button>`;
  }
  if (kind === 'again') return '<button class="act skill-act toki" data-ui="deep" title="同一回合看第二次，下一局不能用">再看一次<small>下一局不能用</small></button>';
  return '<button class="act skill-act toki" data-ui="deep" title="看这一巡每家打什么、有没有人鸣牌或和牌">看下一巡</button>';
}

// 那一条高了（演算的经过排成两三行），手牌上面的听牌提示框跟着往上让：把这一条的高度记在它的上一层（.me）上
export function syncTokiBar(root: ParentNode): void {
  const bar = root.querySelector<HTMLElement>('.tk-bar');
  bar?.parentElement?.style.setProperty('--tk-h', `${bar.offsetHeight}px`);
}
