// @ts-check
import { countRestoreImpact, insertPayloadRows, readBackupRevision } from './restoreQueries.js';
import { readHistory } from './snapshotRepository.js';
import { readTrips } from './travelQueries.js';

/** @param {Pick<import('./store').StorageAccess, 'read' | 'readSnapshot' | 'withWriteTransaction' | 'batchReplace' | 'batchMerge'>} access */
export function createBackupRepository({ read, readSnapshot, withWriteTransaction, batchReplace, batchMerge }) {
  // 备份、CSV 和恢复预览从同一个 SQLite 读快照取得三张业务表。
  function readBackupTables() {
    return readSnapshot(async (db) => ({
      revision: await readBackupRevision(db),
      trips: await readTrips(db),
      ...await readHistory(db),
    }));
  }

  async function getBackupRevision() {
    return read(readBackupRevision);
  }

  /** @param {import('../types').BackupPackage['data']} data */
  function readRestoreImpact(data) {
    return readSnapshot(async db => ({
      revision: await readBackupRevision(db),
      tables: await countRestoreImpact(db, data),
    }));
  }

  function readBackupIds() {
    return readSnapshot(async db => ({
      revision: await readBackupRevision(db),
      trips: await db.getAllAsync('SELECT id FROM trips'),
      records: await db.getAllAsync('SELECT id FROM records'),
      focusSessions: await db.getAllAsync('SELECT id FROM focus_sessions'),
    }));
  }

  /**
   * @param {string | undefined} expected
   * @param {(db: import('expo-sqlite').SQLiteDatabase) => Promise<void>} change
   */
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
      await db.runAsync('DELETE FROM focus_sessions');
    });
  }

  // 原子替换全部业务数据（备份「回到这个时间点」恢复与撤销恢复用）：
  // 清空 + 插入在同一事务内完成，中途失败时当前数据保持原样。
  /** @param {import('../types').BackupPackage['data']} payload @param {string} [expected] */
  async function replaceAllData(payload, expected = undefined) {
    return commitBackupChange(expected, async (db) => {
      await db.runAsync('DELETE FROM records');
      await db.runAsync('DELETE FROM focus_sessions');
      await db.runAsync('DELETE FROM trips');
      await insertPayloadRows(db, payload, false, batchReplace);
    });
  }

  /** @param {import('../types').BackupPackage['data']} payload @param {string} [expected] */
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
