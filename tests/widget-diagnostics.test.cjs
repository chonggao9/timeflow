const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

test('Widget 诊断与旧持久化键双向兼容，并清除相同记录', async (t) => {
  const now = 1_798_000_000_000;
  t.mock.method(Date, 'now', () => now);
  const data = new Map();
  const key = 'widget_last_error';
  const api = loadWithAdapters('widget/diagnostics.js', {
    '@react-native-async-storage/async-storage': {
      getItem: async (key) => data.get(key),
      setItem: async (key, value) => data.set(key, value),
      removeItem: async (key) => data.delete(key),
    },
  });

  const oldEntry = { widgetName: 'TimeFlowWidget', name: 'Error', message: '旧记录', code: 'ERR_RENDER', ts: now - 1 };
  data.set(key, JSON.stringify(oldEntry));
  assert.deepEqual(await api.readLastWidgetError(), oldEntry);
  const code = await api.recordLastWidgetError('TravelWidget4x2', {
    code: '1234567890123456789',
    message: 'a'.repeat(200),
  });
  assert.equal(code, '1234567890123456');
  const saved = JSON.parse(data.get(key));
  assert.equal(saved.message.length, 150);
  assert.equal(saved.ts, now);
  assert.deepEqual(await api.readLastWidgetError(), saved);

  await api.clearLastWidgetError();
  assert.equal(data.has(key), false);
  assert.equal(await api.readLastWidgetError(), null);
  data.set(key, JSON.stringify({ ...oldEntry, message: { unexpected: true } }));
  assert.equal(await api.readLastWidgetError(), null);
  data.set(key, '{');
  assert.equal(await api.readLastWidgetError(), null);
});

test('诊断落盘失败仍返回 Widget 可显示的固定错误码', async () => {
  const api = loadWithAdapters('widget/diagnostics.js', {
    '@react-native-async-storage/async-storage': {
      getItem: async () => { throw new Error('read failed'); },
      setItem: async () => { throw new Error('write failed'); },
      removeItem: async () => { throw new Error('delete failed'); },
    },
  });
  assert.equal(await api.recordLastWidgetError(null, null), 'ERR_LOG');
  assert.equal(await api.readLastWidgetError(), null);
  await assert.rejects(api.clearLastWidgetError(), /delete failed/);
});
