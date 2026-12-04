import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { MOMO } from '../src/abilities/momo';
import { chooseAction } from '../src/ai/ai';
import { Game } from '../src/engine/game';
import { MomoFrames, frameStealth } from '../src/ui/momoFrame';
import { momoTestStop, playToMomoTurn } from '../src/ui/momoTest';

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;

// 和 app.ts 的 startMomoTest 一样摆：她坐 seat，别家三位没有能力的人；这一局先结束了就换个种子
function setUp(seat: number, self: boolean) {
  const players = [0, 1, 2, 3].map((s) => (s === seat ? byId('momo') : byId(['hajime', 'tomoki', 'izumi'][(s + 3 - seat) % 4])));
  for (let seed = 1; seed < 60; seed++) {
    const g = new Game({ seed: seed * 7919, format: 'east', rules: { tobi: false }, firstDealer: seed % 4, players: players.map((c, i) => ({ name: c.name, ability: i === seat ? c.ability : null })) });
    const move = (x: Game, s: number) => chooseAction(x, s, players[s].ai);
    if (playToMomoTurn(g, seat, momoTestStop(self), move)) return { g, move };
  }
  throw new Error('打不到她隐身的那一巡');
}

const fakeRoot = { addEventListener() {}, querySelectorAll: () => [] } as unknown as HTMLElement;

describe('东横桃子隐身时头像框也隐身（momoFrame）', () => {
  it('隐身测试停在轮到她打隐身的那一张（自己打）/ 早两张（她坐对家）', () => {
    for (const [seat, self] of [
      [0, true],
      [2, false],
    ] as const) {
      const { g } = setUp(seat, self);
      expect(g.phase).toBe('turn');
      expect(g.turn).toBe(seat);
      expect(g.players[seat].discards.length).toBe(momoTestStop(self) - 1);
      expect(g.stealthed(seat, (seat + 1) % 4)).toBe(false);
    }
  });

  it('隐身之前照常；打出第 7 张起别人眼里看不见（hide），她自己看自己半透明（ghost）；一局结束都回来', () => {
    const { g, move } = setUp(0, true);
    expect([0, 1, 2, 3].map((v) => frameStealth(g, 0, v))).toEqual([null, null, null, null]);
    expect(g.players[0].discards.length).toBe(MOMO.from - 1);
    g.act(0, move(g, 0));
    expect(g.players[0].discards.length).toBe(MOMO.from);
    expect([0, 1, 2, 3].map((v) => frameStealth(g, 0, v))).toEqual(['ghost', 'hide', 'hide', 'hide']);
    // 别家的头像框不受影响
    expect(frameStealth(g, 1, 0)).toBeNull();
    for (let i = 0; i < 3000 && g.phase !== 'roundEnd' && g.phase !== 'gameEnd'; i++) {
      if (g.phase === 'turn') g.act(g.turn, move(g, g.turn));
      else for (const s of g.waitingSeats()) g.act(s, move(g, s));
    }
    expect([0, 1, 2, 3].map((v) => frameStealth(g, 0, v))).toEqual([null, null, null, null]);
  });

  it('变的那一下放动画（重画时接着播），播完只留 momo-hide；亮出来时慢慢回来', () => {
    const { g, move } = setUp(0, true);
    const f = new MomoFrames(fakeRoot);
    expect(f.attrs(g, 0, 1)).toEqual({ cls: '', css: '' });
    g.act(0, move(g, 0));
    const now = Date.now();
    const at = (ms: number) => {
      const real = Date.now;
      Date.now = () => now + ms;
      try {
        return f.attrs(g, 0, 1);
      } finally {
        Date.now = real;
      }
    };
    expect(at(0)).toEqual({ cls: ' momo-hide mf-out', css: '' });
    expect(at(500)).toEqual({ cls: ' momo-hide mf-out', css: ';animation-delay:-500ms' });
    expect(at(2000)).toEqual({ cls: ' momo-hide', css: '' });
    for (let i = 0; i < 3000 && g.phase !== 'roundEnd' && g.phase !== 'gameEnd'; i++) {
      if (g.phase === 'turn') g.act(g.turn, move(g, g.turn));
      else for (const s of g.waitingSeats()) g.act(s, move(g, s));
    }
    expect(at(3000).cls).toBe(' mf-back-hide');
    expect(at(5000)).toEqual({ cls: '', css: '' });
  });
});
