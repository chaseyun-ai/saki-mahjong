import type { Character } from '../../src/abilities/characters';
import type { Ability, DrawRule } from '../../src/abilities/types';
import { chooseAction } from '../../src/ai/ai';
import { Game } from '../../src/engine/game';
import { Rng } from '../../src/engine/rng';
import { TILE_COUNT, TileId } from '../../src/engine/tiles';

// 能力大乱斗：从角色池里任选四个坐下，打完整场，每一步都检查：
// - 牌总数还是 136 张，没有重复
// - 被锁住的牌（能力预定的）位置没被换
// - 控场能力定的规矩：只要还有别的牌可换，摸到的牌就不违反（先定的规矩优先）
// - 摸牌的规矩只在摸牌那一刻有效，不会漏到别的时候
// - 不报错，整场能打完，点数守恒

export interface BrawlStats {
  games: number;
  rounds: number;
  draws: number;
  wins: number;
  abilityEvents: Map<string, number>;
  ruleChecks: number;
  problems: string[];
}

function tilesInPlay(g: Game): TileId[] {
  const all = [...g.wall.allTiles()];
  // 加杠等别人抢杠时，那张牌既不在手里也还没进副露
  if (g.kakanInfo) all.push(g.kakanInfo.tile);
  for (const p of g.players) {
    all.push(...p.hand);
    p.melds.forEach((m) => all.push(...m.tiles));
    p.discards.forEach((d) => {
      if (!d.called) all.push(d.tile);
    });
  }
  return all;
}

export function combos<T>(pool: T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (pool.length < k) return [];
  const [head, ...rest] = pool;
  return [...combos(rest, k - 1).map((c) => [head, ...c]), ...combos(rest, k)];
}

// 角色多了以后全部组合打不完：挑一部分，保证任意两个人都同桌过，再按顺序补到 limit 个
export function sampleCombos<T>(pool: T[], k: number, limit: number): T[][] {
  const all = combos(pool, k);
  if (all.length <= limit) return all;
  const order = new Rng(20240611).shuffle(all.map((_, i) => i));
  const met = new Set<string>();
  const pairs = (c: T[]) => c.flatMap((a, i) => c.slice(i + 1).map((b) => `${pool.indexOf(a)}-${pool.indexOf(b)}`));
  const picked: number[] = [];
  for (const i of order) {
    if (pairs(all[i]).some((p) => !met.has(p))) {
      picked.push(i);
      pairs(all[i]).forEach((p) => met.add(p));
    }
  }
  for (const i of order) if (picked.length < limit && !picked.includes(i)) picked.push(i);
  return picked.sort((a, b) => a - b).map((i) => all[i]);
}

export function playBrawl(chars: Character[], seed: number, stats: BrawlStats): void {
  // 座位也打乱，结果不能靠谁坐哪
  const seats = new Rng(seed * 7919).shuffle([...chars]);
  // 记下控场能力给这一次摸牌定的规矩，摸牌时对账
  let rules: DrawRule[] = [];
  // 排在最前面的不击飞的规矩（rules 里的）
  const bustRules = new WeakSet<DrawRule>();
  let lockedBefore: Set<TileId> | null = null;
  // 对账开始时的里宝牌指示牌：不击飞的规矩按点数算，点数里有里宝牌
  let uraBefore: string | null = null;
  // 只记正式牌局的：怜的演算在复制品上也会走一遍摸牌流程
  let real: Game | null = null;
  const wrap = (a: Ability | null): Ability | null => {
    if (!a?.beforeAnyDraw) return a;
    const inner = a.beforeAnyDraw.bind(a);
    return {
      ...a,
      beforeAnyDraw(g, seat, drawer, rinshan) {
        const mine = g === real;
        if (mine && !lockedBefore) {
          lockedBefore = new Set(g.wall.locked);
          uraBefore = g.wall.uraIndicators.join();
          // 不会被击飞（花田煌）的规矩排在所有控场规矩前面，规则引擎先守它：两边冲突时控场的规矩让步。
          // 这里也算进去（摸牌以后手牌变了，规矩要现在就按每张牌算好）
          const bust = (g as unknown as { bustRules(d: number, r: boolean): DrawRule[] }).bustRules(drawer, rinshan);
          for (const b of bust) {
            const banned = new Set([...g.wall.live, ...g.wall.rinshan, ...g.wall.uraIndicators].filter((t) => b.deny(t)));
            const fixed = { ...b, deny: (t: TileId) => banned.has(t) };
            bustRules.add(fixed);
            rules.push(fixed);
          }
        }
        const r = inner(g, seat, drawer, rinshan);
        if (r && mine && g.binds(seat, drawer)) {
          // 排到前面去的规矩（涅莉的七姐妹）：和规则引擎一样，只排在不击飞的规矩后面，换不出都满足的牌时先守它
          const head = rules.filter((x) => bustRules.has(x)).length;
          if (r.first) rules.splice(head + rules.slice(head).filter((x) => x.first).length, 0, r);
          else rules.push(r);
        }
        return r;
      },
    };
  };
  const g = new Game({ seed, players: seats.map((c) => ({ name: c.name, ability: wrap(c.ability) })) });
  real = g;
  // 第一局庄家的第一张在建牌局时就摸了，那时还没开始对账
  rules = [];
  lockedBefore = null;
  uraBefore = null;
  const tag = `[${seats.map((c) => c.id).join(',')} 种子 ${seed}]`;
  const problem = (msg: string) => {
    if (stats.problems.length < 50) stats.problems.push(`${tag} ${g.roundLabel()} ${msg}`);
  };
  const lockPos = new Map<TileId, { pos: number; who: string }>();

  // 不会被击飞的人（花田煌）的规矩排在所有规矩前面：这一次摸牌她出手换过牌（换不出来时从王牌里换），别人的规矩让给她，不对账
  let bustSwap = false;
  g.onEvent((e) => {
    if (e.type === 'roundStart') lockPos.clear();
    if (e.type === 'ability' && g.abilities[e.seat]?.unbustable && e.target !== undefined) bustSwap = true;
    if (e.type === 'ability') stats.abilityEvents.set(e.ability, (stats.abilityEvents.get(e.ability) ?? 0) + 1);
    if (e.type === 'roundEnd') {
      stats.rounds++;
      stats.wins += e.result.wins.length;
    }
    if (e.type !== 'draw') return;
    stats.draws++;
    const got = g.players[e.seat].drawn!;
    const was = lockedBefore;
    // 摸牌的人自己的能力从王牌里换牌时会换到还没翻的里宝牌指示牌（淡的退相干、灼的保龄球），
    // 立直的人自摸多少点跟着变，先前按旧的里宝牌算好的不击飞规矩就不准了：这一次只对账别的规矩
    const uraMoved = uraBefore !== null && uraBefore !== g.wall.uraIndicators.join();
    const rs = uraMoved ? rules.filter((r) => !g.abilities[r.seat]?.unbustable) : rules;
    rules = [];
    lockedBefore = null;
    uraBefore = null;
    const bust = bustSwap;
    bustSwap = false;
    if (bust) return;
    // 天使和挡得住一半的规矩（挡掉哪条是随机的），不对账
    if (rs.length === 0 || was?.has(got) || (g.active(e.seat)?.resist?.(g, e.seat) ?? 0) > 0) return;
    // 还能换的牌：没锁住、还在牌山（岭上摸牌时也算岭上牌）里
    const pool = [...g.wall.live, ...(g.rinshanDraw ? g.wall.rinshan : [])].filter((t) => !g.wall.locked.has(t));
    for (let n = rs.length; n > 0; n--) {
      const deny = (t: TileId) => rs.slice(0, n).some((r) => r.deny(t));
      if (!pool.some((t) => !deny(t))) continue;
      stats.ruleChecks++;
      if (deny(got)) problem(`座位 ${e.seat} 摸到了被规矩禁止的牌 ${got}（${rs.map((r) => r.text).join('、')}）`);
      return;
    }
  });

  let steps = 0;
  while (g.phase !== 'gameEnd') {
    if (++steps > 20000) {
      problem('对局没有结束');
      return;
    }
    if (g.phase === 'roundEnd') {
      const total = g.players.reduce((s, p) => s + p.score, 0) + g.riichiSticks * 1000;
      if (total !== 100000) problem(`点数不守恒：${total}`);
      g.nextRound();
      continue;
    }
    const seat = g.waitingSeats()[0];
    try {
      g.act(seat, chooseAction(g, seat, seats[seat].ai));
    } catch (err) {
      problem(`报错：${(err as Error).message}`);
      return;
    }
    if (g.wall.deny) problem('摸牌的规矩漏到了摸牌以外');
    if (g.phase !== 'turn' && g.phase !== 'calls') continue;
    const tiles = tilesInPlay(g);
    if (tiles.length !== TILE_COUNT || new Set(tiles).size !== TILE_COUNT) problem(`牌数不对：${tiles.length} 张，${new Set(tiles).size} 种`);
    // 锁住的牌：从摸牌起点数第几张，锁住以后不能变
    // 解开过的锁不算：能力的主人可以改主意（比如衣换了听牌重新安排海底），换了一批人锁就从新位置算起
    const front = g.wall.frontDrawn;
    g.wall.live.forEach((t, k) => {
      if (!g.wall.locked.has(t)) return;
      const who = g.wall.locked.ownersOf(t).join();
      const was = lockPos.get(t);
      // 大星淡转角暗杠的第四张（和杠完要摸的和了牌）被鸣牌错开以后会跟着她挪（awai.ts 的 followCorner）
      const awaiFollows = who === 'awai' && g.abilityState.some((st, s) => g.abilities[s]?.id === 'awai' && ((st as { corner?: TileId }).corner === t || (st as { winKeep?: TileId }).winKeep === t));
      // 宫永咲还没感觉到的杠材第四张（她自己看不见的那把锁）被鸣牌错开以后也会跟着她挪回原来的那一次摸牌（saki.ts 的 follow）；
      // 感觉到以后换成看得见的锁，位置就锁死了，照样对账
      const sakiFollows = g.abilityState.some(
        (st, s) => g.abilities[s]?.id === 'saki' && who === `saki-hold-${s}` && ((st as { plans?: { tile: TileId; sensed: boolean }[] }).plans ?? []).some((p) => p.tile === t && !p.sensed),
      );
      if (was === undefined || was.who !== who || awaiFollows || sakiFollows) lockPos.set(t, { pos: front + k, who });
      else if (was.pos !== front + k) problem(`锁住的牌 ${t} 被挪了：第 ${was.pos} 张 → 第 ${front + k} 张（${who}）`);
    });
    for (const t of [...lockPos.keys()]) if (!g.wall.locked.has(t)) lockPos.delete(t);
  }
  stats.games++;
}

export function newStats(): BrawlStats {
  return { games: 0, rounds: 0, draws: 0, wins: 0, abilityEvents: new Map(), ruleChecks: 0, problems: [] };
}
