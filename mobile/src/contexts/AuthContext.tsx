import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MOBILE_CONFIG } from '../config/env';
import {
  apiFetch,
  getAccessToken,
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
  user: MobileUser;
  loading: boolean;
  favoriteTeam: string;
  notificationsEnabled: boolean;
  expoPushToken: string | null;
  pushStatus: string;
  ensureCloudSession: (displayName?: string) => Promise<MobileUser>;
  updateDisplayName: (displayName: string) => Promise<void>;
  setFavoriteTeam: (teamId: string) => Promise<void>;
  setNotificationsEnabled: (enabled: boolean) => Promise<string>;
}

function buildDefaultLocalManager(displayName = 'Manager', existingId?: string): MobileUser {
  const id =
    existingId ||
    `local_guest_${Platform.OS}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    uid: id,
    displayName: displayName.trim() || 'Manager',
    email: null,
    isAnonymous: true,
    isGuest: true,
    roles: ['user'],
  };
}

const DEFAULT_USER = buildDefaultLocalManager('Manager', 'local_guest_boot');

const AuthContext = createContext<AuthContextValue>({
  user: DEFAULT_USER,
  loading: false,
  favoriteTeam: 'MI',
  notificationsEnabled: true,
  expoPushToken: null,
  pushStatus: 'idle',
  ensureCloudSession: async () => DEFAULT_USER,
  updateDisplayName: async () => {},
  setFavoriteTeam: async () => {},
  setNotificationsEnabled: async () => 'idle',
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<MobileUser>(DEFAULT_USER);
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
      // Offline or local-only manager session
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
        if (active && stored.user) {
          setUser(stored.user);
        } else {
          let localUser: MobileUser | null = null;
          if (pairs[2]?.[1]) {
            try {
              const parsed = JSON.parse(pairs[2][1]);
              if (parsed?.id) localUser = parsed;
            } catch {
              // Ignore corrupted local manager cache
            }
          }
          if (!localUser) {
            localUser = buildDefaultLocalManager('Manager');
            await AsyncStorage.setItem(LOCAL_MANAGER_KEY, JSON.stringify(localUser)).catch(() => {});
          }
          if (active) setUser(localUser);
        }

        if (stored.accessToken || stored.refreshToken) {
          if (!stored.accessToken && stored.refreshToken) {
            await refreshAuthTokens();
          }
          const me = await apiFetch<{ user: any }>('/api/auth/me').catch(() => null);
          if (active && me?.user) {
            const next = await saveAuthSession({ user: me.user });
            if (next) setUser(next);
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

  /**
   * Transparently provisions a backend guest session when the user enters a
   * cloud/multiplayer room so no sign-in or registration screen is ever required.
   */
  const ensureCloudSession = useCallback(
    async (displayName?: string): Promise<MobileUser> => {
      const cleanName = (displayName || user?.displayName || 'Manager').trim() || 'Manager';
      if (!MOBILE_CONFIG.isBackendConfigured) {
        return user;
      }

      const token = await getAccessToken();
      if (token && user && !user.id.startsWith('local_guest_')) {
        return user;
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
      if (!saved) {
        return user;
      }
      setUser(saved);
      await AsyncStorage.setItem(LOCAL_MANAGER_KEY, JSON.stringify(saved)).catch(() => {});
      return saved;
    },
    [user]
  );

  const updateDisplayName = async (displayName: string) => {
    const cleanName = displayName.trim();
    if (!cleanName) return;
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

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        favoriteTeam,
        notificationsEnabled,
        expoPushToken,
        pushStatus,
        ensureCloudSession,
        updateDisplayName,
        setFavoriteTeam,
        setNotificationsEnabled,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
