import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiFetch } from './backendClient';

const CACHE_PREFIX = 'ipl_auction_mobile_cache_';

async function readCache<T>(key: string, maxAgeMs: number): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { data: T; ts: number };
    if (Date.now() - parsed.ts <= maxAgeMs) {
      return parsed.data;
    }
  } catch {
    // Ignore corrupted cache
  }
  return null;
}

async function writeCache<T>(key: string, data: T): Promise<void> {
  try {
    await AsyncStorage.setItem(
      CACHE_PREFIX + key,
      JSON.stringify({ data, ts: Date.now() })
    );
  } catch {
    // Best effort
  }
}

export interface PublicRoomSummary {
  id: string;
  server?: string;
  auctionType?: string;
  status?: string;
  playerCount?: number;
  connectedCount?: number;
  hostName?: string;
  createdAt?: number;
  lastActivityAt?: string | null;
  expiresAt?: string | null;
  hostExpiresAt?: string | null;
}

export async function getPublicRooms(force = false): Promise<PublicRoomSummary[]> {
  if (!force) {
    const cached = await readCache<PublicRoomSummary[]>('public_rooms', 30_000);
    if (cached) return cached;
  }
  try {
    const res = await apiFetch<{ data: any[] }>('/api/auctions/public');
    const list: PublicRoomSummary[] = (res.data || []).map((r) => ({
      id: r.id,
      server: 'server-1',
      auctionType: r.auction_type || 'mega',
      status: r.status || 'waiting',
      playerCount: Number(r.team_count || 1),
      connectedCount: Number(r.connected_count ?? 0),
      hostName: r.host_name || 'Host',
      createdAt: r.created_at ? new Date(r.created_at).getTime() : Date.now(),
      lastActivityAt: r.last_activity_at || null,
      expiresAt: r.expires_at || null,
      hostExpiresAt: r.host_expires_at || null,
    }));
    await writeCache('public_rooms', list);
    return list;
  } catch {
    return (await readCache<PublicRoomSummary[]>('public_rooms', Infinity)) || [];
  }
}

export async function fetchAuctionRecord(roomId: string) {
  if (!roomId) return null;
  try {
    const res = await apiFetch<{ auction: any; participants: any[]; results?: any[] }>(
      `/api/auctions/${encodeURIComponent(roomId)}`
    );
    return res?.auction ? { ...res.auction, participants: res.participants || [] } : null;
  } catch {
    return null;
  }
}

export async function fetchUserHistory(userId: string) {
  if (!userId) return [];
  const cacheKey = `history_${userId}`;
  try {
    const res = await apiFetch<{ data: any[] }>('/api/users/history');
    const rows = (res.data || []).map((item) => ({
      id: item.id,
      roomId: item.roomId,
      auction_id: item.roomId,
      team_id: item.teamId,
      teamId: item.teamId,
      team_name: item.teamName,
      teamName: item.teamName,
      auction_type: item.mode,
      status: item.status,
      budget_remaining: item.budgetRemaining,
      spent: item.spent,
      squad: item.squad || [],
      created_at: item.createdAt,
    }));
    await writeCache(cacheKey, rows);
    return rows;
  } catch {
    return (await readCache<any[]>(cacheKey, Infinity)) || [];
  }
}

export async function fetchTeamsForAuction(auctionId: string) {
  if (!auctionId) return [];
  try {
    const res = await apiFetch<{ participants: any[] }>(
      `/api/auctions/${encodeURIComponent(auctionId)}`
    );
    return (res.participants || []).map((p) => ({
      id: p.id,
      userId: p.userId || p.user_id || p.id,
      teamId: p.teamId || p.team_id,
      teamName: p.teamName || p.participant_name || p.team_id,
      budgetRemaining: Number(p.budgetRemaining ?? p.budget_remaining_cr ?? 0),
      spent: Number(p.spent ?? p.spent_cr ?? 0),
      squad: Array.isArray(p.squad) ? p.squad : [],
    }));
  } catch {
    return [];
  }
}

export async function syncSoloAuctionRecord(payload: Record<string, any>) {
  try {
    const res = await apiFetch('/api/auctions/solo/sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return { data: res, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

export async function fetchUserProfile() {
  try {
    const res = await apiFetch<{ data: any }>('/api/users/profile');
    return res.data || null;
  } catch {
    return null;
  }
}

export async function saveUserProfile(profile: {
  displayName?: string | null;
  favoriteTeam?: string;
  themePreference?: 'dark' | 'light';
  notificationsEnabled?: boolean;
}) {
  try {
    const res = await apiFetch('/api/users/profile', {
      method: 'PUT',
      body: JSON.stringify({
        ...(profile.displayName ? { displayName: profile.displayName } : {}),
        ...(profile.favoriteTeam ? { favoriteTeam: profile.favoriteTeam } : {}),
        ...(profile.themePreference ? { themePreference: profile.themePreference } : {}),
        ...(profile.notificationsEnabled !== undefined
          ? { notificationsEnabled: profile.notificationsEnabled }
          : {}),
        preferredPlatform: Platform.OS === 'ios' ? 'ios' : 'android',
      }),
    });
    return { data: res, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

export async function registerPushToken(params: {
  token: string;
  userId?: string;
  deviceName?: string | null;
  enabled?: boolean;
}) {
  try {
    return await apiFetch('/api/notifications/tokens', {
      method: 'POST',
      body: JSON.stringify({
        token: params.token,
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
        deviceName: params.deviceName || null,
        enabled: params.enabled !== false,
      }),
    });
  } catch {
    return { success: false };
  }
}

export async function unregisterPushToken(token: string) {
  try {
    return await apiFetch(`/api/notifications/tokens?token=${encodeURIComponent(token)}`, {
      method: 'DELETE',
    });
  } catch {
    return { success: false };
  }
}

export async function generateAuctionAiRating(auctionId: string, force = false) {
  try {
    return await apiFetch(`/api/auctions/${encodeURIComponent(auctionId)}/ai-rating`, {
      method: 'POST',
      body: JSON.stringify({ force }),
    });
  } catch (err: any) {
    return { analysis: null, error: err?.message || 'AI Scout unreachable' };
  }
}

export async function fetchTeamDetails(teamId: string) {
  try {
    const res = await apiFetch<{ data: any }>(`/api/teams/${encodeURIComponent(teamId)}`);
    return res?.data || null;
  } catch {
    return null;
  }
}

export async function fetchPlayerDetails(playerId: string) {
  try {
    const res = await apiFetch<{ data: any }>(`/api/players/${encodeURIComponent(playerId)}`);
    return res?.data || null;
  } catch {
    return null;
  }
}

export async function fetchNotifications() {
  try {
    const res = await apiFetch<{ data: any[] }>('/api/notifications');
    return Array.isArray(res?.data) ? res.data : [];
  } catch {
    return [];
  }
}

export async function markNotificationRead(notificationId: string) {
  try {
    await apiFetch(`/api/notifications/${encodeURIComponent(notificationId)}/read`, {
      method: 'PATCH',
    });
    return true;
  } catch {
    return false;
  }
}

export async function submitUserFeedback(payload: {
  category: 'general' | 'bug' | 'feature' | 'ui';
  rating: number;
  message: string;
}) {
  return apiFetch<{ success: boolean; id?: string }>('/api/feedback', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
