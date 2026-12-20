/**
 * Directory & History Client API
 * Backed by the independent IPL Auction Node.js + PostgreSQL server.
 */

import { API_BASE_URL, apiFetch } from './backendClient.js';

function readStorageCache(storage, key, ttlMs) {
  try {
    if (typeof window === 'undefined' || !storage) return null;
    const raw = storage.getItem(key);
    if (!raw) return null;
    const item = JSON.parse(raw);
    if (Date.now() - item.ts < ttlMs) {
      return item.data;
    }
  } catch {
    /* ignore storage read errors */
  }
  return null;
}

function writeStorageCache(storage, key, data) {
  try {
    if (typeof window === 'undefined' || !storage) return;
    storage.setItem(key, JSON.stringify({ data, ts: Date.now() }));
  } catch {
    /* ignore storage quota errors */
  }
}

function removeStorageCache(storage, key) {
  try {
    if (typeof window === 'undefined' || !storage) return;
    storage.removeItem(key);
  } catch {
    /* ignore storage cleanup errors */
  }
}

const PUBLIC_ROOMS_TTL_MS = 10 * 1000;
const PUBLIC_ROOMS_KEY = 'ipl_auction_cache_public_rooms';
const PLATFORM_STATS_TTL_MS = 10 * 1000;
const PLATFORM_STATS_KEY = 'ipl_auction_cache_platform_stats';
let publicRoomsInFlight = null;
let platformStatsInFlight = null;

export async function getPublicRooms(force = false) {
  if (!force) {
    const cached = readStorageCache(
      typeof sessionStorage !== 'undefined' ? sessionStorage : null,
      PUBLIC_ROOMS_KEY,
      PUBLIC_ROOMS_TTL_MS,
    );
    if (cached) return cached;
  }
  if (publicRoomsInFlight) return publicRoomsInFlight;
  publicRoomsInFlight = (async () => {
    try {
      const res = await apiFetch('/api/auctions/public');
      const rooms = (res.data || []).map((r) => ({
        ...r,
        roomCode: r.id,
        hostName: r.host_name,
        auctionType: r.auction_type,
        teamCount: r.team_count,
        connectedCount: Number(r.connected_count ?? 0),
        lastActivityAt: r.last_activity_at,
        expiresAt: r.expires_at,
        hostExpiresAt: r.host_expires_at,
      }));
      writeStorageCache(
        typeof sessionStorage !== 'undefined' ? sessionStorage : null,
        PUBLIC_ROOMS_KEY,
        rooms,
      );
      return rooms;
    } catch (err) {
      console.warn('[directoryApi] Failed to fetch public rooms', err);
      return (
        readStorageCache(
          typeof sessionStorage !== 'undefined' ? sessionStorage : null,
          PUBLIC_ROOMS_KEY,
          Infinity,
        ) || []
      );
    } finally {
      publicRoomsInFlight = null;
    }
  })();
  return publicRoomsInFlight;
}

export function normalizeSoldSignings(entries = []) {
  if (!Array.isArray(entries)) return [];
  const deduped = new Map();
  for (const item of entries) {
    if (!item) continue;
    const isSold = item.kind ? item.kind === 'sold' : !item.status || String(item.status).toUpperCase() === 'SOLD';
    if (!isSold || !item.playerName || !item.teamId) continue;

    const id = item.id || `${item.playerId || item.playerName}:${item.teamId}:${item.timestamp || item.finalizedAt || ''}`;
    if (deduped.has(id)) continue;

    const finalizedTs = item.timestamp
      ? Number(item.timestamp)
      : item.finalizedAt
      ? new Date(item.finalizedAt).getTime()
      : 0;

    deduped.set(id, {
      id,
      kind: 'sold',
      status: 'SOLD',
      playerId: item.playerId || null,
      playerName: item.playerName,
      playerImage: item.playerImage || item.player_image_url || null,
      teamId: item.teamId,
      teamName: item.teamName || item.teamId,
      teamLogo: item.teamLogo || `/logos/${item.teamId}.svg`,
      priceCr: Number(item.priceCr || 0),
      finalizedAt: item.finalizedAt || null,
      timestamp: Number.isFinite(finalizedTs) ? finalizedTs : 0,
    });
  }
  return Array.from(deduped.values()).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
}

export function normalizePlatformStats(res = {}) {
  const soldSource =
    Array.isArray(res.recentSignings) && res.recentSignings.length > 0
      ? res.recentSignings
      : Array.isArray(res.liveFeed)
      ? res.liveFeed
      : [];
  const signings = normalizeSoldSignings(soldSource);

  return {
    activeCount: res.activeCount || 0,
    liveAuctionsCount: res.liveAuctionsCount ?? null,
    waitingRoomsCount: res.waitingRoomsCount ?? null,
    pausedAuctionsCount: res.pausedAuctionsCount ?? null,
    connectedClients: res.connectedClients ?? 0,
    totalCount: res.totalCount || 0,
    recentSignings: signings,
    liveFeed: signings,
    serverTime: res.serverTime || Date.now(),
  };
}

export async function fetchPlatformStats(force = false) {
  if (!force) {
    const cached = readStorageCache(
      typeof sessionStorage !== 'undefined' ? sessionStorage : null,
      PLATFORM_STATS_KEY,
      PLATFORM_STATS_TTL_MS,
    );
    if (cached) return cached;
  }
  if (platformStatsInFlight) return platformStatsInFlight;
  platformStatsInFlight = (async () => {
    try {
      const res = await apiFetch('/api/auctions/stats');
      const data = normalizePlatformStats(res);
      writeStorageCache(
        typeof sessionStorage !== 'undefined' ? sessionStorage : null,
        PLATFORM_STATS_KEY,
        data,
      );
      return data;
    } catch (err) {
      console.warn('[directoryApi] Failed to fetch platform stats', err);
      return (
        readStorageCache(
          typeof sessionStorage !== 'undefined' ? sessionStorage : null,
          PLATFORM_STATS_KEY,
          Infinity,
        ) || normalizePlatformStats({})
      );
    } finally {
      platformStatsInFlight = null;
    }
  })();
  return platformStatsInFlight;
}

export function subscribePlatformActivityStream({ onStats, onStatusChange } = {}) {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return () => {};
  }

  let closed = false;
  onStatusChange?.('connecting');
  const source = new EventSource(`${API_BASE_URL}/api/auctions/activity/stream`);

  const handleActivity = (evt) => {
    if (closed) return;
    try {
      const parsed = JSON.parse(evt.data || '{}');
      const data = normalizePlatformStats(parsed);
      writeStorageCache(
        typeof sessionStorage !== 'undefined' ? sessionStorage : null,
        PLATFORM_STATS_KEY,
        data,
      );
      onStatusChange?.('connected');
      onStats?.(data);
    } catch {
      // Ignore malformed SSE payload
    }
  };

  source.addEventListener('activity', handleActivity);
  source.onopen = () => {
    if (!closed) onStatusChange?.('connected');
  };
  source.onerror = () => {
    if (closed) return;
    onStatusChange?.(source.readyState === EventSource.CONNECTING ? 'reconnecting' : 'offline');
  };

  return () => {
    closed = true;
    source.removeEventListener('activity', handleActivity);
    source.close();
    onStatusChange?.('closed');
  };
}

const ROOM_RECORD_TTL_MS = 15 * 1000;

export async function fetchAuctionRecord(roomId) {
  if (!roomId) return null;
  const key = `ipl_auction_cache_room_${roomId}`;
  const cached = readStorageCache(
    typeof sessionStorage !== 'undefined' ? sessionStorage : null,
    key,
    ROOM_RECORD_TTL_MS,
  );
  if (cached) return cached;

  try {
    const res = await apiFetch(`/api/auctions/${encodeURIComponent(roomId)}`);
    if (!res?.auction) return null;
    const a = res.auction;
    const record = {
      ...a,
      id: a.id,
      host_id: a.host_user_id,
      host_name: a.host_name,
      auction_type: a.auction_type,
      status: a.status,
      is_public: a.is_public,
      bid_timer_sec: a.bid_timer_sec,
      participants: res.participants || [],
      results: res.results || [],
      aiAnalysis: a.ai_analysis || null,
    };
    writeStorageCache(
      typeof sessionStorage !== 'undefined' ? sessionStorage : null,
      key,
      record,
    );
    return record;
  } catch (err) {
    console.warn('[directoryApi] Failed to fetch auction record', err);
    return null;
  }
}

export async function writeAuctionRecord(payload) {
  try {
    const res = await apiFetch('/api/auctions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return { data: res, error: null };
  } catch (err) {
    return { data: null, error: err };
  }
}

export async function insertAuctionRecord(payload) {
  return writeAuctionRecord(payload);
}

export async function upsertAuctionRecord(payload) {
  return writeAuctionRecord(payload);
}

export async function updateAuctionRecord(roomId, updates) {
  if (!roomId) return { error: null };
  try {
    const body = {};
    if (updates.status === 'cancelled') body.status = 'cancelled';
    if (typeof updates.is_public === 'boolean' || typeof updates.isPublic === 'boolean') {
      body.isPublic = updates.isPublic ?? updates.is_public;
    }
    if (updates.bidTimerSec !== undefined || updates.bid_timer_sec !== undefined) {
      body.bidTimerSec = Number(updates.bidTimerSec ?? updates.bid_timer_sec);
    }

    if (Object.keys(body).length === 0) {
      return { data: null, error: null };
    }

    const res = await apiFetch(`/api/auctions/${encodeURIComponent(roomId)}/settings`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    removeStorageCache(
      typeof sessionStorage !== 'undefined' ? sessionStorage : null,
      `ipl_auction_cache_room_${roomId}`,
    );
    return { data: res, error: null };
  } catch (err) {
    console.warn('[directoryApi] Failed to update auction', err);
    return { data: null, error: err };
  }
}

export async function deleteAuctionRecord(roomId) {
  if (!roomId) return { error: null };
  try {
    await apiFetch(`/api/admin/auctions/${encodeURIComponent(roomId)}`, {
      method: 'DELETE',
    });
    removeStorageCache(
      typeof sessionStorage !== 'undefined' ? sessionStorage : null,
      `ipl_auction_cache_room_${roomId}`,
    );
    removeStorageCache(
      typeof sessionStorage !== 'undefined' ? sessionStorage : null,
      PUBLIC_ROOMS_KEY,
    );
    return { error: null };
  } catch (err) {
    return { error: err };
  }
}

export async function flushTeamsData() {
  // Handled atomically on the backend during auction settlement/completion
  return { data: null, error: null };
}

export async function fetchTeamsForAuction(auctionId) {
  if (!auctionId) return [];
  try {
    const res = await apiFetch(`/api/auctions/${encodeURIComponent(auctionId)}`);
    return (res.participants || []).map((p) => ({
      id: p.id,
      userId: p.userId || p.user_id || p.id,
      teamId: p.teamId || p.team_id,
      teamName: p.teamName || p.participant_name || p.team_id,
      isBot: Boolean(p.is_bot),
      isHost: Boolean(p.is_host),
      budgetRemaining: Number(p.budgetRemaining ?? p.budget_remaining_cr ?? 0),
      spent: Number(p.spent ?? p.spent_cr ?? 0),
      squad: Array.isArray(p.squad) ? p.squad : [],
    }));
  } catch (err) {
    console.warn('[directoryApi] Failed to fetch teams for auction', err);
    return [];
  }
}

const HISTORY_TTL_MS = 60 * 1000;

export async function fetchUserHistory(userId) {
  if (!userId) return [];
  const key = `ipl_auction_cache_history_${userId}`;
  const cached = readStorageCache(
    typeof localStorage !== 'undefined' ? localStorage : null,
    key,
    HISTORY_TTL_MS,
  );
  if (cached) return cached;

  try {
    const res = await apiFetch('/api/users/history');
    const list = (res.data || []).map((item) => ({
      id: item.id,
      auction_id: item.roomId,
      roomId: item.roomId,
      team_id: item.teamId,
      teamId: item.teamId,
      team_name: item.teamName,
      teamName: item.teamName,
      auction_type: item.mode,
      mode: item.mode,
      status: item.status,
      budget_remaining: item.budgetRemaining,
      budgetRemaining: item.budgetRemaining,
      spent: item.spent,
      squad: item.squad || [],
      created_at: item.createdAt,
      createdAt: item.createdAt,
    }));
    writeStorageCache(
      typeof localStorage !== 'undefined' ? localStorage : null,
      key,
      list,
    );
    return list;
  } catch (err) {
    console.warn('[directoryApi] Failed to fetch user history', err);
    return (
      readStorageCache(
        typeof localStorage !== 'undefined' ? localStorage : null,
        key,
        Infinity,
      ) || []
    );
  }
}

export async function deleteUserHistoryEntry(participantId, userId = null) {
  if (!participantId) return { error: null };
  try {
    await apiFetch(`/api/users/history/${encodeURIComponent(participantId)}`, {
      method: 'DELETE',
    });
    if (userId) {
      removeStorageCache(
        typeof localStorage !== 'undefined' ? localStorage : null,
        `ipl_auction_cache_history_${userId}`,
      );
    }
    return { error: null };
  } catch (err) {
    return { error: err };
  }
}

export async function fetchAdminAuctions() {
  try {
    const [overview, list] = await Promise.all([
      apiFetch('/api/admin/overview'),
      apiFetch('/api/admin/auctions'),
    ]);
    const auctions = list.auctions || [];
    const completedCount = auctions.filter((a) => a.status === 'completed').length;
    return {
      totalCount: overview.totalAuctions ?? auctions.length,
      activeCount: overview.activeAuctions ?? 0,
      completedCount,
      totalUsers: overview.totalUsers ?? 0,
      totalBids: overview.totalBids ?? 0,
      totalFeedbacks: overview.totalFeedbacks ?? 0,
      auctions,
      error: null,
    };
  } catch (err) {
    console.warn('[directoryApi] Failed to fetch admin data', err);
    return {
      totalCount: 0,
      activeCount: 0,
      completedCount: 0,
      totalUsers: 0,
      totalBids: 0,
      totalFeedbacks: 0,
      auctions: [],
      error: err,
    };
  }
}

export async function getAuctionAiRating(auctionId) {
  if (!auctionId) return { analysis: null };
  try {
    return await apiFetch(`/api/auctions/${encodeURIComponent(auctionId)}/ai-rating`);
  } catch (err) {
    return { analysis: null, error: err.message };
  }
}

export async function generateAuctionAiRating(auctionId, payload = {}) {
  if (!auctionId) return { analysis: null };
  try {
    return await apiFetch(`/api/auctions/${encodeURIComponent(auctionId)}/ai-rating`, {
      method: 'POST',
      body: JSON.stringify({ force: Boolean(payload?.force) }),
    });
  } catch (err) {
    return { analysis: null, error: err.message };
  }
}

export async function fetchUserProfile() {
  try {
    const res = await apiFetch('/api/users/profile');
    return res.data || null;
  } catch {
    return null;
  }
}

export async function saveUserProfile(profile) {
  try {
    const res = await apiFetch('/api/users/profile', {
      method: 'PUT',
      body: JSON.stringify(profile),
    });
    return { data: res, error: null };
  } catch (err) {
    return { data: null, error: err };
  }
}

export async function dispatchAuctionNotification() {
  // Server triggers remote notifications directly on auction events
  return { sent: 0 };
}
