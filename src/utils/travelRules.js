// @ts-check
import { dayStart, localDateKey } from './dateUtils.js';

export const UNNAMED = '未命名';

export function isPlaceholderName(name) {
  return !name || name === UNNAMED || name === '未知位置' || name === 'Unnamed' || name === 'Unknown';
}

export const TRIP_TIMEOUT_MS = 90 * 60 * 1000;
// 新模板首站没有到达路段。标记随原有字符串主键备份，不推断历史首站。
export const ROUTE_ORIGIN_PREFIX = 'tf-route-origin:';
export const LEGACY_TRIP_ID = 'legacy';
export const TRANSPORT_MODES = Object.freeze(/** @type {const} */ ([
  'walk', 'bike', 'drive', 'taxi', 'subway', 'transit', 'train', 'flight', 'boat',
]));

/**
 * 路段方式记在到达站。
 * @param {{mode?: string} | undefined} arrival
 */
export function segmentMode(arrival) {
  return TRANSPORT_MODES.find(mode => mode === arrival?.mode);
}

/** @param {{id?: string, mode?: string}} record @param {number} index */
export function recordedMode(record, index) {
  if (index === 0 && record.id?.startsWith(ROUTE_ORIGIN_PREFIX)) return undefined;
  return segmentMode(record);
}

/** @param {Array<{id?: string, mode?: string}>} records 按打卡时间升序排列。 */
export function primaryTripMode(records) {
  /** @type {Map<import('../types').TransportMode, number>} */
  const counts = new Map();
  for (let i = records.length > 1 ? 1 : 0; i < records.length; i++) {
    const mode = recordedMode(records[i], i);
    if (mode) counts.set(mode, (counts.get(mode) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/**
 * 连续打卡按本地自然日计数，今天尚未打卡时从昨天起算。
 * @param {Array<{timestamp: number}>} records
 * @param {number} [now]
 */
export function calculateCheckInStreak(records, now = Date.now()) {
  if (!Array.isArray(records) || records.length === 0) return 0;

  const days = new Set();
  for (const record of records) {
    if (!record?.timestamp) continue;
    const date = new Date(record.timestamp);
    if (!Number.isNaN(date.getTime())) days.add(localDateKey(date));
  }

  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  if (!days.has(localDateKey(day))) day.setDate(day.getDate() - 1);

  let streak = 0;
  while (days.has(localDateKey(day))) {
    streak++;
    day.setDate(day.getDate() - 1);
  }
  return streak;
}

/**
 * 按记录出现顺序分组，每组内按时间升序。历史页会把无行程 ID 的旧记录按当地日期拆分。
 * @template {{timestamp: number, tripId?: string | null}} T
 * @param {T[]} records
 * @param {{splitLegacyByDay?: boolean}} [options]
 */
export function groupTripRecords(records, { splitLegacyByDay = false } = {}) {
  /** @type {Map<string, T[]>} */
  const groups = new Map();
  for (const record of records || []) {
    const tripId = record.tripId || (splitLegacyByDay
      ? `${LEGACY_TRIP_ID}:${dayStart(record.timestamp)}`
      : LEGACY_TRIP_ID);
    const group = groups.get(tripId);
    if (group) group.push(record);
    else groups.set(tripId, [record]);
  }
  return [...groups].map(([tripId, records]) => {
    records.sort((a, b) => a.timestamp - b.timestamp);
    return { tripId, records, startTs: records[0].timestamp, endTs: records[records.length - 1].timestamp };
  });
}

/**
 * 按趟累计毫秒，展示时才舍入。
 * @param {{startTs: number, endTs: number}[]} trips
 */
export function travelSeconds(trips) {
  return trips.reduce((ms, trip) => ms + (trip.endTs - trip.startTs), 0) / 1000;
}
