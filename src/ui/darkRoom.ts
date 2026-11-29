import './darkRoom.css';

// 梅根·达文「暗阁」的画面：只有操作她的玩家看得到。
// 手牌盖下去以后，黑暗从画面四周往手牌合拢，只剩手牌那一小块还看得见；人物、牌桌、牌河、点数全都没了。
// 暗处只有两样东西：有人立直、鸣牌时，从那一家的方向荡过来几圈波纹、飘一个字（cue）；
// 飘完以后那一侧留一行很淡的小字，记着这一家立直了没有、鸣了几次（marks）。
// 听牌走出来时黑暗从手牌往外退开。
//
// 2D 牌桌整张缩放过（.table 上有 transform），里面的手牌、按钮压不到外面的层上，所以黑暗放在 .table 里面，
// 手牌区和技能栏用 z-index 抬到它上面（darkRoom.css 的 .stage.anko-on），牌桌外面那一圈跟着变黑。
// 3D、2.5D、俯视的手牌画在 canvas 里：黑暗盖在整个画面上，手牌那里留一个洞；按钮、技能栏那一层抬到黑暗上面，
// 里面别人的名牌、头像淡掉（也在 darkRoom.css 里）。

export type DarkSide = 'right' | 'top' | 'left';

export interface DarkMark {
  side: DarkSide;
  riichi: boolean;
  calls: number;
}

export interface DarkRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

// 合拢、退开各多久（毫秒）
export const DARK_IN = 1500;
export const DARK_OUT = 800;
// 洞比手牌那一排往外放多少、边上虚多宽（占画面短边的比例）
const PAD = 0.014;
const FEATHER = 0.075;

export class DarkRoom {
  readonly el: HTMLElement;
  private readonly marks: HTMLElement;
  private readonly cues: HTMLElement;
  private leaving = false;
  private marksShown = '';

  // stage：.stage3d 或者 2D 的 .stage；instant：牌桌重建（换视角）时接着黑，不再合拢一遍
  constructor(
    private readonly stage: HTMLElement,
    three: boolean,
    instant = false,
  ) {
    this.el = document.createElement('div');
    this.el.className = `anko${three ? ' three' : ''}${instant ? ' on' : ' in'}`;
    this.el.innerHTML = '<div class="anko-shade"></div><div class="anko-frame"><div class="anko-title"><b>暗阁</b><span>看不见，听不见 · 听牌才走得出来</span></div><div class="anko-marks"></div><div class="anko-cues"></div></div>';
    this.marks = this.el.querySelector<HTMLElement>('.anko-marks')!;
    this.cues = this.el.querySelector<HTMLElement>('.anko-cues')!;
    (three ? stage : (stage.querySelector('.table') ?? stage)).append(this.el);
    stage.classList.add('anko-on');
    stage.classList.toggle('anko-now', instant);
    if (!instant) window.setTimeout(() => !this.leaving && this.el.classList.replace('in', 'on'), DARK_IN + 60);
  }

  // 还挂在画面上（牌桌重建以后旧的那份就不在了）
  get alive(): boolean {
    return this.el.isConnected && !this.leaving;
  }

  // 洞开在哪：hand 是手牌那一排在页面上的位置（getBoundingClientRect 那样的页面像素）；没有就不开洞（整片黑）
  setHole(hand: DarkRect | null): void {
    const box = this.el.getBoundingClientRect();
    if (!box.width || !box.height) return;
    // 黑暗那一层自己的像素和页面像素差几倍（2D 牌桌缩放过）
    const k = this.el.offsetWidth / box.width;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // 看得见的那一块（整个窗口）在黑暗这一层里的位置
    const view = { l: -box.left * k, t: -box.top * k, r: (vw - box.left) * k, b: (vh - box.top) * k };
    const unit = Math.min(vw, vh) * k;
    const pad = unit * PAD;
    const feather = unit * FEATHER;
    const s = this.el.style;
    s.setProperty('--f', `${feather.toFixed(1)}px`);
    const hole = hand
      ? { l: (hand.x - box.left) * k - pad, t: (hand.y - box.top) * k - pad, r: (hand.x + hand.w - box.left) * k + pad, b: (hand.y + hand.h - box.top) * k + pad }
      : // 不开洞：洞缩成窗口下沿外面的一条缝
        { l: (view.l + view.r) / 2, r: (view.l + view.r) / 2, t: view.b + feather * 2, b: view.b + feather * 2 };
    s.setProperty('--hl', `${hole.l.toFixed(1)}px`);
    s.setProperty('--hr', `${hole.r.toFixed(1)}px`);
    s.setProperty('--ht', `${hole.t.toFixed(1)}px`);
    s.setProperty('--hb', `${hole.b.toFixed(1)}px`);
    // 完全敞开时四条边各退到窗口外面
    s.setProperty('--fl', `${Math.max(0, hole.l - view.l + feather).toFixed(1)}px`);
    s.setProperty('--fr', `${Math.max(0, view.r - hole.r + feather).toFixed(1)}px`);
    s.setProperty('--ft', `${Math.max(0, hole.t - view.t + feather).toFixed(1)}px`);
    s.setProperty('--fb', `${Math.max(0, view.b - hole.b + feather).toFixed(1)}px`);
  }

  // 那一侧留着的小字：立直了没有、鸣了几次
  setMarks(marks: DarkMark[]): void {
    const html = marks
      .filter((m) => m.riichi || m.calls > 0)
      .map((m) => `<div class="anko-mark ${m.side}">${m.riichi ? '<b>立直</b>' : ''}${m.calls > 0 ? `<span>鸣牌${m.calls > 1 ? ` ×${m.calls}` : ''}</span>` : ''}</div>`)
      .join('');
    if (html === this.marksShown) return;
    this.marksShown = html;
    this.marks.innerHTML = html;
  }

  // 有人立直、鸣牌：从那一家的方向荡过来几圈波纹，飘一个字
  cue(side: DarkSide, text: string, kind: 'riichi' | 'call'): void {
    if (this.leaving) return;
    const el = document.createElement('div');
    el.className = `anko-cue ${side} ${kind}`;
    el.innerHTML = `<i></i><i></i><i></i><b>${text}</b>`;
    this.cues.appendChild(el);
    window.setTimeout(() => el.remove(), 2700);
  }

  // 听牌（或者这一局结束）：黑暗退开，退完自己拆掉
  leave(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.stage.classList.remove('anko-on', 'anko-now');
    this.el.classList.remove('in', 'on');
    this.el.classList.add('out');
    window.setTimeout(() => this.el.remove(), DARK_OUT + 60);
  }

  // 马上拆掉（离开牌桌）
  destroy(): void {
    this.leaving = true;
    this.stage.classList.remove('anko-on', 'anko-now');
    this.el.remove();
  }
}
