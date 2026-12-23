
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  apiFetch,
  clearAuthSession,
  getAccessToken,
  getRefreshToken,
  getStoredUser,
  normalizeUser,
  refreshAuthTokens,
  setAuthSession,
  subscribeAuthSession,
} from '../lib/backendClient';

export function formatAuthError(error) {
  if (!error) return 'Authentication failed. Please try again.';

  const msg = error?.message || '';
  const code = error?.code || '';

  if (code === 'EMAIL_TAKEN' || code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Try signing in instead.';
  }

  if (
    code === 'INVALID_CREDENTIALS' ||
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Invalid email or password. Please check your credentials and try again.';
  }

  if (code === 'ACCOUNT_LINK_REQUIRED') {
    return 'An account with this email already exists. Sign in using your existing account before linking Google.';
  }

  if (code === 'GOOGLE_TOKEN_INVALID') {
    return 'Google sign-in could not be verified. Please try again.';
  }

  if (code === 'GOOGLE_AUTH_NOT_CONFIGURED') {
    return 'Google sign-in is not configured on the server yet.';
  }

  if (code === 'VALIDATION_ERROR') {
    return msg || 'Please enter valid authentication details.';
  }

  if (code === 'RATE_LIMITED' || error?.status === 429) {
    return 'Too many attempts. Please wait a moment and try again.';
  }

  if (code === 'NETWORK_ERROR' || error?.isNetwork) {
    return 'Cannot reach the IPL Auction backend server. Please try again later.';
  }

  return msg || 'Authentication failed. Please try again.';
}

const LOCAL_MANAGER_KEY = 'ipl_auction_web_local_manager';

function getOrCreateLocalManager() {
  try {
    const raw = localStorage.getItem(LOCAL_MANAGER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.uid) return parsed;
    }
  } catch {
    // Ignore storage parse error
  }
  const id = `local_guest_web_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const localUser = {
    id,
    uid: id,
    email: null,
    displayName: 'Manager',
    isAnonymous: true,
    isGuest: true,
    roles: ['user'],
  };
  try {
    localStorage.setItem(LOCAL_MANAGER_KEY, JSON.stringify(localUser));
  } catch {
    // Ignore quota errors
  }
  return localUser;
}

const AuthContext = createContext({
  user: null,
  loading: false,
  ensureCloudSession: async () => null,
  loginWithGoogle: async () => {},
  loginAsGuest: async () => {},
  loginWithEmail: async () => {},
  registerWithEmail: async () => {},
  updateDisplayName: async () => {},
  changePassword: async () => {},
  forgotPassword: async () => ({}),
  resetPassword: async () => ({}),
  logout: async () => {},
  deleteAccount: async () => {},
});

export const useAuth = () => {
  const context = useContext(AuthContext);
  return context || {};
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => getStoredUser() || getOrCreateLocalManager());
  const [loading, setLoading] = useState(() => {
    const cached = getStoredUser();
    const hasAccess = Boolean(getAccessToken());
    const hasRefresh = Boolean(getRefreshToken());
    return !cached && (hasAccess || hasRefresh);
  });

  useEffect(() => {
    const unsubscribe = subscribeAuthSession((nextUser) => {
      setUser(nextUser || getOrCreateLocalManager());
    });

    let active = true;

    (async () => {
      try {
        const hasAccess = Boolean(getAccessToken());
        const hasRefresh = Boolean(getRefreshToken());

        if (!hasAccess && !hasRefresh) {
          if (active) {
            setUser((prev) => prev || getOrCreateLocalManager());
            setLoading(false);
          }
          return;
        }

        if (!hasAccess && hasRefresh) {
          await refreshAuthTokens();
        }

        const me = await apiFetch('/api/auth/me', {}, { timeoutMs: 8000 });

        if (active && me?.user) {
          const synced = setAuthSession({ user: me.user });
          setUser(synced);
        }
      } catch (err) {
        if (err?.status === 401 || !getAccessToken()) {
          if (active) setUser(getOrCreateLocalManager());
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Google Identity Services returns an ID token credential.
  // The backend verifies the token and creates the normal IPL session.
  const loginWithGoogle = useCallback(async (credential) => {
    if (!credential || typeof credential !== 'string') {
      throw new Error('A valid Google credential is required.');
    }

    const res = await apiFetch('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({
        credential,
        platform: 'web',
      }),
    });

    if (!res?.accessToken || !res?.refreshToken || !res?.user) {
      throw new Error('Google sign-in returned an incomplete session.');
    }

    const nextUser = setAuthSession({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
      user: res.user,
    });

    setUser(nextUser);
    return nextUser;
  }, []);

  const loginAsGuest = useCallback(async (displayName) => {
    const cleanName = (displayName || '').trim() || 'Guest Manager';

    const res = await apiFetch('/api/auth/guest', {
      method: 'POST',
      body: JSON.stringify({
        displayName: cleanName,
        platform: 'web',
      }),
    });

    const nextUser = setAuthSession({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
      user: res.user,
    });

    setUser(nextUser);
    return nextUser;
  }, []);

  const ensureCloudSession = useCallback(async (displayName) => {
    const cleanName = (displayName || user?.displayName || 'Manager').trim() || 'Manager';
    const token = getAccessToken();
    if (token && user && !String(user.uid || '').startsWith('local_guest_')) {
      return user;
    }
    const nextUser = await loginAsGuest(cleanName);
    try {
      localStorage.setItem(LOCAL_MANAGER_KEY, JSON.stringify(nextUser));
    } catch {
      // Ignore storage error
    }
    return nextUser;
  }, [user, loginAsGuest]);

  const loginWithEmail = useCallback(async (email, password) => {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: (email || '').trim(),
        password,
        deviceInfo: 'web-browser',
      }),
    });

    const nextUser = setAuthSession({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
      user: res.user,
    });

    setUser(nextUser);
    return nextUser;
  }, []);

  const registerWithEmail = useCallback(async (displayName, email, password) => {
    const cleanEmail = (email || '').trim();
    const cleanName =
      (displayName || '').trim() ||
      cleanEmail.split('@')[0] ||
      'Manager';

    const res = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        displayName: cleanName,
        email: cleanEmail,
        password,
        platform: 'web',
      }),
    });

    const nextUser = setAuthSession({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
      user: res.user,
    });

    setUser(nextUser);
    return nextUser;
  }, []);

  const updateDisplayName = useCallback(async (displayName) => {
    const cleanName = (displayName || '').trim();

    if (!cleanName || !user) return user;

    if (String(user.uid || '').startsWith('local_guest_')) {
      const updated = { ...user, displayName: cleanName };
      try {
        localStorage.setItem(LOCAL_MANAGER_KEY, JSON.stringify(updated));
      } catch {
        // Ignore storage error
      }
      setUser(updated);
      return updated;
    }

    await apiFetch('/api/users/profile', {
      method: 'PUT',
      body: JSON.stringify({
        displayName: cleanName,
      }),
    });

    const nextUser = setAuthSession({
      user: normalizeUser({
        ...user,
        displayName: cleanName,
      }),
    });

    setUser(nextUser);
    return nextUser;
  }, [user]);

  const changePassword = useCallback(async (currentPassword, newPassword) => {
    const res = await apiFetch('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({
        currentPassword,
        newPassword,
      }),
    });

    const nextUser = setAuthSession({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
      user: res.user,
    });

    setUser(nextUser);
    return nextUser;
  }, []);

  const forgotPassword = useCallback(async (email) => {
    return apiFetch('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({
        email: (email || '').trim(),
      }),
    });
  }, []);

  const resetPassword = useCallback(async (email, resetToken, newPassword) => {
    return apiFetch('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({
        email: (email || '').trim(),
        resetToken: (resetToken || '').trim(),
        newPassword,
      }),
    });
  }, []);

  const logout = useCallback(async () => {
    const refreshToken = getRefreshToken();

    try {
      if (refreshToken) {
        await apiFetch('/api/auth/logout', {
          method: 'POST',
          body: JSON.stringify({
            refreshToken,
          }),
        });
      }
    } catch {
      // Clear local session regardless of network state.
    } finally {
      clearAuthSession();
      setUser(null);
    }
  }, []);

  const deleteAccount = useCallback(async (payload = {}) => {
    await apiFetch('/api/users/me', {
      method: 'DELETE',
      body: JSON.stringify(payload),
    });

    clearAuthSession();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      ensureCloudSession,
      loginWithGoogle,
      loginAsGuest,
      loginWithEmail,
      registerWithEmail,
      updateDisplayName,
      changePassword,
      forgotPassword,
      resetPassword,
      logout,
      deleteAccount,
    }),
    [
      user,
      loading,
      ensureCloudSession,
      loginWithGoogle,
      loginAsGuest,
      loginWithEmail,
      registerWithEmail,
      updateDisplayName,
      changePassword,
      forgotPassword,
      resetPassword,
      logout,
      deleteAccount,
    ]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};
