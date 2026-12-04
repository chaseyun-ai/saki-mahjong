import './setPaper.css';
import { CHARACTERS, type Character } from '../abilities/characters';
import type { Rules } from '../engine/game';
import type { Rng } from '../engine/rng';
import { SCHOOLS, membersOf } from './schools';
import type { DiscardFx, PondFx, RiichiFx } from './vary';
import { CONSOLE_SHAPES, type ConsoleShapeId, TABLE_STYLES, THEMES, type TableStyleId, type ThemeId, consoleShapeOf, skinTableColors } from './theme';

// 选人页右上角的两个设置面板：对局设置（规则、对手）和视觉设置（皮肤、牌桌视角、动画）。
// 改了马上记在浏览器里，点头像、按出场都照这里的设置开局

export interface MatchSettings {
  length: 'one' | 'east' | 'south';
  start: number;
  target: number;
  tobi: boolean;
  red: 0 | 3 | 4;
  kuitan: boolean;
  minHan: 1 | 2 | 4;
  // 公开手牌：别人的手牌亮着打（只是画面上看得见，电脑照旧不看别人的牌）
  open: boolean;
  // 摸牌路径（3D、2.5D 牌桌）：on 牌沿弧线从牌山飞进手里，off 在牌山上淡出、手里淡入，self 只有自己的飞
  drawPath: 'on' | 'off' | 'self';
  // 微变化：落桌声、电脑思考时间、出牌动作的快慢每次都差一点点，久玩不腻（vary.ts）
  vary: boolean;
  // 出牌的样子（vary.ts 的手风）：varied 是每个人照自己的手风换着来，其余是所有人都只用那一种
  discardFx: DiscardFx;
  // 立直宣言牌怎么放：同上
  riichiFx: RiichiFx;
  // 牌河摆得多齐：char 看角色（有人一丝不苟，有人东倒西歪），其余是所有人都一样
  pondFx: PondFx;
  // 和牌聚光灯（3D、2.5D 牌桌）：手牌一倒，上方几盏灯照着和了的那副牌，四周暗一点；默认关，照平时的光
  spotlight: boolean;
  // 和牌转镜头（3D、2.5D 牌桌）：别家和牌时镜头往他那边推过去看倒下的手牌；默认关，镜头不动
  winZoom: boolean;
  // 试做：大星淡连招自摸（双立直、转角暗杠、杠里）时，画面一角切进来一个漫画式的三角窗，特写她的手把整排牌逆着翻起来
  awaiCutIn: boolean;
  // 涉谷尧深的收获时期放哪一版：simple 简单版（南 4 局发完牌，葡萄园里正中一串葡萄化成牌，各自落进她的手牌，harvestCut.ts）；
  // full 完整版（照原作分镜：南 3 局收场的牌桌上她牌河里的牌化成光、变白沉进桌面，全屏抽芽、树冠上果子一串串长大转熟，她的手牌斜着滑进来、上方出字，harvestFull.ts）
  takamiHarvest: 'simple' | 'full';
  // 能力发动时的睁眼特写：斜着的长条格子里，这个人的眼睛猛地睁开（三种视角都放，几个人一起发动一人一格）。关了照旧：2.5D 放立绘切入，3D、2D 出字
  eyeShot: boolean;
  // 头像框动画（faceFx.ts）：换上的头像自己眨眼（要先在素材导入页给头像「做眨眼」）。关了头像不动
  faceFx: boolean;
  // 涅莉眼里的火（eyeFlame.ts、nellyFire.ts）：头像框、3D 模型的眼睛、睁眼特写里她的瞳孔是一团会动的白火，
  // 火多大看这一局的运势。关了照原来的样子（平常的瞳孔）
  nellyFire: boolean;
  // 对手：下家、对家、上家坐谁（角色 id），空的是随机
  opponents: string[];
  // 自己用龙门渊透华时开局就是治水（不用等点数变动 10 万）：选人页透华头像旁边的“常态 / 治水”切换
  chisui: boolean;
  // 自己用宫永咲时用加强版（暗里的助力更重、连杠局更多）：选人页咲头像旁边的“标准 / 加强”切换
  sakiStrong: boolean;
  // 自己用大星淡时用初版（连招不限点数、星符汇聚每次都凑得成）：选人页淡头像旁边的“重做 / 初版”切换
  awaiClassic: boolean;
  // 自己用涅莉时用初版（开场 10 点运势，押 1/2/3 点做 3 番–满贯/跳满/三倍满）：选人页涅莉头像旁边的“快慢 / 定巡 / 盲押 / 初版”切换
  nellyClassic: boolean;
  // 自己用涅莉时用盲押版（开场 3 点运势自动押最后三局；运势曲线版之前的重做）。nellyClassic 是 true 时照初版
  nellyBlind: boolean;
  // 自己用涅莉时用运势曲线的定巡版（正红都是第 7 巡立直、第 8 巡自摸；快慢版之前的曲线）。nellyClassic、nellyBlind 是 true 时照那两个
  nellyFixed: boolean;
  // 2.5D 牌桌的布局：classic 是原版；improved 是参考雀魂的试做版（只在改良里改，原版不动，试砸了就换回原版）
  layout: 'classic' | 'improved';
  // 改良布局里自己手牌的画法：B 没有透视、单独一层（雀魂那样）；C 同 B，牌往前倾、牌顶露得多
  hand: 'B' | 'C';
  // 俯视 2D（试做）自己手牌的大小：small / mid / large，倍数见 TOP_HAND_SCALE
  topHand: 'small' | 'mid' | 'large';
  topAlpha: 'solid' | 'light' | 'half' | 'clear';
  topTilt: 'up' | 'mid' | 'flat';
  // 一局结束以后的画面：classic 原版结算弹窗；staged 新结算（试做，照雀魂分几页：和牌、点数移动），只在 3D、2.5D 牌桌上
  result: 'classic' | 'staged';
  // 改良布局的自摸拍牌：hand 一只手夹着牌斜着举起来、牌面朝上拍在桌上；tile 不带手，牌自己跳起来拍下去
  slam: 'hand' | 'tile';
  // 通用拍牌时手牌什么时候倒：first 先倒再拍，lift 举牌的同时倒，slap 拍下去那一下跟着倒（试做，几种对比着看）
  slamOrder: 'first' | 'lift' | 'slap';
  // 通用的自摸动作用哪一套（各人自己有招牌动作的不管）：slap 拍牌；edge 边缘切（现实里的桌切：按着牌往自己这边划、磕在边上弹回来，手牌跟着倒）
  slamStyle: 'slap' | 'edge';
  // 换页面、上牌桌时的过场（transition.ts）：random 一筒和牌背随机轮着来；pin 只用一筒；tiles 只用牌背
  xfade: 'random' | 'pin' | 'tiles';
  // 牌桌四周的场地（3D、2.5D、俯视 2D 牌桌，ui3d/venue.ts）：auto 照这一场是什么比赛摆（单局在部室，团体赛、全国大赛在比赛会场，
  // 全国大赛的决赛上决赛舞台）；club / match / final 不管哪一场都摆这一种；off 是原来那样，桌子四周一片纯色
  venue: 'auto' | 'club' | 'match' | 'final' | 'off';
  // 技能栏（能力面板）的透明度：鼠标指着、手指点着的时候不透明。倍数见 SKILL_ALPHA
  skillAlpha: 'solid' | 'light' | 'half' | 'clear';
  // 技能栏自动隐藏：鼠标移开一会儿收成一个写着能力名的小标签，指着它（手机上点一下）再展开（skillDock.ts）
  skillHide: boolean;
}

export const SEAT_NAMES = ['下家', '对家', '上家'];

export const DEFAULT_SETTINGS: MatchSettings = {
  length: 'south',
  start: 25000,
  target: 30000,
  tobi: true,
  red: 4,
  kuitan: true,
  minHan: 1,
  open: false,
  drawPath: 'on',
  vary: true,
  discardFx: 'varied',
  riichiFx: 'varied',
  pondFx: 'char',
  spotlight: false,
  winZoom: false,
  awaiCutIn: true,
  takamiHarvest: 'simple',
  eyeShot: true,
  faceFx: true,
  nellyFire: true,
  opponents: ['', '', ''],
  chisui: false,
  sakiStrong: false,
  awaiClassic: false,
  nellyClassic: false,
  nellyBlind: false,
  nellyFixed: false,
  layout: 'classic',
  hand: 'B',
  topHand: 'mid',
  topAlpha: 'solid',
  topTilt: 'mid',
  result: 'classic',
  slam: 'hand',
  slamOrder: 'first',
  slamStyle: 'slap',
  xfade: 'random',
  venue: 'auto',
  skillAlpha: 'solid',
  skillHide: false,
};

const KEY = 'saki-match-settings';

export function loadSettings(): MatchSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (saved && typeof saved === 'object') {
      // 以前关了微变化的人牌河是一丝不苟的：牌河摆放还没选过，就接着整齐
      const pondFx = saved.vary === false && saved.pondFx === undefined ? { pondFx: 'neat' } : {};
      return sanitize({ ...DEFAULT_SETTINGS, ...pondFx, ...saved });
    }
  } catch {
    // 无痕模式之类读不到：用默认的
  }
  // 对手名单要另拷一份：改对手时不能连默认设置一起改掉
  return { ...DEFAULT_SETTINGS, opponents: [...DEFAULT_SETTINGS.opponents] };
}

export function saveSettings(s: MatchSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // 存不了就算了，下次还是默认的
  }
}

// 每一项能选的值；value 用字符串写在按钮上，点的时候再换回来
export interface Option {
  label: string;
  value: string;
}
interface Row {
  key: keyof MatchSettings;
  name: string;
  options: Option[];
  // 名字下面的一行小字说明
  note?: string;
}

// 尧深的收获时期放哪一版（视觉设置、收获时期测试的面板里都有）
export const HARVEST_VERSIONS: Option[] = [
  { label: '简单版', value: 'simple' },
  { label: '完整版', value: 'full' },
];

const onOff: Option[] = [
  { label: '开启', value: 'true' },
  { label: '关闭', value: 'false' },
];

const ROWS: Row[] = [
  {
    key: 'length',
    name: '局数',
    options: [
      { label: '一局', value: 'one' },
      { label: '东风', value: 'east' },
      { label: '半庄', value: 'south' },
    ],
  },
  {
    key: 'start',
    name: '起始点数',
    options: [25000, 50000, 100000].map((n) => ({ label: String(n), value: String(n) })),
  },
  { key: 'target', name: '一位必要点数', options: [] },
  { key: 'tobi', name: '击飞', options: onOff },
  {
    key: 'red',
    name: '赤宝牌',
    options: [
      { label: '关闭', value: '0' },
      { label: '三赤', value: '3' },
      { label: '四赤', value: '4' },
    ],
  },
  { key: 'kuitan', name: '食断', options: onOff },
  {
    key: 'minHan',
    name: '番缚',
    options: [
      { label: '一番缚', value: '1' },
      { label: '二番缚', value: '2' },
      { label: '四番缚', value: '4' },
    ],
  },
  { key: 'open', name: '公开手牌', options: onOff, note: '别人的手牌亮着打，电脑照旧不看' },
  {
    key: 'drawPath',
    name: '摸牌路径',
    note: '3D、2.5D 牌桌：牌从牌山飞进手里',
    options: [
      { label: '开启', value: 'on' },
      { label: '关闭', value: 'off' },
      { label: '仅自己', value: 'self' },
    ],
  },
  {
    key: 'xfade',
    name: '过场动画',
    note: '换页面、上牌桌时的过场；随机是一筒和牌背轮着来',
    options: [
      { label: '随机', value: 'random' },
      { label: '一筒', value: 'pin' },
      { label: '牌背', value: 'tiles' },
    ],
  },
  { key: 'vary', name: '微变化', options: onOff, note: '落桌声、出牌快慢、电脑想多久每次差一点点' },
  // （出牌动作只剩平放一种了，这一项不再显示；设置里的 discardFx 留着，旧存档读进来不出错）
  {
    key: 'riichiFx',
    name: '立直宣言',
    note: '立直宣言牌怎么放。多样是每个人照自己的手风换着来；重拍是原来的那一种',
    options: [
      { label: '多样', value: 'varied' },
      { label: '重拍', value: 'place' },
      { label: '转横', value: 'turn' },
      { label: '横推', value: 'brake' },
    ],
  },
  {
    key: 'pondFx',
    name: '牌河摆放',
    note: '看角色是各人不一样：有人一丝不苟，有人东倒西歪；选了哪一种，所有人都一样',
    options: [
      { label: '看角色', value: 'char' },
      { label: '整齐', value: 'neat' },
      { label: '自然', value: 'natural' },
      { label: '随手', value: 'loose' },
      { label: '凌乱', value: 'messy' },
    ],
  },
  { key: 'spotlight', name: '和牌聚光灯', options: onOff, note: '3D、2.5D 牌桌：手牌一倒，上方几盏灯照着和了的牌，四周暗一点' },
  { key: 'winZoom', name: '和牌转镜头', options: onOff, note: '3D、2.5D 牌桌：别家和牌时镜头推过去看他的手牌' },
  { key: 'awaiCutIn', name: '淡的连招特写', options: onOff, note: '试做：大星淡连招自摸（双立直、转角暗杠、杠里）时，画面一角切进来漫画式的三角窗，特写她的手把整排牌逆着翻起来' },
  {
    key: 'takamiHarvest',
    name: '尧深的收获时期',
    note: '简单版：南四局发完牌，葡萄园里一串葡萄化成牌，落进她的手牌（约 6 秒）。完整版：照原作分镜，从南三局收场的牌桌演起，牌河里的牌化成光、沉进桌面，全屏看果子一串串长大、熟成绿提，她的手牌斜着滑进来（约 13 秒）',
    options: HARVEST_VERSIONS,
  },
  { key: 'eyeShot', name: '能力发动睁眼特写', options: onOff, note: '发动能力时斜着切进来一格眼睛特写，几个人一起发动就一人一格；关了照旧放立绘切入（2.5D）或出字' },
  { key: 'faceFx', name: '头像眨眼', options: onOff, note: '牌桌四角的头像框（2D、2.5D、俯视 2D）：换上的头像隔几秒眨一下眼。要先在素材导入页换好头像、点「做眨眼」；没做过的头像不动' },
  {
    key: 'nellyFire',
    name: '涅莉眼中的火',
    options: onOff,
    note: '涅莉的瞳孔是一团会动的白火：运势越好烧得越旺，自己的涅莉到了正红那一局换成高一截的红火（紫峰那一局是紫火），和了那一下变成金色，被封印就灭。3D 模型、睁眼特写里都有；头像框上要先给换上的头像「做眨眼」才知道眼睛在哪。别人的涅莉押了多少看不出来，只看得到平常的火',
  },
  {
    key: 'venue',
    name: '牌桌环境',
    note: '牌桌四周摆什么。自动：平时在部室，团体赛、全国大赛在比赛会场，全国大赛的决赛上决赛舞台；关闭是原来的纯色背景',
    options: [
      { label: '自动', value: 'auto' },
      { label: '部室', value: 'club' },
      { label: '比赛会场', value: 'match' },
      { label: '决赛舞台', value: 'final' },
      { label: '关闭', value: 'off' },
    ],
  },
  {
    key: 'layout',
    name: '2.5D 布局',
    note: '改良是参考雀魂的试做版，随时可以换回原版',
    options: [
      { label: '原版', value: 'classic' },
      { label: '改良（试做）', value: 'improved' },
    ],
  },
  {
    key: 'hand',
    name: '改良布局的手牌',
    note: 'B 张张一样、牌顶露一条；C 牌往前倾、牌顶露得多',
    options: [
      { label: 'B 正对', value: 'B' },
      { label: 'C 前倾', value: 'C' },
    ],
  },
  {
    key: 'topHand',
    name: '俯视 2D 的手牌',
    note: '自己手牌的大小（牌大了镜头会退远一点，整张桌子跟着小一点）',
    options: [
      { label: '小', value: 'small' },
      { label: '中', value: 'mid' },
      { label: '大', value: 'large' },
    ],
  },
  {
    key: 'topTilt',
    name: '俯视 2D 手牌倾斜',
    note: '自己的手牌往后躺多少：竖一点看得到牌的厚度，躺平最像 2D',
    options: [
      { label: '竖一点', value: 'up' },
      { label: '斜着', value: 'mid' },
      { label: '躺平', value: 'flat' },
    ],
  },
  {
    key: 'topAlpha',
    name: '俯视 2D 手牌透明度',
    note: '手牌透一点，能看见压在下面的牌桌；鼠标指着的那张不透明',
    options: [
      { label: '不透明', value: 'solid' },
      { label: '稍透', value: 'light' },
      { label: '半透', value: 'half' },
      { label: '很透', value: 'clear' },
    ],
  },
  {
    key: 'slam',
    name: '自摸动作',
    note: '改良布局自摸时：带手是一只手夹着牌斜着举起来、牌面朝上拍在桌上；不带手是牌自己跳起来拍下去',
    options: [
      { label: '带手', value: 'hand' },
      { label: '不带手', value: 'tile' },
    ],
  },
  {
    key: 'slamStyle',
    name: '通用自摸',
    note: '没有自己招牌动作的人自摸时：拍牌是举起来拍在桌上；边缘切是按着牌往自己这边一划、磕在边上（画面底边 / 桌框）弹回来，手牌跟着倒',
    options: [
      { label: '拍牌', value: 'slap' },
      { label: '边缘切', value: 'edge' },
    ],
  },
  {
    key: 'slamOrder',
    name: '自摸顺序',
    note: '通用拍牌时手牌什么时候倒（边缘切是磕完就倒；竹井久的照她自己那套，亮牌时倒）',
    options: [
      { label: '先倒后拍', value: 'first' },
      { label: '边举边倒', value: 'lift' },
      { label: '拍了再倒', value: 'slap' },
    ],
  },
  {
    key: 'skillAlpha',
    name: '技能栏透明度',
    note: '透一点能看见压在下面的牌桌；鼠标指着、手指点着的时候不透明',
    options: [
      { label: '不透明', value: 'solid' },
      { label: '稍透', value: 'light' },
      { label: '半透', value: 'half' },
      { label: '很透', value: 'clear' },
    ],
  },
  { key: 'skillHide', name: '技能栏自动隐藏', options: onOff, note: '鼠标移开一会儿收成一个写着能力名的小标签，指着它（手机上点一下）再展开' },
  {
    key: 'result',
    name: '结算画面',
    note: '新结算是试做：和牌、点数移动分页放，3D、2.5D 牌桌',
    options: [
      { label: '原版', value: 'classic' },
      { label: '新（试做）', value: 'staged' },
    ],
  },
];

// 俯视 2D 自己手牌放大几倍（table3d 的 View25.hand）
export const TOP_HAND_SCALE: Record<MatchSettings['topHand'], number> = { small: 1.2, mid: 1.45, large: 1.7 };
export const TOP_HAND_TILT: Record<MatchSettings['topTilt'], number> = { up: 50, mid: 70, flat: 86 };
export const TOP_HAND_ALPHA: Record<MatchSettings['topAlpha'], number> = { solid: 1, light: 0.8, half: 0.6, clear: 0.4 };
export const SKILL_ALPHA: Record<MatchSettings['skillAlpha'], number> = { solid: 1, light: 0.8, half: 0.6, clear: 0.35 };
// 技能栏的两项：视觉设置、局内的牌桌设置里都有
export const SKILL_KEYS: (keyof MatchSettings)[] = ['skillAlpha', 'skillHide'];

// 视觉设置里跟着牌桌视角走的几项：只列这个视角用得上的，免得选了没反应。
// 2.5D：布局（改良时再加改良专属的手牌、自摸几项）；俯视 2D：手牌大小；3D、2.5D、俯视 2D 都有牌桌环境、新结算；2D 都没有
export function viewKeys(mode: TableMode, s: MatchSettings): (keyof MatchSettings)[] {
  if (mode === '25d') return s.layout === 'improved' ? ['venue', 'layout', 'hand', 'slam', 'slamStyle', 'slamOrder', 'result'] : ['venue', 'layout', 'result'];
  if (mode === 'top') return ['venue', 'topHand', 'topTilt', 'topAlpha', 'result'];
  if (mode === '3d') return ['venue', 'result'];
  return [];
}

// 两个面板各管哪几项（存在同一份设置里）
const MATCH_KEYS: (keyof MatchSettings)[] = ['length', 'start', 'target', 'tobi', 'red', 'kuitan', 'minHan', 'open'];
// 出牌动作（discardFx）的那一行已经拿掉了，这里也不能再列它
const VISUAL_KEYS: (keyof MatchSettings)[] = ['xfade', 'drawPath', 'vary', 'riichiFx', 'pondFx', 'spotlight', 'winZoom', 'awaiCutIn', 'takamiHarvest', 'eyeShot', 'faceFx', 'nellyFire'];

// 按钮上写的值换回设置里的值
export function setOption(s: MatchSettings, key: string, value: string): void {
  const row = ROWS.find((r) => r.key === key);
  if (!row || !row.options.some((o) => o.value === value)) return;
  const v = value === 'true' ? true : value === 'false' ? false : /^\d+$/.test(value) ? Number(value) : value;
  (s as unknown as Record<string, unknown>)[key] = v;
}

// 一位必要点数自由输入：只要整百的正数，乱写的照默认
export function parseTarget(text: string): number {
  const n = Math.round(Number(text.replace(/[^\d]/g, '')) / 100) * 100;
  return n > 0 ? Math.min(n, 9_999_900) : DEFAULT_SETTINGS.target;
}

function sanitize(s: MatchSettings): MatchSettings {
  const out = { ...DEFAULT_SETTINGS };
  for (const r of ROWS) {
    if (r.key === 'target') continue;
    setOption(out, r.key, String(s[r.key]));
  }
  out.target = parseTarget(String(s.target));
  const ids = Array.isArray(s.opponents) ? s.opponents : [];
  out.opponents = [0, 1, 2].map((i) => (CHARACTERS.some((c) => c.id === ids[i]) ? ids[i] : ''));
  out.chisui = s.chisui === true;
  out.sakiStrong = s.sakiStrong === true;
  out.awaiClassic = s.awaiClassic === true;
  out.nellyClassic = s.nellyClassic === true;
  out.nellyBlind = s.nellyBlind === true;
  out.nellyFixed = s.nellyFixed === true;
  return out;
}

// 三个对手（下家、对家、上家）：选了的照选的坐，选了自己、重复的和“随机”从剩下的角色里随机抽
export function pickOpponents(s: MatchSettings, me: string, rng: Rng): Character[] {
  const taken = new Set([me]);
  const chosen = s.opponents.map((id) => {
    if (!id || taken.has(id)) return null;
    taken.add(id);
    return CHARACTERS.find((c) => c.id === id) ?? null;
  });
  const pool = rng.shuffle(CHARACTERS.filter((c) => !taken.has(c.id)));
  return chosen.map((c) => c ?? pool.pop()!);
}

function opponentsHtml(s: MatchSettings): string {
  const groups = SCHOOLS.map(
    (sc) => `<optgroup label="${sc.name}">${membersOf(sc.name).map((c) => `<option value="${c.id}">${c.name}</option>`).join('')}</optgroup>`,
  ).join('');
  return SEAT_NAMES.map((seat, i) => {
    const html = `<option value="">随机</option>${groups}`.replace(`value="${s.opponents[i]}"`, `value="${s.opponents[i]}" selected`);
    return `<label class="setup-seat"><span>${seat}</span><select class="setup-select" data-seat="${i}" aria-label="${seat}">${html}</select></label>`;
  }).join('');
}

export function rulesOf(s: MatchSettings): Partial<Rules> {
  return { target: s.target, tobi: s.tobi, red: s.red, kuitan: s.kuitan, minHan: s.minHan };
}

// 一排选项按钮：on 的那个亮着
export function optsHtml(ui: string, key: string, options: Option[], current: string): string {
  return options
    .map((o) => {
      const on = current === o.value;
      return `<button class="${on ? 'on' : ''}" aria-pressed="${on}" data-ui="${ui}" data-k="${key}" data-v="${o.value}">${o.label}</button>`;
    })
    .join('');
}

export function rowHtml(name: string, body: string, note?: string, cls = ''): string {
  return `<div class="setup-row${cls ? ` ${cls}` : ''}"><span class="setup-name">${name}${note ? `<small>${note}</small>` : ''}</span><div class="setup-opts">${body}</div></div>`;
}

export function settingRows(s: MatchSettings, keys: (keyof MatchSettings)[], ui = 'setup-opt'): string {
  return keys
    .map((k) => {
      const r = ROWS.find((x) => x.key === k);
      // ROWS 里拿掉了的项跳过，别让整个面板画不出来
      if (!r) return '';
      const body =
        r.key === 'target'
          ? `<input class="setup-input" id="setup-target" type="text" inputmode="numeric" value="${s.target}" aria-label="一位必要点数" /><span class="setup-unit">点</span>`
          : optsHtml(ui, r.key, r.options, String(s[r.key]));
      return rowHtml(r.name, body, r.note);
    })
    .join('');
}

// 设置的三页（对局、视觉、声音）共用一个外壳：标题「设置」，顶上三个分页，纸张的样子（主页便签上的齿轮打开）。
// 声音那页是 soundPanel.ts 自己的面板，点分页时两边互相换（data-ui="set-tab"）
export const SETTING_TABS = [
  { id: 'match', name: '对局' },
  { id: 'visual', name: '视觉' },
  { id: 'sound', name: '声音' },
];

// side：面板旁边另放的东西（视觉设置右边的牌桌预览）
export function panelHtml(kind: string, title: string, sub: string, body: string, actions: string, tabs = kind === 'match' || kind === 'visual', side = ''): string {
  const nav = tabs
    ? `<nav class="set-tabs" role="tablist" aria-label="设置分页">${SETTING_TABS.map((t) => `<button role="tab" aria-selected="${t.id === kind}" class="${t.id === kind ? 'on' : ''}" data-ui="set-tab" data-v="${t.id}">${t.name}</button>`).join('')}</nav>`
    : '';
  return `
    <div class="modal setup-modal set-modal" role="dialog" aria-modal="true" aria-label="${tabs ? `设置：${title}` : title}">
      <div class="setup set-panel set-${kind}${tabs ? ' set-paper' : ''}">
        <h2>${tabs ? '设置' : title}<small>${sub}</small><button class="set-x" data-ui="panel-close" aria-label="关闭">×</button></h2>
        ${nav}
        ${body}
        <div class="setup-actions">${actions}<button class="primary" data-ui="panel-close">完成</button></div>
      </div>${side}
    </div>`;
}

export const section = (name: string) => `<h3 class="set-sec">${name}</h3>`;

// 个人对局用的规则：一句话说清楚，显示在出场按钮旁边。窄的地方只放前半句（局数、点数）
export function ruleSummary(s: MatchSettings): { main: string; opp: string } {
  const len = { one: '一局', east: '东风', south: '半庄' }[s.length];
  const picked = s.opponents.filter(Boolean).length;
  return { main: `${len} · ${s.start / 10000} 万点`, opp: picked ? `指定 ${picked} 位对手` : '对手随机' };
}

// 对局设置：对手、规则、公开手牌
export function matchPanelHtml(s: MatchSettings): string {
  const opponents = `<div class="setup-row"><span class="setup-name">对手<small>空着的从其余角色里随机抽</small></span><div class="setup-opts setup-seats">${opponentsHtml(s)}</div></div>`;
  const body = section('对手') + opponents + section('规则') + settingRows(s, MATCH_KEYS.slice(0, -1)) + section('显示') + settingRows(s, MATCH_KEYS.slice(-1));
  return panelHtml('match', '对局设置', '个人对局照这里开局，团体赛按比赛规则', body, '<button data-ui="match-reset">恢复默认</button>');
}

export type TableMode = '25d' | '3d' | '2d' | 'top';
export const TABLE_MODES: { id: TableMode; name: string; note: string }[] = [
  { id: '25d', name: '2.5D', note: '从上往下看的 3D 牌桌' },
  { id: '3d', name: '3D 实验', note: '坐着人物，要先下载模型' },
  { id: '2d', name: '2D', note: '平面牌桌，最省电' },
  { id: 'top', name: '俯视 2D', note: '试做：2.5D 的牌桌从正上方看，像 2D 一样平铺，牌和牌山还带点立体' },
];

const MODE_KEY = 'saki-table-mode';

export function loadTableMode(): TableMode {
  try {
    const v = localStorage.getItem(MODE_KEY);
    if (TABLE_MODES.some((m) => m.id === v)) return v as TableMode;
  } catch {
    // 读不到就用默认的
  }
  return '25d';
}

export function saveTableMode(m: TableMode): void {
  try {
    localStorage.setItem(MODE_KEY, m);
  } catch {
    // 存不了就只管这一次
  }
}

// 视觉设置：界面皮肤（带桌布和牌背的小色样）、牌桌风格（桌面和仪表盘一套）、仪表盘形状、牌桌视角、摸牌路径、微变化、和牌聚光灯和转镜头；页面主人多一行素材
export function visualPanelHtml(s: MatchSettings, theme: ThemeId, mode: TableMode, skins: boolean, table: TableStyleId, shape: ConsoleShapeId = 'auto'): string {
  const themes = THEMES.map((t) => {
    const c = skinTableColors(t.id);
    const on = t.id === theme;
    return `<button class="set-theme${on ? ' on' : ''}" aria-pressed="${on}" data-ui="vis-theme" data-v="${t.id}" style="--f:${c.felt[1]};--b:${c.back};--a:${c.console.accent}"><i aria-hidden="true"></i>${t.name}</button>`;
  }).join('');
  const modeNote = TABLE_MODES.find((m) => m.id === mode)?.note;
  const modes = TABLE_MODES.map((m) => {
    const on = m.id === mode;
    return `<button class="${on ? 'on' : ''}" aria-pressed="${on}" data-ui="vis-mode" data-v="${m.id}">${m.name}</button>`;
  }).join('');
  // 牌桌风格：只写名字（原来名字前的小色样看不出是什么样子，还容易看岔）；点了以后右边出一张预览（tablePreview.ts），说明写在预览底下
  const tables = TABLE_STYLES.map((t) => {
    const on = t.id === table;
    return `<button class="set-table${on ? ' on' : ''}" aria-pressed="${on}" data-ui="vis-table" data-v="${t.id}">${t.name}</button>`;
  }).join('');
  // 仪表盘形状：每个按钮前画一个小图形（「跟牌桌走」画现在这套牌桌自己的形状）
  const shapeNote = CONSOLE_SHAPES.find((t) => t.id === shape)?.note;
  const shapes = CONSOLE_SHAPES.map((t) => {
    const on = t.id === shape;
    const f = t.id === 'auto' ? consoleShapeOf(table, 'auto') : t.id;
    return `<button class="set-theme set-shape${on ? ' on' : ''}" aria-pressed="${on}" data-ui="vis-shape" data-v="${t.id}"><i class="sh-${f}" aria-hidden="true"></i>${t.name}</button>`;
  }).join('');
  // 素材导入人人都有（存在自己的浏览器里，用不用随你）；试玩页的角色素材只有页面主人有
  const art =
    section('素材') +
    rowHtml('素材导入', '<button class="set-link" data-ui="assets">换头像、模型、语音、音乐 ›</button>', '存在这个浏览器里，只影响自己；能导出成素材包带走') +
    (skins ? rowHtml('角色素材', '<button class="set-link" data-ui="skins">换头像、切入图、语音 ›</button>', '试玩页，只有页面主人看得到') : '');
  const body = section('界面') + rowHtml('界面皮肤', themes, undefined, 'set-themes') + rowHtml('牌桌风格', tables, '点一下看预览', 'set-themes set-tables') + '<div class="tp-inline"></div>' + rowHtml('仪表盘形状', shapes, shapeNote, 'set-themes set-shapes') + rowHtml('牌桌视角', modes, modeNote) + settingRows(s, viewKeys(mode, s)) + section('技能栏') + settingRows(s, SKILL_KEYS) + section('动画') + settingRows(s, VISUAL_KEYS) + art;
  return panelHtml('visual', '视觉设置', '改了马上生效', body, '', true, '<aside class="tp-side" aria-label="牌桌预览"></aside>');
}
