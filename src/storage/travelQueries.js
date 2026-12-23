// @ts-check
import { readGuide, restoreGuide } from './routeState.js';
import { dayStart } from '../utils/dateUtils.js';
import { calculateCheckInStreak, TRIP_TIMEOUT_MS } from '../utils/travelRules.js';

// ---------------- trips ----------------

/**
 * @param {import('expo-sqlite').SQLiteDatabase} db
 * @param {[number, number] | null} [range]
 * @returns {Promise<import('../types').Trip[]>}
 */
export async function readTrips(db, range = null) {
  const filter = range ? `WHERE id IN (
    SELECT id FROM trips WHERE is_active = 1 UNION
    SELECT trip_id FROM records WHERE timestamp >= ? AND timestamp < ?
  ) ` : '';
  const rows = await db.getAllAsync(`SELECT id, start_ts AS startTs, end_ts AS endTs, name,
    is_active AS isActive, created_at AS createdAt FROM trips ${filter}ORDER BY start_ts ASC`,
    ...(range || []));
  return rows.map(r => ({ ...r, isActive: !!r.isActive }));
}

/**
 * @param {import('expo-sqlite').SQLiteDatabase} db
 * @returns {Promise<{id: string, startTs: number, lastRecordTs: number | null} | null>}
 */
export function readActiveTrip(db) {
  return db.getFirstAsync(`
    SELECT id, start_ts AS startTs,
           (SELECT MAX(timestamp) FROM records WHERE trip_id = trips.id) AS lastRecordTs
    FROM trips WHERE is_active = 1
  `);
}

export function isTripExpired(trip, now) {
  const lastActiveTs = trip.lastRecordTs || trip.startTs || 0;
  return now - lastActiveTs > TRIP_TIMEOUT_MS || dayStart(now) !== dayStart(lastActiveTs);
}

/** @param {import('expo-sqlite').SQLiteDatabase} db @param {string|null} [guideRevision] */
export async function closeActiveTrip(db, tripId, now, guideRevision) {
  if (guideRevision !== undefined && ((await readGuide(db))?.revision ?? null) !== guideRevision) return false;
  const result = await db.runAsync(`
    UPDATE trips SET is_active = 0,
      end_ts = COALESCE((SELECT MAX(timestamp) FROM records WHERE trip_id = trips.id), ?)
    WHERE is_active = 1 AND id = ?
  `, now, tripId);
  return result.changes > 0;
}

/** @param {import('expo-sqlite').SQLiteDatabase} db */
export async function resolveCurrentTrip(db, now) {
  const active = await readActiveTrip(db);
  if (!active) return null;
  if (!isTripExpired(active, now)) return active.id;
  await closeActiveTrip(db, active.id, now);
  return null;
}

/** @param {import('expo-sqlite').SQLiteDatabase} db */
async function ensureTrip(db, now, timestamp, makeId) {
  const currentId = await resolveCurrentTrip(db, now);
  if (currentId) return currentId;
  const id = makeId();
  await db.runAsync(
    'INSERT INTO trips (id, start_ts, end_ts, name, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    id, timestamp, null, null, 1, now
  );
  return id;
}

// 根据 timestamp 查找所属 trip（用于补记/导入）。
// 策略：找同一天内时间相近（<= TRIP_TIMEOUT_MS）的现有 trip 进行聚合并扩展边界；否则新建已完结 trip。
async function findOrCreateTripForTimestamp(ts, db, makeId) {
  const targetDay = dayStart(ts);
  const nextDay = dayStart(ts, 1);
  // 查找同一天的现有 trips
  const sameDayTrips = await db.getAllAsync(
    `SELECT id, start_ts, end_ts FROM trips WHERE start_ts >= ? AND start_ts < ?
       AND (is_active = 0 OR NOT EXISTS (
         SELECT 1 FROM records WHERE trip_id = trips.id AND timestamp >= ?
       ))`,
    targetDay, nextDay, nextDay
  );

  if (sameDayTrips && sameDayTrips.length) {
    // 1. 优先找时间落在 start_ts 和 end_ts 之间的现有 trip
    const containing = sameDayTrips.find(t => ts >= t.start_ts && (t.end_ts === null || ts <= t.end_ts));
    if (containing) return containing.id;

    // 2. 找与该点距离最近且 <= TRIP_TIMEOUT_MS 的同天 trip
    let bestTrip = null;
    let minDiff = Infinity;
    for (const t of sameDayTrips) {
      const start = t.start_ts;
      const end = t.end_ts !== null ? t.end_ts : t.start_ts;
      let diff = 0;
      if (ts < start) {
        diff = start - ts;
      } else if (ts > end) {
        diff = ts - end;
      }
      if (diff <= TRIP_TIMEOUT_MS && diff < minDiff) {
        minDiff = diff;
        bestTrip = t;
      }
    }

    if (bestTrip) return bestTrip.id;
  }

  // 没有同一天在超时范围内的行程，新建非活跃行程
  const id = makeId();
  await db.runAsync(
    'INSERT INTO trips (id, start_ts, end_ts, name, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    id, ts, ts, null, 0, ts
  );
  return id;
}

// ---------------- records (travel) ----------------

export const RECORD_COLS = 'id, timestamp, location_name AS locationName, lat, lng, location_source AS locationSource, mode, trip_id AS tripId';

/**
 * @param {import('expo-sqlite').SQLiteDatabase} db
 * @returns {Promise<import('../types').TravelRecord[]>}
 */
export function readRecords(db) {
  return db.getAllAsync(`SELECT ${RECORD_COLS} FROM records ORDER BY timestamp ASC`);
}

/**
 * @param {import('expo-sqlite').SQLiteDatabase} db
 * @param {number} start
 * @param {number} end
 * @returns {Promise<import('../types').TravelRecord[]>}
 */
export function readRecordsBetween(db, start, end) {
  return db.getAllAsync(
    `SELECT ${RECORD_COLS} FROM records WHERE timestamp >= ? AND timestamp < ? ORDER BY timestamp ASC`,
    start, end
  );
}

// 起止时间只由实际站点决定。新增、改时、删除和合并均在原写事务内调用。
/**
 * @param {import('expo-sqlite').SQLiteDatabase} db
 * @param {string[]} ids
 */
export async function refreshTripBounds(db, ids) {
  // 批量恢复时限制每条语句的绑定参数数量，避免每趟行程单独跨原生桥。
  for (let i = 0; i < ids.length; i += 500) {
    const batch = ids.slice(i, i + 500);
    await db.runAsync(`UPDATE trips SET
      start_ts = (SELECT MIN(timestamp) FROM records WHERE trip_id = trips.id),
      end_ts = CASE WHEN is_active = 1 THEN NULL ELSE
        (SELECT MAX(timestamp) FROM records WHERE trip_id = trips.id) END
      WHERE id IN (${batch.map(() => '?').join(',')})`, ...batch);
  }
}

/** @param {import('expo-sqlite').SQLiteDatabase} db */
export async function removeRecord(db, id, tripId) {
  await db.runAsync('DELETE FROM records WHERE id = ? AND trip_id IS ?', id, tripId);
  const removed = await db.runAsync(
    'DELETE FROM trips WHERE id = ? AND NOT EXISTS (SELECT 1 FROM records WHERE trip_id = ?)',
    tripId, tripId
  );
  if (!removed.changes) await refreshTripBounds(db, [tripId]);
}

/**
 * @param {import('expo-sqlite').SQLiteDatabase} db
 * @param {number} now
 */
export async function countStreak(db, now) {
  // 每批覆盖 90 个本地自然日。后续批次必须包含紧邻上一批的那一天。
  let total = 0;
  let anchor = now;
  while (true) {
    const start = dayStart(anchor, -89);
    const rows = await db.getAllAsync(
      'SELECT timestamp FROM records WHERE timestamp >= ? AND timestamp < ? ORDER BY timestamp DESC',
      start, dayStart(anchor, 1)
    );
    const hasAnchor = rows.length && rows[0].timestamp >= dayStart(anchor);
    if (!rows.length || (total && !hasAnchor)) break;
    const days = calculateCheckInStreak(rows, anchor);
    total += days;
    if (days < (hasAnchor ? 90 : 89)) break;
    anchor = dayStart(start, -1);
  }
  return total;
}

/**
 * @param {import('expo-sqlite').SQLiteDatabase} db
 * @param {import('../types').TravelRecord} record
 * @param {boolean} attachToCurrentTrip
 * @param {string | null} endTripId
 * @param {() => string} makeId
 */
export async function insertRecord(db, record, attachToCurrentTrip, endTripId, makeId) {
  const now = Date.now();
  if (endTripId && (record.tripId || await resolveCurrentTrip(db, now) !== endTripId)) {
    throw new Error('Trip changed before final check-in');
  }
  const isRecent = record.timestamp && (now - record.timestamp <= TRIP_TIMEOUT_MS) &&
    dayStart(now) === dayStart(record.timestamp);
  const id = endTripId || record.tripId || (attachToCurrentTrip || isRecent
    ? await ensureTrip(db, now, record.timestamp, makeId)
    : await findOrCreateTripForTimestamp(record.timestamp, db, makeId));
  await db.runAsync(
    'INSERT INTO records (id, timestamp, location_name, lat, lng, location_source, mode, trip_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    record.id, record.timestamp, record.locationName ?? null, record.lat ?? null, record.lng ?? null, record.locationSource ?? null, record.mode ?? 'walk', id
  );
  await refreshTripBounds(db, [id]);
  if (endTripId && !await closeActiveTrip(db, id, now)) throw new Error('Trip already closed');
  return id;
}

/**
 * @param {import('expo-sqlite').SQLiteDatabase} db
 * @param {import('../types').UndoState} action
 */
export async function undoAction(db, action) {
  const { type, tripId, recordId, afterGuide } = action;
  if (afterGuide && (await readGuide(db))?.revision !== afterGuide) return false;
  const active = await readActiveTrip(db);
  if (type === 'endTrip' ? active : active?.id !== tripId) return false;
  const trip = await db.getFirstAsync(
    'SELECT is_active, end_ts FROM trips WHERE id = ?', tripId
  );
  if (!trip || (type === 'endTrip' && trip.is_active)) return false;
  const last = await db.getFirstAsync(
    'SELECT id, timestamp FROM records WHERE trip_id = ? ORDER BY timestamp DESC, rowid DESC LIMIT 1', tripId
  );
  if (!last || (recordId && last.id !== recordId)) return false;
  if (type === 'checkin' && !recordId) return false;
  if (type === 'endTrip' && (trip.end_ts !== last.timestamp || isTripExpired({ lastRecordTs: last.timestamp }, Date.now()))) return false;
  if (recordId) await removeRecord(db, recordId, tripId);
  if (type === 'endTrip') {
    await db.runAsync('UPDATE trips SET is_active = 1, end_ts = NULL WHERE id = ?', tripId);
  }
  await restoreGuide(db, action);
  return true;
}
