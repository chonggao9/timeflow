const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const timeouts = require('../src/utils/withTimeout.js');

test('定位等原生 Promise 仍按原有超时消息退出等待', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const result = timeouts.withTimeout(new Promise(() => {}), 100);
  const failed = assert.rejects(result, { message: 'timeout' });
  t.mock.timers.tick(100);
  await failed;
});

test('成功返回的 HTTP 响应不会被自己的定时器取消', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let observed;
  const reply = { status: 200, json: async () => ({ ok: true }) };
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    observed = options.signal;
    return reply;
  });
  assert.equal(await timeouts.fetchWithTimeout('https://example.invalid', undefined, 100), reply);
  t.mock.timers.tick(100);
  assert.equal(observed.aborted, false);
  assert.deepEqual(await reply.json(), { ok: true });
});

test('WebDAV 连接探测超时取消底层 HTTP，同时保留 NET 错误分类', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let request;
  t.mock.method(globalThis, 'fetch', (url, options) => {
    request = { url, ...options };
    return new Promise((_resolve, reject) => {
      options.signal?.addEventListener('abort', () => reject(new Error('native abort')), { once: true });
    });
  });
  const client = loadWithAdapters('src/backup/cloud.js', {
    '@react-native-async-storage/async-storage': {},
    './state': { getBackupState: async () => ({ cloudSlot: 0, cloudRevision: 1, cloudEnabled: true }) },
    'expo-secure-store': {},
    'expo-file-system': {},
    'crypto-js': require('crypto-js'),
    '../utils/withTimeout': timeouts,
    './format': require('../src/backup/format.js'),
    './plan': require('../src/backup/plan.js'),
    './files': { BACKUP_DIR: 'file:///test/' },
  });

  const pending = client.testConnection('https://example.invalid/dav/', 'user', 'password');
  assert.equal(request.url, 'https://example.invalid/dav');
  assert.equal(request.method, 'PROPFIND');
  assert.equal(request.headers.Depth, '0');
  t.mock.timers.tick(15_000);
  assert.deepEqual(await pending, { ok: false, reason: 'NET' });
  assert.equal(request.signal?.aborted, true);
});
