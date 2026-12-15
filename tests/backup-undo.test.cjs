const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const format = require('../src/backup/format.js');
const plan = require('../src/backup/plan.js');
const hash = require('../src/backup/hash.js');

function fixture() {
  let goal = { id: 'focus', timestamp: 1, duration: 120, partial: false };
  const files = new Map();
  let replacements = 0;
  let onReplace;
  let countsFail = false;
  let backupWriteFails = false;
  let clearCalls = 0;
  const store = {
    async getDataCounts() {
      if (countsFail) throw new Error('count failed');
      return { records: 0, focus: goal ? 1 : 0, trips: 0 };
    },
    async clearAll() {
      clearCalls++;
      goal = null;
    },
    getTrips: async () => [],
    getRecords: async () => [],
    getFocusSessions: async () => goal ? [goal] : [],
    async replaceAllData(data) {
      replacements++;
      if (onReplace) await onReplace();
      [goal] = data.focusSessions;
    },
  };
  const common = {
    '@react-native-async-storage/async-storage': {
      getItem: async () => null,
      removeItem: async () => {},
    },
    '../storage/store': store,
    './format': format,
    './hash': hash,
    './plan': plan,
    './files': {
      async writeBackupAtomic(name, content) {
        if (backupWriteFails) throw new Error('write failed');
        files.set(name, content);
        return { name, size: content.length };
      },
      listVersions: async () => [],
      readPackage: async (name) => JSON.parse(files.get(name) || 'null'),
      removeBackup: async (name) => { files.delete(name); },
    },
  };
  const backup = loadWithAdapters('src/backup/backup.js', {
    ...common,
    'expo-constants': {},
    './state': { getBackupState: async () => ({}), updateBackupState: async () => {} },
    './cloud': {},
  });
  const restore = loadWithAdapters('src/backup/restore.js', { ...common, './backup': backup });
  return {
    ...backup, ...restore, files,
    setPartial(value) { goal = { ...goal, partial: value }; },
    replacements: () => replacements,
    clearCalls: () => clearCalls,
    rejectCounts() { countsFail = true; },
    rejectBackupWrites() { backupWriteFails = true; },
    interceptReplace(callback) { onReplace = callback; },
  };
}

test('同名安全备份被另一份恢复替换后，旧撤销不会读入错误的专注数据', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 15, 12) });
  const io = fixture();
  const source = format.buildPackage({ focusSessions: [{ id: 'focus', timestamp: 1, duration: 120, partial: false }] });
  const first = await io.restoreFromPackage(source);
  io.setPartial(true);
  const second = await io.restoreFromPackage(source);
  assert.equal(first.safeName, second.safeName);

  assert.deepEqual(await io.undoRestore(first.safeName, first.safeFingerprint), { ok: false, code: 'SAFE_GONE' });
  assert.equal(io.replacements(), 2);
  assert.equal(io.files.has(first.safeName), true);
  assert.deepEqual(await io.undoRestore(second.safeName, second.safeFingerprint), { ok: true });
  assert.equal(io.replacements(), 3);
  assert.equal(io.files.has(second.safeName), false);
});

test('撤销已验证的快照时，同一运行时不能并发落位新的安全备份', async () => {
  const io = fixture();
  const source = format.buildPackage({ focusSessions: [] });
  const restored = await io.restoreFromPackage(source);
  let competing;
  io.interceptReplace(async () => { competing = await io.runBackup({ kind: 'safe' }); });
  assert.deepEqual(await io.undoRestore(restored.safeName, restored.safeFingerprint), { ok: true });
  assert.deepEqual(competing, { status: 'busy' });
  assert.equal((await io.runBackup({ kind: 'safe' })).status, 'done');
});

test('安全快照和恢复写入期间拒绝并行备份', async () => {
  const io = fixture();
  const source = format.buildPackage({ focusSessions: [{ id: 'focus', timestamp: 1, duration: 42 }] });
  let competing;
  io.interceptReplace(async () => { competing = await io.runBackup({ kind: 'safe' }); });

  const result = await io.restoreFromPackage(source);
  assert.equal(result.ok, true);
  assert.deepEqual(competing, { status: 'busy' });
});

test('恢复提交后计数读取失败时仍返回成功和可用的撤销凭据', async () => {
  const io = fixture();
  const source = format.buildPackage({ focusSessions: [{ id: 'new', timestamp: 1, duration: 42 }] });
  io.interceptReplace(() => io.rejectCounts());

  const result = await io.restoreFromPackage(source);
  assert.equal(result.ok, true);
  assert.equal(result.newCounts, null);
  assert.deepEqual(await io.undoRestore(result.safeName, result.safeFingerprint), { ok: true });
});

test('未能写入安全快照时，清空入口拒绝修改业务数据', async () => {
  const io = fixture();
  io.rejectBackupWrites();
  assert.deepEqual(await io.clearWithBackup(), { ok: false, code: 'WRITE_FAIL' });
  assert.equal(io.clearCalls(), 0);
});
