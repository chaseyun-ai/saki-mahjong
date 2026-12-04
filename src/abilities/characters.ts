import { AWAI_SKILLS, awaiAbility } from './awai';
import { hiroeAbility } from './hiroe';
import { kasumiAbility } from './kasumi';
import { koromoAbility } from './koromo';
import { kuroAbility } from './kuro';
import { mihokoAbility } from './mihoko';
import { nellyAbility } from './nelly';
import { sakiAbility } from './saki';
import { SAWAYA_SKILLS, sawayaAbility } from './sawaya';
import { teruAbility } from './teru';
import { akoAbility } from './ako';
import { seikoAbility } from './seiko';
import { yuAbility } from './yu';
import { yuukiAbility } from './yuuki';
import { tokiAbility } from './toki';
import { makoAbility } from './mako';
import { hisaAbility } from './hisa';
import { kyoukoAbility } from './kyouko';
import { takamiAbility } from './takami';
import { nodokaAbility } from './nodoka';
import { momoAbility } from './momo';
import { setCosts } from './costs';
import { ryuukaAbility } from './ryuuka';
import { sumireAbility } from './sumire';
import { seraAbility } from './sera';
import { KOMAKI_GODS, komakiAbility } from './komaki';
import { ROKUYOU, toyoneAbility } from './toyone';
import { shiromiAbility } from './shiromi';
import { suzuAbility } from './suzu';
import { riiAbility } from './rii';
import { himekoAbility } from './himeko';
import { kirameAbility } from './kirame';
import { kurumiAbility } from './kurumi';
import { arataAbility } from './arata';
import { shizunoAbility } from './shizuno';
import { aislinnAbility } from './aislinn';
import { saeAbility } from './sae';
import { haruAbility } from './haru';
import { hatsumiAbility } from './hatsumi';
import { junAbility } from './jun';
import { tokaAbility } from './toka';
import { kanaAbility } from './kana';
import { kaoriAbility } from './kaori';
import { yumiAbility } from './yumi';
import { kinueAbility } from './kinue';
import { huiyuAbility } from './huiyu';
import { satohaAbility } from './satoha';
import { myeonghwaAbility } from './myeonghwa';
import { meganAbility } from './megan';
import { yukikoAbility } from './yukiko';
import { keiAbility } from './kei';
import type { Ability } from './types';

export interface AiStyle {
  mistakeRate: number; // 偶尔打出非最优牌的概率
  kanEager: boolean; // 能杠就杠
  rinshan?: boolean; // 宫永咲：听牌前留着杠（岭上牌能让手牌前进才提前杠），留着第四张和淡要送来的岭上牌
  keepDora: boolean; // 尽量不打宝牌
  useForesight: boolean; // 根据先见决定要不要鸣牌
  foresightRiichi: boolean; // 只在先见到立直后这一巡一发和得了（一发自摸或一发荣和）时才立直，否则默听
  foresightRead: boolean; // 一巡先见看得到这一巡谁会荣和她打的牌：不打那些牌，别的牌不按筋、壁估危险，不为防守弃和
  foresightShift?: boolean; // 一巡先见看到这一巡别人要和：鸣一手把摸牌顺序错开（鸣了就没人和才鸣，见 ai.ts 的 chooseCall）
  cornerKan: boolean; // 大星淡：等转角暗杠，之前不荣和、不拆暗刻
  suitFocus: boolean; // 石户霞：请神后先打别的花色，做绝掉的那门和字牌
  defensive: boolean; // 别人立直、自己没听牌就弃和（霞请神以后不算）
  haitei: boolean; // 天江衣：听牌后靠吃碰把海底挪到自己，海底不是自己的就不立直
  reads: boolean; // 爱宕洋榎：读得出别人听什么，不打别人和得了的牌
  trapWait: boolean; // 爱宕洋榎：听牌时挑引っ掛け（自己打过的牌的筋）的听法
  damaMin: number; // 有役、默听荣和至少这么多就不立直（0 是不看）
  mirror: boolean; // 宫永照：照魔镜看过以后读得出别人听什么（和 reads 一样防守）
  streak: boolean; // 宫永照：连和要一次比一次大（按点数；原来的天梯是正好和出下一层），接不上的先不和；默听、立直挑接得上的；要的打点小时小牌快和
  eye: boolean; // 福路美穗子：睁眼后，立直的人手里没有的花色当安全牌
  waves: boolean; // 涅莉：押了运势的局门清做大、不弃和，手里还有别的花色时不立直、牌不够大先不和；有运势时看得出谁听牌
  eastWind: boolean; // 片冈优希：东场（或吃了塔可饼）全力进攻，南场以防守为主；东场坐庄的烂听牌先默听等改良，不坐庄以和牌为先
  warm: boolean; // 松实宥：同样向听时留暖色牌，万子混一色能鸣
  speed: boolean; // 新子憧：能鸣就鸣；鸣过以后用距离感看谁听牌了
  fish: boolean; // 亦野诚子：能碰就碰，对子多时奔对对和；鸣满三次听牌了不弃和
  memory: boolean; // 染谷真子：读得出没有能力的人听什么，不打他们和得了的牌；留着染手的那门花色和字牌，染手能鸣
  badWait: boolean; // 竹井久：能听烂听牌（只等一种牌）就听烂的，听烂听牌时不因为听得窄就收
  disrupt: boolean; // 末原恭子：桌上有能力起作用的人时能鸣就鸣，打乱流向
  harvest: boolean; // 涉谷尧深：第一巡打三元牌（种下），最后一局（收获）留着种下的牌、不弃和
  clouds: boolean; // 狮子原爽：留住云、神威送来的牌，往混一色做、能鸣就鸣；发动的局牌小先默听等改良
  angel: boolean; // 原村和：变成天使和以后不再失误，读得出 8000 点以上的铳牌、不打它们
  sniper: boolean; // 弘世堇：听牌时挑听目标多余牌的打法；有役就默听，只和目标打的牌
  firepower: boolean; // 江口夕：从不默听、从不弃和，不到满贯先不和；不吃，只碰役牌；留着宝牌和役牌
  mugoku: boolean; // 清水谷龙华：无极天的局读得出别人听什么，不打放铳的牌，不放铳的牌照样往前打（不弃和）；看得出谁听牌了
  gods: boolean; // 神代小莳：按附身的神打（木花咲耶姬能杠就杠、不拆暗刻；须佐之男能碰就碰；天照读得出铳牌；稻荷神只按手里最多的那门做牌、不鸣牌；建御雷神不鸣牌、听牌就立直）
  rokuyou: boolean; // 姊带丰音：先负还能发动时默听，先负发动后听牌就追立、不弃和；副露两次以上、有役时能鸣就鸣（奔友引）
  dama: boolean; // 鹿仓胡桃：听牌从不立直（默听才有能力），被封印的局照常立直
  stealth: boolean; // 东横桃子：隐身之前听牌先默听，隐身以后再立直（别人不知道她立直了）
  bowling?: boolean; // 鹭森灼：留筒子，听牌时挑保龄球型的听法（四、六、七、八、九饼）
  mayoiga?: boolean; // 小濑川白望：迷途之家发动的那一次出牌照算出来的打（不立直），能自摸就自摸
  winds?: boolean; // 薄墨初美：风牌能碰就碰、能杠就杠，留着风牌；东北鸣出来以后奔小四喜，能鸣就鸣
  kuromame?: boolean; // 泷见春：别人立直以后不立直，能吃就吃（小牌快和）
  jam?: boolean; // 井上纯：别人立直了、牌山还多时，有役不退向听就鸣，用鸣牌错开流向
  scout?: boolean; // 船久保浩子：知道别人的能力，鸣牌打断（手绘板、一发巡的先见、立直的能力者、衣的海底），防守时能力者要的牌当危险牌
  beginner?: boolean; // 妹尾佳织：新手运拿到役满听牌的局只摸切、不鸣牌
  pin1?: boolean; // 爱宕娟慧：留着一筒
  twin: boolean; // 鹤田姬子：钥匙的那一局只照着那副牌打，先打不要的牌，不立直、不鸣牌、不荣和，等自摸
  iai?: boolean; // 辻垣内智叶：靠间合防守（只防真的听牌的人）；听牌时挑听立直家现物的听法；别人连庄的局，碰了能跳过庄家摸牌的就碰；第 3 局起照浩子的资料本打（scout）
  fuujin?: boolean; // 雀明华：照她的风算牌（单张场风当对子、南场的风对子会长成暗刻、风牌多就做混一色），自风暗刻不拆；唱着歌的局不退向听就鸣，不唱的局门前为主（鸣过了、一向听以内才鸣）
  duel?: boolean; // 梅根：自己听牌时看得出谁听牌。正好一家听牌就立直决斗；只有自己听、两家以上听时默听（没役、牌山不多了才立直）；伏着牌不立直
  leftHand?: boolean; // 真屋由晖子：左手的局门清、留宝牌、不鸣牌，一向听以内不弃和；荣和不到满贯不和，等自摸
  pushTenpai?: boolean; // 本内成香：听牌就推，有人立直也不收
  formalTenpai?: boolean; // 桧森誓子：牌山快摸完还没听牌，一鸣就听牌的就鸣（没役也鸣），凑形式听牌
  yakitori?: boolean; // 岩馆摇杏：一场还没和过，进了南场就鸣牌求快和
  gb?: boolean; // 郝慧宇：照国标番种打，先打番种用不到的牌，听牌挑国标番多的；不立直，只在鸣了日麻还有役时鸣，一向听以内照样推
  stopStreak?: boolean; // 荒川憩：别人连和（同一个人连着和了两局以上）的局，抢和小牌一发止住他：向听多也吃
}

export interface Character {
  id: string;
  name: string;
  school: string;
  color: string;
  // 团体赛选人的费用档位（1–5）：每队每档选一人，正好 15 费。档位只在这里改
  cost: number;
  ability: Ability | null;
  ai: AiStyle;
  // 素材页给这几个技能各留一个动画槽，发动时放这一段（name 和能力发动时出的字一样）
  // label、hint 是素材页上格子的名字和说明，不写按 name 来
  skillArts?: { id: string; name: string; label?: string; hint?: string }[];
  // 素材页「能力发动头像」这一格对这个人说的什么时候用（有第二形态的人：天使和、治水、美穗子睁眼）。不写用通用的说明
  powerHint?: string;
  // 没有能力的人的介绍（选人页、照魔镜里代替“无能力”的说明）
  note?: string;
}

export const baseAi: AiStyle = { mistakeRate: 0.08, kanEager: false, keepDora: false, useForesight: false, foresightRiichi: false, foresightRead: false, cornerKan: false, suitFocus: false, defensive: false, haitei: false, reads: false, trapWait: false, damaMin: 0, mirror: false, streak: false, eye: false, waves: false, eastWind: false, warm: false, speed: false, fish: false, memory: false, badWait: false, disrupt: false, harvest: false, clouds: false, angel: false, sniper: false, firepower: false, mugoku: false, gods: false, rokuyou: false, dama: false, stealth: false, twin: false };

export const CHARACTERS: Character[] = [
  {
    id: 'saki',
    cost: 5,
    name: '宫永咲',
    school: '清澄高中',
    color: '#d97a8f',
    ability: sakiAbility,
    ai: { ...baseAi, kanEager: true, rinshan: true },
  },
  {
    id: 'kuro',
    cost: 3,
    name: '松实玄',
    school: '阿知贺女子学院',
    color: '#c9873a',
    ability: kuroAbility,
    ai: { ...baseAi, keepDora: true },
  },
  {
    id: 'toki',
    cost: 4,
    name: '园城寺怜',
    school: '千里山女子',
    color: '#6f8fc9',
    ability: tokiAbility,
    // 原作里怜一立直就一发：她看得见这一巡，只在确定一发能和的时候才立直；看得见谁会荣和，不往别人的和了牌上打；
    // 看到别人这一巡要和，鸣一手把摸牌顺序错开
    ai: { ...baseAi, useForesight: true, foresightRiichi: true, foresightRead: true, foresightShift: true },
  },
  {
    id: 'nodoka',
    cost: 2,
    name: '原村和',
    school: '清澄高中',
    color: '#9b7fc4',
    ability: nodokaAbility,
    powerHint: '变成天使和以后头像框一直用这一张，框发光。竖图',
    skillArts: [
      { id: 'angel', name: '天使和', label: '天使形态动画', hint: '变身天使和的那一局开头放这一段。变身以后头像框换成“能力发动头像”。可以用 GIF 或视频（MP4、WebM，最长放 6 秒）' },
      { id: 'angel-win', name: '天使和和牌', label: '天使形态和牌动画', hint: '天使和荣和、自摸时放这一段，盖过“和牌切入”。可以用 GIF 或视频（MP4、WebM，最长放 6 秒）' },
    ],
    // 平时偶尔也会看漏，变成天使和以后不再失误
    ai: { ...baseAi, mistakeRate: 0.03, angel: true },
  },
  {
    id: 'awai',
    cost: 5,
    name: '大星淡',
    school: '白糸台高中',
    color: '#e3b23c',
    ability: awaiAbility,
    skillArts: AWAI_SKILLS.map(({ id, name }) => ({ id, name })),
    ai: { ...baseAi, cornerKan: true },
  },
  {
    id: 'kasumi',
    cost: 2,
    name: '石户霞',
    school: '永水女子',
    color: '#5a8f7b',
    ability: kasumiAbility,
    ai: { ...baseAi, suitFocus: true, defensive: true },
  },
  {
    id: 'koromo',
    cost: 5,
    name: '天江衣',
    school: '龙门渊高中',
    color: '#c0504d',
    ability: koromoAbility,
    ai: { ...baseAi, haitei: true },
  },
  {
    id: 'hiroe',
    cost: 3,
    name: '爱宕洋榎',
    school: '姬松高中',
    color: '#d9733f',
    ability: hiroeAbility,
    ai: { ...baseAi, reads: true, trapWait: true, damaMin: 3900 },
  },
  {
    id: 'teru',
    cost: 5,
    name: '宫永照',
    school: '白糸台高中',
    color: '#a8324a',
    ability: teruAbility,
    ai: { ...baseAi, mistakeRate: 0.03, mirror: true, streak: true },
  },
  {
    id: 'mihoko',
    cost: 3,
    name: '福路美穗子',
    school: '风越女子',
    color: '#3f9fb5',
    ability: mihokoAbility,
    // 睁开右眼的那几局头像框换成“能力发动头像”，和原村和的天使和一样
    powerHint: '睁开右眼的那几局（维持三局，连庄不算）头像框换成这一张，框发光。竖图，最好是睁着蓝色右眼的样子',
    skillArts: [
      { id: 'eye', name: '睁开右眼', label: '睁眼动画', hint: '睁开右眼的那一下放这一段，盖过“睁眼特写”。睁开以后的三局头像框换成“能力发动头像”。可以用 GIF 或视频（MP4、WebM，最长放 6 秒）' },
      { id: 'eye-win', name: '睁眼和牌', label: '睁眼和牌动画', hint: '右眼睁着的那几局荣和、自摸时放这一段，盖过“和牌切入”。可以用 GIF 或视频（MP4、WebM，最长放 6 秒）' },
    ],
    ai: { ...baseAi, mistakeRate: 0.02, defensive: true, eye: true },
  },
  {
    id: 'nelly',
    cost: 5,
    name: '涅莉·薇萨拉兹',
    school: '临海女子',
    color: '#c2185b',
    ability: nellyAbility,
    ai: { ...baseAi, mistakeRate: 0.03, waves: true },
  },
  {
    id: 'huiyu',
    cost: 2,
    name: '郝慧宇',
    school: '临海女子',
    color: '#2e8b7a',
    ability: huiyuAbility,
    // 番种：配完牌挑好番种；成：听牌而且国标够 8 番；食糊：和牌（粤语的“和了”）
    skillArts: [
      { id: 'fan', name: '番种', hint: '配完牌亮出番种牌' },
      { id: 'cheng', name: '成', hint: '听牌而且国标够 8 番' },
      { id: 'sik', name: '食糊', label: '食糊（和牌）', hint: '她和牌时代替“自摸”“荣和”' },
    ],
    ai: { ...baseAi, mistakeRate: 0.03, gb: true },
  },
  {
    id: 'satoha',
    cost: 4,
    name: '辻垣内智叶',
    school: '临海女子',
    color: '#3d4a78',
    ability: satohaAbility,
    // 居合：默听和牌的刀光；斩：和牌结束别人的连庄
    skillArts: [
      { id: 'iai', name: '居合', label: '居合（默听和牌）', hint: '她没立直和牌时，刀光之后放这一段' },
      { id: 'zan', name: '斬', label: '斩（断连庄）', hint: '她和牌结束别人的连庄' },
    ],
    // 全国个人赛第三，几乎不失误。有役、默听够 2600 点就不立直；别人立直时鸣牌消一发
    ai: { ...baseAi, mistakeRate: 0.01, damaMin: 2600, jam: true, iai: true },
  },
  {
    id: 'myeonghwa',
    cost: 4,
    name: '雀明华',
    school: '临海女子',
    color: '#8f86d9',
    ability: myeonghwaAbility,
    // 开嗓：歌唱起来的那一局开头；断风：对一家断风的那一局开头；风神和牌：唱着歌和牌
    skillArts: [
      { id: 'song', name: '开嗓', hint: '她开始唱歌的那一局开头放' },
      { id: 'cut', name: '断风', hint: '她对一家断风的那一局开头放' },
      { id: 'song-win', name: '风神和牌', label: '风神·和牌', hint: '她唱着歌和牌时放' },
    ],
    // 欧洲联赛排名第一。自风暗刻一番到手，放心鸣牌
    ai: { ...baseAi, mistakeRate: 0.03, fuujin: true },
  },
  {
    id: 'megan',
    cost: 3,
    name: '梅根·达文',
    school: '临海女子',
    color: '#c08a3e',
    ability: meganAbility,
    // 决斗：她立直向一家决斗时；击中：决斗的对手打出她的和了牌；暗阁：她盖下手牌走进暗阁的那一下
    skillArts: [
      { id: 'duel', name: '决斗', hint: '她立直向听牌的一家决斗时放' },
      { id: 'hit', name: '击中', label: '决斗·击中', hint: '决斗的对手打出她的和了牌时放' },
      { id: 'dark', name: '暗阁', hint: '她盖下手牌、走进暗阁时放' },
    ],
    // 喜欢断幺、役牌这种简单的牌，快听牌；决斗看准了才拔枪
    ai: { ...baseAi, mistakeRate: 0.04, duel: true },
  },
  {
    id: 'sawaya',
    cost: 5,
    name: '狮子原爽',
    school: '有珠山高中',
    color: '#7a8fa6',
    ability: sawayaAbility,
    skillArts: SAWAYA_SKILLS.map(({ id, name }) => ({ id, name })),
    ai: { ...baseAi, clouds: true },
  },
  // 有珠山高中：爽以外的四人（先锋成香、次锋誓子、中坚摇杏、副将由晖子、大将爽）
  {
    id: 'naruka',
    cost: 1,
    name: '本内成香',
    school: '有珠山高中',
    color: '#d895a8',
    ability: null,
    note: '没有能力。学麻将还不到一年，听牌快，可听了牌就冲，常常被人荣和。电脑的成香听了牌就推，有人立直也不收。',
    ai: { ...baseAi, mistakeRate: 0.06, pushTenpai: true },
  },
  {
    id: 'chikako',
    cost: 1,
    name: '桧森誓子',
    school: '有珠山高中',
    color: '#c9a64a',
    ability: null,
    note: '没有能力。三年级，在麻将部待得最久，家里是教会。是初学者，但最努力，三人里丢分最少。电脑的誓子别人立直就弃和；牌山快摸完还没听牌时，一鸣就听牌的就鸣（没役也鸣），凑个形式听牌躲流局罚符。',
    ai: { ...baseAi, mistakeRate: 0.06, defensive: true, formalTenpai: true },
  },
  {
    id: 'yuan',
    cost: 1,
    name: '岩馆摇杏',
    school: '有珠山高中',
    color: '#8f6fb8',
    ability: null,
    note: '没有能力。会做衣服（由晖子的偶像服就是她做的），运气差，但心态最稳。电脑的摇杏一场还没和过的话，进了南场就鸣牌求快和，小牌也和，不想一局都和不了。',
    ai: { ...baseAi, mistakeRate: 0.06, yakitori: true },
  },
  {
    id: 'yukiko',
    cost: 3,
    name: '真屋由晖子',
    school: '有珠山高中',
    color: '#a9bfe6',
    ability: yukikoAbility,
    skillArts: [
      { id: 'left', name: '左手', hint: '她换左手摸牌、手上亮起 𐤄 的时候放' },
      { id: 'left-win', name: '左手和牌', label: '左手·和牌', hint: '左手的那一局她和牌时放' },
    ],
    // 不用左手时也很强，很少失误；左手的局门清、留宝牌，等自摸
    ai: { ...baseAi, mistakeRate: 0.02, leftHand: true },
  },
  {
    id: 'yuuki',
    cost: 4,
    name: '片冈优希',
    school: '清澄高中',
    color: '#f0a020',
    ability: yuukiAbility,
    ai: { ...baseAi, eastWind: true },
  },
  {
    id: 'yu',
    cost: 3,
    name: '松实宥',
    school: '阿知贺女子学院',
    color: '#e0603a',
    ability: yuAbility,
    ai: { ...baseAi, mistakeRate: 0.05, warm: true },
  },
  {
    id: 'ako',
    cost: 3,
    name: '新子憧',
    school: '阿知贺女子学院',
    color: '#e86aa6',
    ability: akoAbility,
    ai: { ...baseAi, speed: true },
  },
  {
    id: 'seiko',
    cost: 2,
    name: '亦野诚子',
    school: '白糸台高中',
    color: '#3a8fd0',
    ability: seikoAbility,
    ai: { ...baseAi, fish: true },
  },
  {
    id: 'mako',
    cost: 2,
    name: '染谷真子',
    school: '清澄高中',
    color: '#3f8a5a',
    ability: makoAbility,
    ai: { ...baseAi, mistakeRate: 0.04, memory: true, damaMin: 3900 },
  },
  {
    id: 'hisa',
    cost: 3,
    name: '竹井久',
    school: '清澄高中',
    color: '#b5413f',
    ability: hisaAbility,
    ai: { ...baseAi, mistakeRate: 0.03, badWait: true },
  },
  {
    id: 'kyouko',
    cost: 2,
    name: '末原恭子',
    school: '姬松高中',
    color: '#5f6fa8',
    ability: kyoukoAbility,
    ai: { ...baseAi, mistakeRate: 0.02, disrupt: true, defensive: true, scout: true },
  },
  {
    id: 'takami',
    cost: 2,
    name: '涉谷尧深',
    school: '白糸台高中',
    color: '#8a6fb0',
    ability: takamiAbility,
    ai: { ...baseAi, harvest: true },
  },
  {
    id: 'izumi',
    cost: 1,
    name: '二条泉',
    school: '千里山女子',
    color: '#4f7fc4',
    ability: null,
    ai: { ...baseAi },
  },
  {
    id: 'sumire',
    cost: 2,
    name: '弘世堇',
    school: '白糸台高中',
    color: '#3e5a96',
    ability: sumireAbility,
    skillArts: [{ id: 'snipe', name: '狙击' }],
    ai: { ...baseAi, mistakeRate: 0.03, sniper: true },
  },
  {
    id: 'sera',
    cost: 2,
    name: '江口夕',
    school: '千里山女子',
    color: '#c2552e',
    ability: seraAbility,
    ai: { ...baseAi, mistakeRate: 0.05, firepower: true },
  },
  {
    id: 'ryuuka',
    cost: 3,
    name: '清水谷龙华',
    school: '千里山女子',
    color: '#4c7a62',
    ability: ryuukaAbility,
    skillArts: [
      { id: 'pillow', name: '怜的膝枕' },
      { id: 'mugoku', name: '无极天' },
    ],
    ai: { ...baseAi, mistakeRate: 0.03, mugoku: true },
  },
  {
    id: 'komaki',
    cost: 5,
    name: '神代小莳',
    school: '永水女子',
    color: '#b07ab8',
    ability: komakiAbility,
    // 神降下来、醒来、神乐各一格；天宇受卖命的那一格放神乐
    skillArts: [...KOMAKI_GODS.map(({ id, name }) => (id === 'uzume' ? { id, name: '神乐', label: '天宇受卖命·神乐' } : { id, name })), { id: 'wake', name: '醒来' }],
    ai: { ...baseAi, mistakeRate: 0.05, gods: true },
  },
  {
    id: 'toyone',
    cost: 4,
    name: '姊带丰音',
    school: '宫守女子',
    color: '#4a4a6a',
    ability: toyoneAbility,
    skillArts: ROKUYOU.map(({ id, name }) => ({ id, name })),
    ai: { ...baseAi, mistakeRate: 0.04, rokuyou: true },
  },
  {
    id: 'shiromi',
    cost: 2,
    name: '小濑川白望',
    school: '宫守女子',
    color: '#9aa6b8',
    ability: shiromiAbility,
    ai: { ...baseAi, mistakeRate: 0.04, mayoiga: true },
  },
  {
    id: 'kurumi',
    cost: 1,
    name: '鹿仓胡桃',
    school: '宫守女子',
    color: '#8a5a48',
    ability: kurumiAbility,
    ai: { ...baseAi, mistakeRate: 0.05, dama: true },
  },
  {
    id: 'aislinn',
    cost: 4,
    name: '爱丽丝',
    school: '宫守女子',
    color: '#d8b04c',
    ability: aislinnAbility,
    skillArts: [
      { id: 'sketch', name: '手绘板', hint: '配完牌、牌桌变成手绘板时放' },
      { id: 'shatter', name: '画板破碎', label: '手绘板·破碎', hint: '有人鸣牌、手绘板碎掉时放' },
      { id: 'redraw', name: '重绘', label: '画笔·重绘', hint: '用一支画笔再画一次时放' },
    ],
    ai: { ...baseAi, mistakeRate: 0.04 },
  },
  {
    id: 'suzu',
    cost: 2,
    name: '上重漫',
    school: '姬松高中',
    color: '#e0892f',
    ability: suzuAbility,
    skillArts: [{ id: 'burst', name: '爆发' }],
    ai: { ...baseAi, mistakeRate: 0.06 },
  },
  {
    id: 'momo',
    cost: 3,
    name: '东横桃子',
    school: '鹤贺学园',
    color: '#8c9aa8',
    ability: momoAbility,
    ai: { ...baseAi, mistakeRate: 0.04, stealth: true },
  },
  {
    id: 'rii',
    cost: 3,
    name: '白水哩',
    school: '新道寺女子',
    color: '#5b6fa8',
    ability: riiAbility,
    ai: { ...baseAi, mistakeRate: 0.04 },
  },
  {
    id: 'himeko',
    cost: 1,
    name: '鹤田姬子',
    school: '新道寺女子',
    color: '#d9809a',
    ability: himekoAbility,
    ai: { ...baseAi, mistakeRate: 0.05, twin: true },
  },
  {
    id: 'shizuno',
    cost: 4,
    name: '高鸭稳乃',
    school: '阿知贺女子学院',
    color: '#4f8a5b',
    ability: shizunoAbility,
    skillArts: [
      { id: 'mountain', name: '深山' },
      { id: 'mist', name: '雾更浓了', label: '深山·雾更浓', hint: '深山标记每多两个、牌山上的雾厚一级时放' },
    ],
    ai: { ...baseAi, mistakeRate: 0.05 },
  },
  {
    id: 'arata',
    cost: 3,
    name: '鹭森灼',
    school: '阿知贺女子学院',
    color: '#5a7fb8',
    ability: arataAbility,
    ai: { ...baseAi, mistakeRate: 0.06, bowling: true },
  },
  {
    id: 'kirame',
    cost: 1,
    name: '花田煌',
    school: '新道寺女子',
    color: '#e0a23a',
    ability: kirameAbility,
    ai: { ...baseAi },
  },
  {
    id: 'sae',
    cost: 2,
    name: '臼泽塞',
    school: '宫守女子',
    color: '#7a6a9a',
    ability: saeAbility,
    skillArts: [{ id: 'lens', name: '镜片', hint: '用镜片盯住一个人时放这一段' }],
    ai: { ...baseAi, mistakeRate: 0.05 },
  },
  {
    id: 'tomoe',
    cost: 1,
    name: '狩宿巴',
    school: '永水女子',
    color: '#c45a6a',
    ability: null,
    ai: { ...baseAi, mistakeRate: 0.04 },
  },
  {
    id: 'haru',
    cost: 2,
    name: '泷见春',
    school: '永水女子',
    color: '#6a5a8c',
    ability: haruAbility,
    ai: { ...baseAi, mistakeRate: 0.05, kuromame: true },
  },
  {
    id: 'hatsumi',
    cost: 4,
    name: '薄墨初美',
    school: '永水女子',
    color: '#8a4fc8',
    ability: hatsumiAbility,
    skillArts: [
      { id: 'kimon', name: '里鬼门', hint: '东风、北风都鸣出来、紫色的风开始聚集时放' },
      { id: 'kimon-win', name: '里鬼门和牌', label: '里鬼门·和牌', hint: '东北鸣出来以后和牌时放' },
    ],
    ai: { ...baseAi, mistakeRate: 0.05, winds: true },
  },
  {
    id: 'toka',
    cost: 3,
    name: '龙门渊透华',
    school: '龙门渊高中',
    color: '#3f86c8',
    ability: tokaAbility,
    powerHint: '治水以后头像框一直用这一张，框发光。竖图',
    // 治水一套素材：进入治水的动画、治水立直、治水和牌；治水以后头像框换成“能力发动头像”
    skillArts: [
      { id: 'chisui', name: '治水', label: '治水形态动画', hint: '进入治水的那一局开头放这一段。治水以后头像框换成“能力发动头像”。可以用 GIF 或视频（MP4、WebM，最长放 6 秒）' },
      { id: 'chisui-riichi', name: '治水立直', label: '治水形态立直动画', hint: '治水以后立直时放这一段，盖过“立直切入”。可以用 GIF 或视频（MP4、WebM，最长放 6 秒）' },
      { id: 'chisui-win', name: '治水和牌', label: '治水形态和牌动画', hint: '治水以后荣和、自摸时放这一段，盖过“和牌切入”。可以用 GIF 或视频（MP4、WebM，最长放 6 秒）' },
    ],
    // 常态是数字派，很少失误
    ai: { ...baseAi, mistakeRate: 0.03 },
  },
  {
    id: 'jun',
    cost: 2,
    name: '井上纯',
    school: '龙门渊高中',
    color: '#8a6a3a',
    ability: junAbility,
    skillArts: [{ id: 'flow', name: '错开流向', hint: '鸣牌、错开流向时放这一段' }],
    // 原作里是鸣牌派：能鸣就鸣（向听多也吃），别人立直了有役不退向听也鸣
    ai: { ...baseAi, mistakeRate: 0.05, speed: true, jam: true },
  },
  {
    id: 'tomoki',
    cost: 1,
    name: '泽村智纪',
    school: '龙门渊高中',
    color: '#6a6a9a',
    ability: null,
    // 网络麻将出身的数字派
    ai: { ...baseAi, mistakeRate: 0.03 },
  },
  {
    id: 'hajime',
    cost: 1,
    name: '国广一',
    school: '龙门渊高中',
    color: '#4a6aa8',
    ability: null,
    ai: { ...baseAi, mistakeRate: 0.05 },
  },
  // 风越女子：福路美穗子以外的四人（先锋美穗子、次锋未春、中坚星夏、副将纯代、大将华菜）
  {
    id: 'miharu',
    cost: 1,
    name: '吉留未春',
    school: '风越女子',
    color: '#5a8fc0',
    ability: null,
    ai: { ...baseAi, mistakeRate: 0.06 },
  },
  {
    id: 'seika',
    cost: 1,
    name: '文堂星夏',
    school: '风越女子',
    color: '#c06a8a',
    ability: null,
    ai: { ...baseAi, mistakeRate: 0.06 },
  },
  {
    id: 'sumiyo',
    cost: 1,
    name: '深堀纯代',
    school: '风越女子',
    color: '#6a7a5a',
    ability: null,
    ai: { ...baseAi, mistakeRate: 0.05 },
  },
  {
    id: 'kana',
    cost: 2,
    name: '池田华菜',
    school: '风越女子',
    color: '#e08a3a',
    ability: kanaAbility,
    ai: { ...baseAi, mistakeRate: 0.06 },
  },
  // 鹤贺学园：东横桃子以外的四人（先锋睦月、次锋佳织、中坚智美、副将桃子、大将由美）
  {
    id: 'mutsuki',
    cost: 1,
    name: '津山睦月',
    school: '鹤贺学园',
    color: '#5a6a8a',
    ability: null,
    ai: { ...baseAi, mistakeRate: 0.06 },
  },
  {
    id: 'kaori',
    cost: 1,
    name: '妹尾佳织',
    school: '鹤贺学园',
    color: '#d88aa8',
    ability: kaoriAbility,
    skillArts: [{ id: 'beginner', name: '新手运', hint: '配牌是役满听牌的那一局开头放这一段' }],
    // 完全的新手，常常看漏
    ai: { ...baseAi, mistakeRate: 0.15, beginner: true },
  },
  {
    id: 'satomi',
    cost: 1,
    name: '蒲原智美',
    school: '鹤贺学园',
    color: '#c8a25a',
    ability: null,
    ai: { ...baseAi, mistakeRate: 0.06 },
  },
  {
    id: 'yumi',
    // 南风战对随机能力者平均顺位 2.47，和 3 费一档
    cost: 3,
    name: '加治木由美',
    school: '鹤贺学园',
    color: '#3a4a6a',
    ability: yumiAbility,
    // 冷静的部长代理，很少失误
    ai: { ...baseAi, mistakeRate: 0.02 },
  },
  // 千里山女子：数据分析担当
  {
    id: 'hiroko',
    cost: 1,
    name: '船久保浩子',
    school: '千里山女子',
    color: '#7a5aa8',
    ability: null,
    note: '没有能力，是千里山的数据分析担当。看过所有对手的牌谱，知道每个能力者靠什么和牌：电脑的浩子会鸣牌打断手绘板、一发巡的先见、立直的能力者和衣的海底，防守时把能力者要的牌当成危险牌。玩家用浩子时，对手头像上的“资”能看到她的资料本。',
    ai: { ...baseAi, mistakeRate: 0.02, scout: true },
  },
  // 新道寺女子：次锋美子、中坚仁美
  {
    id: 'mieko',
    cost: 1,
    name: '安河内美子',
    school: '新道寺女子',
    color: '#8a7ab0',
    ability: null,
    ai: { ...baseAi, mistakeRate: 0.05 },
  },
  {
    id: 'hitomi',
    cost: 1,
    name: '江崎仁美',
    school: '新道寺女子',
    color: '#5a8a7a',
    ability: null,
    ai: { ...baseAi, mistakeRate: 0.05 },
  },
  // 姬松高中：次锋由子、副将娟慧
  {
    id: 'yuuko',
    cost: 1,
    name: '真濑由子',
    school: '姬松高中',
    color: '#d8a04a',
    ability: null,
    ai: { ...baseAi, mistakeRate: 0.05 },
  },
  {
    id: 'kinue',
    cost: 2,
    name: '爱宕娟慧',
    school: '姬松高中',
    color: '#b8603a',
    ability: kinueAbility,
    ai: { ...baseAi, mistakeRate: 0.04, pin1: true },
  },
  // 原作十三校以外的人：选人页放在「其他」那一页（schools.ts），school 照写她自己的学校
  // 荒川憩：北大阪三箇牧高中二年级，去年个人赛全国第二（一年级）。三箇牧团体赛输给千里山，只打个人赛
  {
    id: 'kei',
    cost: 4,
    name: '荒川憩',
    school: '三箇牧高中',
    color: '#f28b7d',
    ability: keiAbility,
    // 急救：攒满针、开局发动；一针：她和牌止住别人的连和
    skillArts: [
      { id: 'aid', name: '急救', hint: '攒满三针、开局发动时放这一段' },
      { id: 'shot', name: '一针', label: '一针（止住连和）', hint: '她和牌止住别人的连和时放' },
    ],
    // 全国第二，几乎不失误；PSP 里攻 4 守 1：听了牌就推，有人立直也不收。别人连和时鸣牌抢和小牌
    ai: { ...baseAi, mistakeRate: 0.02, pushTenpai: true, stopStreak: true },
  },
];

setCosts(Object.fromEntries(CHARACTERS.map((c) => [c.id, c.cost])));

export const characterById = (id: string): Character => {
  const c = CHARACTERS.find((x) => x.id === id);
  if (!c) throw new Error(`没有这个角色: ${id}`);
  return c;
};
