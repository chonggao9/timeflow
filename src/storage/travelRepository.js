// @ts-check
import { dayStart } from '../utils/dateUtils.js';
import { TRANSPORT_MODES } from '../utils/travelRules.js';
import { TRANSPORT_MODE_KEY } from './preferenceKeys.js';
import {
  readActiveTrip, isTripExpired, resolveCurrentTrip, closeActiveTrip, countStreak,
  readRecordsBetween, RECORD_COLS, insertRecord, refreshTripBounds, undoAction, removeRecord,
} from './travelQueries.js';

/** @param {Pick<import('./store').StorageAccess, 'read' | 'runWrite' | 'withWriteTransaction' | 'readSnapshot' | 'makeId' | 'preferences'>} access */
export function createTravelRepository({ read, runWrite, withWriteTransaction, readSnapshot, makeId, preferences }) {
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
    const active = await read(readActiveTrip);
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
    return readSnapshot(db => countStreak(db, now));
  }

  async function getTodayRecords() {
    return read(db => {
      const now = Date.now();
      return readRecordsBetween(db, dayStart(now), dayStart(now, 1));
    });
  }

  async function getRecordById(id) {
    if (!id) return null;
    return read(db => db.getFirstAsync(`SELECT ${RECORD_COLS} FROM records WHERE id = ?`, id));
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
    const validKeys = Object.keys(patch || {}).filter(k => Object.hasOwn(colMap, k));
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
