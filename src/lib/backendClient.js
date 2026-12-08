/**
 * Independent Backend Client (REST + WebSocket + Rotating JWT Auth)
 * Connects Web application to the owned Node.js + Express + WebSocket + PostgreSQL server.
 */

const rawEnv =
  typeof import.meta !== 'undefined' && import.meta.env
    ? import.meta.env
    : typeof process !== 'undefined' && process.env
    ? process.env
    : {};

export const API_BASE_URL = String(rawEnv.VITE_API_URL || '').replace(/\/+$/, '');

export function getWsBaseUrl() {
  if (rawEnv.VITE_WS_URL) {
    return String(rawEnv.VITE_WS_URL).replace(/\/+$/, '');
  }
  if (API_BASE_URL) {
    return API_BASE_URL.replace(/^http(s?):\/\//i, (_, s) => (s ? 'wss://' : 'ws://'));
  }
  if (typeof window !== 'undefined' && window.location) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}`;
  }
  return 'ws://localhost:4000';
}

const ACCESS_TOKEN_KEY = 'ipl_auction_access_token';
const REFRESH_TOKEN_KEY = 'ipl_auction_refresh_token';
const USER_KEY = 'ipl_auction_auth_user';

const authListeners = new Set();
let serverTimeOffsetMs = 0;
let refreshPromise = null;

function readStorage(key) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (value === null || value === undefined) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore private mode storage errors
  }
}

export function normalizeUser(rawUser) {
  if (!rawUser) return null;
  const id = rawUser.id || rawUser.uid;
  if (!id) return null;
  return {
    ...rawUser,
    id,
    uid: id,
    displayName: rawUser.displayName || rawUser.display_name || 'Manager',
    isAnonymous: Boolean(rawUser.isGuest ?? rawUser.is_guest ?? rawUser.isAnonymous),
    isGuest: Boolean(rawUser.isGuest ?? rawUser.is_guest ?? rawUser.isAnonymous),
    roles: Array.isArray(rawUser.roles) ? rawUser.roles : ['user'],
  };
}

export function getAccessToken() {
  return readStorage(ACCESS_TOKEN_KEY);
}

export function getRefreshToken() {
  return readStorage(REFRESH_TOKEN_KEY);
}

export function getStoredUser() {
  const raw = readStorage(USER_KEY);
  if (!raw) return null;
  try {
    return normalizeUser(JSON.parse(raw));
  } catch {
    return null;
  }
}

function notifyAuthListeners(user) {
  for (const listener of authListeners) {
    try {
      listener(user);
    } catch {
      // Non-fatal subscriber error
    }
  }
}

export function setAuthSession({ accessToken, refreshToken, user }) {
  if (accessToken !== undefined) writeStorage(ACCESS_TOKEN_KEY, accessToken);
  if (refreshToken !== undefined) writeStorage(REFRESH_TOKEN_KEY, refreshToken);
  const normalized = user !== undefined ? normalizeUser(user) : getStoredUser();
  if (user !== undefined) {
    writeStorage(USER_KEY, normalized ? JSON.stringify(normalized) : null);
  }
  notifyAuthListeners(normalized);
  return normalized;
}

export function clearAuthSession() {
  writeStorage(ACCESS_TOKEN_KEY, null);
  writeStorage(REFRESH_TOKEN_KEY, null);
  writeStorage(USER_KEY, null);
  notifyAuthListeners(null);
}

export function subscribeAuthSession(callback) {
  authListeners.add(callback);
  return () => authListeners.delete(callback);
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === USER_KEY || event.key === ACCESS_TOKEN_KEY) {
      notifyAuthListeners(getStoredUser());
    }
  });
}

export function updateServerTimeOffset(serverTimeMs) {
  if (typeof serverTimeMs === 'number' && Number.isFinite(serverTimeMs) && serverTimeMs > 0) {
    serverTimeOffsetMs = serverTimeMs - Date.now();
  }
}

export function getSyncedServerTime() {
  return Date.now() + serverTimeOffsetMs;
}

export function getServerTimeOffset() {
  return serverTimeOffsetMs;
}

export async function refreshAuthTokens() {
  if (refreshPromise) return refreshPromise;

  const rt = getRefreshToken();
  if (!rt) {
    clearAuthSession();
    return null;
  }

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-IPL-Auction-Client': 'ipl-auction-web',
        },
        body: JSON.stringify({ refreshToken: rt }),
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.accessToken) {
        clearAuthSession();
        return null;
      }

      return setAuthSession({
        accessToken: body.accessToken,
        refreshToken: body.refreshToken || rt,
        user: body.user,
      });
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

/**
 * Authenticated JSON API request helper with automatic 401 token refresh.
 */
export async function apiFetch(endpoint, options = {}, { _retried = false } = {}) {
  const url = `${API_BASE_URL}${endpoint}`;
  const method = (options.method || 'GET').toUpperCase();
  const hasBody = options.body !== undefined && options.body !== null;
  const token = getAccessToken();

  let response;
  try {
    response = await fetch(url, {
      ...options,
      method,
      headers: {
        'X-IPL-Auction-Client': 'ipl-auction-web',
        ...(hasBody && typeof options.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });
  } catch {
    const err = new Error('Network offline or backend server unreachable.');
    err.status = 0;
    err.code = 'NETWORK_ERROR';
    err.isNetwork = true;
    throw err;
  }

  if (
    response.status === 401 &&
    !_retried &&
    !endpoint.startsWith('/api/auth/login') &&
    !endpoint.startsWith('/api/auth/register') &&
    !endpoint.startsWith('/api/auth/refresh')
  ) {
    const refreshed = await refreshAuthTokens();
    if (refreshed) {
      return apiFetch(endpoint, options, { _retried: true });
    }
  }

  let body = {};
  try {
    body = await response.json();
  } catch {
    body = {};
  }

  if (typeof body?.serverTime === 'number') {
    updateServerTimeOffset(body.serverTime);
  }

  if (!response.ok) {
    const err = new Error(body.error || `Request failed (${response.status})`);
    err.status = response.status;
    err.code = body.code || response.status;
    err.details = body.details;
    throw err;
  }

  return body;
}

/**
 * Connect an authenticated WebSocket subscription to a specific auction room.
 * Automatically pings every 15s for clock-offset sync and reconnects with backoff.
 */
export function connectRoomSocket(roomId, { onEvent, onConnectionChange } = {}) {
  if (!roomId || typeof WebSocket === 'undefined') {
    return { send: () => false, close: () => {}, isConnected: () => false };
  }

  let ws = null;
  let closed = false;
  let pingTimer = null;
  let reconnectTimer = null;
  let backoffMs = 1000;

  const clearTimers = () => {
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const openSocket = async () => {
    if (closed) return;
    let token = getAccessToken();
    if (!token) {
      await refreshAuthTokens();
      token = getAccessToken();
    }
    if (!token || closed) {
      onConnectionChange?.('unauthenticated');
      return;
    }

    const wsUrl = `${getWsBaseUrl()}/ws?token=${encodeURIComponent(token)}&roomId=${encodeURIComponent(roomId)}`;
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      onConnectionChange?.('disconnected');
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      backoffMs = 1000;
      onConnectionChange?.('connected');
      clearTimers();
      pingTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 15_000);
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (typeof msg?.serverTime === 'number') {
          updateServerTimeOffset(msg.serverTime);
        }
        onEvent?.(msg);
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onerror = () => {
      onConnectionChange?.('error');
    };

    ws.onclose = () => {
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      if (!closed) {
        onConnectionChange?.('reconnecting');
        scheduleReconnect();
      } else {
        onConnectionChange?.('closed');
      }
    };
  };

  const scheduleReconnect = () => {
    if (closed || reconnectTimer) return;
    const delay = backoffMs;
    backoffMs = Math.min(10_000, backoffMs * 2);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      openSocket();
    }, delay);
  };

  openSocket();

  return {
    send(type, payload = {}) {
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify({ type, roomId, ...payload }));
      return true;
    },
    close() {
      closed = true;
      clearTimers();
      if (ws) {
        try {
          ws.close();
        } catch {
          // Ignore close error
        }
        ws = null;
      }
    },
    isConnected() {
      return Boolean(ws && ws.readyState === WebSocket.OPEN);
    },
  };
}
