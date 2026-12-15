const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

test('高德定位配置区分默认、禁用和自定义，并报告持久化失败', async () => {
  const values = new Map();
  let unavailable = false;
  const settings = loadWithAdapters('src/config.js', {
    '@react-native-async-storage/async-storage': {
      async getItem(key) { return values.get(key) ?? null; },
      async setItem(key, value) {
        if (unavailable) throw new Error('storage unavailable');
        values.set(key, value);
      },
      async removeItem(key) {
        if (unavailable) throw new Error('storage unavailable');
        values.delete(key);
      },
    },
  });
  const defaultKey = await settings.getAmapLocKey();
  assert.ok(defaultKey);
  assert.deepEqual(await settings.getAmapLocSettings(), { state: 'default', customKey: '' });
  assert.equal(await settings.setAmapLocKey(''), true);
  assert.equal(await settings.getAmapLocKey(), '');
  assert.equal((await settings.getAmapLocSettings()).state, 'disabled');

  const customKey = 'CustomAmapTest123';
  assert.equal(settings.isValidAmapKey(customKey), true);
  assert.equal(settings.isValidAmapKey('not valid'), false);
  assert.equal(await settings.setAmapLocKey(' ' + customKey + ' '), true);
  assert.equal(await settings.getAmapLocKey(), customKey);
  assert.deepEqual(await settings.getAmapLocSettings(), { state: 'set', customKey });

  unavailable = true;
  assert.equal(await settings.setAmapLocKey(null), false);
  assert.equal(await settings.setAmapKey(customKey), false);
  assert.equal((await settings.getAmapLocSettings()).state, 'set');
  unavailable = false;
  assert.equal(await settings.setAmapLocKey(null), true);
  assert.equal(await settings.getAmapLocKey(), defaultKey);
  assert.deepEqual(await settings.getAmapLocSettings(), { state: 'default', customKey: '' });
  assert.equal(values.size, 0);
});
