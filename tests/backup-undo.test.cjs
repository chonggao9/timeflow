const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const format = require('../src/backup/format.js');
const plan = require('../src/backup/plan.js');
const hash = require('../src/backup/hash.js');

function fixture(hooks = {}) {
  let revision = 0;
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
    getBackupRevision: async () => String(revision),
    readBackupIds: async () => ({ revision: String(revision), trips: [], records: [], focusSessions: goal ? [goal] : [] }),
    readRestoreImpact: async () => {
      const empty = { removed: 0, added: 0, shared: 0 };
      return { revision: String(revision), tables: { trips: empty, records: empty,
        focusSessions: { ...empty, removed: goal ? 1 : 0 } } };
    },
    async getDataCounts() {
      if (countsFail) throw new Error('count failed');
      return { records: 0, focus: goal ? 1 : 0, trips: 0 };
    },
    async clearAll() {
      clearCalls++;
      revision++;
      goal = null;
    },
    async readBackupTables() {
      hooks.onRead?.();
      return { revision: String(revision), trips: [], records: [], focusSessions: goal ? [goal] : [] };
    },
    async replaceAllData(data, expected) {
      if (expected !== String(revision)) throw Object.assign(new Error(), { code: 'CONFLICT' });
      replacements++;
      if (onReplace) await onReplace();
      [goal] = data.focusSessions;
      return String(++revision);
    },
  };
  const common = {
    '@react-native-async-storage/async-storage': {
      multiGet: async keys => keys.map(key => [key, hooks.getPref?.(key) ?? null]),
      setItem: async (key, value) => hooks.setPref?.(key, value),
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
        hooks.onWrite?.();
        return { name, size: content.length };
      },
      listVersions: async () => [...files.keys()].map(format.parseBackupFilename),
      readPackage: async (name) => JSON.parse(files.get(name) || 'null'),
      removeBackup: async (name) => { hooks.onDelete?.(); files.delete(name); },
    },
  };
  const backup = loadWithAdapters('src/backup/backup.js', {
    ...common,
    'expo-constants': {},
    './state': {
      getBackupState: async () => state,
      updateBackupState: async fn => { hooks.onState?.(); state = fn(state); },
    },
    './cloud': { uploadBackup: async () => onUpload?.() },
  });
  const restore = loadWithAdapters('src/backup/restore.js', { ...common, './backup': backup });
  return {
    ...backup, ...restore, files, state: () => state,
    configure(patch) { state = { ...state, ...patch }; },
    interceptUpload(callback) { onUpload = callback; },
    setPartial(value) { revision++; goal = { ...goal, partial: value }; },
    replacements: () => replacements,
    clearCalls: () => clearCalls,
    rejectCounts() { countsFail = true; },
    rejectBackupWrites() { backupWriteFails = true; },
    interceptReplace(callback) { onReplace = callback; },
  };
}

test('撤销后重新核验此前的本机版本，保留设置且不误报同名替换或丢失的文件', async () => {
  for (const change of ['none', 'replace', 'remove']) {
    const io = fixture();
    const manual = await io.runBackup();
    const restored = await io.restoreFromPackage(format.buildPackage({}));
    io.configure({ autoEnabled: false, cloudRevision: 9 });
    if (change === 'replace') io.files.set(manual.name, JSON.stringify(format.buildPackage({})));
    if (change === 'remove') io.files.delete(manual.name);
    assert.deepEqual(await io.undoRestore(restored.safeName, restored.safeFingerprint), { ok: true });
    assert.equal(io.state().autoEnabled, false);
    assert.equal(io.state().cloudRevision, 9);
    assert.equal(io.state().lastName, manual.name);
    assert.equal((await io.readBackupOverview()).local,
      change === 'none' ? 'current' : change === 'replace' ? 'unknown' : 'empty');
  }
});

test('撤销不覆盖恢复后另行创建的版本', async () => {
  const io = fixture();
  const restored = await io.restoreFromPackage(format.buildPackage({}));
  const later = await io.runBackup({ force: true });
  assert.equal((await io.undoRestore(restored.safeName, restored.safeFingerprint)).ok, true);
  assert.equal(io.state().lastName, later.name);
  assert.equal((await io.readBackupOverview()).local, 'changed');
});

test('预览后同条数的包内容或同名文件变化均拒绝恢复', async () => {
  for (const file of [true, false]) {
    const io = fixture();
    const pkg = format.buildPackage({});
    const preview = await io.previewRestore(pkg);
    const name = 'timeflow-20261215-1200-manual-0.json';
    if (file) io.files.set(name, JSON.stringify({ ...pkg, device: 'other' }));
    else pkg.device = 'other';
    const result = await io.restoreFromPackage(pkg, 'replace', preview, file ? name : undefined);
    assert.equal(result.code, file ? 'SAFE_GONE' : 'CONFLICT');
    assert.equal(io.replacements(), 0);
  }
});

test('同一毫秒连续恢复保留独立安全副本，旧撤销不覆盖中间修改', async (t) => {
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
  assert.deepEqual(await io.undoRestore(first.safeName, first.safeFingerprint), { ok: false, code: 'CONFLICT' });
  assert.equal(io.files.has(first.safeName), true);
  assert.equal(io.replacements(), 3);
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
  assert.equal((await f.readBackupOverview()).local, 'unknown');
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
  const first = await f.runBackup();
  await first.upload;
  assert.equal((await f.readBackupOverview()).cloud, 'failed');
  f.interceptUpload(() => f.setPartial(true));
  const retry = await f.runBackup();
  await retry.upload;
  assert.equal(retry.status, 'retry');
  assert.equal(f.files.size, 1);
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

test('本机先返回，上传尚未完成仍允许恢复，撤销不能覆盖新编辑', async () => {
  const f = fixture();
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  f.configure({ cloudEnabled: true });
  f.interceptUpload(() => wait);
  const local = await f.runBackup();
  assert.equal(local.status, 'done');
  const result = await f.restoreFromPackage(format.buildPackage({}));
  assert.equal(result.ok, true);
  f.setPartial(true);
  assert.equal((await f.undoRestore(result.safeName, result.safeFingerprint)).code, 'CONFLICT');
  assert.ok(f.files.has(result.safeName));
  release();
  await local.upload;
});

test('同表重复主键及声明条数不一致拒绝导入，跨表同名允许', () => {
  const row = { id: 'same', timestamp: 1, duration: 1 };
  const trip = { id: 'same', startTs: 1 };
  assert.equal(format.validatePackage(format.buildPackage({ trips: [trip], focusSessions: [row] })).ok, true);
  assert.equal(format.validatePackage(format.buildPackage({ focusSessions: [row, row] })).ok, false);
  const pkg = format.buildPackage({ trips: [trip] });
  pkg.data.trips.pop();
  assert.equal(format.validatePackage(pkg).ok, false);
});

test('写入安全副本时发生编辑，拒绝恢复且副本保留', async () => {
  const io = fixture({ onWrite: () => io.setPartial(true) });
  const result = await io.restoreFromPackage(format.buildPackage({}));
  assert.equal(result.code, 'CONFLICT');
  assert.equal(io.replacements(), 0);
  assert.equal(io.files.size, 1);
});

test('偏好读取异常阻止清空，回写异常报告已提交，冲突保留安全副本', async () => {
  const fail = () => { throw new Error('storage failed'); };
  const blocked = fixture({ getPref: fail });
  assert.equal((await blocked.clearWithBackup()).ok, false);
  assert.equal(blocked.clearCalls(), 0);
  const io = fixture({ setPref: fail });
  const partial = await io.restoreFromPackage(format.buildPackage({}, { [format.PREF_KEYS[0]]: JSON.stringify({ nickname: 'value' }) }));
  assert.equal(partial.committed, true);
  assert.equal(partial.code, 'PREF_FAIL');
  assert.ok(io.files.has(partial.safeName));

  let value = null;
  const changed = fixture({ getPref: () => value });
  const result = await changed.restoreFromPackage(format.buildPackage({}));
  value = 'new';
  assert.equal((await changed.undoRestore(result.safeName, result.safeFingerprint)).code, 'CONFLICT');
  assert.equal(changed.replacements(), 1);
  assert.ok(changed.files.has(result.safeName));
});

test('撤销提交后删除失败、本机落位后状态写入失败均单独报告', async () => {
  const fail = () => { throw new Error('disk'); };
  const io = fixture({ onDelete: fail });
  const saved = await io.restoreFromPackage(format.buildPackage({}));
  assert.deepEqual(await io.undoRestore(saved.safeName, saved.safeFingerprint), { ok: true, warning: 'DELETE_FAIL' });
  const local = fixture({ onState: fail });
  const result = await local.runBackup();
  assert.equal(result.warning, 'STATE_FAIL');
  assert.ok(local.files.has(result.name));
});

test('并发概况共用一次三表读取，下一次进入仍检查同名文件', async () => {
  let reads = 0;
  const io = fixture({ onRead: () => reads++ });
  await Promise.all([io.readBackupOverview(), io.readBackupOverview()]);
  assert.equal(reads, 1);
  const local = await io.runBackup();
  await io.readBackupOverview();
  assert.equal(reads, 2);
  const changed = JSON.parse(io.files.get(local.name));
  changed.device = 'different';
  io.files.set(local.name, JSON.stringify(changed));
  assert.equal((await io.readBackupOverview()).local, 'unknown');
});

test('早上无变化不占当天自动名额，新增后只成功写一次', async () => {
  const io = fixture();
  io.configure({ autoEnabled: true });
  const schedule = loadWithAdapters('src/backup/schedule.js', {
    'react-native': {}, './backup': io, './state': { getBackupState: io.state },
  });
  await io.runBackup();
  assert.equal(await schedule.checkAutoBackup(), false);
  io.setPartial(true);
  assert.equal(await schedule.checkAutoBackup(), true);
  io.setPartial(false);
  assert.equal(await schedule.checkAutoBackup(), false);
});

test('上传过程中替换文件、删除或停用目标，迟到成功不生效', async () => {
  for (const change of [
    io => io.files.clear(),
    io => io.files.set(io.state().lastName, JSON.stringify(format.buildPackage({}))),
    io => io.configure({ cloudEnabled: false }),
    io => io.configure({ cloudRevision: 2 }),
  ]) {
    const io = fixture();
    io.configure({ cloudEnabled: true, cloudRevision: 1 });
    io.interceptUpload(() => change(io));
    const result = await io.runBackup();
    await result.upload;
    assert.equal(io.state().lastCloudAt, undefined);
  }
});

test('重启只续传仍匹配的文件，轮转异常保留 PUT 成功状态', async () => {
  const first = fixture();
  first.configure({ cloudEnabled: true, cloudRevision: 4 });
  let release;
  first.interceptUpload(() => new Promise(resolve => { release = resolve; }));
  const result = await first.runBackup();
  const pending = first.state();
  for (const changed of [false, true]) {
    const restarted = fixture();
    restarted.configure(pending);
    restarted.files.set(result.name, first.files.get(result.name));
    if (changed) restarted.setPartial(true);
    let uploads = 0;
    restarted.interceptUpload(() => {
      uploads++;
      return async () => { throw new Error('maintenance'); };
    });
    await Promise.all([restarted.resumeUpload(), restarted.resumeUpload()]);
    assert.equal(uploads, changed ? 0 : 1);
    assert.equal((await restarted.readBackupOverview()).cloud, changed ? 'pending' : 'current');
  }
  release();
  await result.upload;
});

test('恢复确认前数据改变时不写安全副本，过期的删除操作拒绝同名新文件', async () => {
  const io = fixture();
  const pkg = format.buildPackage({});
  const stale = await io.previewRestore(pkg);
  assert.equal(stale.revision, '0');
  io.setPartial(true);
  assert.equal((await io.restoreFromPackage(pkg, 'replace', stale)).code, 'CONFLICT');
  assert.equal(io.files.size, 0);
  const saved = await io.runBackup();
  assert.equal((await io.deleteVersion(saved.name, pkg)).code, 'CONFLICT');
  assert.equal(io.files.size, 1);
});
