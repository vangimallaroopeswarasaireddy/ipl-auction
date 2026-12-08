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
  isAnonymous: boolean;
  isGuest: boolean;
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
  return {
    id,
    uid: id,
    email: raw.email || null,
    displayName: raw.displayName || raw.display_name || 'Manager',
    isAnonymous: isGuest,
    isGuest,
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

export async function refreshAuthTokens(): Promise<MobileUser | null> {
  if (refreshPromise) return refreshPromise;
  const rt = await getRefreshToken();
  if (!rt) {
    await clearAuthSession();
    return null;
  }

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-IPL-Auction-Client': Platform.OS === 'ios' ? 'ipl-auction-ios' : 'ipl-auction-android',
        },
        body: JSON.stringify({ refreshToken: rt }),
      });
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
  internal = { retried: false }
): Promise<T> {
  const url = `${getApiBaseUrl()}${endpoint}`;
  const method = (options.method || 'GET').toUpperCase();
  const hasBody = options.body !== undefined && options.body !== null;
  const token = await getAccessToken();

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      method,
      headers: {
        'X-IPL-Auction-Client': Platform.OS === 'ios' ? 'ipl-auction-ios' : 'ipl-auction-android',
        ...(hasBody && typeof options.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...((options.headers as Record<string, string>) || {}),
      },
    });
  } catch {
    const netErr: any = new Error('Cannot reach the IPL Auction backend server.');
    netErr.status = 0;
    netErr.code = 'NETWORK_ERROR';
    throw netErr;
  }

  if (
    response.status === 401 &&
    !internal.retried &&
    !endpoint.startsWith('/api/auth/login') &&
    !endpoint.startsWith('/api/auth/register') &&
    !endpoint.startsWith('/api/auth/refresh')
  ) {
    const refreshed = await refreshAuthTokens();
    if (refreshed) {
      return apiFetch<T>(endpoint, options, { retried: true });
    }
  }

  const body = await response.json().catch(() => ({}));
  if (typeof body?.serverTime === 'number') {
    updateServerTimeOffset(body.serverTime);
  }

  if (!response.ok) {
    const err: any = new Error(body.error || `Request failed (${response.status})`);
    err.status = response.status;
    err.code = body.code || response.status;
    throw err;
  }

  return body as T;
}

export function connectRoomSocket(
  roomId: string,
  handlers: {
    onEvent?: (msg: any) => void;
    onConnectionChange?: (state: 'connected' | 'reconnecting' | 'closed' | 'error') => void;
  }
) {
  let ws: WebSocket | null = null;
  let closed = false;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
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

  const open = async () => {
    if (closed) return;
    let token = await getAccessToken();
    if (!token) {
      await refreshAuthTokens();
      token = await getAccessToken();
    }
    if (!token || closed) return;

    const url = `${getWsBaseUrl()}/ws?token=${encodeURIComponent(token)}&roomId=${encodeURIComponent(roomId)}`;
    try {
      ws = new WebSocket(url);
    } catch {
      handlers.onConnectionChange?.('error');
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      backoffMs = 1000;
      handlers.onConnectionChange?.('connected');
      clearTimers();
      pingTimer = setInterval(() => {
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
        handlers.onEvent?.(msg);
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onerror = () => {
      handlers.onConnectionChange?.('error');
    };

    ws.onclose = () => {
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      if (!closed) {
        handlers.onConnectionChange?.('reconnecting');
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
    close() {
      closed = true;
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
