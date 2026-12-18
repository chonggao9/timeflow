// @ts-check
import { UNNAMED, isPlaceholderName, groupTripRecords, TRANSPORT_MODES } from './travelRules.js';
import { buildTrendBuckets } from './trendBuckets.js';
import { DAY_MS, dayStart, startOfCalendarRange } from './dateUtils.js';

// 基于过去 90 天按当前时段（早/中/晚/夜间）与星期加权推荐常用地点
export function getTimeContextPlaceOptions(records, limit = 6, now = Date.now()) {
  const ninetyDaysAgo = now - 90 * DAY_MS;
  const curDate = new Date(now);
  const curHour = curDate.getHours();
  const curDay = curDate.getDay();
  const isCurWeekend = curDay === 0 || curDay === 6;

  // 时段区间：0: 夜间(22~6), 1: 早晨(6~11), 2: 下午(11~17), 3: 晚上(17~22)
  const getSlot = (h) => {
    if (h >= 6 && h < 11) return 1;
    if (h >= 11 && h < 17) return 2;
    if (h >= 17 && h < 22) return 3;
    return 0;
  };
  const curSlot = getSlot(curHour);

  const scores = new Map();

  for (const r of records || []) {
    if (!r.timestamp || r.timestamp < ninetyDaysAgo) continue;
    const nm = r.locationName;
    if (!nm || isPlaceholderName(nm)) continue;

    const rDate = new Date(r.timestamp);
    const rHour = rDate.getHours();
    const rDay = rDate.getDay();
    const isRWeekend = rDay === 0 || rDay === 6;

    let weight = 1.0;
    // 同一时段加权
    if (getSlot(rHour) === curSlot) weight += 1.5;
    // 工作日/周末类型匹配加权
    if (isCurWeekend === isRWeekend) weight += 1.0;

    scores.set(nm, (scores.get(nm) || 0) + weight);
  }

  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([nm]) => nm);
}

// ---- 历史行程 ----
// 按 tripId 分组 → 行程摘要列表（按开始时间倒序）。
// 每项：records(升序)、startTs、endTs、durationMs、route(去重相邻地名序列)、mode(主方式)、count。
// 只统计行程记录：专注记录没有真实地点，混进来会渲染成空标题、时长为 — 的假行程。
/** @param {import('../types').TravelRecord[]} records */
export function groupTrips(records) {
  const trips = [];
  for (const { tripId, records: sorted, startTs, endTs } of groupTripRecords(records, { splitLegacyByDay: true })) {
    // 主方式：出现最多的 mode
    const modeCount = {};
    for (const r of sorted) modeCount[r.mode || 'walk'] = (modeCount[r.mode || 'walk'] || 0) + 1;
    const mode = Object.entries(modeCount).sort((a, b) => b[1] - a[1])[0][0];
    // 路线：去重相邻同名点（如「家→家→公司」压成「家→公司」）
    const route = [];
    for (const r of sorted) {
      const nm = isPlaceholderName(r.locationName) ? UNNAMED : r.locationName;
      if (route[route.length - 1] !== nm) route.push(nm);
    }
    trips.push({
      tripId,
      records: sorted,
      startTs,
      endTs,
      durationMs: endTs - startTs,
      route,
      mode,
      count: sorted.length,
    });
  }
  return trips.sort((a, b) => b.startTs - a.startTs);
}

// 按开始日期（本地自然日）分组，日期倒序：[{ ts, list }]
export function groupTripsByDate(trips) {
  const map = new Map();
  for (const t of trips) {
    const key = dayStart(new Date(t.startTs));
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(t);
  }
  return [...map.entries()].map(([ts, list]) => ({ ts, list })).sort((a, b) => b.ts - a.ts);
}

// 先筛打卡点再分组，避免用范围外的点推算耗时。
/** @param {import('../types').TravelRecord[]} records */
export function filterTravelRecords(records, range, now) {
  const start = startOfCalendarRange(now, range);
  return records.filter(r => r.timestamp >= start && r.timestamp <= now);
}

/**
 * 泛化行程趋势图分桶：使行程页趋势能够响应 today/week/month/all 变化
 */
export function computeTravelTrendBars(records = [], range = 'week', nowInput = new Date(), lang = 'zh') {
  return buildTrendBuckets(records, range, nowInput, lang, range === 'all').map((bar) => ({
    ...bar,
    count: bar.records.length,
  }));
}

export function tripTitle(route, t) {
  const place = name => isPlaceholderName(name) ? t('common.unnamed') : name;
  const from = place(route[0]);
  return route.length > 1 ? `${from} → ${place(route[route.length - 1])}` : from;
}

/** @param {ReturnType<typeof groupTrips>} trips */
export function summarizeTrips(trips) {
  let totalDurSec = 0;
  let known = 0;
  const counts = new Map();
  for (const trip of trips) {
    totalDurSec += Math.round(trip.durationMs / 1000);
    for (const { mode } of trip.records) {
      if (!TRANSPORT_MODES.some(key => key === mode)) continue;
      counts.set(mode, (counts.get(mode) || 0) + 1);
      known++;
    }
  }
  const modeStats = TRANSPORT_MODES.filter(mode => counts.has(mode)).map(mode => ({
    mode, count: counts.get(mode), percent: Math.round(counts.get(mode) * 100 / known),
  })).sort((a, b) => b.count - a.count);
  const topModes = modeStats.filter(item => item.count === modeStats[0].count).map(item => item.mode);
  return { tripCount: trips.length, totalDurSec, modeStats, topModes };
}
