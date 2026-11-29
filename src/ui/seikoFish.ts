import type { SkillButton } from '../abilities/types';
import './seikoFish.css';

// 亦野诚子没有技能栏：原来那一行字加一根条换成一幅小画。
// 一根横着的竹竿垂下三根钓线，一根线一枚钩；她鸣一次牌（碰、吃、明杠）就是钓到一条鱼，鱼挂在钩上（碰是真鲷、吃是青花鱼、杠是鰤鱼）。
// 三条钓满了，竹竿右头多垂下一枚金钩，等的是「第四条鱼」（和了牌）：
//   没听牌时金钩静静垂着；听了牌它一下一下往下扯（接下来两次摸牌之内自摸）；自摸了就挂上一条金色的大鱼。
// 没有按钮，什么也点不了；说明写在 title 里，鼠标停上去看得到。

type Rig = NonNullable<SkillButton['hooks']>;
type Kind = Rig['fish'][number] | 'gold';

// 刚钓上来那一下放多久（毫秒；和 seikoFish.css 里的动画一样长）
export const SEIKO_CATCH_MS = 900;
// 晃一个来回多久（毫秒）：别的会动的（滴水、甩尾、金钩往下扯）一个来回都是它的约数，重画时照着时钟接着放，不会从头来
export const SEIKO_SWAY_MS = 3600;

// 牌局里每动一下技能栏都整个重画，这里记着上一次画的时候挂着几条鱼、最近一条是什么时候钓上来的
let seen: number | undefined;
let caught: { n: number; at: number } | null = null;

// 一种鱼的颜色：背、肚子、鳍、身上的花纹
const LOOK: Record<Kind, { back: string; belly: string; fin: string; mark: string; name: string }> = {
  pon: { back: '#d5443a', belly: '#f8c3b0', fin: '#b9342c', mark: '#7fd6ee', name: '真鲷' },
  chi: { back: '#2c6c9c', belly: '#e3edf2', fin: '#35607f', mark: '#173f5e', name: '青花鱼' },
  kan: { back: '#4c7f62', belly: '#eff3e4', fin: '#3d6a50', mark: '#e9c84c', name: '鰤鱼' },
  gold: { back: '#e7ae2b', belly: '#fff3bf', fin: '#d18f17', mark: '#fff7d6', name: '第四条鱼' },
};

// 鱼身的轮廓：头朝上，嘴在最上面；左边是背（直一点），右边是肚子（鼓一点）
const BODY = 'M11.4 2.6C17.2 5.6 21.1 13 21.1 22C21.1 30.2 17.6 36.6 13.5 40.7L10.7 40.7C7.7 36.2 4.9 30.2 4.5 22.6C4.1 14.2 6.4 6.6 11.4 2.6Z';

// 鱼身上的鳞：几排小弧线（裁在鱼身里）
const SCALES = (() => {
  let d = '';
  for (let row = 0; row < 8; row++) {
    const y = 15.5 + row * 3.1;
    for (let x = row % 2 ? 4.4 : 6; x < 21; x += 3.2) d += `M${x.toFixed(1)} ${y.toFixed(1)}q1.6 1.8 3.2 0`;
  }
  return d;
})();

// 一条鱼：头朝上挂着，钩从嘴里穿出来。花纹一种鱼一个样
function fishSvg(kind: Kind): string {
  const c = LOOK[kind];
  const id = `sf-${kind}`;
  const line = 'stroke="#1b1410" stroke-linejoin="round"';
  const marks =
    kind === 'pon'
      ? // 真鲷：背上几粒蓝点
        `<g fill="${c.mark}"><circle cx="8" cy="16.5" r=".85"/><circle cx="10.4" cy="20.6" r=".8"/><circle cx="7.4" cy="24" r=".75"/><circle cx="10" cy="28" r=".7"/><circle cx="8.6" cy="32" r=".65"/><circle cx="12.6" cy="16.4" r=".6"/></g>`
      : kind === 'chi'
        ? // 青花鱼：背上一道道弯纹
          `<g fill="none" stroke="${c.mark}" stroke-width="1.15" stroke-linecap="round" opacity=".85"><path d="M5.4 14.6q3 .8 4 3.6"/><path d="M4.8 18.8q3.4.6 4.6 3.6"/><path d="M4.8 23.2q3.4.4 4.8 3.4"/><path d="M5.4 27.6q3 .2 4.4 3"/><path d="M6.6 31.8q2.4 0 3.6 2.4"/></g>`
        : kind === 'kan'
          ? // 鰤鱼：从眼睛到尾巴一条黄线
            `<path d="M13.4 12.5C13.9 21 13.6 31 12.2 39.6" fill="none" stroke="${c.mark}" stroke-width="1.7" stroke-linecap="round"/>`
          : // 金色的大鱼：鳞上几点亮光
            `<g fill="${c.mark}"><circle cx="9.4" cy="18" r="1"/><circle cx="15" cy="24.5" r=".9"/><circle cx="9.8" cy="29.5" r=".8"/><circle cx="13.4" cy="34" r=".6"/></g>`;
  return `<svg class="sf-fish" viewBox="0 0 24 54" aria-hidden="true">
    <defs>
      <linearGradient id="${id}-g" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="${c.back}"/><stop offset=".42" stop-color="${c.back}"/><stop offset=".8" stop-color="${c.belly}"/><stop offset="1" stop-color="${c.belly}"/></linearGradient>
      <clipPath id="${id}-c"><path d="${BODY}"/></clipPath>
    </defs>
    <g class="sf-tail"><path d="M10.6 39.8L13.6 39.8C14.2 44.4 17.6 48.6 20.6 51C17 52.2 14 50.8 12.1 48.2C10.2 50.8 7.2 52.2 3.6 51C6.6 48.6 10 44.4 10.6 39.8Z" fill="${c.fin}" ${line} stroke-width=".9"/><path d="M12.1 42.6V47.4M10.4 43.4L7.4 49.4M13.8 43.4L16.8 49.4M11.2 43L9.4 48.6M13 43L14.8 48.6" fill="none" stroke="rgba(255,255,255,.38)" stroke-width=".55" stroke-linecap="round"/></g>
    <path d="M6.4 10.6C3 11.6 1 15 1.5 19.6L3.3 18.4L2.1 23.6L4 22.4L3.2 27.6L5.3 26.4C4.6 21 5 15.4 6.6 11.2Z" fill="${c.fin}" ${line} stroke-width=".9"/>
    <path d="M20.7 19.6C23.4 20.8 23.8 24.4 21.7 26.2L20.5 24Z" fill="${c.fin}" ${line} stroke-width=".8"/>
    <path d="M18.7 30.4C22 31.4 22.6 35.2 20.1 37.6L16.7 35.6Z" fill="${c.fin}" ${line} stroke-width=".9"/>
    <path d="${BODY}" fill="url(#${id}-g)" ${line} stroke-width="1"/>
    <g clip-path="url(#${id}-c)"><path d="${SCALES}" fill="none" stroke="rgba(20,14,10,.28)" stroke-width=".5"/>${marks}<path d="M7.4 9C5.8 15 5.8 24 8.2 32" fill="none" stroke="rgba(255,255,255,.3)" stroke-width="1.2" stroke-linecap="round"/><path d="M18.6 10C20.4 16 20.2 27 16 36.5" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="1" stroke-linecap="round"/></g>
    <path d="M7.6 12.8C10.2 15 15.4 14.8 18.6 12" fill="none" stroke="rgba(20,14,10,.6)" stroke-width=".85" stroke-linecap="round"/>
    <path d="M12.4 18.6C16.2 19.6 17.3 23.8 15.5 27C13.4 25.4 12.4 22.8 12.4 18.6Z" fill="${c.fin}" ${line} stroke-width=".7"/>
    <path d="M13.6 20.6L14.9 25M14.6 20.4L15.6 24" fill="none" stroke="rgba(255,255,255,.35)" stroke-width=".45" stroke-linecap="round"/>
    <circle cx="14.6" cy="9.2" r="2.25" fill="#fff" stroke="#1b1410" stroke-width=".7"/><circle cx="14.9" cy="9.4" r="1.2" fill="#1b1410"/><circle cx="14.3" cy="8.7" r=".45" fill="#fff"/>
    <path d="M9.6 4.6L11.6 6.2L13.2 4" fill="none" stroke="#1b1410" stroke-width=".9" stroke-linecap="round" stroke-linejoin="round"/>
    <path class="sf-in" d="M11.4 0V4.4C11.4 7.4 7.4 7.2 7.6 4.4L8.9 5.6" fill="none" stroke="#e8eef4" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

// 一枚空钩：线头一个小环，钩尖带倒刺（金钩粗一点）
const hookSvg = (gold: boolean) =>
  `<svg class="sf-hook" viewBox="0 0 16 22" aria-hidden="true"><circle cx="10" cy="2.4" r="1.5" fill="none" stroke-width="1.1"/><path d="M10 3.9V14a4.1 4.1 0 0 1-8.2 0V9.8l2 2.3" fill="none" stroke-width="${gold ? 1.8 : 1.5}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

// 竹竿：两头用绳子吊着，中间几道竹节
const POLE_SVG = `<svg class="sf-pole" viewBox="0 0 200 22" preserveAspectRatio="none" aria-hidden="true">
  <defs><linearGradient id="sf-pole-g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#f1dc9a"/><stop offset=".45" stop-color="#cfa857"/><stop offset="1" stop-color="#8a6426"/></linearGradient></defs>
  <rect x="2" y="9" width="196" height="8" rx="4" fill="url(#sf-pole-g)" stroke="#2a1c0c" stroke-width="1.1"/>
  <path d="M40 9.4V16.6M43 9.4V16.6M98 9.4V16.6M101 9.4V16.6M156 9.4V16.6M159 9.4V16.6" stroke="#6d4c1a" stroke-width="1" fill="none"/>
  <path d="M10.5 8.4h7v9.2h-7zM182.5 8.4h7v9.2h-7z" fill="#e9dfc8" stroke="#2a1c0c" stroke-width=".9"/>
  <path d="M10.5 11.4h7M10.5 14.4h7M182.5 11.4h7M182.5 14.4h7" stroke="#a89878" stroke-width=".8" fill="none"/>
  <path d="M12.5 17.6v3.4M15.5 17.6v2.4M184.5 17.6v2.4M187.5 17.6v3.4" stroke="#e9dfc8" stroke-width="1.1" stroke-linecap="round" fill="none"/>
</svg>`;

// 一根线：len 是线多长（像素），ago 是刚钓上来那一下已经放了多久
function lineHtml(at: number, kind: Kind | null, cls: string, len: number, ago?: number): string {
  const what = kind ? fishSvg(kind) : hookSvg(cls.includes('gold'));
  // 挂着的鱼尾巴尖上一滴水
  const drip = kind ? '<i class="sf-drip"></i>' : '';
  return `<div class="sf-line ${cls}" style="--i:${at};--len:${len}px${ago !== undefined ? `;--ago:${-ago}ms` : ''}"><i class="sf-str"></i>${what}${drip}</div>`;
}

// 三根线各多长：高高低低，像真挂着的
const LENS = [15, 27, 19, 23];
const GOLD_LEN = 31;

// 整幅画的 HTML。note 是那一句说明（写在 title 里）；now 只管会动的那些接着从哪儿放（测试里可以定死）
export function seikoFishHtml(rig: Rig, note: string, now = Date.now()): string {
  const n = rig.fish.length;
  if (seen !== undefined && n > seen) caught = { n, at: now };
  else if (seen === undefined || n < seen) caught = null;
  seen = n;
  const just = caught && caught.n === n && now - caught.at < SEIKO_CATCH_MS ? now - caught.at : undefined;
  // 钩子至少 need 枚；鸣了第四次就再多一枚
  const slots = Math.max(rig.need, n);
  const lines = Array.from({ length: slots }, (_, i) => {
    const kind = rig.fish[i] ?? null;
    return lineHtml(i, kind, kind ? `hooked ${kind}${i === n - 1 && just !== undefined ? ' just' : ''}` : 'empty', LENS[i % LENS.length], kind && i === n - 1 ? just : undefined);
  });
  // 钓满了：多一枚金钩，等第四条鱼
  if (rig.state !== 'fishing') lines.push(lineHtml(slots, rig.state === 'landed' ? 'gold' : null, `gold ${rig.state}`, GOLD_LEN));
  const names = rig.fish.map((k) => LOOK[k].name).join('、');
  const say = `${note}${names ? `（${names}）` : ''}`;
  return `<div class="sf-rig ${rig.state}" data-n="${n}" role="img" aria-label="${say}" title="${say}" style="--slots:${lines.length};--t:${-(now % SEIKO_SWAY_MS)}ms">${POLE_SVG}<div class="sf-lines">${lines.join('')}</div></div>`;
}
