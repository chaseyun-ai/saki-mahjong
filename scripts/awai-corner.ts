// 大星淡的转角暗杠被鸣牌打断了多少：npx vite-node scripts/awai-corner.ts [场数] [对手：random|plain|a,b,c] [转角窗口 AWAI.cornerWindow] [起始种子]
// 只看双立直、第四张放好了的局。每一局看第四张最后落在谁手里：她（转角暗杠）、别人（被鸣牌错开、轮不到她）、没摸到（这一局先结束了）
// 再分「第四张摸走之前有没有人鸣牌（碰、吃、明杠）」两种
import { AWAI } from '../src/abilities/awai';
import { CHARACTERS } from '../src/abilities/characters';
import { chooseAction } from '../src/ai/ai';
import { Game } from '../src/engine/game';
import { Rng } from '../src/engine/rng';

const games = Number(process.argv[2] ?? 100);
const pool = process.argv[3] ?? 'random';
if (process.argv[4] !== undefined) AWAI.cornerWindow = Number(process.argv[4]);
const from = Number(process.argv[5] ?? 1);
const me = CHARACTERS.find((c) => c.id === 'awai')!;
const plain = CHARACTERS.find((c) => c.id === 'izumi')!;

type Fate = 'kan' | 'stolen' | 'unreached';
const T = {
  games: 0, rounds: 0, rank: 0, first: 0, score: 0, wins: 0, winPts: 0, dealIns: 0,
  dbl: 0, combo: 0, comboWin: 0, comboPts: 0, moved: 0,
  fate: { calm: { kan: 0, stolen: 0, unreached: 0 }, called: { kan: 0, stolen: 0, unreached: 0 } } as Record<'calm' | 'called', Record<Fate, number>>,
  kanDist: {} as Record<number, number>,
};

for (let seed = from; seed < from + games; seed++) {
  const rng = new Rng(seed * 977);
  const others = pool === 'plain' ? [plain, plain, plain] : pool.includes(',') ? pool.split(',').map((x) => CHARACTERS.find((c) => c.id === x)!) : rng.shuffle(CHARACTERS.filter((c) => c.id !== 'awai')).slice(0, 3);
  const order = rng.shuffle([me, ...others]);
  const mine = order.indexOf(me);
  const g = new Game({ seed, format: 'south', players: order.map((c) => ({ name: c.name, ability: c.ability })) });
  const st = () => g.abilityState[mine] as { corner?: number; dbl?: boolean; kanKind?: number; kanned?: boolean; cornerAt?: number };
  let corner: number | null = null;
  let start = -1; // 开局时第四张在第几张摸牌（包括配牌）
  let called = false;
  let fate: Fate | null = null;
  let combo = false;
  let checked = false; // 看过这一局是不是双立直、留好了第四张
  const settle = (f: Fate) => {
    if (fate || corner === null) return;
    fate = f;
    T.fate[called ? 'called' : 'calm'][f]++;
  };
  g.onEvent((e) => {
    if (e.type === 'roundStart') {
      corner = null;
      called = false;
      fate = null;
      combo = false;
      checked = false;
    }
    // 第一张打出去以后（afterDiscard 在 discard 事件之后才定 dbl）的第一个事件
    if (!checked && e.type !== 'roundStart' && e.type !== 'discard' && g.players[mine].discards.length >= 1) {
      checked = true;
      if (st().dbl && st().corner !== undefined && g.wall.live.includes(st().corner!)) {
        corner = st().corner!;
        start = g.wall.frontDrawn + g.wall.live.indexOf(corner);
        T.dbl++;
      }
    }
    if (e.type === 'call' && e.seat !== mine && e.call !== '暗杠' && e.call !== '加杠' && corner !== null && !fate) called = true;
    if (e.type === 'draw' && corner !== null && !fate && g.players[e.seat].drawn === corner) {
      const at = g.wall.frontDrawn - 1;
      if (at !== start) T.moved++;
      if (e.seat === mine) {
        settle('kan');
        // 第四张离转角几张（0 是转角那一张）
        const c = g.cornerIndices();
        const d = st().cornerAt;
        if (d !== undefined) T.kanDist[d - at] = (T.kanDist[d - at] ?? 0) + 1;
        else if (c.length) T.kanDist[-1] = (T.kanDist[-1] ?? 0) + 1;
      } else settle('stolen');
    }
    if (e.type === 'ability' && e.seat === mine && e.text === '杠里') combo = true;
    if (e.type !== 'roundEnd') return;
    T.rounds++;
    settle('unreached');
    const w = e.result.wins.find((x) => x.seat === mine);
    if (combo) T.combo++;
    if (w) {
      T.wins++;
      T.winPts += e.result.deltas[mine];
      if (combo) {
        T.comboWin++;
        T.comboPts += e.result.deltas[mine];
      }
    } else if (e.result.wins.some((x) => x.from === mine)) T.dealIns++;
  });
  let steps = 0;
  while (g.phase !== 'gameEnd' && ++steps < 100000) {
    if (g.phase === 'roundEnd') {
      g.nextRound();
      continue;
    }
    const s = g.waitingSeats()[0];
    g.act(s, chooseAction(g, s, order[s].ai));
  }
  T.games++;
  const rank = g.ranking().indexOf(mine);
  T.rank += rank + 1;
  if (rank === 0) T.first++;
  T.score += g.players[mine].score;
}

const pc = (a: number, b: number) => (b ? ((100 * a) / b).toFixed(1) + '%' : '-');
const line = (name: string, f: Record<Fate, number>) => {
  const reached = f.kan + f.stolen;
  return `${name}：${f.kan + f.stolen + f.unreached} 局，第四张摸到了 ${reached} 局，其中她暗杠 ${f.kan}（${pc(f.kan, reached)}）、别人摸走 ${f.stolen}（${pc(f.stolen, reached)}）；没摸到就结束 ${f.unreached}`;
};
console.log(`窗口 ${AWAI.cornerWindow}，对手 ${pool}，${T.games} 场 ${T.rounds} 局；顺位 ${(T.rank / T.games).toFixed(2)} 一位 ${pc(T.first, T.games)} 终局均分 ${Math.round(T.score / T.games)} 和了率 ${pc(T.wins, T.rounds)} 平均打点 ${Math.round(T.winPts / Math.max(1, T.wins))} 放铳 ${pc(T.dealIns, T.rounds)}`);
console.log(`双立直、留好第四张 ${T.dbl} 局；杠里定下来 ${T.combo} 局（占 ${pc(T.combo, T.dbl)}），其中和了 ${T.comboWin}，均得 ${Math.round(T.comboPts / Math.max(1, T.comboWin))}；第四张挪过位置 ${T.moved} 次`);
console.log(line('  没人鸣牌', T.fate.calm));
console.log(line('  有人鸣牌', T.fate.called));
console.log('  暗杠那一张离转角几张（0 是转角那张）', JSON.stringify(T.kanDist));
