export type HolidayId = 'new_year' | 'spring';

export interface HolidaySeason {
  id: HolidayId;
  badge: string;
  tooltip: string;
  blessings: readonly string[];
}

const NEW_YEAR_SEASON: HolidaySeason = {
  id: 'new_year',
  badge: '2027 元旦快乐',
  tooltip: '跨年雪景与安全屋元旦限定氛围（点击送出一句新年祝福）',
  blessings: [
    '🎆 2027 元旦快乐！愿你新的一年秒妹一枪过、开黑永不掉线！',
    '❄️ 跨年夜安全屋的篝火一直亮着，祝你和队友新岁平安顺遂！',
    '✨ 新年第一局就打神图！祝你三方图永不迷路、满血进救援载具！',
    '🍵 2027 新年快乐～ 外面尸潮再吵，安全屋里永远有热茶和满编队友。',
  ],
};

/**
 * 根据本地日期自动判断当前是否处于节假日氛围窗口：
 * - 元旦跨年季：12 月 29 日 ～ 1 月 5 日（过后自动静默关闭，无需发版维护）
 */
export function getActiveHoliday(now: Date = new Date()): HolidaySeason | null {
  const m = now.getMonth() + 1;
  const d = now.getDate();
  if ((m === 12 && d >= 29) || (m === 1 && d <= 5)) {
    return NEW_YEAR_SEASON;
  }
  return null;
}
