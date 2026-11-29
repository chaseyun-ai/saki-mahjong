import type { SkillButton } from '../abilities/types';
import './awaiSky.css';

// 大星淡的技能栏：一小片夜空。
// 上面一排小星是星空能量（一点一颗，亮着的是还剩的），中间一排七枚星徽是七个主动技能（按费用从低到高排），底下一行写现在的状态。
// 栏里不写数字：鼠标移到哪枚星徽上，它要花掉的那几颗小星先变灰（能量不够的话，把还差的几颗用红圈标出来），
// 底下那一行换成这个技能的名字和一句说明。手指没有“移上去”：第一下只选中（和鼠标移上去一样），再点一下才发动。
// 星徽还是普通的技能按钮（data-ui="skill"、data-choice），点下去走 App 里原来那条路（pressSkill）。

type Sky = NonNullable<SkillButton['sky']>;
type Star = Sky['stars'][number];

// 七个技能的图标（24×24，线条画；颜色跟着星徽走）
const ICONS: Record<string, string> = {
  // 退相干：一串越来越小的波，最后落成一个点
  decohere:
    '<path d="M1.8 12c1-6.4 2.6-6.4 3.7 0s2.5 5 3.5 0 2.1-3.2 3 0 1.7 1.6 2.4 0"/><path d="M14.4 12h2.4" opacity=".7"/><circle cx="20" cy="12" r="2.3" fill="currentColor" stroke="none"/>',
  // 引力波：两颗绕着转的星和一圈圈荡开的波
  wave: '<circle cx="10.4" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="13.6" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="5.6"/><circle cx="12" cy="12" r="9.6" opacity=".6" stroke-dasharray="4 3"/>',
  // 加速驱动：三道往前冲的箭头
  accel: '<path d="M3.5 5.5l6.5 6.5-6.5 6.5"/><path d="M10 5.5l6.5 6.5-6.5 6.5"/><path d="M16.8 8.2l3.8 3.8-3.8 3.8" opacity=".65"/>',
  // 巨引力源：黑洞和它的吸积盘
  source:
    '<circle cx="12" cy="12" r="4.3" fill="currentColor" stroke="none"/><ellipse cx="12" cy="12" rx="10.4" ry="3.7" transform="rotate(-20 12 12)"/><path d="M4.5 5.2c2.2-.4 4 .2 5.2 1.6M19.5 18.8c-2.2.4-4-.2-5.2-1.6" opacity=".6"/>',
  // 高维领域：超立方体
  domain: '<rect x="3" y="3" width="18" height="18" rx="1.6"/><rect x="8.4" y="8.4" width="7.2" height="7.2" rx=".8"/><path d="M3.4 3.4l5 5M20.6 3.4l-5 5M3.4 20.6l5-5M20.6 20.6l-5-5"/>',
  // 星符汇聚：一大两小三颗四芒星
  stars:
    '<path d="M12 1.8l2 6.7 6.7 2-6.7 2-2 6.7-2-6.7-6.7-2 6.7-2z" fill="currentColor" stroke="none"/><path d="M19.4 15.6l.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8zM4.4 16.4l.6 1.5 1.5.6-1.5.6-.6 1.5-.6-1.5-1.5-.6 1.5-.6z" fill="currentColor" stroke="none"/>',
  // 平行宇宙：两个叠在一起的世界
  parallel:
    '<circle cx="8.6" cy="12" r="6.4"/><circle cx="15.4" cy="12" r="6.4"/><circle cx="5.6" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="18.4" cy="12" r="1.1" fill="currentColor" stroke="none"/>',
};
const iconSvg = (id: string) => `<svg class="aw-ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[id] ?? ICONS.stars}</svg>`;

// 能量的小星（四芒星）
const PIP = 'M5 0l1.35 3.65L10 5 6.35 6.35 5 10 3.65 6.35 0 5l3.65-1.35z';

// 底板上的星尘：位置是定死的（每次重画都一样，不会跳），其中几颗会慢慢闪
const DUST = (() => {
  let s = 11;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  let dots = '';
  for (let i = 0; i < 62; i++) {
    const big = r() < 0.14;
    const twinkle = i % 9 === 4;
    dots += `<circle${twinkle ? ` class="tw" style="--k:${i % 5}"` : ''} cx="${(r() * 306).toFixed(1)}" cy="${(r() * 130).toFixed(1)}" r="${big || twinkle ? 0.9 : 0.5}" fill="${r() < 0.3 ? '#ffe6a6' : '#cfe0ff'}" opacity="${(0.25 + r() * 0.5).toFixed(2)}"/>`;
  }
  return `<svg class="aw-dust" viewBox="0 0 306 130" preserveAspectRatio="none" aria-hidden="true">${dots}</svg>`;
})();

// 星徽刚点亮那一下的光圈、刚花掉的小星暗下去，各放多久（毫秒；和 awaiSky.css 里的动画一样长）
export const AWAI_SKY_FX_MS = 700;

// 牌局里每动一下技能栏都整个重画，这里记着上一次画的样子：
// 哪颗星徽是什么时候点亮的、哪几颗小星是什么时候花掉的（动画照这个时间接着放，不会每次重画都从头来），手指现在选中的是哪一颗
let seen: { on: Set<string>; energy: number } | null = null;
const litAt = new Map<string, number>();
let spent: { at: number; from: number; to: number } | null = null;
let armed: string | null = null;

// 底下那一行：“天听：……”这样开头的一句，冒号前面的几个字画成一个小标签
function noteHtml(line: string): string {
  const m = /^([^：，。；\s]{2,5})：(.+)$/.exec(line);
  return `<span class="aw-ln">${m ? `<b>${m[1]}</b>${m[2]}` : line}</span>`;
}

function tileHtml(k: Star, at: number, now: number): string {
  const ready = k.state === 'ready';
  const lit = litAt.get(k.id);
  const just = lit !== undefined && now - lit < AWAI_SKY_FX_MS;
  // s1…sN：这个技能要花掉第 1…N 颗小星（见 awaiSky.css 里变灰的那几条）；pv：移上去时预先扣给你看
  const cls = ['aw-tile', k.state, k.state === 'ready' || k.state === 'wait' ? 'pv' : '', ...Array.from({ length: k.cost }, (_, i) => `s${i + 1}`), armed === k.id ? 'armed' : '', just ? 'just' : ''].filter(Boolean).join(' ');
  const chip = k.why;
  const name = k.name.length === 4 ? `${k.name.slice(0, 2)}<br>${k.name.slice(2)}` : k.name;
  const say = `${k.name}：${k.tip}（花 ${k.cost} 颗星${chip ? `，${chip}` : ''}）`;
  return `<div class="${cls}" data-k="${k.id}" style="--i:${at + 1}${just ? `;--ago:${lit! - now}ms` : ''}">
    <button type="button" class="aw-star" ${ready ? `data-ui="skill" data-choice="${k.id}"` : 'aria-disabled="true"'} aria-label="${say}">${iconSvg(k.id)}</button>
    <span class="aw-nm">${name}</span>
    <span class="aw-cap"><em>${k.name}</em>${chip ? `<b>${chip}</b>` : ''}${k.tip}${ready ? '<i class="aw-go">再点一下发动</i>' : ''}</span>
  </div>`;
}

// 技能栏的 HTML。now 只管动画接着从哪儿放（测试里可以定死）
export function awaiSkyHtml(sky: Sky, now = Date.now()): string {
  const on = new Set(sky.stars.filter((k) => k.state === 'on').map((k) => k.id));
  if (seen) {
    const fresh = [...on].filter((id) => !seen!.on.has(id));
    for (const id of fresh) litAt.set(id, now);
    // 只有真的按了技能（有星徽新点亮）才算花掉：换了一场、能量本来就不一样的时候不放
    if (fresh.length && sky.energy < seen.energy) spent = { at: now, from: seen.energy, to: sky.energy };
  }
  for (const id of [...litAt.keys()]) if (!on.has(id)) litAt.delete(id);
  if (spent && (now - spent.at >= AWAI_SKY_FX_MS || sky.energy !== spent.to)) spent = null;
  if (armed && on.has(armed)) armed = null;
  seen = { on, energy: sky.energy };

  const pips = Array.from({ length: sky.max }, (_, i) => {
    const n = i + 1;
    // i1…：从左数第几颗；r1…：亮着的里面从右数第几颗（先花右边的）
    const full = n <= sky.energy;
    const gone = !!spent && n > spent.to && n <= spent.from;
    return `<svg class="aw-pip i${n}${full ? ` full r${sky.energy - i}` : ''}${gone ? ' gone' : ''}" viewBox="0 0 10 10"><path d="${PIP}"/></svg>`;
  }).join('');
  const head = `<div class="aw-head"><span class="aw-ttl">星空</span><span class="aw-pips"${spent ? ` style="--ago:${spent.at - now}ms"` : ''}>${pips}</span></div>`;
  const note = `<div class="aw-note">${sky.notes.map(noteHtml).join('')}</div>`;
  // 嵌在 2D、3D 的能力面板里时地方窄：名字是三个字的那几枚占宽一点（--cols），四个字的折成两行、占窄一点
  const cols = sky.stars.map((k) => `${k.name.length === 3 ? 3 : 2}fr`).join(' ');
  // 星徽写在最前面：后面的小星、底下那一行要跟着“鼠标在哪颗星徽上”变样子（样式表里用 ~ 选它们）；画面上的先后由网格排
  return `<div class="aw-sky" role="group" aria-label="星空能量 ${sky.energy} / ${sky.max}" style="--n:${sky.stars.length};--cols:${cols};--t:${-(now % 60000)}ms">${DUST}${sky.stars.map((k, i) => tileHtml(k, i, now)).join('')}${head}${note}</div>`;
}

function disarm(): void {
  armed = null;
  for (const el of document.querySelectorAll('.aw-tile.armed')) el.classList.remove('armed');
}

// 手指点星徽：第一下只选中（小星先变灰、底下写说明），再点同一颗才放行给 App 发动；点别处就取消。
// 点在星徽底下的名字上也算点了这枚星徽（鼠标也是）
if (typeof document !== 'undefined') {
  let finger = false;
  let passing = false;
  document.addEventListener(
    'pointerdown',
    (e) => {
      finger = e.pointerType !== 'mouse';
      if (armed && !(e.target as Element | null)?.closest?.('.aw-tile')) disarm();
    },
    true,
  );
  document.addEventListener(
    'click',
    (e) => {
      if (passing) return;
      const target = e.target as Element | null;
      const tile = target?.closest?.<HTMLElement>('.aw-tile');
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
      const star = tile.querySelector<HTMLElement>('.aw-star');
      if (star && !star.contains(target)) {
        passing = true;
        try {
          star.click();
        } finally {
          passing = false;
        }
      }
    },
    true,
  );
}
