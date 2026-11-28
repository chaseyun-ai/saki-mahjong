// 立直、鸣牌、和牌大字后面那一笔墨（style.css 的 .fx-swash 拿它当 mask）：
// 一支毛笔从左边按下去、往右一拖：起笔圆钝、中段实、越往右越细，末端的笔毛一根根散开、断断续续（飞白）。
// 每根笔毛是一条细线，彼此叠着，浓淡不一，中间有几道没沾上墨的细缝；靠边的笔毛先断，所以收笔是一缕一缕的。
// 开局前用 canvas 画好几张不一样的，存成 data URL 挂在 :root 上。

const W = 640;
const H = 160;

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

// 一笔：taper 收笔收得多细（0..1），lift 中线往上拱多少（像素），reach 笔毛最远拖到哪（0..1）
function swash(seed: number, taper: number, lift: number, reach = 1): string {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  const r = rng(seed);
  const mid = (x: number) => H / 2 + lift * Math.sin(Math.PI * x) - lift * 0.3 * x;
  // 笔画的粗细：起笔一下按到最粗，中段慢慢变细，收笔细到 1 - taper
  const ph = r() * 6.28;
  const thick = (x: number) => H * 0.74 * (0.72 + 0.28 * smooth(0, 0.12, x)) * (1 - taper * smooth(0.45, 1, x)) * (1 + 0.05 * Math.sin(x * 7 + ph) + 0.03 * Math.sin(x * 19 + ph * 2));
  // 起笔是斜着切进去的：上沿先落笔，下沿晚一点
  const entry = (v: number) => 0.03 + 0.07 * ((v + 1) / 2);
  ctx.strokeStyle = '#fff';
  ctx.fillStyle = '#fff';
  ctx.lineCap = 'round';
  // 起笔按下去那一下墨最浓：斜着的一小块
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  ctx.moveTo(W * entry(-1), mid(0.05) - thick(0.05) * 0.46);
  ctx.lineTo(W * (entry(-1) + 0.06), mid(0.08) - thick(0.08) * 0.46);
  ctx.lineTo(W * (entry(1) + 0.06), mid(0.13) + thick(0.13) * 0.46);
  ctx.quadraticCurveTo(W * (entry(1) - 0.02), mid(0.1) + thick(0.1) * 0.5, W * entry(1), mid(0.1) + thick(0.1) * 0.3);
  ctx.closePath();
  ctx.fill();
  // 笔肚子：前半段墨是饱的，几乎是实的
  ctx.globalAlpha = 0.88;
  ctx.beginPath();
  const body = 40;
  for (let i = 0; i <= body; i++) {
    const x = entry(-1) + 0.04 + (0.5 * i) / body;
    ctx.lineTo(W * x, mid(x) - thick(x) * 0.44);
  }
  for (let i = body; i >= 0; i--) {
    const x = entry(1) + 0.02 + (0.48 * i) / body;
    ctx.lineTo(W * x, mid(x) + thick(x) * 0.44);
  }
  ctx.closePath();
  ctx.fill();
  // 笔毛：一根根拖出去，彼此叠着；靠边的先断，后半段断成几截（飞白）
  const n = 96;
  for (let i = 0; i < n; i++) {
    const v = (i / (n - 1)) * 2 - 1;
    const edge = Math.abs(v);
    const x0 = entry(v) + 0.03 * edge * edge + r() * 0.015;
    const x1 = Math.min(0.995, reach * (0.6 + 0.4 * Math.pow(r(), 0.8)) * (1 - 0.2 * edge * edge));
    ctx.lineWidth = ((H * 0.74 * 2) / n) * (0.8 + 1.1 * r());
    ctx.globalAlpha = 0.35 + 0.6 * r();
    const wob = (r() - 0.5) * 1.6;
    // 断成一到三截：越往后越容易断
    const cuts: number[] = [];
    let at = x0;
    while (at < x1) {
      const len = (x1 - x0) * (r() < 0.5 ? 1 : 0.35 + 0.5 * r());
      const to = Math.min(x1, at + len);
      cuts.push(at, to);
      at = to + 0.02 + 0.07 * r();
    }
    for (let k = 0; k < cuts.length; k += 2) {
      const from = cuts[k];
      const to = cuts[k + 1];
      ctx.beginPath();
      const seg = 20;
      for (let j = 0; j <= seg; j++) {
        const x = from + ((to - from) * j) / seg;
        const y = mid(x) + v * thick(x) * 0.5 + wob * Math.sin(x * 9 + i);
        if (j === 0) ctx.moveTo(W * x, y);
        else ctx.lineTo(W * x, y);
      }
      ctx.stroke();
    }
  }
  // 没沾上墨的几道细缝
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 9; i++) {
    const v = (r() * 2 - 1) * 0.8;
    const from = 0.38 + r() * 0.25;
    const to = Math.min(0.99, from + 0.2 + r() * 0.4);
    ctx.globalAlpha = 0.5 + 0.5 * r();
    ctx.lineWidth = 0.8 + r() * 1.8;
    ctx.beginPath();
    for (let j = 0; j <= 20; j++) {
      const x = from + ((to - from) * j) / 20;
      const y = mid(x) + v * thick(x) * 0.5;
      if (j === 0) ctx.moveTo(W * x, y);
      else ctx.lineTo(W * x, y);
    }
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  return c.toDataURL('image/png');
}

let ready = false;

// 画好挂到 :root 上：--fx-swash-a、--fx-swash-b（杠的第二笔）、--fx-swash-w（和牌，收笔更长更散）
export function ensureBrushMasks(): void {
  if (ready || typeof document === 'undefined') return;
  ready = true;
  const root = document.documentElement.style;
  const set = (name: string, url: string) => url && root.setProperty(name, `url("${url}")`);
  set('--fx-swash-a', swash(11, 0.5, 5));
  set('--fx-swash-b', swash(29, 0.6, -5, 0.92));
  set('--fx-swash-w', swash(47, 0.55, 7));
}
