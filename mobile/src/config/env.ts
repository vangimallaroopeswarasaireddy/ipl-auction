import { setRuntimeEnv } from '../../../shared/index.js';

const DEFAULT_API_URL = 'https://ipl-auction-backend-fjc5.onrender.com';
const DEFAULT_WS_URL = 'wss://ipl-auction-backend-fjc5.onrender.com';
const DEFAULT_EAS_PROJECT_ID = '8bd25497-424f-431a-8d0c-5bf8930912af';
const DEFAULT_GOOGLE_WEB_CLIENT_ID =
  '35461167854-ihpcs71iju8kgm2js3i71ubl55bjjng3.apps.googleusercontent.com';
const DEFAULT_GOOGLE_ANDROID_CLIENT_ID =
  '35461167854-7p1gl8b1qr9htmbgsbouk6cr4fe823n9.apps.googleusercontent.com';
const DEFAULT_GOOGLE_IOS_CLIENT_ID =
  '35461167854-2n3je10bp5hans1qolvtsal1sl6av8am.apps.googleusercontent.com';

const resolvedApiUrl = (
  process.env.EXPO_PUBLIC_API_URL ||
  process.env.EXPO_PUBLIC_DIRECTORY_API_URL ||
  DEFAULT_API_URL
).replace(/\/+$/, '');

const resolvedWsUrl = (process.env.EXPO_PUBLIC_WS_URL || DEFAULT_WS_URL).replace(/\/+$/, '');

/**
 * Static EXPO_PUBLIC_* reads ensure Metro/Expo bundler inlines every env var
 * consistently in development, release, and CI-published OTA update bundles.
 */
export const MOBILE_RAW_ENV: Record<string, string | undefined> = {
  EXPO_PUBLIC_API_URL: resolvedApiUrl,
  EXPO_PUBLIC_WS_URL: resolvedWsUrl,
  EXPO_PUBLIC_DIRECTORY_API_URL: resolvedApiUrl,
  EXPO_PUBLIC_EAS_PROJECT_ID: process.env.EXPO_PUBLIC_EAS_PROJECT_ID || DEFAULT_EAS_PROJECT_ID,
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID:
    (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || DEFAULT_GOOGLE_WEB_CLIENT_ID).trim(),
  EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID:
    (process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || DEFAULT_GOOGLE_ANDROID_CLIENT_ID).trim(),
  EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID:
    (process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || DEFAULT_GOOGLE_IOS_CLIENT_ID).trim(),
};

setRuntimeEnv(MOBILE_RAW_ENV);

export const MOBILE_CONFIG = {
  apiUrl: resolvedApiUrl,
  wsUrl: resolvedWsUrl,
  directoryApiUrl: resolvedApiUrl,
  easProjectId: MOBILE_RAW_ENV.EXPO_PUBLIC_EAS_PROJECT_ID || DEFAULT_EAS_PROJECT_ID,
  googleWebClientId: MOBILE_RAW_ENV.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '',
  googleAndroidClientId: MOBILE_RAW_ENV.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || '',
  googleIosClientId: MOBILE_RAW_ENV.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || '',
  isBackendConfigured: Boolean(resolvedApiUrl),
};
