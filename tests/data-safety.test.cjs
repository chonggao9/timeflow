const assert = require('node:assert/strict');
const test = require('node:test');
const { openFixture } = require('./fixtures/sqlite.cjs');
const { DatabaseSync } = require('node:sqlite');
const { diskBackup } = require('./fixtures/disk-backup.cjs');
const { validatePackage, makeBackupFilename, buildPackage } = require('../src/backup/format.js');

function checkIntegrity(db, version) {
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, version);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
}

function seedV2(db) {
  db.exec(`
    INSERT INTO trips VALUES ('trip', 1, 99, '上班', 0, 1);
    INSERT INTO records VALUES ('stop', 10, '车站', 25.1, 121.2, 'android-wgs84', 'walk', 'trip');
    INSERT INTO focus_sessions VALUES ('focus', 20, '阅读', 300, 'study', '备注', 1);
  `);
}

test('D1 早期和完整 V2 升级后逐字段核对，重启不重复迁移', async t => {
  for (const early of [true, false]) {
    const { db, store, reload, filename } = openFixture(t, 'PRAGMA user_version=2');
    seedV2(db);
    if (early) db.exec(`
      DROP TRIGGER records_revision_insert;
      DROP TABLE data_revision;
      ALTER TABLE records DROP COLUMN location_source;
      ALTER TABLE focus_sessions DROP COLUMN partial;
    `);
    const data = await store.readBackupTables();
    checkIntegrity(db, 3);
    assert.deepEqual({ ...db.prepare('SELECT * FROM trips').get() },
      { id: 'trip', start_ts: 10, end_ts: 10, name: '上班', is_active: 0, created_at: 1 });
    assert.deepEqual({ ...db.prepare('SELECT * FROM records').get() },
      { id: 'stop', timestamp: 10, location_name: '车站', lat: 25.1, lng: 121.2,
        location_source: early ? null : 'android-wgs84', mode: 'walk', trip_id: 'trip' });
    assert.deepEqual({ ...db.prepare('SELECT * FROM focus_sessions').get() },
      { id: 'focus', timestamp: 20, goal_name: '阅读', duration: 300, category: 'study', note: '备注', partial: early ? 0 : 1 });
    assert.equal(db.prepare('SELECT device_id FROM database_meta').get().device_id, 'device-v2');
    assert.ok(db.prepare('SELECT version FROM data_revision').get().version > (early ? 0 : 43));
    for (let i = 0; i < 2; i++) {
      assert.deepEqual(await reload({}).readBackupTables(), data);
      const reader = new DatabaseSync(filename, { readOnly: true });
      try { checkIntegrity(reader, 3); } finally { reader.close(); }
    }
  }
});

test('D2 迁移遇到 SQLITE_FULL 后 V2 完整，解除页数限制可重试', async t => {
  const { db, store } = openFixture(t, 'PRAGMA user_version=2');
  seedV2(db);
  const pages = db.prepare('PRAGMA page_count').get().page_count;
  db.exec('PRAGMA max_page_count=' + pages);
  await assert.rejects(store.getDataCounts(), error => error.errcode === 13);
  checkIntegrity(db, 2);
  assert.equal(db.prepare('SELECT device_id FROM sync_meta').get().device_id, 'device-v2');
  assert.equal(db.prepare('SELECT version FROM data_revision').get().version, 43);
  assert.equal(db.prepare('SELECT start_ts FROM trips').get().start_ts, 1);
  assert.equal(db.prepare('SELECT location_name FROM records').get().location_name, '车站');
  assert.equal(db.prepare('SELECT duration FROM focus_sessions').get().duration, 300);
  db.exec('PRAGMA max_page_count=100000');
  assert.equal((await store.getDataCounts()).records, 1);
  checkIntegrity(db, 3);
});

test('D2 未知版本拒绝打开，不覆盖原表', async t => {
  const { db, store } = openFixture(t, "PRAGMA user_version=99; CREATE TABLE records(id TEXT); INSERT INTO records VALUES ('keep')");
  await assert.rejects(store.getDataCounts(), /Unsupported database version/);
  checkIntegrity(db, 99);
  assert.equal(db.prepare('SELECT id FROM records').get().id, 'keep');
});

test('D3 独立连接持锁到超时，释放后重试只写一次', async t => {
  const { db, store, filename } = openFixture(t);
  const before = await store.getBackupRevision();
  const lock = new DatabaseSync(filename);
  const row = { id: 'once', timestamp: Date.now() };
  try {
    lock.exec('BEGIN IMMEDIATE');
    const start = performance.now();
    await assert.rejects(store.saveRecord(row), error => error.errcode === 5);
    const elapsed = performance.now() - start;
    t.diagnostic('SQLITE_BUSY after ' + Math.round(elapsed) + ' ms');
    assert.ok(elapsed >= 2800);
  } finally { lock.close(); }
  assert.equal(await store.getBackupRevision(), before);
  assert.equal((await store.getDataCounts()).records, 0);
  await store.saveRecord(row);
  assert.equal((await store.getDataCounts()).records, 1);
  checkIntegrity(db, 3);
});

test('D2 子进程完成表重建但提交前退出，重新打开后仍为完整 V2', async t => {
  const { db, filename, reload } = openFixture(t, 'PRAGMA user_version=2');
  seedV2(db);
  const child = require('node:child_process').spawnSync(process.execPath, ['-e', `
    const { openFixture } = require(process.argv[1]);
    const { store } = openFixture({ after() {} }, '', {
      directory: process.argv[2],
      afterExec(sql, handle) {
        if (sql.includes('DROP TABLE sync_meta') && handle.isTransaction &&
            handle.prepare('SELECT device_id FROM database_meta').get().device_id === 'device-v2')
          process.exit(73);
      },
    });
    store.getDataCounts().catch(() => process.exit(1));
  `, require.resolve('./fixtures/sqlite.cjs'), require('node:path').dirname(filename)], { timeout: 20000 });
  assert.equal(child.status, 73, child.stderr?.toString());
  checkIntegrity(db, 2);
  assert.equal(db.prepare('SELECT device_id FROM sync_meta').get().device_id, 'device-v2');
  assert.equal(db.prepare('SELECT version FROM data_revision').get().version, 43);
  const data = await reload({}).readBackupTables();
  assert.deepEqual([data.records[0].id, data.trips[0].id, data.focusSessions[0].id], ['stop', 'trip', 'focus']);
});

// 由历史提交 0c70085 的 buildPackage 生成，输入仅为合成数据。
const historical = require('./fixtures/timeflow-0c70085.json');

test('B1/B2/B4 历史文件经真实 SQLite 与文件系统往返、重复合并、撤销及清空后找回', async t => {
  const source = openFixture(t);
  const a = diskBackup(t, source.store);
  assert.equal(validatePackage(historical).ok, true);
  const first = await a.restoreFromPackage(historical, 'replace', await a.previewRestore(historical));
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal(a.prefs.get('timeflow_profile'), historical.data.prefs.timeflow_profile);
  assert.equal(a.prefs.get('timeflow_skin'), 'test');
  const saved = await a.runBackup({ force: true });
  assert.equal(saved.status, 'done');
  const dest = openFixture(t);
  const b = diskBackup(t, dest.store);
  const copy = await b.readPackageFromUri(a.dir + '/backups/' + saved.name);
  assert.ok(copy);
  const before = await source.store.readBackupTables();
  const rows = ({ trips, records, focusSessions }) => structuredClone({ trips, records, focusSessions });
  assert.deepEqual(rows(copy.data), rows(before));
  b.prefs.set('timeflow_skin', 'local');
  await dest.store.saveFocusSession({ id: 'focus', timestamp: 200, duration: 600, goalName: '本机' });
  const original = await dest.store.readBackupTables();
  for (const expected of [2, 0]) {
    const preview = await b.previewRestore(copy);
    assert.equal(preview.mergeAdded, expected);
    assert.equal((await b.restoreFromPackage(copy, 'merge', preview)).ok, true);
    assert.equal(b.prefs.get('timeflow_skin'), 'local');
    assert.deepEqual((await dest.store.readBackupTables()).focusSessions, original.focusSessions);
  }
  const merged = await dest.store.readBackupTables();
  const replaced = await b.restoreFromPackage(copy, 'replace', await b.previewRestore(copy));
  assert.equal(replaced.ok, true);
  assert.deepEqual(rows(await dest.store.readBackupTables()), rows(before));
  assert.equal((await b.undoRestore(replaced.safeName, replaced.safeFingerprint)).ok, true);
  assert.deepEqual(rows(await dest.store.readBackupTables()), rows(merged));
  assert.equal(b.prefs.get('timeflow_skin'), 'local');
  const prior = new Set((await b.listVersions()).map(v => v.name));
  assert.equal((await b.clearWithBackup(await dest.store.getBackupRevision())).ok, true);
  assert.deepEqual(rows(await dest.store.readBackupTables()), { records: [], trips: [], focusSessions: [] });
  const safe = (await b.listVersions()).find(v => v.kind === 'safe' && !prior.has(v.name));
  assert.ok(safe);
  const doc = await b.readPackage(safe.name);
  assert.equal((await b.restoreFromPackage(doc, 'replace', await b.previewRestore(doc), safe.name)).ok, true);
  assert.deepEqual(rows(await dest.reload({}).readBackupTables()), rows(merged));
  checkIntegrity(source.db, 3);
});

test('B3 真实临时文件无法改名时，恢复和清空均不得改写 SQLite', async t => {
  const { store } = openFixture(t);
  const a = diskBackup(t, store);
  await store.saveFocusSession({ id: 'local', timestamp: 200, duration: 120 });
  const original = await store.readBackupTables();
  a.disk.moveAsync = async () => { throw new Error('no space'); };
  const failure = { ok: false, code: 'NO_SPACE' };
  assert.deepEqual(await a.restoreFromPackage(historical, 'replace', await a.previewRestore(historical)), failure);
  assert.deepEqual(await a.clearWithBackup(original.revision), failure);
  assert.deepEqual(await store.readBackupTables(), original);
  assert.deepEqual(await a.disk.readDirectoryAsync(a.dir + '/backups'), []);
});

test('B3 偏好写入失败后重启，三表已提交且安全文件仍可读回', async t => {
  const { store, reload } = openFixture(t);
  const backup = diskBackup(t, store);
  await store.saveFocusSession({ id: 'local', timestamp: 42, duration: 120 });
  backup.prefs.set = () => { throw new Error('storage unavailable'); };
  const result = await backup.restoreFromPackage(historical, 'replace', await backup.previewRestore(historical));
  assert.equal(result.committed, true);
  assert.equal(result.code, 'PREF_FAIL');
  const reopened = reload({});
  const current = await reopened.readBackupTables();
  assert.deepEqual([current.trips[0].id, current.records[0].id, current.focusSessions[0].id], ['trip', 'stop', 'focus']);
  const safe = await backup.readPackage(result.safeName);
  assert.equal(safe.data.focusSessions[0].id, 'local');
  assert.equal(safe.data.focusSessions[0].duration, 120);
});

test('B4 轮转真实文件后保留最近自动副本、打卡最多版本、手动和安全副本', async t => {
  const { store } = openFixture(t);
  const a = diskBackup(t, store);
  const empty = JSON.stringify(buildPackage({}, {}));
  const protectedNames = [];
  for (const kind of ['manual', 'safe', 'auto']) {
    const automatic = kind === 'auto';
    const name = makeBackupFilename(kind, new Date(2018, 0, 1), automatic ? 1 : 0);
    await a.writeBackupAtomic(name, automatic ? JSON.stringify(historical) : empty);
    protectedNames.push(name);
  }
  for (let i = 2; i <= 10; i++) {
    await a.writeBackupAtomic(makeBackupFilename('auto', new Date(2018, 0, i), 0), empty);
  }
  const saved = await a.runBackup({ kind: 'auto', force: true });
  assert.equal(saved.status, 'done');
  const versions = await a.listVersions();
  assert.equal(versions.filter(v => v.kind === 'auto').length, 7);
  for (const name of [...protectedNames, saved.name]) assert.ok(await a.readPackage(name), name);
});
