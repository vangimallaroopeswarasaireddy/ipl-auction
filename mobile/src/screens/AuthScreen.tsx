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
        { backgroundColor: colors.surfaceAlt, borderColor: colors.border, opacity: disabled || !request ? 0.6 : 1 },
      ]}
    >
      <Ionicons name="logo-google" size={18} color={colors.text} />
      <Text style={[styles.googleText, { color: colors.text }]}>Continue with Google</Text>
    </TouchableOpacity>
  );
}

export function AuthScreen() {
  const { colors, isDark, toggleTheme } = useAppTheme();
  const { isTablet } = useResponsive();
  const { loginWithEmail, registerWithEmail, loginWithGoogleIdToken, loginAsGuest, forgotPassword, resetPassword } = useAuth();

  const isExpoGo =
    Platform.OS !== 'web' &&
    (Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
      Constants.appOwnership === 'expo');
  const hasPlatformGoogleId =
    Platform.OS === 'android'
      ? Boolean(MOBILE_CONFIG.googleAndroidClientId || MOBILE_CONFIG.googleWebClientId)
      : Platform.OS === 'ios'
      ? Boolean(MOBILE_CONFIG.googleIosClientId || MOBILE_CONFIG.googleWebClientId)
      : Boolean(MOBILE_CONFIG.googleWebClientId);
  const canInvokeNativeGoogleHook =
    !isExpoGo &&
    (Platform.OS === 'android'
      ? Boolean(MOBILE_CONFIG.googleAndroidClientId)
      : Platform.OS === 'ios'
      ? Boolean(MOBILE_CONFIG.googleIosClientId)
      : Boolean(MOBILE_CONFIG.googleWebClientId));

  const [tab, setTab] = useState<'login' | 'register' | 'guest'>('login');
  const [forgotMode, setForgotMode] = useState(false);
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetCode, setResetCode] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [guestName, setGuestName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSubmit = async () => {
    setError(null);
    setNotice(null);

    if (tab === 'login' && forgotMode) {
      if (!email.trim()) {
        setError('Please enter your account email.');
        return;
      }
      setBusy(true);
      try {
        if (resetStep === 'request') {
          const res = await forgotPassword(email.trim());
          if (res?.devResetToken) {
            setResetCode(res.devResetToken);
            setNotice(`Reset code generated (local dev mode): ${res.devResetToken}`);
          } else {
            setNotice(res?.message || 'Enter the 8-character reset code.');
          }
          setResetStep('confirm');
        } else {
          if (!resetCode.trim() || newResetPassword.length < 6) {
            setError('Enter the reset code and a new password (6+ characters).');
            setBusy(false);
            return;
          }
          await resetPassword(email.trim(), resetCode.trim(), newResetPassword);
          setNotice('Password reset complete. Sign in with your new password.');
          setForgotMode(false);
          setResetStep('request');
          setResetCode('');
          setNewResetPassword('');
          setPassword('');
        }
      } catch (e) {
        setError(formatMobileAuthError(e));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (tab === 'guest') {
      if (!guestName.trim()) {
        setError('Please enter a manager name.');
        return;
      }
      setBusy(true);
      try {
        await loginAsGuest(guestName.trim());
      } catch (e) {
        setError(formatMobileAuthError(e));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!email.trim() || !password) {
      setError('Email and password are required.');
      return;
    }
    if (tab === 'register' && !name.trim()) {
      setError('Manager display name is required.');
      return;
    }

    setBusy(true);
    try {
      if (tab === 'register') {
        await registerWithEmail(name.trim(), email.trim(), password);
      } else {
        await loginWithEmail(email.trim(), password);
      }
    } catch (e) {
      setError(formatMobileAuthError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            isTablet && styles.scrollTablet,
          ]}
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
              Shared real-time cricket auction across Web, Android &amp; iOS. Sign in once to join rooms and manage squads anywhere.
            </Text>
          </View>

          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                maxWidth: isTablet ? 480 : undefined,
              },
            ]}
          >
            {/* Auth Mode Tabs */}
            <View style={[styles.tabs, { backgroundColor: colors.surfaceAlt }]}>
              {(
                [
                  { id: 'login', label: 'Sign In' },
                  { id: 'register', label: 'Register' },
                  { id: 'guest', label: 'Guest' },
                ] as const
              ).map((item) => {
                const active = tab === item.id;
                return (
                  <TouchableOpacity
                    key={item.id}
                    onPress={() => {
                      setTab(item.id);
                      setForgotMode(false);
                      setResetStep('request');
                      setError(null);
                      setNotice(null);
                    }}
                    style={[
                      styles.tabBtn,
                      active && { backgroundColor: colors.primary },
                    ]}
                  >
                    <Text
                      style={[
                        styles.tabText,
                        { color: active ? colors.primaryText : colors.textMuted },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {tab === 'register' && (
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.textMuted }]}>MANAGER NAME</Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder="Vangimalla Roopeswara"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                  ]}
                />
              </View>
            )}

            {tab !== 'guest' ? (
              <>
                <View style={styles.field}>
                  <Text style={[styles.label, { color: colors.textMuted }]}>EMAIL</Text>
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    placeholder="manager@example.com"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.input,
                      { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                    ]}
                  />
                </View>

                {!(tab === 'login' && forgotMode) ? (
                  <View style={styles.field}>
                    <View style={styles.labelRow}>
                      <Text style={[styles.label, { color: colors.textMuted }]}>PASSWORD</Text>
                      {tab === 'login' && (
                        <TouchableOpacity
                          onPress={() => {
                            setForgotMode(true);
                            setResetStep('request');
                            setError(null);
                            setNotice(null);
                          }}
                        >
                          <Text style={[styles.forgotLink, { color: colors.accent }]}>
                            Forgot Password?
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                    <TextInput
                      value={password}
                      onChangeText={setPassword}
                      secureTextEntry
                      placeholder="Minimum 6 characters"
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.input,
                        { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                      ]}
                    />
                  </View>
                ) : (
                  resetStep === 'confirm' && (
                    <>
                      <View style={styles.field}>
                        <Text style={[styles.label, { color: colors.textMuted }]}>RESET CODE</Text>
                        <TextInput
                          value={resetCode}
                          onChangeText={(val) => setResetCode(val.toUpperCase())}
                          autoCapitalize="characters"
                          placeholder="e.g. A1B2C3D4"
                          placeholderTextColor={colors.textMuted}
                          style={[
                            styles.input,
                            { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                          ]}
                        />
                      </View>
                      <View style={styles.field}>
                        <Text style={[styles.label, { color: colors.textMuted }]}>NEW PASSWORD</Text>
                        <TextInput
                          value={newResetPassword}
                          onChangeText={setNewResetPassword}
                          secureTextEntry
                          placeholder="Minimum 6 characters"
                          placeholderTextColor={colors.textMuted}
                          style={[
                            styles.input,
                            { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                          ]}
                        />
                      </View>
                    </>
                  )
                )}
              </>
            ) : (
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.textMuted }]}>GUEST MANAGER NAME</Text>
                <TextInput
                  value={guestName}
                  onChangeText={setGuestName}
                  placeholder="Enter display name"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                  ]}
                />
              </View>
            )}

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
              onPress={handleSubmit}
              disabled={busy}
              style={[styles.submitBtn, { backgroundColor: colors.accent }]}
            >
              {busy ? (
                <ActivityIndicator color={colors.accentText} />
              ) : (
                <Text style={[styles.submitText, { color: colors.accentText }]}>
                  {tab === 'login' && forgotMode
                    ? resetStep === 'request'
                      ? 'Generate Reset Code'
                      : 'Update Password'
                    : tab === 'login'
                    ? 'Sign In'
                    : tab === 'register'
                    ? 'Create Manager Account'
                    : 'Continue as Guest'}
                </Text>
              )}
            </TouchableOpacity>

            {tab === 'login' && forgotMode && (
              <TouchableOpacity
                onPress={() => {
                  setForgotMode(false);
                  setResetStep('request');
                  setError(null);
                }}
                style={styles.backLinkBtn}
              >
                <Text style={[styles.backLinkText, { color: colors.textMuted }]}>
                  ← Back to Sign In
                </Text>
              </TouchableOpacity>
            )}

            {tab !== 'guest' && !(tab === 'login' && forgotMode) && (
              <>
                <View style={styles.dividerRow}>
                  <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
                  <Text style={[styles.dividerText, { color: colors.textMuted }]}>OR</Text>
                  <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
                </View>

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
                          ? 'Google Sign-In requires a development build (npx expo run:android or an EAS dev build). Google blocks Expo Go\'s exp:// redirect URI — please use Email/Password or Guest Sign-In in Expo Go.'
                          : Platform.OS === 'android'
                          ? 'To enable Google Sign-In on Android, add EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID (package app.iplauction.mobile + SHA-1) and EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID in mobile/.env, then rebuild with a dev build.'
                          : Platform.OS === 'ios'
                          ? 'To enable Google Sign-In on iOS, add EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID (bundle app.iplauction.mobile) and EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID in mobile/.env.'
                          : hasPlatformGoogleId
                          ? 'Google Sign-In requires a native dev build with platform OAuth Client ID.'
                          : 'Add EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID to mobile/.env to enable Google Sign-In.'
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
              </>
            )}

            <Text style={[styles.policyNotice, { color: colors.textMuted }]}>
              By continuing, you confirm you are at least 13 years old and acknowledge our{' '}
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
    maxWidth: 480,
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
  hero: { width: '100%', maxWidth: 480, marginBottom: 20 },
  brand: { fontSize: 34, fontWeight: '900', letterSpacing: -0.8 },
  subtitle: { fontSize: 13, lineHeight: 20, marginTop: 6 },
  card: {
    width: '100%',
    borderRadius: 24,
    borderWidth: 1,
    padding: 20,
    gap: 14,
  },
  tabs: { flexDirection: 'row', borderRadius: 14, padding: 4, gap: 4 },
  tabBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  tabText: { fontSize: 12, fontWeight: '800' },
  field: { gap: 6 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  forgotLink: { fontSize: 11, fontWeight: '800' },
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
  backLinkBtn: { alignItems: 'center', paddingVertical: 6 },
  backLinkText: { fontSize: 12, fontWeight: '700' },
  submitBtn: {
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  submitText: { fontSize: 14, fontWeight: '900', letterSpacing: 0.4 },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 2,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  googleBtn: {
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  googleText: { fontSize: 13, fontWeight: '700' },
  footer: { alignItems: 'center', marginTop: 28, gap: 4 },
  devCredit: { fontSize: 12, fontWeight: '800' },
  devSub: { fontSize: 10, textAlign: 'center' },
  policyNotice: { fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: 12 },
});
