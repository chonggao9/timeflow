// @ts-check
import { insertRecord, readActiveTrip, isTripExpired, resolveCurrentTrip } from './travelQueries.js';
import { readGuide, readRoutes, writeGuide } from './routeState.js';
import { validRoute } from '../utils/routes.js';
import { ROUTE_ORIGIN_PREFIX, TRANSPORT_MODES, UNNAMED, isPlaceholderName } from '../utils/travelRules.js';

/** @typedef {import('../types').RouteTemplate} Route */
/** @typedef {import('../types').Guidance} Guidance */
/** @typedef {import('expo-sqlite').SQLiteDatabase} DB */

/** @param {import('../types').RouteStop} stop */
function arrival(stop) {
  if (!stop.arrivalMode) throw new Error('INVALID_ROUTE');
  return stop.arrivalMode;
}

function conflict() { throw new Error('ROUTE_CONFLICT'); }

/** @param {DB} db @param {Guidance} expected */
async function currentGuide(db, expected) {
  const guide = await readGuide(db);
  if (!guide || guide.revision !== expected.revision || guide.tripId !== expected.tripId ||
      await resolveCurrentTrip(db, Date.now()) !== guide.tripId) throw new Error('ROUTE_CONFLICT');
  return guide;
}

/** @param {import('./store').StorageAccess} access */
export function createRouteRepository({ readSnapshot, withWriteTransaction, makeId }) {
  /** @param {DB} db @param {string} id */
  async function routeSource(db, id) {
    const trip = await db.getFirstAsync('SELECT name, is_active FROM trips WHERE id=?', id);
    if (!trip) conflict();
    if (trip.is_active) {
      const active = await readActiveTrip(db);
      if (!active || !isTripExpired(active, Date.now())) throw new Error('ROUTE_INACTIVE_REQUIRED');
    }
    return trip;
  }

  /**
   * @param {Partial<Route> & Pick<Route, 'name'|'stops'>} draft
   * @param {string} [sourceTripId]
   */
  function saveRoute(draft, sourceTripId) {
    return withWriteTransaction(async db => {
      if (sourceTripId) await routeSource(db, sourceTripId);
      const now = Date.now();
      const name = draft.name.trim();
      const stops = draft.stops.map(({ id, label, arrivalMode }) => ({ id, label: label.trim(), arrivalMode }));
      const route = { name, stops, id: draft.id ?? makeId(), createdAt: draft.createdAt ?? now,
        lastUsedAt: draft.lastUsedAt ?? null, updatedAt: Math.max(now, (draft.updatedAt || 0) + 1) };
      if (!validRoute(route)) throw new Error('INVALID_ROUTE');
      if (draft.id) {
        const result = await db.runAsync(`UPDATE route_templates SET name=?, stops_json=?, updated_at=?
          WHERE id=? AND updated_at=?`, name, JSON.stringify(stops), route.updatedAt, route.id, draft.updatedAt ?? null);
        if (!result.changes) conflict();
      } else {
        await db.runAsync('INSERT INTO route_templates VALUES (?, ?, ?, ?, ?, NULL)',
          route.id, name, JSON.stringify(stops), now, route.updatedAt);
      }
      return route;
    });
  }

  /** @param {Route} route */
  function deleteRoute(route) {
    return withWriteTransaction(async db => {
      if (!(await db.runAsync('DELETE FROM route_templates WHERE id=? AND updated_at=?',
        route.id, route.updatedAt)).changes) conflict();
    });
  }

  /** @param {string} id */
  function readRouteSource(id) {
    return readSnapshot(async db => {
      const trip = await routeSource(db, id);
      const rows = await db.getAllAsync(`SELECT location_name, mode FROM records
        WHERE trip_id=? ORDER BY timestamp, rowid`, id);
      if (!rows.length) conflict();
      return { name: trip.name || '', stops: rows.map((row, i) => ({ id: makeId(),
        label: isPlaceholderName(row.location_name) ? '' : row.location_name, arrivalMode: i ? row.mode : null })) };
    });
  }

  /** @param {Guidance} expected @param {number|null} index @param {import('../types').TransportMode} [mode] */
  function adjustRoute(expected, index, mode) {
    return withWriteTransaction(async db => {
      const guide = await currentGuide(db, expected);
      // 调整不改变备份内容，但必须使已取得的本机撤销凭据失效。
      await db.runAsync('UPDATE data_revision SET version = version + 1 WHERE id = 1');
      if (index === null) {
        await writeGuide(db, null);
        return null;
      }
      if (!Number.isInteger(index) || index < guide.firstPending || !guide.stops[index] ||
          (mode != null && !TRANSPORT_MODES.includes(mode))) conflict();
      const next = { ...guide, nextIndex: index, mode: mode || arrival(guide.stops[index]), revision: makeId() };
      await writeGuide(db, next);
      return next;
    });
  }

  /**
   * @param {Pick<import('../types').TravelRecord,'id'|'timestamp'|'mode'>} point
   * @param {{route?: Route, guide?: Guidance, temporary?: boolean, end?: boolean}} options
   */
  function routeCheckIn(point, { route, guide, temporary, end }) {
    return withWriteTransaction(async db => {
      const revision = makeId();
      if (route) {
        if (await resolveCurrentTrip(db, Date.now())) conflict();
        const [saved] = await readRoutes(db, 'byId', route.id);
        if (!saved || saved.updatedAt !== route.updatedAt) throw new Error('ROUTE_CONFLICT');
        const id = ROUTE_ORIGIN_PREFIX + point.id;
        const tripId = await insertRecord(db, { ...point, id, locationName: saved.stops[0].label,
          lat: null, lng: null, tripId: null }, true, null, makeId);
        const usage = { id: saved.id, before: saved.lastUsedAt, after: Date.now() };
        await db.runAsync('UPDATE route_templates SET last_used_at=? WHERE id=?', usage.after, saved.id);
        await writeGuide(db, { tripId, routeId: saved.id, name: saved.name, stops: saved.stops,
          firstPending: 1, nextIndex: 1, mode: arrival(saved.stops[1]), revision });
        return { tripId, id, undo: { type: 'checkin', tripId, recordId: id, usage, afterGuide: revision } };
      }
      if (!guide) throw new Error('ROUTE_CONFLICT');
      const before = await currentGuide(db, guide);
      const { tripId, stops, nextIndex, mode } = before;
      const finish = !temporary && (end || nextIndex === stops.length - 1);
      await insertRecord(db, { ...point, mode, locationName: temporary ? UNNAMED : stops[nextIndex].label,
        lat: null, lng: null, tripId: finish ? null : tripId }, true, finish ? tripId : null, makeId);
      if (!finish) await writeGuide(db, temporary ? { ...before, revision } :
        { ...before, revision, firstPending: nextIndex + 1, nextIndex: nextIndex + 1, mode: arrival(stops[nextIndex + 1]) });
      return { tripId, id: point.id, undo: { type: finish ? 'endTrip' : 'checkin', tripId, recordId: point.id,
        guide: before, afterGuide: finish ? undefined : revision } };
    });
  }

  function getGuidance() {
    return readSnapshot(async db => {
      const active = await readActiveTrip(db);
      return active && !isTripExpired(active, Date.now()) ? readGuide(db) : null;
    });
  }
  return { saveRoute, deleteRoute, getGuidance, adjustRoute, routeCheckIn, readRouteSource,
    listRoutes: () => readSnapshot(readRoutes) };
}
