const { mkdtempSync, readdirSync, rmdirSync, unlinkSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const { loadWithAdapters } = require('./load-with-adapters.cjs');

const sqlite = process.getBuiltinModule?.('node:sqlite');

function openFixture(t, sql = '', hooks = {}) {
  const directory = hooks.directory || mkdtempSync(join(tmpdir(), 'timeflow-sqlite-'));
  const filename = join(directory, 'timeflow.db');
  const db = new sqlite.DatabaseSync(filename);
  let current = db;
  t.after(() => {
    current.close();
    if (hooks.directory) return;
    for (const name of readdirSync(directory)) unlinkSync(join(directory, name));
    rmdirSync(directory);
  });
  db.exec(sql);
  if (!hooks.directory && db.prepare('PRAGMA user_version').get().user_version === 2) {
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
    execAsync: async statement => {
      handle.exec(statement);
      hooks.afterExec?.(statement, handle);
    },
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
    '../utils/travelRules': require('../../src/utils/travelRules.js'),
    './repositoryFlags': { ...require('../../src/storage/repositoryFlags.js'), ...hooks.flags },
    './planQueries': require('../../src/storage/planQueries.js'),
    './focusRepository': require('../../src/storage/focusRepository.js'),
    './snapshotRepository': require('../../src/storage/snapshotRepository.js'),
    './routeRepository': require('../../src/storage/routeRepository.js'),
    './backupRepository': require('../../src/storage/backupRepository.js'),
    './legacyRepositories': require('../../src/storage/legacyRepositories.js'),
    './travelRepository': require('../../src/storage/travelRepository.js'),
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

module.exports = { openFixture };
