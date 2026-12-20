import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  IPL_PLAYERS,
  AUCTION_MODE_MAP,
  DEFAULT_AUCTION_SERVER,
  SERVER_LOCAL,
  localAuctionReducer,
  buildSoloPersistPayload,
  createSoloBotLoop,
  formatBidErrorMessage,
  shouldAcceptAuctionSnapshot,
  toFiniteNumber,
} from '../../../shared/index.js';
import { apiFetch, connectRoomSocket } from '../services/backendClient';
import { syncSoloAuctionRecord } from '../services/directoryApi';
import {
  loadLocalSoloRoomAsync,
  saveLocalSoloRoomAsync,
} from '../services/localStorageEngine';
import { sendLocalAuctionNotification } from '../services/notifications';
import { useAuth } from './AuthContext';

export interface AuctionRoomState {
  id: string;
  server: string;
  hostId: string;
  createdByUserId?: string;
  hostName: string;
  status: 'waiting' | 'active' | 'paused' | 'completed' | 'cancelled' | 'expired' | 'offline';
  lastActivityAt?: string | null;
  expiresAt?: string | null;
  expiredAt?: string | null;
  hostOfflineSince?: string | null;
  hostExpiresAt?: string | null;
  pausedAt?: string | null;
  pauseReason?: string | null;
  connectedHumansCount?: number;
  auctionType: string;
  isPublic: boolean;
  squadLimit: number;
  overseasLimit: number;
  players: any[];
  playerOrder: number[];
  bannedPlayers: string[];
  settings: Record<string, any>;
  teams: any[];
  messages: any[];
  recentBids?: any[];
  results?: any[];
  live: Record<string, any> | null;
}

interface AuctionContextValue {
  room: AuctionRoomState | null;
  live: Record<string, any> | null;
  myTeam: any | null;
  roomTeams: any[];
  messages: any[];
  loading: boolean;
  socketConnected: boolean;
  socketStatus: string;
  syncError: string | null;
  activeServer: string;
  createCloudRoom: (params: {
    roomId: string;
    userId: string;
    displayName: string;
    teamId: string;
    auctionType: string;
    isPublic: boolean;
    server?: string;
  }) => Promise<{ id: string; server: string }>;
  createAiCloudRoom: (params: {
    userId: string;
    displayName: string;
    teamId: string;
    auctionType: string;
  }) => Promise<{ id: string; server: string }>;
  createLocalSoloRoom: (params: {
    roomId: string;
    userId: string;
    displayName: string;
    teamId: string;
    auctionType: string;
    initialStatus?: 'waiting' | 'active';
  }) => Promise<AuctionRoomState>;
  joinCloudRoom: (params: {
    roomId: string;
    userId: string;
    displayName: string;
    serverHint?: string | null;
  }) => Promise<string>;
  subscribeToRoom: (roomId: string, serverHint?: string | null) => void;
  unsubscribeRoom: () => void;
  selectFranchise: (teamId: string) => Promise<void>;
  fillEmptyTeamsWithBots: () => Promise<void>;
  removeBotTeam: (botParticipantId: string) => Promise<void>;
  startAuction: () => Promise<void>;
  placeBid: (amount: number) => Promise<{ ok: boolean; reason?: string }>;
  votePass: () => Promise<void>;
  togglePause: () => Promise<void>;
  claimHost: () => Promise<void>;
  endAuctionEarly: () => Promise<void>;
  fastForwardSolo: () => Promise<void>;
  sendChatMessage: (text: string) => Promise<void>;
}

const AuctionContext = createContext<AuctionContextValue>({} as AuctionContextValue);

function getModeConfig(auctionType: string) {
  const mode = AUCTION_MODE_MAP[auctionType] || AUCTION_MODE_MAP.mega;
  return {
    budget: mode.budgetCr,
    minSquad: mode.minSquad,
    squadLimit: mode.maxSquad,
    overseasLimit: mode.maxOverseas,
    bidTimer: 10,
  };
}

function mapSnapshotToRoom(snap: any): AuctionRoomState | null {
  if (!snap?.auction) return null;
  const auc = snap.auction;
  const participants = Array.isArray(snap.participants) ? snap.participants : [];

  const teams = participants.map((p: any) => ({
    id: p.id,
    participantId: p.id,
    userId: p.user_id || p.userId || p.id,
    teamId: p.team_id || p.teamId,
    teamName: p.participant_name || p.teamName || p.team_id,
    budgetRemaining: Number(p.budgetRemaining ?? p.budget_remaining_cr ?? 0),
    spent: Number(p.spent ?? p.spent_cr ?? 0),
    squad: Array.isArray(p.squad) ? p.squad : [],
    isBot: Boolean(p.is_bot),
    isHost: Boolean(p.is_host),
    personalityKey: p.personalityKey || p.personality_key || null,
    personalityLabel: p.personalityLabel || p.personality_label || null,
  }));

  const players = participants.map((p: any) => ({
    id: p.is_bot ? p.id : p.user_id || p.id,
    participantId: p.id,
    name: p.participant_name || p.teamName || 'Manager',
    team: p.team_id || p.teamId,
    isHost: Boolean(p.is_host),
    isBot: Boolean(p.is_bot),
    personalityKey: p.personalityKey || p.personality_key || null,
    personalityLabel: p.personalityLabel || p.personality_label || null,
    isOnline: p.is_bot ? true : Boolean(p.is_online),
    presenceStatus: p.is_bot
      ? 'online'
      : p.presence_status || (p.is_online ? 'online' : 'offline'),
    activeConnections: Number(p.active_connections || 0),
  }));

  const rawLive = auc.live_state || null;
  const live = rawLive
    ? {
        ...rawLive,
        pausedRemainingMs: rawLive.pausedRemainingMs ?? rawLive.remainingMs ?? null,
      }
    : null;

  const messages = Array.isArray(snap.messages)
    ? snap.messages.map((m: any) => ({
        id: m.id,
        sender: m.sender || m.sender_name || 'Manager',
        senderId: m.senderId || m.user_id,
        teamId: m.teamId || m.team_id || null,
        type: m.type || m.message_type || 'chat',
        text: m.text || m.body || '',
        timestamp: m.timestamp || Date.now(),
      }))
    : [];

  return {
    id: auc.id,
    server: DEFAULT_AUCTION_SERVER,
    hostId: auc.host_user_id,
    createdByUserId: auc.created_by_user_id || auc.host_user_id,
    hostName: auc.host_name,
    status: auc.status,
    auctionType: auc.auction_type || 'mega',
    isPublic: auc.is_public !== false,
    lastActivityAt: auc.last_activity_at || null,
    expiresAt: auc.expires_at || null,
    expiredAt: auc.expired_at || null,
    hostOfflineSince: auc.host_offline_since || null,
    hostExpiresAt: auc.host_expires_at || null,
    pausedAt: auc.paused_at || null,
    pauseReason: auc.pause_reason || null,
    connectedHumansCount: Number(auc.connected_humans_count ?? 0),
    squadLimit: toFiniteNumber(auc.max_squad, 25),
    overseasLimit: toFiniteNumber(auc.max_overseas, 8),
    players,
    playerOrder: Array.isArray(auc.player_order) ? auc.player_order : [],
    bannedPlayers: Array.isArray(auc.settings?.bannedUserIds) ? auc.settings.bannedUserIds : [],
    settings: {
      ...(auc.settings || {}),
      budget: toFiniteNumber(auc.budget_cr, 120),
      bidTimer: toFiniteNumber(auc.bid_timer_sec, 10),
    },
    teams,
    messages,
    recentBids: Array.isArray(snap.recentBids) ? snap.recentBids : [],
    results: Array.isArray(snap.results) ? snap.results : [],
    live,
  };
}

function mergePartialRoomState(prev: AuctionRoomState, snap: any): AuctionRoomState {
  if (!prev || !snap?.auction) return prev;
  const auc = snap.auction;
  const rawLive = auc.live_state || null;
  const live = rawLive
    ? {
        ...rawLive,
        pausedRemainingMs: rawLive.pausedRemainingMs ?? rawLive.remainingMs ?? null,
      }
    : prev.live || null;

  let nextRecentBids = prev.recentBids || [];
  if (Array.isArray(snap.recentBids)) {
    nextRecentBids = snap.recentBids;
  } else if (snap.latestBid) {
    nextRecentBids = [
      snap.latestBid,
      ...nextRecentBids.filter((b: any) => b.id !== snap.latestBid.id),
    ].slice(0, 20);
  }

  return {
    ...prev,
    status: auc.status ?? prev.status,
    hostId: auc.host_user_id ?? prev.hostId,
    createdByUserId: auc.created_by_user_id || auc.host_user_id || prev.createdByUserId,
    lastActivityAt: auc.last_activity_at ?? prev.lastActivityAt,
    expiresAt: auc.expires_at !== undefined ? auc.expires_at : prev.expiresAt,
    expiredAt: auc.expired_at !== undefined ? auc.expired_at : prev.expiredAt,
    hostOfflineSince:
      auc.host_offline_since !== undefined ? auc.host_offline_since : prev.hostOfflineSince,
    hostExpiresAt:
      auc.host_expires_at !== undefined ? auc.host_expires_at : prev.hostExpiresAt,
    pausedAt: auc.paused_at !== undefined ? auc.paused_at : prev.pausedAt,
    pauseReason: auc.pause_reason !== undefined ? auc.pause_reason : prev.pauseReason,
    connectedHumansCount:
      auc.connected_humans_count !== undefined
        ? Number(auc.connected_humans_count)
        : prev.connectedHumansCount,
    recentBids: nextRecentBids,
    live,
  };
}

export function AuctionProvider({ children }: { children: React.ReactNode }) {
  const { user, notificationsEnabled } = useAuth();

  const [room, setRoomState] = useState<AuctionRoomState | null>(null);
  const [activeServer, setActiveServer] = useState<string>(DEFAULT_AUCTION_SERVER);
  const [soloState, setSoloState] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);
  const [socketStatus, setSocketStatus] = useState<string>('disconnected');
  const [syncError, setSyncError] = useState<string | null>(null);

  const socketRef = useRef<{
    send: (t: string, p?: any) => boolean;
    isConnected?: () => boolean;
    request?: (t: string, p?: any, timeoutMs?: number) => Promise<any>;
    close: () => void;
  } | null>(null);
  const botLoopRef = useRef<{ start: () => void; stop: () => void } | null>(null);
  const soloStateRef = useRef<any | null>(null);
  const lockRef = useRef({ current: true });
  const notifiedLotRef = useRef<string | null>(null);
  const snapshotCursorRef = useRef<Record<string, any> | null>(null);
  const hasWsSnapshotRef = useRef<boolean>(false);
  const fullSnapshotRoomIdRef = useRef<string | null>(null);
  const pauseInFlightRef = useRef<boolean>(false);

  const applyServerSnapshot = useCallback((snap: any, source: 'http_initial' | 'http' | 'ws' | 'ws_reconnect' | 'resync' = 'http') => {
    if (!snap?.auction) return null;
    const roomId = snap.auction.id;
    const isPartial = Boolean(snap.partial);

    if (source === 'ws') {
      hasWsSnapshotRef.current = true;
    } else if (
      source === 'http_initial' &&
      hasWsSnapshotRef.current &&
      fullSnapshotRoomIdRef.current === roomId
    ) {
      return null;
    }

    if (!isPartial && fullSnapshotRoomIdRef.current !== roomId) {
      fullSnapshotRoomIdRef.current = roomId;
      const mappedFull = mapSnapshotToRoom(snap);
      if (mappedFull) {
        const orderCheck = shouldAcceptAuctionSnapshot(snap, snapshotCursorRef.current);
        if (orderCheck.accept) {
          snapshotCursorRef.current = orderCheck.nextCursor;
          setRoomState(mappedFull);
          return mappedFull;
        }
        setRoomState((prev) =>
          prev && prev.id === roomId
            ? {
                ...mappedFull,
                status: prev.status,
                hostId: prev.hostId,
                pausedAt: prev.pausedAt,
                pauseReason: prev.pauseReason,
                lastActivityAt: prev.lastActivityAt,
                expiresAt: prev.expiresAt,
                expiredAt: prev.expiredAt,
                hostOfflineSince: prev.hostOfflineSince,
                hostExpiresAt: prev.hostExpiresAt,
                connectedHumansCount: prev.connectedHumansCount,
                live: prev.live,
                recentBids:
                  prev.recentBids && prev.recentBids.length > 0
                    ? prev.recentBids
                    : mappedFull.recentBids,
              }
            : prev
        );
        return mappedFull;
      }
    }

    const orderCheck = shouldAcceptAuctionSnapshot(snap, snapshotCursorRef.current);
    if (!orderCheck.accept) {
      return null;
    }
    snapshotCursorRef.current = orderCheck.nextCursor;

    if (isPartial) {
      const preview = mapSnapshotToRoom(snap);
      setRoomState((prev) =>
        prev && prev.id === roomId ? mergePartialRoomState(prev, snap) : preview || prev
      );
      return preview;
    }

    fullSnapshotRoomIdRef.current = roomId;
    const mapped = mapSnapshotToRoom(snap);
    if (mapped) {
      setRoomState(mapped);
    }
    return mapped;
  }, []);

  useEffect(() => {
    soloStateRef.current = soloState;
  }, [soloState]);

  const clearSubscriptions = useCallback(() => {
    if (socketRef.current) {
      socketRef.current.close();
      socketRef.current = null;
    }
    if (botLoopRef.current) {
      botLoopRef.current.stop();
      botLoopRef.current = null;
    }
  }, []);

  const unsubscribeRoom = useCallback(() => {
    clearSubscriptions();
    setRoomState(null);
    setSoloState(null);
    setSyncError(null);
  }, [clearSubscriptions]);

  useEffect(() => {
    return () => clearSubscriptions();
  }, [clearSubscriptions]);

  const updateSolo = useCallback(
    (action: any) => {
      const prev = soloStateRef.current;
      if (!prev) return null;
      const next = localAuctionReducer(prev, action) as any;
      soloStateRef.current = next;
      setSoloState(next);
      saveLocalSoloRoomAsync(next).catch(() => {});

      const mapped: AuctionRoomState = {
        id: next.id,
        server: SERVER_LOCAL,
        hostId: next.hostId,
        hostName: next.hostName,
        status: next.status,
        auctionType: next.auctionType,
        isPublic: false,
        squadLimit: toFiniteNumber(next.squadLimit, 25),
        overseasLimit: toFiniteNumber(next.overseasLimit, 8),
        players: next.players || [],
        playerOrder: next.playerOrder || [],
        bannedPlayers: [],
        settings: next.settings || {},
        teams: next.roomTeams || next.teams || [],
        messages: next.messages || [],
        recentBids: Array.isArray(next.recentBids) ? next.recentBids : [],
        results: Array.isArray(next.results) ? next.results : [],
        live: next.currentAuction || null,
      };
      setRoomState(mapped);

      if (next.status === 'completed' && !next.synced) {
        const payload = buildSoloPersistPayload(next);
        if (payload && !user?.id?.startsWith('local_guest_')) {
          syncSoloAuctionRecord({
            id: payload.auction?.id || next.id,
            hostName: payload.auction?.host_name || next.hostName,
            auctionType: payload.auction?.auction_type || next.auctionType,
            squadLimit: payload.auction?.squad_limit || next.squadLimit,
            overseasLimit: payload.auction?.overseas_limit || next.overseasLimit,
            settings: payload.auction?.settings || next.settings,
            teams: payload.teams || [],
          })
            .then(() => {
              const cur = soloStateRef.current;
              if (cur && cur.id === next.id && !cur.synced) {
                const updated = { ...cur, synced: true };
                soloStateRef.current = updated;
                setSoloState(updated);
                saveLocalSoloRoomAsync(updated).catch(() => {});
              }
            })
            .catch(() => {});
        }
      }
      return next;
    },
    [user?.id]
  );

  const createCloudRoom = async ({
    teamId,
    auctionType,
    isPublic,
  }: {
    roomId: string;
    userId: string;
    displayName: string;
    teamId: string;
    auctionType: string;
    isPublic: boolean;
    server?: string;
  }) => {
    const snap = await apiFetch('/api/auctions', {
      method: 'POST',
      body: JSON.stringify({
        auctionType,
        isPublic: Boolean(isPublic),
        teamId: teamId || 'MI',
        bidTimerSec: 10,
      }),
    });
    const mapped = mapSnapshotToRoom(snap);
    if (mapped) setRoomState(mapped);
    setActiveServer(DEFAULT_AUCTION_SERVER);
    return { id: snap.auction.id, server: DEFAULT_AUCTION_SERVER };
  };

  const createAiCloudRoom = async ({
    teamId,
    auctionType,
  }: {
    userId: string;
    displayName: string;
    teamId: string;
    auctionType: string;
  }) => {
    const created = await apiFetch('/api/auctions', {
      method: 'POST',
      body: JSON.stringify({
        auctionType,
        isPublic: false,
        teamId: teamId || 'MI',
        bidTimerSec: 10,
      }),
    });
    const roomId = created?.auction?.id;
    if (!roomId) {
      throw new Error('Failed to create AI auction room.');
    }
    const filled = await apiFetch(`/api/auctions/${encodeURIComponent(roomId)}/bots`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const mapped = mapSnapshotToRoom(filled);
    if (mapped) setRoomState(mapped);
    setActiveServer(DEFAULT_AUCTION_SERVER);
    return { id: roomId, server: DEFAULT_AUCTION_SERVER };
  };

  const createLocalSoloRoom = async ({
    roomId,
    userId,
    displayName,
    teamId,
    auctionType,
    initialStatus = 'waiting',
  }: {
    roomId: string;
    userId: string;
    displayName: string;
    teamId: string;
    auctionType: string;
    initialStatus?: 'waiting' | 'active';
  }) => {
    const cfg = getModeConfig(auctionType);
    const state = localAuctionReducer(null, {
      type: 'INIT_AUCTION',
      roomId,
      humanUser: { uid: userId, displayName, team: teamId },
      auctionType,
      initialStatus,
      settings: cfg,
      bidTimer: 10,
    }) as any;
    await saveLocalSoloRoomAsync(state);
    soloStateRef.current = state;
    setSoloState(state);
    setActiveServer(SERVER_LOCAL);
    const mapped: AuctionRoomState = {
      id: state.id,
      server: SERVER_LOCAL,
      hostId: userId,
      hostName: displayName,
      status: state.status,
      auctionType: state.auctionType,
      isPublic: false,
      squadLimit: toFiniteNumber(state.squadLimit, 25),
      overseasLimit: toFiniteNumber(state.overseasLimit, 8),
      players: state.players || [],
      playerOrder: state.playerOrder || [],
      bannedPlayers: [],
      settings: state.settings || cfg,
      teams: state.roomTeams || [],
      messages: state.messages || [],
      recentBids: Array.isArray(state.recentBids) ? state.recentBids : [],
      results: Array.isArray(state.results) ? state.results : [],
      live: state.currentAuction || null,
    };
    setRoomState(mapped);
    return mapped;
  };

  const joinCloudRoom = async ({
    roomId,
  }: {
    roomId: string;
    userId: string;
    displayName: string;
    serverHint?: string | null;
  }) => {
    const snap = await apiFetch(`/api/auctions/${encodeURIComponent(roomId)}/join`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const mapped = mapSnapshotToRoom(snap);
    if (mapped) setRoomState(mapped);
    return DEFAULT_AUCTION_SERVER;
  };

  const subscribeToRoom = useCallback(
    (targetRoomId: string, serverHint?: string | null) => {
      clearSubscriptions();
      setSyncError(null);
      setLoading(true);
      snapshotCursorRef.current = null;
      hasWsSnapshotRef.current = false;
      fullSnapshotRoomIdRef.current = null;
      let hasConnectedOnce = false;

      const resolvedServer =
        serverHint === SERVER_LOCAL || targetRoomId.startsWith('SOLO-')
          ? SERVER_LOCAL
          : DEFAULT_AUCTION_SERVER;

      setActiveServer(resolvedServer);

      if (resolvedServer === SERVER_LOCAL) {
        loadLocalSoloRoomAsync(targetRoomId)
          .then((saved) => {
            if (!saved) {
              setSyncError('Saved solo session not found on this device.');
              setLoading(false);
              return;
            }
            soloStateRef.current = saved;
            setSoloState(saved);
            setRoomState({
              id: saved.id,
              server: SERVER_LOCAL,
              hostId: saved.hostId,
              hostName: saved.hostName,
              status: saved.status,
              auctionType: saved.auctionType,
              isPublic: false,
              squadLimit: toFiniteNumber(saved.squadLimit, 25),
              overseasLimit: toFiniteNumber(saved.overseasLimit, 8),
              players: saved.players || [],
              playerOrder: saved.playerOrder || [],
              bannedPlayers: [],
              settings: saved.settings || {},
              teams: saved.roomTeams || saved.teams || [],
              messages: saved.messages || [],
              recentBids: Array.isArray(saved.recentBids) ? saved.recentBids : [],
              results: Array.isArray(saved.results) ? saved.results : [],
              live: saved.currentAuction || null,
            });
            setSocketConnected(true);
            setLoading(false);

            const loop = createSoloBotLoop({
              getState: () => soloStateRef.current,
              updateState: (act: any) => updateSolo(act),
              intervalMs: 250,
              celebrate: true,
              pacing: true,
            });
            botLoopRef.current = loop;
            if (lockRef.current) loop.start();
          })
          .catch(() => {
            setSyncError('Failed to load solo room.');
            setLoading(false);
          });
        return;
      }

      apiFetch(
        `/api/auctions/${encodeURIComponent(targetRoomId)}/join`,
        {
          method: 'POST',
          body: JSON.stringify({}),
        },
        { retried: false, timeoutMs: 12_000 }
      )
        .catch((err: any) => {
          if (err?.status === 410 || err?.code === 'ROOM_EXPIRED' || err?.code === 'ROOM_CANCELLED') {
            setSyncError(err?.message || 'This auction room expired due to inactivity.');
            throw err;
          } else if (err?.status === 403 || err?.code === 'BANNED') {
            throw err;
          }
          return apiFetch(`/api/auctions/${encodeURIComponent(targetRoomId)}`, {}, { retried: false, timeoutMs: 12_000 });
        })
        .then((snap) => {
          const mapped = applyServerSnapshot(snap, 'http_initial');
          if (mapped) {
            if (mapped.status === 'expired' || mapped.status === 'offline' || mapped.status === 'cancelled') {
              setSyncError(
                mapped.status === 'cancelled'
                  ? 'This auction room was closed by the host.'
                  : 'This auction room expired due to inactivity or creator offline timeout.'
              );
            }
          }
          setLoading(false);
        })
        .catch((err: any) => {
          setSyncError(err?.message || 'Unable to connect to room');
          setLoading(false);
        });

      const socket = connectRoomSocket(targetRoomId, {
        onConnectionChange: (st) => {
          setSocketStatus(st);
          setSocketConnected(st === 'connected');
          if (st === 'connected') {
            if (hasConnectedOnce) {
              apiFetch(`/api/auctions/${encodeURIComponent(targetRoomId)}`)
                .then((snap) => {
                  if (snap) applyServerSnapshot(snap, 'ws_reconnect');
                })
                .catch(() => {});
            }
            hasConnectedOnce = true;
          }
        },
        onEvent: (msg) => {
          if (!msg) return;
          if (msg.type === 'participant:kicked' && msg.data?.userId === user?.uid) {
            setSyncError('You were removed from this auction room.');
            return;
          }
          if (msg.type === 'room:expired') {
            const expStatus = msg.data?.status === 'cancelled' ? 'cancelled' : 'expired';
            setSyncError(msg.data?.message || msg.error || 'This auction room has expired.');
            setRoomState((prev) =>
              prev
                ? {
                    ...prev,
                    status: expStatus,
                    players: (prev.players || []).map((p) =>
                      p.isBot ? p : { ...p, isOnline: false, presenceStatus: 'offline' }
                    ),
                  }
                : prev
            );
            setLoading(false);
            return;
          }
          if (msg.type === 'chat:message' && msg.data) {
            setRoomState((prev) => {
              if (!prev) return prev;
              if (prev.messages.some((m) => m.id === msg.data.id)) return prev;
              return { ...prev, messages: [...prev.messages, msg.data] };
            });
            return;
          }
          if (msg.data?.auction) {
            const mapped = applyServerSnapshot(msg.data, 'ws');
            if (mapped) {
              setLoading(false);
              if (
                notificationsEnabled &&
                mapped.live?.status === 'bidding' &&
                mapped.live?.playerId &&
                notifiedLotRef.current !== mapped.live.playerId
              ) {
                notifiedLotRef.current = mapped.live.playerId;
                const p = IPL_PLAYERS.find((pl) => pl.id === mapped.live?.playerId);
                if (p) {
                  sendLocalAuctionNotification('Now on Block', `${p.name} (${p.role})`).catch(
                    () => {}
                  );
                }
              }
            }
          }
        },
      });
      socketRef.current = socket;
    },
    [applyServerSnapshot, clearSubscriptions, notificationsEnabled, updateSolo, user?.uid]
  );

  const myTeam = useMemo(() => {
    if (!room || !user?.uid) return null;
    return room.teams.find((t) => t.userId === user.uid) || null;
  }, [room, user?.uid]);

  const selectFranchise = async (teamId: string) => {
    if (!room || activeServer === SERVER_LOCAL) return;
    const snap = await apiFetch(`/api/auctions/${encodeURIComponent(room.id)}/team`, {
      method: 'PATCH',
      body: JSON.stringify({ teamId }),
    });
    applyServerSnapshot(snap, 'http');
  };

  const fillEmptyTeamsWithBots = async () => {
    if (!room || activeServer === SERVER_LOCAL) return;
    const snap = await apiFetch(`/api/auctions/${encodeURIComponent(room.id)}/bots`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    applyServerSnapshot(snap, 'http');
  };

  const removeBotTeam = async (botParticipantId: string) => {
    if (!room || activeServer === SERVER_LOCAL) return;
    const snap = await apiFetch(
      `/api/auctions/${encodeURIComponent(room.id)}/bots/${encodeURIComponent(botParticipantId)}`,
      { method: 'DELETE' }
    );
    applyServerSnapshot(snap, 'http');
  };

  const startAuction = async () => {
    if (!room) return;
    if (activeServer === SERVER_LOCAL) {
      updateSolo({ type: 'START_AUCTION', now: Date.now() });
      return;
    }
    const snap = await apiFetch(`/api/auctions/${encodeURIComponent(room.id)}/start`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    applyServerSnapshot(snap, 'http');
  };

  const placeBid = async (amount: number): Promise<{ ok: boolean; reason?: string }> => {
    if (!room || !room.live || !myTeam || !user?.uid) {
      return { ok: false, reason: 'You are not authorized to bid.' };
    }
    if (room.status === 'paused' || room.live?.status === 'paused') {
      return { ok: false, reason: 'Auction is paused.' };
    }
    if (['completed', 'expired', 'cancelled', 'offline'].includes(room.status)) {
      return { ok: false, reason: 'Auction has ended.' };
    }
    if (activeServer === SERVER_LOCAL) {
      const res = updateSolo({
        type: 'PLACE_BID',
        bidderId: user.uid,
        targetBid: amount,
        now: Date.now(),
      }) as any;
      return res?.error ? { ok: false, reason: String(res.error) } : { ok: true };
    }
    const reqId = `mbl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    try {
      let snap: any = null;
      let wsTransportFailed = true;

      if (socketRef.current?.isConnected?.() && socketRef.current?.request) {
        try {
          snap = await socketRef.current.request(
            'bid:place',
            { amount, clientRequestId: reqId },
            4500
          );
          wsTransportFailed = false;
        } catch (wsErr: any) {
          const code = String(wsErr?.code || '');
          const isTransportErr =
            code === 'WS_NOT_CONNECTED' ||
            code === 'WS_SEND_FAILED' ||
            code === 'NETWORK_ERROR' ||
            code === 'REQUEST_TIMEOUT' ||
            wsErr?.isTimeout ||
            wsErr?.isNetwork;
          if (!isTransportErr) {
            throw wsErr;
          }
        }
      }

      if (wsTransportFailed || !snap) {
        snap = await apiFetch(
          `/api/auctions/${encodeURIComponent(room.id)}/bid`,
          {
            method: 'POST',
            body: JSON.stringify({ amount, clientRequestId: reqId }),
          },
          { retried: false, timeoutMs: 8000 }
        );
      }

      applyServerSnapshot(snap, 'http');
      return { ok: true };
    } catch (err: any) {
      if (err?.code === 'REQUEST_TIMEOUT' || err?.isTimeout || err?.status === 408) {
        const reconciledSnap = await apiFetch(
          `/api/auctions/${encodeURIComponent(room.id)}`,
          {},
          { retried: false, timeoutMs: 6000 }
        ).catch(() => null);
        if (reconciledSnap?.auction) {
          applyServerSnapshot(reconciledSnap, 'resync');
          const confirmedInDb =
            Array.isArray(reconciledSnap.recentBids) &&
            reconciledSnap.recentBids.some(
              (b: any) => (b.client_request_id || b.clientRequestId) === reqId
            );
          if (confirmedInDb) {
            return { ok: true };
          }
        }
        return { ok: false, reason: 'Bid request timed out.' };
      }
      if (
        err?.status === 409 ||
        err?.code === 'BID_TOO_LOW' ||
        err?.code === 'OUTBID_BY_HIGHER_BID' ||
        err?.code === 'LOT_CLOSED' ||
        err?.code === 'AUCTION_PAUSED' ||
        err?.code === 'AUCTION_ENDED'
      ) {
        apiFetch(`/api/auctions/${encodeURIComponent(room.id)}`)
          .then((fresh) => {
            if (fresh) applyServerSnapshot(fresh, 'resync');
          })
          .catch(() => {});
      }
      return { ok: false, reason: formatBidErrorMessage(err) };
    }
  };

  const votePass = async () => {
    if (!room || !room.live || !user?.uid) return;
    if (activeServer === SERVER_LOCAL) {
      updateSolo({ type: 'PASS_LOT', now: Date.now() });
      return;
    }
    const snap = await apiFetch(`/api/auctions/${encodeURIComponent(room.id)}/pass`, {
      method: 'POST',
      body: JSON.stringify({}),
    }).catch(() => null);
    if (snap) applyServerSnapshot(snap, 'http');
  };

  const togglePause = async () => {
    if (!room || activeServer === SERVER_LOCAL) {
      if (room?.live?.status === 'paused' || room?.status === 'paused') {
        updateSolo({ type: 'RESUME_AUCTION', now: Date.now() });
      } else {
        updateSolo({ type: 'PAUSE_AUCTION', now: Date.now() });
      }
      return;
    }
    if (pauseInFlightRef.current) return;
    pauseInFlightRef.current = true;
    const isPaused = room.status === 'paused' || room.live?.status === 'paused';
    const action = isPaused ? 'resume' : 'pause';
    const clientRequestId = `pause_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    try {
      let snap: any = null;
      let wsTransportFailed = true;

      if (socketRef.current?.isConnected?.() && socketRef.current?.request) {
        try {
          snap = await socketRef.current.request(
            'auction:pause',
            { action, clientRequestId },
            4500
          );
          wsTransportFailed = false;
        } catch (wsErr: any) {
          const code = String(wsErr?.code || '');
          const isTransportErr =
            code === 'WS_NOT_CONNECTED' ||
            code === 'WS_SEND_FAILED' ||
            code === 'NETWORK_ERROR' ||
            code === 'REQUEST_TIMEOUT' ||
            wsErr?.isTimeout ||
            wsErr?.isNetwork;
          if (!isTransportErr) {
            throw wsErr;
          }
        }
      }

      if (wsTransportFailed || !snap) {
        snap = await apiFetch(
          `/api/auctions/${encodeURIComponent(room.id)}/pause`,
          {
            method: 'POST',
            body: JSON.stringify({ action }),
          },
          { retried: false, timeoutMs: 8000 }
        );
      }
      applyServerSnapshot(snap, wsTransportFailed ? 'http' : 'ws');
    } finally {
      pauseInFlightRef.current = false;
    }
  };

  const claimHost = async () => {
    if (!room || activeServer === SERVER_LOCAL) return;
    const snap = await apiFetch(`/api/auctions/${encodeURIComponent(room.id)}/claim-host`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    applyServerSnapshot(snap, 'http');
  };

  const endAuctionEarly = async () => {
    if (!room) return;
    if (activeServer === SERVER_LOCAL) {
      updateSolo({ type: 'END_AUCTION', now: Date.now() });
      return;
    }
    const snap = await apiFetch(`/api/auctions/${encodeURIComponent(room.id)}/end`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    applyServerSnapshot(snap, 'http');
  };

  const fastForwardSolo = async () => {
    if (activeServer !== SERVER_LOCAL || !soloState) return;
    updateSolo({ type: 'FAST_FORWARD', now: Date.now() });
  };

  const sendChatMessage = async (text: string) => {
    const clean = text.trim();
    if (!clean || !room || !user?.uid) return;
    if (activeServer === SERVER_LOCAL) return;
    const sent = socketRef.current?.send('chat:send', { text: clean });
    if (!sent) {
      await apiFetch(`/api/auctions/${encodeURIComponent(room.id)}/messages`, {
        method: 'POST',
        body: JSON.stringify({ text: clean }),
      }).catch(() => {});
    }
  };

  const roomTeams = useMemo(() => room?.teams || [], [room]);
  const messages = useMemo(() => room?.messages || [], [room]);

  return (
    <AuctionContext.Provider
      value={{
        room,
        live: room?.live || null,
        myTeam,
        roomTeams,
        messages,
        loading,
        socketConnected,
        socketStatus,
        syncError,
        activeServer,
        createCloudRoom,
        createAiCloudRoom,
        createLocalSoloRoom,
        joinCloudRoom,
        subscribeToRoom,
        unsubscribeRoom,
        selectFranchise,
        fillEmptyTeamsWithBots,
        removeBotTeam,
        startAuction,
        placeBid,
        votePass,
        togglePause,
        claimHost,
        endAuctionEarly,
        fastForwardSolo,
        sendChatMessage,
      }}
    >
      {children}
    </AuctionContext.Provider>
  );
}

export function useAuction() {
  return useContext(AuctionContext);
}
