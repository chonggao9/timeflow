// @ts-check
import { readPlans, saveLinked } from './planQueries.js';
// 仅供分阶段回退。保留原有调用顺序，放量验收后按业务逐项移除。
import { readGuide, readRoutes, writeGuide } from './routeState.js';
import { countRestoreImpact, insertPayloadRows, readBackupRevision } from './restoreQueries.js';
import { readHistory, readInsights } from './snapshotRepository.js';
import { TRANSPORT_MODES } from '../utils/travelRules.js';
import { TRANSPORT_MODE_KEY } from './preferenceKeys.js';
import {
  readTrips, readActiveTrip, isTripExpired, resolveCurrentTrip, closeActiveTrip, countStreak,
  readRecordsBetween, RECORD_COLS, insertRecord, refreshTripBounds, undoAction, removeRecord,
} from './travelQueries.js';
import { DAY_MS, dayStart } from '../utils/dateUtils.js';
import { renameFocusRows, readFocusPageRows, readFocusSessions, readFocusSessionsBetween } from './focusQueries.js';

/** @param {import('./store').LegacyAccess} access */
export function legacyFocus({ getDb, runWrite, withWriteTransaction, withIsolatedTransaction }) {
  /** @param {import('./focusQueries').HistoryQuery} query @param {import('./focusQueries').HistoryCursor} [cursor] */
  function readFocusPage(query, cursor) {
    return withIsolatedTransaction('read', db => readFocusPageRows(db, query, cursor));
  }
  async function getFocusHistory() {
    return readFocusSessions(await getDb());
  }

  async function getTodayFocusSessions() {
    const db = await getDb();
    const now = Date.now();
    return readFocusSessionsBetween(db, dayStart(now), dayStart(now, 1));
  }

  /**
   * @param {import('../types').FocusSession} record
   * @returns {Promise<void>}
   */
  async function saveFocusSession(record) {
    if (record.taskId || record.habitId || record.countUp) return withWriteTransaction(db => saveLinked(db,record));
    await runWrite(
      'INSERT INTO focus_sessions (id, timestamp, goal_name, duration, category, note, partial) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
      record.id, record.timestamp, record.goalName ?? null, record.duration ?? 0, record.category ?? null, record.note ?? null, record.partial ? 1 : 0
    );
  }

  async function updateFocusSession(id, patch) {
    const colMap = { goalName: 'goal_name', duration: 'duration', category: 'category', note: 'note' };
    const keys = Object.keys(patch).filter(k => colMap[k]);
    if (!keys.length) return;
    const sets = keys.map(k => `${colMap[k]} = ?`).join(', ');
    const values = keys.map(k => patch[k] ?? null);
    await runWrite(`UPDATE focus_sessions SET ${sets} WHERE id = ?`, ...values, id);
  }

  /** @param {string} group @param {string} goalName @param {string} [revision] @param {number} [count] */
  function renameFocusTask(group, goalName, revision, count) {
    return withWriteTransaction(db => renameFocusRows(db, group, goalName, revision, count));
  }

  async function deleteFocusSession(id) {
    await runWrite('DELETE FROM focus_sessions WHERE id = ?', id);
  }

  return {
    getFocusHistory, readFocusPage, getTodayFocusSessions, saveFocusSession, updateFocusSession,
    renameFocusTask, deleteFocusSession,
  };
}

/** @param {import('./store').LegacyAccess} access */
export function legacyTravel({ getDb, runWrite, withWriteTransaction, withIsolatedTransaction, makeId, preferences }) {
  // 记住/读取上次出行方式
  async function getLastMode(strict = false) {
    try {
      const mode = await preferences.getItem(TRANSPORT_MODE_KEY);
      return mode && TRANSPORT_MODES.some(value => value === mode) ? mode : 'walk';
    } catch (e) { if (strict) throw e; return 'walk'; }
  }
  async function setLastMode(mode) {
    await preferences.setItem(TRANSPORT_MODE_KEY, mode);
  }

  async function updateTripName(id, name) {
    if (!id) return;
    const val = name ? name.trim() : null;
    await runWrite('UPDATE trips SET name = ? WHERE id = ?', val, id);
  }

  async function getCurrentTripId({ readOnly = false } = {}) {
    const active = await readActiveTrip(await getDb());
    if (!active) return null;
    if (!isTripExpired(active, Date.now())) return active.id;
    if (readOnly) return null;
    return withWriteTransaction((db) => resolveCurrentTrip(db, Date.now()));
  }

  /** @param {string} tripId @param {string|null} [guideRevision] */
  function endTrip(tripId, guideRevision) {
    return withWriteTransaction((db) => closeActiveTrip(db, tripId, Date.now(), guideRevision));
  }

  function getCheckInStreak(now = Date.now()) {
    return withIsolatedTransaction('read', db => countStreak(db, now));
  }

  async function getTodayRecords() {
    const db = await getDb();
    const now = Date.now();
    return readRecordsBetween(db, dayStart(now), dayStart(now, 1));
  }

  async function getRecordById(id) {
    if (!id) return null;
    const db = await getDb();
    return db.getFirstAsync(`SELECT ${RECORD_COLS} FROM records WHERE id = ?`, id);
  }

  /**
   * @param {import('../types').TravelRecord} record
   * @param {{ attachToCurrentTrip?: boolean, endTripId?: string | null }} [options]
   * @returns {Promise<string>} 已提交打卡点的所属行程
   */
  async function saveRecord(record, { attachToCurrentTrip = false, endTripId = null } = {}) {
    return withWriteTransaction(db => insertRecord(db, record, attachToCurrentTrip, endTripId, makeId));
  }

  // 坐标先落库，避免慢速反查阻塞打卡。重复请求仅允许首个成功结果写入。
  async function saveCheckInPosition(id, lat, lng, provider) {
    const result = await runWrite(
      'UPDATE records SET lat = ?, lng = ?, location_source = ? WHERE id = ? AND trip_id IS NOT NULL AND (lat IS NULL OR lng IS NULL)',
      lat, lng, provider + '-wgs84', id
    );
    return result.changes > 0;
  }

  // 用同一条 SQL 检查旧值并更新，避免反查完成时覆盖用户刚输入的地名。
  async function saveCheckInAddress(id, lat, lng, previous, address) {
    await runWrite(
      'UPDATE records SET location_name = ? WHERE id = ? AND lat = ? AND lng = ? AND location_name IS ?',
      address, id, lat, lng, previous
    );
  }

  /** @param {string} id @param {Partial<import('../types').TravelRecord>} patch */
  async function updateRecord(id, patch) {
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
  async function undoTripAction(action) {
    return withWriteTransaction(db => undoAction(db, action));
  }

  async function deleteRecord(id) {
    await withWriteTransaction(async (db) => {
      const record = await db.getFirstAsync('SELECT trip_id FROM records WHERE id = ?', id);
      if (record) await removeRecord(db, id, record.trip_id);
    });
  }

  return {
    getLastMode, setLastMode, updateTripName, getCurrentTripId,
    endTrip, getCheckInStreak, getTodayRecords, getRecordById,
    saveRecord, saveCheckInPosition, saveCheckInAddress, updateRecord,
    undoTripAction, deleteRecord
  };
}

/** @param {import('./store').LegacyAccess} access */
export function legacySnapshot({ getDb, withIsolatedTransaction }) {
  /** @returns {Promise<import('../types').BackupPackage['counts']>} */
  async function getDataCounts(includeRoutes = false) {
    const db = await getDb();
    return db.getFirstAsync(`
      SELECT (SELECT COUNT(*) FROM records) AS records,
             (SELECT COUNT(*) FROM focus_sessions) AS focus,
             (SELECT COUNT(*) FROM trips) AS trips
             ${includeRoutes ? ", (SELECT COUNT(*) FROM route_templates) AS routes, (SELECT COUNT(*) FROM plans) AS plans" : ""}
    `);
  }

  /**
   * @param {import('expo-sqlite').SQLiteDatabase} db
   * @returns {Promise<string>}
   */
  async function readDataRevision(db) {
    const row = /** @type {{version: string}} */ (
      await db.getFirstAsync('SELECT CAST(version AS TEXT) AS version FROM data_revision WHERE id = 1')
    );
    return row.version;
  }

  async function getDataRevision() {
    return readDataRevision(await getDb());
  }

  /** @param {string | null} previousRevision @param {import('./snapshotRepository').InsightScope} [scope] */
  async function readInsightsSnapshot(previousRevision, scope) {
    if (await getDataRevision() === previousRevision) return null;

    return withIsolatedTransaction('read', async (db) => ({
      revision: await readDataRevision(db),
      ...await readInsights(db, scope),
    }));
  }

  /** @param {string | null} previousRevision */
  function readHomeSnapshot(previousRevision, now = Date.now()) {
    const start = dayStart(now);
    const end = dayStart(now, 1);
    return withIsolatedTransaction('read', async (db) => {
      const revision = await readDataRevision(db);
      return {
        revision,
        today: await readRecordsBetween(db, start, end),
        focus: await readFocusSessionsBetween(db, start, end),
        trips: await readTrips(db, [start, end]),
        guide: await readGuide(db), recentRoute: (await readRoutes(db, 'recent'))[0] ?? null,
        history: revision === previousRevision ? null : {
          ...await db.getFirstAsync(`SELECT EXISTS(SELECT 1 FROM records) AS hasRecords,
            EXISTS(SELECT 1 FROM focus_sessions) AS hasFocus`),
          records: await db.getAllAsync(`SELECT timestamp, location_name AS locationName FROM records
            WHERE timestamp >= ? ORDER BY timestamp ASC`, now - 90 * DAY_MS),
        },
      };
    });
  }

  return {
    getDataCounts, getDataRevision, readInsightsSnapshot, readHomeSnapshot
  };
}

/** @param {import('./store').LegacyAccess} access */
export function legacyBackup({ getDb, withIsolatedTransaction, withWriteTransaction, batchReplace, batchMerge }) {
  // 备份快照包含路线，guidance 仅用于本机操作撤销。
  function readBackupTables() {
    return withIsolatedTransaction('read', async (db) => ({
      revision: await readBackupRevision(db),
      plans: await readPlans(db), routes: await readRoutes(db), guidance: await readGuide(db),
      trips: await readTrips(db),
      ...await readHistory(db),
    }));
  }

  async function getBackupRevision() {
    return readBackupRevision(await getDb());
  }

  /** @param {import('../types').BackupPackage['data']} data */
  function readRestoreImpact(data) {
    return withIsolatedTransaction('read', async db => ({
      revision: await readBackupRevision(db),
      tables: await countRestoreImpact(db, data),
    }));
  }

  function readBackupIds() {
    return withIsolatedTransaction('read', async db => ({
      revision: await readBackupRevision(db),
      plans: await db.getAllAsync('SELECT id FROM plans'),
      routes: await db.getAllAsync('SELECT id FROM route_templates'),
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
  async function clearAll(expected = undefined) {
    return commitBackupChange(expected, async (db) => {
      await db.runAsync('DELETE FROM trips');
      await db.runAsync('DELETE FROM plans');
      await db.runAsync('DELETE FROM focus_sessions');
    });
  }

  // 原子替换全部业务数据（备份「回到这个时间点」恢复与撤销恢复用）：
  // 清空 + 插入在同一事务内完成，中途失败时当前数据保持原样。
  /** @param {string} [expected] */
  async function replaceAllData(payload, expected = undefined, guidance = null) {
    return commitBackupChange(expected, async (db) => {
      await db.runAsync('DELETE FROM records');
      await db.runAsync('DELETE FROM plans');
      await db.runAsync('DELETE FROM focus_sessions');
      await db.runAsync('DELETE FROM trips');
      await insertPayloadRows(db, payload, false, batchReplace);
      if (guidance) await writeGuide(db, guidance);
    });
  }

  /** @param {string} [expected] */
  async function importRecords(payload, expected = undefined) {
    return commitBackupChange(expected, async (db) => {
      await insertPayloadRows(db, payload, true, batchMerge);
    });
  }

  return {
    readBackupTables, getBackupRevision, readRestoreImpact, readBackupIds,
    clearAll, replaceAllData, importRecords
  };
}
