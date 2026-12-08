import { getRuntimeEnv } from './runtimeEnv.js';

export const SERVER_1 = 'server-1';
export const SERVER_2 = 'server-2';
export const SERVER_3 = 'server-3';
export const SERVER_4 = 'server-4';
export const SERVER_5 = 'server-5';
export const SERVER_6 = 'server-6';
export const SERVER_7 = 'server-7';
export const SERVER_LOCAL = 'local';

export const PRIMARY_SERVER = SERVER_1;
export const SECONDARY_SERVER = SERVER_2;
export const DEFAULT_AUCTION_SERVER = SERVER_1;

export const LOCAL_SERVER_META = Object.freeze({
  id: SERVER_LOCAL,
  label: 'Local (Solo)',
  shortLabel: 'Solo',
  description: 'Device Local (Zero Connections)',
  isLocal: true,
});

const PREFERRED_SERVER_KEY = 'ipl-auction:preferred-server';
export const LEGACY_PREFERRED_SERVER_KEY = 'ipl-auction:preferred-server';

const LEGACY_SERVER_MAP = {
  primary: SERVER_1,
  secondary: SERVER_2,
};

export function deriveProjectId(databaseUrl) {
  if (!databaseUrl) return '';
  try {
    const match = String(databaseUrl).match(/^https?:\/\/([^/:?#]+)/i);
    const host = match?.[1] || '';
    return host.match(/^(.+?)-default-rtdb/)?.[1] || host.split('.')[0] || '';
  } catch {
    return '';
  }
}

function pickEnv(source, ...keys) {
  for (const key of keys) {
    const val = source?.[key];
    if (val !== undefined && val !== '') return String(val).trim();
  }
  return '';
}

export function buildAuctionServers(explicitEnv = null) {
  const source = getRuntimeEnv(explicitEnv);

  const BASE_DEFINITIONS = [
    {
      id: SERVER_1,
      num: 1,
      label: 'Server 1',
      shortLabel: 'S1',
      url: pickEnv(
        source,
        'VITE_RTDB_1_URL',
        'EXPO_PUBLIC_RTDB_1_URL',
        'VITE_FIREBASE_DATABASE_URL',
        'EXPO_PUBLIC_FIREBASE_DATABASE_URL'
      ),
      projectId: pickEnv(
        source,
        'VITE_RTDB_1_PROJECT_ID',
        'EXPO_PUBLIC_RTDB_1_PROJECT_ID',
        'VITE_FIREBASE_PROJECT_ID',
        'EXPO_PUBLIC_FIREBASE_PROJECT_ID'
      ),
    },
    {
      id: SERVER_2,
      num: 2,
      label: 'Server 2',
      shortLabel: 'S2',
      url: pickEnv(
        source,
        'VITE_RTDB_2_URL',
        'EXPO_PUBLIC_RTDB_2_URL',
        'VITE_RTDB_FIREBASE_DATABASE_URL'
      ),
      projectId: pickEnv(
        source,
        'VITE_RTDB_2_PROJECT_ID',
        'EXPO_PUBLIC_RTDB_2_PROJECT_ID',
        'VITE_RTDB_FIREBASE_PROJECT_ID'
      ),
    },
    {
      id: SERVER_3,
      num: 3,
      label: 'Server 3',
      shortLabel: 'S3',
      url: pickEnv(
        source,
        'VITE_RTDB_3_URL',
        'EXPO_PUBLIC_RTDB_3_URL',
        'VITE_RTDB_B_URL'
      ),
      projectId: pickEnv(
        source,
        'VITE_RTDB_3_PROJECT_ID',
        'EXPO_PUBLIC_RTDB_3_PROJECT_ID',
        'VITE_RTDB_B_PROJECT_ID'
      ),
    },
    {
      id: SERVER_4,
      num: 4,
      label: 'Server 4',
      shortLabel: 'S4',
      url: pickEnv(
        source,
        'VITE_RTDB_4_URL',
        'EXPO_PUBLIC_RTDB_4_URL',
        'VITE_RTDB_A_URL'
      ),
      projectId: pickEnv(
        source,
        'VITE_RTDB_4_PROJECT_ID',
        'EXPO_PUBLIC_RTDB_4_PROJECT_ID',
        'VITE_RTDB_A_PROJECT_ID'
      ),
    },
    {
      id: SERVER_5,
      num: 5,
      label: 'Server 5',
      shortLabel: 'S5',
      url: pickEnv(source, 'VITE_RTDB_5_URL', 'EXPO_PUBLIC_RTDB_5_URL'),
      projectId: pickEnv(source, 'VITE_RTDB_5_PROJECT_ID', 'EXPO_PUBLIC_RTDB_5_PROJECT_ID'),
    },
    {
      id: SERVER_6,
      num: 6,
      label: 'Server 6',
      shortLabel: 'S6',
      url: pickEnv(source, 'VITE_RTDB_6_URL', 'EXPO_PUBLIC_RTDB_6_URL'),
      projectId: pickEnv(source, 'VITE_RTDB_6_PROJECT_ID', 'EXPO_PUBLIC_RTDB_6_PROJECT_ID'),
    },
    {
      id: SERVER_7,
      num: 7,
      label: 'Server 7',
      shortLabel: 'S7',
      url: pickEnv(source, 'VITE_RTDB_7_URL', 'EXPO_PUBLIC_RTDB_7_URL'),
      projectId: pickEnv(source, 'VITE_RTDB_7_PROJECT_ID', 'EXPO_PUBLIC_RTDB_7_PROJECT_ID'),
    },
  ];

  for (let i = 8; i <= 12; i++) {
    const url = pickEnv(source, `VITE_RTDB_${i}_URL`, `EXPO_PUBLIC_RTDB_${i}_URL`);
    if (url) {
      BASE_DEFINITIONS.push({
        id: `server-${i}`,
        num: i,
        label: `Server ${i}`,
        shortLabel: `S${i}`,
        url,
        projectId:
          pickEnv(source, `VITE_RTDB_${i}_PROJECT_ID`, `EXPO_PUBLIC_RTDB_${i}_PROJECT_ID`) ||
          deriveProjectId(url) ||
          `server-${i}`,
      });
    }
  }

  const serverMap = new Map();
  BASE_DEFINITIONS.forEach((s) => {
    const cleanUrl = (s.url || '').trim();
    if (!cleanUrl) return;
    const projectId = s.projectId || deriveProjectId(cleanUrl) || s.id;
    serverMap.set(s.id, {
      id: s.id,
      label: s.label,
      shortLabel: s.shortLabel,
      description: `Node ${s.num} (${projectId})`,
      databaseUrl: cleanUrl,
      projectId,
    });
  });

  if (serverMap.size === 0) {
    BASE_DEFINITIONS.forEach((s) => {
      serverMap.set(s.id, {
        id: s.id,
        label: s.label,
        shortLabel: s.shortLabel,
        description: `Node ${s.num} (${s.id})`,
        databaseUrl: `https://${s.id}-mock.firebaseio.com`,
        projectId: s.id,
      });
    });
  }

  const enabledServersRaw = pickEnv(
    source,
    'VITE_ENABLED_SERVERS',
    'EXPO_PUBLIC_ENABLED_SERVERS'
  );
  if (enabledServersRaw) {
    const enabled = enabledServersRaw
      .split(',')
      .map((id) => id.trim().toLowerCase())
      .filter(Boolean);

    const filtered = [];
    for (const id of enabled) {
      if (serverMap.has(id)) {
        filtered.push(serverMap.get(id));
      }
    }
    if (filtered.length > 0) {
      return filtered;
    }
  }

  return Array.from(serverMap.values());
}

export const AUCTION_SERVERS = Object.freeze(buildAuctionServers());

function getKnownServerIds(servers = AUCTION_SERVERS) {
  return new Set(servers.map((server) => server.id));
}

export function isValidServer(value, servers = AUCTION_SERVERS) {
  if (value && typeof value === 'object' && value.id) {
    value = value.id;
  }
  const knownIds = getKnownServerIds(servers);
  return (
    typeof value === 'string' &&
    (knownIds.has(value) || value === SERVER_LOCAL || Boolean(LEGACY_SERVER_MAP[value]))
  );
}

export function normalizeServer(
  value,
  fallback = DEFAULT_AUCTION_SERVER,
  servers = AUCTION_SERVERS
) {
  if (value && typeof value === 'object' && value.id) {
    value = value.id;
  }
  const knownIds = getKnownServerIds(servers);
  if (typeof value === 'string') {
    if (knownIds.has(value)) return value;
    if (value === SERVER_LOCAL) return SERVER_LOCAL;
    if (LEGACY_SERVER_MAP[value]) return LEGACY_SERVER_MAP[value];
  }
  return fallback;
}

export function getServerMeta(value, servers = AUCTION_SERVERS) {
  const id = normalizeServer(value, DEFAULT_AUCTION_SERVER, servers);
  if (id === SERVER_LOCAL) return LOCAL_SERVER_META;
  return servers.find((server) => server.id === id) || servers[0];
}

export function getAuctionServer(record, servers = AUCTION_SERVERS) {
  if (!record) return DEFAULT_AUCTION_SERVER;
  const raw = record.settings?.server || record.server;
  if (raw === 'primary') return SERVER_4;
  if (raw === 'secondary') return SERVER_3;
  if (isValidServer(raw, servers)) return normalizeServer(raw, DEFAULT_AUCTION_SERVER, servers);
  return DEFAULT_AUCTION_SERVER;
}

export function getServerFromSearch(search = '', servers = AUCTION_SERVERS) {
  try {
    const query = String(search || '').replace(/^\?/, '');
    const pairs = query ? query.split('&') : [];
    let value = null;
    for (const pair of pairs) {
      const [rawKey, rawVal = ''] = pair.split('=');
      if (decodeURIComponent(rawKey) === 'server') {
        value = decodeURIComponent(rawVal);
        break;
      }
    }
    return isValidServer(value, servers)
      ? normalizeServer(value, DEFAULT_AUCTION_SERVER, servers)
      : null;
  } catch {
    return null;
  }
}

export function withServerParam(path, server, servers = AUCTION_SERVERS) {
  const value = normalizeServer(server, DEFAULT_AUCTION_SERVER, servers);
  const hashIndex = path.indexOf('#');
  const hash = hashIndex >= 0 ? path.slice(hashIndex) : '';
  const base = hashIndex >= 0 ? path.slice(0, hashIndex) : path;
  const separator = base.includes('?') ? '&' : '?';
  return `${base}${separator}server=${encodeURIComponent(value)}${hash}`;
}

export { PREFERRED_SERVER_KEY };
