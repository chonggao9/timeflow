const { mkdtempSync, readdirSync, rmdirSync, unlinkSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

const sqlite = process.getBuiltinModule?.('node:sqlite');
const options = { skip: sqlite ? false : '当前 Node 不提供内置 SQLite' };

function openFixture(t, sql = '', hooks = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'timeflow-sqlite-'));
  const filename = join(directory, 'timeflow.db');
  const db = new sqlite.DatabaseSync(filename);
  let current = db;
  t.after(() => {
    current.close();
    for (const name of readdirSync(directory)) unlinkSync(join(directory, name));
    rmdirSync(directory);
  });
  db.exec(sql);
  if (db.prepare('PRAGMA user_version').get().user_version === 2) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS trips (id TEXT PRIMARY KEY, start_ts INTEGER, end_ts INTEGER, name TEXT,
        is_active INTEGER DEFAULT 0, created_at INTEGER);
      CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, timestamp INTEGER, location_name TEXT,
        lat REAL, lng REAL, location_source TEXT, mode TEXT, trip_id TEXT REFERENCES trips(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS focus_sessions (id TEXT PRIMARY KEY, timestamp INTEGER, goal_name TEXT,
        duration INTEGER, category TEXT, note TEXT, partial INTEGER);
      CREATE TABLE sync_meta (user_id TEXT PRIMARY KEY, device_id TEXT);
      INSERT INTO sync_meta VALUES ('local', 'device-v2');
      CREATE TABLE data_revision (id INTEGER PRIMARY KEY, version INTEGER);
      INSERT INTO data_revision VALUES (1, 42);
      CREATE INDEX idx_records_ts ON records(timestamp);
      CREATE TRIGGER records_revision_insert AFTER INSERT ON records BEGIN UPDATE data_revision SET version = version + 1; END;
    `);
  }
  const makeConnection = (handle, isolated) => ({
    execAsync: async (statement) => handle.exec(statement),
    getAllAsync: async (statement, ...args) => {
      const rows = handle.prepare(statement).all(...args);
      await hooks.afterRead?.(statement, isolated);
      return rows;
    },
    getFirstAsync: async (statement, ...args) => handle.prepare(statement).get(...args),
    prepareAsync: async statement => {
      const prepared = handle.prepare(statement);
      return {
        executeAsync: async (...args) => {
          const result = prepared.run(...args);
          await hooks.afterWrite?.(statement, isolated, handle);
          return result;
        },
        finalizeAsync: async () => hooks.finalized?.(),
      };
    },
    runAsync: async (statement, ...args) => {
      const result = handle.prepare(statement).run(...args);
      await hooks.afterWrite?.(statement, isolated, handle);
      return result;
    },
    closeAsync: async () => handle.close(),
    withTransactionAsync: async (fn) => {
      handle.exec('BEGIN');
      try {
        await fn();
        handle.exec('COMMIT');
      } catch (error) {
        handle.exec('ROLLBACK');
        throw error;
      }
    },
  });
  const connection = makeConnection(db, false);
  const adapters = {
    'expo-sqlite': {
      openDatabaseAsync: async (_, opts) => opts?.useNewConnection
        ? makeConnection(new sqlite.DatabaseSync(filename, { enableForeignKeyConstraints: false }), true)
        : connection,
    },
    '@react-native-async-storage/async-storage': {
      getItem: async () => null,
      setItem: async () => {},
    },
    '../utils/travelRules': require('../src/utils/travelRules.js'),
    './repositoryFlags': { ...require('../src/storage/repositoryFlags.js'), ...hooks.flags },
    './focusRepository': require('../src/storage/focusRepository.js'),
    './snapshotRepository': require('../src/storage/snapshotRepository.js'),
    './backupRepository': require('../src/storage/backupRepository.js'),
    './legacyRepositories': require('../src/storage/legacyRepositories.js'),
    './travelRepository': require('../src/storage/travelRepository.js'),
  };
  if (hooks.routes) {
    for (const name of ['Focus', 'Travel', 'Snapshot', 'Backup']) {
      const key = name.toLowerCase();
      for (const [path, method, enabled] of [
        ['./legacyRepositories', 'legacy' + name, false],
        ['./' + key + 'Repository', 'create' + name + 'Repository', true],
      ]) {
        const factory = adapters[path][method];
        adapters[path] = { ...adapters[path], [method]: access => {
          assert.equal(Object.hasOwn(hooks.routes, key), false);
          hooks.routes[key] = enabled;
          return factory(access);
        } };
      }
    }
  }
  const store = loadWithAdapters('src/storage/store.js', adapters);
  function reload(flags) {
    current.close();
    current = new sqlite.DatabaseSync(filename, { enableForeignKeyConstraints: false });
    return loadWithAdapters('src/storage/store.js', {
      ...adapters,
      './repositoryFlags': { ...adapters['./repositoryFlags'], ...flags },
      'expo-sqlite': {
        openDatabaseAsync: async (name, opts) => opts?.useNewConnection
          ? adapters['expo-sqlite'].openDatabaseAsync(name, opts)
          : makeConnection(current, false),
      },
    });
  }
  return { db, store, filename, reload };
}

test('SQLite 空库使用当前结构并初始化本地设备行', options, async (t) => {
  const { db, store } = openFixture(t);
  assert.deepEqual((await store.readBackupTables()).records, []);
  assert.deepEqual((await store.readBackupTables()).focusSessions, []);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 3);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM database_meta').get().count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE name = 'idx_trips_one_active'").get().count, 1);
});

test('SQLite 在一条查询中返回三表计数，重复合并不会增加数量', options, async (t) => {
  const { store } = openFixture(t);
  assert.deepEqual({ ...await store.getDataCounts() }, { records: 0, focus: 0, trips: 0 });
  const now = Date.now();
  const data = {
    trips: [{ id: 'trip', startTs: now }],
    records: [
      { id: 'first', timestamp: now, tripId: 'trip' },
      { id: 'second', timestamp: now + 1, tripId: 'trip' },
    ],
    focusSessions: [{ id: 'focus', timestamp: now, duration: 60 }],
  };
  await store.importRecords(data);
  await store.importRecords(data);
  assert.deepEqual({ ...await store.getDataCounts() }, { records: 2, focus: 1, trips: 1 });
});

test('不支持的旧库不改写原表或版本', options, async t => {
  const { db, store } = openFixture(t, `
    PRAGMA user_version = 1;
    CREATE TABLE records (id TEXT PRIMARY KEY, timestamp INTEGER, mode TEXT, duration INTEGER);
    INSERT INTO records VALUES ('focus', 100, 'focus', 1500);
  `);
  await assert.rejects(store.getDataCounts(), /Unsupported database version/);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 1);
  assert.equal(db.prepare('SELECT duration FROM records').get().duration, 1500);
});

test('SQLite V2 早期结构补齐 partial 并读取原有行', options, async (t) => {
  const { db, store } = openFixture(t, `
    PRAGMA user_version = 2;
    CREATE TABLE focus_sessions (
      id TEXT PRIMARY KEY, timestamp INTEGER NOT NULL, goal_name TEXT, duration INTEGER NOT NULL,
      category TEXT, note TEXT
    );
    INSERT INTO focus_sessions VALUES ('focus-v2', 1700001000000, '练习', 300, 'study', NULL);
  `);
  const focus = (await store.readBackupTables()).focusSessions;
  assert.equal(focus.length, 1);
  assert.equal(focus[0].goalName, '练习');
  assert.equal(focus[0].partial, 0);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 3);
});

test('SQLite 今日查询按本地午夜处理 23 小时和 25 小时的日期', options, async (t) => {
  const previous = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  t.after(() => {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  });

  for (const [month, day, expectedHours] of [[2, 8, 23], [10, 1, 25]]) {
    await t.test(String(expectedHours) + ' 小时的自然日', async (subtest) => {
      const at = (d, hour, minute = 0) => new Date(2026, month, d, hour, minute).getTime();
      assert.equal((at(day + 1, 0) - at(day, 0)) / 3_600_000, expectedHours);
      subtest.mock.timers.enable({ apis: ['Date'], now: at(day, 12) });

      const { db, store } = openFixture(subtest);
      await store.getDataCounts();
      db.prepare('INSERT INTO trips (id, start_ts, created_at) VALUES (?, ?, ?)').run('trip', at(day, 0), at(day, 0));
      const addTravel = db.prepare('INSERT INTO records (id, timestamp, mode, trip_id) VALUES (?, ?, ?, ?)');
      const addFocus = db.prepare('INSERT INTO focus_sessions (id, timestamp, duration) VALUES (?, ?, ?)');
      addTravel.run('today', at(day, 23, 30), 'walk', 'trip');
      addTravel.run('tomorrow', at(day + 1, 0, 30), 'walk', 'trip');
      addFocus.run('today', at(day, 23, 30), 600);
      addFocus.run('tomorrow', at(day + 1, 0, 30), 1200);
      addFocus.run('yesterday', at(day - 1, 23, 45), 180);

      assert.deepEqual((await store.getTodayRecords()).map((r) => r.id), ['today']);
      assert.deepEqual((await store.getTodayFocusSessions()).map((r) => r.id), ['today']);
    });
  }
});

test('备份三表从同一个已提交的版本读出', options, async (t) => {
  let afterTrips;
  const { db, store } = openFixture(t, '', {
    afterRead(statement) {
      if (afterTrips && statement.includes('FROM trips ORDER BY')) {
        const write = afterTrips;
        afterTrips = null;
        write();
      }
    },
  });
  await store.getDataCounts();
  afterTrips = () => db.exec(`
    BEGIN;
    INSERT INTO trips (id, start_ts, created_at) VALUES ('new-trip', 10, 10);
    INSERT INTO records (id, timestamp, mode, trip_id) VALUES ('new-record', 11, 'walk', 'new-trip');
    INSERT INTO focus_sessions (id, timestamp, duration) VALUES ('new-focus', 12, 60);
    COMMIT;
  `);
  const snapshot = await store.readBackupTables();
  assert.notEqual(snapshot.revision, await store.getBackupRevision());
  assert.deepEqual(snapshot, { revision: snapshot.revision, trips: [], records: [], focusSessions: [] });
  assert.deepEqual({ ...await store.getDataCounts() }, { records: 1, focus: 1, trips: 1 });
});

test('恢复写事务中途失败时，普通读取始终看到上一次提交', options, async (t) => {
  let duringReplace;
  let observed;
  let foreignKeys;
  const { store } = openFixture(t, '', {
    async afterWrite(statement, _isolated, handle) {
      if (duringReplace && statement === 'DELETE FROM focus_sessions') {
        observed = { ...await store.getDataCounts() };
        foreignKeys = handle.prepare('PRAGMA foreign_keys').get().foreign_keys;
        throw new Error('injected restore failure');
      }
    },
  });
  const payload = {
    trips: [{ id: 'trip', startTs: 10, isActive: true }],
    records: [{ id: 'record', timestamp: 11, tripId: 'trip' }],
    focusSessions: [{ id: 'focus', timestamp: 12, duration: 60 }],
  };
  const counts = { records: 1, focus: 1, trips: 1 };
  await store.importRecords(payload);
  duringReplace = true;
  await assert.rejects(store.replaceAllData({}), /injected restore failure/);
  duringReplace = false;
  assert.deepEqual({ ...await store.getDataCounts() }, counts);
  assert.deepEqual(observed, counts);
  assert.equal(foreignKeys, 1);
  assert.equal(((await store.readBackupTables()).trips)[0].isActive, true);
});

test('清空失败整体回滚，成功后保留设备标识', options, async (t) => {
  let failClear = false;
  const { db, store } = openFixture(t, '', {
    afterWrite(statement) {
      if (failClear && statement === 'DELETE FROM focus_sessions') throw new Error('injected clear failure');
    },
  });
  await store.importRecords({ trips: [{ id: 'trip', startTs: 10 }] });
  const readMeta = () => db.prepare('SELECT device_id FROM database_meta WHERE id = 1').get().device_id;
  const before = readMeta();
  const revision = await store.getDataRevision();
  failClear = true;
  await assert.rejects(store.clearAll(), /injected clear failure/);
  assert.equal((await store.getDataCounts()).trips, 1);
  assert.equal(await store.getDataRevision(), revision);
  assert.equal(readMeta(), before);
  failClear = false;
  await store.clearAll();
  assert.equal((await store.getDataCounts()).trips, 0);
  assert.equal(readMeta(), before);
});

test('已提交的替换和清空更新页面指纹', options, async (t) => {
  const { store } = openFixture(t);
  const payload = { trips: [{ id: 'trip', startTs: 10 }] };
  await store.importRecords(payload);
  const previous = await store.getDataRevision();
  await store.replaceAllData(payload);
  assert.equal((await store.getDataCounts()).trips, 1);
  assert.notEqual(await store.getDataRevision(), previous);
  await store.clearAll();
  assert.equal((await store.getDataCounts()).trips, 0);
});

test('业务数据版本跨连接可见，未提交的编辑和回滚不会推进它', options, async (t) => {
  const { store, filename } = openFixture(t, 'PRAGMA user_version = 2;');
  await store.importRecords({
    trips: [{ id: 'trip', startTs: 10 }],
    records: [{ id: 'record', timestamp: 11, tripId: 'trip', locationName: 'original' }],
    focusSessions: [{ id: 'focus', timestamp: 12, duration: 60 }],
  });
  const before = await store.getDataRevision();
  const writer = new sqlite.DatabaseSync(filename);
  try {
    writer.exec('BEGIN');
    writer.prepare('UPDATE records SET location_name = ? WHERE id = ?').run('transient', 'record');
    assert.equal(await store.getDataRevision(), before);
    writer.exec('ROLLBACK');
    assert.equal(await store.getDataRevision(), before);

    writer.prepare('UPDATE records SET location_name = ? WHERE id = ?').run('committed', 'record');
    const editedTravel = await store.getDataRevision();
    assert.notEqual(editedTravel, before);
    writer.prepare('UPDATE focus_sessions SET duration = ? WHERE id = ?').run(120, 'focus');
    const editedFocus = await store.getDataRevision();
    assert.notEqual(editedFocus, editedTravel);
    writer.prepare('UPDATE trips SET name = ? WHERE id = ?').run('renamed', 'trip');
    assert.notEqual(await store.getDataRevision(), editedFocus);
  } finally {
    writer.close();
  }
});

test('洞察历史和缓存版本来自同一快照，读取失败后可重试', options, async (t) => {
  const now = 1700000000000;
  let afterTravel;
  const { db, store } = openFixture(t, '', {
    afterRead(statement) {
      if (afterTravel && statement.includes('FROM records ORDER BY')) {
        const action = afterTravel;
        afterTravel = null;
        action();
      }
    },
  });
  const before = await store.getDataRevision();
  assert.equal(await store.readInsightsSnapshot(before), null);
  await store.importRecords({
    trips: [{ id: 'trip', startTs: now }],
    records: [{ id: 'record', timestamp: now, tripId: 'trip' }],
    focusSessions: [{ id: 'focus', timestamp: now, duration: 60 }],
  });
  const committed = await store.getDataRevision();
  afterTravel = () => { throw new Error('injected insights read failure'); };
  await assert.rejects(store.readInsightsSnapshot(before), /injected insights read failure/);

  afterTravel = () => db.prepare('UPDATE focus_sessions SET duration = ? WHERE id = ?').run(120, 'focus');
  const first = await store.readInsightsSnapshot(before);
  assert.equal(first.revision, committed);
  assert.deepEqual(first.records.map((record) => record.id), ['record']);
  assert.equal(first.focusSessions[0].duration, 60);
  const second = await store.readInsightsSnapshot(first.revision);
  assert.notEqual(second.revision, first.revision);
  assert.equal(second.focusSessions[0].duration, 120);
  assert.equal(await store.readInsightsSnapshot(second.revision), null);
});

test('首页今日数据和历史来自同一版本，跨日时继续刷新今日范围', options, async (t) => {
  const now = new Date(2026, 0, 2, 12).getTime();
  const tomorrow = new Date(2026, 0, 3, 12).getTime();
  let interleave;
  const { db, store } = openFixture(t, '', {
    afterRead(statement) {
      if (interleave && statement.includes('FROM records WHERE timestamp >= ? AND timestamp < ?')) {
        const action = interleave;
        interleave = null;
        action();
      }
    },
  });
  await store.importRecords({
    trips: [{ id: 'trip', startTs: now }],
    records: [
      { id: 'today', timestamp: now, tripId: 'trip' },
      { id: 'tomorrow', timestamp: tomorrow, tripId: 'trip' },
    ],
    focusSessions: [{ id: 'focus', timestamp: now, duration: 60 }],
  });
  const previous = await store.getDataRevision();
  interleave = () => db.prepare('UPDATE focus_sessions SET duration = ? WHERE id = ?').run(120, 'focus');
  const first = await store.readHomeSnapshot(null, now);
  assert.equal(first.revision, previous);
  assert.deepEqual(first.today.map((row) => row.id), ['today']);
  assert.deepEqual(first.history.records.map((row) => row.timestamp), [now, tomorrow]);
  assert.deepEqual(Object.keys(first.history.records[0]), ['timestamp', 'locationName']);
  assert.equal(first.focus[0].duration, 60);
  assert.equal(first.history.hasFocus, 1);
  assert.equal(first.history.focusSessions, undefined);

  const second = await store.readHomeSnapshot(first.revision, now);
  assert.notEqual(second.revision, first.revision);
  assert.equal(second.focus[0].duration, 120);
  assert.equal((await store.getFocusHistory())[0].duration, 120);

  const nextDay = await store.readHomeSnapshot(second.revision, tomorrow);
  assert.equal(nextDay.revision, second.revision);
  assert.equal(nextDay.history, null);
  assert.deepEqual(nextDay.today.map((row) => row.id), ['tomorrow']);
  assert.deepEqual(nextDay.focus, []);
});

test('打卡插入失败时不留下新建行程，删除中途失败保留原记录与行程', options, async (t) => {
  const now = Date.now();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const oldTimestamp = yesterday.getTime();
  let failTripDelete = false;
  const { store } = openFixture(t, '', {
    afterWrite(statement) {
      if (failTripDelete && statement.startsWith('DELETE FROM trips')) {
        throw new Error('injected trip delete failure');
      }
    },
  });
  await store.importRecords({
    trips: [{ id: 'old-trip', startTs: oldTimestamp }],
    records: [{ id: 'duplicate', timestamp: oldTimestamp, tripId: 'old-trip' }],
  });
  const before = await store.getDataRevision();
  await assert.rejects(store.saveRecord({ id: 'duplicate', timestamp: now }), /UNIQUE constraint failed/);
  assert.deepEqual(((await store.readBackupTables()).trips).map((trip) => trip.id), ['old-trip']);
  assert.equal(await store.getDataRevision(), before);

  failTripDelete = true;
  await assert.rejects(store.deleteRecord('duplicate'), /injected trip delete failure/);
  assert.deepEqual({ ...await store.getDataCounts() }, { records: 1, focus: 0, trips: 1 });
  assert.equal(await store.getDataRevision(), before);
  failTripDelete = false;
  await store.deleteRecord('duplicate');
  assert.deepEqual({ ...await store.getDataCounts() }, { records: 0, focus: 0, trips: 0 });
});

test('并发即时打卡共用当前行程，历史补记按记录日期归属', options, async (t) => {
  const firstTripInserted = Promise.withResolvers();
  const release = Promise.withResolvers();
  let pauseFirstTrip = true;
  const { store } = openFixture(t, '', {
    async afterWrite(statement) {
      if (pauseFirstTrip && statement.startsWith('INSERT INTO trips')) {
        pauseFirstTrip = false;
        firstTripInserted.resolve();
        await release.promise;
      }
    },
  });
  const now = Date.now();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const { quickCheckIn } = loadWithAdapters('src/services/quickCheckIn.js', {
    '../storage/store': store,
    '../utils/stats': { UNNAMED: '未命名' },
    '../utils/location': {},
  });

  const first = quickCheckIn({ mode: 'walk', timestamp: now });
  await firstTripInserted.promise;
  const second = quickCheckIn({ mode: 'walk', timestamp: yesterday.getTime() });
  await new Promise(setImmediate);
  release.resolve();
  const [current, queued] = await Promise.all([first, second]);
  assert.equal(current.tripId, queued.tripId);
  assert.equal(queued.record.tripId, current.tripId);
  assert.equal(await store.getCurrentTripId(), current.tripId);

  const historicalTripId = await store.saveRecord({ id: 'backfill', timestamp: yesterday.getTime() });
  assert.notEqual(historicalTripId, current.tripId);
  assert.equal((await store.getRecordById('backfill')).tripId, historicalTripId);
  assert.deepEqual({ ...await store.getDataCounts() }, { records: 3, focus: 0, trips: 2 });
});

test('单条专注写入等待同一运行时的打卡事务退出', options, async (t) => {
  const travelStarted = Promise.withResolvers();
  const release = Promise.withResolvers();
  const { store } = openFixture(t, '', {
    async afterWrite(statement) {
      if (statement.startsWith('INSERT INTO trips')) {
        travelStarted.resolve();
        await release.promise;
        throw new Error('injected travel write failure');
      }
    },
  });
  const now = Date.now();
  const travel = assert.rejects(store.saveRecord({ id: 'travel', timestamp: now }), /injected travel write failure/);
  await travelStarted.promise;
  const focus = store.saveFocusSession({ id: 'focus', timestamp: now, duration: 60 });
  const result = Promise.allSettled([travel, focus]);
  await new Promise(setImmediate);
  release.resolve();
  assert.deepEqual((await result).map((operation) => operation.status), ['fulfilled', 'fulfilled']);
  assert.deepEqual({ ...await store.getDataCounts() }, { records: 0, focus: 1, trips: 0 });
});

test('个人页签到只读取出行时间，累计超过 60 天', options, async (t) => {
  const now = new Date(2026, 3, 2, 12).getTime();
  const reads = [];
  const { db, store } = openFixture(t, '', {
    afterRead(statement) { reads.push(statement); },
  });
  await store.getDataCounts();
  const add = db.prepare('INSERT INTO records (id, timestamp, mode, trip_id) VALUES (?, ?, ?, ?)');
  db.prepare('INSERT INTO trips (id, start_ts, created_at) VALUES (?, ?, ?)').run('trip', now, now);
  for (let offset = 1; offset <= 65; offset++) {
    add.run(String(offset), new Date(2026, 3, 2 - offset, 12).getTime(), 'walk', 'trip');
  }
  add.run('duplicate', new Date(2026, 3, 1, 18).getTime(), 'walk', 'trip');
  add.run('tomorrow', new Date(2026, 3, 3, 9).getTime(), 'walk', 'trip');
  db.prepare('INSERT INTO focus_sessions (id, timestamp, duration) VALUES (?, ?, ?)').run('focus', now, 60);

  assert.equal(await store.getCheckInStreak(now), 65);
  assert.deepEqual(reads, ['SELECT timestamp FROM records WHERE timestamp >= ? AND timestamp < ? ORDER BY timestamp DESC']);
  add.run('today', now, 'walk', 'trip');
  assert.equal(await store.getCheckInStreak(now), 66);
});

test('洞察任务重命名使用实际分组并在失败时回滚整组', options, async (t) => {
  const { computeFocusMetrics } = require('../src/utils/analytics.js');
  let updated = 0;
  const { store, db } = openFixture(t, '', {
    afterWrite(statement) {
      if (statement.startsWith('UPDATE focus_sessions SET goal_name')) updated++;
    },
  });
  const timestamp = Date.now();
  await store.importRecords({
    focusSessions: [
      { id: 'first', timestamp, goalName: '\t阅读　', duration: 120, category: 'study' },
      { id: 'second', timestamp, goalName: '阅读', duration: 60, category: 'study' },
      { id: 'other', timestamp, goalName: '复习', duration: 60, category: 'study' },
      { id: 'unnamed', timestamp, goalName: null, duration: 60, category: 'study' },
    ],
  });
  const initial = await store.readInsightsSnapshot(null);
  const { name } = computeFocusMetrics(initial.focusSessions).categories[0].topTasks[0];
  assert.equal(name, '阅读');
  db.exec(`CREATE TRIGGER fail_rename BEFORE UPDATE OF goal_name ON focus_sessions WHEN OLD.id = 'second'
    BEGIN SELECT RAISE(ABORT, 'injected goal rename failure'); END`);
  await assert.rejects(store.renameFocusTask(name, '写作'), /injected goal rename failure/);
  assert.equal(await store.readInsightsSnapshot(initial.revision), null);
  db.exec('DROP TRIGGER fail_rename');
  await store.renameFocusTask(name, '写作');
  assert.equal(updated, 1);
  const changed = await store.readInsightsSnapshot(initial.revision);
  const byId = Object.fromEntries(changed.focusSessions.map((session) => [session.id, session.goalName]));
  assert.deepEqual(byId, { first: '写作', second: '写作', other: '复习', unnamed: null });
});

test('结束行程只修改操作指向且仍活跃的记录', options, async (t) => {
  const now = new Date(2026, 0, 2, 12).getTime();
  t.mock.timers.enable({ apis: ['Date'], now });
  const { db, store } = openFixture(t);
  await store.importRecords({
    trips: [
      { id: 'active', startTs: now - 60_000, isActive: true },
      { id: 'newer', startTs: now - 30_000, isActive: false },
    ],
    records: [
      { id: 'first-stop', tripId: 'active', timestamp: now - 50_000 },
      { id: 'last-stop', tripId: 'newer', timestamp: now - 10_000 },
    ],
  });
  assert.equal(await store.getCurrentTripId(), 'active');
  assert.equal(await store.endTrip('newer'), false);
  assert.equal(await store.getCurrentTripId(), 'active');

  db.exec("UPDATE trips SET is_active = 0; UPDATE trips SET is_active = 1, end_ts = NULL WHERE id = 'newer'");
  const revision = await store.getDataRevision();
  assert.equal(await store.endTrip('active'), false);
  assert.equal(await store.getDataRevision(), revision);
  assert.equal(await store.getCurrentTripId(), 'newer');

  assert.equal(await store.endTrip('newer'), true);
  assert.equal(await store.getCurrentTripId(), null);
  assert.equal(((await store.readBackupTables()).trips.find(trip => trip.id === 'newer')).endTs, now - 10_000);
  assert.equal(((await store.readBackupTables()).trips.find(trip => trip.id === 'active')).endTs, null);
});

test('旧坐标不换算，新增定位可备份恢复，迟到的地址不能覆盖用户修改', options, async t => {
  const { store } = openFixture(t, `
    PRAGMA user_version = 2;
    CREATE TABLE records (id TEXT PRIMARY KEY, timestamp INTEGER, location_name TEXT,
      lat REAL, lng REAL, mode TEXT, trip_id TEXT);
    CREATE TABLE trips (id TEXT PRIMARY KEY, start_ts INTEGER, end_ts INTEGER, name TEXT, is_active INTEGER, created_at INTEGER);
    INSERT INTO trips VALUES ('trip', 120, 99, 'old', 0, 100);
    INSERT INTO records VALUES ('old', 100, 'old', 25.11, 121.22, 'walk', 'trip');
  `);
  const old = await store.getRecordById('old');
  const upgraded = await store.readBackupTables();
  assert.match(upgraded.revision, /^device-v2:/);
  assert.deepEqual([upgraded.trips[0].startTs, upgraded.trips[0].endTs], [100, 100]);
  assert.deepEqual([old.lat, old.lng, old.locationSource], [25.11, 121.22, null]);
  const now = Date.now();
  await store.importRecords({ trips: [{ id: 'trip', startTs: now }],
    records: [{ id: 'new', timestamp: now, tripId: 'trip' }], focusSessions: [] });
  assert.equal(await store.saveCheckInPosition('old', 1, 2, 'google'), false);
  assert.equal(await store.saveCheckInPosition('new', 25, 121, 'android'), true);
  await store.updateRecord('new', { locationName: 'home' });
  await store.saveCheckInAddress('new', 25, 121, null, 'late');
  const backup = await store.readBackupTables();
  const { store: restored } = openFixture(t);
  await restored.importRecords(backup);
  const record = await restored.getRecordById('new');
  assert.deepEqual([record.lat, record.lng, record.locationName, record.locationSource],
    [25, 121, 'home', 'android-wgs84']);
  await restored.deleteRecord('new');
  assert.equal(await restored.saveCheckInPosition('new', 1, 2, 'google'), false);
});

test('同日改时可重排站点，保留归属并联动进行中和已结束的行程边界', options, async t => {
  const { store } = openFixture(t);
  const noon = new Date().setHours(12, 0, 0, 0);
  t.mock.timers.enable({ apis: ['Date'], now: noon });
  const tripId = await store.saveRecord({ id: 'a', timestamp: noon });
  await store.saveRecord({ id: 'b', timestamp: noon + 60000 });
  await store.updateRecord('b', { timestamp: noon - 60000 });
  assert.equal((await store.getRecordById('b')).tripId, tripId);
  const active = (await store.readBackupTables()).trips.find(trip => trip.id === tripId);
  assert.deepEqual([active.startTs, active.endTs], [noon - 60000, null]);
  await store.saveRecord({ id: 'c', timestamp: noon + 120000 }, { endTripId: tripId });
  await store.updateRecord('b', { timestamp: noon + 180000 });
  const closed = (await store.readBackupTables()).trips.find(trip => trip.id === tripId);
  assert.deepEqual([closed.startTs, closed.endTs], [noon, noon + 180000]);
  assert.deepEqual((await store.getTodayRecords()).map(r => r.id), ['a', 'c', 'b']);
});

test('跨日或行程更新失败时，时间和名称均不落库', options, async t => {
  const { store, db } = openFixture(t);
  const noon = new Date().setHours(12, 0, 0, 0);
  await store.saveRecord({ id: 'a', timestamp: noon, locationName: 'old' });
  const edit = timestamp => store.updateRecord('a', { timestamp, locationName: 'new' });
  await assert.rejects(edit(noon + 86400000), /POINT_DATE/);
  db.exec("CREATE TRIGGER fail_time BEFORE UPDATE OF start_ts ON trips BEGIN SELECT RAISE(ABORT, 'blocked'); END");
  await assert.rejects(edit(noon + 60000), /blocked/);
  const record = await store.getRecordById('a');
  assert.deepEqual([record.timestamp, record.locationName], [noon, 'old']);
});

test('终点与结束原子提交，撤销恢复行程并保留原记录，迟到定位无效', options, async t => {
  const { store, db } = openFixture(t);
  const now = Date.now();
  const tripId = await store.saveRecord({ id: 'start', timestamp: now });
  await assert.rejects(store.saveRecord({ id: 'stale', timestamp: now }, { endTripId: 'wrong' }));
  db.exec("CREATE TRIGGER fail_end BEFORE UPDATE OF is_active ON trips BEGIN SELECT RAISE(ABORT, 'blocked'); END");
  await assert.rejects(store.saveRecord({ id: 'finish', timestamp: now }, { endTripId: tripId }), /blocked/);
  assert.ok(!await store.getRecordById('finish'));
  db.exec('DROP TRIGGER fail_end');
  await store.saveRecord({ id: 'finish', timestamp: now }, { endTripId: tripId });
  assert.equal(await store.getCurrentTripId(), null);
  const undo = { type: 'endTrip', tripId, recordId: 'finish' };
  assert.equal(await store.undoTripAction(undo), true);
  assert.equal(await store.getCurrentTripId(), tripId);
  assert.equal(((await store.readBackupTables()).trips.find(trip => trip.id === tripId)).endTs, null);
  assert.equal(await store.saveCheckInPosition('finish', 1, 2, 'google'), false);
  assert.equal(await store.undoTripAction(undo), false);
  await store.endTrip(tripId);
  assert.equal(await store.undoTripAction({ type: 'endTrip', tripId }), true);
  assert.ok(await store.getRecordById('start'));
  assert.equal(await store.undoTripAction({ type: 'checkin', tripId, recordId: 'start' }), true);
  assert.equal(await store.getCurrentTripId(), null);
});

test('撤销不覆盖后来的打卡和新行程', options, async t => {
  const { store } = openFixture(t);
  const timestamp = Date.now();
  const tripId = await store.saveRecord({ id: 'first', timestamp });
  await store.saveRecord({ id: 'later', timestamp });
  assert.equal(await store.undoTripAction({ type: 'checkin', tripId, recordId: 'first' }), false);
  await store.endTrip(tripId);
  const next = await store.saveRecord({ id: 'new', timestamp });
  assert.equal(await store.undoTripAction({ type: 'endTrip', tripId }), false);
  assert.equal(await store.getCurrentTripId(), next);
  assert.ok(await store.getRecordById('later'));
});

test('同一专注的并发保存与恢复后重试只计一次，保留第一次确认的分类', options, async t => {
  const { store } = openFixture(t);
  const timestamp = Date.now();
  const session = { id: 'focus-' + timestamp, timestamp, duration: 120, category: 'work' };
  await Promise.all([store.saveFocusSession(session), store.saveFocusSession(session)]);
  await store.saveFocusSession({ ...session, category: 'study' });
  await store.saveFocusSession({ ...session, id: 'next' });
  const rows = (await store.readBackupTables()).focusSessions;
  assert.equal(rows.length, 2);
  assert.equal(rows.find(row => row.id === session.id).category, 'work');
});

test('安全副本期间的独立写入阻止覆盖、清空和合并', options, async t => {
  const { store } = openFixture(t);
  const { revision } = await store.readBackupTables();
  const next = await store.importRecords({ trips: [{ id: 'later', startTs: 5 }] });
  assert.equal(next, await store.getBackupRevision());
  for (const action of [() => store.clearAll(revision), () => store.replaceAllData({}, revision),
    () => store.importRecords({}, revision)]) {
    await assert.rejects(action, { code: 'CONFLICT' });
    assert.equal((await store.readBackupTables()).trips.length, 1);
  }
});

test('重复主键覆盖回滚并释放复用语句', options, async t => {
  let finalized = 0;
  const { store } = openFixture(t, '', { finalized: () => finalized++ });
  await store.importRecords({ trips: [{ id: 'keep', startTs: 1 }] });
  const row = { id: 'dup', startTs: 2 };
  await assert.rejects(store.replaceAllData({ trips: [row, row] }));
  assert.equal((await store.readBackupTables()).trips[0].id, 'keep');
  assert.ok(finalized >= 2);
});

test('补记、删除首尾和合并都按实际站点维护行程边界', options, async t => {
  const { store } = openFixture(t);
  const now = new Date().setHours(12, 0, 0, 0);
  t.mock.timers.enable({ apis: ['Date'], now });
  const tripId = await store.saveRecord({ id: 'a', timestamp: now - 300000 });
  const bounds = async () => {
    const [trip] = (await store.readBackupTables()).trips;
    return [trip.startTs, trip.endTs];
  };
  assert.deepEqual(await bounds(), [now - 300000, null]);
  await store.saveRecord({ id: 'b', timestamp: now - 60000, tripId });
  await store.endTrip(tripId);
  assert.deepEqual(await bounds(), [now - 300000, now - 60000]);
  await store.deleteRecord('b');
  assert.deepEqual(await bounds(), [now - 300000, now - 300000]);
  await store.importRecords({ trips: [{ id: tripId, startTs: now }],
    records: [{ id: 'c', timestamp: now, tripId }, { id: 'd', timestamp: now - 400000, tripId }] });
  assert.deepEqual(await bounds(), [now - 400000, now]);
  await store.deleteRecord('d');
  assert.deepEqual(await bounds(), [now - 300000, now]);
});

test('V3 约束拒绝非法值，行程末点查询使用复合索引且无需临时排序', options, async t => {
  const { db, store } = openFixture(t);
  await store.saveRecord({ id: 'a', timestamp: Date.now() });
  for (const statement of [
    "UPDATE trips SET start_ts = 2, end_ts = 1, is_active = 0",
    "UPDATE trips SET is_active = -1",
    "UPDATE records SET id = ' '",
    "UPDATE records SET timestamp = 1.5",
    "UPDATE records SET mode = 'other'",
    "UPDATE records SET lat = 1",
    "UPDATE records SET lat = 91, lng = 1",
    "UPDATE records SET lat = 10, lng = -181",
    "INSERT INTO focus_sessions (id, timestamp, duration) VALUES (NULL, 1, 1)",
    "INSERT INTO focus_sessions (id, timestamp, duration) VALUES ('f', 1, -1)",
    "INSERT INTO focus_sessions (id, timestamp, duration) VALUES ('f', 1, 1.1)",
    "INSERT INTO focus_sessions (id, timestamp, duration, partial) VALUES ('f', 1, 1, 2)",
  ]) assert.throws(() => db.exec(statement), /constraint failed/i, statement);
  const plan = db.prepare(`EXPLAIN QUERY PLAN SELECT id, timestamp FROM records
    WHERE trip_id = ? ORDER BY timestamp DESC, rowid DESC LIMIT 1`).all('trip').map(row => row.detail).join(' ');
  assert.match(plan, /idx_records_trip_ts/);
  assert.doesNotMatch(plan, /TEMP B-TREE/);
  assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE name IN ('idx_records_trip','idx_focus_cat')").all(), []);
});

test('V2 升级失败不丢原表、设备、版本和数据，修正异常后可重试', options, async t => {
  const { db, store } = openFixture(t, 'PRAGMA user_version = 2');
  db.exec("INSERT INTO focus_sessions (id, timestamp, duration) VALUES ('f', 1, -1)");
  await assert.rejects(store.getDataCounts(), /constraint failed/i);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2);
  assert.equal(db.prepare('SELECT duration FROM focus_sessions').get().duration, -1);
  assert.equal(db.prepare('SELECT device_id FROM sync_meta').get().device_id, 'device-v2');
  assert.equal(db.prepare('SELECT version FROM data_revision').get().version, 42);
  db.exec('UPDATE focus_sessions SET duration = 1');
  assert.equal((await store.getDataCounts()).focus, 1);
  assert.match(await store.getBackupRevision(), /^device-v2:/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='trigger'").get().n, 9);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});

test('首页历史只取近 90 天地点，仍可识别更早的首次使用记录', options, async t => {
  const { store } = openFixture(t);
  const now = Date.now();
  const timestamp = now - 91 * 86400000;
  await store.importRecords({
    trips: [{ id: 'past', startTs: timestamp }],
    records: [{ id: 'old', tripId: 'past', timestamp }],
    focusSessions: [{ id: 'old-focus', timestamp, duration: 120 }],
  });
  const home = await store.readHomeSnapshot(null, now);
  assert.deepEqual(home.trips, []);
  assert.deepEqual(home.history, { hasRecords: 1, hasFocus: 1, records: [] });
  assert.equal((await store.getFocusHistory())[0].id, 'old-focus');
});

test('连续签到跨 90 日分页且在整页边界断签时停止', options, async t => {
  const { store } = openFixture(t);
  const now = new Date(2026, 5, 1, 12).getTime();
  const records = Array.from({ length: 192 }, (_, i) => ({
    id: String(i), tripId: 'trip', timestamp: new Date(2026, 5, 1 - i, 12).getTime(),
  }));
  await store.importRecords({ trips: [{ id: 'trip', startTs: now }], records });
  assert.equal(await store.getCheckInStreak(now), 192);
  await store.deleteRecord('90');
  assert.equal(await store.getCheckInStreak(now), 90);
  await store.deleteRecord('0');
  assert.equal(await store.getCheckInStreak(now), 89);
});

test('独立 SQLite 连接持锁时等待释放，写入只提交一次', options, async t => {
  const { Worker } = require('node:worker_threads');
  const { once } = require('node:events');
  const { db, store, filename } = openFixture(t);
  await store.getDataCounts();
  assert.equal(db.prepare('PRAGMA busy_timeout').get().timeout, 3000);
  const writer = new Worker(`
    const { parentPort, workerData } = require('node:worker_threads');
    const db = new (require('node:sqlite').DatabaseSync)(workerData);
    db.exec('BEGIN IMMEDIATE');
    parentPort.postMessage('locked');
    setTimeout(() => { db.exec('COMMIT'); db.close(); }, 150);
  `, { eval: true, workerData: filename });
  const exited = once(writer, 'exit');
  await once(writer, 'message');
  await store.saveRecord({ id: 'wait', timestamp: Date.now() });
  assert.deepEqual(await exited, [0]);
  assert.equal((await store.getDataCounts()).records, 1);
});

test('恢复预览按表分批统计，跨批去重并与同一快照的版本对应', options, async t => {
  const { store } = openFixture(t);
  const revision = await store.importRecords({ trips: [{ id: 'same', startTs: 1 }],
    records: [{ id: 'local', tripId: 'same', timestamp: 1 }],
    focusSessions: [{ id: '500', timestamp: 1 }] });
  const focusSessions = Array.from({ length: 501 }, (_, i) => ({ id: String(i) }));
  assert.deepEqual(await store.readRestoreImpact({
    trips: [{ id: 'same' }, { id: 'new' }], records: [], focusSessions: [...focusSessions, { id: '500' }],
  }), { revision, tables: {
    trips: { removed: 0, added: 1, shared: 1 },
    records: { removed: 1, added: 0, shared: 0 },
    focusSessions: { removed: 0, added: 500, shared: 1 },
  } });
});

function restorePayload() {
  return {
    trips: [{ id: 'trip', startTs: 1, createdAt: 1 }],
    records: Array.from({ length: 201 }, (_, i) => ({
      id: 'r' + i, tripId: 'trip', timestamp: i, locationName: '站' + i, lat: 0, lng: 1,
    })),
    focusSessions: Array.from({ length: 101 }, (_, i) => ({
      id: 'f' + i, timestamp: i, duration: i, partial: i % 2, note: '记' + i,
    })),
  };
}

test('分批覆盖与单行结果、版本增量一致，第二批失败恢复全部旧数据', options, async t => {
  const payload = restorePayload();
  const legacy = openFixture(t, '', { flags: { batchReplace: false } }).store;
  let writes = 0;
  const { store } = openFixture(t, '', { flags: { batchReplace: true },
    afterWrite: sql => { if (/^INSERT INTO (records|focus_sessions)/.test(sql)) writes++; } });
  await legacy.replaceAllData(payload);
  await store.replaceAllData(payload);
  assert.equal(writes, 5);
  const before = await store.readBackupTables();
  assert.deepEqual({ ...before, revision: await store.getDataRevision() },
    { ...await legacy.readBackupTables(), revision: await legacy.getDataRevision() });
  payload.focusSessions[100].duration = -1;
  await assert.rejects(store.replaceAllData(payload, before.revision), /CHECK/);
  assert.deepEqual(await store.readBackupTables(), before);
});

test('分批合并只刷新新增站点所属行程，重试幂等，外键错误整批回滚', options, async t => {
  const payload = restorePayload();
  const initial = {
    trips: [{ id: 'other', startTs: 42, createdAt: 1, isActive: true }],
    records: [{ id: 'r0', tripId: 'other', timestamp: 42 }],
    focusSessions: [{ id: 'f0', timestamp: 42, duration: 999 }],
  };
  payload.trips.push({ id: 'empty', startTs: 10, createdAt: 1 });
  payload.records[0].tripId = 'empty';
  const legacy = openFixture(t, '', { flags: { batchMerge: false } }).store;
  let batches = 0;
  const { store } = openFixture(t, '', { flags: { batchMerge: true },
    afterRead: sql => { if (sql.endsWith('RETURNING trip_id')) batches++; } });
  for (const repo of [legacy, store]) {
    await repo.replaceAllData(initial);
    await repo.importRecords(payload);
  }
  assert.equal(batches, 3);
  const before = await store.readBackupTables();
  assert.deepEqual({ ...before, revision: await store.getDataRevision() },
    { ...await legacy.readBackupTables(), revision: await legacy.getDataRevision() });
  assert.equal(await store.importRecords(payload, before.revision), before.revision);
  payload.records[0] = { id: 'added', tripId: 'trip', timestamp: 0 };
  payload.records[200] = { id: 'broken', tripId: 'missing', timestamp: 1 };
  await assert.rejects(store.importRecords(payload), /FOREIGN KEY/);
  assert.deepEqual(await store.readBackupTables(), before);
});

test('恢复构建开关独立控制覆盖与合并的写入次数', options, async t => {
  let writes = 0;
  const count = sql => { if (sql.startsWith('INSERT INTO records')) writes++; };
  const { store } = openFixture(t, '', { afterWrite: count, afterRead: count });
  const data = restorePayload();
  await store.replaceAllData(data);
  assert.equal(writes, process.env.EXPO_PUBLIC_RESTORE_REPLACE === '1' ? 3 : 201);
  writes = 0;
  await store.importRecords(data);
  assert.equal(writes, process.env.EXPO_PUBLIC_RESTORE_MERGE === '1' ? 3 : 201);
});

test('四组仓储可独立切换，混合读写、冲突回滚和备份内容与全关一致', options, async t => {
  const now = new Date(2026, 4, 9, 12).getTime();
  t.mock.timers.enable({ apis: ['Date'], now });
  const keys = ['focus', 'travel', 'snapshot', 'backup'];
  let baseline;
  for (let mask = 0; mask < 16; mask++) {
    const flags = Object.fromEntries(keys.map((key, i) => [key, Boolean(mask & (1 << i))]));
    const routes = {};
    const { store } = openFixture(t, '', { flags, routes });
    assert.deepEqual(routes, flags);
    const seed = {
      trips: [{ id: 'trip', startTs: now, createdAt: now, isActive: true }],
      records: [{ id: 'stop', tripId: 'trip', timestamp: now }],
      focusSessions: [],
    };
    const original = await store.replaceAllData(seed);
    const write = store.saveRecord({ id: 'next', timestamp: now + 1, tripId: 'trip' });
    const stale = store.clearAll(original);
    const focus = store.saveFocusSession({ id: 'focus', timestamp: now, duration: 20 });
    await Promise.all([write, assert.rejects(stale, { code: 'CONFLICT' }), focus]);
    await store.updateFocusSession('focus', { goalName: '集中' });
    await store.updateRecord('next', { timestamp: now + 2, locationName: '末站' });
    assert.equal(await store.endTrip('trip'), true);
    const home = await store.readHomeSnapshot(null, now);
    const insights = await store.readInsightsSnapshot(null);
    const { revision, ...data } = await store.readBackupTables();
    assert.equal(revision, await store.getBackupRevision());
    assert.equal(home.revision, insights.revision);
    assert.deepEqual(home.today, data.records);
    assert.deepEqual(insights.focusSessions, data.focusSessions);
    assert.equal(home.focus[0].goalName, '集中');
    assert.equal(home.trips[0].endTs, now + 2);
    const current = { home, insights, data, counts: { ...await store.getDataCounts() } };
    if (!mask) baseline = current;
    assert.deepEqual(current, baseline, JSON.stringify(flags));
  }
});

test('已写入的 V3 库可逐项关闭仓储再重新开启，设备凭据与业务版本连续', options, async t => {
  const flags = { focus: true, travel: true, snapshot: true, backup: true };
  const { store, reload } = openFixture(t, '', { flags });
  await store.replaceAllData(restorePayload());
  let expected = await store.readBackupTables();
  for (const key of Object.keys(flags)) {
    const rolledBack = reload({ [key]: false });
    assert.deepEqual(await rolledBack.readBackupTables(), expected);
    assert.equal((await rolledBack.getDataCounts()).records, 201);
    await rolledBack.updateTripName('trip', key);
    await rolledBack.updateFocusSession('f0', { note: key });
    const updated = await rolledBack.readBackupTables();
    assert.notEqual(updated.revision, expected.revision);
    assert.equal(updated.trips[0].name, key);
    assert.equal(updated.focusSessions[0].note, key);
    expected = updated;
    assert.deepEqual(await reload(flags).readBackupTables(), expected);
  }
});
