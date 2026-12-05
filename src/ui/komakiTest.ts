import { KOMAKI_GODS, type GodId } from '../abilities/komaki';

// 「神代小莳 · 神降测试」（选角色页右上角「…」里）：开一场牌局，她坐对家（挂机看，点「挂机中」可以接管），
// 别家坐三位没有能力的人。牌桌左边一块：点哪位神就在她身上降哪位神；「神乐降新神」先摇神乐铃再降一位；
// 「醒来」神离开、她抬起头；「跟着牌局」回到牌局里真的状态。「换她坐自己」重开一场，她坐你这一家。
// 样子借涅莉眼中的火测试那一块（nellyFireTest.css 的 .nf-test-bar）

const SEATS = ['自己', '下家', '对家', '上家'];
// 能降下来的八位（天宇受卖命只在神乐里出现）
export const KM_TEST_GODS = KOMAKI_GODS.filter((x) => x.id !== 'uzume');

export type KmTestPick = { kind: 'god'; god: GodId } | { kind: 'kagura' } | { kind: 'wake' } | { kind: 'game' };

export function komakiTestBar(o: { rel: number; pick: (p: KmTestPick) => void; swap: () => void; note: () => string; on: () => string }): () => void {
  const bar = document.createElement('div');
  bar.className = 'nf-test-bar km-test-bar';
  const other = o.rel === 0 ? 2 : 0;
  bar.innerHTML = `<button type="button" class="nf-title" data-km-act="fold" aria-expanded="true">神降 · 小莳坐${SEATS[o.rel]}</button>
    <span class="nf-modes">${KM_TEST_GODS.map((x) => `<button type="button" data-km="${x.id}">${x.name}</button>`).join('')}</span>
    <span class="nf-acts"><button type="button" data-km-act="kagura">神乐降新神</button><button type="button" data-km-act="wake">醒来</button><button type="button" data-km-act="game">跟着牌局</button><button type="button" data-km-act="swap">换她坐${SEATS[other]}</button></span>
    <span class="nf-note" role="status"></span>`;
  const sync = () => {
    const on = o.on();
    for (const b of bar.querySelectorAll<HTMLElement>('[data-km]')) b.classList.toggle('on', b.dataset.km === on);
    bar.querySelector('[data-km-act="game"]')?.classList.toggle('on', on === 'game');
    const note = bar.querySelector('.nf-note')!;
    const text = o.note();
    if (note.textContent !== text) note.textContent = text;
  };
  bar.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    const act = b.dataset.kmAct;
    if (b.dataset.km) o.pick({ kind: 'god', god: b.dataset.km as GodId });
    else if (act === 'kagura' || act === 'wake' || act === 'game') o.pick({ kind: act });
    else if (act === 'swap') o.swap();
    else if (act === 'fold') b.setAttribute('aria-expanded', String(!bar.classList.toggle('folded')));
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
