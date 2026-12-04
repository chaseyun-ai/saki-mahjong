import './cropper.css';
import './blinkMaker.css';
import { type BlinkTune, DEFAULT_TUNE, type EyeBox, HALF_AT, type Pixels, blinkFrame, guessEyes } from './blinkGen';
import { type Handle, moveBox, resizeBox } from './cropMath';
import { FIRE_AT, FIRE_SIZE } from './slots';
import { FLAME_TONES, Flame, type FlamePalette, type FlameStyle, drawEyeFires } from '../ui/eyeFlame';

// 「做眨眼」：一张换上的头像，把两个框挪到两只眼睛上，右边马上看得到眨眼的样子；满意了就做出
// 闭眼、半闭眼两张（透明底，只有眼睛那里有东西，blinkGen.ts），调用的人存进「闭眼头像」「半闭眼头像」两格。
// 素材导入页头像格子上的「做眨眼」用它。样子借裁剪框的（cropper.css）。
//
// 眼里有火的人（涅莉，fire）：每个框里多一个圆圈，拖到瞳孔正中（火从那里烧起来）；左边大图上、右边头像框里火照游戏里
// 一样烧，头像框里的还跟着眨眼合上，「火的大小」拉条调多大。只标眼睛、不做闭眼图（mode 'marks'）的是「能力发动头像」「懵逼」那几张：同一个框子，
// 没有闭眼图那几样。框和火的位置调用的人存到那张图自己身上（slots.ts 的 EyeMark），换了图就不算数。

// 一只眼睛：框是头像的像素坐标；fx、fy 是火苗底下那一团在框里的哪儿（框的几成），fs 是火多大
export type EyeMarkPx = EyeBox & { fx?: number; fy?: number; fs?: number };

export interface BlinkMarks {
  eyes: EyeMarkPx[]; // 头像的像素坐标
  tune: BlinkTune;
}

export interface BlinkOptions {
  title: string;
  faceUrl: string;
  color?: string;
  marks?: BlinkMarks | null; // 上次框的（同一张头像再做一次时接着改）
  mode?: 'blink' | 'marks'; // marks：只标眼睛（和火）的位置，不做闭眼图
  fire?: boolean; // 这个人眼里有火（涅莉）：框里有个火苗能拖，右边看得到火
  info?: string; // 只标位置时右边那一行说明换成这句（默认说记在这张图上）
}

export interface BlinkResult {
  shut?: Blob; // 只标位置（mode 'marks'）时没有
  half?: Blob;
  marks: BlinkMarks;
  w: number;
  h: number;
}

// 上次给这个人的这张头像框的眼睛、调的拉条，记在这个浏览器里：重做的时候接着改，不用从头框。
// 头像换了（记号 sig 不一样）就不算数
const MARKS_KEY = 'saki-blink-marks';
type Saved = Record<string, { sig: string; eyes: EyeMarkPx[]; tune: BlinkTune }>;

// 牌桌上每一帧都可能来问（头像框上的火，portraitFire.ts）：存的那串字没变就不再解析
let readRaw: string | null | undefined;
let readVal: Saved = {};
function savedMarks(): Saved {
  try {
    const raw = localStorage.getItem(MARKS_KEY);
    if (raw === readRaw) return readVal;
    readRaw = raw;
    const v: unknown = JSON.parse(raw ?? '{}');
    readVal = v && typeof v === 'object' && !Array.isArray(v) ? (v as Saved) : {};
    return readVal;
  } catch {
    return {};
  }
}

export function loadMarks(owner: string, sig: string): BlinkMarks | null {
  const m = savedMarks()[owner];
  if (!m || m.sig !== sig || !Array.isArray(m.eyes) || !m.eyes.length) return null;
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  if (!m.eyes.every((e) => e && num(e.x) && num(e.y) && num(e.w) && num(e.h))) return null;
  const t = (v: unknown) => (num(v) ? Math.max(-1, Math.min(1, v)) : 0);
  const fire = (e: EyeMarkPx) => ({
    ...(num(e.fx) ? { fx: Math.max(0, Math.min(1, e.fx)) } : {}),
    ...(num(e.fy) ? { fy: Math.max(0, Math.min(1, e.fy)) } : {}),
    ...(num(e.fs) ? { fs: Math.max(FIRE_SIZE.min, Math.min(FIRE_SIZE.max, e.fs)) } : {}),
  });
  return { eyes: m.eyes.slice(0, 2).map((e) => ({ x: e.x, y: e.y, w: e.w, h: e.h, ...fire(e) })), tune: { line: t(m.tune?.line), bow: t(m.tune?.bow), thick: t(m.tune?.thick) } };
}

export function saveMarks(owner: string, sig: string, marks: BlinkMarks): void {
  try {
    localStorage.setItem(MARKS_KEY, JSON.stringify({ ...savedMarks(), [owner]: { sig, ...marks } }));
  } catch {
    // 存不了就不存，下次从头框
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const HANDLES: Handle[] = ['nw', 'ne', 'sw', 'se'];
// 预览用缩小的图算（拖框的时候跟手），存的时候才用原图算
const PREVIEW_LONG = 420;
// 右边的头像框画多大（和牌桌上一个比例：100×121）
const FRAME_W = 132;
const FRAME_H = 160;
// 预览里眨得勤一点，好看清楚
const PREVIEW_EVERY = 1500;
const STEPS: { show: 'half' | 'shut'; ms: number }[] = [
  { show: 'half', ms: 45 },
  { show: 'shut', ms: 85 },
  { show: 'half', ms: 60 },
];
const TUNES: { key: keyof BlinkTune; label: string; lo: string; hi: string }[] = [
  { key: 'line', label: '眼线高低', lo: '高', hi: '低' },
  { key: 'bow', label: '弧度', lo: '上弯', hi: '下弯' },
  { key: 'thick', label: '粗细', lo: '细', hi: '粗' },
];

export function makeBlink(o: BlinkOptions): Promise<BlinkResult | null> {
  return new Promise((resolve) => new BlinkMaker(o, resolve));
}

// 只标眼睛和火的位置（「能力发动头像」「懵逼」这些不眨眼的图）
export function markEyes(o: Omit<BlinkOptions, 'mode'>): Promise<BlinkResult | null> {
  return makeBlink({ ...o, mode: 'marks' });
}

// 右边头像框里看哪一种火（大小和 abilities/nelly.ts 的 NELLY_FIRE 一样）
const FIRE_LOOKS: { v: string; label: string; level: number; style: FlameStyle; palette: FlamePalette }[] = [
  { v: 'calm', label: '平常', level: 0.85, style: 'pupil', palette: 'white' },
  { v: 'red', label: '正红', level: 1.05, style: 'rise', palette: 'red' },
  { v: 'purple', label: '紫峰', level: 1.05, style: 'rise', palette: 'purple' },
];

async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  await img.decode();
  return img;
}

function canvasOf(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function pixelsOf(c: HTMLCanvasElement): Pixels {
  const d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height);
  return { data: d.data, width: d.width, height: d.height };
}

function paint(c: HTMLCanvasElement, p: Pixels): void {
  c.width = p.width;
  c.height = p.height;
  c.getContext('2d')!.putImageData(new ImageData(p.data as Uint8ClampedArray<ArrayBuffer>, p.width, p.height), 0, 0);
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

const toPng = (c: HTMLCanvasElement): Promise<Blob | null> => new Promise((resolve) => c.toBlob(resolve, 'image/png'));

class BlinkMaker {
  private el: HTMLElement;
  private stage!: HTMLElement;
  private view!: HTMLCanvasElement;
  private img: HTMLImageElement | null = null;
  private W = 0;
  private H = 0;
  private k = 1; // 左边的图一个像素画成几个屏幕像素
  private eyes: EyeMarkPx[] = [];
  private tune: BlinkTune = { ...DEFAULT_TUNE };
  private one = false; // 只有一只眼睛
  private spare: EyeMarkPx | null = null; // 勾了「只有一只」时收起来的第二个框
  private active = 0;
  private drag: { eye: number; mode: 'move' | 'resize' | 'fire'; handle?: Handle; px: number; py: number; start: EyeMarkPx } | null = null;
  // 眼里的火：两只眼睛各一团，右边头像框里一直烧
  private readonly marksOnly: boolean;
  private flames: Flame[] = [];
  private fireSize: number = FIRE_AT.fs;
  private fireLook = FIRE_LOOKS[0];
  private fireRaf = 0;
  private fireLast = 0;
  private burnLayer: HTMLCanvasElement | null = null; // 左边大图上也烧着（拖火的时候直接看到烧在哪）
  // 预览：缩小的头像、半闭和闭眼两层
  private small = canvasOf(1, 1);
  private sk = 1;
  private layers: Record<'half' | 'shut', HTMLCanvasElement> = { half: canvasOf(1, 1), shut: canvasOf(1, 1) };
  private raf = 0;
  private blinkTimer = 0;
  private show: 'half' | 'shut' | null = null;
  private busy = false;
  private back: Element | null = document.activeElement;
  private readonly onResize = () => this.fit();
  private readonly onKey = (e: KeyboardEvent) => this.key(e);

  constructor(
    private o: BlinkOptions,
    private done: (r: BlinkResult | null) => void,
  ) {
    this.marksOnly = o.mode === 'marks';
    const fire = !!o.fire;
    const lead = this.marksOnly
      ? '把两个框挪到两只眼睛上：上睫毛到下眼睑、内眼角到外眼角，刚好框住。'
      : '把两个框挪到两只眼睛上：上睫毛到下眼睑、内眼角到外眼角，刚好框住，别把刘海、鬓角框进去。右边马上看得到眨眼的样子。';
    const fireLead = fire ? '框里的圆圈拖到瞳孔正中，火从那里烧起来：左边大图和右边头像框里照游戏里一样烧' + (this.marksOnly ? '。' : '，右边的还跟着眨眼合上。') : '';
    const fireTunes = fire
      ? `<label class="crop-tilt bm-tune"><span>火的大小</span><em>小</em><input type="range" min="${FIRE_SIZE.min}" max="${FIRE_SIZE.max}" step="0.05" value="${FIRE_AT.fs}" data-bm-fs aria-label="火的大小（左边小，右边大）" /><em>大</em></label>
         <div class="crop-ratios bm-fire-looks" role="group" aria-label="看哪一种火"><span>看哪种火</span>${FIRE_LOOKS.map((l, i) => `<button type="button" class="crop-ratio${i === 0 ? ' on' : ''}" data-bm-look="${l.v}" aria-pressed="${i === 0}">${l.label}</button>`).join('')}</div>`
      : '';
    this.el = document.createElement('div');
    this.el.className = `crop-modal bm-modal${this.marksOnly ? ' bm-marks' : ''}`;
    this.el.innerHTML = `
      <div class="crop-dialog" role="dialog" aria-modal="true" aria-labelledby="bm-title" style="--c:${esc(o.color ?? '#f0c35a')}">
        <header class="crop-head">
          <div><h2 id="bm-title">${esc(o.title)}</h2><p>${lead}${fireLead}</p></div>
          <button class="crop-x" data-bm="cancel" aria-label="取消" title="取消（Esc）">×</button>
        </header>
        <div class="crop-main">
          <div class="crop-wrap">
            <div class="bm-stage" hidden><canvas class="bm-view"></canvas>${fire ? '<canvas class="bm-burn" aria-hidden="true"></canvas>' : ''}</div>
            <p class="bm-wait">正在读图……</p>
          </div>
          <aside class="crop-side">
            <div class="bm-top">
              <figure class="bm-look">
                <div class="bm-frame"><canvas width="${FRAME_W * 2}" height="${FRAME_H * 2}"></canvas></div>
                <figcaption>${this.marksOnly ? '头像框里的样子' : '头像框里的样子<br />（这里眨得勤一点）'}</figcaption>
              </figure>
              ${
                this.marksOnly
                  ? ''
                  : `<div class="bm-stills">
                ${(['half', 'shut'] as const).map((s) => `<figure><canvas data-still="${s}" width="380" height="150"></canvas><figcaption>${s === 'half' ? '半闭' : '闭眼'}（放大看）</figcaption></figure>`).join('')}
              </div>`
              }
            </div>
            <div class="bm-tunes">
              ${this.marksOnly ? '' : TUNES.map((t) => `<label class="crop-tilt bm-tune"><span>${t.label}</span><em>${t.lo}</em><input type="range" min="-1" max="1" step="0.05" value="0" data-bm-tune="${t.key}" aria-label="${t.label}（左边${t.lo}，右边${t.hi}）" /><em>${t.hi}</em></label>`).join('')}
              ${fireTunes}
            </div>
            <label class="crop-extra"><input type="checkbox" data-bm-one /> 只看得见一只眼睛（侧脸、另一只被头发挡住）</label>
            <p class="crop-info" role="status"></p>
            <p class="crop-tips">拖框挪位置，拉四个角改大小，方向键一个像素一个像素挪。${this.marksOnly ? '' : '闭上以后眼线不在该在的地方，用上面三条拉条调。头发和睫毛颜色不一样时，挡在眼睛前面的那几绺会留着。'}${fire ? '火的圆圈拖到瞳孔正中（按着 Alt 用方向键一个像素一个像素挪），只能在框里挪：瞳孔不在框里，先把框挪对。' : ''}</p>
          </aside>
        </div>
        <footer class="crop-foot">
          <div class="crop-sources"></div>
          <div class="crop-acts">
            <button class="crop-btn ghost" data-bm="reset" title="两个框放回一开始的位置${fire ? '，火放回框的正中' : ''}，拉条归零">重新来</button>
            <button class="crop-btn ghost" data-bm="cancel">取消</button>
            <button class="crop-btn crop-ok" data-bm="ok" disabled>${this.marksOnly ? '标好了' : '做好了，换上'}</button>
          </div>
        </footer>
      </div>`;
    document.body.appendChild(this.el);
    this.stage = this.el.querySelector('.bm-stage')!;
    this.view = this.stage.querySelector('canvas')!;
    this.burnLayer = this.stage.querySelector<HTMLCanvasElement>('.bm-burn');
    this.el.addEventListener('click', (e) => this.click(e));
    this.el.addEventListener('input', (e) => this.input(e));
    this.stage.addEventListener('pointerdown', (e) => this.down(e));
    this.stage.addEventListener('pointermove', (e) => this.move(e));
    this.stage.addEventListener('pointerup', () => this.up());
    this.stage.addEventListener('pointercancel', () => this.up());
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKey, true);
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.img = await loadImage(this.o.faceUrl);
    } catch {
      this.el.querySelector('.bm-wait')!.textContent = '读不出这张头像。';
      return;
    }
    if (!this.el.isConnected) return;
    this.W = this.img.naturalWidth;
    this.H = this.img.naturalHeight;
    this.sk = Math.min(1, PREVIEW_LONG / Math.max(this.W, this.H));
    this.small = canvasOf(this.W * this.sk, this.H * this.sk);
    const sctx = this.small.getContext('2d', { willReadFrequently: true })!;
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(this.img, 0, 0, this.small.width, this.small.height);
    const m = this.o.marks;
    // 上次的框：出界一点点（图的几成换回像素的零头）挪回图里；出界多了不是这张图的，不用
    const slack = 0.02 * Math.max(this.W, this.H);
    const fitIn = (e: EyeMarkPx): EyeMarkPx | null => {
      if (!(e.w >= 2 && e.h >= 2) || e.x < -slack || e.y < -slack || e.x + e.w > this.W + slack || e.y + e.h > this.H + slack) return null;
      const w = Math.min(e.w, this.W);
      const h = Math.min(e.h, this.H);
      return { ...e, w, h, x: Math.max(0, Math.min(this.W - w, e.x)), y: Math.max(0, Math.min(this.H - h, e.y)) };
    };
    const kept = (m?.eyes ?? []).slice(0, 2).map(fitIn);
    if (kept.length && kept.every((e): e is EyeMarkPx => !!e)) {
      this.eyes = kept;
      this.tune = { ...DEFAULT_TUNE, ...m!.tune };
      this.one = this.eyes.length === 1;
      this.fireSize = kept[0].fs ?? FIRE_AT.fs;
    } else this.eyes = guessEyes(this.W, this.H);
    this.el.querySelector<HTMLInputElement>('[data-bm-one]')!.checked = this.one;
    for (const t of TUNES) {
      const input = this.el.querySelector<HTMLInputElement>(`[data-bm-tune="${t.key}"]`);
      if (input) input.value = String(this.tune[t.key]);
    }
    const fs = this.el.querySelector<HTMLInputElement>('[data-bm-fs]');
    if (fs) fs.value = String(this.fireSize);
    this.el.querySelector('.bm-wait')!.remove();
    this.stage.hidden = false;
    this.el.querySelector<HTMLButtonElement>('[data-bm="ok"]')!.disabled = false;
    this.fit();
    this.boxes();
    this.refresh();
    if (!this.marksOnly) this.loop();
    if (this.o.fire) this.burn();
    this.stage.querySelector<HTMLElement>('.bm-eye')?.focus();
  }

  // 右边头像框里的火：两团（种子不同，不会一起动），一直烧，每帧重画头像框
  private burn(): void {
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.flames = [0, 1].map((i) => new Flame({ seed: 7.7 + i * 2.3, reduced }));
    this.setLook(this.fireLook);
    for (const f of this.flames) f.set(this.fireLook.level, true);
    this.fireLast = performance.now();
    const tick = (ms: number) => {
      this.fireRaf = 0;
      if (!this.el.isConnected) return;
      const dt = Math.min(0.1, Math.max(0, (ms - this.fireLast) / 1000));
      this.fireLast = ms;
      const t = ms / 1000;
      const wind = reduced ? -0.4 : Math.sin(t * 0.37) * 0.7 + Math.sin(t * 0.91 + 1) * 0.3 - 0.25;
      for (const f of this.flames) {
        f.wind = wind;
        f.update(dt);
      }
      this.frame();
      this.burnBig();
      this.fireRaf = requestAnimationFrame(tick);
    };
    this.fireRaf = requestAnimationFrame(tick);
  }

  private setLook(look: (typeof FIRE_LOOKS)[number]): void {
    this.fireLook = look;
    for (const f of this.flames) {
      f.style = look.style;
      f.tone = FLAME_TONES[look.palette];
      f.set(look.level);
    }
    this.el.querySelectorAll<HTMLElement>('[data-bm-look]').forEach((b) => {
      const on = b.dataset.bmLook === look.v;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  // 左边大图上的火：一直睁着眼烧（不跟着右边眨），框和火苗圆圈都在它上面
  private burnBig(): void {
    const c = this.burnLayer;
    if (!c || !c.width) return;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    drawEyeFires(ctx, this.flames, this.marks().eyes, (c.width / this.W) || 1, 'open', 12);
  }

  // 左边的图放进那一块里（小图最多放大三倍，好框）
  private fit(): void {
    if (!this.img) return;
    const wrap = this.stage.parentElement!;
    this.k = Math.min((wrap.clientWidth - 16) / this.W, (wrap.clientHeight - 16) / this.H, 3);
    const w = Math.round(this.W * this.k);
    const h = Math.round(this.H * this.k);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.view.width = Math.round(w * dpr);
    this.view.height = Math.round(h * dpr);
    this.view.style.width = `${w}px`;
    this.view.style.height = `${h}px`;
    if (this.burnLayer) {
      this.burnLayer.width = this.view.width;
      this.burnLayer.height = this.view.height;
      this.burnLayer.style.width = `${w}px`;
      this.burnLayer.style.height = `${h}px`;
    }
    const ctx = this.view.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.img, 0, 0, this.view.width, this.view.height);
    this.place();
  }

  // 重画两个框（数目变了的时候）
  private boxes(): void {
    for (const el of this.stage.querySelectorAll('.bm-eye')) el.remove();
    this.eyes.forEach((_, i) => {
      const el = document.createElement('div');
      el.className = `bm-eye${i === this.active ? ' on' : ''}`;
      el.dataset.eye = String(i);
      el.tabIndex = 0;
      el.setAttribute('role', 'group');
      el.setAttribute('aria-label', `第 ${i + 1} 只眼睛的框：拖着挪位置，拉角改大小，方向键微调`);
      el.innerHTML = `<i>${i + 1}</i>${this.o.fire ? '<span class="bm-fire" title="火从这里烧起来：拖到瞳孔正中"></span>' : ''}${HANDLES.map((h) => `<b class="bm-h ${h}" data-h="${h}"></b>`).join('')}`;
      el.addEventListener('focus', () => this.pick(i));
      this.stage.appendChild(el);
    });
    this.place();
  }

  private place(): void {
    this.stage.querySelectorAll<HTMLElement>('.bm-eye').forEach((el) => {
      const e = this.eyes[Number(el.dataset.eye)];
      if (!e) return;
      el.style.left = `${e.x * this.k}px`;
      el.style.top = `${e.y * this.k}px`;
      el.style.width = `${e.w * this.k}px`;
      el.style.height = `${e.h * this.k}px`;
      const dot = el.querySelector<HTMLElement>('.bm-fire');
      if (dot) {
        dot.style.left = `${(e.fx ?? FIRE_AT.fx) * 100}%`;
        dot.style.top = `${(e.fy ?? FIRE_AT.fy) * 100}%`;
      }
    });
  }

  private pick(i: number): void {
    this.active = i;
    this.stage.querySelectorAll<HTMLElement>('.bm-eye').forEach((el) => el.classList.toggle('on', Number(el.dataset.eye) === i));
  }

  private at(e: PointerEvent): { x: number; y: number } {
    const r = this.view.getBoundingClientRect();
    return { x: (e.clientX - r.left) / this.k, y: (e.clientY - r.top) / this.k };
  }

  private down(e: PointerEvent): void {
    const t = e.target as HTMLElement;
    const box = t.closest<HTMLElement>('.bm-eye');
    if (!box || this.busy) return;
    const i = Number(box.dataset.eye);
    const p = this.at(e);
    this.pick(i);
    const mode = t.closest('.bm-fire') ? 'fire' : t.dataset.h ? 'resize' : 'move';
    this.drag = { eye: i, mode, handle: t.dataset.h as Handle | undefined, px: p.x, py: p.y, start: { ...this.eyes[i] } };
    this.stage.setPointerCapture(e.pointerId);
    this.stage.classList.add('dragging');
    e.preventDefault();
  }

  private move(e: PointerEvent): void {
    const d = this.drag;
    if (!d) return;
    const p = this.at(e);
    const min = Math.max(4, 6 / this.k);
    const b = d.start;
    // 框挪了、改了大小，火在框里的位置（几成）不变，跟着走
    const fire = { ...(b.fx !== undefined ? { fx: b.fx } : {}), ...(b.fy !== undefined ? { fy: b.fy } : {}), ...(b.fs !== undefined ? { fs: b.fs } : {}) };
    if (d.mode === 'fire') {
      // 跟着手挪（抓的地方比圆圈大一圈，按下去那一下不跳）
      this.eyes[d.eye] = { ...b, fx: clamp01((b.fx ?? FIRE_AT.fx) + (p.x - d.px) / b.w), fy: clamp01((b.fy ?? FIRE_AT.fy) + (p.y - d.py) / b.h) };
    } else this.eyes[d.eye] = { ...(d.mode === 'move' ? moveBox(b, p.x - d.px, p.y - d.py, this.W, this.H) : resizeBox(b, d.handle!, Math.max(0, Math.min(this.W, p.x)), Math.max(0, Math.min(this.H, p.y)), this.W, this.H, null, min)), ...fire };
    this.place();
    this.refresh();
  }

  private up(): void {
    this.drag = null;
    this.stage.classList.remove('dragging');
  }

  private key(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      return this.close(null);
    }
    const box = (e.target as HTMLElement | null)?.closest?.<HTMLElement>('.bm-eye');
    if (!box || this.busy) return;
    const step = e.shiftKey ? 5 : 1;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    const i = Number(box.dataset.eye);
    const { fx, fy, fs } = this.eyes[i];
    // 按着 Alt：挪的是火
    if (e.altKey && this.o.fire) {
      const b = this.eyes[i];
      this.eyes[i] = { ...b, fx: clamp01((fx ?? FIRE_AT.fx) + d[0] / b.w), fy: clamp01((fy ?? FIRE_AT.fy) + d[1] / b.h) };
      this.place();
      return this.frame();
    }
    this.eyes[i] = { ...moveBox(this.eyes[i], d[0], d[1], this.W, this.H), ...(fx !== undefined ? { fx } : {}), ...(fy !== undefined ? { fy } : {}), ...(fs !== undefined ? { fs } : {}) };
    this.place();
    this.refresh();
  }

  private input(e: Event): void {
    const t = e.target as HTMLInputElement;
    const key = t.dataset.bmTune as keyof BlinkTune | undefined;
    if (key) {
      this.tune[key] = Number(t.value);
      this.refresh();
    } else if (t.dataset.bmFs !== undefined) {
      this.fireSize = Number(t.value);
      this.frame();
    } else if (t.dataset.bmOne !== undefined) {
      this.one = t.checked;
      if (this.one && this.eyes.length > 1) {
        // 留下正选着的那只
        this.spare = this.eyes[1 - this.active] ?? null;
        this.eyes = [this.eyes[this.active]];
      } else if (!this.one && this.eyes.length === 1) {
        // 第二个框放回原来的地方；没有就照着第一只在脸的另一半对称着放
        const a = this.eyes[0];
        this.eyes.push(this.spare ?? moveBox({ ...a, x: this.W - a.x - a.w }, 0, 0, this.W, this.H));
      }
      this.active = 0;
      this.boxes();
      this.refresh();
    }
  }

  private click(e: Event): void {
    const look = FIRE_LOOKS.find((l) => l.v === (e.target as HTMLElement).closest<HTMLElement>('[data-bm-look]')?.dataset.bmLook);
    if (look) return this.setLook(look);
    const act = (e.target as HTMLElement).closest<HTMLElement>('[data-bm]')?.dataset.bm;
    if (act === 'cancel') this.close(null);
    else if (act === 'reset' && this.img) {
      this.tune = { ...DEFAULT_TUNE };
      this.one = false;
      this.spare = null;
      this.eyes = guessEyes(this.W, this.H);
      this.el.querySelector<HTMLInputElement>('[data-bm-one]')!.checked = false;
      for (const t of TUNES) {
        const input = this.el.querySelector<HTMLInputElement>(`[data-bm-tune="${t.key}"]`);
        if (input) input.value = '0';
      }
      this.fireSize = FIRE_AT.fs;
      const fs = this.el.querySelector<HTMLInputElement>('[data-bm-fs]');
      if (fs) fs.value = String(FIRE_AT.fs);
      this.active = 0;
      this.boxes();
      this.refresh();
    } else if (act === 'ok') void this.ok();
  }

  // 框、拉条动了：下一帧重算预览
  private refresh(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.build();
    });
  }

  private build(): void {
    if (!this.img) return;
    if (!this.marksOnly) {
      const src = pixelsOf(this.small);
      const eyes = this.eyes.map((e) => ({ x: e.x * this.sk, y: e.y * this.sk, w: e.w * this.sk, h: e.h * this.sk }));
      paint(this.layers.half, blinkFrame(src, eyes, HALF_AT, this.tune));
      paint(this.layers.shut, blinkFrame(src, eyes, 1, this.tune));
      this.stills();
    }
    this.frame();
    const tiny = Math.min(...this.eyes.map((e) => e.h)) < 10;
    const info = this.el.querySelector<HTMLElement>('.crop-info')!;
    info.textContent = this.marksOnly
      ? `图 ${this.W}×${this.H}。${this.o.info ?? '框和火的位置记在这张图上，换了图要重新标。'}`
      : tiny
        ? '眼睛在这张头像里很小，做出来只是一条线；头像框里看着够用。'
        : `头像 ${this.W}×${this.H}。存成和它一样大的两张透明图，只有眼睛那里有东西。`;
    info.classList.toggle('warn', tiny);
  }

  // 两张小图：把两只眼睛那一带放大了看
  private stills(): void {
    const x0 = Math.min(...this.eyes.map((e) => e.x));
    const x1 = Math.max(...this.eyes.map((e) => e.x + e.w));
    const y0 = Math.min(...this.eyes.map((e) => e.y));
    const y1 = Math.max(...this.eyes.map((e) => e.y + e.h));
    const padX = (x1 - x0) * 0.12 + 6;
    const padY = (y1 - y0) * 0.45 + 6;
    const sx = Math.max(0, x0 - padX) * this.sk;
    const sy = Math.max(0, y0 - padY) * this.sk;
    const sw = (Math.min(this.W, x1 + padX) - Math.max(0, x0 - padX)) * this.sk;
    const sh = (Math.min(this.H, y1 + padY) - Math.max(0, y0 - padY)) * this.sk;
    this.el.querySelectorAll<HTMLCanvasElement>('[data-still]').forEach((c) => {
      // 画成两倍大，宽度跟着右边那一栏走（blinkMaker.css）。高度定死：跟着框变高变矮的话右边一栏跟着变高，
      // 整个框（居中放的）上下跳，拖着的框就从手底下跑了
      c.width = 380;
      c.height = 150;
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      // 放不下整条就居中裁
      const s = Math.max(c.width / sw, c.height / sh);
      const dw = sw * s;
      const dh = sh * s;
      const dx = (c.width - dw) / 2;
      const dy = (c.height - dh) / 2;
      ctx.drawImage(this.small, sx, sy, sw, sh, dx, dy, dw, dh);
      ctx.drawImage(this.layers[c.dataset.still as 'half' | 'shut'], sx, sy, sw, sh, dx, dy, dw, dh);
    });
  }

  // 右边的头像框：和牌桌上一样铺满、偏上（object-fit: cover; object-position: 50% 15%）
  private frame(): void {
    const c = this.el.querySelector<HTMLCanvasElement>('.bm-frame canvas')!;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    const s = Math.max(c.width / this.small.width, c.height / this.small.height);
    const dw = this.small.width * s;
    const dh = this.small.height * s;
    const dx = (c.width - dw) * 0.5;
    const dy = (c.height - dh) * 0.15;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(this.small, dx, dy, dw, dh);
    if (this.show) ctx.drawImage(this.layers[this.show], dx, dy, dw, dh);
    if (this.flames.length) {
      // 和牌桌上的头像框一样画（portraitFire.ts）：k 是原图一个像素画成几个像素；画布是两倍大，火苗最小也放两倍
      ctx.save();
      ctx.translate(dx, dy);
      drawEyeFires(ctx, this.flames, this.marks().eyes, s * this.sk, this.show ?? 'open', 18);
      ctx.restore();
    }
  }

  // 现在框的样子（火的位置、大小写全）
  private marks(): BlinkMarks {
    const fire = !!this.o.fire;
    const eyes = this.eyes.map((e) => ({ x: e.x, y: e.y, w: e.w, h: e.h, ...(fire ? { fx: e.fx ?? FIRE_AT.fx, fy: e.fy ?? FIRE_AT.fy, fs: this.fireSize } : {}) }));
    return { eyes, tune: { ...this.tune } };
  }

  // 预览里一直眨
  private loop(): void {
    let i = -1;
    const next = () => {
      if (!this.el.isConnected) return;
      i++;
      if (i >= STEPS.length) {
        i = -1;
        this.show = null;
        this.frame();
        this.blinkTimer = window.setTimeout(next, PREVIEW_EVERY);
        return;
      }
      this.show = STEPS[i].show;
      this.frame();
      this.blinkTimer = window.setTimeout(next, STEPS[i].ms);
    };
    this.blinkTimer = window.setTimeout(next, 700);
  }

  private async ok(): Promise<void> {
    if (!this.img || this.busy) return;
    if (this.marksOnly) return this.close({ marks: this.marks(), w: this.W, h: this.H });
    this.busy = true;
    const btn = this.el.querySelector<HTMLButtonElement>('[data-bm="ok"]')!;
    btn.disabled = true;
    btn.textContent = '正在做……';
    // 让「正在做」先画出来
    await new Promise((r) => setTimeout(r, 30));
    const full = canvasOf(this.W, this.H);
    full.getContext('2d', { willReadFrequently: true })!.drawImage(this.img, 0, 0);
    const src = pixelsOf(full);
    const out = canvasOf(this.W, this.H);
    paint(out, blinkFrame(src, this.eyes, 1, this.tune));
    const shut = await toPng(out);
    paint(out, blinkFrame(src, this.eyes, HALF_AT, this.tune));
    const half = await toPng(out);
    if (!shut || !half) {
      this.busy = false;
      btn.disabled = false;
      btn.textContent = '做好了，换上';
      this.el.querySelector<HTMLElement>('.crop-info')!.textContent = '浏览器没存成图，再点一次试试。';
      return;
    }
    this.close({ shut, half, marks: this.marks(), w: this.W, h: this.H });
  }

  private close(r: BlinkResult | null): void {
    if (!this.el.isConnected) return;
    cancelAnimationFrame(this.raf);
    cancelAnimationFrame(this.fireRaf);
    clearTimeout(this.blinkTimer);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKey, true);
    this.el.remove();
    if (this.back instanceof HTMLElement) this.back.focus();
    this.done(r);
  }
}
