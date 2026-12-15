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
    '../../widget/snapshotStorage': {},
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
