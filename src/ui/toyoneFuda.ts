import type { SkillButton } from '../abilities/types';
import { tileHtml } from './tile';
import './toyoneFuda.css';

// 姊带丰音的技能栏：一排六枚竖着写的木札，一枚是六曜里的一种。
// 三组各两枚：随时可开的（先胜、赤口）、自己会发动的（先负、友引，底下写着等什么）、一场一次的（大安、佛灭，带一枚红印，用过了翻成背面）。
// 这一局起作用的那一枚翻成红的，底下两行换成它的读数：赤口是赤宝牌各在哪，先胜是十巡过了几巡，友引是副露了几次。
// 鼠标移到能按的木札上先给你看后果：别的五枚暗下去（开了这一局就不能换），一场一次的红印变灰（这一场就用掉了），
// 底下两行换成它的名字和一句说明。手指没有“移上去”：第一下只选中（和鼠标移上去一样），再点一下才发动。
// 木札还是普通的技能按钮（data-ui="skill"、data-choice），点下去走 App 里原来那条路（pressSkill）。

type Bar = NonNullable<SkillButton['rokuyou']>;
type Tag = Bar['groups'][number]['tags'][number];

// 木札刚翻成红的那一下放多久（毫秒；和 toyoneFuda.css 里的动画一样长）
export const TOYONE_FUDA_FX_MS = 600;

// 牌局里每动一下技能栏都整个重画，这里记着上一次画的样子：
// 上一次起作用的是哪一枚（undefined 是还没画过）、现在这一枚是什么时候翻红的（动画照这个时间接着放，不会每次重画都从头来）、手指现在选中的是哪一枚
let seen: string | null | undefined;
let lit: { id: string; at: number } | null = null;
let armed: string | null = null;

// 三组木札各占哪两列（中间隔着两条空列，见 toyoneFuda.css 的 grid-template-columns）
const COLS = [1, 2, 4, 5, 7, 8];

function tagHtml(k: Tag, at: number, now: number): string {
  const ready = k.state === 'ready';
  const just = lit?.id === k.id && now - lit.at < TOYONE_FUDA_FX_MS;
  // pv：移上去时先给你看后果（只有现在能按的才有）
  const cls = ['ty-tile', k.state, ready ? 'pv' : '', k.once ? 'once' : '', armed === k.id ? 'armed' : '', just ? 'just' : ''].filter(Boolean).join(' ');
  // 一场一次的红印：用掉了（这一局开着的也算用掉了）就没有了
  const seal = k.once && k.state !== 'used' && k.state !== 'on' ? '<i class="ty-seal" aria-hidden="true">限</i>' : '';
  const say = `${k.name}：${k.tip}${k.why ? `（${k.why}）` : ''}`;
  return `<div class="${cls}" data-k="${k.id}" style="--c:${COLS[at] ?? at + 1}${just ? `;--ago:${lit!.at - now}ms` : ''}">
    <button type="button" class="ty-fuda" ${ready ? `data-ui="skill" data-choice="${k.id}"` : 'aria-disabled="true"'} aria-label="${say}"><i class="ty-hole" aria-hidden="true"></i><span class="ty-nm">${k.name}</span>${seal}${k.tag ? `<span class="ty-tag">${k.tag}</span>` : ''}</button>
    <span class="ty-cap"><em>${k.name}</em>${k.why ? `<b>${k.why}</b>` : ''}${k.tip}。${ready ? '<i class="ty-go">开了，这一局别的就不能再开</i><i class="ty-tap">再点一下发动</i>' : ''}</span>
  </div>`;
}

// 底下两行：这一局起作用的那一种的名字，后面是它的读数
function noteHtml(bar: Bar): string {
  const lead = bar.mode ? `<em>${bar.mode}</em>` : '';
  const chip = bar.chip ? `<b${bar.chip.warn ? ' class="warn"' : ''}>${bar.chip.text}</b>` : '';
  // 赤口：赤宝牌一张张画出来，每张旁边两行写它在哪。四张的时候地方不够，前面不写“赤口”（红的那枚木札上写着）
  if (bar.reds?.length) {
    const reds = bar.reds.map((r) => `<span class="ty-red">${tileHtml(r.tile, { size: 'mini' })}<span>${r.who}${r.spot ? `<br><i>${r.spot}</i>` : ''}</span></span>`).join('');
    return `<div class="ty-note reds${bar.reds.length > 3 ? ' many' : ''}">${lead}<span class="ty-reds">${reds}</span></div>`;
  }
  // 先胜：一巡一格，过完的灭掉，现在这一巡亮得最白；友引：副露一次亮一格
  let marks = '';
  if (bar.turns) {
    const { now, max } = bar.turns;
    marks = `<span class="ty-marks" aria-label="${now <= max ? `第 ${now} 巡，加速到第 ${max} 巡` : `过了第 ${max} 巡`}">${Array.from({ length: max }, (_, i) => `<i class="${i + 1 < now ? 'x' : i + 1 === now ? 'now' : ''}"></i>`).join('')}</span>`;
  } else if (bar.melds !== undefined) {
    const n = bar.melds;
    marks = `<span class="ty-marks melds" aria-label="副露了 ${n} 次">${Array.from({ length: 4 }, (_, i) => `<i class="${i < n ? '' : 'x'}"></i>`).join('')}</span>`;
  }
  // 有格子的：第一行名字、格子、小标签，第二行一句话
  if (marks) return `<div class="ty-note"><span class="ty-l1">${lead}${marks}${chip}</span><span class="ty-l2">${bar.note}</span></div>`;
  return `<div class="ty-note">${lead}${chip}${bar.note}</div>`;
}

// 技能栏的 HTML。now 只管动画接着从哪儿放（测试里可以定死）
export function toyoneFudaHtml(bar: Bar, now = Date.now()): string {
  const tags = bar.groups.flatMap((g) => g.tags);
  const on = tags.find((k) => k.state === 'on')?.id ?? null;
  // 只有看着它从没开变成开了才放翻红的那一下：一进牌桌就开着的不放
  if (seen !== undefined && on && on !== seen) lit = { id: on, at: now };
  if (lit && (lit.id !== on || now - lit.at >= TOYONE_FUDA_FX_MS)) lit = null;
  // 这一局定下来了，手指选中的那一枚就放开
  if (armed && on) armed = null;
  seen = on;

  const labels = bar.groups.map((g, i) => `<span class="ty-gl" style="--g:${COLS[i * 2] ?? 1}">${g.label}</span>`).join('');
  // 木札写在最前面：后面的那两行要跟着“鼠标在哪枚木札上”变样子（样式表里用 ~ 选它）；画面上的先后由网格排
  return `<div class="ty-bar${on ? ' set' : ''}" role="group" aria-label="六曜${bar.mode ? `：这一局是${bar.mode}` : ''}">${tags.map((k, i) => tagHtml(k, i, now)).join('')}${labels}${noteHtml(bar)}</div>`;
}

function disarm(): void {
  armed = null;
  for (const el of document.querySelectorAll('.ty-tile.armed')) el.classList.remove('armed');
}

// 手指点木札：第一下只选中（别的先暗下去、底下写说明），再点同一枚才放行给 App 发动；点别处就取消。
// 点在木札底下的小字上也算点了这枚木札（鼠标也是）
if (typeof document !== 'undefined') {
  let finger = false;
  let passing = false;
  document.addEventListener(
    'pointerdown',
    (e) => {
      finger = e.pointerType !== 'mouse';
      if (armed && !(e.target as Element | null)?.closest?.('.ty-tile')) disarm();
    },
    true,
  );
  document.addEventListener(
    'click',
    (e) => {
      if (passing) return;
      const target = e.target as Element | null;
      const tile = target?.closest?.<HTMLElement>('.ty-tile');
      if (!tile) return;
      const id = tile.dataset.k ?? '';
      if (finger && armed !== id) {
        disarm();
        armed = id;
        tile.classList.add('armed');
        e.stopPropagation();
        e.preventDefault();
        return;
      }
      if (finger) disarm();
      const fuda = tile.querySelector<HTMLElement>('.ty-fuda');
      if (fuda && !fuda.contains(target)) {
        passing = true;
        try {
          fuda.click();
        } finally {
          passing = false;
        }
      }
    },
    true,
  );
}
