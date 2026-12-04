// 石户霞的细账：npx vite-node scripts/kasumi-stats.ts [场数] [对手：random|plain|a,b,c] [起始种子] [角色id，默认 kasumi]
// 环境变量：KASUMI_MODE=never（从不请神）| always（第二局起不管落不落后都请神）| early（第一局就请神）；KASUMI_JSON='{"drawChance":0.7}'
// 分请神前 / 请神后两段统计她自己和同桌三家的和了、放铳、打点，还有染手（混一色、清一色）的局数
import { CHARACTERS } from '../src/abilities/characters';
import { KASUMI, kasumiAbility, kasumiSuit } from '../src/abilities/kasumi';
import { chooseAction } from '../src/ai/ai';
import { Game } from '../src/engine/game';
import { Rng } from '../src/engine/rng';
import { shanten } from '../src/engine/shanten';
import { TileId, kindOf, suitOf, toCounts } from '../src/engine/tiles';

if (process.env.KASUMI_JSON) Object.assign(KASUMI, JSON.parse(process.env.KASUMI_JSON));
const mode = process.env.KASUMI_MODE ?? 'normal';
const games = Number(process.argv[2] ?? 100);
const pool = process.argv[3] ?? 'random';
const from = Number(process.argv[4] ?? 1);
const id = process.argv[5] ?? 'kasumi';
const me = CHARACTERS.find((c) => c.id === id)!;
const plain = CHARACTERS.find((c) => c.id === 'izumi')!;

// KASUMI_VAR=nodeal：别人的配牌不换走那门花色（只是之后摸不到）；nodeny：配牌换走，但之后别人照常摸得到
const variant = process.env.KASUMI_VAR ?? '';
if (variant === 'nodeal') {
  const rules = kasumiAbility.dealRules!;
  kasumiAbility.dealRules = (g, seat) => (rules(g, seat), []);
  kasumiAbility.beforeDeal = () => {};
}
if (variant === 'nodeny') kasumiAbility.beforeAnyDraw = () => undefined;
// KASUMI_HELP='{"deal":0.5,"useful":0.5,"plain":0.5}'：不改绝一门，给她自己加料
// deal：配牌里另外两门的牌各有这个概率换成绝掉那门或字牌；useful：摸牌有这个概率换成绝掉那门或字牌里能进向听的；
// plain：没换成有用的时候，再按这个概率换成那门或字牌（原来的 drawChance）
if (process.env.KASUMI_HELP) {
  const help = { deal: 0, useful: 0, plain: KASUMI.drawChance, ...JSON.parse(process.env.KASUMI_HELP) };
  const mine = (suit: number) => (t: TileId) => kindOf(t) >= 27 || suitOf(kindOf(t)) === suit;
  const origDeal = kasumiAbility.beforeDeal!;
  kasumiAbility.beforeDeal = (g, seat) => {
    origDeal(g, seat);
    const suit = kasumiSuit(g, seat);
    if (suit === null || !help.deal) return;
    const ok = mine(suit);
    for (const i of g.dealIndices(seat)) if (!ok(g.wall.live[i]) && g.rng.chance(help.deal)) g.wall.bringToLive(i, ok, g.rng, (j) => j >= 52);
  };
  kasumiAbility.beforeDraw = (g, seat, rinshan) => {
    const suit = kasumiSuit(g, seat);
    if (suit === null || rinshan) return;
    const ok = mine(suit);
    if (help.useful && g.rng.chance(help.useful)) {
      const p = g.players[seat];
      const counts = toCounts(p.hand);
      const sh = shanten(counts, p.melds.length);
      const good = (t: TileId) => { counts[kindOf(t)]++; const a = shanten(counts, p.melds.length); counts[kindOf(t)]--; return a < sh; };
      if (g.wall.bringToLive(0, (t) => ok(t) && good(t), g.rng)) return;
    }
    if (help.plain && g.rng.chance(help.plain)) g.wall.bringToLive(0, ok, g.rng);
  };
}
if (mode !== 'normal') {
  const orig = kasumiAbility.dealRules!;
  kasumiAbility.dealRules = (g, seat) => {
    if (mode === 'never') return;
    const gs = g.abilityGameState[seat] as { want?: boolean };
    const manual = g.manual[seat];
    g.manual[seat] = true;
    // always：第一局（东一局零本场）以外都请；early：第一局就请
    gs.want = mode === 'early' || g.round > 0 || g.honba > 0;
    const r = orig(g, seat);
    g.manual[seat] = manual;
    return r;
  };
}

type Seg = { rounds: number; wins: number; tsumo: number; winPts: number; dealIns: number; dealInPts: number; delta: number; othersWins: number; othersDye: number; othersPts: number; dye: number; draws: number; myTenpaiDraw: number; turns: number[]; otherTurns: number[] };
const seg = (): Seg => ({ rounds: 0, wins: 0, tsumo: 0, winPts: 0, dealIns: 0, dealInPts: 0, delta: 0, othersWins: 0, othersDye: 0, othersPts: 0, dye: 0, draws: 0, myTenpaiDraw: 0, turns: [], otherTurns: [] });
const pre = seg(), post = seg();
let rankSum = 0, first = 0, last = 0, score = 0, summonedGames = 0, summonRoundSum = 0, othersRankSum = 0;
const summonAt: Record<number, number> = {};
const rankBy = { summoned: [0, 0, 0, 0], never: [0, 0, 0, 0] };
const scoreBy = { summoned: 0, never: 0 };
const isDye = (names: string[]) => names.some((n) => n === '混一色' || n === '清一色');

for (let seed = from; seed < from + games; seed++) {
  const rng = new Rng(seed * 977);
  const others =
    pool === 'plain' ? [plain, plain, plain] : pool.includes(',') ? pool.split(',').map((x) => CHARACTERS.find((c) => c.id === x)!) : rng.shuffle(CHARACTERS.filter((c) => c.id !== me.id)).slice(0, 3);
  const order = rng.shuffle([me, ...others]);
  const mine = order.indexOf(me);
  const g = new Game({ seed, format: 'south', players: order.map((c) => ({ name: c.name, ability: c.ability })) });
  // 第一局的 roundStart 在 new Game 里就发了，接不到；第几局按打完的局数算（从 0 起）
  let roundNo = 0, firstAt = -1;
  let on = me.id === 'kasumi' && kasumiSuit(g, mine) !== null;
  if (on) firstAt = 0;
  g.onEvent((e) => {
    if (e.type === 'roundStart') {
      on = me.id === 'kasumi' && kasumiSuit(g, mine) !== null;
      if (on && firstAt < 0) firstAt = roundNo;
    }
    if (e.type !== 'roundEnd') return;
    roundNo++;
    const S = on ? post : pre;
    S.rounds++;
    S.delta += e.result.deltas[mine];
    if (e.result.kind !== 'win') { S.draws++; if (e.result.tenpai[mine]) S.myTenpaiDraw++; }
    for (const w of e.result.wins) {
      const names = w.result.yaku.map((y) => y.name);
      if (w.seat === mine) {
        S.wins++; S.winPts += e.result.deltas[mine]; S.turns.push(g.players[mine].discards.length);
        if (w.from === null || w.from === mine) S.tsumo++;
        if (isDye(names)) S.dye++;
      } else {
        S.othersWins++; S.othersPts += e.result.deltas[w.seat]; S.otherTurns.push(g.players[w.seat].discards.length);
        if (isDye(names)) S.othersDye++;
        if (w.from === mine) { S.dealIns++; S.dealInPts -= e.result.deltas[mine]; }
      }
    }
  });
  let steps = 0;
  while (g.phase !== 'gameEnd' && ++steps < 100000) {
    if (g.phase === 'roundEnd') { g.nextRound(); continue; }
    const s = g.waitingSeats()[0];
    g.act(s, chooseAction(g, s, order[s].ai));
  }
  const rank = g.ranking().indexOf(mine);
  for (let s = 0; s < 4; s++) if (s !== mine) othersRankSum += g.ranking().indexOf(s) + 1;
  rankSum += rank + 1; if (rank === 0) first++; if (rank === 3) last++;
  score += g.players[mine].score;
  if (firstAt >= 0) { summonedGames++; summonRoundSum += firstAt; summonAt[firstAt] = (summonAt[firstAt] ?? 0) + 1; rankBy.summoned[rank]++; scoreBy.summoned += g.players[mine].score; }
  else { rankBy.never[rank]++; scoreBy.never += g.players[mine].score; }
}
const pc = (a: number, b: number) => (b ? ((100 * a) / b).toFixed(1) + '%' : '-');
const avg = (a: number[]) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : '-');
const line = (n: string, S: Seg) =>
  `${n}：${S.rounds} 局，和了 ${pc(S.wins, S.rounds)}（自摸 ${pc(S.tsumo, S.wins)}，染手 ${pc(S.dye, S.wins)}）均得 ${Math.round(S.winPts / Math.max(1, S.wins))} 和了巡 ${avg(S.turns)}；放铳 ${pc(S.dealIns, S.rounds)} 均失 ${Math.round(S.dealInPts / Math.max(1, S.dealIns))}；每局净收支 ${Math.round(S.delta / Math.max(1, S.rounds))}；流局 ${pc(S.draws, S.rounds)}；同桌三家每局和了 ${pc(S.othersWins, S.rounds)}（染手占 ${pc(S.othersDye, S.othersWins)}，均得 ${Math.round(S.othersPts / Math.max(1, S.othersWins))}，和了巡 ${avg(S.otherTurns)}）`;
const out = {
  id: me.id, mode, variant, help: process.env.KASUMI_HELP ?? '', drawChance: KASUMI.drawChance, pool, games, from, rankSum, first, last, score, othersRankSum, summonedGames, summonRoundSum, summonAt, rankBy, scoreBy, pre, post,
};
if (process.env.JSON_OUT) console.log(JSON.stringify(out, (k, v) => (k === 'turns' || k === 'otherTurns' ? [v.reduce((x: number, y: number) => x + y, 0), v.length] : v)));
else {
  console.log(`${me.name} 模式 ${mode} 对手 ${pool}，${games} 场：平均顺位 ${(rankSum / games).toFixed(2)} 一位 ${pc(first, games)} 四位 ${pc(last, games)} 终局均分 ${Math.round(score / games)}；同桌三家平均顺位 ${(othersRankSum / games / 3).toFixed(2)}`);
  console.log(`请神了的场 ${pc(summonedGames, games)}（第几局请：${JSON.stringify(summonAt)}）`);
  console.log(line('请神前', pre));
  console.log(line('请神后', post));
}
