import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';
import type { SlamStyle } from './slamMath';

// 每个角色用哪个底模，以及头发、眼睛要染成什么颜色。
// 底模是 VRoid 官方的 CC0 示例模型（见 README），颜色在加载后直接改贴图，不用另存模型。

export interface Look {
  model: string;
  hair: string;
  eyes: string;
  // 头发明暗对比，深色头发调低一些免得发灰
  hairContrast?: number;
  // 倒牌方式：wave 从左到右依次倒，slam 一起拍倒
  reveal?: 'wave' | 'slam';
  // 没事做时手放哪。不写就是 lap：正坐，双手放在腿上（现实里打牌只有出牌时才伸右手，平时手不上桌）。
  // edge 扶着桌沿、crossed 抱胸是早先按角色分的，现在没有角色在用，留着以后哪个角色要特别的坐姿再写
  pose?: RestPose;
  // 牌河和副露倒过来摆，方便对手看（松实玄、松实宥）
  upsideDown?: boolean;
  // 自摸砸牌用哪一套动作（tileSlam.ts）：不配就是通用的 press；hisa 是竹井久的摔牌
  slam?: SlamStyle;
  // 先占位、借别人的模型：头像、切入不用这个模型渲染的图，显示名字的最后一个字（素材页换了图的照样显示）
  borrowed?: boolean;
}

export type RestPose = 'edge' | 'lap' | 'crossed' | 'offscreen';

export const LOOKS: Record<string, Look> = {
  // 宫永咲：栗色短发、红褐色眼睛
  saki: { model: 'models/vroid-e.v2.glb', hair: '#8c4f36', eyes: '#a5492f', reveal: 'wave' },
  // 原村和：粉色长发、偏紫的粉色眼睛
  nodoka: { model: 'models/vroid-g.v2.glb', hair: '#f0a3bb', eyes: '#b86ea6', reveal: 'slam' },
  // 松实玄：黑色长发、红褐色眼睛
  kuro: { model: 'models/vroid-shino.v2.glb', hair: '#2b2326', eyes: '#8e3b2e', hairContrast: 0.5, reveal: 'slam', upsideDown: true },
  // 园城寺怜：深灰蓝短发、暗红色眼睛
  toki: { model: 'models/vroid-f.v2.glb', hair: '#353b4a', eyes: '#93333a', hairContrast: 0.6, reveal: 'wave' },
  // 大星淡：金色长发、金色眼睛
  awai: { model: 'models/vroid-g.v2.glb', hair: '#f0cf72', eyes: '#c99a2e', reveal: 'slam' },
  // 石户霞：黑色长发、紫色眼睛
  kasumi: { model: 'models/vroid-shino.v2.glb', hair: '#2a2433', eyes: '#7a5c9e', hairContrast: 0.5, reveal: 'wave' },
  // 天江衣：金色头发、红色眼睛
  koromo: { model: 'models/vroid-f.v2.glb', hair: '#efd27a', eyes: '#b83a3a', reveal: 'wave' },
  // 爱宕洋榎：先占位，借咲的模型换成深棕色头发、棕色眼睛
  hiroe: { model: 'models/vroid-e.v2.glb', hair: '#4a2c22', eyes: '#7a4e2a', hairContrast: 0.6, reveal: 'slam', borrowed: true },
  // 宫永照：先占位，借怜的短发模型换成红棕色头发、暗红色眼睛
  // 福路美穗子：先占位，借和的长发模型换成浅栗色头发、蓝色眼睛
  mihoko: { model: 'models/vroid-g.v2.glb', hair: '#a8784a', eyes: '#3f6fb8', reveal: 'wave', borrowed: true },
  // 涅莉：先占位，借淡的长发模型换成淡金色头发、红色眼睛（眼里有火）
  nelly: { model: 'models/vroid-g.v2.glb', hair: '#e9dcb0', eyes: '#c0392b', reveal: 'slam', borrowed: true },
  // 狮子原爽：先占位，借咲的短发模型换成深灰蓝色头发、灰蓝色眼睛
  sawaya: { model: 'models/vroid-e.v2.glb', hair: '#4a5068', eyes: '#5c7a8f', hairContrast: 0.6, reveal: 'wave', borrowed: true },
  teru: { model: 'models/vroid-f.v2.glb', hair: '#9a5a3c', eyes: '#8a3a2a', hairContrast: 0.7, reveal: 'slam', borrowed: true },
  // 片冈优希：先占位，借怜的短发模型换成浅棕色头发、棕色眼睛
  yuuki: { model: 'models/vroid-f.v2.glb', hair: '#c9925a', eyes: '#8a5a2a', reveal: 'slam', borrowed: true },
  // 松实宥：先占位，借玄的长发模型换成红棕色头发、红褐色眼睛；和玄一样牌河倒过来摆
  yu: { model: 'models/vroid-shino.v2.glb', hair: '#7a3a34', eyes: '#9a4a3a', hairContrast: 0.6, reveal: 'wave', upsideDown: true, borrowed: true },
  // 新子憧：先占位，借和的长发模型换成黑色头发、棕色眼睛
  ako: { model: 'models/vroid-g.v2.glb', hair: '#2e2628', eyes: '#7a5040', hairContrast: 0.5, reveal: 'slam', borrowed: true },
  // 亦野诚子：先占位，借咲的短发模型换成墨绿色头发、深绿色眼睛
  seiko: { model: 'models/vroid-e.v2.glb', hair: '#2f4a3e', eyes: '#3e6a50', hairContrast: 0.6, reveal: 'slam', borrowed: true },
  // 染谷真子：先占位，借咲的短发模型换成墨绿色头发、棕色眼睛
  mako: { model: 'models/vroid-e.v2.glb', hair: '#3c5a48', eyes: '#7a5a3a', hairContrast: 0.6, reveal: 'wave', borrowed: true },
  // 竹井久：先占位，借和的长发模型换成红棕色头发、灰绿色眼睛
  hisa: { model: 'models/vroid-g.v2.glb', hair: '#8a3a2e', eyes: '#5a7a6a', hairContrast: 0.6, reveal: 'slam', borrowed: true, slam: 'hisa' },
  // 末原恭子：先占位，借玄的长发模型换成黑色头发、深蓝色眼睛
  kyouko: { model: 'models/vroid-shino.v2.glb', hair: '#26242c', eyes: '#3a4a7a', hairContrast: 0.5, reveal: 'wave', borrowed: true },
  // 涉谷尧深：先占位，借怜的短发模型换成深棕色头发、深棕色眼睛
  takami: { model: 'models/vroid-f.v2.glb', hair: '#4a3328', eyes: '#5a3a2a', hairContrast: 0.6, reveal: 'wave', borrowed: true },
  // 二条泉：先占位，借咲的短发模型换成黑色头发、深棕色眼睛
  izumi: { model: 'models/vroid-e.v2.glb', hair: '#24222a', eyes: '#5a4030', hairContrast: 0.5, reveal: 'slam', borrowed: true },
  // 弘世堇：先占位，借玄的长发模型换成深蓝色头发、蓝灰色眼睛
  sumire: { model: 'models/vroid-shino.v2.glb', hair: '#2c3656', eyes: '#4a5a86', hairContrast: 0.5, reveal: 'wave', borrowed: true },
  // 江口夕：先占位，借怜的短发模型换成红棕色头发、棕色眼睛
  sera: { model: 'models/vroid-f.v2.glb', hair: '#6e3424', eyes: '#7a4a2a', hairContrast: 0.6, reveal: 'slam', borrowed: true },
  // 清水谷龙华：先占位，借和的长发模型换成墨绿偏黑的头发、灰绿色眼睛
  ryuuka: { model: 'models/vroid-g.v2.glb', hair: '#26332c', eyes: '#56705e', hairContrast: 0.5, reveal: 'wave', borrowed: true },
  // 神代小莳：先占位，借霞的长发模型换成深棕色头发、紫色眼睛
  komaki: { model: 'models/vroid-shino.v2.glb', hair: '#3a2a2a', eyes: '#7a5a9a', hairContrast: 0.5, reveal: 'wave', borrowed: true },
  // 姊带丰音：先占位，借霞的长发模型换成黑色头发、深紫色眼睛
  toyone: { model: 'models/vroid-shino.v2.glb', hair: '#1e1c24', eyes: '#5a4a7a', hairContrast: 0.5, reveal: 'slam', borrowed: true },
  // 小濑川白望：先占位，借和的长发模型换成银白色头发、灰蓝色眼睛
  shiromi: { model: 'models/vroid-g.v2.glb', hair: '#d6d8de', eyes: '#6a7a96', hairContrast: 0.4, reveal: 'wave', borrowed: true },
  // 爱丽丝：先占位，借和的长发模型换成金色头发、蓝色眼睛
  aislinn: { model: 'models/vroid-g.v2.glb', hair: '#e2c47a', eyes: '#4a78b8', hairContrast: 0.7, reveal: 'wave', borrowed: true },
  // 上重漫：先占位，借怜的短发模型换成深棕色头发、棕色眼睛
  suzu: { model: 'models/vroid-f.v2.glb', hair: '#4a2e22', eyes: '#8a5a32', hairContrast: 0.6, reveal: 'slam', borrowed: true },
  // 东横桃子：先占位，借和的长发模型换成蓝黑色头发、灰蓝色眼睛
  momo: { model: 'models/vroid-g.v2.glb', hair: '#2a3040', eyes: '#5a6a86', hairContrast: 0.5, reveal: 'wave', borrowed: true },
  // 白水哩：先占位，借和的长发模型换成深蓝灰色头发、蓝色眼睛
  rii: { model: 'models/vroid-g.v2.glb', hair: '#3a4258', eyes: '#4a6a9a', hairContrast: 0.5, reveal: 'slam', borrowed: true },
  // 鹤田姬子：先占位，借怜的短发模型换成棕色头发、棕色眼睛
  himeko: { model: 'models/vroid-f.v2.glb', hair: '#6a4430', eyes: '#8a5a3a', hairContrast: 0.6, reveal: 'wave', borrowed: true },
  // 高鸭稳乃：先占位，借玄的长发模型换成黑色头发、棕色眼睛
  shizuno: { model: 'models/vroid-shino.v2.glb', hair: '#221e1c', eyes: '#6a4a30', hairContrast: 0.5, reveal: 'slam', borrowed: true },
  // 花田煌：先占位，借咲的短发模型换成栗色头发、绿色眼睛
  // 鹿仓胡桃：先占位，借怜的短发模型换成深棕色头发、棕色眼睛
  kurumi: { model: 'models/vroid-f.v2.glb', hair: '#3a2620', eyes: '#6a4a36', hairContrast: 0.6, reveal: 'wave', borrowed: true },
  kirame: { model: 'models/vroid-e.v2.glb', hair: '#8a5a2e', eyes: '#4a7a4a', hairContrast: 0.6, reveal: 'slam', borrowed: true },
  // 鹭森灼：先占位，借咲的短发模型换成深棕色头发、棕色眼睛
  arata: { model: 'models/vroid-e.v2.glb', hair: '#3a2a24', eyes: '#6a4a3a', hairContrast: 0.6, reveal: 'slam', borrowed: true },
  // 龙门渊的四人：先占位
  // 龙门渊透华：借和的长发模型换成浅金色头发、蓝色眼睛
  toka: { model: 'models/vroid-g.v2.glb', hair: '#ecd88a', eyes: '#3f74c8', hairContrast: 0.7, reveal: 'slam', borrowed: true },
  // 井上纯：借咲的短发模型换成深棕色头发、深棕色眼睛
  jun: { model: 'models/vroid-e.v2.glb', hair: '#2c2420', eyes: '#5a4232', hairContrast: 0.5, reveal: 'slam', borrowed: true },
  // 泽村智纪：借霞的长发模型换成紫灰色头发、灰紫色眼睛
  tomoki: { model: 'models/vroid-shino.v2.glb', hair: '#4a4660', eyes: '#5e5a7e', hairContrast: 0.5, reveal: 'wave', borrowed: true },
  // 国广一：借怜的短发模型换成深蓝色头发、蓝色眼睛
  hajime: { model: 'models/vroid-f.v2.glb', hair: '#283050', eyes: '#4a6aa8', hairContrast: 0.5, reveal: 'wave', borrowed: true },
  // 风越、鹤贺、千里山、新道寺、姬松的新人：先占位
  // 吉留未春：借咲的短发模型换成深棕色头发、棕色眼睛
  miharu: { model: 'models/vroid-e.v2.glb', hair: '#4a3428', eyes: '#6a4a32', hairContrast: 0.6, reveal: 'wave', borrowed: true },
  // 文堂星夏：借怜的短发模型换成黑色头发、灰蓝色眼睛
  seika: { model: 'models/vroid-f.v2.glb', hair: '#24222a', eyes: '#4a5a7a', hairContrast: 0.5, reveal: 'wave', borrowed: true },
  // 深堀纯代：借霞的长发模型换成黑色头发、深棕色眼睛
  sumiyo: { model: 'models/vroid-shino.v2.glb', hair: '#1e1c20', eyes: '#4a3a2e', hairContrast: 0.5, reveal: 'slam', borrowed: true },
  // 池田华菜：借咲的短发模型换成橙棕色头发、金色眼睛（猫一样）
  kana: { model: 'models/vroid-e.v2.glb', hair: '#b8642e', eyes: '#c8a03a', hairContrast: 0.7, reveal: 'slam', borrowed: true },
  // 津山睦月：借怜的短发模型换成黑色头发、深蓝色眼睛
  mutsuki: { model: 'models/vroid-f.v2.glb', hair: '#22242e', eyes: '#3a4a6a', hairContrast: 0.5, reveal: 'wave', borrowed: true },
  // 妹尾佳织：借和的长发模型换成浅棕色头发、棕色眼睛
  kaori: { model: 'models/vroid-g.v2.glb', hair: '#a8805a', eyes: '#7a5a3a', hairContrast: 0.7, reveal: 'wave', borrowed: true },
  // 蒲原智美：借咲的短发模型换成金棕色头发、棕色眼睛
  satomi: { model: 'models/vroid-e.v2.glb', hair: '#c09a5a', eyes: '#7a5a32', hairContrast: 0.7, reveal: 'slam', borrowed: true },
  // 加治木由美：借霞的长发模型换成黑色头发、灰色眼睛
  yumi: { model: 'models/vroid-shino.v2.glb', hair: '#202024', eyes: '#5a5a62', hairContrast: 0.5, reveal: 'slam', borrowed: true },
  // 船久保浩子：借怜的短发模型换成深棕色头发、深棕色眼睛（戴眼镜的数据分析担当）
  hiroko: { model: 'models/vroid-f.v2.glb', hair: '#3a2a22', eyes: '#4a3a2e', hairContrast: 0.6, reveal: 'wave', borrowed: true },
  // 安河内美子：借和的长发模型换成黑色头发、紫色眼睛
  mieko: { model: 'models/vroid-g.v2.glb', hair: '#26222c', eyes: '#6a5a8a', hairContrast: 0.5, reveal: 'wave', borrowed: true },
  // 江崎仁美：借咲的短发模型换成棕色头发、绿色眼睛
  hitomi: { model: 'models/vroid-e.v2.glb', hair: '#6a4a32', eyes: '#4a7a5a', hairContrast: 0.6, reveal: 'wave', borrowed: true },
  // 真濑由子：借和的长发模型换成金棕色头发、棕色眼睛
  yuuko: { model: 'models/vroid-g.v2.glb', hair: '#c8945a', eyes: '#8a5a32', hairContrast: 0.7, reveal: 'wave', borrowed: true },
  // 爱宕娟慧：借洋榎同款的咲的短发模型换成深棕色头发、棕色眼睛
  kinue: { model: 'models/vroid-e.v2.glb', hair: '#4a2c22', eyes: '#7a4e2a', hairContrast: 0.6, reveal: 'slam', borrowed: true },
  // 永水的三人：先占位
  // 狩宿巴：借霞的长发模型换成黑发、红褐色眼睛
  tomoe: { model: 'models/vroid-shino.v2.glb', hair: '#1e1a22', eyes: '#8a4a4a', hairContrast: 0.5, reveal: 'wave', borrowed: true },
  // 泷见春：借和的长发模型换成黑发、深紫色眼睛
  haru: { model: 'models/vroid-g.v2.glb', hair: '#221c26', eyes: '#5a4a7a', hairContrast: 0.5, reveal: 'wave', borrowed: true },
  // 薄墨初美：借咲的短发模型换成浅棕色头发、紫色眼睛
  hatsumi: { model: 'models/vroid-e.v2.glb', hair: '#b8875a', eyes: '#7a4ab0', hairContrast: 0.6, reveal: 'slam', borrowed: true },
  // 辻垣内智叶：先占位，借霞的长发模型换成黑色头发、灰紫色眼睛（比赛时扎马尾、戴眼镜，占位模型做不出来）
  satoha: { model: 'models/vroid-shino.v2.glb', hair: '#1f1e26', eyes: '#55506e', hairContrast: 0.5, reveal: 'slam', borrowed: true },
  // 雀明华：先占位，借和的长发模型换成灰金色头发、红色眼睛（小阳伞占位模型做不出来）
  myeonghwa: { model: 'models/vroid-g.v2.glb', hair: '#cfc4a8', eyes: '#b23a48', hairContrast: 0.6, reveal: 'wave', borrowed: true },
  // 梅根·达文：先占位，借霞的长发模型换成黑色头发、深棕色眼睛（肤色、牛仔帽占位模型做不出来）
  megan: { model: 'models/vroid-shino.v2.glb', hair: '#17151a', eyes: '#3a2a22', hairContrast: 0.5, reveal: 'slam', borrowed: true },
  // 有珠山的四人：先占位
  // 本内成香：借咲的短发模型换成栗色头发、棕色眼睛
  naruka: { model: 'models/vroid-e.v2.glb', hair: '#7a4a32', eyes: '#7a5034', hairContrast: 0.6, reveal: 'wave', borrowed: true },
  // 桧森誓子：借和的长发模型换成金色头发、蓝灰色眼睛（个子高、金发）
  chikako: { model: 'models/vroid-g.v2.glb', hair: '#e2c46e', eyes: '#5a6a8a', hairContrast: 0.7, reveal: 'wave', borrowed: true },
  // 岩馆摇杏：借怜的短发模型换成深紫色头发、紫色眼睛
  yuan: { model: 'models/vroid-f.v2.glb', hair: '#3e2e4e', eyes: '#7a5a9a', hairContrast: 0.5, reveal: 'slam', borrowed: true },
  // 真屋由晖子：借和的长发模型换成浅金色长发、蓝色眼睛
  yukiko: { model: 'models/vroid-g.v2.glb', hair: '#efe2c0', eyes: '#4a6ab0', hairContrast: 0.6, reveal: 'wave', borrowed: true },
  // 臼泽塞：先占位，借咲的短发模型换成深棕色头发、棕色眼睛
  sae: { model: 'models/vroid-e.v2.glb', hair: '#4a3226', eyes: '#6a4a36', hairContrast: 0.6, reveal: 'wave', borrowed: true },
  // 「其他」那一页
  // 荒川憩（三箇牧）：先占位，借咲的短发模型换成红褐色短发、深红褐色眼睛（护士服占位模型做不出来）
  kei: { model: 'models/vroid-e.v2.glb', hair: '#86463f', eyes: '#7a3a34', hairContrast: 0.6, reveal: 'wave', borrowed: true },
};

// 牌桌上要用到的全部模型文件（游戏自带的）
export const MODEL_URLS = [...new Set(Object.values(LOOKS).map((l) => l.model))];

// 素材导入换上的 3D 模型（src/assets/layers.ts 推过来）：项目里 public/custom 的，和玩家自己导入的（盖过项目的）。
// 换了模型的角色不再染发色、眼睛（自己的模型本来就是对的颜色）
const modelLayers: { mine: Record<string, string>; project: Record<string, string> } = { mine: {}, project: {} };
export function setModelOverrides(layer: 'mine' | 'project', next: Record<string, string>): void {
  modelLayers[layer] = next;
}
export function modelOf(id: string): { url: string; custom: boolean } {
  const own = modelLayers.mine[id] ?? modelLayers.project[id];
  return own ? { url: own, custom: true } : { url: (LOOKS[id] ?? LOOKS.saki).model, custom: false };
}
// 先下载好的模型：自带的，加上项目里换上的（玩家自己导入的本来就在浏览器里，不用下载）
export const modelUrls = (): string[] => [...new Set([...MODEL_URLS, ...Object.values(modelLayers.project)])];

// 手模（淡的连招特写、出牌试用手模）：素材导入换了就用换上的
const handLayers: { mine: string | null; project: string | null } = { mine: null, project: null };
export function setHandOverride(layer: 'mine' | 'project', url: string | null): void {
  handLayers[layer] = url;
}
export const handOverride = (): string | null => handLayers.mine ?? handLayers.project;

// 头像的五种表情：平常、开心、难过、吃惊、认真
export const FACES = ['neutral', 'happy', 'sad', 'surprised', 'serious'] as const;
export type Face = (typeof FACES)[number];

// 头像和切入立绘的默认图片（scripts/render-portraits.mjs 用模型渲染出来的）。
// 没有默认图的是空字符串：<img src=""> 会马上触发 onerror 被拿掉，露出名字的最后一个字。
// 借模型占位的角色没有默认图；咲也空着（她原来的立绘像动画截图，公开发布前拿掉了），想用自己的图在“素材”页里换
const NO_ART: ReadonlySet<string> = new Set(['saki']);
// 不在 LOOKS 里的（新加的角色，借咲的模型）也没有默认图，不去要不存在的文件
const hasArt = (id: string): boolean => !!LOOKS[id] && !LOOKS[id].borrowed && !NO_ART.has(id);
export const defaultPortraitUrl = (id: string, face: Face): string => (hasArt(id) ? `portraits/${id}-${face}.webp` : '');
export const cutinUrl = (id: string): string => (hasArt(id) ? `portraits/${id}-cutin.webp` : '');

// 有手绘的角色，立直、鸣牌、和牌的切入（和结算画面）换成手绘图：立直用“认真”，鸣牌和和牌用“和牌”。
// 手绘图是横图，wide 为 true；没有手绘的用上面模型渲染的竖图。现在没有内置的手绘图
const CUTIN_ART: Record<string, { riichi?: string; win?: string }> = {};
export function defaultCutinArt(id: string, kind: string): { url: string; wide: boolean } {
  const art = CUTIN_ART[id];
  const k = kind === 'result' ? 'win' : kind;
  const url = k === 'riichi' ? art?.riichi : k === 'call' || k === 'kan' || k === 'win' ? art?.win : undefined;
  return url ? { url, wide: true } : { url: cutinUrl(id), wide: false };
}

// 换上的图，盖过上面的默认图。有三层，前面的盖过后面的：
//   mine 玩家自己用素材导入存在浏览器里的、playtest 试玩页“素材”页面里页面主人换的（src/ui/skins.ts 读写）、
//   project 项目里 public/custom 的（素材导入在本地开发时写进项目，src/assets/layers.ts 读）
// face 头像框平时的头像，blank 放铳和终局没拿第一时的“懵逼”，riichi 立直切入，call 鸣牌（吃碰杠）切入，
// win 和牌切入，ability 能力发动切入，eyes 能力发动的睁眼特写（不换就用 eyeDraw.ts 的眼睛模板现画），result 结算画面，power 能力发动时的头像（怜演算时眼睛发光）；
// skill-<技能 id> 是单个技能发动时放的动画（只有 Character.skillArts 里列的技能有，比如爽的每朵云、每个神威）；
// shut、half 是头像动画（src/ui/faceFx.ts）眨眼用的闭眼、半闭眼两张，叠在「头像」上面
export type SkinSlot = 'face' | 'blank' | 'power' | 'shut' | 'halfshut' | 'riichi' | 'call' | 'win' | 'ability' | 'eyes' | 'result' | `skill-${string}`;
export interface SkinArt {
  url: string;
  w: number;
  h: number;
  video?: boolean; // 视频（MP4、WebM），不是图
  sig?: string; // 这个文件的记号（大小、宽高，slots.ts 的 artSig）：照着某张头像做出来的图靠它认是不是还对得上
  base?: string; // 照着哪张头像做的（那张头像的 sig）。自己画的闭眼图没有
}
export type Skins = Record<string, Partial<Record<SkinSlot, SkinArt>>>;
export type SkinLayer = 'mine' | 'playtest' | 'project';
const SKIN_ORDER: SkinLayer[] = ['mine', 'playtest', 'project'];
const skinLayers: Record<SkinLayer, Skins> = { mine: {}, playtest: {}, project: {} };
export function setSkinLayer(layer: SkinLayer, next: Skins): void {
  skinLayers[layer] = next;
}
// 试玩页的素材页用这个
export function setSkins(next: Skins): void {
  setSkinLayer('playtest', next);
}
export function skinOf(id: string, slot: SkinSlot): SkinArt | undefined {
  for (const layer of SKIN_ORDER) {
    const art = skinLayers[layer][id]?.[slot];
    if (art) return art;
  }
  return undefined;
}

// 别的表情（开心、难过、吃惊）没单独换时：换过“头像”就一直用换上的头像，不在自带的渲染图和换上的图之间来回跳，
// 没有自带图的角色也不会一吃惊就变回名字的字。所以只换一张“头像”就够了
export function portraitUrl(id: string, face: Face): string {
  const own = face === 'neutral' ? skinOf(id, 'face') : face === 'surprised' ? (skinOf(id, 'blank') ?? skinOf(id, 'face')) : skinOf(id, 'face');
  return own?.url ?? defaultPortraitUrl(id, face);
}

// 眨眼用的两张（faceFx.ts）：和「头像」在同一层换上的闭眼、半闭眼。没换头像、没有闭眼图就是 null（不眨）；
// 照着头像自动做的（base 记着当时那张头像）在头像换过以后对不上，也不用，免得一眨眼闪出旧的脸
export function blinkArt(id: string): { face: string; shut: string; half?: string } | null {
  for (const layer of SKIN_ORDER) {
    const own = skinLayers[layer][id];
    const face = own?.face;
    if (!face) continue;
    const fits = (a: SkinArt | undefined): a is SkinArt => !!a && !a.video && (!a.base || a.base === face.sig);
    if (face.video || !fits(own.shut)) return null;
    return { face: face.url, shut: own.shut.url, ...(fits(own.halfshut) ? { half: own.halfshut.url } : {}) };
  }
  return null;
}

// 能力发动时的头像：没换图就用“认真”的表情（头像框另外发光）；换过“头像”就用换上的头像
export const defaultPowerPortraitUrl = (id: string): string => defaultPortraitUrl(id, 'serious');
export function powerPortraitUrl(id: string): string {
  return (skinOf(id, 'power') ?? skinOf(id, 'face'))?.url ?? defaultPowerPortraitUrl(id);
}

// 单个技能的动画，没换就是 undefined（发动时照常放“能力发动切入”）
export function skillArt(id: string, skill: string): SkinArt | undefined {
  return skinOf(id, `skill-${skill}`);
}

// 切入图：kind 是切入的种类（riichi、call、kan、win、ability），结算画面用 result
export function cutinArt(id: string, kind: string): { url: string; wide: boolean } {
  // 结算没单独换就用和牌的；鸣牌和和牌各管各的（只换了和牌切入，吃碰杠照旧是原版）
  const own =
    kind === 'riichi'
      ? skinOf(id, 'riichi')
      : kind === 'call' || kind === 'kan'
        ? skinOf(id, 'call')
        : kind === 'win'
          ? skinOf(id, 'win')
          : kind === 'ability'
            ? skinOf(id, 'ability')
            : kind === 'result'
              ? (skinOf(id, 'result') ?? skinOf(id, 'win'))
              : undefined;
  // 宽比高大一截的算横图，切入时画小一点、大字挪到旁边
  return own ? { url: own.url, wide: own.w > own.h * 1.1 } : defaultCutinArt(id, kind);
}

function hslToRgb(h: number, s: number, l: number, out: [number, number, number]): void {
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const ch = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  out[0] = Math.round(ch(h + 1 / 3) * 255);
  out[1] = Math.round(ch(h) * 255);
  out[2] = Math.round(ch(h - 1 / 3) * 255);
}

// 把贴图里的颜色换成目标色：保留原来的明暗纹理，色相和饱和度换成目标的
function colorize(src: CanvasImageSource & { width: number; height: number }, target: string, contrast: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const hsl = { h: 0, s: 0, l: 0 };
  new THREE.Color(target).getHSL(hsl, THREE.SRGBColorSpace);
  // 先算原图不透明部分的平均亮度
  let sum = 0;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 32) continue;
    sum += (Math.max(d[i], d[i + 1], d[i + 2]) + Math.min(d[i], d[i + 1], d[i + 2])) / 510;
    n++;
  }
  const avg = n ? sum / n : 0.5;
  const rgb: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const l = (Math.max(d[i], d[i + 1], d[i + 2]) + Math.min(d[i], d[i + 1], d[i + 2])) / 510;
    hslToRgb(hsl.h, hsl.s, THREE.MathUtils.clamp(hsl.l + (l - avg) * contrast, 0, 1), rgb);
    d[i] = rgb[0];
    d[i + 1] = rgb[1];
    d[i + 2] = rgb[2];
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

const TEXTURE_SLOTS = ['map', 'shadeMultiplyTexture'] as const;

// 把名字匹配 pattern 的材质的贴图染色。同一张贴图只处理一次
function recolor(vrm: VRM, pattern: RegExp, target: string, contrast: number): void {
  const done = new Map<THREE.Texture, THREE.Texture>();
  vrm.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!pattern.test(m.name)) continue;
      const mat = m as unknown as Record<string, THREE.Texture | null | undefined>;
      for (const slot of TEXTURE_SLOTS) {
        const tex = mat[slot];
        if (!tex?.image) continue;
        let next = done.get(tex);
        if (!next) {
          const canvas = colorize(tex.image, target, contrast);
          next = new THREE.CanvasTexture(canvas);
          next.flipY = tex.flipY;
          next.colorSpace = tex.colorSpace;
          next.wrapS = tex.wrapS;
          next.wrapT = tex.wrapT;
          next.channel = tex.channel;
          done.set(tex, next);
        }
        mat[slot] = next;
      }
      m.needsUpdate = true;
    }
  });
}

export function applyLook(vrm: VRM, look: Look): void {
  recolor(vrm, /HAIR/i, look.hair, look.hairContrast ?? 0.8);
  recolor(vrm, /EyeIris/i, look.eyes, 0.9);
}
