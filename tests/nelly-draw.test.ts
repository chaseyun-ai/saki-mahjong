import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { nellyDrawsToWin, nellyPool, nellyTier } from '../src/abilities/nelly';
import { chooseAction } from '../src/ai/ai';
import { Game } from '../src/engine/game';
import { Rng } from '../src/engine/rng';

// 涅莉（重做）押了运势的局为什么会荒牌流局（scripts/nelly-remake.ts 那样：另外三家随机抽、座位随机，南风战）
// 测的是盲押版（variant: 'blind'）；运势曲线版见 nelly-wave.test.ts
const nelly = CHARACTERS.find((c) => c.id === 'nelly')!;
function play(seed: number, plan: number[] | undefined, watch: (g: Game, me: number, s: number, a: ReturnType<typeof chooseAction>) => void, setup?: (g: Game, me: number) => void) {
  const rng = new Rng(seed * 977);
  const others = rng.shuffle(CHARACTERS.filter((c) => c.id !== 'nelly')).slice(0, 3);
  const order = rng.shuffle([nelly, ...others]);
  const me = order.indexOf(nelly);
  const g = new Game({ seed, format: 'south', players: order.map((c) => ({ name: c.name, ability: c.ability, variant: 'blind' })) });
  if (plan) (g.abilityGameState[me] as { plan?: number[] }).plan = plan;
  setup?.(g, me);
  let steps = 0;
  while (g.phase !== 'gameEnd' && ++steps < 40000) {
    if (g.phase === 'roundEnd') {
      g.nextRound();
      continue;
    }
    const s = g.waitingSeats()[0];
    const a = chooseAction(g, s, order[s].ai);
    watch(g, me, s, a);
    g.act(s, a);
  }
}

describe('涅莉（重做）押了运势的局不再荒牌流局', () => {
  it('立直以后过了该和的那一巡，摸到和了牌就自摸（以前不到三倍满不和，听的牌摸光了荒牌流局）', () => {
    let chances = 0;
    let skipped = 0;
    for (let seed = 1; seed <= 12; seed++)
      play(seed, [1, 1, 1, 1, 1, 1, 1, 1], (g, me, s, a) => {
        if (s !== me || g.phase !== 'turn' || nellyTier(g, me) <= 0 || !g.players[me].riichi || nellyDrawsToWin(g, me) > 0) return;
        if (!g.legalActions(s).some((x) => x.type === 'tsumo')) return;
        chances++;
        if (a.type !== 'tsumo') skipped++;
      });
    expect(chances).toBeGreaterThan(15);
    expect(skipped).toBe(0);
  }, 120000);

  it('她立直以后到该和的那一次摸牌之间谁都鸣不了（一发不被吃碰打断，叠着押等最后一次摸牌也不会被碰牌跳过）', () => {
    let windows = 0;
    let calls = 0;
    for (let seed = 1; seed <= 12; seed++)
      play(seed, seed % 2 ? [1, 1, 1, 1, 1, 1, 1, 1] : [0, 0, 0, 3, 0, 0, 0, 3], () => {}, (g, me) => {
        const open = () => {
          const p = g.players[me];
          return nellyTier(g, me) > 0 && (p.riichi || p.riichiPending) && nellyDrawsToWin(g, me) === 1;
        };
        g.onEvent((e) => {
          if (g.phase === 'roundEnd') return;
          if (e.type === 'discard' && e.seat !== me && open()) {
            windows++;
            for (let o = 0; o < 4; o++) if (o !== me) expect(g.callsFrozen(o)).toBe(true);
          }
          if (e.type === 'call' && e.seat !== me && open()) calls++;
        });
      });
    expect(windows).toBeGreaterThan(20);
    expect(calls).toBe(0);
  }, 120000);

  it('途中流局（别人九种九牌之类）：押的运势退回来，本场重打的这一局照样押着；荒牌流局不退', () => {
    // 一局战：盲押只有这一局，押 1 点
    const g = new Game({ seed: 5, format: 'one', players: ['nelly', 'izumi', 'izumi', 'izumi'].map((id) => ({ name: id, ability: CHARACTERS.find((c) => c.id === id)!.ability, variant: 'blind' })) });
    expect(nellyTier(g, 0)).toBe(1);
    expect(nellyPool(g, 0)).toBe(0);
    const ab = g.abilities[0]!;
    ab.onRoundEnd!(g, 0, { kind: 'abortive', reason: '九种九牌', wins: [], tenpai: [false, false, false, false], deltas: [0, 0, 0, 0] });
    const gs = g.abilityGameState[0] as { used?: number[]; spent?: number };
    expect(gs.used).not.toContain(0);
    expect(gs.spent).toBe(0);
    expect(nellyPool(g, 0)).toBe(1);
    ab.onRoundEnd!(g, 0, { kind: 'exhaustive', wins: [], tenpai: [false, false, false, false], deltas: [0, 0, 0, 0] });
    expect(gs.spent).toBe(0);
  });
});
