import { AIM_SUITS } from '../abilities/sumire';
import './sumireMark.css';

// 弘世堇瞄准的那家：头像右上角挂一面小箭靶（霞的：一圈圈黑白相间），谁都看得到她瞄的是谁（原来只有堇自己头像上的「瞄准·某某」）。
// 玩家操作的堇看得到更多：
// - 靶心是她猜那家多半会打的那一类牌：万红、筒蓝、索绿、字白（和美穗子右眼看到的牌背一个颜色）
// - 拉满弓了（她听的牌里有那一类）：靶子描金边；听的正是那家接下来会打的那几种：靶子上插一支箭，一闪一闪
// 指着（手机上点一下）弹出说明，一句一行。射中（堇荣和了瞄准的那家）时一支箭从堇飞到那家的靶子上（playSumireArrow）

export interface SumireMark {
  // 堇叫什么（说明里用）
  by: string;
  // 瞄的是不是自己（玩家被电脑的堇瞄准）
  me: boolean;
  // 玩家操作的堇：猜的那一类（0 万、1 筒、2 索、3 字牌），拉满弓到哪一步（0 没有、1 听到那一类、2 听到那家接下来会打的牌）；别人看到的是 null
  read: { suit: number; drawn: number } | null;
}

export const suitName = (suit: number) => (suit === 3 ? '字牌' : `${AIM_SUITS[suit]}子`);

export function sumireMarkLines(m: SumireMark): string[] {
  if (!m.read) {
    if (m.me) return [`${m.by}瞄准了你`, '她在猜你接下来会打哪一类牌', '手牌往听那一类发展'];
    return [`${m.by}瞄准了这家`, '她在猜这家接下来会打哪一类牌', '手牌往听那一类发展'];
  }
  const s = suitName(m.read.suit);
  const lines = ['你瞄准了这家', `猜这家接下来多半会打${s}`];
  if (m.read.drawn === 2) lines.push('你听的正是这家接下来会打的牌');
  else if (m.read.drawn === 1) lines.push(`你听的牌里有${s}：拉满弓了`);
  else lines.push(`手牌往听${s}发展`);
  return lines;
}

// 箭靶：外圈白、黑、白、黑一圈圈往里，靶心（玩家的堇）是那一类牌的颜色和字，别人看到的是黑靶心
function targetSvg(m: SumireMark): string {
  const core = m.read
    ? `<circle class="sm-core s${m.read.suit}" cx="18" cy="18" r="6.4"/><text class="sm-glyph" x="18" y="18.4">${AIM_SUITS[m.read.suit]}</text>`
    : '<circle class="sm-eye" cx="18" cy="18" r="3.4"/>';
  const arrow = m.read?.drawn === 2 ? '<g class="sm-arrow"><path class="sm-shaft" d="M18 18L33 3"/><path class="sm-fletch" d="M29.5 2.5l4 0.5-0.5 4M27.6 4.4l4 0.5-0.5 4"/></g>' : '';
  return `<svg viewBox="0 0 36 36" aria-hidden="true"><circle class="sm-w" cx="18" cy="18" r="15.5"/><circle class="sm-b" cx="18" cy="18" r="12.6"/><circle class="sm-w" cx="18" cy="18" r="10.2"/><circle class="sm-b" cx="18" cy="18" r="8.2"/>${core}${arrow}</svg>`;
}

export function sumireMarkHtml(m: SumireMark): string {
  const lines = sumireMarkLines(m);
  const pop = `<span class="badge-pop"><b>狙击</b>${lines.map((l) => `<span class="bp-line">${l}</span>`).join('')}</span>`;
  const cls = ['sm-mark', m.read ? 'mine' : '', m.read && m.read.drawn > 0 ? 'drawn' : '', m.read?.drawn === 2 ? 'locked' : ''].filter(Boolean).join(' ');
  return `<span class="${cls}" tabindex="0" aria-label="${lines.join('，')}">${targetSvg(m)}${pop}</span>`;
}

// 射中：一支箭从堇的头像飞到那家头像上的靶子，扎进去以后靶子一震、散开一圈光
export function playSumireArrow(from: number, to: number): void {
  const pick = (s: number) =>
    document.querySelector<HTMLElement>(`[data-seat="${s}"] .sm-mark`) ??
    document.querySelector<HTMLElement>(`[data-seat="${s}"] .portrait, [data-seat="${s}"] .avatar`) ??
    document.querySelector<HTMLElement>(`[data-seat="${s}"]`);
  const a = document.querySelector<HTMLElement>(`[data-seat="${from}"] .portrait, [data-seat="${from}"] .avatar`) ?? document.querySelector<HTMLElement>(`[data-seat="${from}"]`);
  const b = pick(to);
  if (!a || !b) return;
  const ra = a.getBoundingClientRect();
  const rb = b.getBoundingClientRect();
  const x0 = ra.left + ra.width / 2;
  const y0 = ra.top + ra.height / 2;
  const x1 = rb.left + rb.width / 2;
  const y1 = rb.top + rb.height / 2;
  const len = Math.hypot(x1 - x0, y1 - y0);
  const deg = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI;
  const fx = document.createElement('div');
  fx.className = 'sm-shot';
  fx.style.left = `${x0}px`;
  fx.style.top = `${y0}px`;
  fx.style.setProperty('--len', `${len}px`);
  fx.style.setProperty('--deg', `${deg}deg`);
  // 箭：箭杆、箭羽、箭头；后面拖一道光
  fx.innerHTML =
    '<span class="ss-trail"></span><svg class="ss-arrow" viewBox="0 0 80 12" aria-hidden="true"><path class="ss-shaft" d="M4 6H72"/><path class="ss-head" d="M80 6L68 1.5V10.5Z"/><path class="ss-fletch" d="M4 6L0 1H10L14 6L10 11H0Z"/></svg>';
  document.body.appendChild(fx);
  const hit = document.createElement('div');
  hit.className = 'sm-hit';
  hit.style.left = `${x1}px`;
  hit.style.top = `${y1}px`;
  window.setTimeout(() => document.body.appendChild(hit), 380);
  window.setTimeout(() => {
    fx.remove();
    hit.remove();
  }, 1500);
}
