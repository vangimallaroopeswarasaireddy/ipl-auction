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
  const isGuest = Boolean(rawUser.isGuest ?? rawUser.is_guest ?? rawUser.isAnonymous);
  const authProvider = rawUser.authProvider || rawUser.auth_provider || null;
  const rawHasPassword = rawUser.hasPassword ?? rawUser.has_password;
  const hasPassword =
    typeof rawHasPassword === 'boolean'
      ? rawHasPassword
      : isGuest
      ? false
      : authProvider === 'google'
      ? false
      : undefined;
  return {
    ...rawUser,
    id,
    uid: id,
    displayName: rawUser.displayName || rawUser.display_name || 'Manager',
    authProvider,
    isAnonymous: isGuest,
    isGuest,
    hasPassword,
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

async function fetchWithTimeout(url, fetchOptions = {}, timeoutMs = 10_000) {
  const externalSignal = fetchOptions.signal;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timedOut = false;
  let onExternalAbort = null;

  if (controller && externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      onExternalAbort = () => controller.abort(externalSignal.reason);
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer =
    controller && timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  try {
    return await fetch(url, {
      ...fetchOptions,
      ...(controller ? { signal: controller.signal } : {}),
    });
  } catch (err) {
    if (timedOut || err?.name === 'AbortError') {
      const timeoutErr = new Error('Bid request timed out.');
      timeoutErr.status = 408;
      timeoutErr.code = 'REQUEST_TIMEOUT';
      timeoutErr.isTimeout = true;
      throw timeoutErr;
    }
    const netErr = new Error('Network offline or backend server unreachable.');
    netErr.status = 0;
    netErr.code = 'NETWORK_ERROR';
    netErr.isNetwork = true;
    throw netErr;
  } finally {
    if (timer) clearTimeout(timer);
    if (externalSignal && onExternalAbort) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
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
      const res = await fetchWithTimeout(
        `${API_BASE_URL}/api/auth/refresh`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-IPL-Auction-Client': 'ipl-auction-web',
          },
          body: JSON.stringify({ refreshToken: rt }),
        },
        8000
      );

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
 * Authenticated JSON API request helper with timeout + automatic 401 token refresh.
 */
export async function apiFetch(endpoint, options = {}, { _retried = false, timeoutMs = 10_000 } = {}) {
  const url = `${API_BASE_URL}${endpoint}`;
  const method = (options.method || 'GET').toUpperCase();
  const hasBody = options.body !== undefined && options.body !== null;
  const token = getAccessToken();

  const response = await fetchWithTimeout(
    url,
    {
      ...options,
      method,
      headers: {
        'X-IPL-Auction-Client': 'ipl-auction-web',
        ...(hasBody && typeof options.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    },
    timeoutMs
  );

  if (
    response.status === 401 &&
    !_retried &&
    !endpoint.startsWith('/api/auth/login') &&
    !endpoint.startsWith('/api/auth/register') &&
    !endpoint.startsWith('/api/auth/refresh')
  ) {
    const refreshed = await refreshAuthTokens();
    if (refreshed) {
      return apiFetch(endpoint, options, { _retried: true, timeoutMs });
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
    const fallbackMsg =
      response.status >= 500
        ? `Backend server temporarily unavailable (${response.status}). Please retry in a moment.`
        : `Request failed (${response.status})`;
    const err = new Error(body.error || fallbackMsg);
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
function isJwtExpired(token, skewSec = 30) {
  try {
    if (!token || typeof token !== 'string') return true;
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(atob(b64));
    if (typeof json?.exp !== 'number') return false;
    return Date.now() >= (json.exp - skewSec) * 1000;
  } catch {
    return false;
  }
}

export function connectRoomSocket(roomId, { onEvent, onConnectionChange } = {}) {
  if (!roomId || typeof WebSocket === 'undefined') {
    return { send: () => false, close: () => {}, isConnected: () => false };
  }

  let ws = null;
  let closed = false;
  let receivedTerminalFrame = false;
  let pingTimer = null;
  let reconnectTimer = null;
  let backoffMs = 1000;
  let lastPongAt = Date.now();
  let activeToken = getAccessToken();
  const pendingRequests = new Map();

  const rejectAllPending = (code, message) => {
    for (const [reqId, entry] of pendingRequests.entries()) {
      clearTimeout(entry.timer);
      pendingRequests.delete(reqId);
      const err = new Error(message);
      err.code = code;
      err.isTimeout = code === 'REQUEST_TIMEOUT';
      err.isNetwork = code === 'NETWORK_ERROR';
      entry.reject(err);
    }
  };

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
    if (!token || isJwtExpired(token, 30)) {
      await refreshAuthTokens();
      token = getAccessToken();
    }
    if (!token || closed) {
      onConnectionChange?.('unauthenticated');
      return;
    }
    activeToken = token;

    const wsUrl = `${getWsBaseUrl()}/ws?token=${encodeURIComponent(token)}&roomId=${encodeURIComponent(roomId)}&platform=web`;
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      onConnectionChange?.('disconnected');
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      backoffMs = 1000;
      lastPongAt = Date.now();
      onConnectionChange?.('connected');
      clearTimers();
      pingTimer = setInterval(async () => {
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        if (Date.now() - lastPongAt > 35_000) {
          try {
            ws.close(4002, 'Heartbeat timeout');
          } catch {
            // Ignore close failure
          }
          return;
        }
        if (isJwtExpired(activeToken, 60)) {
          await refreshAuthTokens();
          const refreshedToken = getAccessToken();
          if (refreshedToken && ws && ws.readyState === WebSocket.OPEN) {
            activeToken = refreshedToken;
            ws.send(JSON.stringify({ type: 'auth:refresh', token: refreshedToken }));
          }
        }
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
        if (msg?.type === 'pong') {
          lastPongAt = Date.now();
          return;
        }
        if ((msg?.type === 'bid:ack' || msg?.type === 'pause:ack') && msg?.clientRequestId && pendingRequests.has(msg.clientRequestId)) {
          const entry = pendingRequests.get(msg.clientRequestId);
          pendingRequests.delete(msg.clientRequestId);
          clearTimeout(entry.timer);
          entry.resolve(msg.data || null);
          return;
        }
        if (msg?.type === 'error' && msg?.clientRequestId && pendingRequests.has(msg.clientRequestId)) {
          const entry = pendingRequests.get(msg.clientRequestId);
          pendingRequests.delete(msg.clientRequestId);
          clearTimeout(entry.timer);
          const err = new Error(msg.error || 'Action rejected');
          err.code = msg.code || 'WS_ACTION_ERROR';
          err.status = msg.status || 400;
          entry.reject(err);
          return;
        }
        if (msg?.type === 'room:expired') {
          receivedTerminalFrame = true;
          closed = true;
          clearTimers();
        }
        onEvent?.(msg);
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onerror = () => {
      if (!closed) {
        onConnectionChange?.('error');
      }
    };

    ws.onclose = async (evt) => {
      rejectAllPending('NETWORK_ERROR', 'WebSocket disconnected during request.');
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      const code = evt?.code;
      if (code === 4010 || code === 4003 || code === 4004) {
        closed = true;
        clearTimers();
        if (code === 4010 && !receivedTerminalFrame) {
          const cancelled = String(evt?.reason || '').toLowerCase().includes('cancel');
          onEvent?.({
            type: 'room:expired',
            roomId,
            data: {
              status: cancelled ? 'cancelled' : 'expired',
              message: evt?.reason || 'This auction room is closed.',
            },
          });
        }
        onConnectionChange?.('closed');
        return;
      }
      if (!closed) {
        onConnectionChange?.('reconnecting');
        if (code === 4001) {
          await refreshAuthTokens();
          backoffMs = 500;
        }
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

  const handleBrowserOnline = () => {
    if (closed) return;
    if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
      backoffMs = 500;
      clearTimers();
      openSocket();
    }
  };
  const handleBrowserOffline = () => {
    if (!closed) {
      onConnectionChange?.('reconnecting');
    }
  };

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('online', handleBrowserOnline);
    window.addEventListener('offline', handleBrowserOffline);
  }

  openSocket();

  return {
    send(type, payload = {}) {
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify({ type, roomId, ...payload }));
      return true;
    },
    request(type, payload = {}, { timeoutMs = 4500 } = {}) {
      return new Promise((resolve, reject) => {
        if (!ws || ws.readyState !== WebSocket.OPEN) {
          const err = new Error('Socket not connected.');
          err.code = 'WS_NOT_CONNECTED';
          reject(err);
          return;
        }
        const reqId =
          payload.clientRequestId ||
          `wsreq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const timer = setTimeout(() => {
          pendingRequests.delete(reqId);
          const err = new Error('Bid request timed out.');
          err.status = 408;
          err.code = 'REQUEST_TIMEOUT';
          err.isTimeout = true;
          reject(err);
        }, timeoutMs);
        pendingRequests.set(reqId, { resolve, reject, timer });
        try {
          ws.send(JSON.stringify({ type, roomId, ...payload, clientRequestId: reqId }));
        } catch {
          clearTimeout(timer);
          pendingRequests.delete(reqId);
          const err = new Error('WebSocket send failed.');
          err.code = 'WS_SEND_FAILED';
          reject(err);
        }
      });
    },
    close() {
      closed = true;
      rejectAllPending('NETWORK_ERROR', 'Socket closed.');
      clearTimers();
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('online', handleBrowserOnline);
        window.removeEventListener('offline', handleBrowserOffline);
      }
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
