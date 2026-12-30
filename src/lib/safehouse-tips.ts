import { getActiveHoliday } from './holiday';

export interface SafehouseTipItem {
  category: string;
  text: string;
}

const NEW_YEAR_TIPS: readonly SafehouseTipItem[] = [
  { category: '2027 元旦快乐', text: '跨年夜安全屋的篝火一直亮着，祝你 2027 秒妹不翻车、开黑永不掉线！' },
  { category: '2027 元旦快乐', text: '新的一年，愿你的三方图永远满编、永远不迷路、永远没有紫黑格。' },
  { category: '2027 元旦快乐', text: '元旦假期通宵打图也别忘了喝口热茶，救援载具永远在终点等你。' },
  { category: '2027 元旦快乐', text: '2027 新年第一枪，送给躲在安全屋门口那只不长眼的 Jockey。' },
];

export const SAFEHOUSE_TIPS: readonly SafehouseTipItem[] = [
  // 1. 秒妹 / Witch 名场面
  { category: '秒妹名场面', text: '关掉手电、蹲下、切连喷、深呼吸——好了，现在全队陪你一起看黑白屏。' },
  { category: '秒妹名场面', text: '听见哭声请先关灯；如果你手里拿的是喷子，那当我没说，祝你一枪秒妹成功。' },
  { category: '秒妹名场面', text: '世界上最尴尬的距离：你自信冲上去秒妹，结果弹匣里只剩最后一发。' },
  // 2. 黑枪 / 递药 / 塑料队友情
  { category: '塑料队友情', text: '专家难度里最致命的特感，永远是站在你身后拿着连喷的队友。' },
  { category: '塑料队友情', text: '别问为什么我只有 1 滴血还不打药——打完药就不是高手了，快给我递瓶止痛药！' },
  { category: '塑料队友情', text: '燃瓶的正确用法：精准丢在正在砍 Tank 的近战队友脚下，帮他暖暖身子。' },
  { category: '塑料队友情', text: '医疗包留给最需要的人——比如此时此刻满血但顺手按了左键的你。' },
  { category: '塑料队友情', text: '队友被拖走时，先稳稳喝完手里的止痛药，再礼貌询问他需不需要救援。' },
  // 3. 特感与多特服日常
  { category: '特感日常', text: '永远不要低估 Jockey 对悬崖、火海和酸液池的执着。' },
  { category: '特感日常', text: 'Charger 正在前方拐角热身，建议全队站成一排方便它打保龄球。' },
  { category: '特感日常', text: '空中切舌、刀 Hunter 的高光时刻，通常都发生在没开录屏的那一局。' },
  { category: '特感日常', text: 'Tank 扔过来的不是石头，是带自动追踪的精确制导导弹。' },
  { category: '特感日常', text: '安全屋大门近在咫尺，而 Smoker 的舌头刚好长那么一米。' },
  // 4. 三方图专属痛点梗
  { category: '三方图日常', text: '多卷三方图已经在云端合包校验好了——这次进图，绝对不会满眼紫黑格和红色 ERROR。' },
  { category: '三方图日常', text: '在三方图里迷路半小时后，大家通常会发现开关就在刚出门左手边。' },
  { category: '三方图日常', text: '正在从安全屋仓库搬运地图包… 下完自动塞进 addons，不用再去网盘看 80 KB/s 的进度条了。' },
  { category: '三方图日常', text: '救援载具已经到达，请务必确认所有队友都上了车，别在门口跳舞了！' },
  // 5. 治愈向安全屋晚安语
  { category: '安全屋便签', text: '十五年过去了，幸好还有一帮人愿意陪你一起关上安全屋的门。' },
  { category: '安全屋便签', text: '深夜安全屋的篝火还亮着，打完这章救援，记得早点休息。' },
  { category: '安全屋便签', text: '外面尸潮再吵，安全屋里永远有热茶、弹药和满编的队友。' },
];

export function pickSafehouseTip(excludeText?: string): SafehouseTipItem {
  const holiday = getActiveHoliday();
  const pool: readonly SafehouseTipItem[] =
    holiday?.id === 'new_year' && Math.random() < 0.45 ? NEW_YEAR_TIPS : SAFEHOUSE_TIPS;
  if (pool.length <= 1) return pool[0];
  for (let tries = 0; tries < 6; tries++) {
    const item = pool[Math.floor(Math.random() * pool.length)];
    if (item.text !== excludeText) return item;
  }
  const idx = pool.findIndex((t) => t.text === excludeText);
  return pool[(idx + 1) % pool.length];
}
