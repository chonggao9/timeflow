module.exports = ({ config }) => {
  const apiKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY?.trim();
  if (apiKey) {
    config.android.config = { ...config.android.config, googleMaps: { apiKey } };
  }
  config.extra = { ...config.extra, googleMapsEnabled: !!apiKey };
  return config;
};
