import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/abilities/characters';
import { SAKI, bloomGap, sakiKanAhead, sakiKanComing, sakiKanKinds, sakiKanOk, sakiKanTiles, sakiLine, sakiMood, sakiRinshan, sakiSeesThrough, sakiSenseSeenBy, sakiStrong, sakiZero } from '../src/abilities/saki';
import type { Ability } from '../src/abilities/types';
import { chooseAction } from '../src/ai/ai';
import { Game } from '../src/engine/game';
import { Rng } from '../src/engine/rng';
import { shanten } from '../src/engine/shanten';
import { type TileId, kindOf, parseKinds, parseTiles, toCounts } from '../src/engine/tiles';

const byId = (id: string) => CHARACTERS.find((c) => c.id === id)!;

function play(seed: number, ids: string[], hook: (g: Game, me: number) => void) {
  const seats = ids.map(byId);
  const g = new Game({ seed, players: seats.map((c) => ({ name: c.id, ability: c.ability })) });
  const me = ids.indexOf('saki');
  hook(g, me);
  let steps = 0;
  while (g.phase !== 'gameEnd' && ++steps < 20000) {
    if (g.phase === 'roundEnd') {
      g.nextRound();
      continue;
    }
    const s = g.waitingSeats()[0];
    g.act(s, chooseAction(g, s, seats[s].ai));
  }
  return g;
}

describe('宫永咲', () => {
  it('岭上牌配牌时定好，之后不变：谁开杠，摸到的都是她一开始看见的那一张', () => {
    let kans = 0;
    let rounds = 0;
    for (let seed = 1; seed <= 12; seed++) {
      play(seed, ['saki', 'nodoka', 'mihoko', 'hisa'], (g, me) => {
        // 这一局她看见的岭上牌，按摸的顺序
        let line: number[] = [];
        const start = () => {
          line = sakiRinshan(g, me);
          rounds++;
          // 四张都看得见（没人封她、削弱她）
          expect(line).toEqual(g.wall.rinshan);
          expect(line.length).toBe(4);
        };
        start();
        g.onEvent((e) => {
          if (e.type === 'roundStart') return start();
          if (e.type === 'draw' && g.rinshanDraw) {
            kans++;
            expect(g.players[e.seat].drawn).toBe(line.shift());
          }
          // 剩下的岭上牌一直是原来那几张、原来的顺序
          expect(g.wall.rinshan).toEqual(line);
        });
      });
    }
    expect(rounds).toBeGreaterThan(40);
    expect(kans).toBeGreaterThan(10);
  }, 120000);

  it('电脑的咲朝着岭上做牌：岭上开花不少，杠完和了的那一张就是岭上那张', () => {
    let kans = 0;
    let rinshanWins = 0;
    let wins = 0;
    for (let seed = 1; seed <= 12; seed++) {
      play(seed, ['saki', 'nodoka', 'mihoko', 'hisa'], (g, me) => {
        g.onEvent((e) => {
          if (e.type === 'call' && e.seat === me && e.call.includes('杠')) kans++;
          if (e.type === 'roundEnd') {
            for (const w of e.result.wins) {
              if (w.seat !== me) continue;
              wins++;
              if (w.result.yaku.some((y) => y.name === '岭上开花')) rinshanWins++;
            }
          }
        });
      });
    }
    console.log({ kans, wins, rinshanWins });
    expect(kans).toBeGreaterThan(10);
    expect(rinshanWins).toBeGreaterThan(3);
    expect(rinshanWins).toBeGreaterThan(wins * 0.1);
  }, 120000);

  it('杠材：成刻之前不显示；成刻以后悄悄落在她的路上（别人鸣牌也跟着她走）；感觉到时离她 1–2 次摸牌，之后锁死不动', () => {
    let hiddenChecks = 0;
    let hiddenOnPath = 0;
    let sensed = 0;
    let senseNear = 0;
    let reached = 0;
    let reachedSensed = 0;
    for (let seed = 1; seed <= 24; seed++) {
      play(seed, ['saki', 'nodoka', 'mihoko', 'hisa'], (g, me) => {
        // 看得见的第四张：它在牌山里从头数第几张（摸走的也算），感觉到以后不该变
        const where = new Map<TileId, number>();
        // 这一局安排给她的、感觉到的
        const planned = new Set<TileId>();
        const felt = new Set<TileId>();
        // 刚感觉到、还没量过离她多远的（等下一次有人打牌时量：那一刻谁接着摸是定的）
        let fresh: TileId[] = [];
        g.onEvent((e) => {
          if (e.type === 'roundStart') {
            where.clear();
            planned.clear();
            felt.clear();
            fresh = [];
          }
          if (e.type === 'roundEnd') return;
          const w = g.wall;
          const seen = sakiKanTiles(g, me);
          const coming = sakiKanComing(g, me);
          for (const t of coming) planned.add(t);
          for (const t of seen) {
            // 看得见的是她的杠材（手里成刻或者碰了），安排给她的
            expect(coming.has(t)).toBe(true);
            expect(sakiKanKinds(g, me)).toContain(kindOf(t));
            const at = w.frontDrawn + w.live.indexOf(t);
            if (!where.has(t)) {
              where.set(t, at);
              felt.add(t);
              fresh.push(t);
              sensed++;
            }
            expect(at).toBe(where.get(t));
          }
          // 没成刻的牌不显示
          for (const t of w.live) if (!where.has(t)) expect(seen.has(t)).toBe(false);
          if (e.type === 'discard') {
            // 刚感觉到的：照现在的牌序，她再摸一两次就摸到
            for (const t of fresh) {
              const at = w.live.indexOf(t);
              if (at < 0) continue;
              let n = 0;
              for (let j = 0; j <= at; j++) if ((e.seat + 1 + j) % 4 === me) n++;
              if ((e.seat + 1 + at) % 4 === me && n >= 1 && n <= SAKI.senseLead[1]) senseNear++;
            }
            fresh = [];
            // 还没感觉到的：一直在她的路上
            for (const t of coming) {
              if (seen.has(t)) continue;
              hiddenChecks++;
              if ((e.seat + 1 + w.live.indexOf(t)) % 4 === me) hiddenOnPath++;
            }
          }
          if (e.type === 'draw' && e.seat === me && !g.rinshanDraw && planned.has(g.players[me].drawn!)) {
            reached++;
            if (felt.has(g.players[me].drawn!)) reachedSensed++;
          }
        });
      });
    }
    console.log({ hiddenChecks, hiddenOnPath, sensed, senseNear, reached, reachedSensed });
    expect(sensed).toBeGreaterThan(40);
    expect(hiddenChecks).toBeGreaterThan(400);
    // 没感觉到的杠材别人鸣牌也错不开（刚好被别人锁着、挪不了的除外）
    expect(hiddenOnPath).toBeGreaterThan(hiddenChecks * 0.97);
    // 感觉到的那一刻离她 1–2 次摸牌
    expect(senseNear).toBeGreaterThan(sensed * 0.9);
    // 一半的杠材能提前感觉到；感觉到的锁死了、鸣牌会错开一些，所以她摸到的里面略少于一半是提前感觉到的
    expect(reached).toBeGreaterThan(80);
    expect(reachedSensed / reached).toBeGreaterThan(0.25);
    expect(reachedSensed / reached).toBeLessThan(0.65);
  }, 120000);

  it('控牌山被压住时：杠材不安排、不跟着她走（第四张在自然的位置上），碰巧走到她路上、离得近了照样感觉得到', () => {
    // 一直压着别人控牌山的能力（淡的高维领域那样）
    const quell: Ability = { id: 'quell-test', name: '压住', description: '', quells: () => true };
    const ids = ['saki', 'nodoka', 'mihoko', 'hisa'];
    let held = 0;
    let coming = 0;
    let sensed = 0;
    let near = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const seats = ids.map(byId);
      const g = new Game({ seed, players: seats.map((c, i) => ({ name: c.id, ability: i === 2 ? quell : c.ability })) });
      const me = 0;
      const felt = new Set<TileId>();
      // 刚感觉到、还没量过离她多远的（等下一次有人打牌时量：那一刻谁接着摸是定的）
      let fresh: TileId[] = [];
      g.onEvent((e) => {
        if (e.type === 'roundStart') {
          felt.clear();
          fresh = [];
        }
        if (e.type === 'roundEnd') return;
        const w = g.wall;
        for (const t of w.live) if (w.locked.ownersOf(t).some((o) => o.startsWith('saki-hold'))) held++;
        const all = sakiKanComing(g, me);
        coming += all.size;
        for (const t of sakiKanTiles(g, me)) {
          expect(all.has(t)).toBe(true);
          if (felt.has(t)) continue;
          felt.add(t);
          fresh.push(t);
          sensed++;
        }
        if (e.type === 'discard') {
          // 感觉到的：照现在的牌序是她摸，再摸一两次就到
          for (const t of fresh) {
            const at = w.live.indexOf(t);
            let n = 0;
            for (let j = 0; j <= at; j++) if ((e.seat + 1 + j) % 4 === me) n++;
            if (at >= 0 && (e.seat + 1 + at) % 4 === me && n >= 1 && n <= SAKI.senseLead[1]) near++;
          }
          fresh = [];
        }
      });
      let steps = 0;
      while (g.phase !== 'gameEnd' && ++steps < 20000) {
        if (g.phase === 'roundEnd') {
          g.nextRound();
          continue;
        }
        const s = g.waitingSeats()[0];
        g.act(s, chooseAction(g, s, seats[s].ai));
      }
    }
    console.log({ held, coming, sensed, near });
    // 一张也没安排（没有她那把悄悄的锁），可是成了刻子的第四张还记着
    expect(held).toBe(0);
    expect(coming).toBeGreaterThan(100);
    expect(sensed).toBeGreaterThan(3);
    expect(near).toBeGreaterThan(sensed * 0.8);
  }, 120000);

  it('感觉到的杠材：只有她自己和能力起作用的末原恭子看得见', () => {
    const ids = ['saki', 'kyouko', 'nodoka', 'mihoko'];
    const g = new Game({ seed: 1, players: ids.map(byId).map((c) => ({ name: c.id, ability: c.ability })) });
    expect(sakiSenseSeenBy(g, 0, 0)).toBe(true);
    expect(sakiSenseSeenBy(g, 0, 1)).toBe(true);
    expect(sakiSenseSeenBy(g, 0, 2)).toBe(false);
    expect(sakiSenseSeenBy(g, 0, 3)).toBe(false);
  });

  it('末原恭子：咲感觉到的杠材还在咲的路上时，鸣一手不退向听的牌把它错开；退向听的不鸣', () => {
    let chances = 0;
    let keepable = 0;
    let dodged = 0;
    let retreat = 0;
    let stolen = 0;
    for (let seed = 1; seed <= 16; seed++) {
      const seats = new Rng(seed).shuffle(['saki', 'kyouko', 'nodoka', 'hisa']).map(byId);
      const g = new Game({ seed, format: 'south', players: seats.map((c) => ({ name: c.id, ability: c.ability })) });
      const me = seats.findIndex((c) => c.id === 'saki');
      const ky = seats.findIndex((c) => c.id === 'kyouko');
      const felt = new Set<TileId>();
      g.onEvent((e) => {
        if (e.type === 'roundStart') felt.clear();
        for (const t of sakiKanTiles(g, me)) felt.add(t);
        if (e.type === 'draw' && e.seat !== me && !g.rinshanDraw && felt.has(g.players[e.seat].drawn!)) stolen++;
      });
      let steps = 0;
      while (g.phase !== 'gameEnd' && ++steps < 20000) {
        if (g.phase === 'roundEnd') {
          g.nextRound();
          continue;
        }
        const s = g.waitingSeats()[0];
        const style = s === ky ? { ...seats[s].ai, mistakeRate: 0 } : seats[s].ai;
        if (s === ky && g.phase === 'calls' && g.callKind === 'discard' && sakiKanAhead(g, me).length > 0) {
          const p = g.players[s];
          const cur = shanten(toCounts(p.hand), p.melds.length);
          const after = (a: { tiles: TileId[] }) => {
            const c = toCounts(p.hand);
            for (const t of a.tiles) c[kindOf(t)]--;
            return shanten(c, p.melds.length + 1);
          };
          const calls = g.legalActions(s).filter((a) => a.type === 'pon' || a.type === 'chi');
          if (calls.length) {
            chances++;
            const keep = calls.some((a) => (a.type === 'pon' || a.type === 'chi') && after(a) <= cur);
            if (keep) keepable++;
            const a = chooseAction(g, s, style);
            if (a.type === 'pon' || a.type === 'chi') {
              if (keep) dodged++;
              if (after(a) > cur) retreat++;
            }
            g.act(s, a);
            continue;
          }
        }
        g.act(s, chooseAction(g, s, style));
      }
    }
    console.log({ chances, keepable, dodged, retreat, stolen });
    expect(keepable).toBeGreaterThan(10);
    expect(dodged).toBeGreaterThan(keepable * 0.9);
    expect(retreat).toBe(0);
    expect(stolen).toBeGreaterThan(0);
  }, 180000);

  it('配牌偏对子：没人动她配牌时，配牌至少 2 个对子', () => {
    let deals = 0;
    let paired = 0;
    for (let seed = 1; seed <= 10; seed++) {
      play(seed, ['saki', 'nodoka', 'mihoko', 'hisa'], (g, me) => {
        const check = () => {
          const c = toCounts(g.players[me].hand.filter((t) => t !== g.players[me].drawn));
          deals++;
          if (c.filter((x) => x >= 2).length >= SAKI.dealPairs) paired++;
        };
        check();
        g.onEvent((e) => {
          if (e.type === 'roundStart') check();
        });
      });
    }
    expect(deals).toBeGreaterThan(30);
    expect(paired).toBeGreaterThan(deals * 0.9);
  }, 60000);

  it('配牌偶尔带现成的刻子：比自然发牌（约 9%）多，但不是每局都有；第四张开局就悄悄安排进牌山（连杠局里第二个刻子的第四张在岭上第一张）', () => {
    let deals = 0;
    let one = 0;
    let two = 0;
    let trips = 0;
    let shown = 0;
    for (let seed = 1; seed <= 45; seed++) {
      play(seed, ['saki', 'nodoka', 'mihoko', 'hisa'], (g, me) => {
        // 第一局在挂上来之前已经开打了，从第二局看起
        let fresh = false;
        g.onEvent((e) => {
          if (e.type === 'roundStart') fresh = true;
          // 开局第一次摸牌时看：这时配牌发完了，开局的杠材也落位了
          if (e.type !== 'draw' || !fresh) return;
          fresh = false;
          const p = g.players[me];
          const c = toCounts(p.hand.filter((t) => t !== p.drawn));
          const kinds = c.flatMap((x, k) => (x >= 3 ? [k] : []));
          deals++;
          if (kinds.length >= 1) one++;
          if (kinds.length >= 2) two++;
          const seen = [...sakiKanComing(g, me)].map(kindOf);
          // 进了岭上的第四张：只会是连杠局的第一张岭上牌，而且另外还有一个刻子留在牌山里
          const inRinshan = kinds.filter((k) => g.wall.rinshan.some((t) => kindOf(t) === k));
          expect(inRinshan.length).toBeLessThanOrEqual(Math.max(0, kinds.length - 1));
          for (const k of inRinshan) expect(kindOf(g.wall.rinshan[0])).toBe(k);
          for (const k of kinds) {
            if (inRinshan.includes(k)) continue;
            trips++;
            if (seen.includes(k)) shown++;
          }
        });
      });
    }
    console.log({ deals, one, two, trips, shown });
    expect(deals).toBeGreaterThan(150);
    expect(one / deals).toBeGreaterThan(0.15);
    expect(one / deals).toBeLessThan(0.4);
    expect(two / deals).toBeLessThan(0.1);
    // 第四张被别人抓进配牌、翻成宝牌指示牌的时候安排不了，其余的开局就安排好
    expect(shown).toBeGreaterThan(trips * 0.7);
  }, 180000);

  it('岭上牌的分工：第一张多半贴着配牌；她对子的同种牌只在连杠局（配牌有现成刻子）排在第一张', () => {
    let deals = 0;
    let firstNear = 0;
    let chains = 0;
    let junk3 = 0;
    for (let seed = 1; seed <= 45; seed++) {
      play(seed, ['saki', 'nodoka', 'mihoko', 'hisa'], (g, me) => {
        let fresh = false;
        g.onEvent((e) => {
          if (e.type === 'roundStart') fresh = true;
          if (e.type !== 'draw' || !fresh) return;
          fresh = false;
          const p = g.players[me];
          const c = toCounts(p.hand.filter((t) => t !== p.drawn));
          const line = sakiLine(g, me);
          expect(line).toHaveLength(4);
          deals++;
          const has = (k: number, d: number) => k < 27 && (k % 9) + d >= 0 && (k % 9) + d <= 8 && c[k + d] > 0;
          const near = (k: number) => c[k] === 1 || (c[k] === 0 && ((has(k, -1) && has(k, 1)) || (has(k, -2) && has(k, -1)) || (has(k, 1) && has(k, 2))));
          line.forEach((k, i) => {
            if (c[k] < 2) return;
            // 对子、刻子的同种牌：只在第一张，而且配牌里另有一个现成的刻子
            expect(i).toBe(0);
            expect(c.some((x, j) => x >= 3 && j !== k)).toBe(true);
            chains++;
          });
          if (near(line[0]) || c[line[0]] >= 2) firstNear++;
          junk3 += line.slice(0, 3).filter((k) => c[k] < 2 && !near(k)).length;
        });
      });
    }
    console.log({ deals, firstNear, chains, junk3 });
    expect(deals).toBeGreaterThan(150);
    expect(firstNear).toBeGreaterThan(deals * 0.75);
    expect(chains).toBeGreaterThan(0);
    expect(chains).toBeLessThan(deals * 0.3);
    // 前三张里废牌平均不到一张
    expect(junk3).toBeLessThan(deals);
  }, 180000);

  it(`第四张落在哪：配牌就有的刻子在这一局第 ${SAKI.kanDeal[0]}–${SAKI.kanDeal[1]} 次摸牌，后来成的在之后第 ${SAKI.kanDraw[0]}–${SAKI.kanDraw[1]} 次摸牌`, () => {
    const dealt = { n: 0, ok: 0 };
    const later = { n: 0, ok: 0 };
    for (let seed = 1; seed <= 30; seed++) {
      play(seed, ['saki', 'nodoka', 'mihoko', 'hisa'], (g, me) => {
        let fresh = false;
        const known = new Set<number>();
        const measure = (first: number, bonus: number, bucket: { n: number; ok: number }, [lo, hi]: number[]) => {
          for (const t of sakiKanComing(g, me)) {
            if (known.has(t)) continue;
            known.add(t);
            if (sakiMood(g, me) !== 'even') continue;
            const d = (g.wall.live.indexOf(t) - first) / 4 + 1 + bonus;
            bucket.n++;
            if (Number.isInteger(d) && d >= lo && d <= hi) bucket.ok++;
          }
        };
        g.onEvent((e) => {
          if (e.type === 'roundStart') {
            fresh = true;
            known.clear();
          }
          // 开局：庄家摸完第一张时量。她下一次摸的是 live 的第 (座位 − 庄家 − 1) 张；她坐庄的话这一张已经是她第 1 次摸牌
          if (e.type === 'draw' && fresh) {
            fresh = false;
            measure((me - g.dealer + 3) % 4, me === g.dealer ? 1 : 0, dealt, SAKI.kanDeal);
          }
          // 摸成、碰成以后打牌时量：她下一次摸的是 live[3]
          if (e.type === 'discard' && e.seat === me) measure(3, 0, later, SAKI.kanDraw);
        });
      });
    }
    console.log({ dealt, later });
    expect(dealt.n).toBeGreaterThan(10);
    expect(later.n).toBeGreaterThan(30);
    // 牌山快摸完、位置被别人锁着、本来就在更近的地方时落不进范围，其余的都在范围里
    expect(dealt.ok).toBeGreaterThan(dealt.n * 0.8);
    expect(later.ok).toBeGreaterThan(later.n * 0.7);
  }, 120000);

  it('加强版：对局设置里选了才是（PlayerConfig.startForm），整场下来对子长成刻子比标准版多', () => {
    const run = (strong: boolean) => {
      let grown = 0;
      let draws = 0;
      for (let seed = 1; seed <= 16; seed++) {
        const ids = ['saki', 'nodoka', 'mihoko', 'hisa'];
        const seats = ids.map(byId);
        const g = new Game({ seed, players: seats.map((c, i) => ({ name: c.id, ability: c.ability, startForm: strong && i === 0 })) });
        expect(sakiStrong(g, 0)).toBe(strong);
        expect(sakiStrong(g, 1)).toBe(false);
        expect(g.abilities[0]!.insight!(g, 0).some((x) => x.includes('加强版'))).toBe(strong);
        g.onEvent((e) => {
          if (e.type !== 'draw' || e.seat !== 0 || g.rinshanDraw) return;
          const p = g.players[0];
          if (p.riichi) return;
          const c = toCounts(p.hand.filter((t) => t !== p.drawn));
          if (!c.some((x) => x === 2)) return;
          draws++;
          if (c[kindOf(p.drawn!)] === 2) grown++;
        });
        let steps = 0;
        while (g.phase !== 'gameEnd' && ++steps < 20000) {
          if (g.phase === 'roundEnd') {
            g.nextRound();
            continue;
          }
          const s = g.waitingSeats()[0];
          g.act(s, chooseAction(g, s, seats[s].ai));
        }
      }
      return grown / draws;
    };
    const normal = run(false);
    const strong = run(true);
    console.log({ normal, strong });
    // 标准版调到 5 费的强度以后两档离得近了一点（16 场下来 0.223 对 0.256，原来两档是 1.15 倍以上）
    expect(strong).toBeGreaterThan(normal * 1.1);
  }, 120000);

  it('天意：离正负零（30000）远了发力，领先太多收手', () => {
    const g = new Game({ seed: 1, players: [byId('saki'), byId('nodoka'), byId('mihoko'), byId('hisa')].map((c) => ({ name: c.id, ability: c.ability })) });
    g.players[0].score = 30000;
    expect(sakiMood(g, 0)).toBe('even');
    g.players[0].score = SAKI.target - SAKI.pushBelow;
    expect(sakiMood(g, 0)).toBe('push');
    g.players[0].score = SAKI.target + SAKI.calmAbove;
    expect(sakiMood(g, 0)).toBe('calm');
  });

  it('天意：正负零按起始点数换算（50000 点起 60000，100000 点起和团体赛 120000），发力线、收手线等比放大', () => {
    expect(sakiZero(25000)).toEqual({ target: 30000, band: 500, pushBelow: 8000, calmAbove: 8000 });
    expect(sakiZero(50000)).toEqual({ target: 60000, band: 1000, pushBelow: 16000, calmAbove: 16000 });
    expect(sakiZero(100000)).toEqual({ target: 120000, band: 2000, pushBelow: 32000, calmAbove: 32000 });
    const seats = () => [byId('saki'), byId('nodoka'), byId('mihoko'), byId('hisa')].map((c) => ({ name: c.id, ability: c.ability }));
    // 50000 点起：开局 50000 在正负零 60000 附近，不再是领先太多
    const g = new Game({ seed: 1, startScore: 50000, players: seats() });
    expect(g.players[0].score).toBe(50000);
    expect(sakiMood(g, 0)).toBe('even');
    g.players[0].score = 44000;
    expect(sakiMood(g, 0)).toBe('push');
    g.players[0].score = 76000;
    expect(sakiMood(g, 0)).toBe('calm');
    // 团体赛：每队 100000 点起，带着队伍现在的点数上场
    const team = (score: number) => new Game({ seed: 1, format: 'team', startScore: 100000, scores: [score, 100000, 100000, 100000], players: seats() });
    expect(sakiMood(team(100000), 0)).toBe('even');
    expect(sakiMood(team(88000), 0)).toBe('push');
    expect(sakiMood(team(151900), 0)).toBe('even');
    expect(sakiMood(team(152000), 0)).toBe('calm');
  });

  it('电脑的咲看着岭上牌决定杠不杠：杠完正好听岭上那张才杠，废牌就留着', () => {
    const g = new Game({ seed: 3, players: [byId('saki'), byId('nodoka'), byId('mihoko'), byId('hisa')].map((c) => ({ name: c.id, ability: c.ability })) });
    const see = sakiSeesThrough(g, 0);
    for (const t of g.wall.rinshan) expect(see.has(t)).toBe(true);
    // 把第一张岭上牌摆成 k（测试里直接摆，照她看见的锁上）
    const setFirst = (k: number) => {
      const w = g.wall;
      const j = w.live.findIndex((t) => kindOf(t) === k && !w.locked.has(t));
      const old = w.rinshan[0];
      [w.rinshan[0], w.live[j]] = [w.live[j], old];
      w.locked.delete(old, 'saki-0');
      w.locked.add(w.rinshan[0], 'saki-0');
      expect(sakiLine(g, 0)[0]).toBe(k);
    };
    // 杠完的手牌 123m 456p 78s 白白，听 6s、9s
    const ready = toCounts(parseKinds('123m456p78s55z').map((k) => k * 4));
    // 岭上是 9s：杠了就是岭上开花
    setFirst(parseKinds('9s')[0]);
    expect(bloomGap(ready.slice(), 1, sakiLine(g, 0))).toBe(0);
    expect(sakiKanOk(g, 0, ready, 1)).toBe(true);
    // 岭上是废牌中：只差一张就能改成听它（单骑），先留着杠
    setFirst(33);
    expect(sakiKanOk(g, 0, ready, 1)).toBe(false);
    // 杠完离听牌还远，岭上的中也用不上：不杠
    const far = toCounts(parseKinds('19m19p19s1234z').map((k) => k * 4));
    expect(sakiKanOk(g, 0, far, 1)).toBe(false);
    // 单骑岭上那张：手里留一张中，杠了就和
    const tanki = toCounts(parseKinds('123m456p789s7z').map((k) => k * 4));
    expect(sakiKanOk(g, 0, tanki, 1)).toBe(true);
    // 再杠：岭上那张是手里暗刻的第四张，下一张岭上牌正好和了
    const w = g.wall;
    const second = kindOf(w.rinshan[1]);
    const chain = toCounts(parseKinds('123m456p').map((k) => k * 4));
    chain[33] = 3;
    chain[second] += 1;
    if (second !== 33 && chain[second] === 1) {
      expect(bloomGap(chain.slice(), 1, sakiLine(g, 0))).toBe(0);
      expect(sakiKanOk(g, 0, chain, 1)).toBe(true);
    }
  });

  it('对子多的配牌：摸到成刻的牌不打，往一般型做、留着杠材（七对子开不了杠）', () => {
    const g = new Game({ seed: 1, players: [byId('saki'), byId('nodoka'), byId('mihoko'), byId('hisa')].map((c) => ({ name: c.id, ability: c.ability })) });
    const p = g.players[0];
    // 4477m 22s 33s 南南 加摸来的三索成刻：七对子、一般型都是一向听，按七对子的进张会打三索
    p.hand = parseTiles('13m4477m22333s22z3z');
    p.drawn = p.hand.filter((t) => kindOf(t) === parseKinds('3s')[0])[2];
    const steady = { mistakeRate: 0 };
    const saki = chooseAction(g, 0, { ...byId('saki').ai, ...steady });
    expect(saki.type).toBe('discard');
    if (saki.type === 'discard') expect(kindOf(saki.tile)).not.toBe(parseKinds('3s')[0]);
    // 没有杠的能力的人照七对子的进张打（通用电脑不变）
    const plain = chooseAction(g, 0, { ...byId('izumi').ai, ...steady });
    expect(plain.type === 'discard' && kindOf(plain.tile)).toBe(parseKinds('3s')[0]);
  });

  it('整场下来：门清没立直时摸到成刻的牌，很少当场打掉', () => {
    let drawn = 0;
    let broke = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const seats = ['saki', 'nodoka', 'mihoko', 'hisa'].map(byId);
      const g = new Game({ seed, format: 'south', players: seats.map((c) => ({ name: c.id, ability: c.ability })) });
      let steps = 0;
      while (g.phase !== 'gameEnd' && ++steps < 20000) {
        if (g.phase === 'roundEnd') {
          g.nextRound();
          continue;
        }
        const s = g.waitingSeats()[0];
        const a = chooseAction(g, s, seats[s].ai);
        const p = g.players[0];
        if (s === 0 && g.phase === 'turn' && a.type === 'discard' && p.drawn !== null && !p.riichi && p.melds.length === 0 && toCounts(p.hand)[kindOf(p.drawn)] === 3) {
          drawn++;
          if (kindOf(a.tile) === kindOf(p.drawn)) broke++;
        }
        g.act(s, a);
      }
    }
    console.log({ drawn, broke });
    // 改之前按七对子的进张打，一成多当场打掉；现在只剩失误和一般型里确实该打的
    expect(drawn).toBeGreaterThan(60);
    expect(broke).toBeLessThan(drawn * 0.05);
  }, 120000);
});
