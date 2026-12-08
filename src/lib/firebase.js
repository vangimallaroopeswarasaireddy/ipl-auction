/**
 * Local-mode & legacy compatibility guard module.
 * All cloud multiplayer operations use the independent Node.js + PostgreSQL backend (backendClient.js).
 * Preserves local-mode socket/boundary assertions for offline solo mode & automated tests.
 */

import {
  AUCTION_SERVERS,
  DEFAULT_AUCTION_SERVER,
  getPreferredServer,
  normalizeServer,
  SERVER_1,
} from './auctionServers.js';
import { getSyncedServerTime, getServerTimeOffset as getBackendTimeOffset } from './backendClient.js';

export const auth = null;
export const db = null;
export const analytics = null;

const SERVER_STUBS = {
  [SERVER_1]: { id: SERVER_1, app: { name: '[DEFAULT]', options: {} } },
};

export const SECONDARY_SERVER_ENABLED = false;

export function isServerAvailable(server) {
  const id = normalizeServer(server, null);
  return Boolean(id && SERVER_STUBS[id]);
}

export function getAvailableServers() {
  return AUCTION_SERVERS.filter((server) => isServerAvailable(server.id));
}

let localModeActive = false;

export function enterLocalMode() {
  localModeActive = true;
  goOfflineAllServers();
}

export function exitLocalMode() {
  localModeActive = false;
}

export function isLocalMode() {
  return localModeActive;
}

export function getRtdb(server = DEFAULT_AUCTION_SERVER) {
  if (localModeActive || server === 'local') {
    throw new Error('RTDB access is strictly prohibited in device-local solo mode.');
  }
  const id = normalizeServer(server);
  return SERVER_STUBS[id] || SERVER_STUBS[SERVER_1];
}

let activeServer = (() => {
  const preferred = getPreferredServer();
  return isServerAvailable(preferred) ? preferred : DEFAULT_AUCTION_SERVER;
})();

export let rtdb = getRtdb(activeServer);

export function getActiveServer() {
  return activeServer;
}

export function setActiveServer(server) {
  const next = normalizeServer(server, null);
  if (!next || !isServerAvailable(next) || next === activeServer) return rtdb;
  activeServer = next;
  rtdb = getRtdb(next);
  return rtdb;
}

export function goOnlineServer(server = activeServer) {
  if (localModeActive) {
    throw new Error('Cannot connect RTDB server while in local solo mode.');
  }
  const next = normalizeServer(server);
  if (!isServerAvailable(next)) {
    throw new Error(`${next} auction server is not configured.`);
  }
  setActiveServer(next);
  return rtdb;
}

export function goOfflineServer() {}

export function goOfflineAllServers() {}

export function goOnlineAllServers() {
  return goOnlineServer(activeServer);
}

export function waitForServerConnection() {
  return Promise.resolve(!localModeActive);
}

export function waitForServerTime() {
  return Promise.resolve(getBackendTimeOffset());
}

export const getServerTime = () => getSyncedServerTime();

export const getServerTimeOffset = () => getBackendTimeOffset();

export default SERVER_STUBS[SERVER_1];
