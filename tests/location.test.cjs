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

test('近期打卡补位先保存打卡与原始坐标，再反查，失败仍保留记录', async () => {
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
  const { id } = await service.quickCheckIn({ mode: 'walk' });
  await service.fillCheckInLocation(id, true);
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

test('定位超时与服务不可用使用不同原因', async () => {
  for (const [message, reason] of [['timeout', 'timeout'], ['other', 'unavailable']]) {
    const api = location({ position: async () => { throw new Error(message); } });
    assert.deepEqual(await api.getPosition(), { reason });
  }
});

test('重试只补缺失的位置或地址，不新增点，不覆盖手动命名', async () => {
  let row = { id: 'stop', tripId: 'trip', locationName: null };
  let positions = 0;
  let lookups = 0;
  const service = loadWithAdapters('src/services/quickCheckIn.js', {
    '../storage/store': {
      saveRecord: assert.fail,
      getRecordById: async id => { assert.equal(id, 'stop'); return row; },
      saveCheckInPosition: async (id, lat, lng, provider) => {
        row = { ...row, lat, lng, locationSource: provider + '-wgs84' };
        return true;
      },
      saveCheckInAddress: async (id, lat, lng, previous, address) => {
        if (row.locationName === previous) row.locationName = address;
      },
    },
    '../utils/stats': require('../src/utils/stats.js'),
    '../utils/location': {
      getPosition: async options => {
        positions++;
        assert.deepEqual(options, { cacheOnly: false, requestPermission: false });
        return positions === 1 ? { reason: 'timeout' } : { fix };
      },
      resolveAddress: async (lat, lng) => {
        assert.deepEqual([lat, lng], [fix.latitude, fix.longitude]);
        if (++lookups === 1) return null;
        row.locationName = '手动命名';
        return '迟到地址';
      },
    },
  });
  assert.equal(await service.fillCheckInLocation('stop'), 'timeout');
  assert.equal(await service.retryCheckInLocation('stop'), 'no-address');
  assert.equal(await service.retryCheckInLocation('stop'), null);
  assert.equal(row.locationName, '手动命名');
  await service.retryCheckInLocation('stop');
  row = { ...row, locationSource: null, locationName: null };
  await service.retryCheckInLocation('stop');
  row = null;
  await service.retryCheckInLocation('stop');
  assert.deepEqual([positions, lookups], [2, 2]);
});
