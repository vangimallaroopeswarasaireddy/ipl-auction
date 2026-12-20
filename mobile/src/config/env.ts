import { setRuntimeEnv } from '../../../shared/index.js';

/**
 * Static EXPO_PUBLIC_* reads ensure Metro/Expo bundler inlines every env var
 * consistently in both development and release builds.
 */
export const MOBILE_RAW_ENV: Record<string, string | undefined> = {
  EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL,
  EXPO_PUBLIC_WS_URL: process.env.EXPO_PUBLIC_WS_URL,
  EXPO_PUBLIC_DIRECTORY_API_URL: process.env.EXPO_PUBLIC_DIRECTORY_API_URL,
  EXPO_PUBLIC_EAS_PROJECT_ID: process.env.EXPO_PUBLIC_EAS_PROJECT_ID,
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
  EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
};

setRuntimeEnv(MOBILE_RAW_ENV);

const resolvedApiUrl = (
  process.env.EXPO_PUBLIC_API_URL ||
  process.env.EXPO_PUBLIC_DIRECTORY_API_URL ||
  ''
).replace(/\/+$/, '');

export const MOBILE_CONFIG = {
  apiUrl: resolvedApiUrl,
  wsUrl: (process.env.EXPO_PUBLIC_WS_URL || '').replace(/\/+$/, ''),
  directoryApiUrl: resolvedApiUrl,
  easProjectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID || '',
  googleWebClientId: (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '').trim(),
  googleAndroidClientId: (process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || '').trim(),
  googleIosClientId: (process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || '').trim(),
  isBackendConfigured: Boolean(resolvedApiUrl),
};
