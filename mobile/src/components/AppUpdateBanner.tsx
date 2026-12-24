import React, { useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  applyDownloadedAppUpdate,
  canCheckOtaUpdates,
  checkAndDownloadAppUpdate,
} from '../services/appUpdates';
import { useAppTheme } from '../theme/ThemeProvider';

/**
 * Automatically checks for and downloads Expo OTA updates on app launch and
 * whenever the app returns to the foreground, showing a slim restart bar cleanly
 * below the device status bar / notch when a new version is ready.
 */
export function AppUpdateBanner() {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [readyMessage, setReadyMessage] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);
  const checkingRef = useRef(false);

  useEffect(() => {
    if (!canCheckOtaUpdates()) return;

    const runCheck = async () => {
      if (checkingRef.current) return;
      checkingRef.current = true;
      try {
        const res = await checkAndDownloadAppUpdate();
        if (res.status === 'ready') {
          setReadyMessage(res.message);
        }
      } finally {
        checkingRef.current = false;
      }
    };

    void runCheck();

    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        void runCheck();
      }
    });

    return () => {
      subscription.remove();
    };
  }, []);

  if (!readyMessage) return null;

  const handleRestart = async () => {
    setReloading(true);
    try {
      await applyDownloadedAppUpdate();
    } catch {
      setReloading(false);
    }
  };

  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: colors.primary,
          borderColor: colors.accent,
          paddingTop: Math.max(insets.top, 8) + 6,
        },
      ]}
    >
      <Ionicons name="cloud-download-outline" size={18} color={colors.primaryText} />
      <Text style={[styles.text, { color: colors.primaryText }]} numberOfLines={2}>
        {readyMessage}
      </Text>
      <TouchableOpacity
        disabled={reloading}
        onPress={handleRestart}
        style={[styles.btn, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, opacity: reloading ? 0.65 : 1 }]}
      >
        <Text style={[styles.btnText, { color: colors.text }]}>
          {reloading ? 'Updating...' : 'Restart'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  text: {
    flex: 1,
    color: '#FFF',
    fontSize: 12,
    fontWeight: '700',
  },
  btn: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  btnText: {
    fontSize: 11.5,
    fontWeight: '900',
  },
});
