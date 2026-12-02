import { Solar } from 'lunar-javascript';

const LUNAR_MONTH_NAMES: Record<number, string> = {
  1: '正月',
  2: '二月',
  3: '三月',
  4: '四月',
  5: '五月',
  6: '六月',
  7: '七月',
  8: '八月',
  9: '九月',
  10: '十月',
  11: '十一月',
  12: '十二月',
};

const SOLAR_TERM_TW_MAP: Record<string, string> = {
  小寒: '小寒',
  大寒: '大寒',
  立春: '立春',
  雨水: '雨水',
  惊蛰: '驚蟄',
  驚蟄: '驚蟄',
  春分: '春分',
  清明: '清明',
  谷雨: '穀雨',
  穀雨: '穀雨',
  立夏: '立夏',
  小满: '小滿',
  小滿: '小滿',
  芒种: '芒種',
  芒種: '芒種',
  夏至: '夏至',
  小暑: '小暑',
  大暑: '大暑',
  立秋: '立秋',
  处暑: '處暑',
  處暑: '處暑',
  白露: '白露',
  秋分: '秋分',
  寒露: '寒露',
  霜降: '霜降',
  立冬: '立冬',
  小雪: '小雪',
  大雪: '大雪',
  冬至: '冬至',
};

export interface TaiwanLunarInfo {
  monthLabel: string; // 例如：十月、閏六月、正月
  dayLabel: string; // 例如：初一、廿四、三十
  shortLabel: string; // 月曆格內精簡顯示：初一顯示月份名，其餘顯示農曆日
  fullLabel: string; // 完整顯示：農曆十月廿四
  solarTerm: string | null; // 24 節氣（繁體中文），非節氣日為 null
  isFirstDay: boolean;
}

/**
 * 取得指定國曆日期之台灣繁體農曆資訊與 24 節氣
 * @param year 西元年 (e.g. 2026)
 * @param month 國曆月 (1-12)
 * @param day 國曆日 (1-31)
 */
export function getTaiwanLunarInfo(
  year: number,
  month: number,
  day: number
): TaiwanLunarInfo {
  const lunar = Solar.fromYmd(year, month, day).getLunar();
  const rawMonth = lunar.getMonth();
  const isLeap = rawMonth < 0;
  const absMonth = Math.abs(rawMonth);
  const monthName = LUNAR_MONTH_NAMES[absMonth] || `${absMonth}月`;
  const monthLabel = `${isLeap ? '閏' : ''}${monthName}`;

  const dayNum = lunar.getDay();
  const dayLabel = lunar.getDayInChinese();
  const isFirstDay = dayNum === 1;

  const rawJieQi = lunar.getJieQi();
  const solarTerm = rawJieQi
    ? (SOLAR_TERM_TW_MAP[rawJieQi] ?? rawJieQi)
    : null;

  return {
    monthLabel,
    dayLabel,
    shortLabel: isFirstDay ? monthLabel : dayLabel,
    fullLabel: `農曆${monthLabel}${dayLabel}`,
    solarTerm,
    isFirstDay,
  };
}

export function getTaiwanLunarInfoFromDateStr(
  dateStr: string
): TaiwanLunarInfo | null {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  return getTaiwanLunarInfo(parts[0], parts[1], parts[2]);
}

const WEEKDAY_LABELS = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];

export function getWeekdayInfoFromDateStr(dateStr: string): {
  label: string;
  isWeekend: boolean;
} {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return { label: '', isWeekend: false };
  }
  const dow = new Date(parts[0], parts[1] - 1, parts[2]).getDay();
  return {
    label: WEEKDAY_LABELS[dow] || '',
    isWeekend: dow === 0 || dow === 6,
  };
}
