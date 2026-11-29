import type { Action, Game } from '../engine/game';
import { shanten } from '../engine/shanten';
import { Kind, TileId, kindOf, toCounts } from '../engine/tiles';
import { akoDistance } from './ako';
import { dangerKinds } from './hiroe';
import type { Ability, PreDealOption } from './types';

// 清水谷龙华（千里山）：队长，怜的搭档。两个技能不能在同一局里一起用：
// - 怜的膝枕（一场 pillowUses 次，不用和怜同队）：配完牌、庄家摸第一张之前用。枕神怜在后台把这一局提前打完，
//   一遍不行换个打法再来一遍，只找一样东西：龙华这一局和牌的打法（自摸、荣和都算）。龙华不挪牌山，牌山、别人的打法都是原样。
//   找到了：这一局照那条路线自动打完，不能取消；找不到：这一次也算用掉了，这一局自己照常打。
//   借了膝枕的那一局封印不了（unsealable）：末原恭子鸣牌打乱流向也打断不了，她的鸣牌早在演算里了
//   怎么找在 src/ai/pillow.ts，界面上的演出（灰白的终局画面、裂地、枝头挂牌）在 src/ui/pillowFx.ts
// - 无极天（一个半庄只能开 mugokuTimes 次，牌局中任何时候都可以开，开了维持 mugokuHands 局，连庄不算；和美穗子的右眼一个算法）：
//   感知别人的体温、心跳、呼吸——看得出每家听没听牌；手里打出去会放铳的牌标红（玩家操作时）；摸牌有 draw 的概率换成进张
// - 互斥：无极天开着的那几局不能借膝枕；这一局借了膝枕（找没找到路线都算）就不能开无极天
// 电脑的龙华：
// - 膝枕：和玩家同一套。借了膝枕，开局枕神怜在后台演算（界面上一小段一小段地算，最多 2.5 秒，头像上写「膝枕演算中」；
//   团体赛、个人赛后台的别桌也是一小段一小段地算完再往下打：PillowPending；
//   都没有的时候（测试、脚本）在她第一次要做决定时一口气算完，次数少一点：PILLOW_AI），
//   找到和牌的路线就照着打，找不到这一局照平常打。别人的打法当成电脑的打法算：和玩家同桌时，玩家打法不一样
//   把路线打乱了（摸牌顺序变了），剩下的照「看得见自己之后摸的牌」的打法打完。
//   剩下的次数够把（留给无极天的最后几局以外的）局都用上就每局用，不然坐庄、或者落后第一 behind 点以上时用
// - 无极天：和美穗子一样，留到最后 mugokuHands 局一开局就开；之前有人立直、她又落后时提前开。
//   开着的时候看得出哪张会放铳：不放铳的牌照样往前打，有人立直、听牌也不弃和拆手牌（src/ai/ai.ts 的 mugokuRead）
export const RYUUKA = {
  pillowUses: 4, // 一场能借几次膝枕（找不到路线也算一次）
  mugokuTimes: 1, // 一个半庄能开几次无极天
  mugokuHands: 3, // 开了以后维持几局（连庄不算）
  draw: 0.3,
  behind: 8000,
};

// 膝枕找到的路线里的一步：只记她动手的那几步（打牌、暗杠、加杠、吃碰杠、和牌），别人打牌她不要的不记
export interface PillowStep {
  kind: 'turn' | 'call'; // turn 轮到她；call 别人打的牌她鸣（或者荣和）
  tile: TileId | null; // turn：刚摸到的牌（鸣牌以后没摸牌是 null）；call：别人打的那张（抢杠是加杠的那张）
  from?: number; // call：谁打的
  held: string; // 当时的手牌（不算刚摸的那张）。对不上就是路线乱了
  act: Action;
}

interface RyuukaGameState {
  pillow?: number; // 膝枕用过几次
  mugokuUsed?: number; // 无极天开过几次
  mugokuAt?: number; // 最近一次开无极天的那一局是第几局（slotOf：东 1 局是 0，连庄不加）
}
interface RyuukaState {
  pillow?: boolean; // 这一局借了膝枕（找没找到路线都算）
  route?: PillowStep[]; // 找到的路线：照着打
  oracle?: boolean; // 照「看得见自己之后摸的牌」的打法打（路线被打乱以后）
  seek?: boolean; // 电脑的龙华借了膝枕，还没演算（演算完了交路线：ryuukaSetRoute）
  none?: boolean; // 演算完了，没找到和牌的打法：这一局自己打
}

// 第几局：东 1 局 0、东 2 局 1……南 1 局 4。连庄、流局重打的本场不加
const slotOf = (g: Game) => g.roundWind * 4 + g.roundNumber;

const gameStateOf = (g: Game, seat: number) => g.abilityGameState[seat] as RyuukaGameState;
const stateOf = (g: Game, seat: number) => g.abilityState[seat] as RyuukaState;
const isRyuuka = (g: Game, seat: number) => g.active(seat)?.id === 'ryuuka';

export const ryuukaPillowLeft = (g: Game, seat: number): number => Math.max(0, RYUUKA.pillowUses - (gameStateOf(g, seat).pillow ?? 0));
export const ryuukaMugokuLeft = (g: Game, seat: number): number => Math.max(0, RYUUKA.mugokuTimes - (gameStateOf(g, seat).mugokuUsed ?? 0));

// 无极天还开着的话，算上这一局还剩几局（连庄不算）；没开是 0
export function ryuukaMugokuHands(g: Game, seat: number): number {
  const at = gameStateOf(g, seat).mugokuAt;
  if (at === undefined) return 0;
  return Math.max(0, RYUUKA.mugokuHands - (slotOf(g) - at));
}

// 这一局借着怜的膝枕（找没找到路线都算）
export function ryuukaPillow(g: Game, seat: number): boolean {
  return isRyuuka(g, seat) && !!stateOf(g, seat).pillow;
}

// 这一局在无极天里
export function ryuukaMugoku(g: Game, seat: number): boolean {
  return isRyuuka(g, seat) && ryuukaMugokuHands(g, seat) > 0;
}

// 无极天感知到的：每家听没听牌（不看有没有役）。viewer 是龙华的座位：智叶藏着的听牌感知不到
export function ryuukaSensesTenpai(g: Game, target: number, viewer?: number): boolean {
  return akoDistance(g, target, viewer) === 0;
}

// 无极天标红的牌种：打出去会被别人荣和
export function ryuukaDanger(g: Game, seat: number): Set<Kind> {
  return dangerKinds(g, seat);
}

// ---------- 怜的膝枕 ----------

// 这一局能不能借膝枕：还有次数，而且不在无极天里
const canPillow = (g: Game, seat: number) => ryuukaPillowLeft(g, seat) > 0 && ryuukaMugokuHands(g, seat) === 0;

function usePillow(g: Game, seat: number): void {
  const gs = gameStateOf(g, seat);
  gs.pillow = (gs.pillow ?? 0) + 1;
  stateOf(g, seat).pillow = true;
}

// 膝枕找到的路线（界面在演算完以后交进来）。null：没找到，这一局自己打
export function ryuukaSetRoute(g: Game, seat: number, route: PillowStep[] | null): void {
  const st = stateOf(g, seat);
  if (!st.pillow) return;
  st.route = route ?? undefined;
  st.oracle = false;
  st.none = !route;
  st.seek = false;
}

// 电脑的龙华借了膝枕、还等着演算（界面在开局演算；没有界面时 chooseAction 第一次问她的时候演算）
export function ryuukaSeeking(g: Game, seat: number): boolean {
  const st = stateOf(g, seat);
  return isRyuuka(g, seat) && !!st.pillow && !!st.seek;
}

// 演算用的复制品：不再等演算（不然复制品里问到她时又会演算一遍）。别人看得到的东西（借了膝枕）不变
export function ryuukaSkipSeek(g: Game, seat: number): void {
  stateOf(g, seat).seek = false;
}

// 这一局照膝枕的路线打的那条路线（没有是 null）
export function ryuukaRoute(g: Game, seat: number): PillowStep[] | null {
  return (isRyuuka(g, seat) && stateOf(g, seat).route) || null;
}

// 这一局不用自己打：照路线打，或者照「看得见之后摸的牌」的打法打。界面上玩家的龙华这时被接管，不能取消
export function ryuukaGuided(g: Game, seat: number): 'route' | 'oracle' | null {
  if (!isRyuuka(g, seat)) return null;
  const st = stateOf(g, seat);
  return st.route ? 'route' : st.oracle ? 'oracle' : null;
}

// 路线被打乱了（照理不会：别人都是电脑，打法和演算时一样）：剩下的照「看得见之后摸的牌」的打法打完
export function ryuukaRouteLost(g: Game, seat: number): void {
  const st = stateOf(g, seat);
  if (!st.route) return;
  st.route = undefined;
  st.oracle = true;
  g.emit({ type: 'ability', seat, ability: 'ryuuka', text: '膝枕的路线乱了' });
}

// 路线上她已经走了几步：打过几张牌 + 几组副露（加杠是在碰上再走一步）
export function ryuukaRouteAt(g: Game, seat: number): number {
  const p = g.players[seat];
  return p.discards.length + p.melds.length + p.melds.filter((m) => m.type === 'kakan').length;
}

// 手牌（不算刚摸的那张）：路线上每一步都记着，用来对账
export function heldKey(g: Game, seat: number): string {
  const p = g.players[seat];
  const held = p.hand.slice();
  if (p.drawn !== null) held.splice(held.indexOf(p.drawn), 1);
  return held.sort((a, b) => a - b).join(',');
}

const sameAct = (a: Action, b: Action): boolean => {
  if (a.type !== b.type) return false;
  if (a.type === 'discard') return a.tile === (b as typeof a).tile && !!a.riichi === !!(b as typeof a).riichi;
  if (a.type === 'ankan') return a.kind === (b as typeof a).kind;
  if (a.type === 'kakan') return a.tile === (b as typeof a).tile;
  if (a.type === 'pon' || a.type === 'chi') return [...a.tiles].sort().join() === [...(b as typeof a).tiles].sort().join();
  return true;
};

// 照路线现在该做什么。轮到她时对不上（摸到的牌、手牌和演算时不一样）是 null：路线乱了。
// 别人打牌时：路线上要鸣（或者荣和）这一张就照做，不然过
export function ryuukaRouteStep(g: Game, seat: number): Action | null {
  const route = ryuukaRoute(g, seat);
  if (!route) return null;
  const legal = g.legalActions(seat);
  if (legal.length === 0) return null;
  const step = route[ryuukaRouteAt(g, seat)];
  const fits = (a: Action) => legal.some((x) => sameAct(x, a));
  if (g.phase === 'calls') {
    const chankan = g.callKind === 'chankan';
    const tile = chankan ? g.kakanInfo?.tile : g.lastDiscard?.tile;
    const from = chankan ? g.kakanInfo?.seat : g.lastDiscard?.seat;
    if (step && step.kind === 'call' && step.tile === tile && step.from === from && step.held === heldKey(g, seat) && fits(step.act)) return step.act;
    return legal.find((a) => a.type === 'pass') ?? null;
  }
  if (step && step.kind === 'turn' && step.tile === g.players[seat].drawn && step.held === heldKey(g, seat) && fits(step.act)) return step.act;
  return null;
}

// ---------- 无极天 ----------

const canMugoku = (g: Game, seat: number) =>
  ryuukaMugokuHands(g, seat) === 0 && ryuukaMugokuLeft(g, seat) > 0 && !stateOf(g, seat).pillow && (g.phase === 'turn' || g.phase === 'calls');

function openMugoku(g: Game, seat: number): void {
  const gs = gameStateOf(g, seat);
  gs.mugokuUsed = (gs.mugokuUsed ?? 0) + 1;
  gs.mugokuAt = slotOf(g);
  g.emit({ type: 'ability', seat, ability: 'ryuuka', text: '无极天' });
}

const isBehind = (g: Game, seat: number) => g.players.some((p) => p.seat !== seat && p.score > g.players[seat].score);

// 电脑：这一局借不借膝枕
function aiWantsPillow(g: Game, seat: number): boolean {
  if (!canPillow(g, seat)) return false;
  // 无极天留给最后几局：到了那几局、无极天还没开，这一局就留给它
  const keep = ryuukaMugokuLeft(g, seat) > 0 ? RYUUKA.mugokuHands : 0;
  if (keep && g.isLastRounds(keep)) return false;
  const last = g.format === 'one' ? 0 : g.fullHanchan ? 7 : 3;
  const slotsLeft = Math.max(1, last - keep - slotOf(g) + 1);
  if (ryuukaPillowLeft(g, seat) >= slotsLeft) return true;
  if (seat === g.dealer) return true;
  const top = Math.max(...g.players.filter((p) => p.seat !== seat).map((p) => p.score));
  return top - g.players[seat].score >= RYUUKA.behind;
}

const useful = (g: Game, seat: number) => {
  const p = g.players[seat];
  const counts = toCounts(p.hand);
  const sh = shanten(counts, p.melds.length);
  return (t: TileId) => {
    counts[kindOf(t)]++;
    const after = shanten(counts, p.melds.length);
    counts[kindOf(t)]--;
    return after < sh;
  };
};

// 还剩几局的说法：算上这一局还剩 n 局，最后一局另说
const leftText = (n: number) => (n === 1 ? '这是最后一局' : `算上这一局还剩 ${n} 局`);

export const ryuukaAbility: Ability = {
  id: 'ryuuka',
  name: '怜的膝枕·无极天',
  description: `怜的膝枕（一场 ${RYUUKA.pillowUses} 次，配牌后用）：枕神怜把这一局提前打完，找到和牌的打法就照着自动打完，不能取消，这一局谁也封印不了。无极天（一场 ${RYUUKA.mugokuTimes} 次，随时可开，维持 ${RYUUKA.mugokuHands} 局）：看得出谁听牌、哪张会放铳，摸牌更顺。两个不能在同一局里用。`,

  // 配牌后：借不借膝枕。无极天开着的那几局不能借（选项灰掉，不停下来问）
  postDeal(g, seat): PreDealOption[] {
    const left = ryuukaPillowLeft(g, seat);
    const mugoku = ryuukaMugokuHands(g, seat) > 0;
    return [
      {
        id: 'pillow',
        name: '怜的膝枕',
        desc: '枕神怜把这一局提前打完，找这一局和牌的打法。找到了就照着自动打完，不能取消；这一局不能再开无极天',
        enabled: canPillow(g, seat),
        picked: false,
        note: mugoku ? '无极天开着，不能一起用' : left > 0 ? `还剩 ${left} 次` : '用完了',
      },
    ];
  },

  setPostDeal(g, seat, picked) {
    if (!picked.includes('pillow') || !canPillow(g, seat)) return;
    usePillow(g, seat);
    g.emit({ type: 'ability', seat, ability: 'ryuuka', text: '怜的膝枕' });
  },

  // 电脑的龙华：这一局借不借膝枕在这里决定（玩家在配牌后选）。借了就等着演算
  onRoundStart(g, seat) {
    if (g.manual[seat] || !aiWantsPillow(g, seat)) return;
    usePillow(g, seat);
    stateOf(g, seat).seek = true;
    g.emit({ type: 'ability', seat, ability: 'ryuuka', text: '怜的膝枕' });
  },

  // 电脑的龙华：无极天留到最后几局一开局就开；之前有人立直、她又落后的话提前开
  beforeAnyDraw(g, seat) {
    if (g.manual[seat] || !canMugoku(g, seat)) return;
    const riichi = g.players.some((p) => p.seat !== seat && g.seesRiichi(p.seat, seat));
    const start = g.players[seat].discards.length === 0 && g.isLastRounds(RYUUKA.mugokuHands);
    if (start || (riichi && isBehind(g, seat))) openMugoku(g, seat);
  },

  // 无极天：摸牌容易是进张
  beforeDraw(g, seat, rinshan) {
    if (rinshan || !ryuukaMugoku(g, seat) || !g.rng.chance(RYUUKA.draw)) return;
    const good = useful(g, seat);
    if (!good(g.wall.live[0])) g.wall.bringToLive(0, good, g.rng);
  },

  // 借了膝枕的那一局封印不了：这一局枕神怜已经提前打完了，路上谁鸣牌、谁封印都算在里面。
  // 末原恭子鸣牌打乱流向也打断不了，照路线（电脑是照看得见的牌）一直打到这一局结束。
  // 只看「这一局借了膝枕」：演算的复制品和正式牌局在这一点上一样，两边才对得上
  unsealable(g, seat, round) {
    return round === g.round && !!stateOf(g, seat).pillow;
  },

  powered(g, seat) {
    return ryuukaMugokuHands(g, seat) > 0 || !!stateOf(g, seat).pillow;
  },

  skill(g, seat) {
    const st = stateOf(g, seat);
    const hands = ryuukaMugokuHands(g, seat);
    const pillow = `膝枕还剩 ${ryuukaPillowLeft(g, seat)} 次（配牌后用）`;
    if (hands) return { label: `无极天 · ${hands}`, note: `无极天：看得出谁听牌、哪张会放铳，摸牌更顺；${leftText(hands)}（连庄不算）。${pillow}`, enabled: false, active: true };
    if (st.pillow) {
      const note = st.route ? '膝枕接管中' : st.oracle ? '膝枕的路线乱了，照看得见的牌打完' : st.none ? '膝枕没找到和牌的打法，自己打' : '枕神怜正在演算';
      return { label: '无极天', note: `${note}，这一局不能开无极天`, enabled: false, active: !!st.route || !!st.oracle };
    }
    const left = ryuukaMugokuLeft(g, seat);
    const note = left > 0 ? `无极天一场只能开一次：开了维持 ${RYUUKA.mugokuHands} 局（连庄不算），看得出谁听牌、哪张会放铳，摸牌更顺。${pillow}` : `无极天这一场已经开过了。${pillow}`;
    return { label: '无极天', note, enabled: canMugoku(g, seat), active: false };
  },

  pressSkill(g, seat) {
    if (canMugoku(g, seat)) openMugoku(g, seat);
  },

  badge(g, seat) {
    const hands = ryuukaMugokuHands(g, seat);
    if (hands) return `无极天${hands}`;
    const st = stateOf(g, seat);
    return st.pillow ? (st.seek ? '膝枕演算中' : '膝枕') : null;
  },

  insight(g, seat) {
    const st = stateOf(g, seat);
    const hands = ryuukaMugokuHands(g, seat);
    return [
      st.pillow
        ? st.route || st.oracle
          ? '这一局借着怜的膝枕，照算好的路线打'
          : st.none
            ? '这一局借了怜的膝枕，没找到和牌的打法'
            : '这一局借着怜的膝枕'
        : `怜的膝枕还剩 ${ryuukaPillowLeft(g, seat)} 次`,
      hands
        ? `无极天开着：看得出谁听牌、哪张会放铳，摸牌更顺；${leftText(hands)}（连庄不算）`
        : ryuukaMugokuLeft(g, seat) > 0
          ? '无极天这一场还能开一次'
          : '无极天这一场已经开过了',
    ];
  },
};
