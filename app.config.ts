import type { ExpoConfig } from 'expo/config';

const packageJson = require('./package.json') as { version: string };

const config: ExpoConfig = {
  name: '8motion',
  slug: '8motion',
  scheme: '8motion',
  version: packageJson.version,
  description: 'The System — a personal game for your life, authored nightly by an AI director.',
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
    'expo-font',
    'expo-secure-store',
    'expo-sqlite',
    [
      'expo-notifications',
      {
        icon: './assets/notification-icon.png',
        color: '#F5A524',
        defaultChannel: 'system',
      },
    ],
    'expo-audio',
    'expo-background-task',
    'react-native-health-connect',
    'onnxruntime-react-native',
    [
      'expo-build-properties',
      {
        android: {
          minSdkVersion: 26,
          usesCleartextTraffic: false,
          // Android-only release ships one ABI: halves native library payload.
          buildArchs: ['arm64-v8a'],
          enableMinifyInReleaseBuilds: true,
        },
      },
    ],
    './plugins/withSystemEyes',
    './plugins/withReleaseSigning',
    './plugins/withProguardRules',
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
};

export default config;
