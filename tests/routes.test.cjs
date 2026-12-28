const { openFixture } = require('./fixtures/sqlite.cjs');
const assert = require('node:assert/strict');
const test = require('node:test');
const { buildPackage, validatePackage } = require('../src/backup/format.js');
const { computeContentHash } = require('../src/backup/hash.js');

const draft = { name: '通勤', stops: ['家', '站', '家'].map((label, i) =>
  ({ id: String(i), label, arrivalMode: [null, 'walk', 'train'][i] })) };
const point = id => ({ id, timestamp: Date.now(), mode: 'bike' });

for (const enabled of [false, true]) {
  const flags = { travel: enabled, backup: enabled, batchMerge: enabled, batchReplace: enabled };
  test('路线备份与覆盖、补缺、清空 ' + enabled, async t => {
    const { store } = openFixture(t, '', { flags });
    const empty = await store.readBackupTables();
    const route = await store.saveRoute(draft);
    const data = await store.readBackupTables();
    assert.notEqual(data.revision, empty.revision);
    assert.notEqual(computeContentHash(data), computeContentHash(empty));
    const pkg = buildPackage(data);
    assert.equal(pkg.v, 3);
    const v2 = buildPackage({...data, plans:undefined});
    assert.equal(v2.v, 2);
    assert.ok(validatePackage(v2).ok);
    assert.ok(validatePackage(pkg).ok);
    for (const routes of [undefined, [], [route, route], [{ ...route, stops: [] }],
      [{ ...route, stops: route.stops.map(s => ({ ...s, lat: 1 })) }]]) {
      assert.equal(validatePackage({ ...pkg, data: { ...pkg.data, routes } }).ok, false);
    }
    await store.saveRoute({ ...route, name: '改名' });
    await assert.rejects(store.saveRoute(route));
    await store.importRecords(pkg.data);
    await store.clearAll();
    await store.replaceAllData(buildPackage({}).data);
    assert.equal((await store.listRoutes())[0].name, '改名');
    assert.equal((await store.readRestoreImpact(pkg.data)).tables.routes.shared, 1);
    await store.replaceAllData(empty);
    assert.equal((await store.listRoutes()).length, 0);
    await store.importRecords(pkg.data);
    assert.deepEqual(await store.listRoutes(), [route]);
  });

  test('首站互斥、重启、跳站、临时点、末站撤销 ' + enabled, async t => {
    const fixture = openFixture(t, '', { flags });
    let store = fixture.store;
    const route = await store.saveRoute(draft);
    const start = await store.routeCheckIn(point('a'), { route });
    await assert.rejects(store.routeCheckIn(point('b'), { route }));
    assert.ok(await store.undoTripAction(start.undo));
    assert.equal((await store.listRoutes())[0].lastUsedAt, null);
    await store.routeCheckIn(point('a'), { route });
    store = fixture.reload(flags);
    const guide = await store.getGuidance();
    await store.deleteRoute(route);
    const skip = await store.adjustRoute(guide, 2);
    await assert.rejects(store.routeCheckIn(point('b'), { guide }));
    await store.routeCheckIn(point('b'), { guide: skip, temporary: true });
    const current = await store.getGuidance();
    assert.equal(current.nextIndex, 2);
    const final = await store.routeCheckIn(point('c'), { guide: current });
    assert.equal(await store.getGuidance(), null);
    const data = await store.readBackupTables();
    assert.deepEqual(data.records.map(r => r.locationName), ['家', '未命名', '家']);
    assert.equal(data.records[2].mode, 'train');
    assert.equal(data.trips[0].isActive, false);
    assert.ok(await store.undoTripAction(final.undo));
    assert.equal((await store.getGuidance()).nextIndex, 2);
    await store.adjustRoute(await store.getGuidance(), null);
    assert.equal(await store.getGuidance(), null);
    assert.equal(await store.getCurrentTripId(), final.tripId);
  });
}

const { diskBackup } = require('./fixtures/disk-backup.cjs');
test('安全副本只携带模板，清空和覆盖撤销恢复本机引导', async t => {
  const { store } = openFixture(t);
  const io = diskBackup(t, store);
  const empty = buildPackage(await store.readBackupTables());
  const route = await store.saveRoute(draft);
  await store.routeCheckIn(point('first'), { route });
  const guide = await store.getGuidance();
  for (const mode of ['clear', 'replace', 'merge']) {
    const preview = await io.previewRestore(empty);
    assert.equal(preview.tables.routes.removed, 1);
    const result = mode === 'clear' ? await io.clearWithBackup(preview.revision)
      : await io.restoreFromPackage(empty, mode, preview);
    assert.ok(result.ok);
    const safe = await io.readPackage(result.safeName);
    assert.equal(safe.counts.routes, 1);
    assert.equal(JSON.stringify(safe).includes(guide.revision), false);
    assert.deepEqual(await store.getGuidance(), mode === 'merge' ? guide : null);
    assert.equal((await store.listRoutes()).length, mode === 'replace' ? 0 : 1);
    assert.ok((await io.undoRestore(result.safeName, result.safeFingerprint)).ok);
    assert.deepEqual(await store.getGuidance(), guide);
  }
});

test('完整历史按时间另存，不复制坐标与原主键，未命名待补，原行程不变', async t => {
  const { store } = openFixture(t);
  await store.importRecords({ trips: [{ id: 't', startTs: 1 }], records: [
    { id: 'b', tripId: 't', timestamp: 2, locationName: '站', lat: 20, lng: 30, mode: 'train' },
    { id: 'a', tripId: 't', timestamp: 1, locationName: '未命名', mode: 'walk' }] });
  const source = await store.readRouteSource('t');
  assert.deepEqual(source.stops.map(({ id, ...s }) => s), [
    { label: '', arrivalMode: null }, { label: '站', arrivalMode: 'train' }]);
  assert.notEqual(source.stops[0].id, 'a');
  source.name = '上班';
  await assert.rejects(store.saveRoute(source));
  source.stops[0].label = '家';
  await store.saveRoute(source);
  assert.equal((await store.readRouteSource('t')).stops[0].label, '');
});

test('已安装的 V3 增量建表，设备、记录、版本不变', async t => {
  const { store, db, reload } = openFixture(t);
  await store.saveRecord({ ...point('old'), locationName: '旧站' });
  const before = await store.readBackupTables();
  db.exec('DROP TRIGGER close_guidance; DROP TABLE route_guidance; DROP TABLE route_templates; PRAGMA user_version = 3;');
  const upgraded = reload({});
  assert.deepEqual(await upgraded.readBackupTables(), before);
  await upgraded.saveRoute(draft);
  assert.equal((await upgraded.listRoutes()).length, 1);
});

test('中途写引导失败整笔回滚，提前结束不补站，超时后拒绝迟到提交', async t => {
  const { store, db } = openFixture(t);
  const route = await store.saveRoute(draft);
  const { tripId } = await store.routeCheckIn(point('a'), { route });
  const guide = await store.getGuidance();
  const before = await store.readBackupTables();
  db.exec("CREATE TRIGGER fail_step BEFORE INSERT ON route_guidance BEGIN SELECT RAISE(ABORT,'fail_step'); END;");
  await assert.rejects(store.routeCheckIn(point('b'), { guide }), /fail_step/);
  assert.deepEqual(await store.readBackupTables(), before);
  db.exec('DROP TRIGGER fail_step');
  const middle = await store.routeCheckIn(point('b'), { guide });
  assert.equal((await store.getGuidance()).nextIndex, 2);
  assert.ok(await store.undoTripAction(middle.undo));
  const end = await store.routeCheckIn(point('c'), { guide, end: true });
  assert.equal((await store.readBackupTables()).records.length, 2);
  assert.equal(await store.getGuidance(), null);
  assert.ok(await store.undoTripAction(end.undo));
  assert.ok(await store.endTrip(tripId));
  assert.equal((await store.readBackupTables()).records.length, 1);
  assert.ok(await store.undoTripAction({ type: 'endTrip', tripId, guide }));
  db.exec('UPDATE records SET timestamp=1; UPDATE trips SET start_ts=1');
  await assert.rejects(store.routeCheckIn(point('d'), { guide }));
  assert.equal(await store.getCurrentTripId(), null);
  assert.equal((await store.readBackupTables()).guidance, null);
});

test('调整引导后旧结束请求无效，编辑模板不改变本次目标和临时方式', async t => {
  const { store } = openFixture(t);
  const route = await store.saveRoute(draft);
  const { tripId } = await store.routeCheckIn(point('a'), { route });
  const guide = await store.getGuidance();
  const next = await store.adjustRoute(guide, 1, 'taxi');
  assert.equal(await store.endTrip(tripId, guide.revision), false);
  await store.saveRoute({ ...route, stops: route.stops.map(s => ({ ...s, label: '新' + s.label })) });
  const home = await store.readHomeSnapshot(null);
  assert.equal(home.guide.mode, 'taxi');
  assert.equal(home.recentRoute.stops[1].label, '新站');
  await store.routeCheckIn(point('b'), { guide: next });
  const record = await store.getRecordById('b');
  assert.equal(record.locationName, '站');
  assert.equal(record.mode, 'taxi');
  assert.equal((await store.getGuidance()).mode, 'train');
});

for (const enabled of [false, true]) {
  const flags = { travel: enabled, snapshot: enabled, backup: enabled, batchReplace: enabled };
  test('另存与只读活动查询共用 90 分钟及跨日边界 ' + enabled, async t => {
    const { store } = openFixture(t, '', { flags });
    const start = +new Date(2026, 11, 23, 9);
    t.mock.timers.enable({ apis: ['Date'], now: start });
    const route = await store.saveRoute(draft);
    const { tripId } = await store.routeCheckIn(point('a'), { route });
    t.mock.timers.tick(90 * 60000);
    await assert.rejects(store.readRouteSource(tripId), /ROUTE_INACTIVE_REQUIRED/);
    t.mock.timers.tick(1);
    assert.equal(await store.getCurrentTripId({ readOnly: true }), null);
    assert.equal((await store.readRouteSource(tripId)).stops.length, 1);
    assert.equal((await store.readBackupTables()).trips[0].isActive, true);
    t.mock.timers.setTime(+new Date(2026, 11, 23, 23, 59));
    const late = await store.routeCheckIn(point('late'), { route });
    t.mock.timers.tick(60000);
    const source = await store.readRouteSource(late.tripId);
    assert.equal(source.stops[0].label, '家');
    await store.clearAll();
    await assert.rejects(store.saveRoute(draft, late.tripId), /ROUTE_CONFLICT/);
  });

  test('模板首站不计入方式，备份往返保留实际到达和独立自由打卡 ' + enabled, async t => {
    const { groupTrips, summarizeTrips } = require('../src/utils/travelInsights.js');
    const { store } = openFixture(t, '', { flags });
    const route = await store.saveRoute({ ...draft, stops: draft.stops.slice(0, 2) });
    const first = await store.routeCheckIn(point('a'), { route });
    const stats = async () => summarizeTrips(groupTrips((await store.readBackupTables()).records));
    assert.deepEqual((await stats()).topModes, []);
    assert.equal(first.undo.recordId, first.id);
    await store.routeCheckIn(point('b'), { guide: await store.getGuidance() });
    const pkg = buildPackage(await store.readBackupTables());
    assert.ok(validatePackage(pkg).ok);
    await store.replaceAllData(JSON.parse(JSON.stringify(pkg)).data);
    assert.deepEqual((await stats()).modeStats, [{ mode: 'walk', count: 1, percent: 100 }]);
    await store.importRecords({ trips: [{ id: 'old', startTs: 1 }],
      records: [{ id: 'old', tripId: 'old', timestamp: 1, mode: 'bike' }] });
    assert.deepEqual((await stats()).topModes, ['walk', 'bike']);
  });
}
