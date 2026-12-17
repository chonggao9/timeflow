// @ts-check
// 数据存储层：trips + records + focus_sessions + sync_meta。
// 存储边界说明：
// 1. Expo SQLite 仅限 App 进程使用，桌面小组件进程唯一数据通道为 AsyncStorage/SharedPreferences 快照。
// 2. 业务数据必须走已封装的 store 函数，禁止在业务与 UI 组件层拼接执行裸 SQL。
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SQLite from 'expo-sqlite';
import { dayStart } from '../utils/dateUtils';
import { focusGoalGroup } from '../utils/focusRules';
import { calculateCheckInStreak, TRIP_TIMEOUT_MS } from '../utils/travelRules';
import { TRANSPORT_MODE_KEY } from './preferenceKeys';
import { saveWidgetSnapshot, saveLegacyFocusWeek } from '../../widget/snapshotStorage';

// 旧缓存仅在提交后清理，业务记录以 SQLite 为准。
const RECORDS_KEY = 'timeflow_records';

const DB_NAME = 'timeflow.db';
const DB_VERSION = 2;
const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS trips (
    id TEXT PRIMARY KEY,
    start_ts INTEGER NOT NULL,
    end_ts INTEGER,
    name TEXT,
    is_active INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_trips_start ON trips(start_ts);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_trips_one_active ON trips(is_active) WHERE is_active = 1;

  CREATE TABLE IF NOT EXISTS records (
    id TEXT PRIMARY KEY,
    timestamp INTEGER NOT NULL,
    location_name TEXT,
    lat REAL,
    lng REAL,
    location_source TEXT,
    mode TEXT NOT NULL,
    trip_id TEXT NOT NULL,
    FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_records_ts ON records(timestamp);
  CREATE INDEX IF NOT EXISTS idx_records_trip ON records(trip_id);

  CREATE TABLE IF NOT EXISTS focus_sessions (
    id TEXT PRIMARY KEY,
    timestamp INTEGER NOT NULL,
    goal_name TEXT,
    duration INTEGER NOT NULL,
    category TEXT,
    note TEXT,
    partial INTEGER DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_focus_ts ON focus_sessions(timestamp);
  CREATE INDEX IF NOT EXISTS idx_focus_cat ON focus_sessions(category);

  CREATE TABLE IF NOT EXISTS sync_meta (
    user_id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL,
    last_sync_at INTEGER,
    sync_token TEXT,
    schema_version INTEGER NOT NULL DEFAULT 2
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

// 旧数据无 tripId，统一归为该值（一条历史行程）
const makeTripId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const makeId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

// SQLite 单例：打开 + 建表 + 一次性迁移。所有读写先 await 它。
let dbPromise = null;
function getDb() {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      // WAL 与 foreign keys 必须在事务外执行
      await db.execAsync('PRAGMA journal_mode = WAL;');
      await db.execAsync('PRAGMA foreign_keys = ON;');
      const versionRow = await db.getFirstAsync('PRAGMA user_version');
      const version = versionRow?.user_version || 0;
      if (version < DB_VERSION) {
        await migrateV1ToV2(db);
      } else {
        await db.execAsync(SCHEMA_SQL);
      }
      try {
        await db.execAsync('ALTER TABLE focus_sessions ADD COLUMN partial INTEGER DEFAULT 0;');
      } catch (e) {
        // 列已存在时静默跳过
      }
      // 旧版没有坐标来源。保留原值，不能从经纬度推断其坐标系。
      const hasSource = () => db.getFirstAsync("SELECT 1 FROM pragma_table_info('records') WHERE name = 'location_source'");
      if (!await hasSource()) {
        try {
          await db.execAsync('ALTER TABLE records ADD COLUMN location_source TEXT');
        } catch (error) {
          if (!await hasSource()) throw error; // 另一运行时可能已完成升级
        }
      }
      await initSyncMeta(db);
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
    await db.execAsync('PRAGMA foreign_keys = ON;');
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

// 初始化 sync_meta：仅当不存在 'local' 行时插入 device_id。
async function initSyncMeta(db) {
  const existing = await db.getFirstAsync('SELECT user_id FROM sync_meta WHERE user_id = ?', 'local');
  if (!existing) {
    const deviceId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    await db.runAsync(
      'INSERT OR IGNORE INTO sync_meta (user_id, device_id, schema_version) VALUES (?, ?, ?)',
      'local', deviceId, DB_VERSION
    );
  }
}

// 从旧表/旧 AsyncStorage 一次性迁移到 v2 结构
async function migrateV1ToV2(db) {
  // 1. 收集旧记录：优先从 legacy 表读取，否则从旧 records 表
  let legacyRecords = [];
  const hasLegacyTable = await db.getFirstAsync(
    "SELECT 1 FROM sqlite_master WHERE type='table' AND name='records_legacy'"
  );
  if (hasLegacyTable) {
    legacyRecords = await db.getAllAsync('SELECT * FROM records_legacy ORDER BY timestamp ASC');
  } else {
    const hasOldTable = await db.getFirstAsync(
      "SELECT 1 FROM sqlite_master WHERE type='table' AND name='records'"
    );
    if (hasOldTable) {
      // 先把旧 records 表重命名到 legacy，避免新 schema 创建后冲突
      await db.execAsync('DROP INDEX IF EXISTS idx_records_ts;');
      await db.execAsync('DROP INDEX IF EXISTS idx_records_trip;');
      await db.execAsync('ALTER TABLE records RENAME TO records_legacy;');
      legacyRecords = await db.getAllAsync('SELECT * FROM records_legacy ORDER BY timestamp ASC');
    }
  }

  // 2. 创建当前版本的表
  await db.execAsync(SCHEMA_SQL);

  await initSyncMeta(db);

  if (!legacyRecords.length) {
    await db.execAsync(`PRAGMA user_version = ${DB_VERSION};`);
    return;
  }

  // 3. 拆分记录
  const focusSessions = [];
  const travelRecords = [];
  for (const r of legacyRecords) {
    if (r.mode === 'focus') {
      focusSessions.push(r);
    } else {
      travelRecords.push(r);
    }
  }

  // 4. 聚合 trips
  const now = Date.now();
  const tripsMap = new Map();
  const tripGroups = {};
  for (const r of travelRecords) {
    const tripId = r.trip_id || r.tripId;
    if (tripId) {
      if (!tripGroups[tripId]) tripGroups[tripId] = [];
      tripGroups[tripId].push(r);
    }
  }

  // 无 tripId 的 orphan 记录按同一自然日 + 相邻间隔 ≤ 90 分钟聚合
  const orphanRecords = travelRecords.filter(r => !(r.trip_id || r.tripId));
  orphanRecords.sort((a, b) => a.timestamp - b.timestamp);
  const orphanGroups = [];
  let currentGroup = null;
  for (const r of orphanRecords) {
    if (!currentGroup || r.timestamp - currentGroup.last.timestamp > TRIP_TIMEOUT_MS || dayStart(r.timestamp) !== dayStart(currentGroup.last.timestamp)) {
      currentGroup = { id: makeTripId(), first: r, last: r, records: [r] };
      orphanGroups.push(currentGroup);
    } else {
      currentGroup.records.push(r);
      currentGroup.last = r;
    }
  }


  // 有 tripId 的分组
  for (const [tid, recs] of Object.entries(tripGroups)) {
    recs.sort((a, b) => a.timestamp - b.timestamp);
    const start = recs[0].timestamp;
    const end = recs[recs.length - 1].timestamp;
    tripsMap.set(tid, { id: tid, start, end, records: recs });
  }
  for (const g of orphanGroups) {
    tripsMap.set(g.id, { id: g.id, start: g.first.timestamp, end: g.last.timestamp, records: g.records });
  }

  // 确定 active trip：最近一条记录所在 trip，且未超时/未跨日
  const allTravelSorted = [...travelRecords].sort((a, b) => a.timestamp - b.timestamp);
  let activeTripId = null;
  if (allTravelSorted.length) {
    const last = allTravelSorted[allTravelSorted.length - 1];
    const lastTripId = last.trip_id || last.tripId;
    if (lastTripId && tripsMap.has(lastTripId)) {
      const lastTs = last.timestamp;
      if (now - lastTs <= TRIP_TIMEOUT_MS && dayStart(now) === dayStart(lastTs)) {
        activeTripId = lastTripId;
      }
    } else {
      // 在 orphan 分组中找最后一条
      for (let i = orphanGroups.length - 1; i >= 0; i--) {
        const g = orphanGroups[i];
        if (now - g.last.timestamp <= TRIP_TIMEOUT_MS && dayStart(now) === dayStart(g.last.timestamp)) {
          activeTripId = g.id;
          break;
        }
      }
    }
  }

  // 5. 写入新表（整体事务）
  await db.withTransactionAsync(async () => {
    for (const trip of tripsMap.values()) {
      const isActive = trip.id === activeTripId ? 1 : 0;
      await db.runAsync(
        'INSERT OR IGNORE INTO trips (id, start_ts, end_ts, name, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        trip.id, trip.start, trip.end, null, isActive, trip.start
      );
    }

    for (const r of travelRecords) {
      const tripId = r.trip_id || r.tripId;
      let finalTripId = tripId;
      if (!finalTripId || !tripsMap.has(finalTripId)) {
        // 找一个时间覆盖的 orphan trip
        const group = orphanGroups.find(g => g.records.includes(r));
        finalTripId = group ? group.id : makeTripId();
        if (!tripsMap.has(finalTripId)) {
          await db.runAsync(
            'INSERT OR IGNORE INTO trips (id, start_ts, end_ts, name, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?)',
            finalTripId, r.timestamp, r.timestamp, null, 0, r.timestamp
          );
          tripsMap.set(finalTripId, { id: finalTripId });
        }
      }
      await db.runAsync(
        'INSERT OR IGNORE INTO records (id, timestamp, location_name, lat, lng, location_source, mode, trip_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        r.id, r.timestamp, r.location_name ?? r.locationName ?? null, r.lat ?? null, r.lng ?? null, r.locationSource ?? r.location_source ?? null, r.mode ?? 'walk', finalTripId
      );
    }

    for (const r of focusSessions) {
      // 旧表把专注任务名存在 location_name 列（旧代码写入的是 locationName），
      // 这里同时兼容 snake_case / camelCase，否则迁移后任务名全部丢失。
      const goalName = r.goal_name ?? r.goalName ?? r.location_name ?? r.locationName ?? null;
      await db.runAsync(
        'INSERT OR IGNORE INTO focus_sessions (id, timestamp, goal_name, duration, category, note) VALUES (?, ?, ?, ?, ?, ?)',
        r.id, r.timestamp, goalName, r.duration ?? 0, r.category ?? null, r.note ?? null
      );
    }
  });

  // 6. 清理 legacy 表并标记版本
  await db.execAsync('DROP TABLE IF EXISTS records_legacy;');
  await db.execAsync(`PRAGMA user_version = ${DB_VERSION};`);
}

// 记住/读取上次出行方式
export async function getLastMode() {
  try { return await AsyncStorage.getItem(TRANSPORT_MODE_KEY) || 'walk'; } catch (e) { return 'walk'; }
}
export async function setLastMode(mode) {
  try { await AsyncStorage.setItem(TRANSPORT_MODE_KEY, mode); } catch (e) {}
}

// ---------------- trips ----------------

/**
 * @param {SQLite.SQLiteDatabase} db
 * @returns {Promise<import('../types').Trip[]>}
 */
async function readTrips(db) {
  const rows = await db.getAllAsync('SELECT id, start_ts AS startTs, end_ts AS endTs, name, is_active AS isActive, created_at AS createdAt FROM trips ORDER BY start_ts ASC');
  return rows.map(r => ({ ...r, isActive: !!r.isActive }));
}

export async function getTrips() {
  return readTrips(await getDb());
}

export async function getTripById(id) {
  if (!id) return null;
  const db = await getDb();
  const row = await db.getFirstAsync(
    'SELECT id, start_ts AS startTs, end_ts AS endTs, name, is_active AS isActive, created_at AS createdAt FROM trips WHERE id = ?',
    id
  );
  if (!row) return null;
  return { ...row, isActive: !!row.isActive };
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
async function ensureTrip(db, now) {
  const currentId = await resolveCurrentTrip(db, now);
  if (currentId) return currentId;
  const id = makeTripId();
  await db.runAsync(
    'INSERT INTO trips (id, start_ts, end_ts, name, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    id, now, null, null, 1, now
  );
  return id;
}

/** @param {string} tripId */
export function endTrip(tripId) {
  return withWriteTransaction((db) => closeActiveTrip(db, tripId, Date.now()));
}

export async function setCurrentTripId(id) {
  await withWriteTransaction(async (db) => {
    await db.runAsync('UPDATE trips SET is_active = 0');
    if (id) {
      await db.runAsync('UPDATE trips SET is_active = 1 WHERE id = ?', id);
    }
  });
}

// 根据 timestamp 查找所属 trip（用于补记/导入）。
// 策略：找同一天内时间相近（<= TRIP_TIMEOUT_MS）的现有 trip 进行聚合并扩展边界；否则新建已完结 trip。
async function findOrCreateTripForTimestamp(ts, db) {
  const targetDay = dayStart(ts);
  const nextDay = dayStart(ts, 1);
  // 查找同一天的现有 trips
  const sameDayTrips = await db.getAllAsync(
    'SELECT id, start_ts, end_ts, is_active FROM trips WHERE start_ts >= ? AND start_ts < ?',
    targetDay, nextDay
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

    if (bestTrip) {
      // 扩展该 trip 的起止边界（若需要）
      if (ts < bestTrip.start_ts) {
        await db.runAsync('UPDATE trips SET start_ts = ? WHERE id = ?', ts, bestTrip.id);
      } else if (bestTrip.end_ts !== null && ts > bestTrip.end_ts && bestTrip.is_active === 0) {
        await db.runAsync('UPDATE trips SET end_ts = ? WHERE id = ?', ts, bestTrip.id);
      }
      return bestTrip.id;
    }
  }

  // 没有同一天在超时范围内的行程，新建非活跃行程
  const id = makeTripId();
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

export async function getCheckInStreak(now = Date.now()) {
  const db = await getDb();
  const records = await db.getAllAsync('SELECT timestamp FROM records WHERE timestamp < ?', dayStart(now, 1));
  return calculateCheckInStreak(records, now);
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
      ? await ensureTrip(db, now)
      : await findOrCreateTripForTimestamp(record.timestamp, db));
    await db.runAsync(
      'INSERT INTO records (id, timestamp, location_name, lat, lng, location_source, mode, trip_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      record.id, record.timestamp, record.locationName ?? null, record.lat ?? null, record.lng ?? null, record.locationSource ?? null, record.mode ?? 'walk', id
    );
    if (endTripId && !await closeActiveTrip(db, id, now)) throw new Error('Trip already closed');
    return id;
  });
  await syncWidgetSnapshot().catch(() => {});
  return tripId;
}

// 坐标先落库，避免慢速反查阻塞打卡。重复请求仅允许首个成功结果写入。
export async function saveCheckInPosition(id, lat, lng, provider) {
  const result = await runWrite(
    'UPDATE records SET lat = ?, lng = ?, location_source = ? WHERE id = ? AND trip_id IS NOT NULL AND (lat IS NULL OR lng IS NULL)',
    lat, lng, provider + '-wgs84', id
  );
  if (result.changes) await syncWidgetSnapshot().catch(() => {});
  return result.changes > 0;
}

// 用同一条 SQL 检查旧值并更新，避免反查完成时覆盖用户刚输入的地名。
export async function saveCheckInAddress(id, lat, lng, previous, address) {
  const result = await runWrite(
    'UPDATE records SET location_name = ? WHERE id = ? AND lat = ? AND lng = ? AND location_name IS ?',
    address, id, lat, lng, previous
  );
  if (result.changes) await syncWidgetSnapshot().catch(() => {});
}

/** @param {string} id @param {Partial<import('../types').TravelRecord>} patch */
export async function updateRecord(id, patch) {
  const colMap = { locationName: 'location_name', lat: 'lat', lng: 'lng', mode: 'mode', tripId: 'trip_id', timestamp: 'timestamp' };
  const validKeys = Object.keys(patch || {}).filter(k => k in colMap);
  if (!validKeys.length) return;
  const sets = validKeys.map(k => `${colMap[k]} = ?`).join(', ');
  const values = validKeys.map(k => patch[k] ?? null);
  const sql = `UPDATE records SET ${sets} WHERE id = ?`;
  if ('timestamp' in patch) {
    await withWriteTransaction(async db => {
      const row = await db.getFirstAsync('SELECT timestamp, trip_id FROM records WHERE id = ?', id);
      if (!row || 'tripId' in patch) throw new Error('POINT_CHANGED');
      if (!Number.isSafeInteger(patch.timestamp) || dayStart(row.timestamp) !== dayStart(patch.timestamp)) {
        throw new Error('POINT_DATE');
      }
      await db.runAsync(sql, ...values, id);
      if (row.trip_id && row.timestamp !== patch.timestamp) {
        await db.runAsync(`UPDATE trips SET
          start_ts = (SELECT MIN(timestamp) FROM records WHERE trip_id = trips.id),
          end_ts = CASE WHEN is_active = 1 THEN NULL ELSE
            (SELECT MAX(timestamp) FROM records WHERE trip_id = trips.id) END
          WHERE id = ?`, row.trip_id);
      }
    });
  } else {
    await runWrite(sql, ...values, id);
  }
  await syncWidgetSnapshot().catch(() => {});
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
  if (changed) await syncWidgetSnapshot().catch(() => {});
  return changed;
}

/** @param {SQLite.SQLiteDatabase} db */
async function removeRecord(db, id, tripId) {
  await db.runAsync('DELETE FROM records WHERE id = ? AND trip_id IS ?', id, tripId);
  await db.runAsync(
    'DELETE FROM trips WHERE id = ? AND NOT EXISTS (SELECT 1 FROM records WHERE trip_id = ?)',
    tripId, tripId
  );
}

export async function deleteRecord(id) {
  await withWriteTransaction(async (db) => {
    const record = await db.getFirstAsync('SELECT trip_id FROM records WHERE id = ?', id);
    if (record) await removeRecord(db, id, record.trip_id);
  });
  await syncWidgetSnapshot().catch(() => {});
}

// ---------------- focus_sessions ----------------

const FOCUS_COLS = 'id, timestamp, goal_name AS goalName, duration, category, note, COALESCE(partial, 0) AS partial';

/**
 * @param {SQLite.SQLiteDatabase} db
 * @returns {Promise<import('../types').FocusSession[]>}
 */
function readFocusSessions(db) {
  return db.getAllAsync(`SELECT ${FOCUS_COLS} FROM focus_sessions ORDER BY timestamp ASC`);
}

export async function getFocusSessions() {
  return readFocusSessions(await getDb());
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

export async function getTodayFocusSessions() {
  const db = await getDb();
  const now = Date.now();
  return readFocusSessionsBetween(db, dayStart(now), dayStart(now, 1));
}

export async function getFocusSessionById(id) {
  if (!id) return null;
  const db = await getDb();
  return db.getFirstAsync(`SELECT ${FOCUS_COLS} FROM focus_sessions WHERE id = ?`, id);
}

let pendingWidgetSnapshot = Promise.resolve();

export function syncWidgetSnapshot(now = Date.now()) {
  const result = pendingWidgetSnapshot.then(() => publishWidgetSnapshot(now));
  pendingWidgetSnapshot = result.then(() => {});
  return result;
}

async function publishWidgetSnapshot(now) {
  try {
    const today0 = dayStart(now);
    const todayEnd = dayStart(now, 1);
    const sixtyDaysAgo = dayStart(now, -60);
    const focusDays = Array.from({ length: 8 }, (_, i) => dayStart(now, i - 6));
    const { todayRecords, recentRows, focusRows } = await withIsolatedTransaction('read', async (db) => {
      const todayRecords = await readRecordsBetween(db, today0, todayEnd);
      /** @type {{timestamp: number}[]} */
      const recentRows = await db.getAllAsync(
        'SELECT timestamp FROM records WHERE timestamp >= ? ORDER BY timestamp ASC',
        sixtyDaysAgo
      );
      /** @type {{timestamp: number, duration: number}[]} */
      const focusRows = await db.getAllAsync(
        'SELECT timestamp, duration FROM focus_sessions WHERE timestamp >= ? ORDER BY timestamp ASC',
        focusDays[0]
      );
      return { todayRecords, recentRows, focusRows };
    });
    const focusMinutes = Array(7).fill(0);
    for (const r of focusRows || []) {
      if (!r || !r.timestamp) continue;
      const slot = focusDays.findIndex((start, i) =>
        i < 7 && r.timestamp >= start && r.timestamp < focusDays[i + 1]);
      if (slot >= 0) focusMinutes[slot] += Math.round((Number(r.duration) || 0) / 60);
    }

    const snapshot = {
      v: 1,
      updatedAt: now,
      travel: {
        todayRecords: todayRecords || [],
        recentTimestamps: (recentRows || []).map((r) => r.timestamp).filter(Boolean),
        count: (todayRecords || []).length,
      },
      focus: {
        todayCompletedMinutes: focusMinutes[6] || 0,
        past6DaysMinutes: focusMinutes.slice(0, 6),
      },
    };

    await saveWidgetSnapshot(snapshot);
    await saveLegacyFocusWeek(today0, focusMinutes);

    return snapshot;
  } catch (e) {
    return null;
  }
}

/**
 * @param {import('../types').FocusSession & { locationName?: string | null }} record
 * @returns {Promise<void>}
 */
export async function saveFocusSession(record) {
  await runWrite(
    'INSERT INTO focus_sessions (id, timestamp, goal_name, duration, category, note, partial) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
    record.id, record.timestamp, record.goalName ?? record.locationName ?? null, record.duration ?? 0, record.category ?? null, record.note ?? null, record.partial ? 1 : 0
  );
  await syncWidgetSnapshot(Date.now()).catch(() => {});
}

export async function updateFocusSession(id, patch) {
  const normalized = { ...patch };
  if ('locationName' in normalized) {
    normalized.goalName = normalized.locationName;
    delete normalized.locationName;
  }
  const colMap = { goalName: 'goal_name', duration: 'duration', category: 'category', note: 'note' };
  const keys = Object.keys(normalized).filter(k => colMap[k]);
  if (!keys.length) return;
  const sets = keys.map(k => `${colMap[k]} = ?`).join(', ');
  const values = keys.map(k => normalized[k] ?? null);
  await runWrite(`UPDATE focus_sessions SET ${sets} WHERE id = ?`, ...values, id);
  await syncWidgetSnapshot().catch(() => {});
}

/**
 * @param {string} group
 * @param {string} goalName
 */
export async function renameFocusTask(group, goalName) {
  await withWriteTransaction(async (db) => {
    /** @type {Array<{id: string, goalName: string | null}>} */
    const sessions = await db.getAllAsync('SELECT id, goal_name AS goalName FROM focus_sessions');
    for (const session of sessions) {
      if (focusGoalGroup(session.goalName) === group) {
        await db.runAsync('UPDATE focus_sessions SET goal_name = ? WHERE id = ?', goalName, session.id);
      }
    }
  });
}

export async function deleteFocusSession(id) {
  await runWrite('DELETE FROM focus_sessions WHERE id = ?', id);
  await syncWidgetSnapshot().catch(() => {});
}

// ---------------- sync_meta ----------------

export async function getSyncMeta() {
  const db = await getDb();
  const row = await db.getFirstAsync('SELECT user_id AS userId, device_id AS deviceId, last_sync_at AS lastSyncAt, sync_token AS syncToken, schema_version AS schemaVersion FROM sync_meta WHERE user_id = ?', 'local');
  if (!row) return null;
  return { ...row, schemaVersion: row.schemaVersion || DB_VERSION };
}

export async function setSyncMeta(patch) {
  const updates = [];
  const values = [];
  if ('lastSyncAt' in patch) { updates.push('last_sync_at = ?'); values.push(patch.lastSyncAt); }
  if ('syncToken' in patch) { updates.push('sync_token = ?'); values.push(patch.syncToken); }
  if ('schemaVersion' in patch) { updates.push('schema_version = ?'); values.push(patch.schemaVersion); }
  if (!updates.length) return;
  await runWrite(`UPDATE sync_meta SET ${updates.join(', ')} WHERE user_id = 'local'`, ...values);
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
      trips: await readTrips(db),
      history: revision === previousRevision ? null : await readHistory(db),
    };
  });
}

// 数据库重建后版本计数可能重复，备份凭据同时绑定本库的设备标识。
/** @param {SQLite.SQLiteDatabase} db */
async function readBackupRevision(db) {
  const row = /** @type {{revision: string} | null} */ (await db.getFirstAsync(
    "SELECT device_id || ':' || version AS revision FROM sync_meta, data_revision WHERE user_id = 'local' AND id = 1"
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
  const revision = await commitBackupChange(expected, async (db) => {
    await db.runAsync('DELETE FROM trips');
    await db.runAsync('DELETE FROM records');
    await db.runAsync('DELETE FROM focus_sessions');
    await db.runAsync("UPDATE sync_meta SET last_sync_at = NULL, sync_token = NULL WHERE user_id = 'local'");
  });
  await AsyncStorage.removeItem(RECORDS_KEY).catch(() => {});
  await syncWidgetSnapshot().catch(() => {});
  return revision;
}

// 共享插入逻辑（须在事务内调用）：replaceAllData 与 importRecords 复用，
// 列清单与 camel/snake 兜底只维护这一份，避免两处漂移导致恢复丢字段。
async function insertPayloadRows(db, payload, merge = false) {
  const statements = new Map();
  async function insert(sql, ...values) {
    if (!statements.has(sql)) {
      statements.set(sql, await db.prepareAsync(merge ? sql + ' ON CONFLICT(id) DO NOTHING' : sql));
    }
    const result = await statements.get(sql).executeAsync(...values);
    if (!merge && result.changes !== 1) throw new Error('Missing backup row');
  }
  try {
    await insertRows(db, payload, insert, merge);
  } finally {
    await Promise.all([...statements.values()].map(statement => statement.finalizeAsync()));
  }
}

async function insertRows(db, payload, insert, merge) {
  const { trips = [], records = [], focusSessions = [] } = payload || {};

  // 检查当前库中是否已有 active trip
  const activeRow = await db.getFirstAsync('SELECT id FROM trips WHERE is_active = 1 LIMIT 1');
  let hasActiveTrip = !!activeRow;

  // 预先建立属于各个 trip 的记录最大时间戳映射，用于归档未结束行程时兜底 end_ts
  const tripMaxTs = new Map();
  for (const r of records) {
    const tid = r.tripId || r.trip_id;
    if (tid && r.timestamp) {
      const prev = tripMaxTs.get(tid) || 0;
      if (r.timestamp > prev) tripMaxTs.set(tid, r.timestamp);
    }
  }

  const knownTrips = merge ? new Set((await db.getAllAsync('SELECT id FROM trips')).map(row => row.id)) : null;
  for (const trip of trips) {
    if (knownTrips?.has(trip.id)) continue;
    const startTs = trip.startTs ?? trip.start_ts ?? 0;
    let endTs = trip.endTs ?? trip.end_ts ?? null;
    let isActive = trip.isActive ?? trip.is_active ?? false;
    isActive = (isActive === 1 || isActive === true);

    // 若当前已存在活跃行程，导入的进行中行程须降级为已结束，避免 idx_trips_one_active 冲突
    if (isActive) {
      if (hasActiveTrip) {
        if (!activeRow || activeRow.id !== trip.id) {
          isActive = false;
          if (!endTs) {
            endTs = tripMaxTs.get(trip.id) || startTs || Date.now();
          }
        }
      } else {
        hasActiveTrip = true;
      }
    }

    await insert(
      'INSERT INTO trips (id, start_ts, end_ts, name, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      trip.id, startTs, endTs, trip.name ?? null, isActive ? 1 : 0, trip.createdAt ?? trip.created_at ?? Date.now()
    );
  }

  // 收集当前库中已存在的所有合法 trip id，避免孤立 record 触发外键异常
  const existingTrips = await db.getAllAsync('SELECT id FROM trips');
  const validTripIds = new Set((existingTrips || []).map((t) => t.id));

  const knownRecords = merge ? new Set((await db.getAllAsync('SELECT id FROM records')).map(row => row.id)) : null;
  for (const r of records) {
    if (knownRecords?.has(r.id)) continue;
    let tripId = r.tripId || r.trip_id;
    if (!tripId || !validTripIds.has(tripId)) {
      if (!merge) throw new Error("Invalid trip reference");
      tripId = await findOrCreateTripForTimestamp(r.timestamp, db);
      validTripIds.add(tripId);
    }
    await insert(
      'INSERT INTO records (id, timestamp, location_name, lat, lng, location_source, mode, trip_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      r.id, r.timestamp, r.locationName ?? r.location_name ?? null, r.lat ?? null, r.lng ?? null, r.locationSource ?? r.location_source ?? null, r.mode ?? 'walk', tripId
    );
  }
  for (const f of focusSessions) {
    await insert(
      'INSERT INTO focus_sessions (id, timestamp, goal_name, duration, category, note, partial) VALUES (?, ?, ?, ?, ?, ?, ?)',
      f.id, f.timestamp, f.goalName ?? f.goal_name ?? f.locationName ?? null, f.duration ?? 0, f.category ?? null, f.note ?? null, f.partial ? 1 : 0
    );
  }
}

// 原子替换全部业务数据（备份「回到这个时间点」恢复与撤销恢复用）：
// 清空 + 插入在同一事务内完成，中途失败时当前数据保持原样。
/** @param {string} [expected] */
export async function replaceAllData(payload, expected = undefined) {
  const revision = await commitBackupChange(expected, async (db) => {
    await db.runAsync('DELETE FROM records');
    await db.runAsync('DELETE FROM focus_sessions');
    await db.runAsync('DELETE FROM trips');
    await insertPayloadRows(db, payload);
  });
  await AsyncStorage.removeItem(RECORDS_KEY).catch(() => {});
  await syncWidgetSnapshot().catch(() => {});
  return revision;
}

/** @param {string} [expected] */
export async function importRecords(payload, expected = undefined) {
  const revision = await commitBackupChange(expected, async (db) => {
    await insertPayloadRows(db, payload, true);
  });
  await syncWidgetSnapshot().catch(() => {});
  return revision;
}
