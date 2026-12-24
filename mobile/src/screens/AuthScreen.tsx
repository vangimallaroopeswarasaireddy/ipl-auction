import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import { APP_NAME, DEVELOPER } from '../../../shared/index.js';
import { MOBILE_CONFIG } from '../config/env';
import { formatMobileAuthError, useAuth } from '../contexts/AuthContext';
import { useAppTheme, useResponsive } from '../theme/ThemeProvider';
import { StadiumBackdrop3D } from '../components/StadiumBackdrop3D';

WebBrowser.maybeCompleteAuthSession();

interface GoogleBtnProps {
  disabled: boolean;
  colors: any;
  onStart: () => void;
  onIdToken: (token: string) => Promise<void>;
  onError: (msg: string) => void;
  onDone: () => void;
}

function buildReversedGoogleRedirectUri(clientId?: string): string | undefined {
  if (!clientId) return undefined;
  const trimmed = clientId.trim();
  const suffix = '.apps.googleusercontent.com';
  if (!trimmed.endsWith(suffix)) return undefined;
  const prefix = trimmed.slice(0, -suffix.length);
  return prefix ? `com.googleusercontent.apps.${prefix}:/oauth2redirect` : undefined;
}

function GoogleConfiguredButton({
  disabled,
  colors,
  onStart,
  onIdToken,
  onError,
  onDone,
}: GoogleBtnProps) {
  const nativeRedirectUri =
    Platform.OS === 'android'
      ? buildReversedGoogleRedirectUri(MOBILE_CONFIG.googleAndroidClientId)
      : Platform.OS === 'ios'
      ? buildReversedGoogleRedirectUri(MOBILE_CONFIG.googleIosClientId)
      : undefined;

  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    webClientId: MOBILE_CONFIG.googleWebClientId || undefined,
    androidClientId: MOBILE_CONFIG.googleAndroidClientId || undefined,
    iosClientId: MOBILE_CONFIG.googleIosClientId || undefined,
    redirectUri: nativeRedirectUri,
  });

  useEffect(() => {
    if (!response) return;
    if (response.type === 'success') {
      const idToken = response.params?.id_token || (response as any).authentication?.idToken;
      if (idToken) {
        onIdToken(idToken).catch((e) => onError(formatMobileAuthError(e))).finally(onDone);
      } else {
        onError('Google Sign-In did not return an ID token.');
        onDone();
      }
    } else if (response.type === 'error') {
      onError(response.error?.message || 'Google Sign-In failed. Please try again.');
      onDone();
    } else {
      onDone();
    }
  }, [response, onIdToken, onError, onDone]);

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel="Continue with Google"
      disabled={disabled || !request}
      onPress={() => {
        onStart();
        promptAsync().catch((e) => {
          onError(formatMobileAuthError(e));
          onDone();
        });
      }}
      style={[
        styles.googleBtn,
        {
          backgroundColor: colors.surfaceAlt,
          borderColor: colors.border,
          opacity: disabled || !request ? 0.6 : 1,
        },
      ]}
    >
      <Ionicons name="logo-google" size={18} color={colors.text} />
      <Text style={[styles.googleText, { color: colors.text }]}>Continue with Google</Text>
    </TouchableOpacity>
  );
}

/**
 * Streamlined Sign-In screen: Google & Guest Access only (no email/password registration).
 */
export function AuthScreen() {
  const { colors, isDark, toggleTheme } = useAppTheme();
  const { isTablet } = useResponsive();
  const { loginWithGoogleIdToken, loginAsGuest } = useAuth();

  const isExpoGo =
    Platform.OS !== 'web' &&
    (Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
      Constants.appOwnership === 'expo');
  const canInvokeNativeGoogleHook =
    !isExpoGo &&
    (Platform.OS === 'android'
      ? Boolean(MOBILE_CONFIG.googleAndroidClientId)
      : Platform.OS === 'ios'
      ? Boolean(MOBILE_CONFIG.googleIosClientId)
      : Boolean(MOBILE_CONFIG.googleWebClientId));

  const [guestName, setGuestName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleGuestSubmit = async () => {
    setError(null);
    setNotice(null);
    const clean = guestName.trim();
    if (clean.length < 2) {
      setError('Please enter your IPL Fan name (at least 2 characters).');
      return;
    }
    setBusy(true);
    try {
      await loginAsGuest(clean);
    } catch (e) {
      setError(formatMobileAuthError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <StadiumBackdrop3D intensity="hero" />
      <SafeAreaView style={[styles.safe, { backgroundColor: 'transparent' }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={[styles.scroll, isTablet && styles.scrollTablet]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.topRow}>
            <View style={[styles.pill, { backgroundColor: colors.badgeBg, borderColor: colors.border }]}>
              <Ionicons name="trophy" size={14} color={colors.accent} />
              <Text style={[styles.pillText, { color: colors.textMuted }]}>
                MULTI-PLATFORM EDITION
              </Text>
            </View>
            <TouchableOpacity
              onPress={toggleTheme}
              style={[styles.themeBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              accessibilityLabel="Toggle theme"
            >
              <Ionicons name={isDark ? 'sunny' : 'moon'} size={18} color={colors.accent} />
            </TouchableOpacity>
          </View>

          <View style={styles.hero}>
            <Text style={[styles.brand, { color: colors.text }]}>{APP_NAME}</Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              Real-time cricket auction across Web, Android &amp; iOS. Continue with Google or jump right in as a Guest.
            </Text>
          </View>

          <View
            style={[
              styles.card,
              {
                backgroundColor: isDark ? 'rgba(16, 24, 39, 0.80)' : 'rgba(255, 255, 255, 0.86)',
                borderColor: isDark ? 'rgba(0, 212, 255, 0.22)' : 'rgba(15, 23, 42, 0.12)',
                maxWidth: isTablet ? 460 : undefined,
              },
            ]}
          >
            <Text style={[styles.cardTitle, { color: colors.text }]}>Welcome, IPL Fan</Text>
            <Text style={[styles.cardSub, { color: colors.textMuted }]}>
              Choose how you&apos;d like to enter the auction hub.
            </Text>

            {canInvokeNativeGoogleHook ? (
              <GoogleConfiguredButton
                disabled={busy}
                colors={colors}
                onStart={() => {
                  setError(null);
                  setNotice(null);
                  setBusy(true);
                }}
                onIdToken={async (idToken) => {
                  await loginWithGoogleIdToken(idToken);
                }}
                onError={(msg) => setError(msg)}
                onDone={() => setBusy(false)}
              />
            ) : (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Continue with Google"
                disabled={busy}
                onPress={() => {
                  setError(null);
                  setNotice(
                    isExpoGo
                      ? 'Google Sign-In works in the installed Android/iOS APK build. Use Guest Access inside Expo Go.'
                      : 'Google Sign-In is not configured for this build yet. Use Guest Access below.'
                  );
                }}
                style={[
                  styles.googleBtn,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border, opacity: busy ? 0.6 : 1 },
                ]}
              >
                <Ionicons name="logo-google" size={18} color={colors.text} />
                <Text style={[styles.googleText, { color: colors.text }]}>Continue with Google</Text>
              </TouchableOpacity>
            )}

            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
              <Text style={[styles.dividerText, { color: colors.textMuted }]}>OR GUEST ACCESS</Text>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
            </View>

            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textMuted }]}>GUEST IPL FAN NAME</Text>
              <TextInput
                value={guestName}
                onChangeText={setGuestName}
                placeholder="e.g. MS Dhoni"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                ]}
                onSubmitEditing={handleGuestSubmit}
              />
            </View>

            {notice && (
              <View style={styles.noticeBox}>
                <Text style={styles.noticeText}>{notice}</Text>
              </View>
            )}

            {error && (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            <TouchableOpacity
              onPress={handleGuestSubmit}
              disabled={busy}
              style={[styles.submitBtn, { backgroundColor: colors.accent }]}
            >
              {busy ? (
                <ActivityIndicator color={colors.accentText} />
              ) : (
                <Text style={[styles.submitText, { color: colors.accentText }]}>
                  Continue as Guest
                </Text>
              )}
            </TouchableOpacity>

            <Text style={[styles.policyNotice, { color: colors.textMuted }]}>
              By continuing, you acknowledge our{' '}
              <Text
                accessibilityRole="link"
                onPress={() => {
                  Linking.openURL('https://ipl-auction-web-fncs.onrender.com/terms').catch(() => {});
                }}
                style={{ color: colors.primary, textDecorationLine: 'underline' }}
              >
                Terms
              </Text>{' '}
              and{' '}
              <Text
                accessibilityRole="link"
                onPress={() => {
                  Linking.openURL('https://ipl-auction-web-fncs.onrender.com/privacy').catch(() => {});
                }}
                style={{ color: colors.primary, textDecorationLine: 'underline' }}
              >
                Privacy Policy
              </Text>
              .
            </Text>
          </View>

          <View style={styles.footer}>
            <Text style={[styles.devCredit, { color: colors.textMuted }]}>
              Developed by {DEVELOPER.name}
            </Text>
            <Text style={[styles.devSub, { color: colors.textMuted }]}>
              {DEVELOPER.academicLine}
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scroll: { padding: 20, justifyContent: 'center', flexGrow: 1 },
  scrollTablet: { alignItems: 'center' },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: 460,
    marginBottom: 20,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillText: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  themeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hero: { width: '100%', maxWidth: 460, marginBottom: 18 },
  brand: { fontSize: 34, fontWeight: '900', letterSpacing: -0.8 },
  subtitle: { fontSize: 13, lineHeight: 20, marginTop: 6 },
  card: {
    width: '100%',
    borderRadius: 24,
    borderWidth: 1,
    padding: 20,
    gap: 14,
  },
  cardTitle: { fontSize: 20, fontWeight: '900' },
  cardSub: { fontSize: 12, marginTop: -8 },
  field: { gap: 6 },
  label: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    fontWeight: '600',
  },
  errorBox: {
    backgroundColor: 'rgba(239,68,68,0.14)',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.35)',
  },
  errorText: { color: '#F87171', fontSize: 12, fontWeight: '700' },
  noticeBox: {
    backgroundColor: 'rgba(16,185,129,0.14)',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.35)',
  },
  noticeText: { color: '#34D399', fontSize: 12, fontWeight: '700' },
  submitBtn: {
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  submitText: { fontSize: 14, fontWeight: '900', letterSpacing: 0.4 },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dividerLine: { flex: 1, height: 1 },
  dividerText: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  googleBtn: {
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  googleText: { fontSize: 13.5, fontWeight: '800' },
  footer: { alignItems: 'center', marginTop: 26, gap: 4 },
  devCredit: { fontSize: 12, fontWeight: '800' },
  devSub: { fontSize: 10, textAlign: 'center' },
  policyNotice: { fontSize: 11, lineHeight: 16, textAlign: 'center' },
});
