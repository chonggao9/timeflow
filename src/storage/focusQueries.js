// @ts-check
import { focusGoalGroup } from '../utils/focusRules.js';
const FOCUS_COLS = 'id, timestamp, goal_name AS goalName, duration, category, note, partial';

/** @typedef {Pick<import('../types').FocusSession, 'id'|'timestamp'|'goalName'|'duration'|'category'>} HistoryRow */
/** @typedef {{start:number, now:number, matches?:(row:HistoryRow)=>boolean, active?:()=>boolean}} HistoryQuery */
/** @typedef {{revision:string, timestamp:number, position:string, remaining:number}} HistoryCursor */

/**
 * 仅首屏计算筛选范围汇总。翻页前复核同一数据库快照版本，变化后重新读取首页。
 * @param {import('expo-sqlite').SQLiteDatabase} db
 * @param {HistoryQuery} query
 * @param {HistoryCursor} [cursor]
 */
export async function readFocusPageRows(db, query, cursor) {
  const version = /** @type {{revision:string}} */ (await db.getFirstAsync(
    'SELECT CAST(version AS TEXT) AS revision FROM data_revision WHERE id = 1'));
  const revision = version.revision;
  const previous = cursor?.revision === revision ? cursor : undefined;
  const bounds = [query.start, query.now];
  const where = 'FROM focus_sessions WHERE timestamp BETWEEN ? AND ?';
  const limit = 100;
  /** @type {(HistoryRow & {position:string})[]} */
  const rows = [];
  /** @type {Map<string|null, number>} */
  const categories = new Map();
  let totalCount = 0, totalSec = 0, maxSec = 0;
  function add(category, count, sec, max) {
    totalCount += count;
    totalSec += sec;
    maxSec = Math.max(maxSec, max);
    categories.set(category, (categories.get(category) ?? 0) + sec);
  }
  if (!previous && !query.matches) {
    const groups = await db.getAllAsync(`SELECT category, COUNT(*) AS n, TOTAL(duration) AS sec,
      MAX(duration) AS longest ${where} GROUP BY category ORDER BY MAX(timestamp) DESC, MIN(rowid)`, ...bounds);
    for (const group of groups) add(group.category, group.n, group.sec, group.longest);
  }
  // 搜索包含本地化占位名与历史别名，分批沿用 JS 匹配规则。首屏只保留前 100 条。
  const size = query.matches ? 500 : limit;
  let after = previous;
  for (;;) {
    if (query.active && !query.active()) throw new Error('CANCELLED');
    const batch = await db.getAllAsync(`SELECT id, timestamp, goal_name AS goalName, duration, category,
      CAST(rowid AS TEXT) AS position ${where} ${after ? 'AND (timestamp < ? OR rowid > ?)' : ''}
      ORDER BY timestamp DESC, rowid ASC LIMIT ?`, query.start, after?.timestamp ?? query.now,
      ...(after ? [after.timestamp, after.position] : []), size);
    for (const row of batch) {
      if (query.matches && !query.matches(row)) continue;
      if (!previous && query.matches) add(row.category, 1, row.duration, row.duration);
      if (rows.length < limit) rows.push(row);
    }
    if (!query.matches || batch.length < size || (previous && rows.length === limit)) break;
    after = batch[batch.length - 1];
  }
  const remaining = (previous?.remaining ?? totalCount) - rows.length;
  const last = rows[rows.length - 1];
  const next = remaining > 0 && last ? { revision, timestamp: last.timestamp, position: last.position, remaining } : undefined;
  if (previous) return { rows, next, append: true };
  const hasRecords = !!totalCount || !!await db.getFirstAsync('SELECT 1 FROM focus_sessions LIMIT 1');
  return { rows, next, append: false, hasRecords, totalCount, totalSec, maxSec, categories };
}

/**
 * @param {import('expo-sqlite').SQLiteDatabase} db
 * @returns {Promise<import('../types').FocusSession[]>}
 */
export function readFocusSessions(db) {
  return readWithModes(db,'',[]);
}

/**
 * @param {import('expo-sqlite').SQLiteDatabase} db
 * @param {number} start
 * @param {number} end
 * @returns {Promise<import('../types').FocusSession[]>}
 */
export function readFocusSessionsBetween(db, start, end) {
  return readWithModes(db,'WHERE timestamp >= ? AND timestamp < ?',[start,end]);
}

/** @param {import('expo-sqlite').SQLiteDatabase} db @param {string} where @param {number[]} args
 * @returns {Promise<import('../types').FocusSession[]>} */
async function readWithModes(db,where,args) {
  const rows = await db.getAllAsync(`SELECT ${FOCUS_COLS}, (SELECT body FROM plans WHERE focus_id=focus_sessions.id) AS link
    FROM focus_sessions ${where} ORDER BY timestamp ASC`,...args);
  for (const row of rows) {
    if (row.link && JSON.parse(row.link).countUp) row.countUp = true;
    delete row.link;
  }
  return rows;
}

/** @param {import('../types').FocusSession} f */
export function focusValues(f) {
  return [f.id, f.timestamp, f.goalName ?? null, f.duration ?? 0, f.category ?? null,
    f.note ?? null, f.partial ? 1 : 0];
}

/** @param {import('expo-sqlite').SQLiteDatabase} db @param {string} group @param {string} goalName
 * @param {string} [revision] @param {number} [count] */
export async function renameFocusRows(db, group, goalName, revision, count) {
  const conflict = () => Object.assign(new Error('CONFLICT'), { code: 'CONFLICT' });
  if (revision != null) {
    const row = await db.getFirstAsync('SELECT CAST(version AS TEXT) AS version FROM data_revision WHERE id = 1');
    if (row?.version !== revision) throw conflict();
  }
  // SQLite trim 默认只去掉半角空格，显式对齐 focusGoalGroup 使用的 JS trim。
  const spaces = '\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
  const result = await db.runAsync(`UPDATE focus_sessions SET goal_name = ?
    WHERE trim(COALESCE(NULLIF(goal_name, ''), ?), ?) = ?`,
    goalName, focusGoalGroup(null), spaces, group);
  if (count != null && result.changes !== count) throw conflict();
}
