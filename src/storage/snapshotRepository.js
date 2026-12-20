// @ts-check
import { DAY_MS, dayStart } from '../utils/dateUtils.js';
import { readFocusSessions, readFocusSessionsBetween } from './focusQueries.js';
import { readTrips, readRecords, readRecordsBetween } from './travelQueries.js';

/** @param {import('expo-sqlite').SQLiteDatabase} db */
export async function readHistory(db) {
  return {
    records: await readRecords(db),
    focusSessions: await readFocusSessions(db),
  };
}

/** @param {Pick<import('./store').StorageAccess, 'read' | 'readSnapshot'>} access */
export function createSnapshotRepository({ read, readSnapshot }) {
  /** @returns {Promise<import('../types').BackupPackage['counts']>} */
  async function getDataCounts() {
    const counts = /** @type {import('../types').BackupPackage['counts'] | null} */ (await read(db => db.getFirstAsync(`
      SELECT (SELECT COUNT(*) FROM records) AS records,
             (SELECT COUNT(*) FROM focus_sessions) AS focus,
             (SELECT COUNT(*) FROM trips) AS trips
    `)));
    if (!counts) throw new Error('Missing data counts');
    return counts;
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
    return read(readDataRevision);
  }

  /** @param {string | null} previousRevision */
  async function readInsightsSnapshot(previousRevision) {
    if (await getDataRevision() === previousRevision) return null;

    return readSnapshot(async (db) => ({
      revision: await readDataRevision(db),
      ...await readHistory(db),
    }));
  }

  /** @param {string | null} previousRevision */
  function readHomeSnapshot(previousRevision, now = Date.now()) {
    const start = dayStart(now);
    const end = dayStart(now, 1);
    return readSnapshot(async (db) => {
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

  return {
    getDataCounts, getDataRevision, readInsightsSnapshot, readHomeSnapshot
  };
}
