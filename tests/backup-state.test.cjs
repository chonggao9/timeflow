const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const source = fs.readFileSync(path.resolve('src/backup/state.js'), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
}).outputText;

function backupState(storage) {
  const state = {};
  new Function('exports', 'require', code)(state, (id) =>
    id === '@react-native-async-storage/async-storage' ? storage : require(id));
  return state;
}

test('备份状态冷启动并发读取一次，独立设置按顺序持久化', async () => {
  let reads = 0;
  const writes = [];
  const api = backupState({
    async getItem() {
      reads++;
      return JSON.stringify({ sv: 2, lastSuccessAt: 1, cloudEnabled: false });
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
