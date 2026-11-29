import type { PreDealOption, SkillButton } from '../abilities/types';
import './sawayaBar.css';

// 狮子原爽的技能栏（有珠山的天空）：靛蓝布面上一幅小画，上面是夜空，五朵云（红、黄、青、白、黑）飘在山和湖上面；
// 下面一排是四位神威（瘟、海、鸟、蛇），一位一枚圆徽。
// 还没用的是实心的；这一局起作用的发光，云底下落一道光，名字后面写着给了谁、还有几局；这一场用过的拆了线，只剩一圈针眼。
// 最底下平时是这一局起作用的各一枚小签；鼠标移到哪一枚上，换成它的名字、什么时候叫、管几局和一句说明。
// 牌局里能点的只有瘟神威：听牌了它亮起来，点一下底下换成“给谁”，三家各一个按钮（data-ui="skill"、data-choice 是座位，
// 点下去走 App 里原来那条路 pressSkill），「不叫」收回去。手指没有“移上去”：点哪一枚就看哪一枚的说明，点别处收起来。
// 发牌前叫云、配牌后叫神威的那一块（sawayaPickHtml）用的是同一套图样，一样一张大卡片。

type Bar = NonNullable<SkillButton['kamuy']>;
type Item = Bar['items'][number];

// 图样：云的颜色（--k）、云上写的字和字的颜色（--ink）；神威的颜色和那一个字
const LOOK: Record<string, { k: string; ink: string; ch: string }> = {
  red: { k: '#e2483d', ink: '#fff', ch: '字' },
  yellow: { k: '#f0c23e', ink: '#3a2a05', ch: '1-4' },
  blue: { k: '#3f86e0', ink: '#fff', ch: '6-9' },
  white: { k: '#f3f1ea', ink: '#2a2d3a', ch: '索' },
  black: { k: '#30313f', ink: '#ecebf5', ch: '筒' },
  pakoro: { k: '#a77bf0', ink: '#fff', ch: '瘟' },
  akkoro: { k: '#3cc3d6', ink: '#fff', ch: '海' },
  huri: { k: '#f09a3e', ink: '#fff', ch: '鸟' },
  hoyau: { k: '#57c26b', ink: '#fff', ch: '蛇' },
};
const lookOf = (id: string) => LOOK[id] ?? { k: '#9aa3c4', ink: '#fff', ch: '' };

const CLOUD_SVG =
  '<svg viewBox="0 0 38 22" aria-hidden="true"><path class="body" d="M9.5 20.5C4 20.8 1.2 16.6 3.6 13.2C1.8 8.6 6.6 5.2 10.6 7.2C12.4 2.2 19.6 1 23 5.4C27.6 3.2 33 6.6 32 11.4C37 12.4 37.4 20.2 31.4 20.5Z"/><path class="curl" d="M7.5 15.5c-.4-3.6 4.6-4.6 5.4-1.4c.5 2.2-2.4 2.8-2.7 1M27 9.5c3-1.6 5.6 1.8 3.4 3.8"/></svg>';

// 一朵云（上面写着它管什么：字、1-4、6-9、索、筒）或者一枚神威的圆徽（一个毛笔字）
function iconHtml(k: { id: string; kamuy: boolean }): string {
  const L = lookOf(k.id);
  return k.kamuy ? `<span class="sw-km">${L.ch}</span>` : `<span class="sw-cl">${CLOUD_SVG}<span class="sw-ht">${L.ch}</span></span>`;
}
const varsOf = (id: string) => `--k:${lookOf(id).k};--ink:${lookOf(id).ink}`;

// 瘟神威能叫时那一圈光一闪一闪，一个来回多久（毫秒；和 sawayaBar.css 里的动画一样长）
export const SAWAYA_PULSE_MS = 1600;

// 牌局里每动一下技能栏都整个重画，这里记着：点了瘟神威、底下正在选给谁；手指现在选中的是哪一枚
let picking = false;
let armed: string | null = null;

// 云在天上一高一低地飘：从左到右各离天顶多远（像素）
const CLOUD_Y = [4, 13, 2, 12, 5];

// 山和湖：有珠山、昭和新山的轮廓，底下一条洞爷湖的水线，天上几颗星。画在 290×68 的格子里，照天空的大小拉伸
const SCENE_SVG = (() => {
  const w = 290;
  const h = 68;
  const stars = [[12, 8, 0.7], [40, 16, 0.5], [71, 6, 0.6], [98, 20, 0.45], [131, 9, 0.7], [160, 15, 0.5], [188, 5, 0.6], [214, 18, 0.45], [243, 9, 0.7], [268, 14, 0.5]]
    .map(([x, y, o]) => `<circle cx="${x}" cy="${y}" r=".7" opacity="${o}"/>`)
    .join('');
  const x = (f: number) => (w * f).toFixed(1);
  const hill = `M0 ${h} L0 ${h - 9} C${x(0.1)} ${h - 13} ${x(0.18)} ${h - 10} ${x(0.26)} ${h - 15} C${x(0.33)} ${h - 24} ${x(0.38)} ${h - 27} ${x(0.43)} ${h - 25} C${x(0.46)} ${h - 31} ${x(0.5)} ${h - 31} ${x(0.53)} ${h - 26} C${x(0.58)} ${h - 27} ${x(0.6)} ${h - 19} ${x(0.67)} ${h - 15} C${x(0.72)} ${h - 14} ${x(0.74)} ${h - 20} ${x(0.78)} ${h - 21} C${x(0.82)} ${h - 21} ${x(0.84)} ${h - 14} ${x(0.9)} ${h - 11} C${x(0.95)} ${h - 9} ${w} ${h - 10} ${w} ${h - 10} L${w} ${h}Z`;
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><g fill="#fff">${stars}</g><path class="hill" d="${hill}"/><path class="lake" d="M0 ${h - 3.5} H${w}"/></svg>`;
})();

// 一枚：at 是它在自己那一排里排第几（云五朵、神威四位，各从 0 数）
function itemHtml(k: Item, at: number, now: number): string {
  const fire = k.state === 'fire';
  const cls = ['sw-it', k.kamuy ? 'k' : 'c', k.state, armed === k.id ? 'armed' : ''].filter(Boolean).join(' ');
  // 说明前面的小标签：用过了；起作用（还有几局）；还没用的写什么时候叫、管几局
  const tags =
    k.state === 'used'
      ? '<b class="r">这一场用过了</b>'
      : k.state === 'on'
        ? `<b class="g">这一局起作用</b>${k.left > 0 ? `<b>还有 ${k.left} 局</b>` : ''}`
        : `<b>${k.when}叫</b><b>${k.rounds} 局</b>`;
  // 一闪一闪的那一圈光照钟点走：重画以后接着闪，不会每次都从头来
  const ago = fire ? `;--ago:${-(now % SAWAYA_PULSE_MS)}ms` : '';
  // 云：名字写在云底下，后面跟着给了谁、还有几局、用过。神威：名字在圆徽右边，底下一行小字（没什么可写的就写管几局）
  const text = k.kamuy
    ? `<span class="sw-tx"><span class="sw-nm">${k.name}</span><small class="sw-tg">${k.tag || `${k.rounds} 局`}</small></span>`
    : `<span class="sw-nm">${k.name}${k.tag ? `<i>${k.tag}</i>` : ''}</span>`;
  // --i：排第几；--gc：从第几小列起（一排二十小列，云占四列、神威占五列）；--y：这朵云离天顶多远；
  // --pr、--pc：竖着的手机上神威排在天空右边，两位一行，这一位在第几行、第几列
  const place = k.kamuy
    ? `--i:${at};--gc:${at * 5 + 1};--pr:${(at >> 1) + 1};--pc:${21 + (at % 2)}`
    : `--i:${at};--gc:${at * 4 + 1};--y:${CLOUD_Y[at % CLOUD_Y.length]}px`;
  return `<div class="${cls}" data-k="${k.id}" style="${varsOf(k.id)};${place}${ago}">
    <button type="button" class="sw-ic" ${fire ? 'data-sw="pick"' : 'aria-disabled="true"'} aria-label="${k.name}：${k.tip}${k.tag ? `（${k.tag}）` : ''}">${iconHtml(k)}</button>${text}
    <span class="sw-cap"><em>${k.name}</em>${tags}${k.tip}。${fire ? '<i class="sw-go">点一下，选给谁</i>' : ''}</span>
  </div>`;
}

// 最底下：这一局起作用的各一枚小签；什么都没叫就写一句话
function noteHtml(bar: Bar): string {
  const on = bar.items.filter((k) => k.state === 'on');
  const fire = bar.items.some((k) => k.state === 'fire');
  const go = fire ? '<span class="sw-fire">听牌了：可以叫瘟神威</span>' : '';
  if (!on.length) {
    const left = bar.items.some((k) => k.state !== 'used');
    const say = fire ? '点亮着的那一枚，选给谁。' : left ? '<b>云</b>在发牌前叫，<b>神威</b>在配牌后叫，每样一场一次。' : '云和神威都用完了。';
    return `<div class="sw-note">${go || '这一局没有召唤。'}${say}</div>`;
  }
  // 写着名字的小签长（l）：地方不够先缩它；五枚以上（many）竖着的手机一行放不下，换成一句话（sw-sum）
  const chips = on.map((k) => `<span class="sw-chip${k.kamuy ? ' k' : ''}${k.eff.length > 6 ? ' l' : ''}" data-k="${k.id}" style="--k:${lookOf(k.id).k}"><i></i>${k.eff}</span>`).join('');
  const sum = on.length > 4 ? `<span class="sw-sum">${on.length} 样在起作用，点上面哪一枚看它的说明</span>` : '';
  return `<div class="sw-note"><div class="sw-chips${sum ? ' many' : ''}"><span class="sw-lead">这一局</span>${chips}${sum}${go}</div></div>`;
}

// 点了瘟神威以后底下换成的那一行：给谁
function targetsHtml(bar: Bar): string {
  const btns = bar.targets
    .map((t) => `<button type="button" class="sw-tb" data-ui="skill" data-choice="${t.id}" ${t.enabled ? '' : 'disabled title="管不到这一家"'}><b>${t.rel}</b><small>${t.name}</small></button>`)
    .join('');
  return `<div class="sw-tgt"><span class="sw-lead">瘟神威<br>给谁</span>${btns}<button type="button" class="sw-tb x" data-sw="cancel">不叫</button></div>`;
}

// 技能栏的 HTML。now 只管那一圈光接着从哪儿闪（测试里可以定死）
export function sawayaBarHtml(bar: Bar, now = Date.now()): string {
  const fire = bar.items.some((k) => k.state === 'fire');
  // 叫出去了、不听牌了，选到一半的就收回去
  if (!fire) picking = false;
  const clouds = bar.items.filter((k) => !k.kamuy);
  const kamuy = bar.items.filter((k) => k.kamuy);
  // 起作用的云底下落一道它的颜色的光（画在天空里，到天空的下沿为止）
  const beams = clouds.map((k, i) => (k.state === 'on' ? `<i class="sw-beam" style="--k:${lookOf(k.id).k};--i:${i};--y:${CLOUD_Y[i % CLOUD_Y.length]}px"></i>` : '')).join('');
  const items = clouds.map((k, i) => itemHtml(k, i, now)).join('') + kamuy.map((k, i) => itemHtml(k, i, now)).join('');
  // 九枚写在最前面：后面的那几行要跟着“鼠标在哪一枚上”变样子（样式表里用 ~ 选它）；画面上的先后由网格排
  return `<div class="sw-bar${picking ? ' picking' : ''}" role="group" aria-label="五色云和神威">${items}<div class="sw-sky" aria-hidden="true">${SCENE_SVG}${beams}</div>${noteHtml(bar)}${fire ? targetsHtml(bar) : ''}</div>`;
}

// ---------- 发牌前叫云、配牌后叫神威 ----------

export interface SawayaPickView {
  // 配牌后（叫神威）；不是就是发牌前（叫云）
  post: boolean;
  // 东1局 0本场
  title: string;
  // 能力给的选项（红云是 red、red@1、red@2、red@3 四个，一组里只能选一个）和现在选了哪些
  opts: PreDealOption[];
  picks: ReadonlySet<string>;
  bar: Bar;
  // 带不带「收起，看牌桌」（牌桌还没建的第一局不带）
  fold: boolean;
}

const RED_REL = ['自己', '下家', '对家', '上家'];

// 一块布面：上面一行（第几局、叫什么、发牌），中间一样一张大卡片，点一下叫、再点一下不叫；
// 红云点了以后底下多一行选字牌流向谁；最底下一行小字：发牌前是四位神威还在不在，配牌后是这一局起作用的云。
// 卡片是普通的选项按钮（data-ui="pd"、data-pd），红云那张和它底下那一行是 data-ui="sw-red"（见 App 的点击）
export function sawayaPickHtml(v: SawayaPickView): string {
  const items = v.bar.items.filter((k) => k.kamuy === v.post);
  const reds = v.opts.filter((o) => o.id.startsWith('red'));
  const redOn = reds.find((o) => v.picks.has(o.id));
  const card = (k: Item): string => {
    const opt = v.opts.find((o) => o.id === k.id);
    const red = k.id === 'red';
    const can = red ? reds.some((o) => o.enabled) : !!opt?.enabled;
    const on = red ? !!redOn : v.picks.has(k.id);
    // 瘟神威不在这里叫；前几局叫的还起着作用的，亮着但不能再叫
    const later = k.state === 'hold' || k.state === 'fire';
    const cls = ['sw-cd', k.kamuy ? 'k' : '', on ? 'on' : '', k.state === 'used' ? 'used' : k.state === 'on' ? 'live' : later ? 'no' : can ? '' : 'used'].filter(Boolean).join(' ');
    const du = k.state === 'used' ? '这一场用过了' : k.state === 'on' ? (k.left > 0 ? `起作用中 · 还有 ${k.left} 局` : '这一局还起作用') : later ? '听牌时在技能栏叫' : can ? `${k.rounds} 局` : (opt?.note ?? '现在叫不了');
    const ui = red ? `data-ui="sw-red" data-first="${reds.find((o) => o.enabled)?.id ?? 'red'}"` : `data-ui="pd" data-pd="${k.id}"`;
    return `<button type="button" class="${cls}" ${ui} style="${varsOf(k.id)}" title="${k.tip}" aria-pressed="${on}" ${can && k.state !== 'on' && !later ? '' : 'disabled'}>${iconHtml(k)}<span class="sw-cn">${k.name}</span><span class="sw-ce">${k.card}</span><span class="sw-cu">${du}</span></button>`;
  };
  // 红云的字牌流向谁：自己和三家，管不到的按不了
  const who = redOn
    ? `<div class="sw-who"><span>红云的字牌流向谁</span>${reds
        .map((o) => {
          const rel = Number(o.id.split('@')[1] ?? 0);
          const sub = rel === 0 ? '只有你摸得到' : (v.bar.targets.find((t) => t.rel === RED_REL[rel])?.name ?? '');
          return `<button type="button" class="sw-sg${o.id === redOn.id ? ' on' : ''}" data-ui="sw-red" data-pd="${o.id}" ${o.enabled ? '' : 'disabled title="管不到这一家"'}>${RED_REL[rel]}<small>${sub}</small></button>`;
        })
        .join('')}</div>`
    : '';
  const others = v.bar.items.filter((k) => k.kamuy !== v.post);
  const live = others.filter((k) => k.state === 'on');
  const foot = v.post
    ? `这一局起作用的云：${live.length ? live.map((k) => `<span class="sw-mini on" style="${varsOf(k.id)}">${iconHtml(k)}</span><b>${k.name}${k.tag.startsWith('→') ? k.tag : ''}</b>`).join('') : '<b>没有</b>'}`
    : `神威等配完牌、看过手牌再叫：${others.map((k) => `<span class="sw-mini ${k.state === 'on' ? 'on' : k.state === 'used' ? 'used' : ''}" style="${varsOf(k.id)}" title="${k.name}${k.state === 'used' ? '（这一场用过了）' : k.state === 'on' ? '（这一局还起作用）' : ''}">${iconHtml(k)}</span>`).join('')}`;
  const stage = v.post ? '配牌后' : '发牌前';
  const sub = v.post ? '看着手牌，这一局叫哪位神威（可以不叫）' : '这一局叫哪几朵云（可以不叫）';
  return `<div class="sw-pk${v.post ? ' post' : ''}" style="--n:${items.length}">
    <div class="sw-ph"><b>${v.title} · ${stage}</b><span>${sub}</span>${v.fold ? '<button type="button" class="sw-fold" data-ui="pd-fold">收起，看牌桌</button>' : ''}<button type="button" class="primary sw-gob" data-ui="pd-go">${v.post ? '开始' : '发牌'}</button></div>
    <div class="sw-cards">${items.map(card).join('')}</div>${who}
    <div class="sw-pf"><span class="sw-pfl">${foot}</span><span class="sw-pfr">每样一场只能叫一次，可以叠着叫</span></div>
  </div>`;
}

// ---------- 点击 ----------

function setPicking(on: boolean): void {
  picking = on;
  for (const el of document.querySelectorAll('.sw-bar')) el.classList.toggle('picking', on);
}

function disarm(): void {
  armed = null;
  for (const el of document.querySelectorAll('.sw-it.armed')) el.classList.remove('armed');
}

if (typeof document !== 'undefined') {
  // 手指：点哪一枚就看哪一枚的说明（和鼠标移上去一样），点别处收起来。亮着的瘟神威不用看说明，点了直接选给谁
  document.addEventListener(
    'pointerdown',
    (e) => {
      const it = (e.target as Element | null)?.closest?.<HTMLElement>('.sw-it');
      const id = it?.dataset.k ?? null;
      if (armed && armed !== id) disarm();
      if (e.pointerType === 'mouse' || !it || !id || it.classList.contains('fire')) return;
      armed = id;
      it.classList.add('armed');
    },
    true,
  );
  // 点亮着的瘟神威（点在它底下的小字上也算）：底下换成“给谁”，再点一下换回来；「不叫」也是换回来。
  // 三家的按钮不拦，放给 App 去发动；发动以后重画，“给谁”那一行就没有了
  document.addEventListener(
    'click',
    (e) => {
      const target = e.target as Element | null;
      if (target?.closest?.('.sw-it.fire')) setPicking(!picking);
      else if (target?.closest?.('.sw-bar [data-sw="cancel"]')) setPicking(false);
    },
    true,
  );
}
