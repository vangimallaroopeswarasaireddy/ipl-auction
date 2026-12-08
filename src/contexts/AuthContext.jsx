import React, { createContext, useContext, useEffect, useState } from 'react';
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
  if (code === 'INVALID_CREDENTIALS' || code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Invalid email or password. Please check your credentials and try again.';
  }
  if (code === 'VALIDATION_ERROR') {
    return msg || 'Please enter a valid email and password (minimum 6 characters).';
  }
  if (code === 'RATE_LIMITED' || error?.status === 429) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (code === 'NETWORK_ERROR' || error?.isNetwork) {
    return 'Cannot reach the IPL Auction backend server. Make sure it is running.';
  }
  return msg || 'Authentication failed. Please try again.';
}

const AuthContext = createContext({
  user: null,
  loading: true,
  loginWithGoogle: async () => {},
  loginAsGuest: async () => {},
  loginWithEmail: async () => {},
  registerWithEmail: async () => {},
  updateDisplayName: async () => {},
  changePassword: async () => {},
  forgotPassword: async () => ({}),
  resetPassword: async () => ({}),
  logout: async () => {},
});

export const useAuth = () => {
  const context = useContext(AuthContext);
  return context || {};
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => getStoredUser());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = subscribeAuthSession((nextUser) => {
      setUser(nextUser);
    });

    let active = true;
    (async () => {
      try {
        const hasAccess = Boolean(getAccessToken());
        const hasRefresh = Boolean(getRefreshToken());
        if (!hasAccess && !hasRefresh) {
          if (active) setLoading(false);
          return;
        }
        if (!hasAccess && hasRefresh) {
          await refreshAuthTokens();
        }
        const me = await apiFetch('/api/auth/me');
        if (active && me?.user) {
          const synced = setAuthSession({ user: me.user });
          setUser(synced);
        }
      } catch {
        if (!getAccessToken() && active) {
          setUser(null);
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

  const loginWithGoogle = async () => {
    throw new Error('Use Email/Password or Guest Sign-In to connect to the IPL Auction server.');
  };

  const loginAsGuest = async (displayName) => {
    const cleanName = (displayName || '').trim() || 'Guest Manager';
    const res = await apiFetch('/api/auth/guest', {
      method: 'POST',
      body: JSON.stringify({ displayName: cleanName, platform: 'web' }),
    });
    const nextUser = setAuthSession({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
      user: res.user,
    });
    setUser(nextUser);
    return nextUser;
  };

  const loginWithEmail = async (email, password) => {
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
  };

  const registerWithEmail = async (displayName, email, password) => {
    const cleanEmail = (email || '').trim();
    const cleanName = (displayName || '').trim() || cleanEmail.split('@')[0] || 'Manager';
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
  };

  const updateDisplayName = async (displayName) => {
    const cleanName = (displayName || '').trim();
    if (!cleanName || !user) return user;
    await apiFetch('/api/users/profile', {
      method: 'PUT',
      body: JSON.stringify({ displayName: cleanName }),
    });
    const nextUser = setAuthSession({
      user: normalizeUser({ ...user, displayName: cleanName }),
    });
    setUser(nextUser);
    return nextUser;
  };

  const changePassword = async (currentPassword, newPassword) => {
    const res = await apiFetch('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const nextUser = setAuthSession({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
      user: res.user,
    });
    setUser(nextUser);
    return nextUser;
  };

  const forgotPassword = async (email) => {
    return apiFetch('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email: (email || '').trim() }),
    });
  };

  const resetPassword = async (email, resetToken, newPassword) => {
    return apiFetch('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({
        email: (email || '').trim(),
        resetToken: (resetToken || '').trim(),
        newPassword,
      }),
    });
  };

  const logout = async () => {
    const refreshToken = getRefreshToken();
    try {
      if (refreshToken) {
        await apiFetch('/api/auth/logout', {
          method: 'POST',
          body: JSON.stringify({ refreshToken }),
        });
      }
    } catch {
      // Clear local session regardless of network state
    } finally {
      clearAuthSession();
      setUser(null);
    }
  };

  const deleteAccount = async (payload = {}) => {
    await apiFetch('/api/users/me', {
      method: 'DELETE',
      body: JSON.stringify(payload),
    });
    clearAuthSession();
    setUser(null);
  };

  const value = {
    user,
    loading,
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
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};
