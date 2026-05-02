// app.config.js takes precedence over app.json and supports dynamic values.
// We use it here to inject environment variables into Constants.expoConfig.extra
// so they are accessible at runtime in Expo Go without needing Metro cache clears.

const baseConfig = require('./app.json');

const googleMapsApiKey = (process.env.GOOGLE_MAPS_ANDROID_API_KEY ?? '').trim();

module.exports = {
  ...baseConfig.expo,
  android: {
    ...baseConfig.expo.android,
    // react-native-maps reads the key from this manifest field on Android.
    // Without it, MapView crashes with "API key not found".
    config: {
      ...(baseConfig.expo.android?.config ?? {}),
      googleMaps: {
        ...(baseConfig.expo.android?.config?.googleMaps ?? {}),
        apiKey: googleMapsApiKey || undefined,
      },
    },
  },
  extra: {
    ...baseConfig.expo.extra,
    // .trim() removes any Windows CRLF \r that gets appended on Windows systems
    geminiApiKey: (process.env.EXPO_PUBLIC_GEMINI_API_KEY ?? '').trim() || null,
  },
};
