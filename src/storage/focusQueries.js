// @ts-check
const FOCUS_COLS = 'id, timestamp, goal_name AS goalName, duration, category, note, partial';

/**
 * @param {import('expo-sqlite').SQLiteDatabase} db
 * @returns {Promise<import('../types').FocusSession[]>}
 */
export function readFocusSessions(db) {
  return db.getAllAsync(`SELECT ${FOCUS_COLS} FROM focus_sessions ORDER BY timestamp ASC`);
}

/**
 * @param {import('expo-sqlite').SQLiteDatabase} db
 * @param {number} start
 * @param {number} end
 * @returns {Promise<import('../types').FocusSession[]>}
 */
export function readFocusSessionsBetween(db, start, end) {
  return db.getAllAsync(
    `SELECT ${FOCUS_COLS} FROM focus_sessions WHERE timestamp >= ? AND timestamp < ? ORDER BY timestamp ASC`,
    start, end
  );
}

/** @param {import('../types').FocusSession} f */
export function focusValues(f) {
  return [f.id, f.timestamp, f.goalName ?? null, f.duration ?? 0, f.category ?? null,
    f.note ?? null, f.partial ? 1 : 0];
}
