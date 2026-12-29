const { withAndroidManifest } = require('@expo/config-plugins');

module.exports = function withRemoveMediaPermissions(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    if (!manifest.$['xmlns:tools']) {
      manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    }
    if (!manifest['uses-permission']) {
      manifest['uses-permission'] = [];
    }

    const removePerms = [
      'android.permission.RECORD_AUDIO',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.READ_MEDIA_IMAGES',
      'android.permission.READ_MEDIA_VIDEO',
      'android.permission.READ_MEDIA_AUDIO',
      'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
      'android.permission.READ_EXTERNAL_STORAGE',
    ];

    removePerms.forEach((perm) => {
      const existing = manifest['uses-permission'].find(
        (p) => p.$ && p.$['android:name'] === perm
      );
      if (existing) {
        existing.$['tools:node'] = 'remove';
      } else {
        manifest['uses-permission'].push({
          $: {
            'android:name': perm,
            'tools:node': 'remove',
          },
        });
      }
    });

    // expo-media-library 17 在 Android 13 之前创建小票图片时检查写权限。
    for (const permission of manifest['uses-permission']) {
      if (permission.$['android:name'] === 'android.permission.WRITE_EXTERNAL_STORAGE') {
        permission.$['android:maxSdkVersion'] = '32';
      }
    }

    return cfg;
  });
};
