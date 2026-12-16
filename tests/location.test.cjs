const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');

const fix = { provider: 'google', latitude: 25.033964, longitude: 121.564468, accuracy: 12 };

function location(native, granted = true, requestMultiple) {
  return loadWithAdapters('src/utils/location.js', {
    'react-native': { PermissionsAndroid: {
      PERMISSIONS: { ACCESS_FINE_LOCATION: 'fine', ACCESS_COARSE_LOCATION: 'coarse' },
      check: async () => granted, requestMultiple,
    } },
    'expo-modules-core': { requireOptionalNativeModule: () => native },
    './withTimeout': require('../src/utils/withTimeout.js'),
  });
}

test('缓存补位和未授权的后台打卡不发起权限请求或实时定位', async () => {
  let calls = 0;
  const denied = location({}, false, () => { calls++; });
  assert.equal((await denied.getPosition({ cacheOnly: true, requestPermission: true })).reason, 'permission');
  assert.equal(calls, 0);
  const cached = location({ position: async only => { assert.equal(only, true); return fix; } });
  assert.deepEqual(await cached.getPosition({ cacheOnly: true }), { fix });
});

test('近似位置授权可用，Android 备用来源保留 WGS-84 坐标', async () => {
  const android = { ...fix, provider: 'android' };
  const service = location({ position: async () => android }, false, async keys => {
    assert.deepEqual(keys, ['coarse', 'fine']);
    return { coarse: 'granted', fine: 'denied' };
  });
  assert.deepEqual(await service.getPosition({ requestPermission: true }), { fix: android });
});

test('关闭定位、原生异常、无效坐标和地址不可用分别降级', async () => {
  assert.deepEqual(await location({ position: () => ({ reason: 'services-off' }) }).getPosition(),
    { reason: 'services-off' });
  for (const position of [() => { throw Error(); }, () => ({ ...fix, longitude: 181 }), () => null]) {
    assert.equal((await location({ position }).getPosition()).reason, 'unavailable');
  }
  const service = location({ address: async () => { throw Error(); } });
  assert.equal(await service.resolveAddress(1, 2), null);
});

test('小组件先保存打卡与原始坐标，再反查，失败仍保留记录', async () => {
  const actions = [];
  const service = loadWithAdapters('src/services/quickCheckIn.js', {
    '../storage/store': {
      saveRecord: async () => { actions.push('record'); return 'trip'; },
      saveCheckInPosition: async (_, lat, lng, provider) => {
        actions.push([lat, lng, provider]); return true;
      },
      getRecordById: async () => ({ locationName: null }),
      saveCheckInAddress: async () => actions.push('address'),
    },
    '../utils/stats': { UNNAMED: '', isPlaceholderName: name => !name },
    '../utils/location': {
      getPosition: async options => { actions.push(options); return { fix }; },
      resolveAddress: async () => { actions.push('lookup'); return null; },
    },
  });
  assert.ok(await service.checkInHeadless({ mode: 'walk' }));
  assert.deepEqual(actions, ['record', { cacheOnly: true, requestPermission: false },
    [fix.latitude, fix.longitude, 'google'], 'lookup']);
});

test('原生模块缺失时不阻断打卡，定位失败可识别', async () => {
  assert.deepEqual(await location(null).getPosition(), { reason: 'unavailable' });
});

test('Android 只声明前台定位，依赖与插件不再注册旧定位提供方', () => {
  const { expo } = require('../app.json');
  const { dependencies } = require('../package.json');
  assert.ok(expo.android.permissions.includes('android.permission.ACCESS_COARSE_LOCATION'));
  assert.ok(expo.android.permissions.includes('android.permission.ACCESS_FINE_LOCATION'));
  assert.ok(!expo.android.permissions.includes('android.permission.ACCESS_BACKGROUND_LOCATION'));
  for (const name of ['amap-location', 'expo-location']) {
    assert.ok(!(name in dependencies));
    assert.ok(!expo.plugins.some(item => (Array.isArray(item) ? item[0] : item) === name));
  }
});
