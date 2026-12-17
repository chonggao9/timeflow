const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

function backupState(storage) {
  return loadWithAdapters('src/backup/state.js', {
    '@react-native-async-storage/async-storage': storage,
    react: require('react'),
  });
}

test('备份状态冷启动并发读取一次，独立设置按顺序持久化', async () => {
  let reads = 0;
  const writes = [];
  const api = backupState({
    async getItem() {
      reads++;
      return JSON.stringify({ sv: 3, lastSuccessAt: 1, cloudEnabled: false });
    },
    async setItem(key, value) {
      assert.equal(key, 'timeflow_backup_state');
      writes.push(JSON.parse(value));
    },
  });

  const [, first, second] = await Promise.all([
    api.getBackupState(),
    api.updateBackupState({ autoEnabled: false }),
    api.updateBackupState((state) => ({ ...state, cloudEnabled: true })),
  ]);

  assert.equal(first.autoEnabled, false);
  assert.equal(second.autoEnabled, false);
  assert.equal(second.cloudEnabled, true);
  assert.equal(second.lastSuccessAt, 1);
  assert.equal(reads, 1);
  assert.equal(writes.length, 2);
  assert.equal(writes[1].autoEnabled, false);
  assert.equal(writes[1].cloudEnabled, true);
  assert.equal(Object.hasOwn(writes[1], 'uiStatus'), false);
});

test('一次更新抛错后，后续备份状态仍可写入', async () => {
  const writes = [];
  const api = backupState({
    getItem: async () => null,
    setItem: async (_, value) => { writes.push(JSON.parse(value)); },
  });
  const failed = api.updateBackupState(() => { throw new Error('updater failed'); });
  const next = api.updateBackupState({ autoEnabled: false });
  await assert.rejects(failed, /updater failed/);
  assert.equal((await next).autoEnabled, false);
  assert.equal(writes.length, 1);
});

test('设置落盘失败时仍显示原值，下次写入不带入失败设置', async () => {
  let fail = true;
  const api = backupState({ getItem: async () => null, setItem: async () => {
    if (fail) throw new Error('disk');
  } });
  await assert.rejects(api.updateBackupState({ autoEnabled: false }), /disk/);
  fail = false;
  assert.equal((await api.updateBackupState({ cloudEnabled: true })).autoEnabled, true);
});
