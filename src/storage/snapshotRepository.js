// @ts-check
import { readPlans } from './planQueries.js';
import { readGuide, readRoutes } from './routeState.js';
import { DAY_MS, dayStart, addDays, startOfCalendarRange } from '../utils/dateUtils.js';
import { readFocusSessions, readFocusSessionsBetween } from './focusQueries.js';
import { readTrips, readRecords, readRecordsBetween } from './travelQueries.js';

/** @param {import('expo-sqlite').SQLiteDatabase} db */
export async function readHistory(db) {
  return {
    records: await readRecords(db),
    focusSessions: await readFocusSessions(db),
  };
}

/** @typedef {{tab: 'focus'|'travel', range: string, now: number} | 'review'} InsightScope */

/** @param {import('expo-sqlite').SQLiteDatabase} db @param {InsightScope} [scope] */
export async function readInsights(db, scope) {
  if (!scope) return readHistory(db);
  if (scope === 'review') return { ...await readHistory(db), plans: await readPlans(db) };
  const { tab, range, now } = scope;
  const start = startOfCalendarRange(now, range);
  const end = dayStart(now, 1);
  if (tab === 'travel') {
    const records = range === 'all' ? await readRecords(db) : await readRecordsBetween(db, start, end);
    const hasHistory = !!records.length || !!await db.getFirstAsync('SELECT 1 FROM records LIMIT 1');
    return { records, focusSessions: [], hasHistory };
  }
  // 同期增长需要上一自然周期；月长和夏令时不能用固定毫秒数推算。
  const from = range === 'all' ? start : range === 'month' ? startOfCalendarRange(addDays(start, -1), 'month')
    : addDays(start, range === 'week' ? -7 : -1);
  const focusSessions = range === 'all' ? await readFocusSessions(db) : await readFocusSessionsBetween(db, from, end);
  const hasHistory = !!focusSessions.length || !!await db.getFirstAsync('SELECT 1 FROM focus_sessions LIMIT 1');
  return { records: [], focusSessions, hasHistory };
}

/** @param {Pick<import('./store').StorageAccess, 'read' | 'readSnapshot'>} access */
export function createSnapshotRepository({ read, readSnapshot }) {
  /** @returns {Promise<import('../types').BackupPackage['counts']>} */
  async function getDataCounts(includeRoutes = false) {
    const counts = /** @type {import('../types').BackupPackage['counts'] | null} */ (await read(db => db.getFirstAsync(`
      SELECT (SELECT COUNT(*) FROM records) AS records,
             (SELECT COUNT(*) FROM focus_sessions) AS focus,
             (SELECT COUNT(*) FROM trips) AS trips
             ${includeRoutes ? ", (SELECT COUNT(*) FROM route_templates) AS routes, (SELECT COUNT(*) FROM plans) AS plans" : ""}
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

  /** @param {string | null} previousRevision @param {InsightScope} [scope] */
  async function readInsightsSnapshot(previousRevision, scope) {
    if (await getDataRevision() === previousRevision) return null;

    return readSnapshot(async (db) => ({
      revision: await readDataRevision(db),
      ...await readInsights(db, scope),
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
