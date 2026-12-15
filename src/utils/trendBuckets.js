// @ts-check
import { DAY_MS, addDays, startOfDay, startOfWeek } from './dateUtils.js';

const WEEKDAYS = {
  zh: ['周一', '周二', '周三', '周四', '周五', '周六', '周日'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
};

/**
 * @template {{ timestamp?: number, startTime?: number }} T
 * @param {T[]} records
 * @param {string} range
 * @param {Date | number} nowInput
 * @param {string} lang
 * @param {boolean} [adaptiveHistory]
 */
export function buildTrendBuckets(records, range, nowInput, lang, adaptiveHistory = false) {
  const list = Array.isArray(records) ? records : [];
  const getTimestamp = (row) => row ? Number(row.timestamp || row.startTime) || 0 : 0;
  const now = new Date(nowInput);
  const zh = lang === 'zh';

  function bucket(label, startTs, endTs, isToday, isPast = true) {
    const records = list.filter((row) => {
      const ts = getTimestamp(row);
      return ts >= startTs && ts < endTs;
    });
    return { label, startTs, endTs, isToday, isPast, records };
  }

  if (range === 'today') {
    const hour = now.getHours();
    return Array.from({ length: 8 }, (_, index) => {
      const h = index * 3;
      const start = new Date(now).setHours(h, 0, 0, 0);
      const end = new Date(now).setHours(h + 3, 0, 0, 0);
      return bucket(`${h}h`, start, end, hour >= h && hour < h + 3, hour >= h);
    });
  }

  if (range === 'week') {
    const weekStart = startOfWeek(now);
    const day = (now.getDay() + 6) % 7;
    return Array.from({ length: 7 }, (_, index) => {
      const start = addDays(weekStart, index);
      const current = index === day;
      const label = current ? (zh ? '今天' : 'Today') : WEEKDAYS[zh ? 'zh' : 'en'][index];
      return bucket(label, start, addDays(start, 1), current, index <= day);
    });
  }

  if (adaptiveHistory) {
    const firstTs = list.length
      ? list.reduce((earliest, row) => Math.min(earliest, getTimestamp(row)), Infinity)
      : startOfDay(now).getTime();
    const weeks = Math.max(1, Math.ceil((now.getTime() - firstTs) / (7 * DAY_MS)));
    if (weeks <= 12) {
      const weekStart = startOfWeek(now);
      const count = Math.max(4, weeks);
      return Array.from({ length: count }, (_, index) => {
        const offset = count - index - 1;
        const start = addDays(weekStart, -offset * 7);
        const label = offset === 0
          ? (zh ? '本周' : 'This week')
          : (zh ? `${offset}周前` : `${offset}w ago`);
        return bucket(label, start, addDays(start, 7), offset === 0);
      });
    }
  }

  return Array.from({ length: 8 }, (_, index) => {
    const offset = 7 - index;
    const year = now.getFullYear();
    const month = now.getMonth() - offset;
    const start = new Date(year, month, 1);
    const end = new Date(year, month + 1, 1);
    const label = zh ? `${start.getMonth() + 1}月` : start.toLocaleString('en', { month: 'short' });
    return bucket(label, Number(start), Number(end), offset === 0);
  });
}
