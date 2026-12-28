// @ts-check
// 数据存储层：行程、打卡、专注、路线模板、引导和数据库元数据。
// 业务数据必须走已封装的 store 函数，禁止在业务与 UI 组件层拼接执行裸 SQL。
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SQLite from 'expo-sqlite';
import { TRANSPORT_MODES } from '../utils/travelRules';
import { batchMerge, batchReplace, focus, travel, snapshot, backup } from './repositoryFlags';
import { createPlanRepository } from './planQueries';
import { createRouteRepository } from './routeRepository';
import { createFocusRepository } from './focusRepository';
import { legacyFocus, legacyTravel, legacySnapshot, legacyBackup } from './legacyRepositories';
import { createTravelRepository } from './travelRepository';
import { createSnapshotRepository } from './snapshotRepository';
import { createBackupRepository } from './backupRepository';

const DB_NAME = 'timeflow.db';
const DB_VERSION = 5;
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

  CREATE TABLE IF NOT EXISTS plans (
    id TEXT PRIMARY KEY NOT NULL, body TEXT NOT NULL,
    focus_id TEXT UNIQUE REFERENCES focus_sessions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS route_templates (
    id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, stops_json TEXT NOT NULL,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, last_used_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS route_guidance (
    id INTEGER PRIMARY KEY CHECK(id = 1),
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    state TEXT NOT NULL
  );
  CREATE TRIGGER IF NOT EXISTS close_guidance AFTER UPDATE OF is_active ON trips
    WHEN NEW.is_active = 0 BEGIN DELETE FROM route_guidance WHERE trip_id = NEW.id; END;

  CREATE TABLE IF NOT EXISTS database_meta (
    id INTEGER PRIMARY KEY CHECK(id = 1),
    device_id TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS data_revision (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    version INTEGER NOT NULL
  );
  INSERT OR IGNORE INTO data_revision (id, version) VALUES (1, 0);

  ${['trips', 'records', 'focus_sessions', 'route_templates', 'plans'].flatMap((table) =>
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
          else if (version === 3 || version === 4) await db.execAsync(SCHEMA_SQL);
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

/**
 * @template T
 * @param {(db: SQLite.SQLiteDatabase) => Promise<T>} operation
 */
async function read(operation) {
  return operation(await getDb());
}

/**
 * @template T
 * @param {(db: SQLite.SQLiteDatabase) => Promise<T>} operation
 */
function readSnapshot(operation) {
  return withIsolatedTransaction('read', operation);
}

const access = {
  preferences: AsyncStorage, runWrite, withWriteTransaction,
  read, readSnapshot, makeId, batchMerge, batchReplace,
};
const legacyAccess = { ...access, getDb, withIsolatedTransaction };
/** @typedef {typeof access} StorageAccess */
/** @typedef {typeof legacyAccess} LegacyAccess */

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

export const { changePlans, readPlanner, readReminderHabits } = createPlanRepository(access);

export const {
  listRoutes, saveRoute, deleteRoute, getGuidance, adjustRoute, routeCheckIn, readRouteSource,
} = createRouteRepository(access);

export const {
  getLastMode, setLastMode, updateTripName, getCurrentTripId,
  endTrip, getCheckInStreak, getTodayRecords, getRecordById,
  saveRecord, saveCheckInPosition, saveCheckInAddress, updateRecord,
  undoTripAction, deleteRecord,
} = travel
  ? createTravelRepository(access)
  : legacyTravel(legacyAccess);

export const {
  getFocusHistory, readFocusPage, getTodayFocusSessions, saveFocusSession, updateFocusSession,
  renameFocusTask, deleteFocusSession,
} = focus
  ? createFocusRepository(access)
  : legacyFocus(legacyAccess);

export const {
  getDataCounts, getDataRevision, readInsightsSnapshot, readHomeSnapshot,
} = snapshot
  ? createSnapshotRepository(access)
  : legacySnapshot(legacyAccess);

export const {
  readBackupTables, getBackupRevision, readRestoreImpact, readBackupIds,
  clearAll, replaceAllData, importRecords,
} = backup
  ? createBackupRepository(access)
  : legacyBackup(legacyAccess);
