function reversedGoogleScheme(clientId) {
  if (!clientId || typeof clientId !== 'string') return null;
  const trimmed = clientId.trim();
  const suffix = '.apps.googleusercontent.com';
  if (!trimmed.endsWith(suffix)) return null;
  const prefix = trimmed.slice(0, -suffix.length);
  return prefix ? `com.googleusercontent.apps.${prefix}` : null;
}

module.exports = ({ config }) => {
  const oauthSchemes = [
    reversedGoogleScheme(process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID),
    reversedGoogleScheme(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID),
  ].filter(Boolean);
  const uniqueSchemes = Array.from(new Set(['iplauction', ...oauthSchemes]));

  return {
  ...config,

  owner: 'ipl-auction',
  name: 'IPL Auction',
  slug: 'ipl-auction',
  version: '2.0.0',
  runtimeVersion: {
    policy: 'appVersion',
  },
  updates: {
    url: 'https://u.expo.dev/8bd25497-424f-431a-8d0c-5bf8930912af',
    enabled: true,
    checkAutomatically: 'ON_LOAD',
    fallbackToCacheTimeout: 0,
  },
  orientation: 'default',
  icon: './assets/icon.png',
  scheme: uniqueSchemes.length === 1 ? uniqueSchemes[0] : uniqueSchemes,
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
    permissions: [
      'NOTIFICATIONS',
      'POST_NOTIFICATIONS',
      'INTERNET',
      'ACCESS_NETWORK_STATE',
    ],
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
      projectId: '8bd25497-424f-431a-8d0c-5bf8930912af',
    },
  },
};
};