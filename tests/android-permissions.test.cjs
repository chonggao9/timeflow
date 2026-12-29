const assert = require('node:assert/strict');
const test = require('node:test');
const { getPrebuildConfigAsync } = require('@expo/prebuild-config');
const { compileModsAsync } = require('@expo/config-plugins');

test('Android 移除录音、悬浮窗和媒体读取权限，仅在 API 32 及以下保留小票写权限', async () => {
  const projectRoot = require('node:path').resolve(__dirname, '..');
  const platforms = ['android'];
  const { exp } = await getPrebuildConfigAsync(projectRoot, { platforms });
  const config = await compileModsAsync(exp, {
    projectRoot, platforms, introspect: true, ignoreExistingNativeFiles: true,
  });
  const { manifest } = config._internal.modResults.android.manifest;
  const permissions = name => manifest['uses-permission']
    .map(entry => entry.$).filter(attrs => attrs['android:name'] === 'android.permission.' + name);
  for (const name of ['RECORD_AUDIO', 'SYSTEM_ALERT_WINDOW', 'READ_EXTERNAL_STORAGE',
    'READ_MEDIA_IMAGES', 'READ_MEDIA_VIDEO', 'READ_MEDIA_AUDIO', 'READ_MEDIA_VISUAL_USER_SELECTED']) {
    assert.deepEqual(permissions(name).map(attrs => attrs['tools:node']), ['remove'], name);
  }
  const active = name => permissions(name).filter(attrs => attrs['tools:node'] !== 'remove');
  assert.deepEqual(active('WRITE_EXTERNAL_STORAGE').map(attrs => attrs['android:maxSdkVersion']), ['32']);
  assert.equal(active('ACCESS_BACKGROUND_LOCATION').length, 0);
  for (const name of ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION', 'SCHEDULE_EXACT_ALARM']) {
    assert.equal(active(name).length, 1, name);
  }
});
