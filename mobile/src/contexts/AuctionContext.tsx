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
  hostName: string;
  status: 'waiting' | 'active' | 'paused' | 'completed' | 'cancelled';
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
  createLocalSoloRoom: (params: {
    roomId: string;
    userId: string;
    displayName: string;
    teamId: string;
    auctionType: string;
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
  }));

  const players = participants.map((p: any) => ({
    id: p.is_bot ? p.id : p.user_id || p.id,
    participantId: p.id,
    name: p.participant_name || p.teamName || 'Manager',
    team: p.team_id || p.teamId,
    isHost: Boolean(p.is_host),
    isBot: Boolean(p.is_bot),
    isOnline: p.is_online !== false,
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
    hostName: auc.host_name,
    status: auc.status,
    auctionType: auc.auction_type || 'mega',
    isPublic: auc.is_public !== false,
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
    live,
  };
}

export function AuctionProvider({ children }: { children: React.ReactNode }) {
  const { user, notificationsEnabled } = useAuth();

  const [room, setRoomState] = useState<AuctionRoomState | null>(null);
  const [activeServer, setActiveServer] = useState<string>(DEFAULT_AUCTION_SERVER);
  const [soloState, setSoloState] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [socketConnected, setSocketConnected] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);

  const socketRef = useRef<{ send: (t: string, p?: any) => boolean; close: () => void } | null>(null);
  const botLoopRef = useRef<{ start: () => void; stop: () => void } | null>(null);
  const soloStateRef = useRef<any | null>(null);
  const lockRef = useRef({ current: true });
  const notifiedLotRef = useRef<string | null>(null);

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
        live: next.currentAuction || null,
      };
      setRoomState(mapped);

      if (next.status === 'completed' && !next.synced) {
        next.synced = true;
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
          }).catch(() => {});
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

  const createLocalSoloRoom = async ({
    roomId,
    userId,
    displayName,
    teamId,
    auctionType,
  }: {
    roomId: string;
    userId: string;
    displayName: string;
    teamId: string;
    auctionType: string;
  }) => {
    const cfg = getModeConfig(auctionType);
    const state = localAuctionReducer(null, {
      type: 'INIT_AUCTION',
      roomId,
      humanUser: { uid: userId, displayName, team: teamId },
      auctionType,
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

      apiFetch(`/api/auctions/${encodeURIComponent(targetRoomId)}/join`, {
        method: 'POST',
        body: JSON.stringify({}),
      })
        .catch(() => apiFetch(`/api/auctions/${encodeURIComponent(targetRoomId)}`))
        .then((snap) => {
          const mapped = mapSnapshotToRoom(snap);
          if (mapped) setRoomState(mapped);
          setLoading(false);
        })
        .catch((err: any) => {
          setSyncError(err?.message || 'Unable to connect to room');
          setLoading(false);
        });

      const socket = connectRoomSocket(targetRoomId, {
        onConnectionChange: (st) => {
          setSocketConnected(st === 'connected');
        },
        onEvent: (msg) => {
          if (!msg) return;
          if (msg.type === 'participant:kicked' && msg.data?.userId === user?.uid) {
            setSyncError('You were removed from this auction room.');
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
            const mapped = mapSnapshotToRoom(msg.data);
            if (mapped) {
              setRoomState(mapped);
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
    [clearSubscriptions, notificationsEnabled, updateSolo, user?.uid]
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
    const mapped = mapSnapshotToRoom(snap);
    if (mapped) setRoomState(mapped);
  };

  const fillEmptyTeamsWithBots = async () => {
    if (!room || activeServer === SERVER_LOCAL) return;
    const snap = await apiFetch(`/api/auctions/${encodeURIComponent(room.id)}/bots`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const mapped = mapSnapshotToRoom(snap);
    if (mapped) setRoomState(mapped);
  };

  const removeBotTeam = async (botParticipantId: string) => {
    if (!room || activeServer === SERVER_LOCAL) return;
    const snap = await apiFetch(
      `/api/auctions/${encodeURIComponent(room.id)}/bots/${encodeURIComponent(botParticipantId)}`,
      { method: 'DELETE' }
    );
    const mapped = mapSnapshotToRoom(snap);
    if (mapped) setRoomState(mapped);
  };

  const startAuction = async () => {
    if (!room || activeServer === SERVER_LOCAL) return;
    const snap = await apiFetch(`/api/auctions/${encodeURIComponent(room.id)}/start`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const mapped = mapSnapshotToRoom(snap);
    if (mapped) setRoomState(mapped);
  };

  const placeBid = async (amount: number): Promise<{ ok: boolean; reason?: string }> => {
    if (!room || !room.live || !myTeam || !user?.uid) {
      return { ok: false, reason: 'Join a franchise before placing a bid.' };
    }
    if (activeServer === SERVER_LOCAL) {
      const res = updateSolo({ type: 'PLACE_BID', targetBid: amount, now: Date.now() }) as any;
      return res?.error ? { ok: false, reason: String(res.error) } : { ok: true };
    }
    try {
      const reqId = `mbl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const snap = await apiFetch(`/api/auctions/${encodeURIComponent(room.id)}/bid`, {
        method: 'POST',
        body: JSON.stringify({ amount, clientRequestId: reqId }),
      });
      const mapped = mapSnapshotToRoom(snap);
      if (mapped) setRoomState(mapped);
      return { ok: true };
    } catch (err: any) {
      return { ok: false, reason: err?.message || 'Bid rejected by server' };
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
    const mapped = mapSnapshotToRoom(snap);
    if (mapped) setRoomState(mapped);
  };

  const togglePause = async () => {
    if (!room || activeServer === SERVER_LOCAL) {
      if (room?.live?.status === 'paused') {
        updateSolo({ type: 'RESUME_AUCTION', now: Date.now() });
      } else {
        updateSolo({ type: 'PAUSE_AUCTION', now: Date.now() });
      }
      return;
    }
    const snap = await apiFetch(`/api/auctions/${encodeURIComponent(room.id)}/pause`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const mapped = mapSnapshotToRoom(snap);
    if (mapped) setRoomState(mapped);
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
    const mapped = mapSnapshotToRoom(snap);
    if (mapped) setRoomState(mapped);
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
        syncError,
        activeServer,
        createCloudRoom,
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
