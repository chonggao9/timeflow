// @ts-check
import { dayStart, startOfWeek, addDays } from './dateUtils.js';
import { FOCUS_CATEGORIES, normalizeCategory } from './focusCategories.js';
import { travelSeconds } from './travelRules.js';
import { groupTrips } from './travelInsights.js';

/** @typedef {import('../types').TravelRecord} Point */
/** @typedef {import('../types').FocusSession} Session */

/** @param {Session[]} sessions @param {ReturnType<typeof groupTrips>} trips */
function totals(sessions, trips) {
  return {
    focus: sessions.reduce((sum, s) => sum + s.duration, 0),
    travel: travelSeconds(trips),
  };
}

/** @param {number} seconds */
function visibleMinutes(seconds) {
  return seconds < 60 ? 0 : Math.round(seconds / 60);
}

/**
 * 日历周期按本地日切分。当前时刻包含在本期，上期截止右开，与统计页一致。
 * @param {{ records: Point[], focusSessions: Session[] }} snapshot
 * @param {number} anchor
 * @param {'week'|'day'} period
 * @param {number} now
 * @param {'focus'|'travel'|null} [chart]
 * @param {string|null} [activeId] 未确认进行中的行程时隐藏日均比较。
 */
export function buildReview({ records, focusSessions }, anchor, period, now, chart, activeId) {
  const week = period === 'week';
  const span = week ? 7 : 1;
  const date = Math.min(anchor, now);
  const start = week ? +startOfWeek(date) : dayStart(date);
  const end = dayStart(start, span);
  const current = end > now;
  const prevStart = dayStart(start, -span);
  const prevEnd = current ? addDays(now, -span) : start;
  let canGoBack = false;

  /** @template {{timestamp: number}} T @param {T[]} rows */
  function partition(rows) {
    const selected = [], prior = [];
    for (const row of rows) {
      if (row.timestamp < start) {
        canGoBack = true;
        if (row.timestamp >= prevStart && row.timestamp < prevEnd) prior.push(row);
      } else if (row.timestamp < end && row.timestamp <= now) selected.push(row);
    }
    return { selected, prior };
  }
  const { selected: sessions, prior: oldSessions } = partition(focusSessions);
  const { selected: points, prior: oldPoints } = partition(records);
  const trips = groupTrips(points);
  const values = totals(sessions, trips);
  const oldTrips = groupTrips(oldPoints);
  const previous = totals(oldSessions, oldTrips);
  const metric = week && chart ? chart : sessions.length ? 'focus' : 'travel';
  const insight = !week ? null : metric === 'focus'
    ? focusInsight(sessions, oldSessions, values.focus, previous.focus)
    : travelInsight(trips, oldTrips, records, activeId);
  const a = values[metric], b = previous[metric];
  const delta = a && b && visibleMinutes(a) !== visibleMinutes(b) ? a - b : null;

  // 同一趟跨日行程在不同日可能各只有一个点，不能把日时长相加作为周时长。
  const days = week ? Array.from({ length: 7 }, (_, i) => {
    const from = dayStart(start, i), until = dayStart(start, i + 1);
    const inDay = row => row.timestamp >= from && row.timestamp < until;
    const focus = sessions.filter(inDay);
    const travel = groupTrips(points.filter(inDay));
    return { start: from, future: from > now, focusCount: focus.length, travelCount: travel.length, singlePoint: travel.length === 1 && travel[0].count === 1,
      ...totals(focus, travel) };
  }) : [];
  const positive = days.filter(d => d[metric] > 0);
  const peak = Math.max(0, ...positive.map(d => d[metric]));
  const peaks = positive.length >= 2 ? positive.filter(d => d[metric] === peak) : [];
  const maxMs = week ? 0 : trips.reduce((max, trip) => Math.max(max, trip.durationMs), 0);
  const longest = maxMs ? trips.filter(trip => trip.durationMs === maxMs) : [];
  return { start, end, current, canGoBack, prevStart, prevEnd, previous, totals: values,
    sessions, trips, days, metric, insight, delta, peaks, longest, empty: !sessions.length && !trips.length };
}

/** @param {Session[]} sessions */
function byCategory(sessions) {
  /** @type {Map<string|null, {seconds:number, days:Set<number>}>} */
  const grouped = new Map();
  for (const row of sessions) {
    const key = normalizeCategory(row.category);
    const item = grouped.get(key) || { seconds: 0, days: new Set() };
    item.seconds += row.duration;
    item.days.add(dayStart(row.timestamp));
    grouped.set(key, item);
  }
  return grouped;
}

/** @param {Session[]} sessions @param {Session[]} prior @param {number} total @param {number} oldTotal */
function focusInsight(sessions, prior, total, oldTotal) {
  const current = byCategory(sessions), previous = byCategory(prior);
  let best = null;
  let largest = 0;
  for (const { key } of FOCUS_CATEGORIES) {
    const a = current.get(key), b = previous.get(key);
    if (!a || !b || a.days.size < 2 || b.days.size < 2) continue;
    const diff = Math.abs(a.seconds - b.seconds);
    if (diff < 1800 || diff <= largest) continue;
    largest = diff;
    best = { kind: 'change', category: key, current: a.seconds, previous: b.seconds,
      days: a.days.size, merged: a.seconds === total && b.seconds === oldTotal };
  }
  if (best) return best;
  if (total < 5400 || new Set(sessions.map(s => dayStart(s.timestamp))).size < 3) return null;
  const leaders = [...current].filter(([, item]) => item.seconds * 2 >= total);
  if (leaders.length !== 1 || !leaders[0][0]) return null;
  const [category, item] = leaders[0];
  return { kind: 'share', category, current: item.seconds, days: item.days.size,
    percent: Math.round(item.seconds * 100 / total) };
}

/** @typedef {ReturnType<typeof groupTrips>} Trips */
/** @param {Trips} trips @param {Trips} prior @param {Point[]} records @param {string|null|undefined} activeId */
function travelInsight(trips, prior, records, activeId) {
  if (activeId === undefined || trips.length < 3 || prior.length < 3) return null;
  const all = trips.concat(prior);
  if (all.some(t => t.tripId === activeId || !t.durationMs || dayStart(t.startTs) !== dayStart(t.endTs))) return null;
  // 周界或同期截止可能把同一趟裁成看似完整的多点行程。
  const allPoints = new Set(all.flatMap(t => t.records));
  const ids = new Set(all.map(t => t.tripId));
  if (records.some(r => r.tripId && ids.has(r.tripId) && !allPoints.has(r))) return null;
  /** @param {Trips} rows */
  const count = rows => new Set(rows.map(t => dayStart(t.startTs))).size;
  const days = count(trips), previousDays = count(prior);
  if (days < 3 || previousDays < 3) return null;
  const current = travelSeconds(trips) / days, previous = travelSeconds(prior) / previousDays;
  return Math.abs(current - previous) < 300 ? null : { kind: 'average', current, previous, days, previousDays };
}
