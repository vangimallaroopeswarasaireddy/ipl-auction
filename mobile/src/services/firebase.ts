import { MOBILE_CONFIG } from '../config/env';
import { getServerTimeOffset as getOffset, getSyncedServerTime } from './backendClient';

export const isFirebaseConfigured = MOBILE_CONFIG.isBackendConfigured;
export const MOBILE_AUCTION_SERVERS = [
  { id: 'server-1', label: 'Primary Backend', shortLabel: 'Primary' },
];

export function getServerTimeOffset(): number {
  return getOffset();
}

export function getServerTime(): number {
  return getSyncedServerTime();
}
