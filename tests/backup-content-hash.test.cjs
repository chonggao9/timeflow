const assert = require('node:assert/strict');
const test = require('node:test');
const { buildPackage } = require('../src/backup/format.js');
const { computeBackupFingerprint, computeContentHash } = require('../src/backup/hash.js');

const data = {
  trips: [{ id: 'trip', startTs: 1, endTs: null, createdAt: 1, isActive: true }],
  records: [{ id: 'record', tripId: 'trip', timestamp: 2 }],
  focusSessions: [{ id: 'focus', timestamp: 3, duration: 1800, partial: 0 }],
  prefs: { timeflow_lang: 'zh' },
};

test('去重哈希覆盖实际写入的计时完成标记和行程状态', () => {
  const initial = computeContentHash(data);
  assert.notEqual(computeContentHash({
    ...data, focusSessions: [{ ...data.focusSessions[0], partial: 1 }],
  }), initial);
  assert.notEqual(computeContentHash({
    ...data, trips: [{ ...data.trips[0], isActive: false }],
  }), initial);
  assert.notEqual(computeContentHash({
    ...data, trips: [{ ...data.trips[0], createdAt: 4 }],
  }), initial);
});

test('相同业务数据可以去重，同时完整包指纹区分安全备份元数据', () => {
  const first = buildPackage(data, data.prefs, { createdAt: '2026-12-15T01:00:00.000Z' });
  const second = buildPackage(data, data.prefs, { createdAt: '2026-12-15T01:00:01.000Z' });
  assert.equal(computeContentHash(first.data), computeContentHash(second.data));
  assert.notEqual(computeBackupFingerprint(first), computeBackupFingerprint(second));
});
