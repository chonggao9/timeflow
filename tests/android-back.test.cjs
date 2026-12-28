const assert = require('node:assert/strict');
const test = require('node:test');
const { getPrebuildConfigAsync } = require('@expo/prebuild-config');
const { AndroidConfig, compileModsAsync } = require('@expo/config-plugins');

test('Android 系统返回手势保留当前 React Native 弹窗的返回按键回调', async () => {
  const projectRoot = require('node:path').resolve(__dirname, '..');
  const platforms = ['android'];
  const { exp } = await getPrebuildConfigAsync(projectRoot, { platforms });
  const config = await compileModsAsync(exp, {
    projectRoot, platforms, introspect: true, ignoreExistingNativeFiles: true,
  });
  const manifest = config._internal.modResults.android.manifest;
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  const activity = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
  const flag = 'android:enableOnBackInvokedCallback';
  assert.equal(activity.$[flag] ?? app.$[flag], 'false');
});
