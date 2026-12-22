// @ts-check
import { dayStart } from '../utils/dateUtils.js';
import { focusGoalGroup } from '../utils/focusRules.js';
import { focusValues, readFocusPageRows, readFocusSessions, readFocusSessionsBetween } from './focusQueries.js';

/** @param {Pick<import('./store').StorageAccess, 'read' | 'readSnapshot' | 'runWrite'>} access */
export function createFocusRepository({ read, readSnapshot, runWrite }) {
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

  /**
   * @param {string} group
   * @param {string} goalName
   */
  async function renameFocusTask(group, goalName) {
    // SQLite trim 默认只去掉半角空格，显式对齐 focusGoalGroup 使用的 JS trim。
    const spaces = '\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
    await runWrite(`UPDATE focus_sessions SET goal_name = ?
      WHERE trim(COALESCE(NULLIF(goal_name, ''), ?), ?) = ?`,
      goalName, focusGoalGroup(null), spaces, group);
  }

  async function deleteFocusSession(id) {
    await runWrite('DELETE FROM focus_sessions WHERE id = ?', id);
  }

  return {
    getFocusHistory, readFocusPage, getTodayFocusSessions, saveFocusSession, updateFocusSession,
    renameFocusTask, deleteFocusSession,
  };
}
