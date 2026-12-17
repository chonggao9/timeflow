// @ts-check
import { DAY_MS, addDays, startOfDay, startOfWeek } from './dateUtils.js';
import { translate } from '../i18n/translations.js';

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
  const t = (key, params = {}) => translate(lang, key, params);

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
      const label = current ? t('home.today') : new Date(start).toLocaleDateString(lang, { weekday: 'short' });
      return bucket(label, start, addDays(start, 1), current, index <= day);
    });
  }

  let monthsPerBar = 1;
  if (adaptiveHistory) {
    const firstTs = list.length
      ? list.reduce((earliest, row) => Math.min(earliest, getTimestamp(row)), Infinity)
      : startOfDay(now).getTime();
    // 按自然周计数，跨夏令时仍包含首尾两周。
    const first = new Date(firstTs);
    const weeks = 1 + Math.round((+startOfWeek(now) - +startOfWeek(first)) / (7 * DAY_MS));
    const months = (now.getFullYear() - first.getFullYear()) * 12 + now.getMonth() - first.getMonth() + 1;
    monthsPerBar = Math.max(1, Math.ceil(months / 8));
    if (weeks <= 12) {
      const weekStart = startOfWeek(now);
      const count = Math.max(4, weeks);
      return Array.from({ length: count }, (_, index) => {
        const offset = count - index - 1;
        const start = addDays(weekStart, -offset * 7);
        const label = offset === 0
          ? t('trend_thisWeek')
          : t('trend_weeksAgo', { n: offset });
        return bucket(label, start, addDays(start, 7), offset === 0);
      });
    }
  }

  return Array.from({ length: 8 }, (_, index) => {
    const offset = 7 - index;
    const year = now.getFullYear();
    const month = now.getMonth() - offset * monthsPerBar;
    const start = new Date(year, month + 1 - monthsPerBar, 1);
    const end = new Date(year, month + 1, 1);
    if (monthsPerBar > 1) {
      const stamp = (d) => `${d.getFullYear()}/${d.getMonth() + 1}`;
      const last = new Date(year, month, 1);
      return { ...bucket(stamp(last), +start, +end, offset === 0), fullLabel: `${stamp(start)} – ${stamp(last)}` };
    }
    const label = start.toLocaleString(lang, { month: 'short' });
    return bucket(label, Number(start), Number(end), offset === 0);
  });
}
