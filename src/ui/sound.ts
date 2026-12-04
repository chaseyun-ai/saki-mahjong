// 用 WebAudio 合成的简单音效，不需要音频文件。全部接在音效总线上（audioBus.ts），音量归声音设置里的「音效」管
import { audio, bus } from './audioBus';
import { vary } from './vary';
import { playCustomSfx } from './customSfx';

export { audio };

// 落桌声的几种音色：freq 带通中心（Hz），q 带宽，vol 音量，len 长度（秒），decay 衰减快慢（越大越脆）。
// 第一种是原来那一声；微变化开着时三种轮换（不连着两次同一种），每次再在频率、音量、长度上浮动一点
const CLICKS = [
  { freq: 2200, q: 1, vol: 0.6, len: 0.05, decay: 4 }, // 原来的“啪”
  { freq: 1750, q: 0.8, vol: 0.68, len: 0.058, decay: 3.2 }, // 拍得重一点，闷一点
  { freq: 2700, q: 1.6, vol: 0.5, len: 0.042, decay: 5 }, // 轻放，牌角碰桌的“咔”
];

// 落桌那一下多响：soft 轻轻放下，click 平常的一声，slap 重重拍下去
export type ClickWeight = 'soft' | 'click' | 'slap';

// 一小段带通噪声：落桌声、拍桌的闷响都是它
function clickHit(a: AudioContext, freq: number, q: number, vol: number, seconds: number, decay: number, pan = 0, type: BiquadFilterType = 'bandpass'): void {
  const len = Math.max(1, Math.floor(a.sampleRate * seconds));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** decay;
  const src = a.createBufferSource();
  src.buffer = buf;
  const filter = a.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  const gain = a.createGain();
  gain.gain.value = vol;
  let out: AudioNode = src.connect(filter).connect(gain);
  if (pan) {
    const panner = a.createStereoPanner?.();
    if (panner) {
      panner.pan.value = pan;
      out = out.connect(panner);
    }
  }
  out.connect(bus('sfx', a));
  src.start();
}

// 打牌落桌的“啪”。pan 是左右声道（-1 左到 1 右，下家在右、上家在左）；varied 为 true 时随机微变化；
// weight 是出牌的样子定的轻重（不给就是平常的一声，三种音色轮着来）
export function playClick(opts: { pan?: number; varied?: boolean; weight?: ClickWeight } = {}): void {
  // 素材导入换了落桌声：放换上的（轻放小声、重拍大声一点）
  if (playCustomSfx('click', { pan: opts.varied && vary.on ? opts.pan : 0, vol: opts.weight === 'slap' ? 1.3 : opts.weight === 'soft' ? 0.6 : 1 })) return;
  const a = audio();
  if (!a) return;
  const on = !!opts.varied && vary.on;
  const w = opts.weight ?? 'click';
  const c = w === 'slap' ? CLICKS[1] : w === 'soft' ? CLICKS[2] : CLICKS[on ? vary.pick('click', CLICKS.length) : 0];
  const loud = w === 'slap' ? 1.3 : w === 'soft' ? 0.6 : 1;
  const freq = on ? c.freq * (1 + vary.bell() * 0.12) : c.freq;
  // ±1.5 dB
  const vol = (on ? c.vol * 10 ** ((vary.bell() * 1.5) / 20) : c.vol) * loud;
  const pan = on && opts.pan ? opts.pan : 0;
  clickHit(a, freq, c.q, vol, on ? vary.jitter(c.len, 0.15) : c.len, c.decay, pan);
  // 重拍：底下垫一记桌子的闷响
  if (w === 'slap') clickHit(a, 320, 0.7, 0.5, 0.09, 2.4, pan, 'lowpass');
}

// 牌贴着桌面滑、转的沙沙声（滑着出牌、立直宣言牌转横、横推）
export function playScrape(pan = 0, seconds = 0.2): void {
  const a = audio();
  if (!a) return;
  const len = Math.floor(a.sampleRate * seconds);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  // 两头轻、中间响
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / len) ** 0.7;
  const src = a.createBufferSource();
  src.buffer = buf;
  const filter = a.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1300;
  filter.Q.value = 0.6;
  const gain = a.createGain();
  gain.gain.value = 0.16;
  let out: AudioNode = src.connect(filter).connect(gain);
  if (pan && vary.on) {
    const panner = a.createStereoPanner?.();
    if (panner) {
      panner.pan.value = pan;
      out = out.connect(panner);
    }
  }
  out.connect(bus('sfx', a));
  src.start();
}

// 能力发动的提示音。vol：角色同时说了台词时压低一点（下面吃碰杠、立直、和牌的也一样）
export function playChime(vol = 1): void {
  if (playCustomSfx('chime', { vol })) return;
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  [880, 1320].forEach((f, i) => {
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = 'sine';
    osc.frequency.value = f;
    gain.gain.setValueAtTime(0.0001, now + i * 0.08);
    gain.gain.exponentialRampToValueAtTime(0.15 * vol, now + i * 0.08 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.08 + 0.5);
    osc.connect(gain).connect(bus('sfx', a));
    osc.start(now + i * 0.08);
    osc.stop(now + i * 0.08 + 0.55);
  });
}

function tone(a: AudioContext, f: number, start: number, dur: number, vol: number, type: OscillatorType): void {
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.value = f;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(vol, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(gain).connect(bus('sfx', a));
  osc.start(start);
  osc.stop(start + dur + 0.05);
}

// 吃碰杠：短促有力的两声
export function playCall(vol = 1): void {
  if (playCustomSfx('call', { vol })) return;
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  tone(a, 196, now, 0.25, 0.25 * vol, 'triangle');
  tone(a, 392, now + 0.06, 0.3, 0.18 * vol, 'square');
  playClick();
}

// 立直：低音加上扬的滑音
export function playRiichi(vol = 1): void {
  if (playCustomSfx('riichi', { vol })) return;
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(220, now);
  osc.frequency.exponentialRampToValueAtTime(880, now + 0.35);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.12 * vol, now + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
  osc.connect(gain).connect(bus('sfx', a));
  osc.start(now);
  osc.stop(now + 0.65);
  tone(a, 110, now, 0.5, 0.3 * vol, 'triangle');
}

// 和牌：上行琶音
export function playWin(vol = 1): void {
  if (playCustomSfx('win', { vol })) return;
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  [523, 659, 784, 1047, 1319].forEach((f, i) => tone(a, f, now + i * 0.07, 0.9, 0.14 * vol, 'triangle'));
  tone(a, 131, now, 1.2, 0.25 * vol, 'sine');
}

// 智叶的居合：出鞘的“铮”。一段往上扫的金属摩擦声，接两个不成倍数的高频泛音，像刀身在震
export function playIaiDraw(): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  const len = Math.floor(a.sampleRate * 0.22);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / len) ** 0.6;
  const src = a.createBufferSource();
  src.buffer = buf;
  const filter = a.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 5;
  filter.frequency.setValueAtTime(2400, now);
  filter.frequency.exponentialRampToValueAtTime(9000, now + 0.2);
  const gain = a.createGain();
  gain.gain.value = 0.5;
  src.connect(filter).connect(gain).connect(bus('sfx', a));
  src.start(now);
  [3140, 4710, 6280].forEach((f, i) => {
    const osc = a.createOscillator();
    const g = a.createGain();
    osc.type = 'sine';
    osc.frequency.value = f * (1 + i * 0.013);
    g.gain.setValueAtTime(0.0001, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.09 / (i + 1), now + 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.15 + 0.9 / (i + 1));
    osc.connect(g).connect(bus('sfx', a));
    osc.start(now + 0.12);
    osc.stop(now + 1.2);
  });
}

// 明华的歌：哼一句。唱到第几段就哼几个音再加两个（五声音阶往上走），每个音带一点颤
export function playSong(level: number): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
  const n = Math.min(scale.length, 2 + Math.max(1, level));
  for (let i = 0; i < n; i++) {
    const t = now + i * 0.19;
    const osc = a.createOscillator();
    const vib = a.createOscillator();
    const depth = a.createGain();
    const gain = a.createGain();
    osc.type = 'sine';
    osc.frequency.value = scale[i];
    vib.frequency.value = 5.5;
    depth.gain.value = 5;
    vib.connect(depth).connect(osc.frequency);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.13, t + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + (i === n - 1 ? 0.7 : 0.3));
    osc.connect(gain).connect(bus('sfx', a));
    osc.start(t);
    vib.start(t);
    osc.stop(t + 0.8);
    vib.stop(t + 0.8);
    tone(a, scale[i] * 2, t, 0.25, 0.02, 'sine');
  }
}

// 由晖子的左手：像推开一扇窗——一阵很轻的气流声，跟着几声往上走的玻璃似的清响。big 是左手的局和牌时（多走一步，更亮、更长）
export function playWindow(big = false): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  // 气流：带通滤过的噪声，慢慢起来再散
  const len = big ? 1.6 : 1.1;
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * len), a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;
  const band = a.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = 0.8;
  band.frequency.setValueAtTime(700, now);
  band.frequency.exponentialRampToValueAtTime(2600, now + len * 0.7);
  const air = a.createGain();
  air.gain.setValueAtTime(0.0001, now);
  air.gain.exponentialRampToValueAtTime(0.05, now + 0.25);
  air.gain.exponentialRampToValueAtTime(0.0001, now + len);
  src.connect(band).connect(air).connect(bus('sfx', a));
  src.start(now);
  src.stop(now + len + 0.05);
  // 清响：E6 G#6 B6（和牌时再加 E7），一声比一声晚一点
  const notes = big ? [1318.51, 1661.22, 1975.53, 2637.02] : [1318.51, 1661.22, 1975.53];
  notes.forEach((f, i) => {
    const t = now + 0.18 + i * 0.11;
    tone(a, f, t, big ? 1.6 : 1.1, 0.05, 'sine');
    tone(a, f * 2.01, t, 0.5, 0.012, 'sine');
  });
}

// 明华的风：一阵风吹过去的“呼”（带通的噪声，音高先升后降）。vol 0–1
export function playBreeze(vol = 1): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  const dur = 1.1;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;
  const filter = a.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.2;
  filter.frequency.setValueAtTime(500, now);
  filter.frequency.exponentialRampToValueAtTime(1500, now + dur * 0.45);
  filter.frequency.exponentialRampToValueAtTime(600, now + dur);
  const gain = a.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.22 * vol, now + dur * 0.4);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  src.connect(filter).connect(gain).connect(bus('sfx', a));
  src.start(now);
}

// 梅根的决斗开始：靴子踩地两步、马刺一响，远处一声低低的风
export function playDuelStart(): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  noiseHit(a, now, 0.9, 0.1, 'bandpass', 300, 520, 0.8);
  for (const [i, at] of [0.15, 0.6].entries()) {
    noiseHit(a, now + at, 0.12, 0.3, 'lowpass', 260, 90, 1);
    tone(a, 2400 + i * 300, now + at + 0.07, 0.16, 0.05, 'triangle');
    tone(a, 3300 + i * 300, now + at + 0.09, 0.14, 0.035, 'triangle');
  }
}

// 决斗里对手每摸一次牌：转轮转一格的“咔”，加一声很轻的马刺
export function playDuelStep(): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  noiseHit(a, now, 0.035, 0.22, 'highpass', 2600, 3200, 1.5);
  noiseHit(a, now + 0.06, 0.05, 0.16, 'bandpass', 1400, 900, 3);
  tone(a, 2900, now + 0.1, 0.12, 0.03, 'triangle');
}

// 击中：一声枪响（噪声爆音加一个往下掉的低音，后面拖一点回声）
export function playGunshot(): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  noiseHit(a, now, 0.09, 0.9, 'lowpass', 5200, 900, 0.7);
  noiseHit(a, now + 0.02, 0.5, 0.4, 'lowpass', 1800, 220, 0.6);
  noiseHit(a, now + 0.22, 0.7, 0.14, 'bandpass', 700, 300, 0.8);
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(170, now);
  osc.frequency.exponentialRampToValueAtTime(42, now + 0.28);
  gain.gain.setValueAtTime(0.5, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
  osc.connect(gain).connect(bus('sfx', a));
  osc.start(now);
  osc.stop(now + 0.36);
}

// 逃脱：转轮空转的“咔哒”
export function playDuelMiss(): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  for (let i = 0; i < 4; i++) noiseHit(a, now + i * 0.07, 0.03, 0.16 - i * 0.03, 'highpass', 2400, 3000, 1.5);
  noiseHit(a, now + 0.34, 0.06, 0.2, 'bandpass', 900, 600, 3);
}

// 梅根的暗阁：别的声音都关掉了（audioBus 的 hushAll），有人立直、鸣牌时只隔着听到很闷的一下，从那一家的方向来。
// 立直是低低的两下心跳似的闷响，鸣牌是短一点的一下。走 aside，不被关掉
export function playMuffled(kind: 'riichi' | 'call', pan = 0): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  const out = a.createBiquadFilter();
  out.type = 'lowpass';
  out.frequency.value = 420;
  out.Q.value = 0.4;
  let dest: AudioNode = bus('aside', a);
  const panner = pan ? a.createStereoPanner?.() : null;
  if (panner) {
    panner.pan.value = pan;
    panner.connect(dest);
    dest = panner;
  }
  out.connect(dest);
  const thump = (at: number, f: number, vol: number, dur: number) => {
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, now + at);
    osc.frequency.exponentialRampToValueAtTime(f * 0.55, now + at + dur);
    gain.gain.setValueAtTime(0.0001, now + at);
    gain.gain.exponentialRampToValueAtTime(vol, now + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + at + dur);
    osc.connect(gain).connect(out);
    osc.start(now + at);
    osc.stop(now + at + dur + 0.05);
  };
  if (kind === 'riichi') {
    thump(0, 96, 0.5, 0.34);
    thump(0.3, 82, 0.38, 0.42);
  } else thump(0, 130, 0.4, 0.26);
}

// 智叶的居合：拇指把刀镡推开鞘口的一声轻响（很轻，一局里可能响好几回）
export function playIaiPush(): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  const len = Math.floor(a.sampleRate * 0.02);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 4;
  const src = a.createBufferSource();
  src.buffer = buf;
  const filter = a.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 2900;
  filter.Q.value = 3;
  const gain = a.createGain();
  gain.gain.value = 0.3;
  src.connect(filter).connect(gain).connect(bus('sfx', a));
  src.start(now);
  tone(a, 4200, now + 0.01, 0.16, 0.035, 'sine');
}

// 智叶的居合：收刀的“咔”。刀镡碰到鞘口的一声短促的木头响
export function playIaiSheath(): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  const len = Math.floor(a.sampleRate * 0.035);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 5;
  const src = a.createBufferSource();
  src.buffer = buf;
  const filter = a.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1300;
  filter.Q.value = 2.5;
  const gain = a.createGain();
  gain.gain.value = 0.7;
  src.connect(filter).connect(gain).connect(bus('sfx', a));
  src.start(now);
  tone(a, 240, now, 0.09, 0.22, 'triangle');
}

// 自摸砸牌：牌翻起来炸开的“砰”。一记往下沉的闷响（桌子被震了一下），一声更重、更闷的“啪”，后面卷一阵风
export function playSlam(): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(150, now);
  osc.frequency.exponentialRampToValueAtTime(46, now + 0.2);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.6, now + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
  osc.connect(gain).connect(bus('sfx', a));
  osc.start(now);
  osc.stop(now + 0.35);
  const len = Math.floor(a.sampleRate * 0.1);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  const src = a.createBufferSource();
  src.buffer = buf;
  const filter = a.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1400;
  filter.Q.value = 0.7;
  const g2 = a.createGain();
  g2.gain.value = 0.9;
  src.connect(filter).connect(g2).connect(bus('sfx', a));
  src.start(now);
  // 旋风：滤过的噪声，频率先往上卷再落下来
  const wl = Math.floor(a.sampleRate * 0.6);
  const wb = a.createBuffer(1, wl, a.sampleRate);
  const wd = wb.getChannelData(0);
  for (let i = 0; i < wl; i++) wd[i] = Math.random() * 2 - 1;
  const ws = a.createBufferSource();
  ws.buffer = wb;
  const wf = a.createBiquadFilter();
  wf.type = 'bandpass';
  wf.Q.value = 1.4;
  wf.frequency.setValueAtTime(500, now);
  wf.frequency.exponentialRampToValueAtTime(2600, now + 0.18);
  wf.frequency.exponentialRampToValueAtTime(700, now + 0.6);
  const wg = a.createGain();
  wg.gain.setValueAtTime(0.0001, now);
  wg.gain.exponentialRampToValueAtTime(0.22, now + 0.06);
  wg.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
  ws.connect(wf).connect(wg).connect(bus('sfx', a));
  ws.start(now);
  ws.stop(now + 0.62);
}

// 宫永照的旋风自摸：一阵卷起来的风声（滤过的噪声，频率先往上卷再落下来），size 0–1，连和越多越响、越长
export function playWhirl(size = 0): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  const dur = 1.3 + 0.6 * size;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  for (const [f0, f1, f2, q, vol] of [
    [320, 1900 + 700 * size, 520, 1.3, 0.2 + 0.12 * size],
    [140, 620, 180, 0.8, 0.14 + 0.1 * size],
  ]) {
    const src = a.createBufferSource();
    src.buffer = buf;
    const filter = a.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(f0, now);
    filter.frequency.exponentialRampToValueAtTime(f1, now + dur * 0.35);
    filter.frequency.exponentialRampToValueAtTime(f2, now + dur);
    const gain = a.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + dur * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter).connect(gain).connect(bus('sfx', a));
    src.start(now);
    src.stop(now + dur + 0.02);
  }
}

// 电弧“噼啪”一声：高频的噪声一截一截地断开（像电火花），底下垫一下低沉的“嗡”。vol 0–1
export function playCrackle(vol = 1): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  const dur = 0.22;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  // 一截一截：每 6–20 毫秒换一次开关，开着的时候是噪声，越往后开得越少
  let on = true;
  let next = 0;
  for (let i = 0; i < len; i++) {
    if (i >= next) {
      on = Math.random() < 0.75 - (0.5 * i) / len;
      next = i + Math.floor(a.sampleRate * (0.006 + Math.random() * 0.014));
    }
    data[i] = on ? (Math.random() * 2 - 1) * (1 - i / len) : 0;
  }
  const src = a.createBufferSource();
  src.buffer = buf;
  const hp = a.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 2200;
  const g = a.createGain();
  g.gain.value = 0.32 * vol;
  src.connect(hp).connect(g).connect(bus('sfx', a));
  src.start(now);
  const osc = a.createOscillator();
  const og = a.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(110, now);
  osc.frequency.exponentialRampToValueAtTime(55, now + 0.18);
  og.gain.setValueAtTime(0.0001, now);
  og.gain.exponentialRampToValueAtTime(0.09 * vol, now + 0.01);
  og.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
  const lp = a.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 600;
  osc.connect(lp).connect(og).connect(bus('sfx', a));
  osc.start(now);
  osc.stop(now + 0.22);
}

// 天江衣的海底捞月砸进海里：一记闷响，“哗”地一下水被拍开（滤过的噪声，高频很快收掉），后面一串零零落落的水珠落回水面
export function playSplash(): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(120, now);
  osc.frequency.exponentialRampToValueAtTime(38, now + 0.25);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.5, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
  osc.connect(gain).connect(bus('sfx', a));
  osc.start(now);
  osc.stop(now + 0.42);
  // 水被拍开：噪声从亮到暗、慢慢收掉
  const dur = 0.9;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = a.createBufferSource();
  src.buffer = buf;
  const filter = a.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(5200, now);
  filter.frequency.exponentialRampToValueAtTime(500, now + dur);
  filter.Q.value = 0.6;
  const g2 = a.createGain();
  g2.gain.setValueAtTime(0.0001, now);
  g2.gain.exponentialRampToValueAtTime(0.55, now + 0.015);
  g2.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  src.connect(filter).connect(g2).connect(bus('sfx', a));
  src.start(now);
  // 水珠落回来：一个个往上滑的短音
  for (let i = 0; i < 9; i++) {
    const at = now + 0.25 + Math.random() * 0.7;
    const f = 900 + Math.random() * 1600;
    const o = a.createOscillator();
    const gd = a.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f, at);
    o.frequency.exponentialRampToValueAtTime(f * 1.8, at + 0.06);
    gd.gain.setValueAtTime(0.0001, at);
    gd.gain.exponentialRampToValueAtTime(0.05 * (1 - i / 12), at + 0.004);
    gd.gain.exponentialRampToValueAtTime(0.0001, at + 0.08);
    o.connect(gd).connect(bus('sfx', a));
    o.start(at);
    o.stop(at + 0.1);
  }
}

// 宫永咲的岭上开花：牌砸下去、旋风卷出去的那一下，一串很轻的高音铃往上走，后面拖一阵风声（花瓣、星光飘起来）。big 0–1：和得越大铃越多、风越长
export function playLily(big = 0): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime + 0.02;
  const notes = [1568, 1976, 2349, 2637, 3136, 3520, 3951].slice(0, 4 + Math.round(big * 3));
  notes.forEach((f, i) => tone(a, f, now + i * 0.065, 1.4, 0.045, 'sine'));
  tone(a, 784, now, 1.6, 0.06, 'sine');
  // 风：滤过的噪声慢慢起来再落下去
  const dur = 1.2 + big * 1.4;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;
  const filter = a.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(900, now);
  filter.frequency.linearRampToValueAtTime(2400, now + dur);
  filter.Q.value = 0.9;
  const gain = a.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.07 + big * 0.05, now + 0.35);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  src.connect(filter).connect(gain).connect(bus('sfx', a));
  src.start(now);
  src.stop(now + dur + 0.05);
}

// ---------- 宫永照的照魔镜（mirrorCut.ts） ----------

// 三拍各一声：crack 地面裂开（一阵低沉的隆隆声，上面叠几下石头崩裂的“喀啦”），
// shatter 碎裂（一下闷响，接一把碎玻璃似的高音），reveal 镜子立起来（一声又冷又长的泛音，底下压一个低音）
export function playMirror(cue: 'crack' | 'shatter' | 'reveal'): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  if (cue === 'crack') {
    noiseHit(a, now, 1.0, 0.5, 'lowpass', 260, 90, 0.9);
    for (const [at, f] of [[0.12, 900], [0.3, 1300], [0.46, 760], [0.6, 1500], [0.74, 1100]] as const) {
      noiseHit(a, now + at, 0.09, 0.26, 'bandpass', f, f * 0.5, 2.5);
    }
    return;
  }
  if (cue === 'shatter') {
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.3);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.5, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
    osc.connect(gain).connect(bus('sfx', a));
    osc.start(now);
    osc.stop(now + 0.45);
    noiseHit(a, now, 0.45, 0.34, 'highpass', 2600, 6500, 0.7);
    // 碎片落下去的叮叮声：一串越来越轻的高音
    [3520, 5274, 4186, 6272, 4699, 7040].forEach((f, i) => tone(a, f, now + 0.03 + i * 0.045, 0.16, 0.05 * (1 - i * 0.12), 'sine'));
    return;
  }
  for (const [f, vol, at] of [[110, 0.16, 0], [880, 0.05, 0.02], [1318.5, 0.045, 0.1], [1760, 0.03, 0.2]] as const) {
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = 'sine';
    osc.frequency.value = f;
    // 高音上轻轻颤着，像镜面在响
    if (f > 400) {
      const lfo = a.createOscillator();
      const depth = a.createGain();
      lfo.frequency.value = 5.5;
      depth.gain.value = f * 0.004;
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(now + at);
      lfo.stop(now + at + 1.7);
    }
    gain.gain.setValueAtTime(0.0001, now + at);
    gain.gain.exponentialRampToValueAtTime(vol, now + at + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + at + 1.6);
    osc.connect(gain).connect(bus('sfx', a));
    osc.start(now + at);
    osc.stop(now + at + 1.7);
  }
}

// ---------- 涉谷尧深的收获时期（harvestCut.ts） ----------

// 一个慢慢起来、慢慢收掉的正弦音（铺底的那种）
function pad(a: AudioContext, f: number, at: number, dur: number, vol: number): void {
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = 'sine';
  osc.frequency.value = f;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + Math.min(0.45, dur * 0.35));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(gain).connect(bus('sfx', a));
  osc.start(at);
  osc.stop(at + dur + 0.05);
}

// 音高从 f0 滑到 f1 的一声（往下是沉下去的「咕」，往上是冒出来的芽）
function glide(a: AudioContext, at: number, f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'sine'): void {
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, at);
  osc.frequency.exponentialRampToValueAtTime(f1, at + dur);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(gain).connect(bus('sfx', a));
  osc.start(at);
  osc.stop(at + dur + 0.05);
}

// 石户霞的百目睁开（kasumiEyes.ts）：底下一声慢慢起来的低音，上面一只眼睛一声很轻的铃，从近到远一只只响，
// 全睁开时落一个空空的和音。k：一共 n 只，第一只 first 秒开始睁、每只晚 step 秒、一只睁 blink 秒（kasumiEyes.ts 的 KS_CUE）；
// delay 晚多久开始（电脑请神时那一页先淡进来），vol 音量
export function playEyesOpen(k: { n: number; first: number; step: number; blink: number }, delay = 0, vol = 1): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime + delay;
  const n = k.n;
  const end = k.first + k.step * (n - 1) + k.blink;
  pad(a, 98, now, end + 1.1, 0.085 * vol);
  pad(a, 146.8, now + 0.08, end + 0.9, 0.05 * vol);
  // 神乐铃似的一串：五声音阶往上走，后面的轻一些
  const scale = [1174.7, 1318.5, 1568, 1760, 2093, 2349.3, 2637];
  for (let i = 0; i < n; i++) tone(a, scale[i % scale.length] * (i >= scale.length ? 2 : 1), now + k.first + k.step * i, 0.42, (0.026 - i * 0.0008) * vol, 'sine');
  for (const f of [392, 587.3, 784]) pad(a, f, now + end - 0.1, 1.2, 0.03 * vol);
}

// 涉谷尧深「收获时期」每一下（都是合成的）。两版共用的：tint 一层盖上来、桌面泛光（一个慢慢亮起来的和弦），sprout 抽芽（往上挑的一声），
// bloom 冒芽、抽穗（几声风铃似的高音），fruit 转熟（一串轻轻的「啵」），reveal 化成牌、手牌上方出字（一个暖暖的和弦），
// sweep 一齐往下掉、手牌滑进来（一阵风，几下牌碰牌的「嗒」），out 落进手牌、回到牌桌。
// 完整版（harvestFull.ts）另有：beam 牌河里第一张化成一道光（往上拔的一声，带一层细细的亮），sow 其余的变白、沉进桌面（一串往下的「咕」，底下一声低低的回响），
// wipe 粗藤迎面长过来（一阵由低到高的风），swell 串上的头一颗颗鼓成果子（一串往上鼓的「咕」，一声比一声高，垫一个和弦）
export function playHarvest(cue: 'tint' | 'beam' | 'sow' | 'sprout' | 'wipe' | 'bloom' | 'swell' | 'fruit' | 'sweep' | 'reveal' | 'out'): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  if (cue === 'tint') {
    for (const [f, vol, at] of [[523.25, 0.05, 0], [783.99, 0.04, 0.14], [1046.5, 0.028, 0.28]] as const) pad(a, f, now + at, 1.8, vol);
    return;
  }
  if (cue === 'beam') {
    glide(a, now, 392, 1568, 0.7, 0.09);
    noiseHit(a, now + 0.05, 0.9, 0.035, 'highpass', 5200, 7400, 0.7);
    for (const [f, at] of [[1568, 0.3], [2093, 0.45], [2637, 0.6]] as const) tone(a, f, now + at, 0.9, 0.03, 'sine');
    return;
  }
  if (cue === 'sow') {
    for (let i = 0; i < 5; i++) glide(a, now + 0.2 + i * 0.09 + Math.random() * 0.03, 520 + Math.random() * 120, 170, 0.3, 0.07);
    glide(a, now + 0.55, 120, 62, 1.0, 0.16);
    pad(a, 659.25, now + 0.5, 1.2, 0.025);
    return;
  }
  if (cue === 'sprout') {
    glide(a, now, 340, 880, 0.22, 0.1);
    tone(a, 1318.5, now + 0.16, 0.5, 0.04, 'sine');
    noiseHit(a, now + 0.5, 0.8, 0.03, 'bandpass', 1500, 2400, 0.9);
    return;
  }
  if (cue === 'wipe') {
    noiseHit(a, now, 0.5, 0.07, 'bandpass', 380, 1700, 0.8);
    glide(a, now, 90, 160, 0.45, 0.1);
    return;
  }
  if (cue === 'swell') {
    for (let i = 0; i < 7; i++) glide(a, now + 0.05 + i * 0.12 + Math.random() * 0.04, 250 + i * 24 + Math.random() * 50, 460 + i * 34, 0.13, 0.055);
    for (const [f, vol] of [[196, 0.03], [293.66, 0.026], [392, 0.022]] as const) pad(a, f, now + 0.05, 1.4, vol);
    return;
  }
  if (cue === 'bloom') {
    [1318.5, 1567.98, 1760, 2093, 2349.3].forEach((f, i) => tone(a, f, now + i * 0.11, 0.9, 0.04 * (1 - i * 0.1), 'sine'));
    return;
  }
  if (cue === 'fruit') {
    for (let i = 0; i < 8; i++) glide(a, now + i * 0.07 + Math.random() * 0.03, 700 + Math.random() * 300, 380, 0.09, 0.07);
    tone(a, 2093, now + 0.5, 0.8, 0.03, 'sine');
    return;
  }
  if (cue === 'sweep') {
    noiseHit(a, now, 0.6, 0.06, 'bandpass', 2400, 700, 0.8);
    for (let i = 0; i < 4; i++) noiseHit(a, now + 0.5 + i * 0.07, 0.035, 0.08, 'highpass', 3200, 3200, 0.8);
    return;
  }
  if (cue === 'reveal') {
    for (const [f, vol] of [[261.63, 0.05], [329.63, 0.045], [392, 0.04], [493.88, 0.03], [659.25, 0.03]] as const) pad(a, f, now, 2.2, vol);
    tone(a, 1046.5, now + 0.05, 1.2, 0.05, 'sine');
    tone(a, 1568, now + 0.18, 0.9, 0.03, 'sine');
    return;
  }
  // out
  tone(a, 783.99, now, 0.45, 0.04, 'sine');
  tone(a, 523.25, now + 0.14, 0.6, 0.04, 'sine');
}

// ---------- 涅莉的七姐妹（nellyWave.ts） ----------

// 都轻轻的：summon 召唤（底下一声低低的、慢慢起来的嗡，一阵很轻的风，骑士站定时几下盔甲的轻响），
// block 骑士的盾挡住一次和牌（一声闷响，一点金属的余音），crumble 骑士碎成几块落下去（几下闷闷的碎石声、碎片落地的轻响）
export function playKnights(cue: 'summon' | 'block' | 'crumble'): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  if (cue === 'summon') {
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(62, now);
    osc.frequency.linearRampToValueAtTime(52, now + 2.2);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.13, now + 0.5);
    gain.gain.setValueAtTime(0.13, now + 1.4);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);
    osc.connect(gain).connect(bus('sfx', a));
    osc.start(now);
    osc.stop(now + 2.5);
    surf(a, now, 1.6, 0.07, 160, 420, 0.7, 0.6);
    [0.2, 0.3, 0.36, 0.45, 0.5, 0.58, 0.64].forEach((at, i) => tone(a, 2100 + ((i * 337) % 900), now + at, 0.16, 0.018, 'sine'));
    return;
  }
  if (cue === 'block') {
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(70, now + 0.16);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.24, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(gain).connect(bus('sfx', a));
    osc.start(now);
    osc.stop(now + 0.25);
    noiseHit(a, now, 0.08, 0.1, 'bandpass', 1700, 900, 1.2);
    tone(a, 1245, now + 0.01, 0.45, 0.025, 'sine');
    return;
  }
  for (const at of [0, 0.07, 0.16]) noiseHit(a, now + at, 0.22, 0.16, 'lowpass', 900, 260, 0.8);
  [0.42, 0.55, 0.63, 0.74, 0.86].forEach((at, i) => tone(a, 2600 + ((i * 523) % 1400), now + at, 0.1, 0.022 * (1 - i * 0.15), 'triangle'));
}

// ---------- 全自动麻将机（牌桌风格「自动麻将机」，machine.ts） ----------

// 一截滤过的噪声：kind 带通/低通，从 f0 滑到 f1，at 起响 dur 秒，音量 vol（起音很快、慢慢收掉）
function noiseHit(a: AudioContext, at: number, dur: number, vol: number, kind: BiquadFilterType, f0: number, f1 = f0, q = 1): void {
  const len = Math.max(1, Math.floor(a.sampleRate * dur));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = a.createBufferSource();
  src.buffer = buf;
  const filter = a.createBiquadFilter();
  filter.type = kind;
  filter.frequency.setValueAtTime(f0, at);
  if (f1 !== f0) filter.frequency.exponentialRampToValueAtTime(f1, at + dur);
  filter.Q.value = q;
  const gain = a.createGain();
  gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(bus('sfx', a));
  src.start(at);
}

// 电机的嗡嗡声：锯齿波加高一个八度的方波，压在低通里，频率从 f0 滑到 f1；前后各淡入淡出一点。
// 上面再叠一串很轻的齿轮“咔咔”声（gears 是每秒几下，0 不要）
function motorHum(a: AudioContext, at: number, dur: number, vol: number, f0: number, f1: number, gears: number): void {
  const lp = a.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 520;
  lp.Q.value = 0.7;
  const gain = a.createGain();
  const fade = Math.min(0.12, dur / 3);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + fade);
  gain.gain.setValueAtTime(vol, at + dur - fade);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  lp.connect(gain).connect(bus('sfx', a));
  for (const [type, mul, v] of [['sawtooth', 1, 1], ['square', 2, 0.35]] as const) {
    const osc = a.createOscillator();
    const g = a.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0 * mul, at);
    osc.frequency.linearRampToValueAtTime(f1 * mul, at + dur * 0.6);
    g.gain.value = v;
    osc.connect(g).connect(lp);
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }
  for (let t = at + 0.05; gears && t < at + dur - 0.05; t += 1 / gears) noiseHit(a, t, 0.012, vol * 0.5, 'bandpass', 2600, 2600, 2);
}

// ---------- 沙滩（牌桌风格「沙滩」，tide.ts）：浪打过来、退潮、沙子聚拢 ----------

// 一段长长的海浪声：白噪声过带通，中心频率从 f0 滑到 f1；音量从很小涨到 vol（peak 秒时最大）再收掉
function surf(a: AudioContext, at: number, dur: number, vol: number, f0: number, f1: number, peak: number, q = 0.7): void {
  const len = Math.max(1, Math.floor(a.sampleRate * (dur + 0.05)));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  // 带一点起伏的噪声：浪里一团团的水声
  let lfo = 0;
  for (let i = 0; i < len; i++) {
    lfo += (Math.random() - 0.5) * 0.02;
    lfo *= 0.999;
    data[i] = (Math.random() * 2 - 1) * (0.75 + Math.min(0.25, Math.abs(lfo) * 4));
  }
  const src = a.createBufferSource();
  src.buffer = buf;
  const filter = a.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(f0, at);
  filter.frequency.exponentialRampToValueAtTime(f1, at + Math.max(0.05, peak));
  filter.Q.value = q;
  const gain = a.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + Math.max(0.05, peak));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(filter).connect(gain).connect(bus('sfx', a));
  src.start(at);
  src.stop(at + dur + 0.05);
}

// 沙滩的几声：surge 浪从远处涌过来（越来越响的水声，dur 秒），crash 浪头拍下来（哗的一声），
// ebb 退潮（沙沙的回水声，里面一串细碎的气泡破裂声，dur 秒），gather 沙子聚拢（轻轻的沙沙声，dur 秒），settle 最后一墩聚好（很轻的一声闷响）
export function playTide(cue: 'surge' | 'crash' | 'ebb' | 'gather' | 'settle', dur = 0.5): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  if (cue === 'surge') {
    surf(a, now, dur + 0.5, 0.22, 380, 1300, dur * 0.85);
    surf(a, now + 0.05, dur + 0.3, 0.1, 120, 260, dur * 0.8, 0.5);
  } else if (cue === 'crash') {
    noiseHit(a, now, 0.6, 0.28, 'bandpass', 2600, 900, 0.6);
    noiseHit(a, now, 0.35, 0.22, 'lowpass', 380, 140, 0.7);
  } else if (cue === 'ebb') {
    surf(a, now, dur + 0.4, 0.13, 2600, 4800, 0.12, 0.8);
    for (let i = 0; i < 26; i++) noiseHit(a, now + Math.random() * dur, 0.012 + Math.random() * 0.01, 0.05 + Math.random() * 0.07, 'bandpass', 3000 + Math.random() * 4000, undefined, 3);
  } else if (cue === 'gather') {
    surf(a, now, Math.max(0.3, dur), 0.06, 5200, 6800, Math.max(0.1, dur * 0.5), 1.2);
    for (let i = 0; i < 18; i++) noiseHit(a, now + Math.random() * dur, 0.02, 0.04 + Math.random() * 0.04, 'bandpass', 4200 + Math.random() * 2500, undefined, 2);
  } else {
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(60, now + 0.12);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.connect(gain).connect(bus('sfx', a));
    osc.start(now);
    osc.stop(now + 0.2);
    noiseHit(a, now, 0.08, 0.08, 'bandpass', 3800, 2200, 1);
  }
}

// ---------- 草甸（牌桌风格「草甸」，gust.ts）：一阵风刮过来把牌吹成花瓣，轻风再把花瓣送回来 ----------

// 草甸的几声：gust 一阵风刮过来（呼的一声，越来越响再过去，里面一丝细细的风哨，dur 秒），scatter 牌被吹散（花瓣、草叶沙沙一阵），
// breeze 轻风把花瓣送回来（很轻的风声加几下沙沙，dur 秒），land 最后一墩落好（很轻的一声“噗”）
export function playGust(cue: 'gust' | 'scatter' | 'breeze' | 'land', dur = 0.5): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  if (cue === 'gust') {
    surf(a, now, dur + 0.35, 0.2, 260, 1250, dur * 0.5, 0.8);
    surf(a, now + 0.05, dur + 0.2, 0.09, 90, 220, dur * 0.45, 0.6);
    surf(a, now + dur * 0.15, dur * 0.8, 0.025, 1900, 2700, dur * 0.4, 9);
  } else if (cue === 'scatter') {
    for (let i = 0; i < 34; i++) {
      const t = Math.random() * dur;
      noiseHit(a, now + t, 0.02 + Math.random() * 0.03, (0.05 + Math.random() * 0.07) * (1 - (t / dur) * 0.6), 'bandpass', 2600 + Math.random() * 4200, undefined, 1.6);
    }
  } else if (cue === 'breeze') {
    surf(a, now, dur + 0.4, 0.07, 420, 900, dur * 0.5, 0.6);
    for (let i = 0; i < 14; i++) noiseHit(a, now + Math.random() * dur, 0.025, 0.03 + Math.random() * 0.035, 'bandpass', 3200 + Math.random() * 3000, undefined, 1.8);
  } else {
    noiseHit(a, now, 0.12, 0.1, 'lowpass', 520, 180, 0.7);
    noiseHit(a, now, 0.05, 0.04, 'bandpass', 3600, 2400, 1.2);
  }
}

// ---------- 原木（牌桌风格「原木」，shuffle.ts）：手搓洗牌 ----------

// 牌碰牌、牌碰木头的一声“嗒”：一小截很窄的带通噪声，叠一点同音高、一下就没的正弦（骨头牌那种脆的音头）
function clack(a: AudioContext, at: number, vol: number, f: number): void {
  noiseHit(a, at, 0.022 + Math.random() * 0.014, vol, 'bandpass', f, f * 0.92, 3.2);
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(f * 1.04, at);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol * 0.35, at + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.02);
  osc.connect(gain).connect(bus('sfx', a));
  osc.start(at);
  osc.stop(at + 0.025);
}

// 原木的几声：pour 一副牌倒在木桌上（一大把“哗啦”，先密后疏，底下一记闷响），scoop 牌扣过来推到中间（一阵碰撞加推牌的摩擦声），
// shuffle 搓牌（哗啦哗啦一阵一阵的，dur 秒），build 码牌山（一墩一墩轻轻的“嗒”，dur 秒），push 牌山往前一推（木头上一记短短的摩擦，推到位“咚”一下）
export function playShuffle(cue: 'pour' | 'scoop' | 'shuffle' | 'build' | 'push', dur = 0.5): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  if (cue === 'pour') {
    for (let i = 0; i < 70; i++) {
      const t = dur * Math.random() ** 1.8;
      clack(a, now + t, (0.07 + Math.random() * 0.09) * (1 - (t / dur) * 0.6), 1500 + Math.random() * 2200);
    }
    noiseHit(a, now + 0.03, 0.3, 0.16, 'lowpass', 300, 120, 0.7);
  } else if (cue === 'scoop') {
    for (let i = 0; i < 30; i++) clack(a, now + Math.random() * dur, 0.05 + Math.random() * 0.07, 1400 + Math.random() * 2000);
    surf(a, now, dur + 0.15, 0.06, 300, 700, dur * 0.4, 0.8);
  } else if (cue === 'shuffle') {
    // 手掌按着牌一把一把地推：一阵密一阵疏（大约一秒三下），一直有一层低低的摩擦声
    const n = Math.round(dur * 75);
    for (let i = 0; i < n; i++) {
      const t = Math.random() * dur;
      const stroke = 0.55 + 0.45 * Math.sin(t * Math.PI * 2 * 3.1);
      const fade = Math.min(1, t / 0.12, (dur - t) / 0.25);
      if (Math.random() > 0.35 + 0.65 * stroke) continue;
      clack(a, now + t, (0.035 + Math.random() * 0.06) * Math.max(0.2, fade), 1300 + Math.random() * 2600);
    }
    surf(a, now, dur + 0.1, 0.05, 260, 520, dur * 0.3, 0.7);
  } else if (cue === 'build') {
    // 四家一起码：一串轻轻的“嗒”，节奏有点乱
    for (let t = 0; t < dur; t += 0.024 + Math.random() * 0.03) clack(a, now + t, 0.04 + Math.random() * 0.04, 1900 + Math.random() * 900);
  } else {
    noiseHit(a, now, Math.max(0.12, dur), 0.1, 'bandpass', 420, 900, 0.9);
    const end = now + Math.max(0.12, dur) - 0.02;
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, end);
    osc.frequency.exponentialRampToValueAtTime(70, end + 0.12);
    gain.gain.setValueAtTime(0.0001, end);
    gain.gain.exponentialRampToValueAtTime(0.2, end + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, end + 0.16);
    osc.connect(gain).connect(bus('sfx', a));
    osc.start(end);
    osc.stop(end + 0.18);
    for (let i = 0; i < 5; i++) clack(a, end + Math.random() * 0.03, 0.05 + Math.random() * 0.04, 2000 + Math.random() * 800);
  }
}

// 原木：和了一局，仪表盘上盖一个小朱印。印章按在木头上“嗒”的一记：一下往下沉的闷响，一点压下去的摩擦，一声很短的木头脆响。
// at：过几秒再响（2D 换局时印要先落一会儿）
export function playStamp(at = 0): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime + at;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(230, now);
  osc.frequency.exponentialRampToValueAtTime(85, now + 0.09);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.34, now + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
  osc.connect(gain).connect(bus('sfx', a));
  osc.start(now);
  osc.stop(now + 0.16);
  noiseHit(a, now, 0.06, 0.2, 'lowpass', 1500, 420, 0.8);
  clack(a, now + 0.002, 0.08, 1650);
}

// ---------- 翻转（牌桌风格「翻转」，原来叫翻牌屏，flip.ts）：像车站的翻牌屏换一屏 ----------

// 一片翻牌拍到挡片上的“嗒”：很短很干的一下塑料声（比骨头牌的 clack 轻、薄），底下带一点点闷的
function flapTick(a: AudioContext, at: number, vol: number): void {
  noiseHit(a, at, 0.008 + Math.random() * 0.006, vol, 'bandpass', 2900 + Math.random() * 1500, undefined, 2.4);
  noiseHit(a, at + 0.001, 0.014, vol * 0.45, 'bandpass', 950 + Math.random() * 250, undefined, 1.6);
}

// 桌面的一块翻板拍平：比牌的“嗒”大、闷，一块铝板拍在框上的“哐”，底下一声很短的低音
function plateClunk(a: AudioContext, at: number, vol: number): void {
  noiseHit(a, at, 0.018 + Math.random() * 0.01, vol, 'bandpass', 1500 + Math.random() * 700, undefined, 1.8);
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(150 + Math.random() * 40, at);
  osc.frequency.exponentialRampToValueAtTime(80, at + 0.06);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol * 0.9, at + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.08);
  osc.connect(gain).connect(bus('sfx', a));
  osc.start(at);
  osc.stop(at + 0.1);
}

// 翻转的几声：clatter 桌上的牌一排排翻下去（一阵哗啦啦的翻牌声，前面密后面疏，dur 秒），
// board 桌面的翻板一波拍平（从对面到自己跟前，dur 秒里一阵“哐哐”，同一排的几块挤在一起），
// riffle 牌山一墩墩翻上来（四家一起，一墩一下“嗒”，dur 秒里均匀排开），latch 都翻好了（“咔哒”一声卡住）
export function playFlip(cue: 'clatter' | 'board' | 'riffle' | 'latch', dur = 0.5): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  if (cue === 'clatter') {
    const n = Math.round(dur * 95);
    for (let i = 0; i < n; i++) {
      const t = dur * Math.random() ** 1.15;
      const fade = Math.min(1, t / 0.06, (dur - t) / 0.3);
      flapTick(a, now + t, (0.05 + Math.random() * 0.06) * Math.max(0.25, fade));
    }
  } else if (cue === 'board') {
    // 一排一排拍下来：十排，每排几块差一点点
    const rows = 10;
    for (let r = 0; r < rows; r++) {
      const t = (dur * r) / (rows - 1);
      for (let k = 0; k < 3; k++) plateClunk(a, now + t + Math.random() * 0.05, 0.05 + Math.random() * 0.03);
    }
  } else if (cue === 'riffle') {
    const n = 17;
    for (let i = 0; i < n; i++) {
      const t = (dur * i) / (n - 1);
      // 四家一起翻，差一点点
      for (let w = 0; w < 4; w++) flapTick(a, now + t + Math.random() * 0.012, 0.045 + Math.random() * 0.035);
    }
  } else {
    flapTick(a, now, 0.14);
    const at = now + 0.012;
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, at);
    osc.frequency.exponentialRampToValueAtTime(120, at + 0.07);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.16, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.1);
    osc.connect(gain).connect(bus('sfx', a));
    osc.start(at);
    osc.stop(at + 0.12);
    flapTick(a, at + 0.018, 0.08);
  }
}

// 翻牌屏仪表盘上的字翻了 n 页（table3d.ts 的 onFlaps，一帧报一次）：几下很轻的“嗒”，挤在这一帧里
export function playFlapTicks(n: number): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  for (let i = 0; i < Math.min(n, 4); i++) flapTick(a, now + Math.random() * 0.03, 0.03 + Math.random() * 0.025);
}

// ---------- 深夜（牌桌风格「深夜」，lamp.ts）：熄灯换局 ----------

// 日光灯启辉器那一下“叮”：很短很高的一声金属响，带一点点电流的“滋”
function tink(a: AudioContext, at: number, vol: number): void {
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(5400 + Math.random() * 500, at);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
  osc.connect(gain).connect(bus('sfx', a));
  osc.start(at);
  osc.stop(at + 0.06);
  noiseHit(a, at, 0.03, vol * 0.8, 'bandpass', 1300, 900, 3);
}

// 镇流器的“嗡”：100 赫兹的电流声（锯齿波压在带通里），dur 秒，前后淡入淡出
function buzz(a: AudioContext, at: number, dur: number, vol: number): void {
  const bp = a.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 420;
  bp.Q.value = 0.9;
  const gain = a.createGain();
  const fade = Math.min(0.05, dur / 3);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + fade);
  gain.gain.setValueAtTime(vol, at + dur - fade * 2);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  bp.connect(gain).connect(bus('sfx', a));
  const osc = a.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.value = 100;
  osc.connect(bp);
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

// 深夜的几声：off 拉灯（拉线开关“啪嗒”两下，底下一点闷的），collect 黑里收牌（稀稀拉拉的碰牌声加一点推牌的摩擦，dur 秒），
// stack 码牌山（一串很轻的“嗒”，dur 秒），flicker 日光灯闪着亮起来（闪一下“叮”一声带一下“嗡”，亮稳以后嗡嗡声慢慢收掉；
// 时间照 lamp.ts 的 FLICK：0.015、0.215 秒各闪一下，0.33 秒起亮上去）
export function playLamp(cue: 'off' | 'collect' | 'stack' | 'flicker', dur = 0.5): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  if (cue === 'off') {
    noiseHit(a, now, 0.012, 0.32, 'bandpass', 3200, 2600, 2.2);
    noiseHit(a, now + 0.055, 0.01, 0.2, 'bandpass', 2400, 2000, 2.2);
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(70, now + 0.08);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    osc.connect(gain).connect(bus('sfx', a));
    osc.start(now);
    osc.stop(now + 0.12);
  } else if (cue === 'collect') {
    for (let i = 0; i < 22; i++) clack(a, now + Math.random() * dur, 0.025 + Math.random() * 0.045, 1300 + Math.random() * 1800);
    surf(a, now, dur + 0.1, 0.035, 280, 600, dur * 0.4, 0.8);
  } else if (cue === 'stack') {
    for (let t = 0; t < dur; t += 0.026 + Math.random() * 0.03) clack(a, now + t, 0.025 + Math.random() * 0.03, 1900 + Math.random() * 900);
  } else {
    tink(a, now + 0.015, 0.09);
    buzz(a, now + 0.015, 0.05, 0.05);
    tink(a, now + 0.215, 0.06);
    buzz(a, now + 0.215, 0.035, 0.04);
    tink(a, now + 0.33, 0.05);
    buzz(a, now + 0.33, Math.max(0.6, dur + 0.5), 0.028);
  }
}

// 换局的声音（table3d.ts 的 onShift）：沙滩那几声给 playTide，草甸那几声给 playGust，原木那几声给 playShuffle，翻转那几声给 playFlip，
// 深夜那几声给 playLamp
export function playShift(
  cue:
    | 'surge'
    | 'crash'
    | 'ebb'
    | 'gather'
    | 'settle'
    | 'gust'
    | 'scatter'
    | 'breeze'
    | 'land'
    | 'pour'
    | 'scoop'
    | 'shuffle'
    | 'build'
    | 'push'
    | 'clatter'
    | 'board'
    | 'riffle'
    | 'latch'
    | 'off'
    | 'collect'
    | 'stack'
    | 'flicker',
  dur = 0.5,
): void {
  if (cue === 'gust' || cue === 'scatter' || cue === 'breeze' || cue === 'land') playGust(cue, dur);
  else if (cue === 'pour' || cue === 'scoop' || cue === 'shuffle' || cue === 'build' || cue === 'push') playShuffle(cue, dur);
  else if (cue === 'clatter' || cue === 'board' || cue === 'riffle' || cue === 'latch') playFlip(cue, dur);
  else if (cue === 'off' || cue === 'collect' || cue === 'stack' || cue === 'flicker') playLamp(cue, dur);
  else playTide(cue, dur);
}

// 全自动麻将机的几声：open 仪表盘抬起来（伺服电机短短一声加一下卡扣），sweep 牌哗啦啦掉进机器（一串高低不一的“嗒”，底下一阵闷响），
// drop 升降板往下沉（往下走的嗡嗡声），close 仪表盘落回去（一记闷响），rise 升降板往上升（电机嗡嗡声加齿轮声，dur 秒），lock 升到顶卡住（“咔哒”）
export function playMachine(cue: 'open' | 'sweep' | 'drop' | 'close' | 'rise' | 'lock', dur = 0.3): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  if (cue === 'open') {
    motorHum(a, now, Math.max(0.15, dur), 0.07, 150, 220, 0);
    noiseHit(a, now + dur, 0.03, 0.35, 'bandpass', 1900, 1900, 1.4);
  } else if (cue === 'sweep') {
    const n = 18;
    for (let i = 0; i < n; i++) {
      const at = now + Math.random() * dur * (i < n * 0.7 ? 0.7 : 1);
      noiseHit(a, at, 0.03 + Math.random() * 0.02, 0.18 + Math.random() * 0.22, 'bandpass', 1800 + Math.random() * 1600, undefined, 1.2);
    }
    noiseHit(a, now, dur + 0.2, 0.12, 'lowpass', 420, 160, 0.7);
  } else if (cue === 'drop') {
    motorHum(a, now, Math.max(0.15, dur), 0.06, 105, 78, 0);
  } else if (cue === 'close') {
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(130, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.14);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.3, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    osc.connect(gain).connect(bus('sfx', a));
    osc.start(now);
    osc.stop(now + 0.22);
    noiseHit(a, now, 0.05, 0.25, 'lowpass', 900);
  } else if (cue === 'rise') {
    motorHum(a, now, Math.max(0.2, dur), 0.09, 72, 92, 22);
  } else {
    noiseHit(a, now, 0.045, 0.5, 'bandpass', 1500, 900, 1);
    noiseHit(a, now + 0.035, 0.03, 0.25, 'bandpass', 2400, 2400, 1.5);
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(80, now + 0.1);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.28, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(gain).connect(bus('sfx', a));
    osc.start(now);
    osc.stop(now + 0.18);
  }
}
