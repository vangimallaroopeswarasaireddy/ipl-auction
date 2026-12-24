import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { MOBILE_CONFIG } from '../config/env';

const ACCESS_TOKEN_KEY = 'ipl_auction_mobile_access_token';
const REFRESH_TOKEN_KEY = 'ipl_auction_mobile_refresh_token';
const USER_KEY = 'ipl_auction_mobile_auth_user';

let secureStoreSupported: boolean | null = null;

async function isSecureStoreSupported(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (secureStoreSupported !== null) return secureStoreSupported;
  try {
    secureStoreSupported = await SecureStore.isAvailableAsync();
  } catch {
    secureStoreSupported = false;
  }
  return secureStoreSupported;
}

async function readSecret(key: string): Promise<string | null> {
  if (await isSecureStoreSupported()) {
    try {
      const val = await SecureStore.getItemAsync(key);
      if (val) return val;
      // One-time migration from legacy AsyncStorage token storage
      const legacyVal = await AsyncStorage.getItem(key);
      if (legacyVal) {
        await SecureStore.setItemAsync(key, legacyVal);
        await AsyncStorage.removeItem(key);
        return legacyVal;
      }
      return null;
    } catch {
      /* fall through */
    }
  }
  return AsyncStorage.getItem(key);
}

async function writeSecret(key: string, value: string): Promise<void> {
  if (await isSecureStoreSupported()) {
    try {
      await SecureStore.setItemAsync(key, value);
      await AsyncStorage.removeItem(key).catch(() => {});
      return;
    } catch {
      /* fall through */
    }
  }
  await AsyncStorage.setItem(key, value);
}

async function deleteSecret(key: string): Promise<void> {
  if (await isSecureStoreSupported()) {
    try {
      await SecureStore.deleteItemAsync(key);
    } catch {
      /* ignore */
    }
  }
  await AsyncStorage.removeItem(key).catch(() => {});
}

export interface MobileUser {
  id: string;
  uid: string;
  email: string | null;
  displayName: string;
  authProvider?: string | null;
  isAnonymous: boolean;
  isGuest: boolean;
  hasPassword?: boolean;
  roles: string[];
}

export function getApiBaseUrl(): string {
  if (MOBILE_CONFIG.apiUrl) return MOBILE_CONFIG.apiUrl;
  return Platform.OS === 'android' ? 'http://10.0.2.2:4000' : 'http://localhost:4000';
}

export function getWsBaseUrl(): string {
  if (MOBILE_CONFIG.wsUrl) return MOBILE_CONFIG.wsUrl;
  return getApiBaseUrl().replace(/^http(s?):\/\//i, (_, s) => (s ? 'wss://' : 'ws://'));
}

export function normalizeMobileUser(raw: any): MobileUser | null {
  if (!raw) return null;
  const id = raw.id || raw.uid;
  if (!id) return null;
  const isGuest = Boolean(raw.isGuest ?? raw.is_guest ?? raw.isAnonymous);
  const authProvider = raw.authProvider || raw.auth_provider || null;
  const rawHasPassword = raw.hasPassword ?? raw.has_password;
  const hasPassword =
    typeof rawHasPassword === 'boolean'
      ? rawHasPassword
      : isGuest
      ? false
      : authProvider === 'google'
      ? false
      : undefined;
  return {
    id,
    uid: id,
    email: raw.email || null,
    displayName: raw.displayName || raw.display_name || 'IPL Fan',
    authProvider,
    isAnonymous: isGuest,
    isGuest,
    hasPassword,
    roles: Array.isArray(raw.roles) ? raw.roles : ['user'],
  };
}

let memoryAccessToken: string | null = null;
let memoryRefreshToken: string | null = null;
let serverTimeOffsetMs = 0;
let refreshPromise: Promise<MobileUser | null> | null = null;

export function updateServerTimeOffset(serverTimeMs: unknown) {
  if (typeof serverTimeMs === 'number' && Number.isFinite(serverTimeMs) && serverTimeMs > 0) {
    serverTimeOffsetMs = serverTimeMs - Date.now();
  }
}

export function getSyncedServerTime(): number {
  return Date.now() + serverTimeOffsetMs;
}

export function getServerTimeOffset(): number {
  return serverTimeOffsetMs;
}

export async function loadStoredSession(): Promise<{
  accessToken: string | null;
  refreshToken: string | null;
  user: MobileUser | null;
}> {
  const [accessToken, refreshToken, rawUser] = await Promise.all([
    readSecret(ACCESS_TOKEN_KEY),
    readSecret(REFRESH_TOKEN_KEY),
    AsyncStorage.getItem(USER_KEY),
  ]);
  memoryAccessToken = accessToken;
  memoryRefreshToken = refreshToken;
  let user: MobileUser | null = null;
  if (rawUser) {
    try {
      user = normalizeMobileUser(JSON.parse(rawUser));
    } catch {
      user = null;
    }
  }
  return { accessToken, refreshToken, user };
}

export async function saveAuthSession(params: {
  accessToken?: string | null;
  refreshToken?: string | null;
  user?: any;
}): Promise<MobileUser | null> {
  if (params.accessToken !== undefined) {
    memoryAccessToken = params.accessToken;
    if (params.accessToken) {
      await writeSecret(ACCESS_TOKEN_KEY, params.accessToken);
    } else {
      await deleteSecret(ACCESS_TOKEN_KEY);
    }
  }
  if (params.refreshToken !== undefined) {
    memoryRefreshToken = params.refreshToken;
    if (params.refreshToken) {
      await writeSecret(REFRESH_TOKEN_KEY, params.refreshToken);
    } else {
      await deleteSecret(REFRESH_TOKEN_KEY);
    }
  }
  const normalized = params.user !== undefined ? normalizeMobileUser(params.user) : null;
  if (params.user !== undefined && normalized) {
    await AsyncStorage.setItem(USER_KEY, JSON.stringify(normalized));
  }
  return normalized;
}

export async function clearAuthSession(): Promise<void> {
  memoryAccessToken = null;
  memoryRefreshToken = null;
  await Promise.all([
    deleteSecret(ACCESS_TOKEN_KEY),
    deleteSecret(REFRESH_TOKEN_KEY),
    AsyncStorage.removeItem(USER_KEY),
  ]);
}

export async function getAccessToken(): Promise<string | null> {
  if (memoryAccessToken) return memoryAccessToken;
  memoryAccessToken = await readSecret(ACCESS_TOKEN_KEY);
  return memoryAccessToken;
}

export async function getRefreshToken(): Promise<string | null> {
  if (memoryRefreshToken) return memoryRefreshToken;
  memoryRefreshToken = await readSecret(REFRESH_TOKEN_KEY);
  return memoryRefreshToken;
}

async function fetchWithTimeout(url: string, fetchOptions: RequestInit = {}, timeoutMs = 10_000): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timedOut = false;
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
  } catch (err: any) {
    if (timedOut || err?.name === 'AbortError') {
      const timeoutErr: any = new Error('Request timed out. The server may be waking up — please try again.');
      timeoutErr.status = 408;
      timeoutErr.code = 'REQUEST_TIMEOUT';
      timeoutErr.isTimeout = true;
      throw timeoutErr;
    }
    const netErr: any = new Error('Cannot reach the IPL Auction backend server.');
    netErr.status = 0;
    netErr.code = 'NETWORK_ERROR';
    netErr.isNetwork = true;
    throw netErr;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function refreshAuthTokens(): Promise<MobileUser | null> {
  if (refreshPromise) return refreshPromise;
  const rt = await getRefreshToken();
  if (!rt) {
    await clearAuthSession();
    return null;
  }

  refreshPromise = (async () => {
    try {
      const res = await fetchWithTimeout(
        `${getApiBaseUrl()}/api/auth/refresh`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-IPL-Auction-Client': Platform.OS === 'ios' ? 'ipl-auction-ios' : 'ipl-auction-android',
          },
          body: JSON.stringify({ refreshToken: rt }),
        },
        8000
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.accessToken) {
        await clearAuthSession();
        return null;
      }
      return await saveAuthSession({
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

export async function apiFetch<T = any>(
  endpoint: string,
  options: RequestInit = {},
  internal: { retried?: boolean; timeoutMs?: number } = { retried: false, timeoutMs: 10_000 }
): Promise<T> {
  const url = `${getApiBaseUrl()}${endpoint}`;
  const method = (options.method || 'GET').toUpperCase();
  const hasBody = options.body !== undefined && options.body !== null;
  const token = await getAccessToken();
  const timeoutMs = internal.timeoutMs ?? 10_000;

  const response = await fetchWithTimeout(
    url,
    {
      ...options,
      method,
      headers: {
        'X-IPL-Auction-Client': Platform.OS === 'ios' ? 'ipl-auction-ios' : 'ipl-auction-android',
        ...(hasBody && typeof options.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...((options.headers as Record<string, string>) || {}),
      },
    },
    timeoutMs
  );

  if (
    response.status === 401 &&
    !internal.retried &&
    !endpoint.startsWith('/api/auth/login') &&
    !endpoint.startsWith('/api/auth/register') &&
    !endpoint.startsWith('/api/auth/refresh')
  ) {
    const refreshed = await refreshAuthTokens();
    if (refreshed) {
      return apiFetch<T>(endpoint, options, { retried: true, timeoutMs });
    }
  }

  const body = await response.json().catch(() => ({}));
  if (typeof body?.serverTime === 'number') {
    updateServerTimeOffset(body.serverTime);
  }

  if (!response.ok) {
    const fallbackMsg =
      response.status >= 500
        ? `Backend server temporarily unavailable (${response.status}). Please retry in a moment.`
        : `Request failed (${response.status})`;
    const err: any = new Error(body.error || fallbackMsg);
    err.status = response.status;
    err.code = body.code || response.status;
    throw err;
  }

  return body as T;
}

function isJwtExpired(token: string | null, skewSec = 30): boolean {
  try {
    if (!token) return true;
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(globalThis.atob(b64));
    if (typeof json?.exp !== 'number') return false;
    return Date.now() >= (json.exp - skewSec) * 1000;
  } catch {
    return false;
  }
}

export function connectRoomSocket(
  roomId: string,
  handlers: {
    onEvent?: (msg: any) => void;
    onConnectionChange?: (state: 'connected' | 'reconnecting' | 'closed' | 'error' | 'unauthenticated') => void;
  }
) {
  let ws: WebSocket | null = null;
  let closed = false;
  let receivedTerminalFrame = false;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let backoffMs = 1000;
  let lastPongAt = Date.now();
  let activeToken: string | null = null;
  const pendingRequests = new Map<
    string,
    { resolve: (val: any) => void; reject: (err: any) => void; timer: ReturnType<typeof setTimeout> }
  >();

  const rejectAllPending = (code: string, message: string) => {
    for (const [reqId, entry] of pendingRequests.entries()) {
      clearTimeout(entry.timer);
      pendingRequests.delete(reqId);
      const err: any = new Error(message);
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

  const open = async () => {
    if (closed) return;
    let token = await getAccessToken();
    if (!token || isJwtExpired(token, 30)) {
      await refreshAuthTokens();
      token = await getAccessToken();
    }
    if (!token || closed) {
      handlers.onConnectionChange?.('unauthenticated');
      return;
    }
    activeToken = token;

    const plat = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'mobile';
    const url = `${getWsBaseUrl()}/ws?token=${encodeURIComponent(token)}&roomId=${encodeURIComponent(roomId)}&platform=${encodeURIComponent(plat)}`;
    try {
      ws = new WebSocket(url);
    } catch {
      handlers.onConnectionChange?.('error');
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      backoffMs = 1000;
      lastPongAt = Date.now();
      handlers.onConnectionChange?.('connected');
      clearTimers();
      pingTimer = setInterval(async () => {
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        if (Date.now() - lastPongAt > 35_000) {
          try {
            ws.close(4002, 'Heartbeat timeout');
          } catch {
            // Ignore close error
          }
          return;
        }
        if (isJwtExpired(activeToken, 60)) {
          await refreshAuthTokens();
          const refreshedToken = await getAccessToken();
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
        const msg = JSON.parse(String(evt.data));
        if (typeof msg?.serverTime === 'number') {
          updateServerTimeOffset(msg.serverTime);
        }
        if (msg?.type === 'pong') {
          lastPongAt = Date.now();
          return;
        }
        if ((msg?.type === 'bid:ack' || msg?.type === 'pause:ack') && msg?.clientRequestId && pendingRequests.has(msg.clientRequestId)) {
          const entry = pendingRequests.get(msg.clientRequestId)!;
          pendingRequests.delete(msg.clientRequestId);
          clearTimeout(entry.timer);
          entry.resolve(msg.data || null);
          return;
        }
        if (msg?.type === 'error' && msg?.clientRequestId && pendingRequests.has(msg.clientRequestId)) {
          const entry = pendingRequests.get(msg.clientRequestId)!;
          pendingRequests.delete(msg.clientRequestId);
          clearTimeout(entry.timer);
          const err: any = new Error(msg.error || 'Action rejected');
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
        handlers.onEvent?.(msg);
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onerror = () => {
      if (!closed) {
        handlers.onConnectionChange?.('error');
      }
    };

    ws.onclose = async (evt: any) => {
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
          handlers.onEvent?.({
            type: 'room:expired',
            roomId,
            data: {
              status: cancelled ? 'cancelled' : 'expired',
              message: evt?.reason || 'This auction room is closed.',
            },
          });
        }
        handlers.onConnectionChange?.('closed');
        return;
      }
      if (!closed) {
        handlers.onConnectionChange?.('reconnecting');
        if (code === 4001) {
          await refreshAuthTokens();
          backoffMs = 500;
        }
        scheduleReconnect();
      } else {
        handlers.onConnectionChange?.('closed');
      }
    };
  };

  const scheduleReconnect = () => {
    if (closed || reconnectTimer) return;
    const wait = backoffMs;
    backoffMs = Math.min(10_000, backoffMs * 2);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      open();
    }, wait);
  };

  open();

  return {
    send(type: string, payload: Record<string, any> = {}) {
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify({ type, roomId, ...payload }));
      return true;
    },
    isConnected() {
      return Boolean(ws && ws.readyState === WebSocket.OPEN);
    },
    request(type: string, payload: Record<string, any> = {}, timeoutMs = 4500): Promise<any> {
      return new Promise((resolve, reject) => {
        if (!ws || ws.readyState !== WebSocket.OPEN) {
          const err: any = new Error('Socket not connected.');
          err.code = 'WS_NOT_CONNECTED';
          reject(err);
          return;
        }
        const reqId =
          payload.clientRequestId ||
          `mws_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const timer = setTimeout(() => {
          pendingRequests.delete(reqId);
          const err: any = new Error('Bid request timed out.');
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
          const err: any = new Error('WebSocket send failed.');
          err.code = 'WS_SEND_FAILED';
          reject(err);
        }
      });
    },
    close() {
      closed = true;
      rejectAllPending('NETWORK_ERROR', 'Socket closed.');
      clearTimers();
      if (ws) {
        try {
          ws.close();
        } catch {
          // Ignore close errors
        }
        ws = null;
      }
    },
  };
}
