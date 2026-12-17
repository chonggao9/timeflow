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
  t.after(() => {
    db.close();
    for (const name of readdirSync(directory)) unlinkSync(join(directory, name));
    rmdirSync(directory);
  });
  db.exec(sql);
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
      removeItem: async () => hooks.removeLegacy?.(),
    },
    '../utils/dateUtils': require('../src/utils/dateUtils.js'),
    '../utils/focusRules': require('../src/utils/focusRules.js'),
    '../utils/travelRules': require('../src/utils/travelRules.js'),
    './preferenceKeys': require('../src/storage/preferenceKeys.js'),
    '../../widget/snapshotStorage': {
      saveWidgetSnapshot: async (snapshot) => hooks.saveWidgetSnapshot?.(snapshot),
      saveLegacyFocusWeek: async () => {},
    },
  };
  const store = loadWithAdapters('src/storage/store.js', adapters);
  return { db, store, filename };
}

test('SQLite 空库使用当前结构并初始化本地设备行', options, async (t) => {
  const { db, store } = openFixture(t);
  assert.deepEqual((await store.readBackupTables()).records, []);
  assert.deepEqual(await store.getFocusSessions(), []);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM sync_meta').get().count, 1);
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

test('SQLite V1 混合记录迁移保留行程、专注目标与时长', options, async (t) => {
  const { db, store } = openFixture(t, `
    PRAGMA user_version = 1;
    CREATE TABLE records (
      id TEXT PRIMARY KEY, timestamp INTEGER, location_name TEXT, mode TEXT, duration INTEGER
    );
    INSERT INTO records VALUES ('travel', 1700000000000, '站点', 'walk', NULL);
    INSERT INTO records VALUES ('focus', 1700001000000, '阅读', 'focus', 1500);
  `);
  const { records } = await store.readBackupTables();
  assert.equal(records.length, 1);
  assert.equal(records[0].locationName, '站点');
  assert.ok(records[0].tripId);
  const focus = await store.getFocusSessions();
  assert.equal(focus.length, 1);
  assert.equal(focus[0].goalName, '阅读');
  assert.equal(focus[0].duration, 1500);
  assert.equal(focus[0].partial, 0);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2);
  assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name = 'records_legacy'").get(), undefined);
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
  const focus = await store.getFocusSessions();
  assert.equal(focus.length, 1);
  assert.equal(focus[0].goalName, '练习');
  assert.equal(focus[0].partial, 0);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2);
});

test('SQLite 今日查询与 Widget 投影按本地午夜处理 23 小时和 25 小时的日期', options, async (t) => {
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
      const snapshot = await store.syncWidgetSnapshot();
      assert.deepEqual(snapshot.travel.todayRecords.map((r) => r.id), ['today']);
      assert.equal(snapshot.focus.todayCompletedMinutes, 10);
      assert.deepEqual(snapshot.focus.past6DaysMinutes, [0, 0, 0, 0, 0, 3]);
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
  await store.setCurrentTripId('trip');
  assert.equal((await store.getTrips())[0].isActive, true);
});

test('清空数据和本地同步游标在同一个事务提交', options, async (t) => {
  let failClear = false;
  const { store } = openFixture(t, '', {
    afterWrite(statement) {
      if (failClear && statement.startsWith('UPDATE sync_meta')) {
        throw new Error('injected cursor reset failure');
      }
    },
  });
  await store.importRecords({ trips: [{ id: 'trip', startTs: 10 }] });
  await store.setSyncMeta({ lastSyncAt: 20, syncToken: 'cursor' });
  const before = await store.getSyncMeta();
  failClear = true;
  await assert.rejects(store.clearAll(), /injected cursor reset failure/);
  assert.equal((await store.getDataCounts()).trips, 1);
  assert.deepEqual(await store.getSyncMeta(), before);
  failClear = false;
  await store.clearAll();
  assert.equal((await store.getDataCounts()).trips, 0);
  assert.deepEqual(await store.getSyncMeta(), { ...before, lastSyncAt: null, syncToken: null });
});

test('Widget 打卡与专注统计来自同一个 SQLite 快照', options, async (t) => {
  const now = new Date(2026, 0, 2, 12).getTime();
  let afterToday;
  const { db, store } = openFixture(t, '', {
    afterRead(statement) {
      if (afterToday && statement.includes('FROM records WHERE timestamp >= ? AND timestamp < ?')) {
        const write = afterToday;
        afterToday = null;
        write();
      }
    },
  });
  await store.getDataCounts();
  afterToday = () => {
    db.exec('BEGIN');
    db.prepare('INSERT INTO trips (id, start_ts, created_at) VALUES (?, ?, ?)').run('trip', now, now);
    db.prepare('INSERT INTO records (id, timestamp, mode, trip_id) VALUES (?, ?, ?, ?)').run('record', now, 'walk', 'trip');
    db.prepare('INSERT INTO focus_sessions (id, timestamp, duration) VALUES (?, ?, ?)').run('focus', now, 60);
    db.exec('COMMIT');
  };
  const before = await store.syncWidgetSnapshot(now);
  assert.deepEqual(before.travel, { count: 0, todayRecords: [], recentTimestamps: [] });
  assert.equal(before.focus.todayCompletedMinutes, 0);
  const after = await store.syncWidgetSnapshot(now);
  assert.equal(after.travel.count, 1);
  assert.deepEqual(after.travel.recentTimestamps, [now]);
  assert.equal(after.focus.todayCompletedMinutes, 1);
});

test('旧缓存清理失败时，已提交的替换和清空仍更新页面指纹', options, async (t) => {
  const { store } = openFixture(t, '', {
    async removeLegacy() {
      throw new Error('injected legacy cleanup failure');
    },
  });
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

test('并发 Widget 刷新按次序发布，旧快照不会在最后落盘', options, async (t) => {
  const now = new Date(2026, 0, 2, 12).getTime();
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const published = [];
  const { db, store } = openFixture(t, '', {
    async saveWidgetSnapshot(snapshot) {
      if (snapshot.focus.todayCompletedMinutes === 0) {
        started.resolve();
        await release.promise;
      }
      published.push(snapshot.focus.todayCompletedMinutes);
    },
  });
  const first = store.syncWidgetSnapshot(now);
  await started.promise;
  db.prepare('INSERT INTO focus_sessions (id, timestamp, duration) VALUES (?, ?, ?)').run('focus', now, 60);
  const second = store.syncWidgetSnapshot(now);
  await new Promise(setImmediate);
  release.resolve();
  await Promise.all([first, second]);
  assert.deepEqual(published, [0, 1]);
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
  assert.deepEqual(first.history.records.map((row) => row.id), ['today', 'tomorrow']);
  assert.equal(first.focus[0].duration, 60);
  assert.equal(first.history.focusSessions[0].duration, 60);

  const second = await store.readHomeSnapshot(first.revision, now);
  assert.notEqual(second.revision, first.revision);
  assert.equal(second.focus[0].duration, 120);
  assert.equal(second.history.focusSessions[0].duration, 120);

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
  assert.deepEqual((await store.getTrips()).map((trip) => trip.id), ['old-trip']);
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

test('个人页签到只读取出行时间，累计超过 Widget 的 60 天范围', options, async (t) => {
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
  assert.deepEqual(reads, ['SELECT timestamp FROM records WHERE timestamp < ?']);
  add.run('today', now, 'walk', 'trip');
  assert.equal(await store.getCheckInStreak(now), 66);
});

test('洞察任务重命名使用实际分组并在失败时回滚整组', options, async (t) => {
  const { computeFocusMetrics } = require('../src/utils/analytics.js');
  let updated = 0;
  let fail = true;
  const { store } = openFixture(t, '', {
    afterWrite(statement) {
      if (fail && statement.startsWith('UPDATE focus_sessions SET goal_name') && ++updated === 2) {
        throw new Error('injected goal rename failure');
      }
    },
  });
  const timestamp = Date.now();
  await store.importRecords({
    focusSessions: [
      { id: 'first', timestamp, goalName: ' 阅读 ', duration: 120, category: 'study' },
      { id: 'second', timestamp, goalName: '阅读', duration: 60, category: 'study' },
      { id: 'other', timestamp, goalName: '复习', duration: 60, category: 'study' },
      { id: 'unnamed', timestamp, goalName: null, duration: 60, category: 'study' },
    ],
  });
  const initial = await store.readInsightsSnapshot(null);
  const { name } = computeFocusMetrics(initial.focusSessions).categories[0].topTasks[0];
  assert.equal(name, '阅读');
  await assert.rejects(store.renameFocusTask(name, '写作'), /injected goal rename failure/);
  assert.equal(await store.readInsightsSnapshot(initial.revision), null);
  fail = false;
  await store.renameFocusTask(name, '写作');
  const changed = await store.readInsightsSnapshot(initial.revision);
  const byId = Object.fromEntries(changed.focusSessions.map((session) => [session.id, session.goalName]));
  assert.deepEqual(byId, { first: '写作', second: '写作', other: '复习', unnamed: null });
});

test('结束行程只修改操作指向且仍活跃的记录', options, async (t) => {
  const now = new Date(2026, 0, 2, 12).getTime();
  t.mock.timers.enable({ apis: ['Date'], now });
  const { store } = openFixture(t);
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

  await store.setCurrentTripId('newer');
  const revision = await store.getDataRevision();
  assert.equal(await store.endTrip('active'), false);
  assert.equal(await store.getDataRevision(), revision);
  assert.equal(await store.getCurrentTripId(), 'newer');

  assert.equal(await store.endTrip('newer'), true);
  assert.equal(await store.getCurrentTripId(), null);
  assert.equal((await store.getTripById('newer')).endTs, now - 10_000);
  assert.equal((await store.getTripById('active')).endTs, null);
});

test('旧坐标不换算，新增定位可备份恢复，迟到的地址不能覆盖用户修改', options, async t => {
  const { store } = openFixture(t, `
    PRAGMA user_version = 2;
    CREATE TABLE records (id TEXT PRIMARY KEY, timestamp INTEGER, location_name TEXT,
      lat REAL, lng REAL, mode TEXT, trip_id TEXT);
    INSERT INTO records VALUES ('old', 100, 'old', 25.11, 121.22, 'walk', 'trip');
  `);
  const old = await store.getRecordById('old');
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
  const active = await store.getTripById(tripId);
  assert.deepEqual([active.startTs, active.endTs], [noon - 60000, null]);
  await store.saveRecord({ id: 'c', timestamp: noon + 120000 }, { endTripId: tripId });
  await store.updateRecord('b', { timestamp: noon + 180000 });
  const closed = await store.getTripById(tripId);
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
  assert.equal((await store.getTripById(tripId)).endTs, null);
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
  const rows = await store.getFocusSessions();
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
