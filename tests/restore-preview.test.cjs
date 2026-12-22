const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const format = require('../src/backup/format.js');
const plan = require('../src/backup/plan.js');

test('恢复预览在同一张表内按主键去重，只请求一次快照', async () => {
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
  let reads = 0, hashes = 0;
  const store = {
    readRestoreImpact: async data => {
      assert.equal(process.env.EXPO_PUBLIC_RESTORE_COUNTS, '1');
      reads++;
      assert.equal(data, incoming);
      return { tables: {
        trips: { removed: 1, added: 0, shared: 1 },
        records: { removed: 1, added: 2, shared: 0 },
        focusSessions: { removed: 1, added: 1, shared: 0 },
      } };
    },
    readBackupIds: async () => {
      assert.notEqual(process.env.EXPO_PUBLIC_RESTORE_COUNTS, '1');
      reads++;
      return current;
    },
  };
  const common = {
    '@react-native-async-storage/async-storage': { multiGet: async keys => keys.map(k => [k, null]) },
    '../storage/store': store,
    './format': format,
    './hash': { previewFingerprint(json, active) {
      hashes++;
      return require('../src/backup/hash.js').previewFingerprint(json, active);
    }, computeBackupFingerprint(pkg) {
      hashes++;
      return require('../src/backup/hash.js').computeBackupFingerprint(pkg);
    } },
    './files': {},
    './plan': plan,
  };
  const backup = loadWithAdapters('src/backup/backup.js', {
    ...common, 'expo-constants': {}, './hash': require('../src/backup/hash.js'), './state': {}, './cloud': {},
  });
  const restore = loadWithAdapters('src/backup/restore.js', { ...common, './backup': backup });

  const { replaceOverwritten, mergeAdded, currentCounts, tables, matchesPackage } = await restore.previewRestore({ data: incoming });
  assert.ok(matchesPackage({ data: structuredClone(incoming) }));
  incoming.records[0].locationName = '更改地名';
  assert.equal(matchesPackage({ data: incoming }), false);
  assert.equal(hashes, process.env.EXPO_PUBLIC_RESTORE_COUNTS === '1' ? 0 : 3);
  assert.deepEqual(tables.trips, { removed: 1, added: 0, shared: 1 });
  assert.deepEqual({ replaceOverwritten, mergeAdded, currentCounts }, {
    replaceOverwritten: 3,
    mergeAdded: 3,
    currentCounts: { records: 1, focus: 1, trips: 2 },
  });
  assert.equal(reads, 1);

  const large = { data: incoming, device: '站'.repeat(1024 * 1024) };
  const before = hashes;
  const preview = await restore.previewRestore(large);
  assert.ok(preview.matchesPackage(structuredClone(large)));
  large.data.records[0].locationName = '另一地名';
  assert.equal(preview.matchesPackage(large), false);
  assert.equal(hashes, before);
  await assert.rejects(restore.previewRestore(large, () => false), /CANCELLED/);
});
