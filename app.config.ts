import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: '8motion',
  slug: '8motion',
  scheme: '8motion',
  version: '0.1.0',
  orientation: 'portrait',
  userInterfaceStyle: 'dark',
  platforms: ['android'],
  icon: './assets/icon.png',
  android: {
    package: 'com.eightmotion.app',
    versionCode: Number(process.env.ANDROID_VERSION_CODE ?? 1),
    adaptiveIcon: {
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
      backgroundColor: '#100D0C',
    },
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#100D0C',
        image: './assets/splash-icon.png',
        imageWidth: 120,
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
};

export default config;
