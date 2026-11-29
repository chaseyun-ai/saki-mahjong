import type { Game } from '../engine/game';
import { shanten } from '../engine/shanten';
import { Kind, RED_FIVES, TileId, isRed, kindOf, toCounts } from '../engine/tiles';
import { seatCost } from './costs';
import { PRIORITY, type Ability, type PreDealOption, type SkillButton } from './types';

// 姊带丰音（宫守）：六曜。六种技能，每一局只有一种起作用，不叠加（先起作用的那种占住这一局）。
// - 先负（被动）：平时默听。场上有人立直、她还没立直时发动：手牌进展加快；她追立以后，比她先立直的人摸到的都是她的铳牌
// - 先胜（主动）：前 10 巡摸牌更容易是进张；第 11 巡起摸牌变慢，还容易摸到别人的铳牌
// - 赤口（主动）：看得见三张赤宝牌在哪；她手里有赤宝牌时进张 +30%，别人手里有赤宝牌时那家进张 -30%
// - 友引（被动）：鸣了牌就发动，进张加快；听牌以后副露越多越容易自摸（一次 30%、两次 50%、三次 75%），四副露听单骑下一次摸牌必定自摸（和了要有役）。
//   四副露单骑的自摸不占六曜：这一局开着别的也照样送
// 先负、先胜、赤口、友引的加速只帮她进向听；听牌以后和了牌要自己摸（只有友引会送和了牌）
// - 大安（主动，一场一次）：这一局别人的能力影响不到她的摸牌
// - 佛灭（主动，一场一次）：这一局所有控场的能力（别人的配牌、摸牌规矩，封印，不许和牌，整理牌山）全部无效。玄的宝牌是作者钦定的，照样算
// 主动的四种在发牌前选，也可以在这一局里随时按（这一局还没有别的技能起作用时）。
// 电脑的丰音：大安、佛灭留到落后或者最后两局、桌上有强的控场能力时用；坐庄时一半的概率开先胜；手里有赤宝牌时开赤口
// 别的电脑：照常立直；只有浩子（看过资料）在她还没用别的技能（先负等着）时不轻易立直（见 ai.ts 的 toyoneLurks）
export const TOYONE = {
  senbuDraw: 0.7, // 先负发动后摸牌换成进张的概率
  senshoTurns: 10, // 先胜加速的巡数
  senshoDraw: 0.4, // 先胜前 10 巡换成进张的概率
  senshoDeal: 0.4, // 先胜第 11 巡起摸到别人铳牌的概率
  senshoSlow: 0.3, // 先胜第 11 巡起进张被换走的概率
  shakku: 0.3, // 赤口：进张加减的幅度
  tomobikiMelds: 1, // 友引：副露这么多次起发动，进张加快
  tomobikiDraw: 0.6, // 友引：摸牌换成进张的概率
  tomobikiTsumo: [0, 0.3, 0.5, 0.75, 1], // 友引：副露几次、听牌以后，每次摸牌自摸的概率（四副露单骑必定）
  behind: 8000, // 电脑：落后第一这么多就用大安、佛灭
  dealerSensho: 0.5, // 电脑：坐庄时开先胜的概率
};

export type RokuyouId = 'senbu' | 'sensho' | 'shakku' | 'tomobiki' | 'taian' | 'butsumetsu';

// tip：技能栏里鼠标移上去写的一句；wait：被动的两种在木札底下写的“等什么”
export const ROKUYOU: { id: RokuyouId; name: string; active: boolean; once: boolean; desc: string; tip: string; wait?: string }[] = [
  { id: 'senbu', name: '先负', active: false, once: false, desc: '保持默听；有人立直后手牌进展加快，追立以后先立直的人摸到她的铳牌', tip: '有人立直就自己发动：手牌加速，追立后先立直的人摸到你的铳牌', wait: '等立直' },
  { id: 'sensho', name: '先胜', active: true, once: false, desc: `前 ${TOYONE.senshoTurns} 巡进张更快；第 ${TOYONE.senshoTurns + 1} 巡起进张变慢，容易摸到别人的铳牌`, tip: `前 ${TOYONE.senshoTurns} 巡进张更快；之后变慢，容易摸到别人的铳牌` },
  { id: 'shakku', name: '赤口', active: true, once: false, desc: `看得见赤宝牌在哪；手里有赤宝牌进张 +${TOYONE.shakku * 100}%，别人手里有赤宝牌那家进张 -${TOYONE.shakku * 100}%`, tip: '看得见赤宝牌在哪；手里有的进张加快，别人有的变慢' },
  { id: 'tomobiki', name: '友引', active: false, once: false, desc: '鸣了牌进张加快；听牌后副露越多越容易自摸，四副露听单骑下一次摸牌必定自摸', tip: '鸣了牌就自己发动：进张加快，副露越多越容易自摸', wait: '等鸣牌' },
  { id: 'taian', name: '大安', active: true, once: true, desc: '这一局别人的能力影响不到她的摸牌（一场一次）', tip: '这一局别人的能力影响不到你的摸牌' },
  { id: 'butsumetsu', name: '佛灭', active: true, once: true, desc: '这一局所有控场的能力无效（一场一次）', tip: '这一局所有控场的能力无效' },
];

// 技能栏上六枚木札的先后：能按的、自己会发动的、一场一次的，各两枚
export const ROKUYOU_BAR: { label: string; ids: RokuyouId[] }[] = [
  { label: '随时可开', ids: ['sensho', 'shakku'] },
  { label: '自己发动', ids: ['senbu', 'tomobiki'] },
  { label: '一场一次', ids: ['taian', 'butsumetsu'] },
];

const nameOf = (id: RokuyouId) => ROKUYOU.find((r) => r.id === id)!.name;

interface ToyoneGameState {
  used?: RokuyouId[]; // 用过的一场一次的技能
  want?: RokuyouId | null; // 玩家发牌前选的
}
interface ToyoneState {
  mode?: RokuyouId; // 这一局起作用的那一种
  chase?: number[]; // 先负：她追立时已经立直的人
}

const gameStateOf = (g: Game, seat: number) => g.abilityGameState[seat] as ToyoneGameState;
const stateOf = (g: Game, seat: number) => g.abilityState[seat] as ToyoneState;

// 这一局起作用的六曜（没有、被封印是 null）
export function toyoneMode(g: Game, seat: number): RokuyouId | null {
  if (g.abilities[seat]?.id !== 'toyone') return null;
  const mode = stateOf(g, seat).mode ?? null;
  // 佛灭连封印也破了，不看封印
  if (mode === 'butsumetsu') return mode;
  return g.active(seat) ? mode : null;
}

// 桌上有别家的丰音、她还能用的被动先负在等着（这一局还没有技能起作用、没被封印）：seat 立直就会被她追上
export function toyoneLurks(g: Game, seat: number): boolean {
  return [0, 1, 2, 3].some((o) => o !== seat && g.abilities[o]?.id === 'toyone' && !!g.active(o) && !stateOf(g, o).mode && !g.players[o].riichi);
}

// 这一局还能不能开 id（没有别的技能起作用、一场一次的没用过）
export function toyoneCanUse(g: Game, seat: number, id: RokuyouId): boolean {
  const r = ROKUYOU.find((x) => x.id === id)!;
  if (!r.active || stateOf(g, seat).mode) return false;
  return !(r.once && (gameStateOf(g, seat).used ?? []).includes(id));
}

// announce：发动时出字（友引等到真把和了牌送到手里才出字）
function start(g: Game, seat: number, id: RokuyouId, announce = true): void {
  stateOf(g, seat).mode = id;
  if (ROKUYOU.find((x) => x.id === id)!.once) {
    const gs = gameStateOf(g, seat);
    gs.used = [...(gs.used ?? []), id];
  }
  if (announce) g.emit({ type: 'ability', seat, ability: 'toyone', text: nameOf(id) });
}

// 赤口：赤宝牌各在哪（三张或者四张，看这一桌的规则）。where 是一整句；who、spot 是拆成两截的短写法（技能栏里一张牌旁边写两行）
export function toyoneRedSpots(g: Game, seat: number): { tile: TileId; where: string; who: string; spot: string }[] {
  return RED_FIVES.map((tile) => {
    for (const p of g.players) {
      const who = p.seat === seat ? '自己' : p.name;
      if (p.hand.includes(tile)) return { tile, where: p.seat === seat ? '自己手里' : `${p.name}手里`, who, spot: '手里' };
      if (p.melds.some((m) => m.tiles.includes(tile))) return { tile, where: `${p.name}的副露`, who, spot: '副露' };
      if (p.discards.some((d) => d.tile === tile)) return { tile, where: `${p.name}的牌河`, who, spot: '牌河' };
    }
    const w = g.wall;
    const live = w.live.indexOf(tile);
    if (live >= 0) return { tile, where: `牌山（还有 ${live} 张摸到）`, who: '牌山', spot: live ? `${live} 张后` : '下一张' };
    if (w.doraIndicators.slice(0, w.visibleDoraIndicators().length).includes(tile)) return { tile, where: '宝牌指示牌', who: '宝牌', spot: '指示牌' };
    return { tile, where: '王牌里', who: '王牌里', spot: '' };
  });
}

// 赤口：这些没公开的赤宝牌（别人手里的、牌山里的）在牌桌上点亮
export function toyoneRedHidden(g: Game, seat: number): Set<TileId> {
  if (toyoneMode(g, seat) !== 'shakku') return new Set();
  const open = new Set<TileId>([...g.players[seat].hand, ...g.players.flatMap((p) => [...p.discards.map((d) => d.tile), ...p.melds.flatMap((m) => m.tiles)])]);
  return new Set(RED_FIVES.filter((t) => !open.has(t)));
}

// seat 摸到 t 会不会进张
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

// 下一张换成进张。听牌以后不动：和了牌要她自己摸
function speedUp(g: Game, seat: number, rinshan: boolean): void {
  const p = g.players[seat];
  if (shanten(toCounts(p.hand), p.melds.length) <= 0) return;
  const good = useful(g, seat);
  const w = g.wall;
  if (rinshan) {
    if (!good(w.rinshan[0])) w.bringToRinshan(good, g.rng);
  } else if (!good(w.live[0])) w.bringToLive(0, good, g.rng);
}

// 别人听牌、打出去会被荣和的牌种
function othersRon(g: Game, seat: number): Set<Kind> {
  const out = new Set<Kind>();
  for (let o = 0; o < 4; o++) {
    if (o === seat || !g.canWin(o) || g.isFuriten(o)) continue;
    for (const k of g.waits(o)) out.add(k);
  }
  return out;
}

// 桌上有强的控场能力（3 费以上、会动别人的牌或者封住别人）
function strongControl(g: Game, seat: number): boolean {
  return [0, 1, 2, 3].some((o) => {
    const a = g.active(o);
    return o !== seat && !!a && seatCost(g, o) >= 3 && !!(a.beforeAnyDraw || a.dealRules || a.forbidsWin || a.seals);
  });
}

function behind(g: Game, seat: number): number {
  const top = Math.max(...g.players.filter((p) => p.seat !== seat).map((p) => p.score));
  return top - g.players[seat].score;
}

// 电脑发牌前选哪一种（不选是 null）
function aiPreDeal(g: Game, seat: number): RokuyouId | null {
  const pinch = g.isLastRounds(2) || behind(g, seat) >= TOYONE.behind;
  if (pinch && strongControl(g, seat)) {
    if (toyoneCanUse(g, seat, 'butsumetsu')) return 'butsumetsu';
    if (toyoneCanUse(g, seat, 'taian')) return 'taian';
  }
  if (seat === g.dealer && g.rng.chance(TOYONE.dealerSensho)) return 'sensho';
  return null;
}

// 友引：四副露听单骑
const tomobikiReady = (g: Game, seat: number) => g.players[seat].melds.length === 4 && g.waits(seat).length > 0;

// 友引的自摸：把有役的和了牌送到下一张。送到了是 true
function tomobikiTsumo(g: Game, seat: number, rinshan: boolean): boolean {
  const p = g.players[seat];
  if (!g.canWin(seat) || g.waits(seat).length === 0) return false;
  // 四副露单骑：开着哪一种六曜都必定送。副露少一些的：友引起作用的局里按概率送
  const open = p.melds.filter((m) => m.type !== 'ankan').length;
  const sure = tomobikiReady(g, seat);
  if (!sure && (stateOf(g, seat).mode !== 'tomobiki' || !g.rng.chance(TOYONE.tomobikiTsumo[Math.min(open, 4)] ?? 0))) return false;
  const w = g.wall;
  const waits = g.waits(seat);
  // 有役的和了牌：先放进手里试一下
  const wins = (t: TileId) => {
    if (!waits.includes(kindOf(t))) return false;
    p.hand.push(t);
    const ok = !!g.winResult(seat, t, true);
    p.hand.pop();
    return ok;
  };
  const ok = rinshan ? wins(w.rinshan[0]) || w.bringToRinshan(wins, g.rng) : wins(w.live[0]) || w.bringToLive(0, wins, g.rng);
  if (ok) g.emit({ type: 'ability', seat, ability: 'toyone', text: '友引' });
  return ok;
}

type RokuyouBar = NonNullable<SkillButton['rokuyou']>;
type FudaState = RokuyouBar['groups'][number]['tags'][number]['state'];

// 一枚木札现在是什么样子。tag 写在木札底下（等什么、用过了、这一局），why 是鼠标移上去时写在说明前面的小标签
function fudaState(g: Game, seat: number, id: RokuyouId): { state: FudaState; tag: string; why: string } {
  const r = ROKUYOU.find((x) => x.id === id)!;
  const mode = stateOf(g, seat).mode;
  if (mode === id) return { state: 'on', tag: '这一局', why: '这一局' };
  if (r.once && (gameStateOf(g, seat).used ?? []).includes(id)) return { state: 'used', tag: '用过了', why: '用过了' };
  if (mode) return { state: 'off', tag: '', why: `这一局是${nameOf(mode)}` };
  if (!r.active) {
    // 自己先立直了：追立不了，也鸣不了牌
    if (g.players[seat].riichi) return { state: 'off', tag: '', why: '自己先立直了' };
    return { state: 'auto', tag: r.wait ?? '', why: '自己发动' };
  }
  return g.phase === 'turn' || g.phase === 'calls' ? { state: 'ready', tag: '', why: r.once ? '一场一次' : '' } : { state: 'hold', tag: '', why: '现在按不了' };
}

// 技能栏：六枚木札各是什么状态，底下那两行写这一局起作用的那一种现在在做什么
function rokuyouBar(g: Game, seat: number): RokuyouBar {
  const st = stateOf(g, seat);
  const p = g.players[seat];
  const mode = st.mode ?? null;
  const groups = ROKUYOU_BAR.map(({ label, ids }) => ({
    label,
    tags: ids.map((id) => {
      const r = ROKUYOU.find((x) => x.id === id)!;
      return { id, name: r.name, once: r.once, tip: r.tip, ...fudaState(g, seat, id) };
    }),
  }));
  const bar: RokuyouBar = { groups, mode: mode ? nameOf(mode) : null, note: '' };
  switch (mode) {
    case null:
      bar.note = p.riichi ? '这一局没有六曜起作用：自己先立直了，先负、友引都发动不了。' : '这一局还没定。有人立直会自己发动先负，鸣了牌会自己发动友引。';
      break;
    case 'senbu':
      bar.chip = { text: st.chase ? '追立了' : '加速中' };
      bar.note = st.chase ? '先立直的人会摸到你的铳牌' : '听牌后立直追上去';
      break;
    case 'sensho': {
      // 现在是她的第几巡（和 beforeDraw 里算的一样）
      const now = p.discards.length + 1;
      const fast = now <= TOYONE.senshoTurns;
      bar.turns = { now, max: TOYONE.senshoTurns };
      bar.chip = fast ? { text: '加速中' } : { text: '变慢了', warn: true };
      bar.note = fast ? `${TOYONE.senshoTurns} 巡过完会变慢，容易摸到别人的铳牌` : '进张变慢，容易摸到别人的铳牌';
      break;
    }
    case 'shakku':
      bar.reds = toyoneRedSpots(g, seat).map(({ tile, who, spot }) => ({ tile, who, spot }));
      if (!bar.reds.length) bar.note = '这一桌没有赤宝牌';
      break;
    case 'tomobiki': {
      const sure = tomobikiReady(g, seat);
      bar.melds = Math.min(4, p.melds.filter((m) => m.type !== 'ankan').length);
      bar.chip = { text: sure ? '必定自摸' : '进张加快' };
      bar.note = sure ? '四副露单骑，下一张就是和了牌' : '听牌后副露越多越容易自摸';
      break;
    }
    case 'taian':
      bar.note = '这一局别人的能力影响不到你的摸牌';
      break;
    case 'butsumetsu':
      bar.note = '这一局所有控场的能力无效';
      break;
  }
  return bar;
}

export const toyoneAbility: Ability = {
  id: 'toyone',
  name: '六曜',
  description:
    '六种技能，每一局只有一种起作用。先负（被动）：保持默听，有人立直后加速，追立后先立直的人摸到她的铳牌。先胜：前 10 巡进张快，之后变慢、容易摸到别人的铳牌。赤口：看得见赤宝牌，有赤宝牌的进张 ±30%。友引（被动）：鸣了牌进张加快，听牌后副露越多越容易自摸，四副露单骑下一巡必定自摸。大安（一场一次）：别人的能力影响不到她的摸牌。佛灭（一场一次）：这一局控场的能力全部无效。',
  priority: PRIORITY.toyone,

  // 这一局开哪一种：玩家在发牌前选好了，电脑在这里自己决定（不定配牌的规矩）
  dealRules(g, seat) {
    const gs = gameStateOf(g, seat);
    const want = g.manual[seat] ? (gs.want ?? null) : aiPreDeal(g, seat);
    gs.want = null;
    if (want && toyoneCanUse(g, seat, want)) start(g, seat, want);
  },

  // 先负追立以后：比她先立直的人摸到的都是她的铳牌（定成规矩，后动的人也不能换走）
  beforeAnyDraw(g, seat, drawer) {
    const st = stateOf(g, seat);
    if (drawer === seat) return;
    if (st.mode === 'senbu' && st.chase?.includes(drawer) && g.players[seat].riichi && g.canWin(seat) && !g.isFuriten(seat)) {
      const mine = g.waits(seat);
      // 尽量别是那家自己的和了牌
      const theirs = g.waits(drawer);
      const pick = mine.filter((k) => !theirs.includes(k));
      const ok = new Set(pick.length ? pick : mine);
      if (ok.size) return { seat, ability: 'toyone', text: '先负', deny: (t: TileId) => !ok.has(kindOf(t)) };
    }
    // 赤口：别人手里有赤宝牌，那家进张变慢
    if (st.mode === 'shakku' && g.players[drawer].hand.some(isRed) && g.rng.chance(TOYONE.shakku)) {
      const good = useful(g, drawer);
      return { seat, ability: 'toyone', text: '赤口', deny: good };
    }
  },

  beforeDraw(g, seat, rinshan) {
    const st = stateOf(g, seat);
    const p = g.players[seat];
    // 被动的两种：这一局还没有别的技能起作用时自己发动。鸣了牌走友引（鸣过牌追立不了，先负用不上）
    if (!st.mode && p.melds.filter((m) => m.type !== 'ankan').length >= TOYONE.tomobikiMelds) start(g, seat, 'tomobiki', false);
    if (!st.mode && !p.riichi && g.players.some((q) => q.seat !== seat && q.riichi && g.seesRiichi(q.seat, seat))) start(g, seat, 'senbu');
    // 电脑：手里有赤宝牌就开赤口
    if (!st.mode && !g.manual[seat] && p.hand.some(isRed)) start(g, seat, 'shakku');

    // 友引的自摸（四副露单骑开着哪一种都送）
    if (tomobikiTsumo(g, seat, rinshan)) return;
    const w = g.wall;
    switch (st.mode) {
      case 'senbu':
        if (!p.riichi && g.rng.chance(TOYONE.senbuDraw)) speedUp(g, seat, rinshan);
        break;
      case 'sensho': {
        const turn = p.discards.length + 1;
        if (turn <= TOYONE.senshoTurns) {
          if (g.rng.chance(TOYONE.senshoDraw)) speedUp(g, seat, rinshan);
          break;
        }
        if (rinshan) break;
        const deal = othersRon(g, seat);
        if (deal.size && g.rng.chance(TOYONE.senshoDeal)) {
          if (!deal.has(kindOf(w.live[0]))) w.bringToLive(0, (t) => deal.has(kindOf(t)), g.rng);
        } else if (g.rng.chance(TOYONE.senshoSlow)) {
          const good = useful(g, seat);
          if (good(w.live[0])) w.bringToLive(0, (t) => !good(t), g.rng);
        }
        break;
      }
      case 'shakku':
        if (p.hand.some(isRed) && g.rng.chance(TOYONE.shakku)) speedUp(g, seat, rinshan);
        break;
      case 'tomobiki':
        if (g.rng.chance(TOYONE.tomobikiDraw)) speedUp(g, seat, rinshan);
        break;
    }
  },

  // 先负：追立的时候记下已经立直的人
  afterDiscard(g, seat) {
    const st = stateOf(g, seat);
    if (st.mode !== 'senbu' || !g.players[seat].riichiPending || st.chase) return;
    st.chase = g.players.filter((q) => q.seat !== seat && q.riichi && g.seesRiichi(q.seat, seat)).map((q) => q.seat);
    g.emit({ type: 'ability', seat, ability: 'toyone', text: '追立' });
  },

  // 大安：别人的影响全挡掉（玄的宝牌照样算）
  resist(g, seat) {
    return stateOf(g, seat).mode === 'taian' ? 1 : 0;
  },

  nullifies(g, seat) {
    return g.phase !== 'predeal' && stateOf(g, seat).mode === 'butsumetsu';
  },

  preDeal(g, seat) {
    const used = gameStateOf(g, seat).used ?? [];
    return ROKUYOU.filter((r) => r.active).map(
      (r): PreDealOption => ({
        id: r.id,
        name: r.name,
        desc: r.desc,
        enabled: !(r.once && used.includes(r.id)),
        picked: false,
        group: 'rokuyou',
        note: r.once ? (used.includes(r.id) ? '用过了' : '一场一次') : '这一局里也可以按',
      }),
    );
  },

  setPreDeal(g, seat, picked) {
    gameStateOf(g, seat).want = (picked[0] as RokuyouId | undefined) ?? null;
  },

  // 技能栏是一排六枚木札（rokuyou，见 src/ui/toyoneFuda.ts）；label、note、choices 还照原来的给
  skill(g, seat) {
    const mode = stateOf(g, seat).mode;
    const used = gameStateOf(g, seat).used ?? [];
    const left = (['taian', 'butsumetsu'] as RokuyouId[]).filter((id) => !used.includes(id)).map(nameOf);
    const tail = left.length ? `（${left.join('、')}还能用）` : '（大安、佛灭用过了）';
    const rokuyou = rokuyouBar(g, seat);
    if (mode) {
      const spots = mode === 'shakku' ? '。赤宝牌：' + toyoneRedSpots(g, seat).map((s) => s.where).join('、') : '';
      const chase = mode === 'senbu' ? (stateOf(g, seat).chase ? '：追立了，先立直的人会摸到你的铳牌' : '：手牌加速中，听牌后立直追上去') : '';
      return { label: '', note: `这一局：${nameOf(mode)}${chase}${spots}${tail}`, enabled: false, active: true, rokuyou };
    }
    const playing = g.phase === 'turn' || g.phase === 'calls';
    const choices = ROKUYOU.filter((r) => r.active).map((r) => ({ id: r.id, label: r.name, enabled: playing && toyoneCanUse(g, seat, r.id) }));
    return { label: '六曜', note: `这一局还没有技能起作用：有人立直会发动先负，鸣了牌会发动友引${tail}`, enabled: playing, choices, rokuyou };
  },

  pressSkill(g, seat, choice) {
    const id = choice as RokuyouId;
    if (!ROKUYOU.some((r) => r.id === id) || !toyoneCanUse(g, seat, id)) return;
    if (g.phase !== 'turn' && g.phase !== 'calls') return;
    start(g, seat, id);
  },

  badge(g, seat) {
    const mode = stateOf(g, seat).mode;
    return mode ? nameOf(mode) : null;
  },

  insight(g, seat) {
    const mode = stateOf(g, seat).mode;
    const used = gameStateOf(g, seat).used ?? [];
    return [mode ? `这一局：${nameOf(mode)}` : '这一局还没有六曜起作用', used.length ? `用过：${used.map(nameOf).join('、')}` : '大安、佛灭都还在'];
  },
};
