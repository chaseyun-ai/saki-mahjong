import type { SkillButton } from '../abilities/types';
import { tileHtml } from './tile';
import './takamiVine.css';

// 涉谷尧深没有技能栏：原来那一行字加一根条换成一条葡萄藤。
// 她每一局第一巡打出去的牌是「种下」的，这里按种下的顺序一张张挂在藤上，像结出来的果子；藤梢卷着须、吊着一串葡萄。
// 这一局的那一张还没种时，藤上下一个位置开着一朵小花；她打出第一张牌，花谢了，那张牌从花的位置长出来。
// 到了收获的局（最后一局）：葡萄熟了、亮起来，挂着的牌一张张发金光。
// 没有字、没有按钮；说明写在 title 里，鼠标停上去看得到。

type Vine = NonNullable<SkillButton['vine']>;

// 新种下的那一张长出来要多久（毫秒；和 takamiVine.css 里的动画一样长）
export const TAKAMI_GROW_MS = 1000;
// 晃一个来回多久（毫秒）：别的会动的（叶子、花、金光、星点）一个来回都是它的约数，重画时照着时钟接着放，不会从头来
export const TAKAMI_SWAY_MS = 4800;
// 藤上至少画几格（没种几张时也有一段藤）
export const TAKAMI_MIN_CELLS = 3;

// 牌局里每动一下技能栏都整个重画，这里记着上一次画的时候种了几张、最近一张是什么时候种下的
let seen: number | undefined;
let grown: { n: number; at: number } | null = null;

// 藤：一格一段波浪，头尾接得上（宽度跟着格子拉伸，线的粗细不变）
const WAVE = 'M0 7C6 3 11 3 16 7S26 11 32 7';
const SEG = `<svg class="tv-seg" viewBox="0 0 32 14" preserveAspectRatio="none" aria-hidden="true"><path d="${WAVE}" class="tv-bark"/><path d="${WAVE}" class="tv-cane"/><path d="M0 6.2C6 2.2 11 2.2 16 6.2S26 10.2 32 6.2" class="tv-shine"/></svg>`;

// 一行开头：从左边伸进来的一截老藤（左头淡出去）
const STUB = `<svg class="tv-stub" viewBox="0 0 14 14" aria-hidden="true"><path d="M0 13C5 13 10 9.7 14 7" fill="none" stroke="url(#tv-wood-l)" stroke-width="6.2" stroke-linecap="butt"/><path d="M0 13C5 13 10 9.7 14 7" fill="none" stroke="url(#tv-wood)" stroke-width="4.4" stroke-linecap="butt"/><path d="M3 11.8C6 11.4 9.5 9.4 13 6.8" fill="none" stroke="rgba(255,235,190,.35)" stroke-width=".8" stroke-linecap="round"/></svg>`;

// 葡萄叶：五个裂片，叶柄在最下面
const LEAF_D =
  'M10 17.5C8.6 18.6 6.6 18.9 4.6 18.2C5.4 16.8 5.2 15.6 4.2 14.6C2.6 14.4 1.4 13.4.8 11.6C2.4 11.2 3.2 10 3 8.4C2.2 7 2.4 5.2 3.6 3.8C4.8 5 6.2 5.4 7.4 4.8C7.6 3.2 8.6 1.6 10 .8C11.4 1.6 12.4 3.2 12.6 4.8C13.8 5.4 15.2 5 16.4 3.8C17.6 5.2 17.8 7 17 8.4C16.8 10 17.6 11.2 19.2 11.6C18.6 13.4 17.4 14.4 15.8 14.6C14.8 15.6 14.6 16.8 15.4 18.2C13.4 18.9 11.4 18.6 10 17.5Z';
const leaf = (cls: string) =>
  `<svg class="tv-leaf ${cls}" viewBox="0 0 20 21" aria-hidden="true"><path d="M10 20.4V16" fill="none" stroke="#1a2a10" stroke-width="1.5" stroke-linecap="round"/><path d="${LEAF_D}" fill="url(#tv-leaf-g)" stroke="#16260d" stroke-width=".9" stroke-linejoin="round"/><path d="M10 18V6M10 14.5L4.6 10.6M10 14.5L15.4 10.6M10 10.8L6.2 6.6M10 10.8L13.8 6.6M10 16.6L6.6 16.8M10 16.6L13.4 16.8" fill="none" stroke="rgba(226,245,170,.5)" stroke-width=".55" stroke-linecap="round"/></svg>`;

// 一颗葡萄：圆的，左上一点亮光
const grape = (x: number, y: number, r = 2.5) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#tv-grape-g)" class="tv-gl"/><circle cx="${(x - r * 0.3).toFixed(1)}" cy="${(y - r * 0.34).toFixed(1)}" r="${(r * 0.26).toFixed(2)}" fill="rgba(255,255,255,.8)"/>`;

// 藤梢：藤卷成一圈须，底下吊着一串葡萄
const TENDRIL = 'M0 7C4 4.4 9 5 12 6.4C16 8.2 20.8 6.8 20.2 3.5C19.7.9 15.8 1.1 15.8 3.7C15.8 5.3 17.8 5.5 18.2 4.3';
const BUNCH = [
  [3.4, 12.6],
  [7.6, 12.6],
  [11.8, 12.6],
  [1.3, 16.2],
  [5.5, 16.2],
  [9.7, 16.2],
  [13.9, 16.2],
  [3.4, 19.8],
  [7.6, 19.8],
  [11.8, 19.8],
  [5.5, 23.4],
  [9.7, 23.4],
  [7.6, 27],
];
const TIP = `<svg class="tv-tip" viewBox="0 0 24 30" aria-hidden="true">
  <path d="M7.4 6C6.8 7.6 7.8 8.8 7.6 10.6" fill="none" stroke="#1c2a10" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M7.4 6C6.8 7.6 7.8 8.8 7.6 10.6" fill="none" stroke="#6f8a3a" stroke-width="1.1" stroke-linecap="round"/>
  <g class="tv-bunch">${BUNCH.map(([x, y]) => grape(x, y, 2.3)).join('')}</g>
  <path d="${TENDRIL}" fill="none" stroke="#1d140a" stroke-width="3.6" stroke-linecap="round"/>
  <path d="${TENDRIL}" fill="none" stroke="url(#tv-tip-g)" stroke-width="1.9" stroke-linecap="round"/>
</svg>`;

// 牌和藤之间那一截果梗
const STALK = `<svg class="tv-stalk" viewBox="0 0 10 13" aria-hidden="true"><path d="M5 0C3.2 4 6.8 8 5 13" fill="none" stroke="#1c2a10" stroke-width="3" stroke-linecap="round"/><path d="M5 0C3.2 4 6.8 8 5 13" fill="none" stroke="#7d9440" stroke-width="1.5" stroke-linecap="round"/></svg>`;

// 牌顶上的两片萼：牌像是从藤上结出来的
const CAP = `<svg class="tv-cap" viewBox="0 0 16 8" aria-hidden="true"><path d="M8 1.2C4.8-.2 1.6 1.8.6 6.2C4 7 6.8 5.4 8 3C9.2 5.4 12 7 15.4 6.2C14.4 1.8 11.2-.2 8 1.2Z" fill="url(#tv-leaf-g)" stroke="#16260d" stroke-width=".9" stroke-linejoin="round"/><path d="M8 2.6L4 5M8 2.6L12 5" fill="none" stroke="rgba(226,245,170,.5)" stroke-width=".5" stroke-linecap="round"/></svg>`;

// 小花：这一局的那一张还没种时开在下一个位置上
const FLOWER = `<svg class="tv-flower" viewBox="0 0 18 18" aria-hidden="true"><g fill="#fff8ec" stroke="#3b2a1c" stroke-width=".7" stroke-linejoin="round">${[0, 72, 144, 216, 288]
  .map((a) => `<ellipse cx="9" cy="4.3" rx="2.9" ry="3.7" transform="rotate(${a} 9 9)"/>`)
  .join('')}</g><g fill="none" stroke="#f1b6c4" stroke-width=".7" stroke-linecap="round">${[0, 72, 144, 216, 288].map((a) => `<path d="M9 6.6V3.6" transform="rotate(${a} 9 9)"/>`).join('')}</g><circle cx="9" cy="9" r="2.3" fill="#f3c84a" stroke="#3b2a1c" stroke-width=".7"/><circle cx="8.4" cy="8.4" r=".7" fill="#fff3bf"/></svg>`;

// 空着的一格上垂下来的一小截卷须
const CURL = `<svg class="tv-curl" viewBox="0 0 10 14" aria-hidden="true"><path d="M5 0C4.4 3 7.6 4.6 7.4 7.6C7.2 10.6 3 10.6 3.2 8C3.4 6.4 5.4 6.6 5.2 8" fill="none" stroke="#1c2a10" stroke-width="2.2" stroke-linecap="round"/><path d="M5 0C4.4 3 7.6 4.6 7.4 7.6C7.2 10.6 3 10.6 3.2 8C3.4 6.4 5.4 6.6 5.2 8" fill="none" stroke="#86a046" stroke-width="1" stroke-linecap="round"/></svg>`;

// 几样东西共用的颜色（渐变）：只画一份，藏在画的角上。葡萄是绿提，颜色跟着 CSS 变量走（收获的局熟了，更亮）。
// 藤、叶子、葡萄的颜色和「收获时期」发动演出里的葡萄藤对着（藤 #6b5232、叶子 #4f8a3a、葡萄 #c8e07a 到 #8fbf4a）
const DEFS = `<svg class="tv-defs" width="0" height="0" aria-hidden="true"><defs>
  <linearGradient id="tv-leaf-g" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#86bd55"/><stop offset=".5" stop-color="#4f8a3a"/><stop offset="1" stop-color="#2b5f2c"/></linearGradient>
  <radialGradient id="tv-grape-g" cx=".36" cy=".32" r=".8"><stop offset="0" style="stop-color:var(--tv-g0)"/><stop offset=".55" style="stop-color:var(--tv-g1)"/><stop offset="1" style="stop-color:var(--tv-g2)"/></radialGradient>
  <linearGradient id="tv-wood" gradientUnits="userSpaceOnUse" x1="0" x2="14" y1="0" y2="0"><stop offset="0" stop-color="#6b5232" stop-opacity="0"/><stop offset=".45" stop-color="#6b5232"/><stop offset="1" stop-color="#6b5232"/></linearGradient>
  <linearGradient id="tv-wood-l" gradientUnits="userSpaceOnUse" x1="0" x2="14" y1="0" y2="0"><stop offset="0" stop-color="#1d140a" stop-opacity="0"/><stop offset=".45" stop-color="#1d140a"/><stop offset="1" stop-color="#1d140a"/></linearGradient>
  <linearGradient id="tv-tip-g" gradientUnits="userSpaceOnUse" x1="0" x2="12" y1="0" y2="0"><stop offset="0" stop-color="#6b5232"/><stop offset="1" stop-color="#86a046"/></linearGradient>
</defs></svg>`;

// 一格上长几片叶子、朝哪边：三种样子轮着来
const LEAVES = [leaf('a') + leaf('b s'), leaf('c'), leaf('b') + leaf('d s')];

// 整幅画的 HTML。note 是那一句说明（写在 title 里）；now 只管会动的那些接着从哪儿放（测试里可以定死）
export function takamiVineHtml(vine: Vine, note: string, now = Date.now()): string {
  const n = vine.seeds.length;
  if (seen !== undefined && n > seen) grown = { n, at: now };
  else if (seen === undefined || n < seen) grown = null;
  seen = n;
  const just = grown && grown.n === n && now - grown.at < TAKAMI_GROW_MS ? now - grown.at : undefined;
  const count = Math.max(TAKAMI_MIN_CELLS, n + (vine.open ? 1 : 0));
  const cells = Array.from({ length: count }, (_, i) => {
    // 一行开头的那一格带一截老藤：电脑上一行 7 格，2D、3D 里 6 格，竖着的手机上 12 格（哪一种算数由 CSS 定）
    const row = `${i % 7 === 0 ? ' r7' : ''}${i % 6 === 0 ? ' r6' : ''}${i % 12 === 0 ? ' r12' : ''}`;
    const tip = i === count - 1 ? TIP : '';
    const head = `${STUB}${SEG}${LEAVES[i % LEAVES.length]}`;
    if (i < n) {
      const fresh = i === n - 1 && just !== undefined;
      const fruit = `<div class="tv-fruit">${tileHtml(vine.seeds[i] * 4 + 3, { size: 'mini' })}${CAP}</div>`;
      return `<div class="tv-cell seed${fresh ? ' just' : ''}${row}" style="--i:${i}${fresh ? `;--ago:${-just}ms` : ''}">${head}<div class="tv-hang">${STALK}${fruit}</div>${tip}</div>`;
    }
    if (i === n && vine.open) return `<div class="tv-cell bud${row}" style="--i:${i}">${head}<div class="tv-hang">${STALK}${FLOWER}</div>${tip}</div>`;
    return `<div class="tv-cell bare${row}" style="--i:${i}">${head}${i % 2 ? CURL : ''}${tip}</div>`;
  });
  // 收获的局：几点星光
  const sparks = vine.harvest ? '<i class="tv-spark a"></i><i class="tv-spark b"></i><i class="tv-spark c"></i>' : '';
  const cls = `${vine.harvest ? ' harvest' : ''}${n ? '' : ' empty'}`;
  return `<div class="tv-vine${cls}" data-n="${n}" role="img" aria-label="${note}" title="${note}" style="--t:${-(now % TAKAMI_SWAY_MS)}ms">${DEFS}${cells.join('')}${sparks}</div>`;
}
