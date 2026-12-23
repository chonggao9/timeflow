// @ts-check
import { translate } from '../i18n/translations.js';
import { groupTripRecords, ROUTE_ORIGIN_PREFIX, LEGACY_TRIP_ID, TRIP_TIMEOUT_MS, UNNAMED, isPlaceholderName } from './travelRules.js';

// ---- 基础统计 ----
function median(sorted) {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function filterOutliers(sorted) {
  if (sorted.length < 4) return sorted;
  const q1 = sorted[Math.floor(sorted.length * 0.25)];
  const q3 = sorted[Math.floor(sorted.length * 0.75)];
  const iqr = q3 - q1;
  return sorted.filter(v => v <= q3 + 1.5 * iqr);
}

// ---- 地名占位与业务常量 ----
export { UNNAMED, isPlaceholderName };

// ---- 地点聚类 ----
// 有真名优先按名字归并（改地名立即生效、一个点多个名字各自成条）；占位名（未命名）且
// 有坐标仍按坐标格点（约 0.005° ≈ 550m 一格）分开，避免一堆"未命名"坍缩成一团。
/**
 * @param {Partial<import('../types').TravelRecord> | null | undefined} r
 * @returns {string}
 */
export function placeKey(r) {
  const name = r?.locationName;
  if (name && !isPlaceholderName(name)) return `n:${name}`;
  if (r && typeof r.lat === 'number' && typeof r.lng === 'number') {
    return `g:${Math.round(r.lat * 200)}:${Math.round(r.lng * 200)}`;
  }
  return `n:${name || UNNAMED}`;
}

// 真名已完整包含在地点键中，坐标格点只对应占位名。
/** @param {string} key */
function placeLabel(key) {
  const name = key.startsWith('n:') ? key.slice(2) : '';
  return isPlaceholderName(name) ? UNNAMED : name;
}

// ---- 路段统计 ----
/** @param {Array<import('../types').TravelRecord | {mode: 'focus'}>} allRecords */
export function computePathStats(allRecords) {
  const travelRecords = allRecords.filter(r => r.mode !== 'focus'); // 专注记录不参与路段统计
  const pathMap = {};

  function addSegment(from, to, crossTrip) {
    const elapsed = to.timestamp - from.timestamp;
    if (elapsed <= 0 || (crossTrip ? elapsed > TRIP_TIMEOUT_MS : elapsed >= 86_400_000)) return;
    const fromKey = placeKey(from), toKey = placeKey(to);
    if (crossTrip && (fromKey === toKey || to.id?.startsWith(ROUTE_ORIGIN_PREFIX))) return;
    const key = fromKey + '→' + toKey + '|' + (to.mode || 'unknown');
    pathMap[key] ??= { fromKey, toKey, mode: to.mode, durations: [] };
    pathMap[key].durations.push(elapsed / 1000);
  }

  for (const { records } of groupTripRecords(travelRecords)) {
    for (let i = 1; i < records.length; i++) addSegment(records[i - 1], records[i], false);
  }

  // 时间紧邻的跨行程打卡也计入通勤样本。
  const allSorted = [...travelRecords].sort((a, b) => a.timestamp - b.timestamp);
  for (let i = 1; i < allSorted.length; i++) {
    const from = allSorted[i - 1], to = allSorted[i];
    if ((from.tripId || LEGACY_TRIP_ID) !== (to.tripId || LEGACY_TRIP_ID)) addSegment(from, to, true);
  }

  return Object.values(pathMap).filter(p => p.durations.length >= 2).map(p => {
    const sorted = filterOutliers(p.durations.sort((a, b) => a - b));
    return {
      fromName: placeLabel(p.fromKey),
      toName: placeLabel(p.toKey),
      fromKey: p.fromKey,
      toKey: p.toKey,
      mode: p.mode,
      medianSec: Math.round(median(sorted)),
      p25Sec: Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.25))]),
      p75Sec: Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.75))]),
      sampleCount: sorted.length,
    };
  }).filter(p => p.sampleCount >= 2);
}

// ---- 格式化 ----
/** @param {number} sec @param {string} lang */
export function formatTripDuration(sec, lang) {
  if (sec <= 0) return translate(lang, 'duration_minutes', { m: 0 });
  if (sec < 60) return translate(lang, 'duration_underMinute');
  return formatDuration(sec, lang);
}

export function formatDuration(sec, lang = 'zh') {
  if (!sec) return '--';
  const m = Math.round(sec / 60);
  if (m < 1) return translate(lang, 'duration_underMinute');
  if (m < 60) return translate(lang, 'duration_minutes', { m });
  const h = Math.floor(m / 60);
  return translate(lang, m % 60 ? 'duration_mixed' : 'duration_hours', { h, m: m % 60 });
}
