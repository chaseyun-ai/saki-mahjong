import './nellyFireTest.css';
import type { Game } from '../engine/game';
import { NELLY_FIRE, type NellyFire, nellyFire } from '../abilities/nelly';
import { panelHtml, rowHtml, section } from './matchSetup';
import type { FlamePalette } from './eyeFlame';
import { fireView } from './nellyFire';

// 「涅莉 · 眼中的火测试」（选角色页右上角「…」里，或者网址加 #nelly-fire）：挑她坐自己还是对家，开一场牌局，
// 别家坐三位没有能力的人。牌桌左边一块：火照牌局走，也可以直接换成运势低、运势好、正红、紫峰、封印看；
// 「和了那一下」让火往上一窜、变成金色，「睁眼特写」放一遍她的睁眼特写，「再来一遍」重开。
// 她坐对家时看到的是别人眼里的她：正红、紫峰那一局也只有平常的火（押了几点看不出来）。

const SEATS = ['自己', '下家', '对家', '上家'];
const PALETTE_WORD: Record<FlamePalette, string> = { white: '', red: '·红', purple: '·紫', gold: '·金' };

export type FireMode = 'game' | 'low' | 'good' | 'red' | 'purple' | 'out';
export const FIRE_MODES: { v: FireMode; label: string; raw: NellyFire | null }[] = [
  { v: 'game', label: '跟着牌局', raw: null },
  { v: 'low', label: '运势低', raw: { level: NELLY_FIRE.low, big: false, purple: false } },
  { v: 'good', label: '运势好', raw: { level: NELLY_FIRE.high, big: false, purple: false } },
  { v: 'red', label: '正红', raw: { level: NELLY_FIRE.big, big: true, purple: false } },
  { v: 'purple', label: '紫峰', raw: { level: NELLY_FIRE.big, big: true, purple: true } },
  { v: 'out', label: '封印', raw: { level: 0, big: false, purple: false } },
];

export function nellyFireTestPanelHtml(): string {
  const go = (rel: number) => `<button class="rii-go" data-ui="nelly-fire-go" data-v="${rel}">${SEATS[rel]}</button>`;
  const body =
    section('涅莉的瞳孔是一团会动的白火，火多大看这一局的运势') +
    rowHtml('她坐哪一家', [0, 2].map(go).join(''), '坐自己：你来打涅莉（开局先画运势曲线）；坐对家：挂机看（点「挂机中」可以接管）') +
    rowHtml('怎么看', '', '牌桌左边一块（点标题收起）：「跟着牌局」照这一局的运势烧；也能直接换成运势低、运势好、正红、紫峰、封印。「和了那一下」火往上一窜、变成金色，「睁眼特写」放一遍她的睁眼特写') +
    rowHtml('在哪里看', '', '3D 牌桌看模型的眼睛；2D、2.5D、俯视看头像框（换上的头像要先在素材导入页「做眨眼」，才知道眼睛在哪；没换头像的火点在名字的字上）。进了牌桌也能在右上角的牌桌设置里换视角') +
    rowHtml('坐对家', '', '看到的是别人眼里的她：正红、紫峰那一局也只有平常的火，押了几点看不出来') +
    rowHtml('开关', '', '「视觉设置」里的「涅莉眼中的火」，关了就是原来的瞳孔');
  return panelHtml('nelly-fire-test', '涅莉 · 眼中的火测试', '头像框、3D 模型、睁眼特写里她眼里的火', body, '');
}

// 这一刻的火是什么样，测试那一块最底下写一行
export function fireTestNote(g: Game, seat: number, own: boolean, force: NellyFire | null): string {
  const raw = force ?? nellyFire(g, seat);
  if (!raw) return '局与局之间：照上一局的样子留着';
  const v = fireView(g, seat, own, force);
  if (!v) return '这一家看不到她的火';
  if (v.level <= 0.02) return force || g.isSealed(seat) ? '被封印：火灭了' : '运势在零以下：眼里没有火';
  const kind = v.style === 'rise' ? '窜火' : '瞳火';
  const hidden = !own && raw.big ? '（她押中的这一局，别人看到的还是平常的火）' : '';
  return `${kind}${PALETTE_WORD[v.palette]} · 大小 ${v.level.toFixed(2)}${hidden}`;
}

// 牌桌左边那一块。挂在 body 上（牌桌整页重画也不掉）；note 每半秒问一遍。点标题收起来（手机上挡牌桌）
export function nellyFireTestBar(o: { rel: number; mode: () => FireMode; pick: (m: FireMode) => void; flare: () => void; shot: () => void; again: () => void; note: () => string }): () => void {
  const bar = document.createElement('div');
  bar.className = 'nf-test-bar';
  bar.innerHTML = `<button type="button" class="nf-title" data-nf-act="fold" aria-expanded="true">眼中的火 · 涅莉坐${SEATS[o.rel]}</button>
    <span class="nf-modes">${FIRE_MODES.map((m) => `<button type="button" data-nf="${m.v}">${m.label}</button>`).join('')}</span>
    <span class="nf-acts"><button type="button" data-nf-act="flare">和了那一下</button><button type="button" data-nf-act="shot">睁眼特写</button><button type="button" data-nf-act="again">再来一遍</button></span>
    <span class="nf-note" role="status"></span>`;
  const sync = () => {
    for (const b of bar.querySelectorAll<HTMLElement>('[data-nf]')) b.classList.toggle('on', b.dataset.nf === o.mode());
    const note = bar.querySelector('.nf-note')!;
    const text = o.note();
    if (note.textContent !== text) note.textContent = text;
  };
  bar.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (b.dataset.nf) o.pick(b.dataset.nf as FireMode);
    else if (b.dataset.nfAct === 'flare') o.flare();
    else if (b.dataset.nfAct === 'shot') o.shot();
    else if (b.dataset.nfAct === 'again') o.again();
    else if (b.dataset.nfAct === 'fold') b.setAttribute('aria-expanded', String(!bar.classList.toggle('folded')));
    sync();
  });
  document.body.append(bar);
  sync();
  const timer = window.setInterval(sync, 500);
  return () => {
    window.clearInterval(timer);
    bar.remove();
  };
}
