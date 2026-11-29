import { Rng } from './rng';
import { TILE_COUNT, TileId } from './tiles';

// 锁住的牌，记着是谁锁的：一张牌可以被好几个人锁，各人只能解开自己的锁，全解开才算没锁。被摸走时所有锁一起解开
export class Locks {
  private owners = new Map<TileId, Set<string>>();

  has(t: TileId): boolean {
    return this.owners.has(t);
  }

  add(t: TileId, owner: string): void {
    const set = this.owners.get(t) ?? new Set<string>();
    set.add(owner);
    this.owners.set(t, set);
  }

  // 没写 owner：所有锁一起解开（牌被摸走、挪进王牌区时）
  delete(t: TileId, owner?: string): void {
    if (owner === undefined) {
      this.owners.delete(t);
      return;
    }
    const set = this.owners.get(t);
    set?.delete(owner);
    if (set?.size === 0) this.owners.delete(t);
  }

  ownersOf(t: TileId): string[] {
    return [...(this.owners.get(t) ?? [])].sort();
  }

  copy(): Locks {
    const out = new Locks();
    for (const [t, set] of this.owners) out.owners.set(t, new Set(set));
    return out;
  }

  [Symbol.iterator](): IterableIterator<TileId> {
    return this.owners.keys();
  }
}

export interface WallSnapshot {
  live: TileId[];
  rinshan: TileId[];
  dora: TileId[];
  ura: TileId[];
  overflow: TileId[];
  locks: Locks;
}

// 牌山：前 122 张是可摸的牌（live[0] 是下一张），后 14 张是王牌
// 能力只能交换没公开的牌，牌的总数永远是 136

export class Wall {
  live: TileId[];
  rinshan: TileId[];
  doraIndicators: TileId[];
  uraIndicators: TileId[];
  // 开杠后从牌山末尾补进王牌区的牌，不再参与游戏
  overflow: TileId[] = [];
  doraRevealed = 1;
  // 被锁住的牌（园城寺怜看到的、能力预定好的），谁都不能再移动它们
  locked = new Locks();
  // 这一次摸牌里被 forceNext 强行换上来的那一张（锁跟着位置转到了它身上）。
  // 规则引擎最后对账时用：后面还有规矩不许摸它，就照强行的换法再换一次。每次摸牌开头清掉
  forced: TileId | null = null;
  // 控场能力给这一次摸牌定的规矩：为真的牌不能换到下一张摸的位置（live[0] 或 rinshan[0]）
  deny: ((t: TileId) => boolean) | null = null;
  // 配牌调整期间的把关：live 的这些位置换成这些牌行不行（不能让配牌的规矩变差）。别的时候是 null
  guard: ((changes: [number, TileId][]) => boolean) | null = null;

  // rng 是 null：空的牌山（一局打完、下一局还没发牌时牌都收走了，桌上没有牌山，也没翻宝牌）
  constructor(rng: Rng | null) {
    const tiles = rng ? rng.shuffle(Array.from({ length: TILE_COUNT }, (_, i) => i)) : [];
    this.live = tiles.slice(0, 122);
    this.rinshan = tiles.slice(122, 126);
    this.doraIndicators = tiles.slice(126, 131);
    this.uraIndicators = tiles.slice(131, 136);
    if (!rng) this.doraRevealed = 0;
  }

  get remaining(): number {
    return this.live.length;
  }

  draw(): TileId {
    const t = this.live.shift();
    if (t === undefined) throw new Error('牌山已经摸完');
    this.locked.delete(t);
    return t;
  }

  drawRinshan(): TileId {
    const t = this.rinshan.shift();
    if (t === undefined) throw new Error('岭上牌已经摸完');
    const moved = this.live.pop();
    if (moved !== undefined) {
      this.overflow.push(moved);
      this.locked.delete(moved);
    }
    this.locked.delete(t);
    return t;
  }

  revealDora(): void {
    if (this.doraRevealed < 5) this.doraRevealed++;
  }

  visibleDoraIndicators(): TileId[] {
    return this.doraIndicators.slice(0, this.doraRevealed);
  }

  visibleUraIndicators(): TileId[] {
    return this.uraIndicators.slice(0, this.doraRevealed);
  }

  // 从摸牌起点数，第几张摸到的牌（包括配牌的 52 张）在 live 里的位置；开杠补进王牌的牌从末尾去掉
  get frontDrawn(): number {
    return 122 - this.live.length - this.overflow.length;
  }

  // 在牌山里找一张符合条件、没被锁定的牌，换到 live[target] 的位置。from：只从 live 的这些位置里找
  bringToLive(target: number, pred: (t: TileId) => boolean, rng: Rng, from?: (i: number) => boolean): boolean {
    if (target >= this.live.length || this.locked.has(this.live[target])) return false;
    const deny = target === 0 ? this.deny : null;
    const ok = (t: TileId) => pred(t) && !deny?.(t);
    if (ok(this.live[target])) return true;
    const cands: number[] = [];
    for (let i = 0; i < this.live.length; i++) {
      if (i === target || this.locked.has(this.live[i]) || (from && !from(i))) continue;
      if (!ok(this.live[i])) continue;
      if (this.guard && !this.guard([[target, this.live[i]], [i, this.live[target]]])) continue;
      cands.push(i);
    }
    if (cands.length === 0) return false;
    const j = cands[rng.int(cands.length)];
    [this.live[target], this.live[j]] = [this.live[j], this.live[target]];
    return true;
  }

  // live 里两张牌对换位置（两张都没锁才换）。不是换下一张要摸的牌，是摸牌以外的时刻挪牌山用的（咲的杠材落位）
  swapLive(a: number, b: number): boolean {
    if (a === b) return true;
    if (a < 0 || b < 0 || a >= this.live.length || b >= this.live.length) return false;
    if (this.locked.has(this.live[a]) || this.locked.has(this.live[b])) return false;
    [this.live[a], this.live[b]] = [this.live[b], this.live[a]];
    return true;
  }

  // 把符合条件的牌换成第 at 张岭上牌（默认是下一张）。来源是牌山（from：只从这些位置找）和它后面的岭上牌
  bringToRinshan(pred: (t: TileId) => boolean, rng: Rng, at = 0, from?: (i: number) => boolean): boolean {
    if (at >= this.rinshan.length || this.locked.has(this.rinshan[at])) return false;
    const deny = at === 0 ? this.deny : null;
    const ok = (t: TileId) => pred(t) && !deny?.(t);
    if (ok(this.rinshan[at])) return true;
    const cands: { from: 'live' | 'rinshan'; i: number }[] = [];
    this.live.forEach((t, i) => {
      if (from && !from(i)) return;
      if (!this.locked.has(t) && ok(t) && (!this.guard || this.guard([[i, this.rinshan[at]]]))) cands.push({ from: 'live', i });
    });
    this.rinshan.forEach((t, i) => {
      if (i > at && !this.locked.has(t) && ok(t)) cands.push({ from: 'rinshan', i });
    });
    if (cands.length === 0) return false;
    const c = cands[rng.int(cands.length)];
    const src = c.from === 'live' ? this.live : this.rinshan;
    [this.rinshan[at], src[c.i]] = [src[c.i], this.rinshan[at]];
    return true;
  }

  // 牌山里换不出来时（比如海底只剩一张）：从还没翻开的王牌（岭上牌、里宝牌指示牌）里找一张符合条件的，
  // 换到下一张摸的位置（rinshan 时是岭上牌的第一张）
  bringFromDead(rinshan: boolean, pred: (t: TileId) => boolean, rng: Rng): boolean {
    const dst = rinshan ? this.rinshan : this.live;
    if (dst.length === 0 || this.locked.has(dst[0])) return false;
    const cands: { src: TileId[]; i: number }[] = [];
    this.rinshan.forEach((t, i) => {
      if (!(rinshan && i === 0) && !this.locked.has(t) && pred(t)) cands.push({ src: this.rinshan, i });
    });
    this.uraIndicators.forEach((t, i) => {
      if (!this.locked.has(t) && pred(t)) cands.push({ src: this.uraIndicators, i });
    });
    if (cands.length === 0) return false;
    const c = cands[rng.int(cands.length)];
    [dst[0], c.src[c.i]] = [c.src[c.i], dst[0]];
    return true;
  }

  // 把还没翻开的王牌（岭上牌、里宝牌指示牌）里符合条件的一张换到 live[target]：牌山里已经找不到时用（衣的海底）
  bringDeadToLive(target: number, pred: (t: TileId) => boolean, rng: Rng): boolean {
    if (target < 0 || target >= this.live.length || this.locked.has(this.live[target])) return false;
    const deny = target === 0 ? this.deny : null;
    const ok = (t: TileId) => !this.locked.has(t) && pred(t) && !deny?.(t) && (!this.guard || this.guard([[target, t]]));
    const cands: { src: TileId[]; i: number }[] = [];
    this.rinshan.forEach((t, i) => {
      if (ok(t)) cands.push({ src: this.rinshan, i });
    });
    this.uraIndicators.forEach((t, i) => {
      if (ok(t)) cands.push({ src: this.uraIndicators, i });
    });
    if (cands.length === 0) return false;
    const c = cands[rng.int(cands.length)];
    [this.live[target], c.src[c.i]] = [c.src[c.i], this.live[target]];
    return true;
  }

  // 不会被击飞的人（花田煌）的规矩比锁大：下一张要摸的牌（rinshan 时是第一张岭上牌）锁着也照换。
  // 先从牌山里找没锁、符合条件的牌，牌山里没有再从王牌（后面的岭上牌、还没翻开的里宝牌指示牌）里找。
  // 锁跟着位置走：原来那张的锁转到换进来的牌上（爱丽丝画上要摸的、咲看得见的那个位置还是锁着的），换走的那张不再锁
  forceNext(rinshan: boolean, pred: (t: TileId) => boolean, rng: Rng): boolean {
    const dst = rinshan ? this.rinshan : this.live;
    if (dst.length === 0) return false;
    const free = (t: TileId) => !this.locked.has(t) && pred(t);
    const pick = (cands: { src: TileId[]; i: number }[]) => (cands.length ? cands[rng.int(cands.length)] : null);
    const live: { src: TileId[]; i: number }[] = [];
    this.live.forEach((t, i) => {
      if ((rinshan || i > 0) && free(t)) live.push({ src: this.live, i });
    });
    const dead: { src: TileId[]; i: number }[] = [];
    this.rinshan.forEach((t, i) => {
      if ((!rinshan || i > 0) && free(t)) dead.push({ src: this.rinshan, i });
    });
    this.uraIndicators.forEach((t, i) => {
      if (free(t)) dead.push({ src: this.uraIndicators, i });
    });
    const c = pick(live) ?? pick(dead);
    if (!c) return false;
    const old = dst[0];
    const owners = this.locked.ownersOf(old);
    [dst[0], c.src[c.i]] = [c.src[c.i], dst[0]];
    this.locked.delete(old);
    for (const o of owners) this.locked.add(dst[0], o);
    this.forced = dst[0];
    return true;
  }

  // 把符合条件的牌换成第 i 张里宝牌指示牌（还没翻开，和了时才看得到）。来源是牌山、岭上牌和后面的里宝牌指示牌
  // from：牌山里只从这些位置找。spare：和牌结算时用（玄挡里宝牌），还没翻开的宝牌指示牌（再也不会翻了）、锁着的岭上牌也能拿来换
  bringToUra(i: number, pred: (t: TileId) => boolean, rng: Rng, from?: (j: number) => boolean, spare = false): boolean {
    // spare（这一局已经打完）：这张里宝牌指示牌自己锁着也照换（可能是早先从岭上牌换过来、咲看着的那张）
    if (i >= this.uraIndicators.length || (!spare && this.locked.has(this.uraIndicators[i]))) return false;
    if (pred(this.uraIndicators[i])) return true;
    const cands: { src: TileId[]; i: number }[] = [];
    this.uraIndicators.forEach((t, j) => {
      if (j > i && !this.locked.has(t) && pred(t)) cands.push({ src: this.uraIndicators, i: j });
    });
    if (spare) {
      this.doraIndicators.forEach((t, j) => {
        if (j >= this.doraRevealed && !this.locked.has(t) && pred(t)) cands.push({ src: this.doraIndicators, i: j });
      });
    }
    this.live.forEach((t, j) => {
      if (this.locked.has(t) || (from && !from(j)) || !pred(t)) return;
      if (this.guard && !this.guard([[j, this.uraIndicators[i]]])) return;
      cands.push({ src: this.live, i: j });
    });
    // spare：这一局已经打完，岭上牌不会再有人摸，锁（咲看见的岭上牌）不再拦着
    this.rinshan.forEach((t, j) => {
      if ((spare || !this.locked.has(t)) && pred(t)) cands.push({ src: this.rinshan, i: j });
    });
    if (cands.length === 0) return false;
    const c = cands[rng.int(cands.length)];
    [this.uraIndicators[i], c.src[c.i]] = [c.src[c.i], this.uraIndicators[i]];
    return true;
  }

  // 把符合条件的牌换成第 i 张宝牌指示牌。翻开过的不能换，只有配牌之前（第一张还没亮出来）能换第 0 张。
  // 来源是牌山（from：只从这些位置找）、岭上牌、里宝牌指示牌和后面没翻开的宝牌指示牌
  bringToDora(i: number, pred: (t: TileId) => boolean, rng: Rng, from?: (j: number) => boolean): boolean {
    if (i >= this.doraIndicators.length || this.locked.has(this.doraIndicators[i])) return false;
    if (pred(this.doraIndicators[i])) return true;
    const cands: { src: TileId[]; i: number }[] = [];
    this.doraIndicators.forEach((t, j) => {
      if (j > i && j >= this.doraRevealed && !this.locked.has(t) && pred(t)) cands.push({ src: this.doraIndicators, i: j });
    });
    this.uraIndicators.forEach((t, j) => {
      if (!this.locked.has(t) && pred(t)) cands.push({ src: this.uraIndicators, i: j });
    });
    this.live.forEach((t, j) => {
      if (this.locked.has(t) || (from && !from(j)) || !pred(t)) return;
      if (this.guard && !this.guard([[j, this.doraIndicators[i]]])) return;
      cands.push({ src: this.live, i: j });
    });
    this.rinshan.forEach((t, j) => {
      if (!this.locked.has(t) && pred(t)) cands.push({ src: this.rinshan, i: j });
    });
    if (cands.length === 0) return false;
    const c = cands[rng.int(cands.length)];
    [this.doraIndicators[i], c.src[c.i]] = [c.src[c.i], this.doraIndicators[i]];
    return true;
  }

  // 记下牌山现在的样子（牌的位置和锁），restore 恢复。别人削弱了能力那一次调整配牌白做（稳乃的深山）
  snapshot(): WallSnapshot {
    return { live: [...this.live], rinshan: [...this.rinshan], dora: [...this.doraIndicators], ura: [...this.uraIndicators], overflow: [...this.overflow], locks: this.locked.copy() };
  }

  restore(s: WallSnapshot): void {
    this.live = [...s.live];
    this.rinshan = [...s.rinshan];
    this.doraIndicators = [...s.dora];
    this.uraIndicators = [...s.ura];
    this.overflow = [...s.overflow];
    this.locked = s.locks.copy();
  }

  allTiles(): TileId[] {
    return [...this.live, ...this.rinshan, ...this.doraIndicators, ...this.uraIndicators, ...this.overflow];
  }
}

// ---------- 牌山在桌上的样子 ----------
// 四家面前各 17 墩、每墩上下两张，共 68 墩。开牌：从庄家起逆时针数骰子点数，落在谁面前就开谁的牌山，
// 从他的右端数点数那么多墩处分开，往顺时针方向一直摸下去；分开处右边 7 墩是王牌。

export const STACKS_PER_WALL = 17;

// 从摸牌起点数第 p 墩（顺时针）在谁面前、从他的右端数第几墩（1..17）
export function stackAt(dealer: number, diceSum: number, p: number): { wall: number; stack: number } {
  const owner = (dealer + diceSum - 1) % 4;
  const idx = diceSum + p;
  const wall = (((owner - Math.floor(idx / STACKS_PER_WALL)) % 4) + 4) % 4;
  return { wall, stack: (idx % STACKS_PER_WALL) + 1 };
}

// stackAt 反过来：谁面前、从他右端数第几墩（1..17）的那一墩，是从摸牌起点数的第几墩（0..67）。
// 0 是最先摸的那一墩，60 是海底那一墩，61–67 是王牌（67 紧挨着分开处，最先摸的岭上牌）
export function stackOrder(dealer: number, diceSum: number, wall: number, stack: number): number {
  const owner = (dealer + diceSum - 1) % 4;
  const turns = (((owner - wall) % 4) + 4) % 4;
  const total = STACKS_PER_WALL * 4;
  return (((turns * STACKS_PER_WALL + stack - 1 - diceSum) % total) + total) % total;
}

// 第 d 张摸到的牌（d 从 0 开始，包括配牌）是不是这一排牌山的最后一张：摸完它就要拐过牌山的转角
export function isCornerDraw(dealer: number, diceSum: number, d: number): boolean {
  if (d % 2 === 0) return false;
  const p = Math.floor(d / 2);
  return stackAt(dealer, diceSum, p).wall !== stackAt(dealer, diceSum, p + 1).wall;
}
