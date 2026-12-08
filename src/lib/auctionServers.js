import {
  SERVER_1,
  SERVER_2,
  SERVER_3,
  SERVER_4,
  SERVER_5,
  SERVER_6,
  SERVER_7,
  SERVER_LOCAL,
  PRIMARY_SERVER,
  SECONDARY_SERVER,
  DEFAULT_AUCTION_SERVER,
  LOCAL_SERVER_META,
  PREFERRED_SERVER_KEY,
  LEGACY_PREFERRED_SERVER_KEY,
  deriveProjectId,
  buildAuctionServers,
  isValidServer,
  normalizeServer,
  getServerMeta,
  getAuctionServer,
  getServerFromSearch,
  withServerParam,
  setRuntimeEnv,
} from '../../shared/index.js';

function collectViteEnv() {
  const proc = typeof process !== 'undefined' && process?.env ? process.env : {};
  if (typeof import.meta === 'undefined' || !import.meta.env) {
    return proc;
  }
  const e = import.meta.env;
  const collected = {
    ...proc,
    ...e,
    VITE_ENABLED_SERVERS: e.VITE_ENABLED_SERVERS,
    VITE_FIREBASE_DATABASE_URL: e.VITE_FIREBASE_DATABASE_URL,
    VITE_FIREBASE_PROJECT_ID: e.VITE_FIREBASE_PROJECT_ID,
    VITE_RTDB_FIREBASE_DATABASE_URL: e.VITE_RTDB_FIREBASE_DATABASE_URL,
    VITE_RTDB_FIREBASE_PROJECT_ID: e.VITE_RTDB_FIREBASE_PROJECT_ID,
    VITE_RTDB_A_URL: e.VITE_RTDB_A_URL,
    VITE_RTDB_A_PROJECT_ID: e.VITE_RTDB_A_PROJECT_ID,
    VITE_RTDB_B_URL: e.VITE_RTDB_B_URL,
    VITE_RTDB_B_PROJECT_ID: e.VITE_RTDB_B_PROJECT_ID,
    VITE_RTDB_1_URL: e.VITE_RTDB_1_URL,
    VITE_RTDB_1_PROJECT_ID: e.VITE_RTDB_1_PROJECT_ID,
    VITE_RTDB_2_URL: e.VITE_RTDB_2_URL,
    VITE_RTDB_2_PROJECT_ID: e.VITE_RTDB_2_PROJECT_ID,
    VITE_RTDB_3_URL: e.VITE_RTDB_3_URL,
    VITE_RTDB_3_PROJECT_ID: e.VITE_RTDB_3_PROJECT_ID,
    VITE_RTDB_4_URL: e.VITE_RTDB_4_URL,
    VITE_RTDB_4_PROJECT_ID: e.VITE_RTDB_4_PROJECT_ID,
    VITE_RTDB_5_URL: e.VITE_RTDB_5_URL,
    VITE_RTDB_5_PROJECT_ID: e.VITE_RTDB_5_PROJECT_ID,
    VITE_RTDB_6_URL: e.VITE_RTDB_6_URL,
    VITE_RTDB_6_PROJECT_ID: e.VITE_RTDB_6_PROJECT_ID,
    VITE_RTDB_7_URL: e.VITE_RTDB_7_URL,
    VITE_RTDB_7_PROJECT_ID: e.VITE_RTDB_7_PROJECT_ID,
    VITE_RTDB_8_URL: e.VITE_RTDB_8_URL,
    VITE_RTDB_8_PROJECT_ID: e.VITE_RTDB_8_PROJECT_ID,
    VITE_RTDB_9_URL: e.VITE_RTDB_9_URL,
    VITE_RTDB_9_PROJECT_ID: e.VITE_RTDB_9_PROJECT_ID,
    VITE_RTDB_10_URL: e.VITE_RTDB_10_URL,
    VITE_RTDB_10_PROJECT_ID: e.VITE_RTDB_10_PROJECT_ID,
    VITE_RTDB_11_URL: e.VITE_RTDB_11_URL,
    VITE_RTDB_11_PROJECT_ID: e.VITE_RTDB_11_PROJECT_ID,
    VITE_RTDB_12_URL: e.VITE_RTDB_12_URL,
    VITE_RTDB_12_PROJECT_ID: e.VITE_RTDB_12_PROJECT_ID,
  };
  setRuntimeEnv(collected);
  return collected;
}

export const AUCTION_SERVERS = Object.freeze(buildAuctionServers(collectViteEnv()));

export {
  SERVER_1,
  SERVER_2,
  SERVER_3,
  SERVER_4,
  SERVER_5,
  SERVER_6,
  SERVER_7,
  SERVER_LOCAL,
  PRIMARY_SERVER,
  SECONDARY_SERVER,
  DEFAULT_AUCTION_SERVER,
  LOCAL_SERVER_META,
  PREFERRED_SERVER_KEY,
  LEGACY_PREFERRED_SERVER_KEY,
  deriveProjectId,
  buildAuctionServers,
};

export function isValidServerWeb(value) {
  return isValidServer(value, AUCTION_SERVERS);
}

export { isValidServerWeb as isValidServer };

export function normalizeServerWeb(value, fallback = DEFAULT_AUCTION_SERVER) {
  return normalizeServer(value, fallback, AUCTION_SERVERS);
}

export { normalizeServerWeb as normalizeServer };

export function getServerMetaWeb(value) {
  return getServerMeta(value, AUCTION_SERVERS);
}

export { getServerMetaWeb as getServerMeta };

export function getAuctionServerWeb(record) {
  return getAuctionServer(record, AUCTION_SERVERS);
}

export { getAuctionServerWeb as getAuctionServer };

export function getServerFromSearchWeb(search = '') {
  return getServerFromSearch(search, AUCTION_SERVERS);
}

export { getServerFromSearchWeb as getServerFromSearch };

export function withServerParamWeb(path, server) {
  return withServerParam(path, server, AUCTION_SERVERS);
}

export { withServerParamWeb as withServerParam };

/** Persisted server selection for the landing page. */
export function getPreferredServer() {
  if (typeof window === 'undefined') return DEFAULT_AUCTION_SERVER;
  try {
    return normalizeServerWeb(
      window.localStorage.getItem(PREFERRED_SERVER_KEY) ||
        window.localStorage.getItem(LEGACY_PREFERRED_SERVER_KEY)
    );
  } catch {
    return DEFAULT_AUCTION_SERVER;
  }
}

export function setPreferredServer(server) {
  if (typeof window === 'undefined') return;
  if (server === SERVER_LOCAL) return;
  try {
    window.localStorage.setItem(PREFERRED_SERVER_KEY, normalizeServerWeb(server));
  } catch {
    // Private-mode/storage-disabled browsers can still use in-memory state.
  }
}
