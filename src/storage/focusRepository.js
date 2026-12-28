// @ts-check
import { saveLinked } from './planQueries.js';
import { dayStart } from '../utils/dateUtils.js';
import { focusValues, renameFocusRows, readFocusPageRows, readFocusSessions, readFocusSessionsBetween } from './focusQueries.js';

/** @param {Pick<import('./store').StorageAccess, 'read' | 'readSnapshot' | 'runWrite' | 'withWriteTransaction'>} access */
export function createFocusRepository({ read, readSnapshot, runWrite, withWriteTransaction }) {
  /** @param {import('./focusQueries').HistoryQuery} query @param {import('./focusQueries').HistoryCursor} [cursor] */
  function readFocusPage(query, cursor) {
    return readSnapshot(db => readFocusPageRows(db, query, cursor));
  }
  async function getFocusHistory() {
    return read(readFocusSessions);
  }

  async function getTodayFocusSessions() {
    return read(db => {
      const now = Date.now();
      return readFocusSessionsBetween(db, dayStart(now), dayStart(now, 1));
    });
  }

  /**
   * @param {import('../types').FocusSession} record
   * @returns {Promise<void>}
   */
  async function saveFocusSession(record) {
    if (record.taskId || record.habitId || record.countUp) return withWriteTransaction(db => saveLinked(db,record));
    await runWrite(
      'INSERT INTO focus_sessions (id, timestamp, goal_name, duration, category, note, partial) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
      ...focusValues(record)
    );
  }

  /** @param {string} id @param {Partial<import('../types').FocusSession>} patch */
  async function updateFocusSession(id, patch) {
    const colMap = { goalName: 'goal_name', duration: 'duration', category: 'category', note: 'note' };
    const keys = Object.keys(patch).filter(k => Object.hasOwn(colMap, k));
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
