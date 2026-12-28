// @ts-check
import { validPlans } from '../utils/planner.js';
import { readPlans } from './planQueries.js';
import { focusValues } from './focusQueries.js';
// @ts-check
import { refreshTripBounds } from './travelQueries.js';

// 只使用调用方传入的事务连接，表名由仓储固定。
/**
 * @param {import('expo-sqlite').SQLiteDatabase} db
 * @param {import('../types').BackupPackage['data']} data
 * @returns {Promise<import('../types').BackupPreview['tables']>}
 */
export async function countRestoreImpact(db, data) {
  /** @param {'trips'|'records'|'focus_sessions'|'route_templates'|'plans'} table @param {{id:string}[]} rows */
  async function impact(table, rows) {
    const ids = [...new Set(rows.map(row => row.id))];
    const { total } = await db.getFirstAsync(`SELECT COUNT(*) AS total FROM ${table}`);
    let shared = 0;
    for (let i = 0; i < ids.length; i += 500) {
      const batch = ids.slice(i, i + 500);
      const row = await db.getFirstAsync(
        `SELECT COUNT(*) AS matched FROM ${table} WHERE id IN (${batch.map(() => '?').join(',')})`, ...batch);
      shared += row.matched;
    }
    return { removed: total - shared, added: ids.length - shared, shared };
  }
  async function planImpact() {
    const plans = await impact('plans',data.plans || []);
    return data.plans || plans.removed ? {plans} : {};
  }
  return {
    ...await planImpact(),
    ...(data.routes ? { routes: await impact('route_templates', data.routes) } : {}),
    records: await impact('records', data.records),
    trips: await impact('trips', data.trips),
    focusSessions: await impact('focus_sessions', data.focusSessions),
  };
}

/** @param {import('../types').TravelRecord} r */
function recordValues(r) {
  return [r.id, r.timestamp, r.locationName ?? null, r.lat ?? null, r.lng ?? null,
    r.locationSource ?? null, r.mode ?? 'walk', r.tripId];
}

// 数据库重建后版本计数可能重复，备份凭据同时绑定本库的设备标识。
/** @param {import('expo-sqlite').SQLiteDatabase} db */
export async function readBackupRevision(db) {
  const row = /** @type {{revision: string} | null} */ (await db.getFirstAsync(
    "SELECT device_id || ':' || version AS revision FROM database_meta, data_revision WHERE database_meta.id = 1 AND data_revision.id = 1"
  ));
  if (!row?.revision) throw new Error('Missing backup revision');
  return row.revision;
}

// 共享插入逻辑（须在事务内调用）：replaceAllData 与 importRecords 复用，
// 输入沿用备份格式的 camelCase 字段。
/**
 * @param {import('expo-sqlite').SQLiteDatabase} db
 * @param {import('../types').BackupPackage['data']} payload
 * @param {boolean} merge
 * @param {boolean} batch
 */
export async function insertPayloadRows(db, payload, merge, batch) {
  const statements = new Map();
  async function insert(sql, values, expected = 1) {
    if (!statements.has(sql)) {
      statements.set(sql, await db.prepareAsync(merge ? sql + ' ON CONFLICT(id) DO NOTHING' : sql));
    }
    const result = await statements.get(sql).executeAsync(...values);
    if (!merge && result.changes !== expected) throw new Error('Missing backup row');
    return result;
  }
  try {
    if (payload.routes) {
      if (!merge) await db.runAsync('DELETE FROM route_templates');
      for (const route of payload.routes) {
        await insert('INSERT INTO route_templates VALUES (?, ?, ?, ?, ?, ?)',
          [route.id, route.name, JSON.stringify(route.stops), route.createdAt, route.updatedAt, route.lastUsedAt]);
      }
    }
    const batchSize = batch ? 100 : 1;
    const existing = new Set();
    if (merge && payload.plans) {
      for (const row of payload.plans) {
        if (row.kind === 'link' && await db.getFirstAsync('SELECT id FROM focus_sessions WHERE id=?',row.focusId ?? null)) existing.add(row.id);
      }
    }
    await insertRows(db, payload, insert, batchSize, merge);
    for (const row of payload.plans || []) {
      if (existing.has(row.id)) continue;
      await insert('INSERT INTO plans(id,body,focus_id) VALUES(?,?,?)',[row.id,JSON.stringify(row),row.kind === 'link' ? row.focusId : null]);
    }
    if (merge && payload.plans?.length) {
      const combined = await readPlans(db);
      const sessions = await db.getAllAsync('SELECT focus_id AS id FROM plans WHERE focus_id IS NOT NULL');
      if (!validPlans(combined,sessions)) throw new Error('PLAN_CONFLICT');
    }
  } finally {
    await Promise.all([...statements.values()].map(statement => statement.finalizeAsync()));
  }
}

async function insertRows(db, payload, insert, batchSize, merge) {
  const { trips = [], records = [], focusSessions = [] } = payload || {};

  // 合并时保留本地活动行程，新增的其他活动行程按末站归档。
  let hasActiveTrip = !!await db.getFirstAsync('SELECT id FROM trips WHERE is_active = 1 LIMIT 1');

  const changedTrips = new Set();
  for (const trip of trips) {
    const isActive = !!trip.isActive && !hasActiveTrip;
    const result = await insert(
      'INSERT INTO trips (id, start_ts, end_ts, name, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [trip.id, trip.startTs, isActive ? null : trip.endTs ?? trip.startTs,
      trip.name ?? null, isActive ? 1 : 0, trip.createdAt ?? Date.now()]
    );
    if (result.changes && isActive) hasActiveTrip = true;
  }

  // 每行最多 8 个绑定参数。合并只刷新实际插入记录所属的行程。
  for (let i = 0; i < records.length; i += batchSize) {
    const batch = records.slice(i, i + batchSize);
    const sql = 'INSERT INTO records (id, timestamp, location_name, lat, lng, location_source, mode, trip_id) VALUES ' +
      batch.map(() => '(?, ?, ?, ?, ?, ?, ?, ?)').join(',');
    const values = batch.flatMap(recordValues);
    if (merge && batchSize > 1) {
      const inserted = await db.getAllAsync(sql + ' ON CONFLICT(id) DO NOTHING RETURNING trip_id', ...values);
      for (const row of inserted) changedTrips.add(row.trip_id);
      continue;
    }
    const result = await insert(sql, values, batch.length);
    if (result.changes) for (const row of batch) changedTrips.add(row.tripId);
  }
  await refreshTripBounds(db, [...changedTrips]);
  for (let i = 0; i < focusSessions.length; i += batchSize) {
    const batch = focusSessions.slice(i, i + batchSize);
    const sql = 'INSERT INTO focus_sessions (id, timestamp, goal_name, duration, category, note, partial) VALUES ' +
      batch.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(',');
    await insert(sql, batch.flatMap(focusValues), batch.length);
  }
}
