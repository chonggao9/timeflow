const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const format = require('../src/backup/format.js');

const DIR = 'file:///documents/backups/';
const NAME = 'timeflow-20261215-1200-safe-0.json';

function backupFiles({ failMove = false, failTempInfo = false } = {}) {
  const entries = new Map();
  const operations = [];
  const expo = {
    readDirectoryAsync: async () => [],
    documentDirectory: 'file:///documents/',
    EncodingType: { UTF8: 'utf8' },
    async getInfoAsync(uri) {
      operations.push(['stat', uri]);
      if (uri === DIR) return { exists: true };
      if (failTempInfo && uri.endsWith('.tmp')) throw new Error('metadata unavailable');
      return entries.has(uri)
        ? { exists: true, size: Buffer.byteLength(entries.get(uri)) }
        : { exists: false };
    },
    async writeAsStringAsync(uri, value) { entries.set(uri, value); },
    async readAsStringAsync(uri) {
      if (!entries.has(uri)) throw new Error('missing');
      return entries.get(uri);
    },
    async moveAsync({ from, to }) {
      operations.push(['move', from, to]);
      if (failMove) throw new Error('rename failed');
      entries.set(to, entries.get(from));
      entries.delete(from);
    },
    async deleteAsync(uri) {
      operations.push(['delete', uri]);
      entries.delete(uri);
    },
  };
  const api = loadWithAdapters('src/backup/files.js', {
    'expo-file-system': expo,
    './format': format,
  });
  return { api, entries, operations, expo };
}

const oldBackup = JSON.stringify(format.buildPackage({}, {}, { device: '旧设备' }));
const newBackup = JSON.stringify(format.buildPackage({}, {}, { device: '新设备' }));

test('同名备份落位失败时保留可读取的旧文件并清理临时文件', async () => {
  const { api, entries } = backupFiles({ failMove: true });
  entries.set(DIR + NAME, oldBackup);

  await assert.rejects(api.writeBackupAtomic(NAME, newBackup), /rename failed/);
  assert.equal((await api.readPackage(NAME)).device, '旧设备');
  assert.deepEqual([...entries.keys()], [DIR + NAME]);
});

test('校验或元数据失败都发生在替换旧文件之前', async () => {
  for (const [fixture, input, error] of [
    [backupFiles(), '{bad-json}', /backup verify failed/],
    [backupFiles({ failTempInfo: true }), newBackup, /metadata unavailable/],
  ]) {
    fixture.entries.set(DIR + NAME, oldBackup);
    await assert.rejects(fixture.api.writeBackupAtomic(NAME, input), error);
    assert.equal(fixture.entries.get(DIR + NAME), oldBackup);
    assert.equal(fixture.operations.some(([op]) => op === 'move'), false);
    assert.deepEqual([...fixture.entries.keys()], [DIR + NAME]);
  }
});

test('同名备份只用一次改名完成替换，保留返回文件名和大小', async () => {
  const { api, entries, operations } = backupFiles();
  entries.set(DIR + NAME, oldBackup);

  const result = await api.writeBackupAtomic(NAME, newBackup);
  assert.deepEqual(result, { name: NAME, size: Buffer.byteLength(newBackup) });
  assert.equal((await api.readPackage(NAME)).device, '新设备');
  assert.deepEqual([...entries.keys()], [DIR + NAME]);
  assert.deepEqual(operations, [
    ['stat', DIR],
    ['stat', DIR + NAME + '.tmp'],
    ['move', DIR + NAME + '.tmp', DIR + NAME],
  ]);
});

test('100 份备份分批查询，最多同时读取 4 份元数据', async () => {
  const { api, expo } = backupFiles();
  expo.readDirectoryAsync = async () => Array.from({ length: 100 }, (_, i) =>
    NAME.replace('1200', String(1200 + Math.floor(i / 60) * 100 + i % 60)));
  let active = 0, peak = 0;
  expo.getInfoAsync = async () => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    return { exists: true, size: 42 };
  };
  const rows = await api.listVersions();
  assert.equal(rows.length, 100);
  assert.equal(peak, 4);
  assert.ok(rows[0].at > rows[99].at);
});
