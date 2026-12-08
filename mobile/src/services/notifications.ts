import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { MOBILE_CONFIG } from '../config/env';
import { registerPushToken, unregisterPushToken } from './directoryApi';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export interface PushRegistrationResult {
  token: string | null;
  status: 'registered' | 'permission_denied' | 'simulator_fallback' | 'error';
  message?: string;
}

export async function registerForPushNotificationsAsync(
  userId?: string | null
): Promise<PushRegistrationResult> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('auction-alerts', {
      name: 'IPL Auction Live Alerts',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 150, 200],
      lightColor: '#D4AF37',
    });
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== 'granted') {
    return {
      token: null,
      status: 'permission_denied',
      message: 'Notification permission was denied in device settings.',
    };
  }

  if (!Device.isDevice) {
    return {
      token: null,
      status: 'simulator_fallback',
      message: 'Local alerts work on emulator/simulator; physical device required for APNs/FCM token.',
    };
  }

  try {
    const projectId =
      MOBILE_CONFIG.easProjectId ||
      (Constants?.expoConfig?.extra as any)?.eas?.projectId ||
      Constants?.easConfig?.projectId;

    const pushTokenResponse = await Notifications.getExpoPushTokenAsync(
      projectId && projectId !== '00000000-0000-0000-0000-000000000000'
        ? { projectId }
        : undefined
    );

    const token = pushTokenResponse.data;
    if (token && userId) {
      await registerPushToken({
        token,
        userId,
        deviceName: Device.modelName || `${Platform.OS} device`,
        enabled: true,
      });
    }

    return { token, status: 'registered' };
  } catch (err: any) {
    return {
      token: null,
      status: 'error',
      message: err?.message || 'Could not obtain Expo push token.',
    };
  }
}

export async function sendLocalAuctionNotification(title: string, body: string) {
  try {
    await Notifications.scheduleNotificationAsync({
      content: { title, body, sound: 'default' },
      trigger: null,
    });
  } catch {
    // Non-fatal
  }
}

export async function disablePushNotifications(token: string | null) {
  if (!token) return;
  await unregisterPushToken(token);
}
