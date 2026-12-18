// @ts-check
/** 固定 24 小时的毫秒数。 */
export const DAY_MS = 86400000;

/**
 * 获取相对指定时间偏移若干自然日后的本地零点 (epoch ms)
 * @param {number | Date} [ts]
 * @param {number} [offset]
 * @returns {number}
 */
export function dayStart(ts = Date.now(), offset = 0) {
  const d = new Date(ts);
  if (offset) d.setDate(d.getDate() + offset);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * 增加或减少指定天数
 * @param {number | Date} ts
 * @param {number} days
 * @returns {number}
 */
export function addDays(ts, days) {
  const d = new Date(ts);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

/** @param {number | Date} date */
export function startOfDay(date) {
  return new Date(dayStart(date));
}

/** @param {number | Date} date */
export function startOfWeek(date) {
  const d = new Date(date);
  const offset = (d.getDay() + 6) % 7;
  return new Date(dayStart(d, -offset));
}

/** @param {number | Date} date */
export function startOfMonth(date) {
  const d = startOfDay(date);
  d.setDate(1);
  return d;
}

/**
 * 当前统计周期的当地起点。全量历史不设下限。
 * @param {number | Date} date
 * @param {string} range
 */
export function startOfCalendarRange(date, range) {
  switch (range) {
    case 'today': return dayStart(date);
    case 'week': return startOfWeek(date).getTime();
    case 'month': return startOfMonth(date).getTime();
    default: return -Infinity;
  }
}

/** @param {number | Date} value */
export function formatLocalTime(value) {
  const date = new Date(value);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/** @param {number | Date} value */
export function localDateKey(value) {
  const d = value instanceof Date ? value : new Date(value);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
