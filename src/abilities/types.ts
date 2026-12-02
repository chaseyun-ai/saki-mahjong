import type { Game, RoundResult } from '../engine/game';
import type { Kind, TileId } from '../engine/tiles';

// 能力插件：挂在规则引擎的固定时机上。
// 规则：只能交换没公开的牌（通过 Wall 的方法），或者只给出信息，永远不凭空造牌。
//
// 谁说了算（不看座位）：
// 1. 被锁住的牌（怜看到的、能力预定的）谁都不能动。
// 2. 控场的能力按 priority 从小到大先动，后动的不能违反先动的定下的规矩（DrawRule）。
// 3. 摸牌的人自己的能力（beforeDraw）最后动，只能在前面的人留下的牌里挑。
//
// 配牌（每局开头）分两步：
// 1. dealRules：所有人先把对配牌的规矩定下来（DealRule），这一步不动牌。
// 2. beforeDeal：按 priority 依次调整牌山。任何一次换牌都不能让别人的任何一条规矩变差，所以能兼容的规矩会一起满足。
//    调整不下去时可以降级（g.dealFallback）：只顾比自己先动的人的规矩。
//    全部调整完，配牌的 52 张统一锁定，然后发牌。

export const PRIORITY = {
  kuro: 1,
  // 鹤田姬子拿到钥匙的那一局：只在玄后面
  himeko: 1.5,
  toyone: 2,
  sawaya: 5,
  awai: 10,
  koromo: 20,
  kasumi: 30,
  // 梅根的决斗：霞之后、涅莉之前
  megan: 35,
  nelly: 40,
  // 雀明华的风牌：在初美前面（她坐西、南家时自风暗刻先到手，初美挑还凑得出的风）
  myeonghwa: 42,
  // 薄墨初美坐北家的局：西风、南风留给她
  hatsumi: 45,
  self: 100,
};

// 控场能力对“这一次摸牌”定的规矩：deny 为真的牌不能被这个人摸到
export interface DrawRule {
  seat: number; // 定规矩的人
  ability: string;
  text: string;
  deny: (t: TileId) => boolean;
  // 排到前面去（只在不会被击飞的人的规矩后面）：比先动的人定的规矩还大（涅莉的七姐妹：被封的人自己的能力也摸不来和了牌）
  first?: boolean;
}

// 控场能力对某一家配牌定的规矩。bad 是这手配牌离规矩还差多少，0 是满足
export interface DealRule {
  seat: number; // 定规矩的人
  ability: string;
  text: string;
  target: number; // 管哪一家的配牌
  bad: (hand: TileId[]) => number;
}

// 白水哩的钥匙：哪一局（东/南场几局几本场）番缚了几番。和出的番数正好是番缚数是钥匙，没和成是破碎的钥匙
export interface BindKey {
  label: string; // Game.roundLabel()
  round: number; // 这一场的第几局（Game.round）
  bind: number; // 番缚了几番
  broken: boolean;
}

export interface Ability {
  id: string;
  name: string;
  description: string;
  // 越小越先动，没写算 PRIORITY.self
  priority?: number;
  // 别人的能力动不了她：不被封印，别人对她的配牌、摸牌定的规矩不算，别人换牌也换不到她的配牌（宫永照）。
  // 只有 absolute 的能力还管得到她
  immune?: boolean;
  // 这一局别人的能力动不了她（涅莉押 3 点冲三倍满的局：和牌别人挡不住），和 immune 一样算
  shielded?(g: Game, seat: number): boolean;
  // 开局必定坐庄（片冈优希）：她是起家
  firstDealer?: boolean;
  // 开局抽座次：想让哪一家当起家（涅莉把运势集中押在一局，要坐那一局的庄），不要求是 null。
  // 牌局建好、第一局发牌前问一次（电脑的人在这里定；玩家在发牌前界面定好以后由能力自己改 g.firstDealer）。优希在场时不问
  seatDraw?(g: Game, seat: number): number | null;
  // 作者钦定最高（松实玄的宝牌）：不被封印，她定的规矩连 immune 的人也要守
  absolute?: boolean;
  // 这一局既 absolute 又 immune（鹤田姬子拿到钥匙的那一局）：只看规则和钥匙算，不许读 g.active，不然会绕回 isSealed
  supreme?(g: Game, seat: number): boolean;
  // 配牌之前：牌山已经洗好、骰子掷完，live 的前 52 张还没发（g.dealIndices 给出每家会拿到哪几张）
  // 第一步：定配牌的规矩，不动牌
  dealRules?(g: Game, seat: number): DealRule[] | void;
  // 第二步：调整牌山。g.dealRules 里别人的规矩全都生效：换牌不能让任何一条变差（Wall.guard 把关）
  beforeDeal?(g: Game, seat: number): void;
  onRoundStart?(g: Game, seat: number): void;
  // 任何人摸牌之前（包括自己）。可以整理牌山，也可以给这次摸牌定规矩
  beforeAnyDraw?(g: Game, seat: number, drawer: number, rinshan: boolean): DrawRule | null | void;
  beforeDraw?(g: Game, seat: number, rinshan: boolean): void;
  afterDraw?(g: Game, seat: number): void;
  afterDiscard?(g: Game, seat: number, tile: TileId): void;
  // 有人鸣牌、开杠以后（call 事件发出之后）：caller 是谁，call 是“碰”“吃”“杠”“暗杠”“加杠”（爱丽丝的手绘板碎掉）
  onCall?(g: Game, seat: number, caller: number, call: string): void;
  // 一局结算完、点数已经算进去，roundEnd 事件发出之前（白水哩的番缚在这里结算成钥匙）。被封印也照样调用
  onRoundEnd?(g: Game, seat: number, result: RoundResult): void;
  // 两局之间：上一局结算完、确定后面还有下一局，下一局发牌（和发牌前选技能）之前（照的照魔镜）。终局不调用；被封印也照样调用
  betweenRounds?(g: Game, seat: number): void;
  // 头像框上的小标签（比如衣的月相、霞绝掉的花色），没有就是 null
  badge?(g: Game, seat: number): string | null;
  // 鼠标指着头像框上的小标签时弹出来的说明：标题、一排牌（种类）、几行字（尧深种下的牌）。没写就不弹
  badgeTip?(g: Game, seat: number): { title: string; kinds?: Kind[]; lines?: string[] } | null;
  // 能看到自己下一次摸到的牌（怜）。看到的是哪张由 src/ai/forecast.ts 在复制的牌局上演算
  foresight?: { title: string };
  // 先见只在某些局开着；没写是一直开着（现在没有角色用：龙华的膝枕改成了提前演算整局，见 ryuuka.ts）
  foresightOn?(g: Game, seat: number): boolean;
  // 发牌前可以选的技能：玩家操作时，发牌前弹出来让玩家选（选好调 setPreDeal）；电脑在 dealRules 里自己决定
  preDeal?(g: Game, seat: number): PreDealOption[];
  // values：带 stepper 的选项选好的数（涅莉分运势）
  setPreDeal?(g: Game, seat: number, picked: string[], values?: Record<string, number>): void;
  // 带 stepper 的选项选好的数合不合规矩，不合给原因（界面上“发牌”按钮按不了）
  preDealCheck?(g: Game, seat: number, values: Record<string, number>): string | null;
  // 配完牌以后可以选的技能（爽）：玩家操作时，发完牌停下来让玩家看着手牌选（选好调 setPostDeal）；电脑在 afterDeal 里自己决定
  postDeal?(g: Game, seat: number): PreDealOption[];
  setPostDeal?(g: Game, seat: number, picked: string[]): void;
  // 配完牌、庄家摸第一张之前（配牌后的技能选好以后）。手牌已经发好
  afterDeal?(g: Game, seat: number): void;
  // 这一刻能不能和牌（照的照魔镜那一局和不了）。没写算能
  // win：和的是哪一张、自摸还是荣和（郝慧宇的八番起和要看这一张）。只问“这一局能不能和”时不给
  canWin?(g: Game, seat: number, win?: { tile: TileId; tsumo: boolean }): boolean;
  // 不许 target 和牌（涅莉初版、盲押版的七姐妹封住的人；运势曲线版：骑士刚挡下的那一次自摸，摸到的那张还在他手里时）
  forbidsWin?(g: Game, seat: number, target: number): boolean;
  // target 真的要和牌的这一刻（摸到了能自摸的牌、别人打出他能荣和的牌）：把这一次和牌无效化（涅莉的七姐妹：一名骑士挡下、碎掉）。
  // 每次机会只问一次，可以在这里记下用掉的次数；返回 true 这一次就和不了（自摸被挡以后摸到的那张还在手里，要接着挡就靠 forbidsWin）
  vetoWin?(g: Game, seat: number, target: number, win: { tile: TileId; tsumo: boolean }): boolean;
  // 不许 target 自摸（摸到了和了牌也不许）。荣和照样可以。现在没有角色用（衣的海底路线是让别人摸不到和了牌）
  forbidsTsumo?(g: Game, seat: number, target: number): boolean;
  // 这一刻 caller 鸣不了别人打的牌（衣在海底路线上听牌、立直以后，海底一定轮到她）
  freezesCalls?(g: Game, seat: number, caller: number): boolean;
  // 这一局（第 round 局）别人封印不了她（小莳的神乐、和的天使和）
  unsealable?(g: Game, seat: number, round: number): boolean;
  // 这一局是天听配牌：坐庄时第一次摸牌不给天和（淡的天听、照的九莲宝灯、小莳的琼琼杵尊）
  noTenhou?(g: Game, seat: number): boolean;
  // 这一局（第 round 局）封印别人的能力（爽的蛇神威）：为真时别的座位的能力全部不动
  seals?(g: Game, seat: number, round: number): boolean;
  // 别人看得穿的这家能力状态（照的照魔镜），一行一条；没写就只显示能力名
  insight?(g: Game, seat: number): string[];
  // 玩家操作这个角色时的技能按钮（g.manual[seat] 为真时由玩家决定，否则能力自己按电脑的规矩决定）
  skill?(g: Game, seat: number): SkillButton | null;
  // choice：按的是 SkillButton.choices 里的哪一个
  pressSkill?(g: Game, seat: number, choice?: string): void;
  // 挡得住别人影响的比例（0–1，天使和是 0.5）：别人给她配牌、摸牌定的规矩每一条有这个概率不算，
  // 别人调整配牌时这一局有这个概率碰不到她的配牌。absolute 的能力照样管得到
  // from：定规矩的是哪一家（衣的月相挡不住霞）
  resist?(g: Game, seat: number, from?: number): number;
  // 挡得住别人削弱自己能力的比例（衣的月相挡深山）：damped 的概率乘上 1 − 这个数
  dampResist?(g: Game, seat: number): number;
  // 淡的时间迟滞只把她的配牌压到几向听（宫永咲：配牌偏对子，别人五向听时她四向听）。没写按淡的规矩算
  lagShanten?: number;
  // 照魔镜照不穿她（小莳的天照）：照看不到她的能力状态，电脑的照也读不出她听什么
  mirrorProof?(g: Game, seat: number): boolean;
  // 这一局控场的能力全部无效（丰音的佛灭）：别人的配牌、摸牌规矩，封印，不许和牌，摸牌前整理牌山都不起作用。
  // 各人对自己的能力照样起作用；absolute 的照样管得到
  nullifies?(g: Game, seat: number): boolean;
  // 这一局别人控牌山的能力失效（淡的高维领域、巨引力源）：别人给摸牌、配牌定的规矩不算，摸牌前整理牌山、自己摸牌前换牌都不动。
  // 和佛灭不同，她自己的能力照样起作用；absolute、immune 的人不受影响（Game.quelled）。只管牌山：别人不许和牌、封印照样算（Game.rulesBind）
  quells?(g: Game, seat: number): boolean;
  // 平行宇宙（淡）：把这家累计的标记清空（照的连续和了、漫的计数器、和的计数……），这一局也不算数。没写就是没有要清的
  resetMarks?(g: Game, seat: number): void;
  // 能力正在发动（臼泽塞这一局用镜片盯上了人）：2.5D 头像框换成能力发动头像（框不发光）。不改和牌动画（那是 form）
  powered?(g: Game, seat: number): boolean;
  // 现在是第二形态（天使和）：返回素材页里这个形态的动画 id。头像框换成能力发动头像，和牌放 `${id}-win` 的动画
  form?(g: Game, seat: number): string | null;
  // 变出第二形态（form）以前算没有能力（平常的原村和、还没治水的透华）：真子认得出她的局面，恭子没东西可打断。
  // 美穗子没睁眼时也有 form 但不是 latent，照样算有能力的人
  latent?: boolean;
  // 隐身（东横桃子）：她打满几张牌起 viewer 就看不见她，null 是 viewer 看得见她。
  // 看不见她的整条牌河和手牌，荣和不了、鸣不了她打的牌，不知道她立没立直（Game.stealthed、Game.seesRiichi）
  stealth?(g: Game, seat: number, viewer: number): number | null;
  // 藏住听牌（辻垣内智叶的鞘）：viewer 的感知类能力（涅莉的运势、龙华的无极天、憧的距离感、智叶的间合）察觉不到她听牌了。
  // 靠牌河读牌的人（洋榎、真子、天使和、照魔镜）照样读得出。是她的技术，不看封印（Game.tenpaiHidden）
  hidesTenpai?(g: Game, seat: number, viewer: number): boolean;
  // 不会被击飞（花田煌）：别人摸不到自摸了会把她击飞的牌，她也打不出放铳会被击飞的牌，流局罚符最多付到 0 点。
  // 一直起作用：不看封印、佛灭，immune 的人也一样摸不到（Game.bustRules、Game.dealInBusts）
  unbustable?: boolean;
  // 削弱别人的能力（高鸭稳乃的深山）：别人的能力每次发动（定配牌规矩和调整配牌算一次、摸牌前的规矩、自己摸牌的能力）
  // 有这个概率不起作用。absolute、immune 的人不受影响；被封印、佛灭时不起作用（Game.damped）
  dampens?(g: Game, seat: number): number;
  // 削弱成了一次（Game.damped 掷中了，target 这一次发动不起作用）：只给她记一笔用（稳乃的光轮闪一下），不许改牌、不许掷随机数
  onDampen?(g: Game, seat: number, target: number): void;
  // 她和牌（立直过）的那一刻定里宝牌（爽的海神威、涅莉押 2、3 点、稳乃深山、咲不给自己里宝牌）。winTile 是荣和的那张，自摸不给。
  // 只有和牌的那家调，玄的能力还在时不调；被封印、压住、削弱时不调（doraControl.settleUra）
  claimUra?(g: Game, seat: number, winTile?: TileId): void;
}

export interface PreDealOption {
  id: string;
  name: string;
  desc: string;
  cost?: number;
  enabled: boolean;
  // 默认勾上（比如上一局选过的）
  picked: boolean;
  note?: string;
  // 不是勾选，是选一个数（涅莉给每一局分的运势）
  stepper?: { value: number; min: number; max: number };
  // 同一组里只能选一个（爽的红云给谁）
  group?: string;
}

export interface SkillButton {
  label: string;
  note: string;
  enabled: boolean;
  // 按钮画成一个符号、不写字（由晖子左手的腓尼基字母 𐤄，轮到她打牌时排在立直那一排里，不放技能栏）：界面上的符号 id，label 当提示
  glyph?: string;
  // 能量条（没有就不画）
  meter?: { value: number; max: number; label?: string };
  // note 里的 {tile} 画成这张牌（天江衣技能栏里的海底牌），不写成「7s」这样的字
  tile?: TileId;
  // 开启中（按钮高亮）
  active?: boolean;
  // 要选对象的技能（爽的瘟神威给哪一家）：一个对象一个按钮，按下去调 pressSkill(g, seat, id)
  choices?: { id: string; label: string; enabled: boolean }[];
  // 淡的星空：技能栏画成一片夜空，能量是 max 颗星里亮着 energy 颗，stars 里一个技能一颗能点的星（已经按费用从低到高排好）。
  // cost：要花几颗星（栏里不写数字，鼠标移上去时要花掉的那几颗先变灰）；tip：移上去时底下那一行的短说明；
  // state：on 这一局已经发动、ready 现在能按（按下去调 pressSkill(g, seat, id)）、poor 能量不够、wait 现在按不了；why：几个字的原因（已发动、能量不够、还没听牌……能按时是空的）；
  // notes：平时底下那一行写的状态（一句一条）
  sky?: { energy: number; max: number; stars: { id: string; name: string; cost: number; tip: string; state: 'on' | 'ready' | 'poor' | 'wait'; why: string }[]; notes: string[] };
  // 姊带丰音的六曜：技能栏画成一排六枚木札（src/ui/toyoneFuda.ts）。groups：三组各两枚（随时可开、自己发动、一场一次），照这个先后排；
  // state：on 这一局起作用、ready 现在能按（按下去调 pressSkill(g, seat, id)）、hold 能开但现在按不了、auto 被动的在等着自己发动、used 一场一次的用过了、off 这一局开不了了；
  // tag：写在木札底下的几个字（等立直、用过了、这一局，没有是空的）；tip：鼠标移上去时底下写的短说明；why：说明前面的小标签（没有是空的）；
  // mode：这一局起作用的那一种的名字；底下两行写它的读数：chip 小标签、note 一句话，
  // reds 赤宝牌各在哪（赤口；三张或者四张，who、spot 各一行）、turns 现在第几巡和加速到第几巡（先胜）、melds 副露了几次（友引）
  rokuyou?: {
    groups: { label: string; tags: { id: string; name: string; once: boolean; tip: string; state: 'on' | 'ready' | 'hold' | 'auto' | 'used' | 'off'; tag: string; why: string }[] }[];
    mode: string | null;
    note: string;
    chip?: { text: string; warn?: boolean };
    reds?: { tile: TileId; who: string; spot: string }[];
    turns?: { now: number; max: number };
    melds?: number;
  };
  // 狮子原爽的五色云和神威：技能栏画成有珠山的天空（src/ui/sawayaBar.ts），五朵云飘在天上、四位神威在底下一排；items 里云在前、神威在后，一样一枚。
  // state：have 还没用（云发牌前叫、神威配牌后叫，牌局里点不了）、on 这一局起作用、used 这一场用过了、
  //   hold 瘟神威还没听牌、fire 瘟神威现在能叫（点了以后在 targets 里选给谁，按下去调 pressSkill(g, seat, 座位)）；
  // when：什么时候叫（发牌前、配牌后、听牌时）；left：起作用的还有几局（不算这一局）；
  // tag：图样底下的几个字（→对家、还有1局、这一局、用过、听牌时、可以叫，没有是空的）；eff：起作用时底下小签上写的（字牌→松实玄、数牌 6–9）；
  // tip：鼠标移上去时的说明；card：发牌前、配牌后那张卡片上的一句话；
  // targets：瘟神威能给的三家（上家、对家、下家），管不到的 enabled 是 false
  kamuy?: {
    items: {
      id: string;
      name: string;
      kamuy: boolean;
      rounds: number;
      when: string;
      state: 'have' | 'on' | 'used' | 'hold' | 'fire';
      left: number;
      tag: string;
      eff: string;
      tip: string;
      card: string;
    }[];
    targets: { id: string; rel: string; name: string; enabled: boolean }[];
  };
  // 亦野诚子没有技能栏，换成一幅小画（src/ui/seikoFish.ts）：一根竹竿垂下几根钓线，钓到的鱼挂在钩上。
  // fish：钓到的鱼，一次鸣牌一条（碰、吃、明杠各是一种鱼）；need：满几条必和；
  // state：fishing 还没钓满 / full 钓满了、还没听牌（多垂下一枚金钩）/ biting 听牌了（金钩往下扯）/ landed 和了（金钩上挂着第四条鱼）
  hooks?: { fish: ('pon' | 'chi' | 'kan')[]; need: number; state: 'fishing' | 'full' | 'biting' | 'landed' };
  // 涉谷尧深没有技能栏，换成一条葡萄藤（src/ui/takamiVine.ts）：第一巡打出去的牌按种下的顺序一张张挂在藤上。
  // seeds：种下的牌；harvest：这一局是不是收获的局（葡萄熟了，牌发金光）；open：这一局的那一张还没种（藤上开着一朵花等它）
  vine?: { seeds: Kind[]; harvest: boolean; open: boolean };
  // 高鸭稳乃没有技能栏，换成一轮光轮（src/ui/shizunoHalo.ts）：轮上一圈火苗，一个深山标记点着一撮；轮子平时很淡，标记越多越显出来。
  // marks：深山标记；power、luck：别人能力不起作用、自己顺利的百分数；dora：是不是控制宝牌了；need：满几个起控制宝牌；mist：雾几级；
  // blocks：这一场挡了别人几次（只增不减，多了一次光轮就闪一下）；won：这一局她和了（光轮整个显出来）
  halo?: { marks: number; power: number; luck: number; dora: boolean; need: number; mist: number; blocks: number; won: boolean };
  // 福路美穗子没有技能栏，右眼挂在自己头像右下角原来挂小标签的地方（src/ui/mihokoEye.ts）。
  // state：can 能睁（一个「睁开右眼」按钮，按下去调 pressSkill）、wait 这一场还能睁、现在按不了（按钮灰着）、
  //   open 睁着（「右眼 N」小标签，left 是算上这一局还剩几局）、used 这一场睁过了（什么都不挂）；hands：睁开以后维持几局
  eye?: { state: 'can' | 'wait' | 'open' | 'used'; left: number; hands: number };
  // 弘世堇没有技能栏，自己头像右下角的「瞄准·某某」小标签就是按钮（src/ui/sumireAim.ts）。
  // name：瞄着的那家（还没瞄是 null，什么都不挂）；can：第一张打出去之前，点一下换成下一家（按下去调 pressSkill）；next：点了换成谁；
  // suit：猜那家多半会打哪一类牌（0 万、1 筒、2 索、3 字牌，sumireRead）；drawn：拉满弓了没有（听牌听到目标的孤张 2、听到那一类 1，sumireDrawn）
  aim?: { name: string | null; can: boolean; next: string; suit?: number | null; drawn?: number };
  // 龙门渊透华没有技能栏：四家点数变动多少，自己头像里的水就涨多高（src/ui/tokaWater.ts）。
  // moved：到现在为止四家点数变动了多少；max：变动多少进入治水；next：已经够了，下一局起治水；
  // on：治水中（头像里不放水，头像上挂原来的「治水」小标签，指着弹出说明，见 toka.ts 的 badgeTip）
  water?: { moved: number; max: number; next: boolean; on: boolean };
  // 一场比赛里几支画笔（爱丽丝）：没有技能栏，手绘板碎了以后手牌上面那一条撕开的纸上画成一支支可以点的画笔（药丸形），按下去调 pressSkill。ready 是现在能不能用
  brushes?: { left: number; max: number; ready: boolean };
  // 拖到头像上用的镜片（臼泽塞）：没有技能栏，镜片挂在自己头像上（lensDrag.ts 的 lensHangHtml）。max 枚里还剩 left 枚，这一局盯上了 target，
  // 现在能拖到 targets 这几家头像上（拖上去调 pressSkill(g, seat, String(座位))）
  lenses?: { max: number; left: number; target: number | null; targets: number[] };
  // 片冈优希没有技能栏：头像上挂一个塔可饼（src/ui/yuukiTaco.ts）。state：还没吃 ready、这一局吃了 now、吃过了 used；
  // east：这一局是东场；title、lines：指着（手机上点一下）弹出的说明。南场发牌前问吃不吃的那一句也挂在它旁边
  taco?: { state: 'ready' | 'now' | 'used'; east: boolean; title: string; lines: string[] };
  // 涅莉的七姐妹：技能栏摆 max 面骑士盾，还剩 left 名（碎掉的画成裂开的盾）；summoned：召唤出来了（站在她背后）
  knights?: { left: number; max: number; summoned: boolean };
  // 涅莉的运势曲线（技能栏画一条小曲线）：每一局的运势、红线多高、现在是第几局（东 1 是 0）、紫峰在哪一局；
  // now 是技能栏上一眼看得到的这一局：小字（正红、紫峰、运势）、大字（第 8 巡、好一点）、颜色（red / purple / up / down / flat）
  curve?: { luck: number[]; red: number; at: number; purple: number | null; now?: { head: string; main: string; kind: string } };
}
