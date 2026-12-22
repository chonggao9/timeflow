// 手动运行，单进程只测一档。耗时与内存不能直接作为 Android 放行依据。
const assert = require('node:assert/strict');
const { openFixture } = require('./fixtures/sqlite.cjs');
const { diskBackup } = require('./fixtures/disk-backup.cjs');
const { sample, checkRows } = require('./fixtures/large-data.cjs');

async function measure(n) {
  assert.ok([0, 1000, 10000, 50000, 100000].includes(n), '指定记录数 0、1000、10000、50000 或 100000');
  const cleanup = [];
  const t = { after: fn => cleanup.push(fn) };
  const results = {};
  async function timed(name, fn) {
    const start = performance.now();
    const result = await fn();
    (results[name] ??= []).push(performance.now() - start);
    return result;
  }
  try {
    const { db, store } = openFixture(t);
    const backup = diskBackup(t, store);
    const input = sample(n);
    await store.replaceAllData(input);
    let size;
    for (let i = 0; i <= 30; i++) {
      await timed('home', () => store.readHomeSnapshot(null, 1700000000000 + n * 600000));
      await timed('history', () => store.getFocusHistory());
      const saved = await timed('manual', () => backup.runBackup({ force: true }));
      assert.equal(saved.status, 'done');
      size = saved.size;
      const pkg = await timed('read', () => backup.readPackage(saved.name));
      assert.equal(pkg.counts.records, n);
      const preview = await timed('preview', () => backup.previewRestore(pkg));
      assert.equal(preview.mergeAdded, 0);
      const revision = await timed('repeatMerge', () => store.importRecords(pkg.data, preview.revision));
      assert.equal(revision, preview.revision);
      await timed('replace', () => store.replaceAllData(pkg.data, revision));
    }
    const rows = await store.readBackupTables();
    checkRows(rows, input);
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
    for (const [key, samples] of Object.entries(results)) {
      const x = samples.slice(1).sort((a, b) => a - b);
      results[key] = [(x[14] + x[15]) / 2, x[28], x[29]].map(value => Number(value.toFixed(2)));
    }
    console.log(JSON.stringify({ n, size, maxRSS: process.resourceUsage().maxRSS, ...results }));
  } finally {
    for (const fn of cleanup.reverse()) await fn();
  }
}

measure(Number(process.argv[2])).catch(error => { console.error(error); process.exitCode = 1; });
