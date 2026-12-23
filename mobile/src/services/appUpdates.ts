import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Updates from 'expo-updates';
import { Platform } from 'react-native';

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'ready'
  | 'up_to_date'
  | 'unsupported'
  | 'error';

export interface AppUpdateState {
  status: UpdateStatus;
  message: string;
  lastCheckedAt: number | null;
}

const isExpoGo =
  Platform.OS !== 'web' &&
  (Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
    Constants.appOwnership === 'expo');

export function canCheckOtaUpdates(): boolean {
  if (Platform.OS === 'web') return false;
  if (__DEV__) return false;
  if (isExpoGo) return false;
  return true;
}

export function getAppVersionLabel(): string {
  const version = Constants.expoConfig?.version || '2.0.0';
  return `v${version}`;
}

export async function checkAndDownloadAppUpdate(): Promise<AppUpdateState> {
  if (!canCheckOtaUpdates()) {
    return {
      status: 'unsupported',
      message: __DEV__
        ? 'Automatic updates are disabled in development mode.'
        : isExpoGo
        ? 'OTA updates run automatically in installed Android/iOS builds.'
        : 'OTA updates are only available on Android and iOS builds.',
      lastCheckedAt: Date.now(),
    };
  }

  try {
    if (!Updates.isEnabled) {
      return {
        status: 'unsupported',
        message: 'App updates are not enabled in this build.',
        lastCheckedAt: Date.now(),
      };
    }

    const result = await Updates.checkForUpdateAsync();
    if (!result.isAvailable) {
      return {
        status: 'up_to_date',
        message: `You're on the latest version (${getAppVersionLabel()}).`,
        lastCheckedAt: Date.now(),
      };
    }

    await Updates.fetchUpdateAsync();
    return {
      status: 'ready',
      message: 'A new update has been downloaded and is ready to apply.',
      lastCheckedAt: Date.now(),
    };
  } catch (err: any) {
    return {
      status: 'error',
      message: err?.message || 'Unable to check for updates right now.',
      lastCheckedAt: Date.now(),
    };
  }
}

export async function applyDownloadedAppUpdate(): Promise<void> {
  if (!canCheckOtaUpdates()) return;
  await Updates.reloadAsync();
}
