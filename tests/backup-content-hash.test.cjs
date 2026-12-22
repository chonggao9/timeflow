const assert = require('node:assert/strict');
const test = require('node:test');
const { createHash } = require('node:crypto');
const { buildPackage } = require('../src/backup/format.js');
const { computeBackupFingerprint, computeContentHash, fingerprintJson, previewFingerprint } = require('../src/backup/hash.js');

const data = {
  trips: [{ id: 'trip', startTs: 1, endTs: null, createdAt: 1, isActive: true }],
  records: [{ id: 'record', tripId: 'trip', timestamp: 2 }],
  focusSessions: [{ id: 'focus', timestamp: 3, duration: 1800, partial: 0 }],
  prefs: { timeflow_lang: 'zh' },
};

test('大包分段指纹与旧版整包 UTF-8 一致，分界处保留完整代理对', async () => {
  for (const length of [0, 32766, 32767, 32768, 65535, 1048575]) {
    const json = 'a'.repeat(length) + '🚉中文\n' + '🚲'.repeat(25);
    const expected = createHash('sha256').update(json).digest('hex');
    assert.equal(fingerprintJson(json), expected);
    assert.equal(await previewFingerprint(json), expected);
  }
});

test('大包预览允许取消，过期任务停止计算', async t => {
  let clock = 0;
  t.mock.method(Date, 'now', () => clock += 17);
  let active = true;
  const pending = previewFingerprint('站'.repeat(65536), () => active);
  active = false;
  await assert.rejects(pending, /CANCELLED/);
});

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
