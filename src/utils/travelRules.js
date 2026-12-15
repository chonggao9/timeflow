// @ts-check
export const TRIP_TIMEOUT_MS = 90 * 60 * 1000;
export const LEGACY_TRIP_ID = 'legacy';
export const TRANSPORT_MODES = Object.freeze(/** @type {const} */ ([
  'walk', 'bike', 'drive', 'taxi', 'subway', 'transit', 'train', 'flight', 'boat',
]));

/**
 * 连续打卡按本地自然日计数，今天尚未打卡时从昨天起算。
 * @param {Array<{timestamp: number}>} records
 * @param {number} [now]
 */
export function calculateCheckInStreak(records, now = Date.now()) {
  if (!Array.isArray(records) || records.length === 0) return 0;

  const dayKey = (date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  const days = new Set();
  for (const record of records) {
    if (!record?.timestamp) continue;
    const date = new Date(record.timestamp);
    if (!Number.isNaN(date.getTime())) days.add(dayKey(date));
  }

  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  if (!days.has(dayKey(day))) day.setDate(day.getDate() - 1);

  let streak = 0;
  while (days.has(dayKey(day))) {
    streak++;
    day.setDate(day.getDate() - 1);
  }
  return streak;
}
