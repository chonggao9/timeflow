const { AndroidConfig, withAndroidManifest } = require('@expo/config-plugins');

module.exports = function withAndroidBackCompat(config) {
  return withAndroidManifest(config, (cfg) => {
    // RN 0.79 的 Modal 依赖 KEYCODE_BACK 触发 onRequestClose。
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app.$['android:enableOnBackInvokedCallback'] = 'false';
    return cfg;
  });
};
