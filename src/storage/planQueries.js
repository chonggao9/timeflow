// @ts-check
import { validPlan, validPlans } from '../utils/planner.js';
import { focusValues } from './focusQueries.js';
/** @typedef {import('../types').Plan} Plan */
/** @typedef {import('expo-sqlite').SQLiteDatabase} DB */

/** @param {DB} db @returns {Promise<Plan[]>} */
export async function readPlans(db) {
  const rows = await db.getAllAsync('SELECT body FROM plans ORDER BY id');
  return rows.map(row => JSON.parse(row.body));
}

/** @param {DB} db @param {Plan} row */
async function put(db,row) {
  if (!validPlan(row)) throw new Error('INVALID_PLAN');
  await db.runAsync('INSERT INTO plans(id,body,focus_id) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body',
    row.id, JSON.stringify(row), row.focusId ?? null);
}

/** @param {DB} db @param {string} id @returns {Promise<Plan|null>} */
async function find(db,id) {
  const row = await db.getFirstAsync('SELECT body FROM plans WHERE id=?',id);
  return row ? JSON.parse(row.body) : null;
}

/** @param {DB} db @param {import('../types').FocusSession} record */
export async function saveLinked(db,record) {
  const result = await db.runAsync('INSERT INTO focus_sessions VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',...focusValues(record));
  if (!result.changes) return;
  const {id,taskId,habitId,countUp,complete} = record;
  const task = taskId && await find(db,taskId);
  const habit = habitId && await find(db,habitId);
  await put(db,{id:'focus:'+id,kind:'link',focusId:id,countUp,
    taskId:task && task.kind==='task' ? task.id : undefined,
    habitId:habit && habit.kind==='habit' && habit.unit==='minutes' ? habit.id : undefined});
  if (complete && task && task.kind==='task' && !task.archived && !task.forward) await put(db,{...task,done:true});
}

/** @param {import('./store').StorageAccess} access */
export function createPlanRepository({readSnapshot,withWriteTransaction}) {
  /** @param {Plan[]} changes @param {string[]} remove @param {string} [expected] */
  function changePlans(changes,remove=[],expected) {
    return withWriteTransaction(async db=>{
      if (expected && expected !== await revision(db)) throw new Error('CONFLICT');
      for (const id of remove) await db.runAsync('DELETE FROM plans WHERE id=?',id);
      for (const row of changes) {
        if (row.kind==='link') throw new Error('INVALID_PLAN');
        await put(db,row);
      }
      if (remove.length || changes.some(r=>r.taskId || r.habitId || r.forward || r.previous)) {
        const rows=await readPlans(db);
        const sessions=await db.getAllAsync('SELECT focus_id AS id FROM plans WHERE focus_id IS NOT NULL');
        if (!validPlans(rows,sessions)) throw new Error('INVALID_RELATION');
      }
      return revision(db);
    });
  }
  /** @param {DB} db */
  async function revision(db) {
    const r = await db.getFirstAsync('SELECT CAST(version AS TEXT) AS rev FROM data_revision');
    return r.rev;
  }
  /** 只读当天或指定时间范围，展示日期随本地时区重新计算。
   * @param {number} [start] @param {number} [end] */
  function readPlanner(start=0,end=Number.MAX_SAFE_INTEGER) {
    return readSnapshot(async db=>({
      revision:await revision(db), plans:await readPlans(db),
      linked:await db.getAllAsync('SELECT f.id,f.duration FROM plans p JOIN focus_sessions f ON f.id=p.focus_id'),
      sessions:await db.getAllAsync('SELECT id,timestamp,duration FROM focus_sessions WHERE timestamp>=? AND timestamp<? ORDER BY timestamp',start,end),
    }));
  }
  // 前台同步只读取提醒配置，避免载入全部历史和专注关联。
  function readReminderHabits() {
    return readSnapshot(async db=>{
      const rows=await db.getAllAsync("SELECT body FROM plans WHERE json_extract(body,'$.reminder') IS NOT NULL");
      return rows.map(row=>/** @type {Plan} */ (JSON.parse(row.body)));
    });
  }
  return {readPlanner,changePlans,readReminderHabits};
}
