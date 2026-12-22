// 单进程单场景，便于对比 RSS。仅操作临时库和合成文件。
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { join } = require('node:path');
const { sample, checkRows } = require('./fixtures/large-data.cjs');
const { openFixture } = require('./fixtures/sqlite.cjs');
const { diskBackup } = require('./fixtures/disk-backup.cjs');
const { buildPackage } = require('../src/backup/format.js');

async function run(mode, n, incoming) {
  assert.ok(['merge', 'replace'].includes(mode));
  for (const count of [n, incoming]) assert.ok([0, 1000, 10000, 50000, 100000].includes(count));
  const cleanup = [];
  const t = { after: fn => cleanup.push(fn) };
  const result = { mode, n, incoming };
  async function timed(key, fn) {
    const start = performance.now();
    const value = await fn();
    result[key] = Math.round(performance.now() - start);
    return value;
  }
  try {
    const { db, store } = openFixture(t);
    const io = diskBackup(t, store);
    const file = join(io.dir, 'source.json');
    await fs.writeFile(file, JSON.stringify(buildPackage(sample(incoming), {})));
    t.after(() => fs.unlink(file));
    await store.replaceAllData(sample(n));
    result.startKiB = Math.round(process.memoryUsage.rss() / 1024);
    let pkg = await timed('read', () => io.readPackageFromUri(file));
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      result.maxGap = Math.max(result.maxGap || 0, Math.round(now - last));
      last = now;
    };
    const timer = setInterval(tick, 5);
    let preview;
    try {
      preview = await timed('preview', () => io.previewRestore(pkg));
      tick();
    } finally {
      clearInterval(timer);
    }
    assert.equal(preview.mergeAdded, Math.max(incoming - n, 0) * 1.3);
    assert.equal(preview.replaceOverwritten, Math.max(n - incoming, 0) * 1.3);
    const restored = await timed('restore', () => io.restoreFromPackage(pkg, mode, preview));
    assert.equal(restored.ok, true, restored.code);
    const total = mode === 'merge' ? Math.max(n, incoming) : incoming;
    assert.deepEqual({ ...restored.newCounts }, { records: total, trips: total / 10, focus: total / 5 });
    pkg = preview = null;
    await timed('overview', () => io.readBackupOverview());
    if (mode === 'replace') {
      const undo = await timed('undo', () => io.undoRestore(restored.safeName, restored.safeFingerprint));
      assert.equal(undo.ok, true, undo.code);
      await timed('refresh', () => io.readBackupOverview());
      assert.deepEqual({ ...await store.getDataCounts() }, { records: n, trips: n / 10, focus: n / 5 });
    }
    result.peakKiB = process.resourceUsage().maxRSS;
    await timed('home', () => store.readHomeSnapshot(null, 1760000000000));
    await timed('history', () => store.getFocusHistory());
    await timed('insights', () => store.readInsightsSnapshot(null));
    checkRows(await store.readBackupTables(), sample(mode === 'merge' ? total : n));
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
    console.log(JSON.stringify(result));
  } finally {
    for (const fn of cleanup.reverse()) await fn();
  }
}

run(process.argv[2], Number(process.argv[3]), Number(process.argv[4]))
  .catch(error => { console.error(error); process.exitCode = 1; });
