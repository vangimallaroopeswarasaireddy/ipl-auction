import { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'IPL Auction',
  slug: 'ipl-auction',
  version: '2.0.0',
  orientation: 'default',
  icon: './assets/icon.png',
  scheme: 'iplauction',
  userInterfaceStyle: 'automatic',
  newArchEnabled: true,
  splash: {
    image: './assets/splash-icon.png',
    resizeMode: 'contain',
    backgroundColor: '#0A0D14',
  },
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'app.iplauction.mobile',
    buildNumber: '1',
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      UIBackgroundModes: ['remote-notification'],
    },
  },
  android: {
    package: 'app.iplauction.mobile',
    versionCode: 1,
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: '#0A0D14',
    },
    permissions: ['NOTIFICATIONS', 'POST_NOTIFICATIONS', 'INTERNET', 'ACCESS_NETWORK_STATE'],
  },
  plugins: [
    'expo-secure-store',
    [
      'expo-notifications',
      {
        icon: './assets/icon.png',
        color: '#D4AF37',
      },
    ],
  ],
  extra: {
    developer: 'Vangimalla Roopeswara Sai Reddy',
    college: 'Amrita Vishwa Vidyapeetham, Chennai',
    degree: 'B.Tech Computer Science and Engineering',
    graduationYear: '2028',
    batch: '2028',
    projectType: 'Full-Stack Web and Mobile Application',
    eas: {
      projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID || '00000000-0000-0000-0000-000000000000',
    },
  },
});
