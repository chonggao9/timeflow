// @ts-check
import { placeKey, median, UNNAMED, isPlaceholderName } from './stats.js';
import { groupTripRecords, TRANSPORT_MODES, TRIP_TIMEOUT_MS } from './travelRules.js';
import { buildTrendBuckets } from './trendBuckets.js';
import { DAY_MS, dayStart, startOfCalendarRange, startOfWeek } from './dateUtils.js';

// 地点清单：placeKey → { key, name, count }（按次数降序），供 A→B 选择器用
// 只统计行程记录：专注目标的名称不是地点，混进来会污染地点选择器。
function getPlaceOptions(records) {
  const map = new Map();
  for (const r of (records || [])) {
    const key = placeKey(r);
    if (!map.has(key)) map.set(key, { key, names: {}, count: 0 });
    const e = map.get(key);
    e.count++;
    const nm = isPlaceholderName(r.locationName) ? UNNAMED : r.locationName;
    e.names[nm] = (e.names[nm] || 0) + 1;
  }
  return [...map.values()]
    .map(e => {
      // 标签优先取真实地名（跳占位），与 computePathStats 的 pickLabel 一致
      const real = Object.entries(e.names)
        .filter(([nm]) => !isPlaceholderName(nm))
        .sort((a, b) => b[1] - a[1])[0];
      return { key: e.key, name: real ? real[0] : UNNAMED, count: e.count };
    })
    .sort((a, b) => b.count - a.count);
}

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

// 端到端 A→B 行程查询：A→A1→A2→B 算一次 A→B（含中间停靠，door-to-door）。
// 同行程多次往返 → 多次采样。没走过返回 null。
/** @param {import('../types').TravelRecord[]} records */
export function queryJourney(records, fromKey, toKey) {
  const travelRecords = records || []; // 专注记录已分离到 focus_sessions，此处只处理行程记录
  const nameMap = new Map(getPlaceOptions(travelRecords).map(o => [o.key, o.name]));

  const spans = []; // { duration, startTs, hour, mode, keys, segs }
  for (const { records: sorted } of groupTripRecords(travelRecords)) {
    let aIdx = sorted.findIndex(r => placeKey(r) === fromKey);
    while (aIdx >= 0) {
      const bIdx = sorted.findIndex((r, i) => i > aIdx && placeKey(r) === toKey);
      if (bIdx < 0) break;
      const A = sorted[aIdx], B = sorted[bIdx];
      const duration = B.timestamp - A.timestamp;
      if (duration > 0 && duration < DAY_MS) {
        const segs = [];
        const keys = [fromKey];
        for (let i = aIdx; i < bIdx; i++) {
          const s = sorted[i], e = sorted[i + 1];
          const fk = placeKey(s), tk = placeKey(e);
          keys.push(tk);
          segs.push({ fromKey: fk, toKey: tk, sec: (e.timestamp - s.timestamp) / 1000 });
        }
        spans.push({ duration, startTs: A.timestamp, hour: new Date(A.timestamp).getHours(), mode: A.mode, keys, segs });
      }
      aIdx = sorted.findIndex((r, i) => i > bIdx && placeKey(r) === fromKey);
    }
  }

  // 补充跨行程但时间连续（<=90分钟内直接相邻打卡）的样本，避免误触结束行程导致通勤样本断裂
  const allSorted = [...travelRecords].sort((a, b) => a.timestamp - b.timestamp);
  for (let i = 0; i < allSorted.length - 1; i++) {
    const s = allSorted[i], e = allSorted[i + 1];
    if (placeKey(s) === fromKey && placeKey(e) === toKey) {
      const duration = e.timestamp - s.timestamp;
      if (duration > 0 && duration <= TRIP_TIMEOUT_MS) {
        const already = spans.some(sp => sp.startTs === s.timestamp && Math.abs(sp.duration - duration) < 1000);
        if (!already) {
          spans.push({
            duration,
            startTs: s.timestamp,
            hour: new Date(s.timestamp).getHours(),
            mode: s.mode || e.mode || 'walk',
            keys: [fromKey, toKey],
            segs: [{ fromKey, toKey, sec: duration / 1000 }],
          });
        }
      }
    }
  }

  if (!spans.length) return null;

  const durations = spans.map(s => s.duration).sort((a, b) => a - b);
  const pct = (q) => durations[Math.min(durations.length - 1, Math.floor(durations.length * q))];

  // 最常见方式
  const modeCount = {};
  for (const s of spans) modeCount[s.mode || 'walk'] = (modeCount[s.mode || 'walk'] || 0) + 1;
  const mode = Object.entries(modeCount).sort((a, b) => b[1] - a[1])[0][0];

  // 出发小时分布（24 桶）
  const hourDist = new Array(24).fill(0);
  for (const s of spans) hourDist[s.hour]++;

  // 周趋势：按出发周分组，近 8 周（分钟，null=该周无样本）
  const weekMap = new Map();
  for (const s of spans) {
    const wk = startOfWeek(s.startTs).getTime();
    if (!weekMap.has(wk)) weekMap.set(wk, []);
    weekMap.get(wk).push(s.duration);
  }
  const nowWeek = startOfWeek(Date.now());
  const weeklyTrend = [];
  for (let i = 7; i >= 0; i--) {
    const wk = dayStart(nowWeek, -i * 7);
    const arr = weekMap.get(wk);
    weeklyTrend.push(arr && arr.length ? Math.round(median(arr) / 60000) : null);
  }

  // 中间路段拆分：取最常见中转序列（modal chain），每段聚合所有经过该段的样本
  const seqCount = new Map();
  for (const s of spans) {
    const seq = s.keys.join('|');
    seqCount.set(seq, (seqCount.get(seq) || 0) + 1);
  }
  const modalKeys = [...seqCount.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].split('|').length - a[0].split('|').length)[0][0].split('|');
  const breakdown = [];
  for (let i = 0; i < modalKeys.length - 1; i++) {
    const fk = modalKeys[i], tk = modalKeys[i + 1];
    const secs = [];
    for (const s of spans) {
      for (const seg of s.segs) {
        if (seg.fromKey === fk && seg.toKey === tk) secs.push(seg.sec);
      }
    }
    if (secs.length) {
      breakdown.push({
        fromName: nameMap.get(fk) || UNNAMED,
        toName: nameMap.get(tk) || UNNAMED,
        medianSec: Math.round(median(secs)),
        count: secs.length,
      });
    }
  }

  // 内部 durations 是毫秒；对外 *Sec 统一为秒（与 computePathStats 约定一致）
  const toSec = (ms) => Math.round(ms / 1000);
  return {
    fromName: nameMap.get(fromKey) || UNNAMED,
    toName: nameMap.get(toKey) || UNNAMED,
    sampleCount: spans.length,
    medianSec: toSec(median(durations)),
    p25Sec: toSec(pct(0.25)),
    p75Sec: toSec(pct(0.75)),
    minSec: toSec(durations[0]),
    maxSec: toSec(durations[durations.length - 1]),
    mode,
    durations: durations.map(d => Math.round(d / 60000)), // 分钟（供分布图）
    hourDist,
    weeklyTrend, // 8 值（分钟），最新在末位（null=无样本）
    breakdown,
  };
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
    mins: bar.records.length,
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
