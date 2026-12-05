import { audio, bus, duckMusic } from './audioBus';
import { KM_KAGURA, KM_SHAKES, KM_TIME, KM_WAKE } from './komakiFx';

// 神代小莳「神降」的声音（都是合成的，跟着 komakiFx.ts 的时间走）：
// 全桌暗下去时底下起一层低低的嗡声和一阵风，御币挥两下「沙——沙」，神纹落下来时一串往上走的细铃，
// 落地一声太鼓似的「咚」，接一个钟一样的亮和音。神乐降新神先摇三下神乐铃；醒来是一串轻轻往上的铃。

function tone(a: AudioContext, f: number, at: number, dur: number, vol: number, type: OscillatorType = 'sine', attack = 0.012): void {
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.value = f;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(gain).connect(bus('sfx', a));
  osc.start(at);
  osc.stop(at + dur + 0.05);
}

// 慢慢起来、慢慢落下的一层（rise 秒起来）
function swell(a: AudioContext, f: number, at: number, dur: number, vol: number, rise: number, type: OscillatorType = 'sine'): void {
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.value = f;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + rise);
  gain.gain.setValueAtTime(vol, at + Math.max(rise, dur - 0.8));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(gain).connect(bus('sfx', a));
  osc.start(at);
  osc.stop(at + dur + 0.05);
}

function glide(a: AudioContext, at: number, f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'sine'): void {
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, at);
  osc.frequency.exponentialRampToValueAtTime(f1, at + dur);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + dur * 0.6);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(gain).connect(bus('sfx', a));
  osc.start(at);
  osc.stop(at + dur + 0.05);
}

// 一段滤过的噪声：风、纸扫过去、铃里沙沙的那一层（f0 滑到 f1）
function noise(a: AudioContext, at: number, dur: number, vol: number, kind: BiquadFilterType, f0: number, f1 = f0, q = 1, shape: 'hit' | 'swell' = 'hit'): void {
  const len = Math.max(1, Math.floor(a.sampleRate * dur));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const x = i / len;
    data[i] = (Math.random() * 2 - 1) * (shape === 'hit' ? (1 - x) ** 2 : Math.sin(Math.PI * x) ** 1.5);
  }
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

// 神乐铃摇一下：一把高音的小铃错开一点点响，带一层沙沙声
function bellShake(a: AudioContext, at: number, vol: number): void {
  const base = [2637, 2960, 3136, 3520, 3951, 4186, 4699, 5274];
  base.forEach((f, i) => tone(a, f * (1 + (Math.random() - 0.5) * 0.012), at + i * 0.011 + Math.random() * 0.025, 0.45 + Math.random() * 0.35, (0.022 + Math.random() * 0.01) * vol));
  noise(a, at, 0.22, 0.05 * vol, 'highpass', 6500, 6500, 0.8);
}

// 太鼓似的「咚」：一个往下沉的低音，加一下闷闷的皮面声
function drum(a: AudioContext, at: number, vol: number): void {
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(92, at);
  osc.frequency.exponentialRampToValueAtTime(46, at + 0.5);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.42 * vol, at + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
  osc.connect(gain).connect(bus('sfx', a));
  osc.start(at);
  osc.stop(at + 0.95);
  noise(a, at, 0.12, 0.16 * vol, 'lowpass', 900, 300, 0.7);
}

// 钟一样的和音：每个音带一个不成倍数的泛音，慢慢散开
function bellChord(a: AudioContext, at: number, notes: number[], vol: number, dur = 2.4): void {
  for (const f of notes) {
    tone(a, f, at, dur, vol, 'sine', 0.006);
    tone(a, f * 2.76, at, dur * 0.45, vol * 0.35, 'sine', 0.004);
    tone(a, f * 5.4, at, dur * 0.2, vol * 0.15, 'sine', 0.003);
  }
}

// 降神（kagura：先摇三下神乐铃，降神晚 KM_KAGURA 秒开始）
export function playKomakiDescentSound(kagura: boolean): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  const t0 = now + (kagura ? KM_KAGURA : 0);
  const k = KM_TIME;
  duckMusic((kagura ? KM_KAGURA : 0) + k.out + 0.4);
  if (kagura) {
    for (const s of KM_SHAKES) bellShake(a, now + s, 1);
    swell(a, 587.33, now, KM_KAGURA + 0.4, 0.018, 0.4);
  }
  // 全桌暗下去：一层低低的嗡声（D 和 A），一阵屏住气似的风
  swell(a, 73.42, t0, k.land + 1.4, 0.09, 0.9, 'triangle');
  swell(a, 110, t0 + 0.1, k.land + 1.2, 0.05, 0.9);
  swell(a, 146.83, t0 + 0.3, k.land + 0.6, 0.025, 0.8);
  noise(a, t0, 1.5, 0.06, 'lowpass', 260, 900, 0.7, 'swell');
  // 御币挥两下：沙——沙
  noise(a, t0 + k.swing + 0.08, 0.3, 0.07, 'bandpass', 1700, 3800, 1.3, 'swell');
  noise(a, t0 + k.swing + 0.42, 0.3, 0.06, 'bandpass', 3600, 1600, 1.3, 'swell');
  // 神纹落下来：一串往上走的细铃，底下一道往上拔的光
  const fall = k.land - k.drop;
  const steps = [1174.66, 1318.51, 1567.98, 1760, 2093, 2349.32, 2637];
  steps.forEach((f, i) => tone(a, f, t0 + k.drop + (fall * i) / steps.length, 0.7, 0.022 + i * 0.002));
  glide(a, t0 + k.drop, 220, 880, fall, 0.03, 'triangle');
  noise(a, t0 + k.drop, fall, 0.03, 'highpass', 3000, 7000, 0.7, 'swell');
  // 落地：咚，接一个钟一样的亮和音（D 大调的五声：D、A、D、F♯）
  drum(a, t0 + k.land, 1);
  bellChord(a, t0 + k.land + 0.02, [587.33, 880, 1174.66, 1479.98], 0.05);
  noise(a, t0 + k.land, 1.4, 0.03, 'highpass', 5000, 9000, 0.6, 'swell');
}

// 醒来：神离开了。一串轻轻往上的铃，一声往上飘的风
export function playKomakiWakeSound(): void {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  duckMusic(KM_WAKE);
  [880, 1174.66, 1318.51, 1760, 2349.32].forEach((f, i) => tone(a, f, now + 0.05 + i * 0.09, 0.8, 0.03 - i * 0.003));
  noise(a, now, 0.9, 0.04, 'bandpass', 600, 2600, 0.9, 'swell');
  swell(a, 293.66, now, 1.2, 0.03, 0.3);
}
