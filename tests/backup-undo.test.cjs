const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const format = require('../src/backup/format.js');
const plan = require('../src/backup/plan.js');
const hash = require('../src/backup/hash.js');

function fixture() {
  let goal = { id: 'focus', timestamp: 1, duration: 120, partial: false };
  const files = new Map();
  let state = {};
  let onUpload;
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
    readBackupTables: async () => ({ trips: [], records: [], focusSessions: goal ? [goal] : [] }),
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
      listVersions: async () => [...files.keys()].map(format.parseBackupFilename),
      readPackage: async (name) => JSON.parse(files.get(name) || 'null'),
      removeBackup: async (name) => { files.delete(name); },
    },
  };
  const backup = loadWithAdapters('src/backup/backup.js', {
    ...common,
    'expo-constants': {},
    './state': {
      getBackupState: async () => state,
      updateBackupState: async fn => { state = fn(state); },
    },
    './cloud': { uploadBackup: async () => onUpload?.() },
  });
  const restore = loadWithAdapters('src/backup/restore.js', { ...common, './backup': backup });
  return {
    ...backup, ...restore, files,
    configure(patch) { state = { ...state, ...patch }; },
    interceptUpload(callback) { onUpload = callback; },
    setPartial(value) { goal = { ...goal, partial: value }; },
    replacements: () => replacements,
    clearCalls: () => clearCalls,
    rejectCounts() { countsFail = true; },
    rejectBackupWrites() { backupWriteFails = true; },
    interceptReplace(callback) { onReplace = callback; },
  };
}

test('同一毫秒连续恢复保留独立安全副本，旧名和新名均可撤销', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 15, 12) });
  const io = fixture();
  const source = format.buildPackage({ focusSessions: [{ id: 'focus', timestamp: 1, duration: 120, partial: false }] });
  const first = await io.restoreFromPackage(source);
  io.setPartial(true);
  const second = await io.restoreFromPackage(source);
  assert.equal(first.safeName, 'timeflow-20261215-1200-safe-0.json');
  assert.notEqual(first.safeName, second.safeName);
  const versions = [...io.files.keys()].map(format.parseBackupFilename);
  assert.ok(versions[1].at > versions[0].at);
  assert.equal(versions[1].records, 0);
  assert.deepEqual(plan.planCloudPrune([versions[1], versions[0],
    { name: 'later', at: versions[1].at + 1 }, { name: 'last', at: versions[1].at + 2 }]), [first.safeName]);

  assert.deepEqual(await io.undoRestore(second.safeName, second.safeFingerprint), { ok: true });
  assert.equal(io.files.has(second.safeName), false);
  assert.deepEqual(await io.undoRestore(first.safeName, first.safeFingerprint), { ok: true });
  assert.equal(io.replacements(), 4);
});

test('安全副本序号不回填空缺，其他备份类型不接受序号', () => {
  const base = 'timeflow-20261215-1200-safe-0.json';
  const versions = [base, 'timeflow-20261215-1200-safe-0-2.json'].map(format.parseBackupFilename);
  assert.equal(format.nextSafeFilename(base, versions), 'timeflow-20261215-1200-safe-0-3.json');
  assert.equal(format.parseBackupFilename('timeflow-20261215-1200-auto-0-2.json'), null);
  assert.equal(format.parseBackupFilename('timeflow-20261215-1200-manual-0-2.json'), null);
});

test('安全副本被外部替换后，旧撤销不会读入错误的专注数据', async () => {
  const io = fixture();
  const source = format.buildPackage({ focusSessions: [] });
  const first = await io.restoreFromPackage(source);
  io.files.set(first.safeName, JSON.stringify(source));
  assert.deepEqual(await io.undoRestore(first.safeName, first.safeFingerprint), { ok: false, code: 'SAFE_GONE' });
  assert.equal(io.replacements(), 1);
  assert.equal(io.files.has(first.safeName), true);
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

test('备份状态验证实际文件和当前内容，等量编辑、删除、缺文件不能报最新', async () => {
  const f = fixture();
  assert.equal((await f.readBackupOverview()).local, 'empty');
  await f.runBackup();
  assert.equal((await f.readBackupOverview()).local, 'current');
  f.setPartial(true);
  assert.equal((await f.readBackupOverview()).local, 'changed');
  f.setPartial(false);
  f.configure({ savedToFileAt: Date.now(), lastName: null });
  assert.equal((await f.readBackupOverview()).local, 'current');
  f.files.clear();
  assert.equal((await f.readBackupOverview()).local, 'empty');
  assert.equal((await f.runBackup()).status, 'done');
  await f.clearWithBackup();
  assert.equal((await f.readBackupOverview()).local, 'changed');
});

test('上传失败允许原样重试，上传期间编辑不能被报为最新', async () => {
  const f = fixture();
  f.configure({ cloudEnabled: true });
  f.interceptUpload(() => { throw new Error('offline'); });
  assert.equal((await f.runBackup()).cloud, 'fail');
  assert.equal((await f.readBackupOverview()).cloud, 'failed');
  f.interceptUpload(() => f.setPartial(true));
  assert.equal((await f.runBackup()).cloud, 'ok');
  const result = await f.readBackupOverview();
  assert.equal(result.local, 'changed');
  assert.equal(result.cloud, 'pending');
  f.setPartial(false);
  assert.equal((await f.readBackupOverview()).cloud, 'current');
  assert.equal((await f.runBackup()).status, 'skipped');
});

test('同名包内容更换、旧文件缺少证据或更改云端目标时不显示最新', async () => {
  const f = fixture();
  const first = await f.runBackup();
  const pkg = JSON.parse(f.files.get(first.name));
  pkg.data.focusSessions[0].duration++;
  f.files.set(first.name, JSON.stringify(pkg));
  assert.equal((await f.readBackupOverview()).local, 'unknown');
  f.configure({ lastHash: null, savedToFileAt: Date.now() });
  assert.equal((await f.readBackupOverview()).local, 'unknown');
  f.configure({ cloudEnabled: true, cloudRevision: 1 });
  f.interceptUpload(() => f.configure({ cloudRevision: 2 }));
  await f.runBackup();
  assert.equal((await f.readBackupOverview()).cloud, 'pending');
});
