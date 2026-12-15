const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const format = require('../src/backup/format.js');
const plan = require('../src/backup/plan.js');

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
    './hash': {},
    './files': {},
    './plan': plan,
  };
  const backup = loadWithAdapters('src/backup/backup.js', {
    ...common, 'expo-constants': {}, './hash': {}, './state': {}, './cloud': {},
  });
  const restore = loadWithAdapters('src/backup/restore.js', { ...common, './backup': backup });

  assert.deepEqual(await restore.previewRestore({ data: incoming }), {
    replaceOverwritten: 3,
    mergeAdded: 3,
    mergeIds: ['shared', 'focus', 'shared'],
    currentCounts: { records: 1, focus: 1, trips: 2 },
  });
  assert.deepEqual(reads.sort(), ['focus', 'records', 'trips']);
});
