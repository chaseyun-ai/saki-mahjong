import type { Game } from '../engine/game';
import './momoFrame.css';

// 东横桃子隐身的时候，她的头像框也跟着隐身（2D、2.5D、俯视的头像框，3D 的名牌，天使和网麻的头像卡）：
// - 别人眼里：她的牌河、手牌淡掉的同时，整个头像框（头像、名字、小标签）也淡得几乎看不见，只剩一点影子
// - 鼠标指着那个角（手机上点一下），她就浮出来；移开（手机上过三秒）又淡回去
// - 她自己看自己：半透明的，和她看自己的牌河一样；指着也浮出来
// - 一局结束全部亮出来的时候，头像框也慢慢回来
// 天使和的原村和看得见她，头像框照常

export type FrameStealth = 'hide' | 'ghost' | null;

// viewer 眼里 seat 的头像框：hide 看不见（只剩影子），ghost 她自己看自己（半透明），null 照常
export function frameStealth(g: Game, seat: number, viewer: number): FrameStealth {
  if (g.stealthed(seat, viewer)) return 'hide';
  if ([0, 1, 2, 3].some((o) => o !== seat && g.stealthed(seat, o))) return 'ghost';
  return null;
}

// 淡掉要多久（先停半拍再淡掉，和牌河、手牌的 momo-vanish 一样，app.ts 的 VANISH_MS）；亮出来要多久
const FADE_MS = 1150;
const BACK_MS = 700;
// 手机上点一下浮出来多久
const TAP_PEEK_MS = 3000;

const FRAMES = '.seat-frame, .nameplate, .net-card';

export class MomoFrames {
  // 每家头像框现在是什么样、从什么时候变成这样的（变的那一下放动画，重画时从播到的地方接着播）
  private state = new Map<number, { kind: FrameStealth; was: FrameStealth; at: number }>();
  // 指着（点着）的是哪一家隐身的头像框：重画时新的头像框一出来就是浮着的，不闪一下
  private peek: number | null = null;
  private tapTimer: number | null = null;

  constructor(private root: HTMLElement) {
    root.addEventListener('mouseover', (e) => this.hover(e.target as HTMLElement));
    // 手机：点一下她的头像框浮出来，过一会儿（或者点别处）淡回去
    root.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      const s = this.seatAt(e.target as HTMLElement);
      if (this.tapTimer !== null) clearTimeout(this.tapTimer);
      this.tapTimer = null;
      this.setPeek(s);
      if (s !== null) this.tapTimer = window.setTimeout(() => this.setPeek(null), TAP_PEEK_MS);
    });
  }

  // 换了一场牌局：都照常
  reset(): void {
    this.state.clear();
    this.setPeek(null);
  }

  // 这家头像框要加的 class 和 style（接在 style="--c:…" 后面）
  attrs(g: Game, seat: number, viewer: number): { cls: string; css: string } {
    const kind = frameStealth(g, seat, viewer);
    const now = Date.now();
    let st = this.state.get(seat);
    if (!st) {
      st = { kind, was: kind, at: 0 };
      this.state.set(seat, st);
    } else if (st.kind !== kind) {
      st.was = st.kind;
      st.kind = kind;
      st.at = now;
    }
    const t = now - st.at;
    const cls: string[] = [];
    let css = '';
    if (kind) cls.push(`momo-${kind}`);
    if (kind && this.peek === seat) cls.push('peek');
    // 刚隐身：停半拍再淡掉；刚亮出来：慢慢回来
    if (kind && !st.was && t < FADE_MS) cls.push('mf-out');
    else if (!kind && st.was && t < BACK_MS) cls.push(`mf-back-${st.was}`);
    if (cls.some((c) => c.startsWith('mf-')) && t > 30) css = `;animation-delay:-${t}ms`;
    return { cls: cls.length ? ` ${cls.join(' ')}` : '', css };
  }

  private seatAt(el: HTMLElement | null): number | null {
    const f = el?.closest?.<HTMLElement>(FRAMES);
    if (!f || !(f.classList.contains('momo-hide') || f.classList.contains('momo-ghost'))) return null;
    const s = Number(f.dataset.seat);
    return Number.isInteger(s) ? s : null;
  }

  private hover(el: HTMLElement): void {
    // 手机点出来的那一下不跟着鼠标事件走（点完会补一个 mouseover）
    if (this.tapTimer !== null) return;
    this.setPeek(this.seatAt(el));
  }

  private setPeek(s: number | null): void {
    if (s === this.peek) return;
    this.peek = s;
    for (const f of this.root.querySelectorAll<HTMLElement>(FRAMES)) {
      if (f.classList.contains('momo-hide') || f.classList.contains('momo-ghost')) f.classList.toggle('peek', Number(f.dataset.seat) === s);
    }
  }
}
