const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

function locationWith({ amapPosition, systemPosition, reverseGeocode, fetchWithTimeout }) {
  return loadWithAdapters('src/utils/location.js', {
    'expo-location': {
      Accuracy: { Low: 'low' },
      hasServicesEnabledAsync: async () => true,
      getLastKnownPositionAsync: async () => null,
      getCurrentPositionAsync: systemPosition,
      reverseGeocodeAsync: reverseGeocode,
    },
    '../config': { getAmapKey: async () => 'test-key' },
    './amapLocation': { amapGetPosition: amapPosition },
    './dateUtils': require('../src/utils/dateUtils.js'),
    './withTimeout': { withTimeout: (operation) => operation, fetchWithTimeout },
  });
}

test('定位首个成功即返回，较晚的高优先级失败仅在双失败时生效', async () => {
  const system = Promise.withResolvers();
  const fast = locationWith({
    amapPosition: async () => ({ loc: { address: '车站' } }),
    systemPosition: () => system.promise,
  });
  assert.deepEqual(await fast.getPositionFast(), { loc: { address: '车站' }, reason: 'ok', provider: 'amap' });
  system.resolve(null);

  const amap = Promise.withResolvers();
  const bothFail = locationWith({
    amapPosition: () => amap.promise,
    systemPosition: async () => { throw new Error('timeout'); },
  });
  const result = bothFail.getPositionFast();
  await new Promise(setImmediate);
  amap.resolve({ error: 'quota', detail: 'provider detail' });
  assert.deepEqual(await result, { loc: null, reason: 'quota', detail: 'provider detail', provider: 'amap' });
});

test('反查地址忽略空结果并等待另一方，双失败返回空值', async () => {
  const system = Promise.withResolvers();
  const withFallback = locationWith({
    reverseGeocode: () => system.promise,
    fetchWithTimeout: async () => ({ json: async () => ({ status: '0' }) }),
  });
  const result = withFallback.reverseGeocodeWithTimeout(25, 121);
  system.resolve([{ district: '中正区' }]);
  assert.equal(await result, '中正区');

  const bothFail = locationWith({
    reverseGeocode: async () => [],
    fetchWithTimeout: async () => { throw new Error('offline'); },
  });
  assert.equal(await bothFail.reverseGeocodeWithTimeout(25, 121), null);
});
