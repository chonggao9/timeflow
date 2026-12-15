const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

const name = 'timeflow-20261215-1000-auto-3.json';

function openClient(respond) {
  const requests = [];
  const client = loadWithAdapters('src/backup/cloud.js', {
    '@react-native-async-storage/async-storage': {
      getItem: async () => JSON.stringify({ url: 'https://example.invalid/dav/', username: 'user' }),
    },
    'expo-secure-store': { getItemAsync: async () => 'test-password' },
    'expo-file-system': { readAsStringAsync: async () => '{}', EncodingType: { UTF8: 'utf8' } },
    'crypto-js': require('crypto-js'),
    '../utils/withTimeout': {
      async fetchWithTimeout(url, options, timeout) {
        const request = { url, method: options.method, depth: options.headers.Depth, timeout };
        requests.push(request);
        return respond(request);
      },
    },
    './format': require('../src/backup/format.js'),
    './plan': require('../src/backup/plan.js'),
    './files': { BACKUP_DIR: 'file:///test/' },
  });
  return { client, requests };
}

const response = (status, text = async () => '') => ({ status, ok: status >= 200 && status < 300, text });

test('WebDAV 上传确认后，列目录超时仍保留上传成功', async () => {
  const { client, requests } = openClient(({ method, depth }) => {
    if (method === 'PUT') return response(201);
    if (depth === '1') throw new Error('timeout');
    return response(207);
  });
  await client.uploadBackup(name);
  assert.deepEqual(requests.map(({ method, depth }) => [method, depth]), [
    ['PROPFIND', '0'], ['PUT', undefined], ['PROPFIND', '1'],
  ]);
  assert.equal(requests[1].timeout, 60_000);
});

test('WebDAV 创建目录后上传，轮转只删除当前格式的最旧文件', async () => {
  const remote = [
    'timeflow-backup-latest.json',
    'timeflow-20261213-1000-auto-1.json',
    'timeflow-20261214-1000-auto-2.json',
    name,
    'timeflow-20261215-1100-manual-4.json',
  ];
  const xml = '<d:multistatus>' + remote.map((file) =>
    '<d:response><d:href>/dav/timeflow/' + file + '</d:href></d:response>').join('') + '</d:multistatus>';
  const { client, requests } = openClient(({ method, depth }) => {
    if (depth === '0') return response(404);
    if (method === 'MKCOL') return response(405);
    if (method === 'PUT') return response(204);
    if (depth === '1') return response(207, async () => xml);
    return response(204);
  });
  await client.uploadBackup(name);
  assert.deepEqual(requests.map(({ method }) => method), ['PROPFIND', 'MKCOL', 'PUT', 'PROPFIND', 'DELETE']);
  assert.equal(requests.at(-1).url, 'https://example.invalid/dav/timeflow/' + remote[1]);
  assert.equal(requests[2].url, 'https://example.invalid/dav/timeflow/' + name);
});

test('WebDAV 未确认上传时仍按 HTTP 状态报告失败', async () => {
  for (const [status, code] of [[403, 'AUTH'], [507, 'QUOTA']]) {
    const { client, requests } = openClient(({ method }) => response(method === 'PUT' ? status : 207));
    await assert.rejects(client.uploadBackup(name), { code });
    assert.deepEqual(requests.map(({ method }) => method), ['PROPFIND', 'PUT']);
  }
});
