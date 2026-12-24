import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MOBILE_CONFIG } from '../config/env';
import {
  apiFetch,
  clearAuthSession,
  getAccessToken,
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
const LOCAL_MANAGER_KEY = 'ipl_auction_mobile_local_manager';

interface AuthContextValue {
  user: MobileUser | null;
  loading: boolean;
  favoriteTeam: string;
  notificationsEnabled: boolean;
  expoPushToken: string | null;
  pushStatus: string;
  loginWithGoogleIdToken: (idToken: string) => Promise<MobileUser>;
  loginAsGuest: (displayName: string) => Promise<MobileUser>;
  ensureCloudSession: (displayName?: string) => Promise<MobileUser>;
  updateDisplayName: (displayName: string) => Promise<void>;
  setFavoriteTeam: (teamId: string) => Promise<void>;
  setNotificationsEnabled: (enabled: boolean) => Promise<string>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  favoriteTeam: 'MI',
  notificationsEnabled: true,
  expoPushToken: null,
  pushStatus: 'idle',
  loginWithGoogleIdToken: async () => {
    throw new Error('AuthProvider not mounted');
  },
  loginAsGuest: async () => {
    throw new Error('AuthProvider not mounted');
  },
  ensureCloudSession: async () => {
    throw new Error('AuthProvider not mounted');
  },
  updateDisplayName: async () => {},
  setFavoriteTeam: async () => {},
  setNotificationsEnabled: async () => 'idle',
  logout: async () => {},
});

export function formatMobileAuthError(err: any): string {
  const code = err?.code || '';
  if (code === 'REQUEST_TIMEOUT' || err?.isTimeout) {
    return 'Server is waking up. Please wait a few seconds and tap again.';
  }
  if (code === 'NETWORK_ERROR' || err?.status === 0) {
    return 'Cannot reach the IPL Auction backend server. Check your internet connection.';
  }
  if (err?.status === 429) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  return err?.message || 'Sign-in failed. Please try again.';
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
        const pairs = await AsyncStorage.multiGet([
          FAVORITE_TEAM_KEY,
          NOTIF_PREF_KEY,
          LOCAL_MANAGER_KEY,
        ]);
        if (active) {
          if (pairs[0]?.[1]) setFavoriteTeamState(pairs[0][1]);
          if (pairs[1]?.[1] === 'false') setNotificationsEnabledState(false);
        }

        const stored = await loadStoredSession();
        let hasCachedUser = false;
        if (active && stored.user) {
          setUser(stored.user);
          hasCachedUser = true;
        } else if (active && pairs[2]?.[1]) {
          try {
            const parsed = JSON.parse(pairs[2][1]);
            if (parsed?.id) {
              setUser(parsed);
              hasCachedUser = true;
            }
          } catch {
            // Ignore corrupted local guest cache
          }
        }

        // Unblock the UI immediately when we have a cached user; verify session in background.
        if (active && hasCachedUser) {
          setLoading(false);
        }

        if (stored.accessToken || stored.refreshToken) {
          if (!stored.accessToken && stored.refreshToken) {
            await refreshAuthTokens();
          }
          const me = await apiFetch<{ user: any }>('/api/auth/me', {}, { timeoutMs: 6000 }).catch(() => null);
          if (active && me?.user) {
            const next = await saveAuthSession({ user: me.user });
            if (next) setUser(next);
            void syncRemoteProfile();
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
      },
      { timeoutMs: 45_000 }
    );
    const saved = await saveAuthSession({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
      user: res.user,
    });
    if (!saved) throw new Error('Failed to store Google user session');
    setUser(saved);
    await AsyncStorage.setItem(LOCAL_MANAGER_KEY, JSON.stringify(saved)).catch(() => {});
    await syncRemoteProfile();
    return saved;
  };

  const loginAsGuest = async (displayName: string) => {
    const cleanName = displayName.trim() || 'IPL Fan';
    if (!MOBILE_CONFIG.isBackendConfigured) {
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
      await AsyncStorage.setItem(LOCAL_MANAGER_KEY, JSON.stringify(offlineUser)).catch(() => {});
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
      },
      { timeoutMs: 45_000 }
    );
    const saved = await saveAuthSession({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
      user: res.user,
    });
    if (!saved) throw new Error('Failed to start guest session');
    setUser(saved);
    await AsyncStorage.setItem(LOCAL_MANAGER_KEY, JSON.stringify(saved)).catch(() => {});
    return saved;
  };

  const ensureCloudSession = useCallback(
    async (displayName?: string): Promise<MobileUser> => {
      const cleanName = (displayName || user?.displayName || 'IPL Fan').trim() || 'IPL Fan';
      if (!MOBILE_CONFIG.isBackendConfigured && user) {
        return user;
      }

      const token = await getAccessToken();
      if (token && user && !user.id.startsWith('local_guest_')) {
        return user;
      }

      return loginAsGuest(cleanName);
    },
    [user]
  );

  const updateDisplayName = async (displayName: string) => {
    const cleanName = displayName.trim();
    if (!cleanName || !user) return;
    if (!user.id.startsWith('local_guest_')) {
      await saveUserProfile({
        displayName: cleanName,
        favoriteTeam,
        themePreference: mode,
        notificationsEnabled,
      }).catch(() => {});
    }
    const updated = { ...user, displayName: cleanName };
    setUser(updated);
    await AsyncStorage.setItem(LOCAL_MANAGER_KEY, JSON.stringify(updated)).catch(() => {});
    if (!user.id.startsWith('local_guest_')) {
      await saveAuthSession({ user: updated });
    }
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
        }).catch(() => {});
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
    await AsyncStorage.removeItem(LOCAL_MANAGER_KEY).catch(() => {});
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
        loginWithGoogleIdToken,
        loginAsGuest,
        ensureCloudSession,
        updateDisplayName,
        setFavoriteTeam,
        setNotificationsEnabled,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
