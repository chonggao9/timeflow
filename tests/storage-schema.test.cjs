const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const root = process.cwd();
const sqlite = process.getBuiltinModule?.('node:sqlite');
const options = { skip: sqlite ? false : '当前 Node 不提供内置 SQLite' };
const storeSource = fs.readFileSync(path.join(root, 'src/storage/store.js'), 'utf8');
const storeModule = ts.transpileModule(storeSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
}).outputText;

function openFixture(t, sql = '') {
  const db = new sqlite.DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(sql);
  const connection = {
    execAsync: async (statement) => db.exec(statement),
    getAllAsync: async (statement, ...args) => db.prepare(statement).all(...args),
    getFirstAsync: async (statement, ...args) => db.prepare(statement).get(...args),
    runAsync: async (statement, ...args) => db.prepare(statement).run(...args),
    withTransactionAsync: async (fn) => {
      db.exec('BEGIN');
      try {
        await fn();
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
  const adapters = {
    'expo-sqlite': { openDatabaseAsync: async () => connection },
    '@react-native-async-storage/async-storage': {
      getItem: async () => null,
      setItem: async () => {},
    },
    '../utils/dateUtils': require(path.join(root, 'src/utils/dateUtils.js')),
    '../utils/travelRules': require(path.join(root, 'src/utils/travelRules.js')),
    './preferenceKeys': require(path.join(root, 'src/storage/preferenceKeys.js')),
    '../../widget/snapshotStorage': {
      saveWidgetSnapshot: async () => {},
      saveLegacyFocusWeek: async () => {},
    },
  };
  const store = {};
  new Function('exports', 'require', storeModule)(store, (name) => {
    assert.ok(Object.hasOwn(adapters, name), '没有为仓储依赖提供测试适配器 ' + name);
    return adapters[name];
  });
  return { db, store };
}

test('SQLite 空库使用当前结构并初始化本地设备行', options, async (t) => {
  const { db, store } = openFixture(t);
  assert.deepEqual(await store.getRecords(), []);
  assert.deepEqual(await store.getFocusSessions(), []);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM sync_meta').get().count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE name = 'idx_trips_one_active'").get().count, 1);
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
  const records = await store.getRecords();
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
      await store.getRecords();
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
