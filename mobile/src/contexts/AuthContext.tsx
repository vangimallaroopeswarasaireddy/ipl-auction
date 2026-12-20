import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MOBILE_CONFIG } from '../config/env';
import {
  apiFetch,
  clearAuthSession,
  getRefreshToken,
  loadStoredSession,
  MobileUser,
  refreshAuthTokens,
  saveAuthSession,
} from '../services/backendClient';
import { fetchUserProfile, saveUserProfile } from '../services/directoryApi';
import {
  registerForPushNotificationsAsync,
  disablePushNotifications,
} from '../services/notifications';
import { useAppTheme } from '../theme/ThemeProvider';

const FAVORITE_TEAM_KEY = 'ipl_auction_mobile_fav_team';
const NOTIF_PREF_KEY = 'ipl_auction_mobile_notif_enabled';

interface AuthContextValue {
  user: MobileUser | null;
  loading: boolean;
  favoriteTeam: string;
  notificationsEnabled: boolean;
  expoPushToken: string | null;
  pushStatus: string;
  loginWithEmail: (email: string, password: string) => Promise<MobileUser>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<MobileUser>;
  loginWithGoogleIdToken: (idToken: string) => Promise<MobileUser>;
  loginAsGuest: (displayName: string) => Promise<MobileUser>;
  updateDisplayName: (displayName: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<MobileUser>;
  forgotPassword: (email: string) => Promise<{ success: boolean; message: string; devResetToken?: string }>;
  resetPassword: (email: string, resetToken: string, newPassword: string) => Promise<{ success: boolean; message: string }>;
  setFavoriteTeam: (teamId: string) => Promise<void>;
  setNotificationsEnabled: (enabled: boolean) => Promise<string>;
  logout: () => Promise<void>;
  deleteAccount: (payload?: { password?: string; confirm?: string }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  favoriteTeam: 'MI',
  notificationsEnabled: true,
  expoPushToken: null,
  pushStatus: 'idle',
  loginWithEmail: async () => {
    throw new Error('AuthProvider not mounted');
  },
  registerWithEmail: async () => {
    throw new Error('AuthProvider not mounted');
  },
  loginWithGoogleIdToken: async () => {
    throw new Error('AuthProvider not mounted');
  },
  loginAsGuest: async () => {
    throw new Error('AuthProvider not mounted');
  },
  updateDisplayName: async () => {},
  changePassword: async () => {
    throw new Error('AuthProvider not mounted');
  },
  forgotPassword: async () => ({ success: false, message: 'AuthProvider not mounted' }),
  resetPassword: async () => ({ success: false, message: 'AuthProvider not mounted' }),
  setFavoriteTeam: async () => {},
  setNotificationsEnabled: async () => 'idle',
  logout: async () => {},
  deleteAccount: async () => {
    throw new Error('AuthProvider not mounted');
  },
});

export function formatMobileAuthError(err: any): string {
  const code = err?.code || '';
  if (code === 'EMAIL_TAKEN') {
    return 'This email is already registered. Please sign in instead.';
  }
  if (code === 'INVALID_CREDENTIALS') {
    return 'Incorrect email or password.';
  }
  if (code === 'VALIDATION_ERROR') {
    return err?.message || 'Enter a valid email and password (minimum 6 characters).';
  }
  if (code === 'NETWORK_ERROR' || err?.status === 0) {
    return 'Cannot reach the IPL Auction backend server. Check EXPO_PUBLIC_API_URL.';
  }
  if (err?.status === 429) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  return err?.message || 'Authentication failed. Please try again.';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<MobileUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [favoriteTeam, setFavoriteTeamState] = useState('MI');
  const [notificationsEnabled, setNotificationsEnabledState] = useState(true);
  const [expoPushToken, setExpoPushToken] = useState<string | null>(null);
  const [pushStatus, setPushStatus] = useState('idle');
  const { mode, setMode } = useAppTheme();

  const syncRemoteProfile = useCallback(async () => {
    try {
      const remoteProfile = await fetchUserProfile();
      const fav = remoteProfile?.favorite_team_id || remoteProfile?.favorite_team;
      if (fav) {
        setFavoriteTeamState(fav);
        AsyncStorage.setItem(FAVORITE_TEAM_KEY, fav).catch(() => {});
      }
      if (remoteProfile?.theme_preference === 'light' || remoteProfile?.theme_preference === 'dark') {
        setMode(remoteProfile.theme_preference).catch(() => {});
      }
      if (remoteProfile?.notifications_enabled !== undefined) {
        setNotificationsEnabledState(Boolean(remoteProfile.notifications_enabled));
      }
    } catch {
      // Offline or local-only guest session
    }
  }, [setMode]);

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const pairs = await AsyncStorage.multiGet([FAVORITE_TEAM_KEY, NOTIF_PREF_KEY]);
        if (active) {
          if (pairs[0]?.[1]) setFavoriteTeamState(pairs[0][1]);
          if (pairs[1]?.[1] === 'false') setNotificationsEnabledState(false);
        }

        const stored = await loadStoredSession();
        if (active && stored.user) {
          setUser(stored.user);
        }

        if (stored.accessToken || stored.refreshToken) {
          if (!stored.accessToken && stored.refreshToken) {
            await refreshAuthTokens();
          }
          const me = await apiFetch<{ user: any }>('/api/auth/me').catch(() => null);
          if (active && me?.user) {
            const next = await saveAuthSession({ user: me.user });
            setUser(next);
            await syncRemoteProfile();
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [syncRemoteProfile]);

  const loginWithEmail = async (email: string, password: string) => {
    const res = await apiFetch<{ accessToken: string; refreshToken: string; user: any }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          password,
          deviceInfo: `mobile-${Platform.OS}`,
        }),
      }
    );
    const saved = await saveAuthSession({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
      user: res.user,
    });
    if (!saved) throw new Error('Failed to store user session');
    setUser(saved);
    await syncRemoteProfile();
    return saved;
  };

  const registerWithEmail = async (name: string, email: string, password: string) => {
    const cleanEmail = email.trim();
    const cleanName = name.trim() || cleanEmail.split('@')[0];
    const res = await apiFetch<{ accessToken: string; refreshToken: string; user: any }>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify({
          displayName: cleanName,
          email: cleanEmail,
          password,
          favoriteTeam,
          platform: Platform.OS === 'ios' ? 'ios' : 'android',
        }),
      }
    );
    const saved = await saveAuthSession({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
      user: res.user,
    });
    if (!saved) throw new Error('Failed to create user session');
    setUser(saved);
    await saveUserProfile({
      displayName: cleanName,
      favoriteTeam,
      themePreference: mode,
      notificationsEnabled,
    }).catch(() => {});
    return saved;
  };

  const loginWithGoogleIdToken = async (idToken: string) => {
    const cleanToken = String(idToken || '').trim();
    if (!cleanToken) {
      throw new Error('Google Sign-In did not return an ID token.');
    }
    const res = await apiFetch<{ accessToken: string; refreshToken: string; user: any }>(
      '/api/auth/google',
      {
        method: 'POST',
        body: JSON.stringify({
          credential: cleanToken,
          platform: Platform.OS === 'ios' ? 'ios' : 'android',
        }),
      }
    );
    const saved = await saveAuthSession({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
      user: res.user,
    });
    if (!saved) throw new Error('Failed to store Google user session');
    setUser(saved);
    await syncRemoteProfile();
    return saved;
  };

  const loginAsGuest = async (displayName: string) => {
    const cleanName = displayName.trim() || 'Manager';
    if (!MOBILE_CONFIG.isBackendConfigured) {
      // Allow local offline solo mode demo cleanly when backend URL is not yet set
      const offlineUser: MobileUser = {
        id: `local_guest_${Date.now()}`,
        uid: `local_guest_${Date.now()}`,
        displayName: cleanName,
        email: null,
        isAnonymous: true,
        isGuest: true,
        roles: ['user'],
      };
      setUser(offlineUser);
      return offlineUser;
    }

    const res = await apiFetch<{ accessToken: string; refreshToken: string; user: any }>(
      '/api/auth/guest',
      {
        method: 'POST',
        body: JSON.stringify({
          displayName: cleanName,
          platform: Platform.OS === 'ios' ? 'ios' : 'android',
        }),
      }
    );
    const saved = await saveAuthSession({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
      user: res.user,
    });
    if (!saved) throw new Error('Failed to start guest session');
    setUser(saved);
    return saved;
  };

  const updateDisplayName = async (displayName: string) => {
    const cleanName = displayName.trim();
    if (!cleanName || !user) return;
    if (!user.id.startsWith('local_guest_')) {
      await saveUserProfile({
        displayName: cleanName,
        favoriteTeam,
        themePreference: mode,
        notificationsEnabled,
      });
    }
    const updated = { ...user, displayName: cleanName };
    setUser(updated);
    await saveAuthSession({ user: updated });
  };

  const setFavoriteTeam = useCallback(
    async (teamId: string) => {
      setFavoriteTeamState(teamId);
      await AsyncStorage.setItem(FAVORITE_TEAM_KEY, teamId).catch(() => {});
      if (user && !user.id.startsWith('local_guest_')) {
        await saveUserProfile({
          displayName: user.displayName,
          favoriteTeam: teamId,
          themePreference: mode,
          notificationsEnabled,
        });
      }
    },
    [user, mode, notificationsEnabled]
  );

  const setNotificationsEnabled = useCallback(
    async (enabled: boolean) => {
      setNotificationsEnabledState(enabled);
      await AsyncStorage.setItem(NOTIF_PREF_KEY, String(enabled)).catch(() => {});
      if (enabled) {
        const result = await registerForPushNotificationsAsync(user?.uid);
        setExpoPushToken(result.token);
        setPushStatus(result.message || result.status);
        return result.status;
      } else {
        await disablePushNotifications(expoPushToken);
        setExpoPushToken(null);
        setPushStatus('disabled');
        return 'disabled';
      }
    },
    [user?.uid, expoPushToken]
  );

  const changePassword = async (currentPassword: string, newPassword: string) => {
    const res = await apiFetch<{ accessToken: string; refreshToken: string; user: any }>(
      '/api/auth/change-password',
      {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      }
    );
    const saved = await saveAuthSession({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
      user: res.user,
    });
    if (!saved) throw new Error('Failed to rotate credentials');
    setUser(saved);
    return saved;
  };

  const forgotPassword = async (email: string) => {
    return apiFetch<{ success: boolean; message: string; devResetToken?: string }>(
      '/api/auth/forgot-password',
      {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      }
    );
  };

  const resetPassword = async (email: string, resetToken: string, newPassword: string) => {
    return apiFetch<{ success: boolean; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({
        email: email.trim(),
        resetToken: resetToken.trim(),
        newPassword,
      }),
    });
  };

  const logout = async () => {
    if (expoPushToken) {
      await disablePushNotifications(expoPushToken);
    }
    const rt = await getRefreshToken();
    if (rt) {
      await apiFetch('/api/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: rt }),
      }).catch(() => {});
    }
    await clearAuthSession();
    setUser(null);
  };

  const deleteAccount = async (payload: { password?: string; confirm?: string } = {}) => {
    await apiFetch('/api/users/me', {
      method: 'DELETE',
      body: JSON.stringify(payload),
    });
    await AsyncStorage.multiRemove([FAVORITE_TEAM_KEY, NOTIF_PREF_KEY]).catch(() => {});
    await clearAuthSession();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        favoriteTeam,
        notificationsEnabled,
        expoPushToken,
        pushStatus,
        loginWithEmail,
        registerWithEmail,
        loginWithGoogleIdToken,
        loginAsGuest,
        updateDisplayName,
        changePassword,
        forgotPassword,
        resetPassword,
        setFavoriteTeam,
        setNotificationsEnabled,
        logout,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
