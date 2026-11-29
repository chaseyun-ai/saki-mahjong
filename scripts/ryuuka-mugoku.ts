// 电脑的清水谷龙华开着无极天时怎么打：数一数「白白弃和」（看得出哪张会放铳，打的却是拆手牌的安全牌）。
// npx vite-node scripts/ryuuka-mugoku.ts [半庄数] [all|natural] [对手：plain|strong|readers|a,b,c] [起始种子]
// - all：整场都开着无极天（只为了多攒样本，看打法）；natural：照平常的规矩开（最后三局，或者落后时有人立直）
// - 只看她自己要打牌、没立直、没被封印、无极天开着的时候。威胁 = 有人立直或者她感知到有人听牌
// - 白白拆牌：打的这张不放铳，可是手里还有同样不放铳、又不退向听的牌（她明明知道哪张会放铳）
import { CHARACTERS } from '../src/abilities/characters';
import { dangerKinds } from '../src/abilities/hiroe';
import { RYUUKA, ryuukaMugoku, ryuukaSensesTenpai } from '../src/abilities/ryuuka';
import { chooseAction } from '../src/ai/ai';
import { Game } from '../src/engine/game';
import { shanten } from '../src/engine/shanten';
import { kindOf, toCounts } from '../src/engine/tiles';

const games = Number(process.argv[2] ?? 30);
const mode = process.argv[3] ?? 'all';
const pool = process.argv[4] ?? 'strong';
const from = Number(process.argv[5] ?? 1);
const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;
const POOLS: Record<string, string[]> = {
  plain: ['izumi', 'miharu', 'mutsuki'],
  strong: ['saki', 'kuro', 'hiroe'],
  readers: ['toki', 'nodoka', 'mihoko'],
};
const others = (POOLS[pool] ?? pool.split(',')).map(byId);
const ryuuka = byId('ryuuka');
if (mode === 'all') RYUUKA.mugokuHands = 999;

const T = {
  games: 0, rank: 0, first: 0,
  hands: 0, wins: 0, dealIns: 0, dealInsRiichi: 0, tenpaiDraw: 0, notenDraw: 0, otherWin: 0, delta: 0,
  turns: 0, threatTurns: 0, broke: 0, brokeThreat: 0, hitAvoidable: 0, keptTenpai: 0, droppedTenpai: 0,
};

for (let seed = from; seed < from + games; seed++) {
  const order = [ryuuka, ...others];
  // 座位轮着换
  for (let i = 0; i < seed % 4; i++) order.push(order.shift()!);
  const me = order.indexOf(ryuuka);
  const g = new Game({ seed, format: 'south', players: order.map((c) => ({ name: c.id, ability: c.ability })) });
  if (mode === 'all') Object.assign(g.abilityGameState[me], { mugokuAt: 0, mugokuUsed: RYUUKA.mugokuTimes });
  let inMugoku = false;
  let before = 0;
  g.onEvent((e) => {
    if (e.type !== 'roundEnd') return;
    if (!inMugoku) return;
    const r = e.result;
    T.hands++;
    T.delta += g.players[me].score - before;
    if (r.wins.some((w) => w.seat === me)) T.wins++;
    else if (r.wins.some((w) => w.from === me)) {
      T.dealIns++;
      // 立直以后摸到什么打什么，读得出也躲不开
      if (g.players[me].riichi) T.dealInsRiichi++;
    } else if (r.wins.length) T.otherWin++;
    else if (r.kind === 'exhaustive') {
      if (r.tenpai[me]) T.tenpaiDraw++;
      else T.notenDraw++;
    }
  });
  let steps = 0;
  while (g.phase !== 'gameEnd' && ++steps < 30000) {
    if (g.phase === 'roundEnd') {
      g.nextRound();
      inMugoku = false;
      continue;
    }
    if (g.phase === 'postdeal') {
      g.deal();
      continue;
    }
    if (!inMugoku && ryuukaMugoku(g, me)) {
      inMugoku = true;
      before = g.players[me].score;
    }
    const s = g.waitingSeats()[0];
    const a = chooseAction(g, s, order[s].ai);
    const p = g.players[me];
    if (s === me && g.phase === 'turn' && a.type === 'discard' && !p.riichi && ryuukaMugoku(g, me)) {
      const danger = dangerKinds(g, me);
      const threat = [0, 1, 2, 3].some((o) => o !== me && (g.seesRiichi(o, me) || ryuukaSensesTenpai(g, o, me)));
      const counts = toCounts(p.hand);
      const shOf = (t: number) => {
        counts[kindOf(t)]--;
        const sh = shanten(counts, p.melds.length);
        counts[kindOf(t)]++;
        return sh;
      };
      const opts = g.legalActions(me).filter((x): x is Extract<typeof x, { type: 'discard' }> => x.type === 'discard' && !x.riichi);
      const safe = opts.filter((x) => !danger.has(kindOf(x.tile)));
      const best = Math.min(...safe.map((x) => shOf(x.tile)));
      const sh = shOf(a.tile);
      T.turns++;
      if (threat) T.threatTurns++;
      if (danger.has(kindOf(a.tile)) && safe.length) T.hitAvoidable++;
      else if (sh > best) {
        T.broke++;
        if (threat) T.brokeThreat++;
        if (best === 0) T.droppedTenpai++;
      } else if (best === 0) T.keptTenpai++;
    }
    g.act(s, a);
  }
  T.games++;
  const rank = g.players.filter((q) => q.score > g.players[me].score).length + 1;
  T.rank += rank;
  if (rank === 1) T.first++;
}

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '-');
console.log(
  `${mode} ${pool} ${T.games} 场：无极天局 ${T.hands}，和 ${pct(T.wins, T.hands)}，放铳 ${pct(T.dealIns, T.hands)}（立直以后 ${T.dealInsRiichi} / ${T.dealIns}），别人和 ${pct(T.otherWin, T.hands)}，流局听牌 ${T.tenpaiDraw} / 没听 ${T.notenDraw}，每局平均 ${Math.round(T.delta / Math.max(1, T.hands))} 点；` +
    `平均名次 ${(T.rank / T.games).toFixed(2)}，第一 ${pct(T.first, T.games)}`,
);
console.log(
  `  打牌 ${T.turns} 次（有威胁 ${T.threatTurns}）：白白拆牌 ${T.broke}（${pct(T.broke, T.turns)}，其中有威胁时 ${T.brokeThreat}，拆掉听牌 ${T.droppedTenpai}），` +
    `能躲却打了放铳的牌 ${T.hitAvoidable}，听牌时照样听着 ${T.keptTenpai}`,
);
