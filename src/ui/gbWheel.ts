import type { HuiyuCard } from '../abilities/huiyu';
import { tileHtml } from './tile';
import './gbWheel.css';

// 郝慧宇配牌后选这一局做哪个番种：一个竖着的滚轮，放在番种栏的位置（手牌正上方，开局以后番种栏就在这里），
// 不盖住牌桌中间，也不再把手牌摆一遍。「开始」就在滚轮右边（竖着的手机上在标题那一行右头）。
// 从上到下：不做番种、这一局最好的番种（一开始停在这里）、第二、第三。中间框住的那行就是选中的，上下两行斜着淡下去。
// 滚鼠标滚轮、上下拖（手机上上下滑）、点上下那一行、键盘上下键都能转。转的时候只挪这几行（转起来有动画），不重画整个画面

export const GB_NONE = 'none';
const NONE_TEXT = ['这一局没有运气，可以照常立直', '（立直以后八番起和也解除）'];

// 滚轮上的几行，从上到下
export function gbWheelIds(cards: readonly HuiyuCard[]): string[] {
  return [GB_NONE, ...cards.map((c) => c.key)];
}

// 现在停在第几行：选了的那一行；还没选（或者选的不在上面）停在这一局最好的番种上
export function gbWheelSel(ids: readonly string[], picked: string | undefined): number {
  const i = picked === undefined ? -1 : ids.indexOf(picked);
  return i >= 0 ? i : Math.min(1, ids.length - 1);
}

// 一行离中间几行（o）：0 是选中的，±1 是上下两行，再远的藏起来
function rowClass(o: number): string {
  return `gbw-row gbw-o${Math.min(2, Math.abs(o))}`;
}

function rowHtml(c: HuiyuCard | null, i: number, sel: number): string {
  const o = i - sel;
  const head = `<div class="${rowClass(o)}" data-i="${i}" data-id="${c ? c.key : GB_NONE}" style="--o:${o}" role="option" aria-selected="${o === 0}">`;
  if (!c) return `${head}<b class="gbw-name">不做番种</b><span class="gbw-none"><span>${NONE_TEXT[0]}</span><span>${NONE_TEXT[1]}</span></span></div>`;
  const tiles = c.tiles
    .map((k, j) =>
      tileHtml(k * 4 + 1, {
        size: 'mini',
        classes: [c.lit[j] ? 'gb-lit' : 'gb-dim'],
      }),
    )
    .join('');
  const riichi = c.points ? `日麻约 ${c.points} 点` : '日麻无役';
  return `${head}<b class="gbw-name">${c.name}</b><span class="gb-tiles">${tiles}</span><span class="gbw-num"><span class="gbw-miss">还差 ${c.missing} 张</span><span class="gbw-vs"><em>国标约 ${c.gb} 番</em> / ${riichi}${c.ronOk ? '' : ' · <i>荣和无役</i>'}</span></span></div>`;
}

// picked：现在选的（配牌后选项的 id，不做番种是 none）
export function gbWheelHtml(cards: readonly HuiyuCard[], picked: string | undefined): string {
  const sel = gbWheelSel(gbWheelIds(cards), picked);
  const rows = [null, ...cards].map((c, i) => rowHtml(c, i, sel)).join('');
  const go = '<button class="gbw-go" data-ui="pd-go">开始</button>';
  return `<div class="gb-bar gb-wheel">
    <div class="gbw-cap"><b>配牌后</b><span class="gbw-tip mouse">滚鼠标或上下拖，换这一局做的番种</span><span class="gbw-tip touch">上下滑，换这一局做的番种</span>${go}</div>
    <div class="gbw-body"><div class="gbw-drum" tabindex="0" role="listbox" aria-label="这一局做的番种" data-sel="${sel}">${rows}</div>${go}</div>
  </div>`;
}

// 把滚轮转到第 sel 行：只改每一行的位置和样子
function place(drum: HTMLElement, sel: number): void {
  drum.dataset.sel = String(sel);
  drum.querySelectorAll<HTMLElement>('.gbw-row').forEach((row) => {
    const o = Number(row.dataset.i) - sel;
    row.className = rowClass(o);
    row.style.setProperty('--o', String(o));
    row.setAttribute('aria-selected', String(o === 0));
  });
}

// 滚轮的手势（挂在整个牌局的根上，滚轮每次重画都不用重新挂）。pick：转到哪一行就选哪个（不重画画面）
export function bindGbWheel(root: HTMLElement, pick: (id: string) => void): void {
  const turn = (drum: HTMLElement, to: number): void => {
    // 拖到一半画面重画了：转新画出来的那个
    const live = drum.isConnected ? drum : root.querySelector<HTMLElement>('.gbw-drum');
    if (!live) return;
    const rows = live.querySelectorAll<HTMLElement>('.gbw-row');
    const sel = Math.max(0, Math.min(rows.length - 1, to));
    if (!rows.length || sel === Number(live.dataset.sel)) return;
    place(live, sel);
    pick(rows[sel].dataset.id!);
  };
  const drumOf = (e: Event) => (e.target as HTMLElement | null)?.closest?.<HTMLElement>('.gbw-drum') ?? null;

  // 鼠标滚轮：一格转一行；触控板一下来好多小格，攒够了再转，转过一行歇一下
  let acc = 0;
  let lastAt = -1e9;
  let turnAt = -1e9;
  root.addEventListener(
    'wheel',
    (e) => {
      const drum = drumOf(e);
      if (!drum) return;
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      if (e.timeStamp - lastAt > 300) acc = 0;
      lastAt = e.timeStamp;
      acc += dy;
      if (Math.abs(acc) < 40 || e.timeStamp - turnAt < 110) return;
      turn(drum, Number(drum.dataset.sel) + Math.sign(acc));
      acc = 0;
      turnAt = e.timeStamp;
    },
    { passive: false },
  );

  // 上下拖（手机上上下滑）：拖过一行高就转一行；没怎么动就是点了一下，点到上下那一行就转过去
  let drag: {
    drum: HTMLElement;
    y: number;
    sel: number;
    id: number;
    moved: boolean;
  } | null = null;
  root.addEventListener('pointerdown', (e) => {
    const drum = drumOf(e);
    if (!drum || e.button > 0) return;
    drag = {
      drum,
      y: e.clientY,
      sel: Number(drum.dataset.sel),
      id: e.pointerId,
      moved: false,
    };
    drum.setPointerCapture?.(e.pointerId);
  });
  root.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.y;
    if (Math.abs(dy) > 6) drag.moved = true;
    if (!drag.moved) return;
    const h = drag.drum.querySelector<HTMLElement>('.gbw-o0')?.offsetHeight || 36;
    turn(drag.drum, drag.sel + Math.round(-dy / h));
  });
  const end = (e: PointerEvent): void => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (d.moved || e.type !== 'pointerup') return;
    // 按点的高低算：中间框里不动，框上面转到上一行，框下面转到下一行（转到一半时点也不会点错行）
    const live = d.drum.isConnected ? d.drum : root.querySelector<HTMLElement>('.gbw-drum');
    if (!live) return;
    const box = live.getBoundingClientRect();
    const half = (live.querySelector<HTMLElement>('.gbw-o0')?.offsetHeight || 36) / 2;
    const dy = e.clientY - (box.top + box.height / 2);
    if (Math.abs(dy) > half) turn(live, Number(live.dataset.sel) + Math.sign(dy));
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', end);

  // 键盘：上下键
  root.addEventListener('keydown', (e) => {
    const drum = drumOf(e);
    if (!drum || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    turn(drum, Number(drum.dataset.sel) + (e.key === 'ArrowDown' ? 1 : -1));
  });
}
