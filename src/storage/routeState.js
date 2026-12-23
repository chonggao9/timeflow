// @ts-check
/** @typedef {import('expo-sqlite').SQLiteDatabase} DB */
/** @typedef {import('../types').Guidance} Guidance */

/**
 * @param {DB} db
 * @param {'all'|'recent'|'byId'} [selection]
 * @param {string} [id]
 * @returns {Promise<import('../types').RouteTemplate[]>}
 */
export async function readRoutes(db, selection = 'all', id = '') {
  const byId = selection === 'byId';
  const rows = await db.getAllAsync(`SELECT id, name, stops_json, created_at AS createdAt,
    updated_at AS updatedAt, last_used_at AS lastUsedAt FROM route_templates
    ${byId ? 'WHERE id=?' : 'ORDER BY last_used_at DESC, updated_at DESC, id'}
    ${selection === 'recent' ? 'LIMIT 1' : ''}`, ...(byId ? [id] : []));
  return rows.map(({ stops_json, ...row }) => ({ ...row, stops: JSON.parse(stops_json) }));
}

/** @param {DB} db @returns {Promise<Guidance|null>} */
export async function readGuide(db) {
  const row = await db.getFirstAsync('SELECT state FROM route_guidance');
  return row ? JSON.parse(row.state) : null;
}

/** @param {DB} db @param {Guidance|null} guide */
export async function writeGuide(db, guide) {
  if (!guide) return db.runAsync('DELETE FROM route_guidance');
  return db.runAsync('INSERT OR REPLACE INTO route_guidance VALUES (1, ?, ?)',
    guide.tripId, JSON.stringify(guide));
}

/** @param {DB} db @param {import('../types').UndoState} action */
export async function restoreGuide(db, { guide, usage }) {
  if (guide) await writeGuide(db, guide);
  if (usage) await db.runAsync(
    'UPDATE route_templates SET last_used_at = ? WHERE id = ? AND last_used_at = ?',
    usage.before, usage.id, usage.after);
}
