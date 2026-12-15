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
