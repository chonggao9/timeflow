// @ts-check
// 数据存储层：trips + records + focus_sessions + database_meta。
// 业务数据必须走已封装的 store 函数，禁止在业务与 UI 组件层拼接执行裸 SQL。
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SQLite from 'expo-sqlite';
import { DAY_MS, dayStart } from '../utils/dateUtils';
import { focusGoalGroup } from '../utils/focusRules';
import { calculateCheckInStreak, TRIP_TIMEOUT_MS, TRANSPORT_MODES } from '../utils/travelRules';
import { TRANSPORT_MODE_KEY } from './preferenceKeys';

const DB_NAME = 'timeflow.db';
const DB_VERSION = 3;
const CONNECTION_SQL = 'PRAGMA busy_timeout = 3000; PRAGMA foreign_keys = ON;';
// 时间点为 Unix 毫秒，duration 为整秒。SQLite 的 INTEGER 亲和性本身不拒绝小数。
const timeCheck = column => `typeof(${column}) = 'integer' AND ${column} BETWEEN -8640000000000000 AND 8640000000000000`;
const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS trips (
    id TEXT PRIMARY KEY NOT NULL CHECK(length(trim(id)) > 0),
    start_ts INTEGER NOT NULL CHECK(${timeCheck('start_ts')}),
    end_ts INTEGER,
    name TEXT,
    is_active INTEGER NOT NULL DEFAULT 0 CHECK(is_active IN (0, 1)),
    created_at INTEGER NOT NULL CHECK(${timeCheck('created_at')}),
    CHECK(end_ts IS NULL OR (is_active = 0 AND end_ts >= start_ts AND ${timeCheck('end_ts')}))
  );
  CREATE INDEX IF NOT EXISTS idx_trips_start ON trips(start_ts);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_trips_one_active ON trips(is_active) WHERE is_active = 1;

  CREATE TABLE IF NOT EXISTS records (
    id TEXT PRIMARY KEY NOT NULL CHECK(length(trim(id)) > 0),
    timestamp INTEGER NOT NULL CHECK(${timeCheck('timestamp')}),
    location_name TEXT,
    lat REAL CHECK(lat BETWEEN -90 AND 90),
    lng REAL CHECK(lng BETWEEN -180 AND 180),
    location_source TEXT,
    mode TEXT NOT NULL CHECK(mode IN ('${TRANSPORT_MODES.join("', '")}')),
    trip_id TEXT NOT NULL,
    CHECK((lat IS NULL) = (lng IS NULL)),
    FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_records_ts ON records(timestamp);
  CREATE INDEX IF NOT EXISTS idx_records_trip_ts ON records(trip_id, timestamp);

  CREATE TABLE IF NOT EXISTS focus_sessions (
    id TEXT PRIMARY KEY NOT NULL CHECK(length(trim(id)) > 0),
    timestamp INTEGER NOT NULL CHECK(${timeCheck('timestamp')}),
    goal_name TEXT,
    duration INTEGER NOT NULL CHECK(typeof(duration) = 'integer' AND duration BETWEEN 0 AND 9007199254740991),
    category TEXT,
    note TEXT,
    partial INTEGER NOT NULL DEFAULT 0 CHECK(partial IN (0, 1))
  );
  CREATE INDEX IF NOT EXISTS idx_focus_ts ON focus_sessions(timestamp);

  CREATE TABLE IF NOT EXISTS database_meta (
    id INTEGER PRIMARY KEY CHECK(id = 1),
    device_id TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS data_revision (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    version INTEGER NOT NULL
  );
  INSERT OR IGNORE INTO data_revision (id, version) VALUES (1, 0);

  ${['trips', 'records', 'focus_sessions'].flatMap((table) =>
    ['INSERT', 'UPDATE', 'DELETE'].map((action) => `
      CREATE TRIGGER IF NOT EXISTS ${table}_revision_${action.toLowerCase()}
      AFTER ${action} ON ${table}
      BEGIN
        UPDATE data_revision SET version = version + 1 WHERE id = 1;
      END;
    `)
  ).join('')}
`;

const makeId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

// SQLite 单例：打开 + 建表 + 一次性迁移。所有读写先 await 它。
let dbPromise = null;
function getDb() {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(CONNECTION_SQL);
      await db.execAsync('PRAGMA journal_mode = WAL;');
      const current = await db.getFirstAsync('PRAGMA user_version');
      if (current.user_version !== DB_VERSION) {
        await db.execAsync('BEGIN IMMEDIATE');
        try {
          // 取到写锁后复查，另一连接可能已完成初始化。
          const { user_version: version } = await db.getFirstAsync('PRAGMA user_version');
          if (version === 2) await upgradeV2(db);
          else if (version === 0 && !await db.getFirstAsync("SELECT 1 FROM sqlite_master WHERE type='table' AND name='records'")) {
            await db.execAsync(SCHEMA_SQL);
          } else if (version !== DB_VERSION) {
            throw new Error(`Unsupported database version: ${version}`);
          }
          await db.runAsync('INSERT OR IGNORE INTO database_meta (id, device_id) VALUES (1, ?)', makeId());
          await db.execAsync(`PRAGMA user_version = ${DB_VERSION}; COMMIT;`);
        } catch (error) {
          await db.execAsync('ROLLBACK;').catch(() => {});
          throw error;
        }
      }
      return db;
    })();
    dbPromise.catch(() => { dbPromise = null; });
  }
  return dbPromise;
}

/**
 * 独立连接将事务限制在本次操作内。
 * @template T
 * @param {'read' | 'write'} mode
 * @param {(db: SQLite.SQLiteDatabase) => Promise<T>} operation
 */
async function withIsolatedTransaction(mode, operation) {
  await getDb();
  const db = await SQLite.openDatabaseAsync(DB_NAME, { useNewConnection: true });
  try {
    await db.execAsync(CONNECTION_SQL);
    await db.execAsync(mode === 'write' ? 'BEGIN IMMEDIATE;' : 'BEGIN;');
    try {
      const result = await operation(db);
      await db.execAsync('COMMIT;');
      return result;
    } catch (error) {
      await db.execAsync('ROLLBACK;').catch(() => {});
      throw error;
    }
  } finally {
    await db.closeAsync().catch(() => {});
  }
}

let pendingWrite = Promise.resolve();

/**
 * @template T
 * @param {() => Promise<T>} operation
 */
function enqueueWrite(operation) {
  const result = pendingWrite.then(operation);
  pendingWrite = result.then(() => {}, () => {});
  return result;
}

/**
 * @param {string} statement
 * @param {...SQLite.SQLiteBindValue} params
 */
function runWrite(statement, ...params) {
  return enqueueWrite(async () => (await getDb()).runAsync(statement, ...params));
}

/**
 * @template T
 * @param {(db: SQLite.SQLiteDatabase) => Promise<T>} operation
 */
function withWriteTransaction(operation) {
  return enqueueWrite(() => withIsolatedTransaction('write', operation));
}

// 仅升级当前 V2 库。显式复制各列，约束失败时整库回滚，保留设备标识与版本计数。
/** @param {SQLite.SQLiteDatabase} db */
async function upgradeV2(db) {
  const partial = await db.getFirstAsync("SELECT 1 FROM pragma_table_info('focus_sessions') WHERE name='partial'");
  const source = await db.getFirstAsync("SELECT 1 FROM pragma_table_info('records') WHERE name='location_source'");
  await db.execAsync(`
    ALTER TABLE records RENAME TO records_v2;
    ALTER TABLE trips RENAME TO trips_v2;
    ALTER TABLE focus_sessions RENAME TO focus_v2;
    ${SCHEMA_SQL}
    INSERT INTO database_meta SELECT 1, device_id FROM sync_meta WHERE user_id = 'local';
    INSERT INTO trips
      SELECT t.id, COALESCE(b.first_ts, t.start_ts),
        CASE WHEN t.is_active = 0 THEN COALESCE(b.last_ts, t.end_ts, t.start_ts) END,
        t.name, t.is_active, t.created_at
      FROM trips_v2 t LEFT JOIN (
        SELECT trip_id, MIN(timestamp) first_ts, MAX(timestamp) last_ts FROM records_v2 GROUP BY trip_id
      ) b ON b.trip_id = t.id;
    INSERT INTO records
      SELECT id, timestamp, location_name, lat, lng, ${source ? 'location_source' : 'NULL'}, mode, trip_id FROM records_v2;
    INSERT INTO focus_sessions
      SELECT id, timestamp, goal_name, duration, category, note, ${partial ? 'COALESCE(partial, 0)' : '0'} FROM focus_v2;
    DROP TABLE records_v2;
    DROP TABLE trips_v2;
    DROP TABLE focus_v2;
    DROP TABLE sync_meta;
    -- 旧表释放同名索引和触发器后补建。
    ${SCHEMA_SQL}
    UPDATE data_revision SET version = version + 1 WHERE id = 1;
  `);
}

// 记住/读取上次出行方式
export async function getLastMode() {
  try {
    const mode = await AsyncStorage.getItem(TRANSPORT_MODE_KEY);
    return mode && TRANSPORT_MODES.some(value => value === mode) ? mode : 'walk';
  } catch (e) { return 'walk'; }
}
export async function setLastMode(mode) {
  try { await AsyncStorage.setItem(TRANSPORT_MODE_KEY, mode); } catch (e) {}
}

// ---------------- trips ----------------

/**
 * @param {SQLite.SQLiteDatabase} db
 * @param {[number, number] | null} [range]
 * @returns {Promise<import('../types').Trip[]>}
 */
async function readTrips(db, range = null) {
  const filter = range ? `WHERE id IN (
    SELECT id FROM trips WHERE is_active = 1 UNION
    SELECT trip_id FROM records WHERE timestamp >= ? AND timestamp < ?
  ) ` : '';
  const rows = await db.getAllAsync(`SELECT id, start_ts AS startTs, end_ts AS endTs, name,
    is_active AS isActive, created_at AS createdAt FROM trips ${filter}ORDER BY start_ts ASC`,
    ...(range || []));
  return rows.map(r => ({ ...r, isActive: !!r.isActive }));
}


export async function updateTripName(id, name) {
  if (!id) return;
  const val = name ? name.trim() : null;
  await runWrite('UPDATE trips SET name = ? WHERE id = ?', val, id);
}

/**
 * @param {SQLite.SQLiteDatabase} db
 * @returns {Promise<{id: string, startTs: number, lastRecordTs: number | null} | null>}
 */
function readActiveTrip(db) {
  return db.getFirstAsync(`
    SELECT id, start_ts AS startTs,
           (SELECT MAX(timestamp) FROM records WHERE trip_id = trips.id) AS lastRecordTs
    FROM trips WHERE is_active = 1
  `);
}

function isTripExpired(trip, now) {
  const lastActiveTs = trip.lastRecordTs || trip.startTs || 0;
  return now - lastActiveTs > TRIP_TIMEOUT_MS || dayStart(now) !== dayStart(lastActiveTs);
}

/** @param {SQLite.SQLiteDatabase} db */
async function closeActiveTrip(db, tripId, now) {
  const result = await db.runAsync(`
    UPDATE trips SET is_active = 0,
      end_ts = COALESCE((SELECT MAX(timestamp) FROM records WHERE trip_id = trips.id), ?)
    WHERE is_active = 1 AND id = ?
  `, now, tripId);
  return result.changes > 0;
}

/** @param {SQLite.SQLiteDatabase} db */
async function resolveCurrentTrip(db, now) {
  const active = await readActiveTrip(db);
  if (!active) return null;
  if (!isTripExpired(active, now)) return active.id;
  await closeActiveTrip(db, active.id, now);
  return null;
}

export async function getCurrentTripId() {
  const active = await readActiveTrip(await getDb());
  if (!active) return null;
  if (!isTripExpired(active, Date.now())) return active.id;
  return withWriteTransaction((db) => resolveCurrentTrip(db, Date.now()));
}

/** @param {SQLite.SQLiteDatabase} db */
async function ensureTrip(db, now, timestamp) {
  const currentId = await resolveCurrentTrip(db, now);
  if (currentId) return currentId;
  const id = makeId();
  await db.runAsync(
    'INSERT INTO trips (id, start_ts, end_ts, name, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    id, timestamp, null, null, 1, now
  );
  return id;
}

/** @param {string} tripId */
export function endTrip(tripId) {
  return withWriteTransaction((db) => closeActiveTrip(db, tripId, Date.now()));
}

// 根据 timestamp 查找所属 trip（用于补记/导入）。
// 策略：找同一天内时间相近（<= TRIP_TIMEOUT_MS）的现有 trip 进行聚合并扩展边界；否则新建已完结 trip。
async function findOrCreateTripForTimestamp(ts, db) {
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

const RECORD_COLS = 'id, timestamp, location_name AS locationName, lat, lng, location_source AS locationSource, mode, trip_id AS tripId';

/**
 * @param {SQLite.SQLiteDatabase} db
 * @returns {Promise<import('../types').TravelRecord[]>}
 */
function readRecords(db) {
  return db.getAllAsync(`SELECT ${RECORD_COLS} FROM records ORDER BY timestamp ASC`);
}

export function getCheckInStreak(now = Date.now()) {
  return withIsolatedTransaction('read', async db => {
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
  });
}

/**
 * @param {SQLite.SQLiteDatabase} db
 * @param {number} start
 * @param {number} end
 * @returns {Promise<import('../types').TravelRecord[]>}
 */
function readRecordsBetween(db, start, end) {
  return db.getAllAsync(
    `SELECT ${RECORD_COLS} FROM records WHERE timestamp >= ? AND timestamp < ? ORDER BY timestamp ASC`,
    start, end
  );
}

export async function getTodayRecords() {
  const db = await getDb();
  const now = Date.now();
  return readRecordsBetween(db, dayStart(now), dayStart(now, 1));
}

export async function getRecordById(id) {
  if (!id) return null;
  const db = await getDb();
  return db.getFirstAsync(`SELECT ${RECORD_COLS} FROM records WHERE id = ?`, id);
}

/**
 * @param {import('../types').TravelRecord} record
 * @param {{ attachToCurrentTrip?: boolean, endTripId?: string | null }} [options]
 * @returns {Promise<string>} 已提交打卡点的所属行程
 */
export async function saveRecord(record, { attachToCurrentTrip = false, endTripId = null } = {}) {
  const tripId = await withWriteTransaction(async (db) => {
    const now = Date.now();
    if (endTripId && (record.tripId || await resolveCurrentTrip(db, now) !== endTripId)) {
      throw new Error('Trip changed before final check-in');
    }
    const isRecent = record.timestamp && (now - record.timestamp <= TRIP_TIMEOUT_MS) &&
      dayStart(now) === dayStart(record.timestamp);
    const id = endTripId || record.tripId || (attachToCurrentTrip || isRecent
      ? await ensureTrip(db, now, record.timestamp)
      : await findOrCreateTripForTimestamp(record.timestamp, db));
    await db.runAsync(
      'INSERT INTO records (id, timestamp, location_name, lat, lng, location_source, mode, trip_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      record.id, record.timestamp, record.locationName ?? null, record.lat ?? null, record.lng ?? null, record.locationSource ?? null, record.mode ?? 'walk', id
    );
    await refreshTripBounds(db, [id]);
    if (endTripId && !await closeActiveTrip(db, id, now)) throw new Error('Trip already closed');
    return id;
  });
  return tripId;
}

// 坐标先落库，避免慢速反查阻塞打卡。重复请求仅允许首个成功结果写入。
export async function saveCheckInPosition(id, lat, lng, provider) {
  const result = await runWrite(
    'UPDATE records SET lat = ?, lng = ?, location_source = ? WHERE id = ? AND trip_id IS NOT NULL AND (lat IS NULL OR lng IS NULL)',
    lat, lng, provider + '-wgs84', id
  );
  return result.changes > 0;
}

// 用同一条 SQL 检查旧值并更新，避免反查完成时覆盖用户刚输入的地名。
export async function saveCheckInAddress(id, lat, lng, previous, address) {
  await runWrite(
    'UPDATE records SET location_name = ? WHERE id = ? AND lat = ? AND lng = ? AND location_name IS ?',
    address, id, lat, lng, previous
  );
}

// 起止时间只由实际站点决定。新增、改时、删除和合并均在原写事务内调用。
/**
 * @param {SQLite.SQLiteDatabase} db
 * @param {string[]} ids
 */
async function refreshTripBounds(db, ids) {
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

/** @param {string} id @param {Partial<import('../types').TravelRecord>} patch */
export async function updateRecord(id, patch) {
  if (patch && 'tripId' in patch) throw new Error('POINT_CHANGED');
  const colMap = { locationName: 'location_name', lat: 'lat', lng: 'lng', mode: 'mode', timestamp: 'timestamp' };
  const validKeys = Object.keys(patch || {}).filter(k => k in colMap);
  if (!validKeys.length) return;
  const sets = validKeys.map(k => `${colMap[k]} = ?`).join(', ');
  const values = validKeys.map(k => patch[k] ?? null);
  const sql = `UPDATE records SET ${sets} WHERE id = ?`;
  if ('timestamp' in patch) {
    await withWriteTransaction(async db => {
      const row = await db.getFirstAsync('SELECT timestamp, trip_id FROM records WHERE id = ?', id);
      if (!row) throw new Error('POINT_CHANGED');
      if (!Number.isSafeInteger(patch.timestamp) || dayStart(row.timestamp) !== dayStart(patch.timestamp)) {
        throw new Error('POINT_DATE');
      }
      await db.runAsync(sql, ...values, id);
      if (row.trip_id && row.timestamp !== patch.timestamp) {
        await refreshTripBounds(db, [row.trip_id]);
      }
    });
  } else {
    await runWrite(sql, ...values, id);
  }
}

// 行程状态和末点必须仍属于本次操作。定位更新不改变插入顺序。
/** @param {import('../types').UndoState} action */
export async function undoTripAction({ tripId, recordId, type }) {
  const changed = await withWriteTransaction(async db => {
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
    return true;
  });
  return changed;
}

/** @param {SQLite.SQLiteDatabase} db */
async function removeRecord(db, id, tripId) {
  await db.runAsync('DELETE FROM records WHERE id = ? AND trip_id IS ?', id, tripId);
  const removed = await db.runAsync(
    'DELETE FROM trips WHERE id = ? AND NOT EXISTS (SELECT 1 FROM records WHERE trip_id = ?)',
    tripId, tripId
  );
  if (!removed.changes) await refreshTripBounds(db, [tripId]);
}

export async function deleteRecord(id) {
  await withWriteTransaction(async (db) => {
    const record = await db.getFirstAsync('SELECT trip_id FROM records WHERE id = ?', id);
    if (record) await removeRecord(db, id, record.trip_id);
  });
}

// ---------------- focus_sessions ----------------

const FOCUS_COLS = 'id, timestamp, goal_name AS goalName, duration, category, note, partial';

/**
 * @param {SQLite.SQLiteDatabase} db
 * @returns {Promise<import('../types').FocusSession[]>}
 */
function readFocusSessions(db) {
  return db.getAllAsync(`SELECT ${FOCUS_COLS} FROM focus_sessions ORDER BY timestamp ASC`);
}

/**
 * @param {SQLite.SQLiteDatabase} db
 * @param {number} start
 * @param {number} end
 * @returns {Promise<import('../types').FocusSession[]>}
 */
function readFocusSessionsBetween(db, start, end) {
  return db.getAllAsync(
    `SELECT ${FOCUS_COLS} FROM focus_sessions WHERE timestamp >= ? AND timestamp < ? ORDER BY timestamp ASC`,
    start, end
  );
}

export async function getFocusHistory() {
  return readFocusSessions(await getDb());
}

export async function getTodayFocusSessions() {
  const db = await getDb();
  const now = Date.now();
  return readFocusSessionsBetween(db, dayStart(now), dayStart(now, 1));
}

/**
 * @param {import('../types').FocusSession} record
 * @returns {Promise<void>}
 */
export async function saveFocusSession(record) {
  await runWrite(
    'INSERT INTO focus_sessions (id, timestamp, goal_name, duration, category, note, partial) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
    record.id, record.timestamp, record.goalName ?? null, record.duration ?? 0, record.category ?? null, record.note ?? null, record.partial ? 1 : 0
  );
}

export async function updateFocusSession(id, patch) {
  const colMap = { goalName: 'goal_name', duration: 'duration', category: 'category', note: 'note' };
  const keys = Object.keys(patch).filter(k => colMap[k]);
  if (!keys.length) return;
  const sets = keys.map(k => `${colMap[k]} = ?`).join(', ');
  const values = keys.map(k => patch[k] ?? null);
  await runWrite(`UPDATE focus_sessions SET ${sets} WHERE id = ?`, ...values, id);
}

/**
 * @param {string} group
 * @param {string} goalName
 */
export async function renameFocusTask(group, goalName) {
  // SQLite trim 默认只去掉半角空格，显式对齐 focusGoalGroup 使用的 JS trim。
  const spaces = '\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
  await runWrite(`UPDATE focus_sessions SET goal_name = ?
    WHERE trim(COALESCE(NULLIF(goal_name, ''), ?), ?) = ?`,
    goalName, focusGoalGroup(null), spaces, group);
}

export async function deleteFocusSession(id) {
  await runWrite('DELETE FROM focus_sessions WHERE id = ?', id);
}

// ---------------- 全局工具 ----------------

/** @param {SQLite.SQLiteDatabase} db */
async function readHistory(db) {
  return {
    records: await readRecords(db),
    focusSessions: await readFocusSessions(db),
  };
}

// 备份、CSV 和恢复预览从同一个 SQLite 读快照取得三张业务表。
export function readBackupTables() {
  return withIsolatedTransaction('read', async (db) => ({
    revision: await readBackupRevision(db),
    trips: await readTrips(db),
    ...await readHistory(db),
  }));
}

/** @returns {Promise<import('../types').BackupPackage['counts']>} */
export async function getDataCounts() {
  const db = await getDb();
  return db.getFirstAsync(`
    SELECT (SELECT COUNT(*) FROM records) AS records,
           (SELECT COUNT(*) FROM focus_sessions) AS focus,
           (SELECT COUNT(*) FROM trips) AS trips
  `);
}

/**
 * @param {SQLite.SQLiteDatabase} db
 * @returns {Promise<string>}
 */
async function readDataRevision(db) {
  const row = /** @type {{version: string}} */ (
    await db.getFirstAsync('SELECT CAST(version AS TEXT) AS version FROM data_revision WHERE id = 1')
  );
  return row.version;
}

export async function getDataRevision() {
  return readDataRevision(await getDb());
}

/** @param {string | null} previousRevision */
export async function readInsightsSnapshot(previousRevision) {
  if (await getDataRevision() === previousRevision) return null;

  return withIsolatedTransaction('read', async (db) => ({
    revision: await readDataRevision(db),
    ...await readHistory(db),
  }));
}

/** @param {string | null} previousRevision */
export function readHomeSnapshot(previousRevision, now = Date.now()) {
  const start = dayStart(now);
  const end = dayStart(now, 1);
  return withIsolatedTransaction('read', async (db) => {
    const revision = await readDataRevision(db);
    return {
      revision,
      today: await readRecordsBetween(db, start, end),
      focus: await readFocusSessionsBetween(db, start, end),
      trips: await readTrips(db, [start, end]),
      history: revision === previousRevision ? null : {
        ...await db.getFirstAsync(`SELECT EXISTS(SELECT 1 FROM records) AS hasRecords,
          EXISTS(SELECT 1 FROM focus_sessions) AS hasFocus`),
        records: await db.getAllAsync(`SELECT timestamp, location_name AS locationName FROM records
          WHERE timestamp >= ? ORDER BY timestamp ASC`, now - 90 * DAY_MS),
      },
    };
  });
}

// 数据库重建后版本计数可能重复，备份凭据同时绑定本库的设备标识。
/** @param {SQLite.SQLiteDatabase} db */
async function readBackupRevision(db) {
  const row = /** @type {{revision: string} | null} */ (await db.getFirstAsync(
    "SELECT device_id || ':' || version AS revision FROM database_meta, data_revision WHERE database_meta.id = 1 AND data_revision.id = 1"
  ));
  if (!row?.revision) throw new Error('Missing backup revision');
  return row.revision;
}

export async function getBackupRevision() {
  return readBackupRevision(await getDb());
}

export function readBackupIds() {
  return withIsolatedTransaction('read', async db => ({
    revision: await readBackupRevision(db),
    trips: await db.getAllAsync('SELECT id FROM trips'),
    records: await db.getAllAsync('SELECT id FROM records'),
    focusSessions: await db.getAllAsync('SELECT id FROM focus_sessions'),
  }));
}

function commitBackupChange(expected, change) {
  return withWriteTransaction(async db => {
    if (expected != null && expected !== await readBackupRevision(db)) {
      throw Object.assign(new Error('CONFLICT'), { code: 'CONFLICT' });
    }
    await change(db);
    return readBackupRevision(db);
  });
}

/** @param {string} [expected] */
export async function clearAll(expected = undefined) {
  return commitBackupChange(expected, async (db) => {
    await db.runAsync('DELETE FROM trips');
    await db.runAsync('DELETE FROM focus_sessions');
  });
}

// 共享插入逻辑（须在事务内调用）：replaceAllData 与 importRecords 复用，
// 输入沿用备份格式的 camelCase 字段。
async function insertPayloadRows(db, payload, merge = false) {
  const statements = new Map();
  async function insert(sql, ...values) {
    if (!statements.has(sql)) {
      statements.set(sql, await db.prepareAsync(merge ? sql + ' ON CONFLICT(id) DO NOTHING' : sql));
    }
    const result = await statements.get(sql).executeAsync(...values);
    if (!merge && result.changes !== 1) throw new Error('Missing backup row');
    return result;
  }
  try {
    await insertRows(db, payload, insert);
  } finally {
    await Promise.all([...statements.values()].map(statement => statement.finalizeAsync()));
  }
}

async function insertRows(db, payload, insert) {
  const { trips = [], records = [], focusSessions = [] } = payload || {};

  // 合并时保留本地活动行程，新增的其他活动行程按末站归档。
  let hasActiveTrip = !!await db.getFirstAsync('SELECT id FROM trips WHERE is_active = 1 LIMIT 1');

  const changedTrips = new Set();
  for (const trip of trips) {
    const isActive = !!trip.isActive && !hasActiveTrip;
    const result = await insert(
      'INSERT INTO trips (id, start_ts, end_ts, name, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      trip.id, trip.startTs, isActive ? null : trip.endTs ?? trip.startTs,
      trip.name ?? null, isActive ? 1 : 0, trip.createdAt ?? Date.now()
    );
    if (result.changes && isActive) hasActiveTrip = true;
  }

  for (const r of records) {
    const result = await insert(
      'INSERT INTO records (id, timestamp, location_name, lat, lng, location_source, mode, trip_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      r.id, r.timestamp, r.locationName ?? null, r.lat ?? null, r.lng ?? null, r.locationSource ?? null, r.mode ?? 'walk', r.tripId
    );
    if (result.changes) changedTrips.add(r.tripId);
  }
  await refreshTripBounds(db, [...changedTrips]);
  for (const f of focusSessions) {
    await insert(
      'INSERT INTO focus_sessions (id, timestamp, goal_name, duration, category, note, partial) VALUES (?, ?, ?, ?, ?, ?, ?)',
      f.id, f.timestamp, f.goalName ?? null, f.duration ?? 0, f.category ?? null, f.note ?? null, f.partial ? 1 : 0
    );
  }
}

// 原子替换全部业务数据（备份「回到这个时间点」恢复与撤销恢复用）：
// 清空 + 插入在同一事务内完成，中途失败时当前数据保持原样。
/** @param {string} [expected] */
export async function replaceAllData(payload, expected = undefined) {
  return commitBackupChange(expected, async (db) => {
    await db.runAsync('DELETE FROM records');
    await db.runAsync('DELETE FROM focus_sessions');
    await db.runAsync('DELETE FROM trips');
    await insertPayloadRows(db, payload);
  });
}

/** @param {string} [expected] */
export async function importRecords(payload, expected = undefined) {
  return commitBackupChange(expected, async (db) => {
    await insertPayloadRows(db, payload, true);
  });
}
