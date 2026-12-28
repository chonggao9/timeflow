// @ts-check
import { localDateKey } from './dateUtils.js';
import { groupTrips } from './travelInsights.js';
import { travelSeconds, TRIP_TIMEOUT_MS } from './travelRules.js';

/** @param {number} now */
export function scenePeriod(now) {
  const hour = new Date(now).getHours();
  if (hour < 5 || hour >= 19) return 'night';
  if (hour < 12) return 'morning';
  return hour < 17 ? 'afternoon' : 'dusk';
}

/** 首页快照已经按所选本地日取数。只展示截止当前时刻的记录。
 * @param {{today: import('../types').TravelRecord[], focus: import('../types').FocusSession[], trips: import('../types').Trip[]}} home
 * @param {number} now */
export function dayActivity(home, now) {
  const sessions = home.focus.filter(row => row.timestamp <= now);
  const trips = groupTrips(home.today.filter(row => row.timestamp <= now));
  const active = home.trips.find(trip => trip.isActive);
  const latest = active && trips.find(trip => trip.tripId === active.id);
  const lastTime = latest?.endTs ?? active?.startTs;
  const ongoing = lastTime != null && lastTime <= now && now - lastTime <= TRIP_TIMEOUT_MS &&
    localDateKey(lastTime) === localDateKey(now);
  return {
    sessions, trips,
    focus: sessions.reduce((seconds, row) => seconds + row.duration, 0),
    travel: travelSeconds(trips),
    activeTrip: ongoing ? active : undefined,
  };
}

/** 一行代表同一当地时分。专注只有保存时间，不能用时长反推出开始时间。
 * @param {import('../types').Plan[]} tasks
 * @param {ReturnType<typeof dayActivity>} activity */
export function timelineRows(tasks, { sessions, trips }) {
  /** @typedef {{session?: typeof sessions[number], trip?: typeof trips[number]}} Event */
  /** @type {Map<number, {minute:number, plans:import('../types').Plan[], events:Event[]}>} */
  const rows = new Map();
  /** @param {number} minute */
  function row(minute) {
    let current = rows.get(minute);
    if (!current) {
      current = { minute, plans: [], events: [] };
      rows.set(minute, current);
    }
    return current;
  }
  /** @param {number} timestamp */
  function minuteOf(timestamp) {
    const date = new Date(timestamp);
    return date.getHours() * 60 + date.getMinutes();
  }
  for (const task of tasks) {
    if (task.start != null) row(task.start).plans.push(task);
  }
  for (const session of sessions) row(minuteOf(session.timestamp)).events.push({ session });
  for (const trip of trips) row(minuteOf(trip.startTs)).events.push({ trip });
  return [...rows.values()].sort((a, b) => a.minute - b.minute);
}
