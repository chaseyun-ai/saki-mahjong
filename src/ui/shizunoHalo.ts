import type { SkillButton } from '../abilities/types';
import './shizunoHalo.css';

// 高鸭稳乃没有技能栏：原来那一行字加一根条换成一轮光轮（神像背后那种轮光）。
// 轮上每隔三十度一撮火苗，一个深山标记点着一撮，从正上方起顺时针点过去，十二撮点满；再多的标记让前面的火苗烧得更大。火苗一直在烧。
// 轮子本身平时几乎看不见：标记越多越显出来，但到最后也只有一半；
//   她挡了别人一次（削弱了别人的能力、换走了宝牌、雾遮住了什么），轮子整个亮一下再暗回去；
//   她和了牌（荣和、自摸都算），轮子整个显出来，放出光芒，直到这一局收场。
// 满六个标记起雾：轮子底下飘着几缕雾，雾越厚越多。
// 没有按钮；数字（标记几个、别人少几成、自己多几成）鼠标停上去或者点一下，写在轮子中间（所以不另外挂 title，免得两处一起冒出来）。
// 起了雾整幅画带 misty（不叫 dora：牌桌中间的宝牌那一排用了这个名字）。

type Halo = NonNullable<SkillButton['halo']>;

// 轮上一共几撮火苗
export const SHIZUNO_FLAMES = 12;
// 挡了别人一次，轮子亮一下多久；新点着的火苗窜一下多久（毫秒；和 shizunoHalo.css 里的动画一样长）
export const SHIZUNO_FLASH_MS = 1600;
export const SHIZUNO_IGNITE_MS = 1200;
// 会动的东西里最长的一个来回（毫秒）：别的都是它的约数，重画时照着时钟接着放，不会从头来
export const SHIZUNO_LOOP_MS = 9600;
// 轮子平时最淡、最显多少（0 到 1）：十二个标记到最显，也不到一半以上
export const SHIZUNO_RING = { min: 0.04, max: 0.5 };

// 牌局里每动一下技能栏都整个重画，这里记着上一次画的时候有几个标记、挡了几次，最近一次是什么时候
let seenMarks: number | undefined;
let lit: { n: number; at: number } | null = null;
let seenBlocks: number | undefined;
let flashAt: number | null = null;

// 轮子现在显出几成
export function shizunoRing(marks: number): number {
  const k = Math.min(Math.max(marks, 0), SHIZUNO_FLAMES) / SHIZUNO_FLAMES;
  return Math.round((SHIZUNO_RING.min + (SHIZUNO_RING.max - SHIZUNO_RING.min) * k) * 1000) / 1000;
}

// 一撮火苗（底在原点，朝上烧）：外焰两条火舌，里面一层内焰，底下一点焰心
const FLAME = `<g class="sh-fw"><g class="sh-fl"><path class="sh-fo" d="M0 1.6C-4.8 1.6-6 -2.8-4.2-6.2C-3.2-8.2-3.6-10.2-2.2-12.8C-1.8-10.6-.4-9.6.2-11.6C.9-14 0-16.2 1.6-18.6C2 -15 4.6-13 4.8-8.8C5.6-9.6 5.8-10.8 5.6-12C7.8-7.6 6.6 1.6 0 1.6Z"/><path class="sh-fi" d="M0 1C-3 1-3.6-2-2.4-4.4C-1.6-5.8-1.6-7-.6-8.8C-.2-7.2 1-6.6 1.2-8.2C1.6-9.6 1.2-10.6 2-12C2.4-9.4 3.8-8 3.8-5C3.8-1.6 2.6 1 0 1Z"/><ellipse class="sh-fc" cx="0" cy="-2.2" rx="1.5" ry="2.4"/></g></g>`;
// 还没点着的位置：一粒暗暗的火星
const EMBER = '<circle class="sh-ember" r="1.5"/>';

// 轮子上的十二个位置
function flamesSvg(marks: number, just: number | undefined): string {
  let out = '';
  for (let i = 0; i < SHIZUNO_FLAMES; i++) {
    const on = i < marks;
    // 标记比十二个还多：从头起，多几个就有几撮烧得更大
    const big = marks - SHIZUNO_FLAMES > i;
    const fresh = on && i === Math.min(marks, SHIZUNO_FLAMES) - 1 && just !== undefined && marks <= SHIZUNO_FLAMES;
    out += `<g class="sh-f${on ? ' on' : ''}${big ? ' big' : ''}${fresh ? ' just' : ''}" transform="rotate(${i * 30}) translate(0 -50)" style="--k:${i}${fresh ? `;--ago:${-just}ms` : ''}">${on ? FLAME : EMBER}</g>`;
  }
  return out;
}

// 和牌时放出来的光芒：一长一短二十四道
const RAYS = Array.from({ length: 24 }, (_, i) => `<path d="M0 -54V${i % 2 ? -63 : -72}" transform="rotate(${i * 15})"/>`).join('');

// 雾：几缕白气从轮子底下飘过去（雾越厚越多）
const WISPS = [
  [-16, 40, 30, 5],
  [24, 47, 26, 4.5],
  [-34, 52, 20, 4],
  [6, 32, 24, 4],
  [38, 36, 18, 3.6],
];
const mistSvg = (level: number) =>
  level <= 0
    ? ''
    : `<g class="sh-mist" data-l="${level}">${WISPS.slice(0, level + 1)
        .map(([x, y, rx, ry], i) => `<ellipse class="sh-wisp" cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" style="--k:${i}"/>`)
        .join('')}</g>`;

const DEFS = `<defs>
  <linearGradient id="sh-fo-g" x1="0" x2="0" y1="1" y2="0"><stop offset="0" stop-color="#ffc24a"/><stop offset=".45" stop-color="#ff7a1f"/><stop offset="1" stop-color="#e2321a"/></linearGradient>
  <linearGradient id="sh-fi-g" x1="0" x2="0" y1="1" y2="0"><stop offset="0" stop-color="#fff6c8"/><stop offset=".6" stop-color="#ffd84a"/><stop offset="1" stop-color="#ffa62a"/></linearGradient>
  <linearGradient id="sh-gold-g" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#fff3bf"/><stop offset=".45" stop-color="#f1c453"/><stop offset="1" stop-color="#b9831f"/></linearGradient>
  <radialGradient id="sh-in-g"><stop offset="0" stop-color="#ffe9a8" stop-opacity="0"/><stop offset=".62" stop-color="#ffe9a8" stop-opacity=".04"/><stop offset="1" stop-color="#ffd766" stop-opacity=".5"/></radialGradient>
</defs>`;

// 整幅画的 HTML。note 是那一句说明（给读屏用）；now 只管会动的那些接着从哪儿放（测试里可以定死）
export function shizunoHaloHtml(halo: Halo, note: string, now = Date.now()): string {
  const m = Math.max(0, halo.marks);
  if (seenMarks !== undefined && m > seenMarks) lit = { n: m, at: now };
  else if (seenMarks === undefined || m < seenMarks) lit = null;
  seenMarks = m;
  if (seenBlocks !== undefined && halo.blocks > seenBlocks) flashAt = now;
  else if (seenBlocks === undefined || halo.blocks < seenBlocks) flashAt = null;
  seenBlocks = halo.blocks;
  const just = lit && lit.n === m && now - lit.at < SHIZUNO_IGNITE_MS ? now - lit.at : undefined;
  const flash = flashAt !== null && now - flashAt < SHIZUNO_FLASH_MS && !halo.won ? now - flashAt : undefined;
  const cls = `${halo.won ? ' won' : ''}${flash !== undefined ? ' flash' : ''}${halo.dora ? ' misty' : ''}`;
  const style = `--ring:${shizunoRing(m)};--t:${-(now % SHIZUNO_LOOP_MS)}ms${flash !== undefined ? `;--ago:${-flash}ms` : ''}`;
  const last = halo.dora ? `控宝牌 · 雾${halo.mist}级` : `再${halo.need - m}个控宝牌`;
  const cap = `<div class="sh-cap"><b>深山 ×${m}</b><span>别人 −${halo.power}%</span><span>自己 +${halo.luck}%</span><span>${last}</span></div>`;
  return `<div class="sh-halo${cls}" data-n="${m}" data-mist="${halo.mist}" role="img" tabindex="0" aria-label="${note}" style="${style}"><svg class="sh-svg" viewBox="-80 -80 160 160" aria-hidden="true">${DEFS}<g class="sh-rays">${RAYS}</g><g class="sh-ring"><circle class="sh-in" r="44"/><circle class="sh-b0" r="50"/><circle class="sh-b1" r="50"/><circle class="sh-t0" r="44.6"/><circle class="sh-t1" r="44.6"/><circle class="sh-tick" r="47.3"/></g><circle class="sh-pulse" r="50"/>${mistSvg(halo.mist)}<g class="sh-flames">${flamesSvg(m, just)}</g></svg>${cap}</div>`;
}
