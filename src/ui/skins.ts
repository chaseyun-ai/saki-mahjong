import { CHARACTERS, type Character } from '../abilities/characters';
import { APPEARANCE, SCHOOLS, membersOf, schoolOf } from './schools';
import { SkinSlot, cutinArt, defaultCutinArt, defaultPortraitUrl, defaultPowerPortraitUrl, portraitUrl, powerPortraitUrl, setSkins, skinOf } from '../ui3d/looks';
import { VOICE_MAX_SECONDS, VoiceFileError, clipFromFile, forgetVoicePack, previewVoiceBytes, setVoiceRefs } from './voice';
import { matchVoiceFile, voiceSlotsOf } from './voiceLines';
import { eyePortraitUrl } from './eyeShot';
import { VoicePack, VoiceRef, base64ToBytes, emptyPack, packLines, packText, parsePack, withClip } from './voicePack';
import { sniff } from '../assets/sniff';
import { fileOf } from '../assets/slots';
import { type PackFile, buildPack, downloadZip, packName } from '../assets/pack';

// 素材页：页面主人在试玩页里给每个角色换头像、切入图、结算图，不用改代码。
// 图存在试玩页自己的存储里（assets），哪个格子用哪张图记在 db 的 skins/<角色 id> 里：
//   { face: { id, w, h }, riichi: { id, w, h }, ... }
// 角色的语音也在这里放（游戏本身不带语音）：一个角色的所有台词装成一个语音包（voicePack.ts）存成一个素材，
// 记在同一条记录的 voice 里：{ voice: { id, lines: ['riichi', 'pon', ...] } }
// 所有人打开试玩页都读这些记录；只有能编辑这个页面的人（页面主人）能上传、换回默认。
// 不在试玩页里（本地开发）时 window.claude 不存在，全部用默认图。

interface Stored {
  id: string;
  w: number;
  h: number;
  video?: boolean;
}
type Doc = Partial<Record<SkinSlot, Stored>> & { voice?: VoiceRef };

/* eslint-disable @typescript-eslint/no-explicit-any */
interface Runtime {
  use(name: string): Promise<any>;
}
const runtime = (): Runtime | null => (window as unknown as { claude?: Runtime }).claude ?? null;

export const SLOTS: { slot: SkinSlot; label: string; hint: string }[] = [
  { slot: 'face', label: '头像', hint: '头像框里平时的样子，竖图（宽:高 约 3:4）' },
  { slot: 'blank', label: '懵逼', hint: '放铳、终局没拿第一时的头像，竖图' },
  { slot: 'power', label: '能力发动头像', hint: '发动能力时的头像（比如怜演算时眼睛发光），竖图' },
  { slot: 'riichi', label: '立直切入', hint: '立直时滑进来的图，透明背景最好' },
  { slot: 'call', label: '鸣牌切入', hint: '吃碰杠时滑进来的图' },
  { slot: 'win', label: '和牌切入', hint: '荣和、自摸时滑进来的图' },
  { slot: 'ability', label: '能力发动切入', hint: '发动能力时滑进来的图（比如岭上开花、宝牌聚集、一巡先见）' },
  { slot: 'result', label: '结算图', hint: '结算画面左边的图，不换就用“和牌切入”' },
];

// 这个角色的全部格子：通用的几格，加上她单独的技能动画（Character.skillArts，比如爽的每朵云、每个神威）
function slotsOf(c: Character): { slot: SkinSlot; label: string; hint: string; skill?: boolean }[] {
  const skills = (c.skillArts ?? []).map((k) => ({
    slot: `skill-${k.id}` as SkinSlot,
    label: k.label ?? `${k.name}动画`,
    hint: k.hint ?? `发动${k.name}时放这一段，盖过“能力发动切入”。可以用 GIF 或视频（MP4、WebM，最长放 6 秒）`,
    skill: true,
  }));
  const own = SLOTS.map((d) => (d.slot === 'power' && c.powerHint ? { ...d, hint: c.powerHint } : d));
  return [...own, ...skills];
}

// 技能动画格子没换图时显示的默认图：和牌的动画（天使和的和牌）用和牌切入，别的用能力发动切入
const skillKind = (slot: SkinSlot) => (slot.endsWith('-win') ? 'win' : 'ability');

const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const VIDEO_TYPES = ['video/mp4', 'video/webm'];

// 视频的宽高（读不出来就当竖图）
function videoSize(file: File): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(file);
    const done = (w: number, h: number) => {
      URL.revokeObjectURL(url);
      resolve({ w, h });
    };
    v.preload = 'metadata';
    v.onloadedmetadata = () => done(v.videoWidth || 3, v.videoHeight || 4);
    v.onerror = () => done(3, 4);
    v.src = url;
  });
}

let docs: Record<string, Doc> = {};
const listeners = new Set<() => void>();
let started: Promise<any> | null = null;

function apply(): void {
  const out: Parameters<typeof setSkins>[0] = {};
  const voices: Record<string, VoiceRef> = {};
  for (const [id, doc] of Object.entries(docs)) {
    out[id] = {};
    for (const [slot, v] of Object.entries(doc) as [string, Stored | undefined][]) {
      if (slot !== 'voice' && v?.id) out[id][slot as SkinSlot] = { url: '/_blob/' + v.id, w: v.w, h: v.h, video: v.video };
    }
    const voice = doc.voice;
    if (voice && typeof voice.id === 'string' && Array.isArray(voice.lines)) voices[id] = { id: voice.id, lines: voice.lines.filter((k) => typeof k === 'string') };
  }
  setSkins(out);
  setVoiceRefs(voices);
  for (const f of listeners) f();
}

// 开始读 skins 记录（只读一次，之后有人改了会自动推过来）。返回 db，用不了时是 null
function connect(): Promise<any> {
  started ??= (async () => {
    const db = await runtime()
      ?.use('db')
      .catch(() => null);
    if (!db) return null;
    db.collection('skins').onSnapshot(
      (snap: { docs: { id: string; data(): Doc | undefined }[] }) => {
        docs = {};
        for (const d of snap.docs) docs[d.id] = d.data() ?? {};
        apply();
      },
      () => {},
    );
    return db;
  })();
  return started;
}

// 换了图就通知一下（牌局里重画头像框）
export function onSkinsChange(f: () => void): void {
  listeners.add(f);
  void connect();
}

// 这个人能不能换素材（页面主人、编辑者能；其他人、本地开发不能）
let editable: Promise<any> | null = null;
function assetsApi(): Promise<any> {
  editable ??= runtime()?.use('assets').catch(() => null) ?? Promise.resolve(null);
  return editable;
}
export async function canEditSkins(): Promise<boolean> {
  return !!(await assetsApi()) && !!(await connect());
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

// 上次在素材页看的是哪个角色（只是方便，存不了就算了）
const SEL_KEY = 'skin-editor-char';
function loadSel(): string | null {
  try {
    return localStorage.getItem(SEL_KEY);
  } catch {
    return null;
  }
}
function saveSel(id: string): void {
  try {
    localStorage.setItem(SEL_KEY, id);
  } catch {
    // 存不了就不存
  }
}

// 素材页：左边是按学校分组的角色名单（上面能搜名字），右边是选中角色的全部格子，两边各自滚动。
// 换了图、别人改了推过来时只重画名单和右边，名单的滚动位置、搜索框里的字都不动。电脑上可以直接把图拖到格子上
const ROLES = ['先锋', '次锋', '中坚', '副将', '大将'];
const ownCount = (c: Character) => slotsOf(c).filter(({ slot }) => docs[c.id]?.[slot]).length;
// 这个角色放了几句语音（只数现在还有格子的）
const voiceCount = (c: Character) => {
  const have = new Set(docs[c.id]?.voice?.lines ?? []);
  return voiceSlotsOf(c).filter((l) => have.has(l.key)).length;
};
const AUDIO_ACCEPT = 'audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.opus,.webm';
const isAudio = (f: File) => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|flac|opus|webm)$/i.test(f.name);
const VOICE_ERRORS: Record<VoiceFileError, string> = {
  no_audio: '这个浏览器放不了声音',
  undecodable: '这个文件浏览器读不出来，换成 MP3 或 WAV 再试',
  silent: '这段音频里没有声音',
  too_long: `太长了，一句最多 ${VOICE_MAX_SECONDS} 秒`,
};
// 一个语音包最大这么多字节（试玩页一个素材最多 20 MB，留一点余地）
const PACK_MAX_BYTES = 18 * 1024 * 1024;
const faceImg = (id: string) => `<img src="${portraitUrl(id, 'neutral')}" alt="" onerror="this.remove()" />`;

export class SkinEditor {
  private status = '';
  private busy = false;
  private query = '';
  private sel = CHARACTERS.some((c) => c.id === loadSel()) ? loadSel()! : APPEARANCE[0].id;
  private events: [string, (e: Event) => void][] = [
    ['click', (e) => this.onClick(e)],
    ['change', (e) => this.onChange(e)],
    ['input', (e) => this.onInput(e)],
    ['dragover', (e) => this.onDrag(e as DragEvent)],
    ['dragleave', (e) => this.onDragLeave(e as DragEvent)],
    ['drop', (e) => this.onDrop(e as DragEvent)],
  ];
  // 取下来的语音包（照包的 id 记），试听、加一句时用
  private packCache = new Map<string, Promise<VoicePack>>();

  constructor(
    private root: HTMLElement,
    private back: () => void,
  ) {
    listeners.add(this.refresh);
    for (const [type, f] of this.events) root.addEventListener(type, f);
    root.innerHTML = `
      <div class="skin-screen">
        <header class="skin-head">
          <button class="lab-entry" data-skin-back>← 返回</button>
          <h1>素材</h1>
          <p class="skin-status" role="status"></p>
          <button class="skin-btn" data-skin-export title="这里换过的图、动画、语音打成一个素材包，在本地的「素材导入」里导入">导出素材包</button>
        </header>
        <div class="skin-body">
          <nav class="skin-list" aria-label="角色">
            <div class="skin-search"><input type="search" placeholder="找角色、学校" aria-label="找角色、学校" /></div>
            <div class="skin-groups"></div>
          </nav>
          <main class="skin-detail"></main>
        </div>
      </div>`;
    this.refresh();
    // 上次看的人滚到名单里看得见的地方
    root.querySelector('.skin-item.on')?.scrollIntoView({ block: 'center', inline: 'center' });
  }

  private close(): void {
    listeners.delete(this.refresh);
    for (const [type, f] of this.events) this.root.removeEventListener(type, f);
    this.back();
  }

  private refresh = (): void => {
    this.renderList();
    this.renderDetail();
    this.renderStatus();
  };

  private renderStatus(): void {
    const el = this.root.querySelector('.skin-status');
    if (el) el.textContent = this.status;
  }

  // 左边的名单：学校一组，先锋到大将；搜索时只留名字、学校对得上的
  private renderList(): void {
    const box = this.root.querySelector('.skin-groups');
    if (!box) return;
    const q = this.query.trim().toLowerCase();
    const hit = (c: Character, school: string) => !q || c.name.includes(q) || c.id.includes(q) || school.includes(q);
    const groups = SCHOOLS.map((s) => {
      const all = membersOf(s.name);
      const shown = all.filter((c) => hit(c, s.name) || hit(c, c.school));
      if (!shown.length) return '';
      const n = all.reduce((sum, c) => sum + ownCount(c), 0);
      const items = shown
        .map((c) => {
          const k = ownCount(c);
          const on = c.id === this.sel;
          return `<button class="skin-item${on ? ' on' : ''}" data-skin-tab="${c.id}" style="--c:${c.color}"${on ? ' aria-current="true"' : ''}>
              <span class="skin-item-face">${faceImg(c.id)}</span>
              <span class="skin-item-name">${c.name}</span>${voiceCount(c) ? `<span class="skin-count voice" title="已放 ${voiceCount(c)} 句语音">♪${voiceCount(c)}</span>` : ''}${k ? `<span class="skin-count" title="已换 ${k} 张">${k}</span>` : ''}
            </button>`;
        })
        .join('');
      return `<section class="skin-group" style="--c:${s.color}">
          <h3 class="skin-group-head"><b>${s.short}</b><small>${s.others ? '别的学校' : s.region}</small>${n ? `<span class="skin-count" title="这个学校已换 ${n} 张">${n}</span>` : ''}</h3>
          ${items}
        </section>`;
    }).join('');
    box.innerHTML = groups || `<p class="skin-empty">没有对得上「${esc(this.query.trim())}」的角色</p>`;
  }

  // 右边：选中的人，上面是名字、学校、换了几张，下面每个格子一张图
  private renderDetail(): void {
    const box = this.root.querySelector<HTMLElement>('.skin-detail');
    const c = CHARACTERS.find((x) => x.id === this.sel);
    if (!box || !c) return;
    const school = schoolOf(c);
    const at = SCHOOLS.find((s) => s.name === c.school && !s.others)?.lineup.indexOf(c.id) ?? -1;
    const slots = slotsOf(c);
    const own = ownCount(c);
    const off = this.busy ? ' disabled' : '';
    const cells = slots
      .map(({ slot, label, hint, skill }) => {
        const mine = !!docs[c.id]?.[slot];
        const shown = this.current(c.id, slot);
        const tall = slot === 'face' || slot === 'blank' || slot === 'power';
        const media = docs[c.id]?.[slot]?.video
          ? `<video src="${shown}" muted autoplay loop playsinline></video>`
          : shown
            ? `<img src="${shown}" alt="" onerror="this.onerror=null;this.src='${this.fallback(c.id, slot)}'" />`
            : `<span class="skin-glyph">${c.name.slice(-1)}</span>`;
        const accept = skill ? [...TYPES, ...VIDEO_TYPES] : TYPES;
        return `
          <div class="skin-slot${mine ? ' own' : ''}${skill ? ' skill' : ''}" data-slot="${slot}">
            <div class="skin-img${tall ? ' tall' : ''}">${media}</div>
            <div class="skin-label">${label}${mine ? '<span class="skin-mark">已换</span>' : ''}</div>
            <div class="skin-hint">${esc(hint)}</div>
            <div class="skin-btns">
              <label class="skin-btn${this.busy ? ' off' : ''}">${skill ? '换动画' : '换图'}<input type="file" accept="${accept.join(',')}" data-skin-char="${c.id}" data-skin-slot="${slot}"${off} /></label>
              ${mine ? `<button class="skin-btn ghost" data-skin-reset="${c.id}:${slot}"${off}>恢复默认</button>` : ''}
            </div>
          </div>`;
      })
      .join('');
    const top = box.dataset.char === c.id ? box.scrollTop : 0;
    box.dataset.char = c.id;
    box.style.setProperty('--c', c.color);
    box.innerHTML = `
      <div class="skin-who">
        <span class="skin-who-face">${faceImg(c.id)}</span>
        <div class="skin-who-text">
          <h2>${c.name}</h2>
          <p>${school ? `${school.short}${at >= 0 ? ' · ' + ROLES[at] : ''} · ` : ''}${own ? `<b>已换 ${own}</b> / ${slots.length} 格` : `${slots.length} 格都是默认图`}</p>
        </div>
        <div class="skin-step">
          <button data-skin-step="-1" aria-label="上一位" title="上一位">‹</button>
          <button data-skin-step="1" aria-label="下一位" title="下一位">›</button>
        </div>
      </div>
      <p class="skin-tip">点「换图」<span class="skin-drag">或把图拖到格子上</span>就换，马上生效，打开试玩页的人都看得到；「恢复默认」换回原图。PNG、JPG、WebP、GIF 都行，透明背景用 PNG，技能动画格还能放 MP4、WebM。</p>
      <div class="skin-cells">${cells}</div>
      ${this.voiceHtml(c)}`;
    box.scrollTop = top;
  }

  // 语音：每句台词一行，试听、放音频、清除；上面一个「一次放多句」照文件名对上
  private voiceHtml(c: Character): string {
    const lines = voiceSlotsOf(c);
    const have = new Set(docs[c.id]?.voice?.lines ?? []);
    const off = this.busy ? ' disabled' : '';
    const rows = lines
      .map(({ key, label, hint }) => {
        const mine = have.has(key);
        return `
          <div class="voice-row${mine ? ' own' : ''}" data-voice-row="${key}">
            <div class="voice-text">
              <div class="skin-label">${esc(label)}${mine ? '<span class="skin-mark">已放</span>' : ''}</div>
              <div class="skin-hint">${esc(hint)}</div>
            </div>
            <div class="skin-btns">
              ${mine ? `<button class="skin-btn" data-voice-play="${c.id}:${key}"${off}>▶ 试听</button>` : ''}
              <label class="skin-btn${this.busy ? ' off' : ''}">${mine ? '换音频' : '放音频'}<input type="file" accept="${AUDIO_ACCEPT}" data-voice-char="${c.id}" data-voice-key="${key}"${off} /></label>
              ${mine ? `<button class="skin-btn ghost" data-voice-clear="${c.id}:${key}"${off}>清除</button>` : ''}
            </div>
          </div>`;
      })
      .join('');
    const n = voiceCount(c);
    return `
      <div class="voice-head">
        <h3>语音</h3>
        <span>${n ? `<b>已放 ${n}</b> / ${lines.length} 句` : `${lines.length} 句都还没放`}</span>
        <label class="skin-btn${this.busy ? ' off' : ''}">一次放多句<input type="file" accept="${AUDIO_ACCEPT}" multiple data-voice-char="${c.id}"${off} /></label>
      </div>
      <p class="skin-tip">游戏本身不带语音：给哪一句放了音频，牌局里她就在那一下说出来，没放的不出声。MP3、WAV、OGG、M4A 都行，一句最长 ${VOICE_MAX_SECONDS} 秒，前后的空白会自动跳过、响度自动拉齐。「一次放多句」照文件名对上：立直、碰、吃、杠、荣和、自摸（或 riichi、pon、chi、kan、ron、tsumo），能力台词用格子上的名字，比如「${esc(lines.find((l) => l.texts)?.label ?? '能力发动')}.mp3」。每行的小字是建议的台词，只供参考。</p>
      <div class="voice-rows">${rows}</div>`;
  }

  private choose(id: string): void {
    if (id === this.sel) return;
    this.sel = id;
    saveSel(id);
    this.root.querySelectorAll('.skin-item.on').forEach((x) => {
      x.classList.remove('on');
      x.removeAttribute('aria-current');
    });
    const item = this.root.querySelector<HTMLElement>(`.skin-item[data-skin-tab="${id}"]`);
    item?.classList.add('on');
    item?.setAttribute('aria-current', 'true');
    item?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.renderDetail();
  }

  // 这个格子现在显示哪张图
  private current(id: string, slot: SkinSlot): string {
    if (slot === 'face') return portraitUrl(id, 'neutral');
    if (slot === 'blank') return portraitUrl(id, 'surprised');
    if (slot === 'power') return powerPortraitUrl(id) || eyePortraitUrl(id, CHARACTERS.find((c) => c.id === id)?.color ?? '');
    if (slot.startsWith('skill-')) return skinOf(id, slot)?.url ?? cutinArt(id, skillKind(slot)).url;
    return cutinArt(id, slot).url;
  }

  private fallback(id: string, slot: SkinSlot): string {
    if (slot === 'face') return defaultPortraitUrl(id, 'neutral');
    if (slot === 'blank') return defaultPortraitUrl(id, 'surprised');
    if (slot === 'power') return defaultPowerPortraitUrl(id) || eyePortraitUrl(id, CHARACTERS.find((c) => c.id === id)?.color ?? '');
    return defaultCutinArt(id, slot.startsWith('skill-') ? skillKind(slot) : slot).url;
  }

  private onClick(e: Event): void {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-skin-back],[data-skin-reset],[data-skin-tab],[data-skin-step],[data-voice-play],[data-voice-clear],[data-skin-export]');
    if (!el) return;
    if (el.dataset.skinExport !== undefined) {
      void this.exportPack();
      return;
    }
    if (el.dataset.voicePlay) {
      const [id, key] = el.dataset.voicePlay.split(':');
      void this.playVoice(id, key);
      return;
    }
    if (el.dataset.voiceClear) {
      const [id, key] = el.dataset.voiceClear.split(':');
      void this.saveVoice(id, [{ key, file: null }]);
      return;
    }
    if (el.dataset.skinBack !== undefined) {
      this.close();
      return;
    }
    if (el.dataset.skinTab) {
      this.choose(el.dataset.skinTab);
      return;
    }
    if (el.dataset.skinStep) {
      // 上一位、下一位：照名单的顺序（搜索时只在搜出来的人里走），到头了绕回去
      const shown = [...this.root.querySelectorAll<HTMLElement>('.skin-item')].map((x) => x.dataset.skinTab!);
      const list = shown.includes(this.sel) ? shown : APPEARANCE.map((c) => c.id);
      const i = list.indexOf(this.sel);
      const d = Number(el.dataset.skinStep) || 1;
      this.choose(list[(i + d + list.length) % list.length]);
      return;
    }
    const [id, slot] = el.dataset.skinReset!.split(':') as [string, SkinSlot];
    void this.save(id, slot, null);
  }

  private onChange(e: Event): void {
    const input = e.target as HTMLInputElement;
    if (input.dataset.voiceChar && input.files?.length) {
      this.addVoiceFiles(input.dataset.voiceChar, [...input.files], input.dataset.voiceKey);
      input.value = '';
      return;
    }
    if (!input.dataset.skinChar || !input.files?.[0]) return;
    void this.save(input.dataset.skinChar, input.dataset.skinSlot as SkinSlot, input.files[0]);
  }

  private onInput(e: Event): void {
    const input = e.target as HTMLInputElement;
    if (!input.closest('.skin-search')) return;
    this.query = input.value;
    this.renderList();
  }

  // 拖图进来：拖到格子上那一格亮起来，放下就换；拖到别处不让浏览器把图直接打开
  private dragging(e: DragEvent): boolean {
    return !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  }

  private onDrag(e: DragEvent): void {
    if (!this.dragging(e)) return;
    e.preventDefault();
    const slot = this.busy ? null : (e.target as HTMLElement).closest<HTMLElement>('.skin-slot,.voice-row,.voice-head');
    e.dataTransfer!.dropEffect = slot ? 'copy' : 'none';
    this.root.querySelectorAll('.drop').forEach((x) => x !== slot && x.classList.remove('drop'));
    slot?.classList.add('drop');
  }

  private onDragLeave(e: DragEvent): void {
    const slot = (e.target as HTMLElement).closest('.skin-slot,.voice-row,.voice-head');
    if (slot && !slot.contains(e.relatedTarget as Node | null)) slot.classList.remove('drop');
  }

  private onDrop(e: DragEvent): void {
    if (!this.dragging(e)) return;
    e.preventDefault();
    const slot = (e.target as HTMLElement).closest<HTMLElement>('.skin-slot,.voice-row,.voice-head');
    slot?.classList.remove('drop');
    const input = slot?.querySelector<HTMLInputElement>('input[type=file]');
    const file = e.dataTransfer!.files[0];
    if (!input || !file || this.busy) return;
    // 拖到语音那一行：放进这一句；拖到「语音」标题上：几个文件照文件名对上
    if (input.dataset.voiceChar) {
      this.addVoiceFiles(input.dataset.voiceChar, [...e.dataTransfer!.files], input.dataset.voiceKey);
      return;
    }
    if (!input.accept.split(',').includes(file.type)) {
      this.status = input.accept.includes('video') ? '这一格只能放 PNG、JPG、WebP、GIF 图或 MP4、WebM 视频。' : '这一格只能放 PNG、JPG、WebP、GIF 图。';
      this.renderStatus();
      return;
    }
    void this.save(input.dataset.skinChar!, input.dataset.skinSlot as SkinSlot, file);
  }
  // ---------- 语音 ----------

  // 选了（拖了）音频文件：指定了哪一句就放进那一句，没指定就照文件名一个个对上
  private addVoiceFiles(id: string, files: File[], key?: string): void {
    const c = CHARACTERS.find((x) => x.id === id);
    if (!c || this.busy) return;
    const audioFiles = files.filter(isAudio);
    if (!audioFiles.length) {
      this.status = '语音只能放音频文件（MP3、WAV、OGG、M4A）。';
      this.renderStatus();
      return;
    }
    if (key) {
      void this.saveVoice(id, [{ key, file: audioFiles[0] }]);
      return;
    }
    const items: { key: string; file: File }[] = [];
    const lost: string[] = [];
    for (const f of audioFiles) {
      const k = matchVoiceFile(c, f.name);
      if (k) items.push({ key: k, file: f });
      else lost.push(f.name);
    }
    if (!items.length) {
      this.status = `文件名对不上哪一句：${lost.join('、')}。文件名用格子上的名字，比如「立直.mp3」。`;
      this.renderStatus();
      return;
    }
    void this.saveVoice(id, items, lost);
  }

  // 这个角色现在的语音包（没有就是空的）
  private packOf(id: string): Promise<VoicePack> {
    const ref = docs[id]?.voice;
    if (!ref?.id) return Promise.resolve(emptyPack());
    let p = this.packCache.get(ref.id);
    if (!p) {
      p = fetch('/_blob/' + ref.id).then((r) => {
        // 素材已经不在了（被删了）：当成空的，重新放就行
        if (r.status === 404) return emptyPack();
        if (!r.ok) throw new Error('语音包取不到');
        return r.text().then(parsePack);
      });
      p.catch(() => this.packCache.delete(ref.id));
      this.packCache.set(ref.id, p);
    }
    return p;
  }

  private async playVoice(id: string, key: string): Promise<void> {
    try {
      const clip = (await this.packOf(id)).clips[key];
      if (!clip || (await previewVoiceBytes(base64ToBytes(clip.data))) === null) throw new Error('放不了');
    } catch {
      this.status = '这一句放不出来，重新放一次音频试试。';
      this.renderStatus();
    }
  }

  // 放进（file）或清除（null）几句：取下现在的包，改好，存成新的素材，记录指过去，旧的删掉
  private async saveVoice(id: string, items: { key: string; file: File | null }[], lost: string[] = []): Promise<void> {
    const c = CHARACTERS.find((x) => x.id === id);
    const name = c?.name ?? id;
    const labelOf = (key: string) => (c ? voiceSlotsOf(c) : []).find((l) => l.key === key)?.label ?? key;
    const assets = await assetsApi();
    const db = await connect();
    if (!assets || !db) {
      this.status = '这里放不了语音：只有页面主人在试玩页里能放。';
      this.renderStatus();
      return;
    }
    this.busy = true;
    this.status = `正在保存 ${name} 的语音……`;
    this.refresh();
    const old = docs[id]?.voice?.id;
    const done: string[] = [];
    const failed: string[] = [];
    try {
      let pack = await this.packOf(id);
      for (const { key, file } of items) {
        if (!file) {
          pack = withClip(pack, key, null);
          done.push(labelOf(key));
          continue;
        }
        try {
          pack = withClip(pack, key, await clipFromFile(file));
          done.push(labelOf(key));
        } catch (err) {
          failed.push(`${labelOf(key)}（${VOICE_ERRORS[err as VoiceFileError] ?? '读不出来'}）`);
        }
      }
      if (done.length) {
        const next: Doc = { ...(docs[id] ?? {}) };
        const lines = packLines(pack);
        if (lines.length) {
          const text = packText(pack);
          if (text.length > PACK_MAX_BYTES) throw { code: 'too_large' };
          const up = await assets.upload(new Blob([text], { type: 'application/json' }), { type: 'application/json' });
          next.voice = { id: up.id, lines };
          this.packCache.set(up.id, Promise.resolve(pack));
        } else delete next.voice;
        await db.doc('skins/' + id).set(next);
        if (old) {
          await assets.delete(old).catch(() => {});
          this.packCache.delete(old);
          forgetVoicePack(old);
        }
      }
      const cleared = items.every((x) => !x.file);
      const parts: string[] = [];
      if (done.length) parts.push(`${name} 的${done.join('、')}${cleared ? '已清除' : '放好了'}。`);
      if (failed.length) parts.push(`没放成：${failed.join('；')}。`);
      if (lost.length) parts.push(`文件名对不上、没有放：${lost.join('、')}。`);
      this.status = parts.join('');
    } catch (err) {
      const code = (err as { code?: string })?.code;
      this.status =
        code === 'too_large'
          ? '这个角色的语音加起来太大了（最多 18 MB），把长的那几句压缩一下再试。'
          : code === 'quota_or_state'
            ? '试玩页的存储满了，先清掉不用的图或语音再试。'
            : `语音没存成（${code ?? '语音包取不到'}），过一会儿再试一次。`;
    }
    this.busy = false;
    this.refresh();
  }

  // 搬到本地：这里换过的图、动画和语音（每一句拆成一个文件）打成素材包，在本地游戏的「素材导入」里导入
  private async exportPack(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.status = '正在打包……';
    this.refresh();
    const files: PackFile[] = [];
    let lost = 0;
    try {
      for (const [id, doc] of Object.entries(docs)) {
        for (const [slot, v] of Object.entries(doc) as [string, Stored | undefined][]) {
          if (slot === 'voice' || !v?.id) continue;
          const r = await fetch('/_blob/' + v.id).catch(() => null);
          const s = r?.ok ? sniff(new Uint8Array(await r.arrayBuffer())) : null;
          if (!s) {
            lost++;
            continue;
          }
          files.push({ owner: id, slot, entry: { file: fileOf(id, slot, s.ext), mime: s.mime, media: s.media, size: s.bytes.length, w: v.w, h: v.h }, data: s.bytes });
        }
        if (doc.voice?.id) {
          const pack = await this.packOf(id).catch(() => emptyPack());
          for (const [key, clip] of Object.entries(pack.clips)) {
            const s = sniff(base64ToBytes(clip.data));
            if (!s || s.media !== 'audio') {
              lost++;
              continue;
            }
            const slot = `voice-${key}`;
            files.push({ owner: id, slot, entry: { file: fileOf(id, slot, s.ext), mime: s.mime, media: 'audio', size: s.bytes.length }, data: s.bytes });
          }
        }
      }
      if (files.length) downloadZip(buildPack(files), packName());
      this.status = files.length ? `打包了 ${files.length} 个${lost ? `（${lost} 个取不到，没打进去）` : ''}。在本地游戏的视觉设置 →「素材导入」里点「导入素材包」放进去。` : '这里还没换过素材，没什么可导出的。';
    } catch {
      this.status = '没打包成，过一会儿再试一次。';
    }
    this.busy = false;
    this.refresh();
  }

  // 换图（file）或换回默认（null）
  private async save(id: string, slot: SkinSlot, file: File | null): Promise<void> {
    const name = CHARACTERS.find((c) => c.id === id)?.name ?? id;
    const c = CHARACTERS.find((x) => x.id === id);
    const label = (c ? slotsOf(c) : SLOTS).find((s) => s.slot === slot)?.label ?? slot;
    const assets = await assetsApi();
    const db = await connect();
    if (!assets || !db) {
      this.status = '这里换不了素材：只有页面主人在试玩页里能换。';
      this.renderStatus();
      return;
    }
    this.busy = true;
    this.status = file ? `正在上传 ${name} 的${label}……` : `正在把 ${name} 的${label}换回默认……`;
    this.refresh();
    const old = docs[id]?.[slot]?.id;
    try {
      const next: Doc = { ...(docs[id] ?? {}) };
      if (file) {
        const video = VIDEO_TYPES.includes(file.type);
        const type = video || TYPES.includes(file.type) ? file.type : 'image/png';
        let size: { w: number; h: number };
        if (video) size = await videoSize(file);
        else {
          const bmp = await createImageBitmap(file);
          size = { w: bmp.width, h: bmp.height };
          bmp.close();
        }
        const up = await assets.upload(file, { type });
        next[slot] = video ? { id: up.id, ...size, video: true } : { id: up.id, ...size };
      } else delete next[slot];
      await db.doc('skins/' + id).set(next);
      // 旧图已经没人用了，删掉省空间
      if (old) await assets.delete(old).catch(() => {});
      this.status = file ? `${name} 的${label}换好了。` : `${name} 的${label}已换回默认。`;
    } catch (err) {
      const code = (err as { code?: string })?.code;
      this.status =
        code === 'too_large'
          ? '图太大了（最多 20 MB），压缩一下再试。'
          : code === 'unsupported_type'
            ? '这个格式用不了，图换成 PNG、JPG、WebP 或 GIF，视频换成 MP4 或 WebM。'
            : code === 'quota_or_state'
              ? '试玩页的存储满了，先把不用的图换回默认再试。'
              : `没换成功（${code ?? '图片打不开'}），过一会儿再试一次。`;
    }
    this.busy = false;
    this.refresh();
  }
}
