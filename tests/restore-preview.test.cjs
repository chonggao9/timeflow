const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const format = require(path.resolve('src/backup/format.js'));
const plan = require(path.resolve('src/backup/plan.js'));

function loadBackupModule(name, imports) {
  const source = fs.readFileSync(path.resolve('src/backup/', name + '.js'), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const api = {};
  new Function('exports', 'require', code)(api, (id) => {
    assert.ok(Object.hasOwn(imports, id), '缺少依赖夹具 ' + id);
    return imports[id];
  });
  return api;
}

test('恢复预览在同一张表内按主键去重，每表只读取一次', async () => {
  const current = {
    trips: [{ id: 'trip' }, { id: 'shared' }],
    records: [{ id: 'current' }],
    focusSessions: [{ id: 'focus' }],
  };
  const incoming = {
    trips: [{ id: 'trip' }],
    records: [{ id: 'shared' }, { id: 'shared' }, { id: 'focus' }],
    focusSessions: [{ id: 'shared' }],
  };
  const reads = [];
  const store = {
    getTrips: async () => { reads.push('trips'); return current.trips; },
    getRecords: async () => { reads.push('records'); return current.records; },
    getFocusSessions: async () => { reads.push('focus'); return current.focusSessions; },
  };
  const common = {
    '@react-native-async-storage/async-storage': {},
    '../storage/store': store,
    './format': format,
    './files': {},
    './plan': plan,
  };
  const backup = loadBackupModule('backup', {
    ...common, 'expo-constants': {}, './hash': {}, './state': {}, './cloud': {},
  });
  const restore = loadBackupModule('restore', { ...common, './backup': backup });

  assert.deepEqual(await restore.previewRestore({ data: incoming }), {
    replaceOverwritten: 3,
    mergeAdded: 3,
    mergeIds: ['shared', 'focus', 'shared'],
    currentCounts: { records: 1, focus: 1, trips: 2 },
  });
  assert.deepEqual(reads.sort(), ['focus', 'records', 'trips']);
});
