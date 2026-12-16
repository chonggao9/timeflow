// 保留手机和模拟器架构。当前应用没有使用 Fresco 的 GIF 动画和 WebP 扩展。
const { withGradleProperties } = require('@expo/config-plugins');

const properties = {
  reactNativeArchitectures: 'armeabi-v7a,arm64-v8a,x86_64',
  'expo.gif.enabled': 'false',
  'expo.webp.enabled': 'false',
};

module.exports = function withAbiFilter(config) {
  return withGradleProperties(config, (cfg) => {
    cfg.modResults = cfg.modResults.filter(
      (item) => item.type !== 'property' || !Object.hasOwn(properties, item.key)
    );
    for (const [key, value] of Object.entries(properties)) {
      cfg.modResults.push({ type: 'property', key, value });
    }
    return cfg;
  });
};
