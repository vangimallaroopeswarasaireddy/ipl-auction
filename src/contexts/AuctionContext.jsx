import React, { createContext, useContext, useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, connectRoomSocket, getSyncedServerTime } from '../lib/backendClient';
import { enterLocalMode, exitLocalMode } from '../lib/firebase';
import { TEAMS } from '../data/teams';
import { useAuth } from './AuthContext';
import { useConnectionAlert } from './ConnectionAlertContext';
import {
  formatBidErrorMessage,
  pausedRemainingMs,
  shouldAcceptAuctionSnapshot,
  toFiniteNumber,
} from '../lib/auctionDisplay';
import { DEFAULT_AUCTION_SERVER, SERVER_LOCAL, withServerParam } from '../lib/auctionServers';
import {
  isLocalRoom,
  loadLocalSoloRoom,
  saveLocalSoloRoom,
  acquireSoloRoomLock,
} from '../lib/localSoloStore';

let soloModulesPromise = null;
let soloModulesCache = null;

function loadSoloModules() {
  if (soloModulesCache) return Promise.resolve(soloModulesCache);
  if (!soloModulesPromise) {
    soloModulesPromise = Promise.all([
      import('../lib/localAuctionEngine'),
      import('../lib/soloAuctionSession'),
    ])
      .then(([eng, ses]) => {
        soloModulesCache = {
          localAuctionReducer: eng.localAuctionReducer,
          buildSoloPersistPayload: eng.buildSoloPersistPayload,
          createSoloBotLoop: ses.createSoloBotLoop,
          createSoloStateManager: ses.createSoloStateManager,
          handleSoloEndAuction: ses.handleSoloEndAuction,
          handleSoloSendMessage: ses.handleSoloSendMessage,
        };
        return soloModulesCache;
      })
      .catch((err) => {
        soloModulesPromise = null;
        throw err;
      });
  }
  return soloModulesPromise;
}

const AuctionContext = createContext();

export const useAuction = () => useContext(AuctionContext);

function mapBackendMessage(m) {
  return {
    id: m.id,
    userId: m.senderId || m.user_id || 'system',
    userName: m.sender || m.sender_name || 'Manager',
    team: m.teamId || m.team_id || null,
    type: m.type === 'chat' ? 'text' : m.type || 'log',
    text: m.text || m.body || '',
    timestamp: m.timestamp || (m.created_at ? new Date(m.created_at).getTime() : Date.now()),
  };
}

function normalizeBackendSnapshot(snap, currentUserId) {
  if (!snap?.auction) return null;
  const auc = snap.auction;
  const participants = Array.isArray(snap.participants) ? snap.participants : [];

  const roomTeams = participants.map((p) => ({
    id: p.id,
    participantId: p.id,
    auctionId: auc.id,
    userId: p.user_id || p.userId || p.id,
    teamId: p.team_id || p.teamId,
    teamName: p.participant_name || p.teamName || p.team_id || p.teamId,
    isBot: Boolean(p.is_bot),
    isHost: Boolean(p.is_host),
    budgetRemaining: Number(p.budgetRemaining ?? p.budget_remaining_cr ?? 0),
    spent: Number(p.spent ?? p.spent_cr ?? 0),
    squad: Array.isArray(p.squad) ? p.squad : [],
  }));

  const players = participants.map((p) => {
    const teamId = p.team_id || p.teamId;
    const teamMeta = TEAMS.find((t) => t.id === teamId);
    return {
      id: p.is_bot ? p.id : (p.user_id || p.id),
      participantId: p.id,
      name: p.participant_name || p.teamName || 'Manager',
      team: teamId,
      teamName: teamMeta?.name || teamId || 'Unknown',
      isBot: Boolean(p.is_bot),
      isHost: Boolean(p.is_host),
      personalityKey: p.personalityKey || p.personality_key || null,
      personalityLabel: p.personalityLabel || p.personality_label || null,
      isOnline: p.is_bot ? true : Boolean(p.is_online),
      online: p.is_bot ? true : Boolean(p.is_online),
      presenceStatus: p.is_bot
        ? 'online'
        : p.presence_status || (p.is_online ? 'online' : 'offline'),
      activeConnections: Number(p.active_connections || 0),
    };
  });

  const rawLive = auc.live_state || null;
  const live = rawLive
    ? {
        ...rawLive,
        remainingMs: rawLive.remainingMs ?? rawLive.pausedRemainingMs ?? null,
        pausedRemainingMs: rawLive.pausedRemainingMs ?? rawLive.remainingMs ?? null,
      }
    : null;

  const isSoloBotRoom =
    participants.filter((p) => !p.is_bot).length === 1 && participants.some((p) => p.is_bot);

  const normalizedAuction = {
    id: auc.id,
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
    playerOrder: Array.isArray(auc.player_order) ? auc.player_order : [],
    squadLimit: toFiniteNumber(auc.max_squad, 25),
    minSquad: toFiniteNumber(auc.min_squad, 5),
    overseasLimit: toFiniteNumber(auc.max_overseas, 8),
    bannedPlayers: Array.isArray(auc.settings?.bannedUserIds) ? auc.settings.bannedUserIds : [],
    players,
    settings: {
      ...(auc.settings || {}),
      budget: toFiniteNumber(auc.budget_cr, 120),
      bidTimer: toFiniteNumber(auc.bid_timer_sec, 10),
      isPublic: auc.is_public !== false,
    },
    currentAuction: live,
    currentLot: live,
    results: Array.isArray(snap.results) ? snap.results : [],
    recentBids: Array.isArray(snap.recentBids) ? snap.recentBids : [],
    aiAnalysis: auc.ai_analysis || null,
    isSoloBotRoom,
    server: DEFAULT_AUCTION_SERVER,
  };

  const myTeamRow = roomTeams.find((t) => t.userId === currentUserId) || null;
  const myTeam = myTeamRow
    ? { ...myTeamRow, id: myTeamRow.teamId, team: myTeamRow.teamId }
    : null;

  const messages = Array.isArray(snap.messages) ? snap.messages.map(mapBackendMessage) : [];

  return { normalizedAuction, roomTeams, myTeam, messages };
}

function mergePartialAuctionState(prev, snap) {
  if (!prev || !snap?.auction) return prev;
  const auc = snap.auction;
  const rawLive = auc.live_state || null;
  const live = rawLive
    ? {
        ...rawLive,
        remainingMs: rawLive.remainingMs ?? rawLive.pausedRemainingMs ?? null,
        pausedRemainingMs: rawLive.pausedRemainingMs ?? rawLive.remainingMs ?? null,
      }
    : prev.currentAuction || null;

  let nextRecentBids = prev.recentBids || [];
  if (Array.isArray(snap.recentBids)) {
    nextRecentBids = snap.recentBids;
  } else if (snap.latestBid) {
    nextRecentBids = [
      snap.latestBid,
      ...nextRecentBids.filter((b) => b.id !== snap.latestBid.id),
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
    currentAuction: live,
    currentLot: live,
    recentBids: nextRecentBids,
  };
}

export const AuctionProvider = ({ children }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { clearConnectionAlert, reportConnectionTrouble } = useConnectionAlert();

  const [currentAuction, setCurrentAuction] = useState(null);
  const [team, setTeam] = useState(null);
  const [roomTeams, setRoomTeams] = useState([]);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [socketStatus, setSocketStatus] = useState('disconnected');
  const [roomError, setRoomError] = useState(null);
  const [soloLockStatus, setSoloLockStatus] = useState('active');

  const isSoloLockHeldRef = useRef(false);
  const soloBotLoopRef = useRef(null);
  const soloStateManagerRef = useRef(null);
  const localSoloStateRef = useRef(null);
  const localSoloLockReleaseRef = useRef(null);
  const localSoloStealFnRef = useRef(null);
  const persistedSoloRoomsRef = useRef(new Set());
  const socketRef = useRef(null);
  const activeRoomIdRef = useRef(null);
  const snapshotCursorRef = useRef(null);
  const hasWsSnapshotRef = useRef(false);
  const fullSnapshotRoomIdRef = useRef(null);
  const pauseInFlightRef = useRef(false);
  const verifiedRoomSeedRef = useRef(null);
  const activeWsSessionRef = useRef(null);

  useEffect(() => {
    return () => {
      activeWsSessionRef.current?.dispose?.();
      activeWsSessionRef.current = null;
    };
  }, []);

  const applySnapshot = useCallback(
    (snap, { source = 'http' } = {}) => {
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
        const mappedFull = normalizeBackendSnapshot(snap, user?.uid || user?.id);
        if (mappedFull) {
          setRoomTeams(mappedFull.roomTeams);
          setTeam(mappedFull.myTeam);
          if (mappedFull.messages.length > 0 || !isPartial) {
            setMessages(mappedFull.messages);
          }
          const orderCheck = shouldAcceptAuctionSnapshot(snap, snapshotCursorRef.current);
          if (orderCheck.accept) {
            snapshotCursorRef.current = orderCheck.nextCursor;
            if (!['expired', 'offline', 'cancelled'].includes(mappedFull.normalizedAuction.status)) {
              setRoomError(null);
            }
            setCurrentAuction(mappedFull.normalizedAuction);
            return mappedFull.normalizedAuction;
          }
          setCurrentAuction((prev) =>
            prev && prev.id === roomId
              ? {
                  ...mappedFull.normalizedAuction,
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
                  currentAuction: prev.currentAuction,
                  currentLot: prev.currentLot,
                  recentBids:
                    prev.recentBids?.length > 0
                      ? prev.recentBids
                      : mappedFull.normalizedAuction.recentBids,
                }
              : prev,
          );
          return mappedFull.normalizedAuction;
        }
      }

      const orderCheck = shouldAcceptAuctionSnapshot(snap, snapshotCursorRef.current);
      if (!orderCheck.accept) {
        return null;
      }
      snapshotCursorRef.current = orderCheck.nextCursor;

      if (isPartial) {
        if (!['expired', 'offline', 'cancelled'].includes(snap.auction.status)) {
          setRoomError(null);
        }
        const previewMapped = normalizeBackendSnapshot(snap, user?.uid || user?.id)?.normalizedAuction || null;
        setCurrentAuction((prev) =>
          prev && prev.id === roomId ? mergePartialAuctionState(prev, snap) : previewMapped || prev,
        );
        return previewMapped;
      }

      fullSnapshotRoomIdRef.current = roomId;
      const mapped = normalizeBackendSnapshot(snap, user?.uid || user?.id);
      if (!mapped) return null;
      if (!['expired', 'offline', 'cancelled'].includes(mapped.normalizedAuction.status)) {
        setRoomError(null);
      }
      setCurrentAuction(mapped.normalizedAuction);
      setRoomTeams(mapped.roomTeams);
      setTeam(mapped.myTeam);
      if (mapped.messages.length > 0 || !isPartial) {
        setMessages(mapped.messages);
      }
      return mapped.normalizedAuction;
    },
    [user?.uid, user?.id],
  );

  const getSyncedTime = useCallback(() => {
    if (isLocalRoom(currentAuction?.id, currentAuction?.server)) {
      return Date.now();
    }
    return getSyncedServerTime();
  }, [currentAuction?.id, currentAuction?.server]);

  const updateLocalSoloState = useCallback((action) => {
    const mgr = soloStateManagerRef.current;
    if (!mgr || typeof mgr.updateState !== 'function') return null;
    return mgr.updateState(action);
  }, []);

  const persistSoloAuction = useCallback(async (state) => {
    const roomId = state?.roomId || state?.id;
    if (!roomId || persistedSoloRoomsRef.current.has(roomId)) return true;
    persistedSoloRoomsRef.current.add(roomId);

    const { buildSoloPersistPayload } = await loadSoloModules();
    const payload = buildSoloPersistPayload(state);
    if (!payload) return false;
    try {
      await apiFetch('/api/auctions/solo/sync', {
        method: 'POST',
        body: JSON.stringify({
          id: payload.auction?.id || roomId,
          hostName: payload.auction?.host_name || state?.players?.[0]?.name || 'Manager',
          auctionType: payload.auction?.auction_type || state?.auctionType || 'mega',
          squadLimit: payload.auction?.squad_limit || state?.squadLimit || 25,
          overseasLimit: payload.auction?.overseas_limit || state?.overseasLimit || 8,
          settings: payload.auction?.settings || state?.settings || {},
          teams: (payload.teams || state?.teams || []).map((t) => ({
            teamId: t.teamId || t.team_id || '',
            teamName: t.teamName || t.team_name || undefined,
            userId: t.userId || t.user_id || undefined,
            isBot: Boolean(t.isBot ?? t.is_bot ?? String(t.userId || t.user_id || '').startsWith('bot_')),
            budgetRemaining: Number(t.budgetRemaining ?? t.budget_remaining ?? 0),
            spent: Number(t.spent ?? 0),
            squad: Array.isArray(t.squad) ? t.squad : [],
          })).filter((t) => t.teamId.length >= 2),
        }),
      });
      return true;
    } catch (err) {
      persistedSoloRoomsRef.current.delete(roomId);
      console.warn('[solo] Failed to sync finished solo auction to backend', err);
      return false;
    }
  }, []);

  const createRoom = useCallback(
    async (
      _roomId,
      _userId,
      playerDetails,
      auctionType = 'mega',
      isPublic = true,
      server = DEFAULT_AUCTION_SERVER,
    ) => {
      if (server === SERVER_LOCAL) return null;

      const snap = await apiFetch('/api/auctions', {
        method: 'POST',
        body: JSON.stringify({
          auctionType,
          isPublic: Boolean(isPublic),
          teamId: playerDetails?.team || 'MI',
          bidTimerSec: 10,
          customRetainedIds: playerDetails?.customRetainedIds || null,
        }),
      });

      applySnapshot(snap);
      if (snap?.auction?.id) {
        verifiedRoomSeedRef.current = { roomId: snap.auction.id, at: Date.now() };
      }
      return {
        id: snap.auction.id,
        roomId: snap.auction.id,
        server: DEFAULT_AUCTION_SERVER,
        snapshot: snap,
      };
    },
    [applySnapshot],
  );

  const joinRoomDb = useCallback(
    async (roomId, _userId, playerDetails = {}, serverHint = DEFAULT_AUCTION_SERVER) => {
      if (isLocalRoom(roomId, serverHint)) {
        return SERVER_LOCAL;
      }

      const snap = await apiFetch(`/api/auctions/${encodeURIComponent(roomId)}/join`, {
        method: 'POST',
        body: JSON.stringify({
          ...(playerDetails?.team ? { teamId: playerDetails.team } : {}),
        }),
      });

      applySnapshot(snap);
      if (snap?.auction?.id) {
        verifiedRoomSeedRef.current = { roomId: snap.auction.id, at: Date.now() };
      }
      return DEFAULT_AUCTION_SERVER;
    },
    [applySnapshot],
  );

  const joinLocalSoloAuction = useCallback(
    (auctionId, userId) => {
      clearConnectionAlert();
      setLoading(true);

      const saved = loadLocalSoloRoom(auctionId);
      if (!saved) {
        setCurrentAuction(null);
        setLoading(false);
        return () => {};
      }

      enterLocalMode();
      localSoloStateRef.current = saved;
      const initialLot = saved.currentAuction || saved.currentLot;
      setCurrentAuction({
        ...saved,
        currentAuction: initialLot,
        currentLot: initialLot,
        isSoloBotRoom: true,
        server: SERVER_LOCAL,
      });
      const teamsList = saved.roomTeams || saved.teams || [];
      setRoomTeams(teamsList);
      setMessages(saved.messages || []);
      const humanTeam = teamsList.find(
        (t) => t.userId === userId || t.userId === user?.uid || !String(t.userId).startsWith('bot_'),
      );
      if (humanTeam) {
        setTeam({
          ...humanTeam,
          id: humanTeam.teamId || humanTeam.id,
          teamId: humanTeam.teamId || humanTeam.id,
          team: humanTeam.teamId || humanTeam.id,
        });
      }
      setLoading(false);

      let lockActive = true;
      isSoloLockHeldRef.current = false;

      loadSoloModules()
        .then((solo) => {
          if (!lockActive) return;

          const stateManager = solo.createSoloStateManager({
            initialState: saved,
            isLockHeldRef: isSoloLockHeldRef,
            onSave: saveLocalSoloRoom,
            onStateChange: (next) => {
              localSoloStateRef.current = next;
              const activeLot = next.currentAuction || next.currentLot;
              setCurrentAuction({
                ...next,
                currentAuction: activeLot,
                currentLot: activeLot,
                isSoloBotRoom: true,
                server: SERVER_LOCAL,
              });
              const updatedTeamsList = next.roomTeams || next.teams || [];
              setRoomTeams(updatedTeamsList);
              setMessages(next.messages || []);
              const nextHumanTeam = updatedTeamsList.find(
                (t) => t.userId === userId || t.userId === user?.uid || !String(t.userId).startsWith('bot_'),
              );
              if (nextHumanTeam) {
                setTeam({
                  ...nextHumanTeam,
                  id: nextHumanTeam.teamId || nextHumanTeam.id,
                  teamId: nextHumanTeam.teamId || nextHumanTeam.id,
                  team: nextHumanTeam.teamId || nextHumanTeam.id,
                });
              }
              if (next.status === 'completed' && !next.synced) {
                next.synced = true;
                persistSoloAuction(next)
                  .then((ok) => {
                    if (ok) saveLocalSoloRoom(next, true);
                    else next.synced = false;
                  })
                  .catch(() => {
                    next.synced = false;
                  });
              }
            },
          });
          soloStateManagerRef.current = stateManager;

          const botLoop = solo.createSoloBotLoop({
            getState: () => soloStateManagerRef.current?.getState() || localSoloStateRef.current,
            updateState: (action) => updateLocalSoloState(action),
            intervalMs: 200,
            celebrate: true,
            pacing: true,
          });
          soloBotLoopRef.current = botLoop;

          const onStealCallback = () => {
            isSoloLockHeldRef.current = false;
            setSoloLockStatus('taken_over');
            soloBotLoopRef.current?.stop();
          };

          acquireSoloRoomLock(auctionId, undefined, onStealCallback).then((lockResult) => {
            if (!lockActive) {
              lockResult.release?.();
              return;
            }
            if (!lockResult.acquired) {
              isSoloLockHeldRef.current = false;
              setSoloLockStatus('blocked');
              localSoloStealFnRef.current = lockResult.steal;
              soloBotLoopRef.current?.stop();
              return;
            }
            isSoloLockHeldRef.current = true;
            localSoloLockReleaseRef.current = lockResult.release;
            setSoloLockStatus('active');
            soloBotLoopRef.current?.start();
          });
        })
        .catch((err) => {
          console.error('[solo] Failed to load offline solo engine:', err);
        });

      return () => {
        lockActive = false;
        isSoloLockHeldRef.current = false;
        soloBotLoopRef.current?.stop();
        soloBotLoopRef.current = null;
        if (localSoloLockReleaseRef.current) {
          localSoloLockReleaseRef.current();
          localSoloLockReleaseRef.current = null;
        }
        localSoloStateRef.current = null;
        soloStateManagerRef.current = null;
        exitLocalMode();
      };
    },
    [clearConnectionAlert, persistSoloAuction, updateLocalSoloState, user?.uid],
  );

  const joinAuction = useCallback(
    (auctionId, userId, serverHint) => {
      if (!userId || !auctionId) return () => {};

      const localStoreExists = Boolean(loadLocalSoloRoom(auctionId));
      if (isLocalRoom(auctionId, serverHint, localStoreExists)) {
        if (activeWsSessionRef.current) {
          activeWsSessionRef.current.dispose?.();
          activeWsSessionRef.current = null;
        }
        return joinLocalSoloAuction(auctionId, userId);
      }

      exitLocalMode();
      clearConnectionAlert();
      setRoomError(null);

      // Reuse an existing open/connecting WebSocket session for this same room & user
      // (eliminates reconnects during React StrictMode double-mounts and Lobby -> Arena handoffs).
      const existingSession = activeWsSessionRef.current;
      if (
        existingSession &&
        !existingSession.disposed &&
        existingSession.roomId === auctionId &&
        existingSession.userId === userId
      ) {
        if (existingSession.closeTimer) {
          clearTimeout(existingSession.closeTimer);
          existingSession.closeTimer = null;
        }
        existingSession.subscribers += 1;
        activeRoomIdRef.current = auctionId;
        socketRef.current = existingSession.socket;
        if (fullSnapshotRoomIdRef.current === auctionId) {
          setLoading(false);
        }
        return () => {
          existingSession.subscribers = Math.max(0, existingSession.subscribers - 1);
          if (existingSession.subscribers === 0 && !existingSession.disposed) {
            if (existingSession.closeTimer) clearTimeout(existingSession.closeTimer);
            existingSession.closeTimer = setTimeout(() => {
              if (existingSession.subscribers === 0) {
                existingSession.dispose();
              }
            }, 300);
          }
        };
      }

      if (existingSession) {
        existingSession.dispose?.();
        activeWsSessionRef.current = null;
      }

      const hasFreshVerifiedSeed = Boolean(
        verifiedRoomSeedRef.current &&
          verifiedRoomSeedRef.current.roomId === auctionId &&
          Date.now() - verifiedRoomSeedRef.current.at < 10_000 &&
          fullSnapshotRoomIdRef.current === auctionId,
      );

      if (!hasFreshVerifiedSeed) {
        snapshotCursorRef.current = null;
        hasWsSnapshotRef.current = false;
        fullSnapshotRoomIdRef.current = null;
        setCurrentAuction((prev) => (prev && prev.id !== auctionId ? null : prev));
        setRoomTeams((prev) => (activeRoomIdRef.current && activeRoomIdRef.current !== auctionId ? [] : prev));
        setMessages((prev) => (activeRoomIdRef.current && activeRoomIdRef.current !== auctionId ? [] : prev));
        setTeam((prev) => (activeRoomIdRef.current && activeRoomIdRef.current !== auctionId ? null : prev));
        setLoading(true);
      } else {
        setLoading(false);
      }

      setSocketStatus('connecting');
      activeRoomIdRef.current = auctionId;

      const session = {
        roomId: auctionId,
        userId,
        socket: null,
        subscribers: 1,
        closeTimer: null,
        disposed: false,
        hasConnectedOnce: false,
        dispose: null,
      };

      session.dispose = () => {
        if (session.disposed) return;
        session.disposed = true;
        if (session.closeTimer) {
          clearTimeout(session.closeTimer);
          session.closeTimer = null;
        }
        if (activeRoomIdRef.current === auctionId) {
          activeRoomIdRef.current = null;
        }
        session.socket?.close?.();
        if (socketRef.current === session.socket) {
          socketRef.current = null;
        }
        if (activeWsSessionRef.current === session) {
          activeWsSessionRef.current = null;
        }
      };
      activeWsSessionRef.current = session;

      const isSessionAlive = () => !session.disposed && activeWsSessionRef.current === session;

      const loadInitialRoom = async (attempt = 0) => {
        try {
          let snap;
          try {
            snap = await apiFetch(
              `/api/auctions/${encodeURIComponent(auctionId)}/join`,
              {
                method: 'POST',
                body: JSON.stringify({}),
              },
              { timeoutMs: 12_000 },
            );
          } catch (joinErr) {
            if (joinErr?.status === 410 || joinErr?.code === 'ROOM_EXPIRED' || joinErr?.code === 'ROOM_CANCELLED') {
              if (isSessionAlive()) {
                setRoomError({
                  code: joinErr?.code || 'ROOM_EXPIRED',
                  status: joinErr?.code === 'ROOM_CANCELLED' ? 'cancelled' : 'expired',
                  message: joinErr?.message || 'This auction room is closed.',
                });
              }
            } else if (joinErr?.code === 'BANNED' || joinErr?.status === 403) {
              throw joinErr;
            }
            snap = await apiFetch(`/api/auctions/${encodeURIComponent(auctionId)}`, {}, { timeoutMs: 12_000 });
          }
          if (!isSessionAlive()) return;
          applySnapshot(snap, { source: 'http_initial' });
          setLoading(false);
        } catch (err) {
          if (!isSessionAlive()) return;
          if (err?.code === 'BANNED' || err?.status === 403) {
            window.location.href = withServerParam('/?error=kicked', DEFAULT_AUCTION_SERVER);
            return;
          }
          const isTransient = err?.isTimeout || err?.isNetwork || err?.status === 0 || (err?.status >= 500 && err?.status < 600);
          if (isTransient && attempt < 2) {
            await new Promise((r) => setTimeout(r, 1500));
            if (isSessionAlive() && !hasWsSnapshotRef.current) {
              return loadInitialRoom(attempt + 1);
            }
            return;
          }
          if (err?.isTimeout || err?.isNetwork || err?.status === 0) {
            reportConnectionTrouble();
          }
          setRoomError({
            code: err?.code || 'LOAD_FAILED',
            status: err?.isTimeout
              ? 'timeout'
              : isTransient
              ? 'unreachable'
              : err?.status === 410
              ? 'expired'
              : 'not_found',
            message: err?.message || 'Unable to load auction room. Please retry.',
          });
          setCurrentAuction(null);
          setLoading(false);
        }
      };

      if (!hasFreshVerifiedSeed) {
        void loadInitialRoom(0);
      }

      const socket = connectRoomSocket(auctionId, {
        onEvent: (msg) => {
          if (!isSessionAlive() || !msg) return;
          if (msg.type === 'participant:kicked' && msg.data?.userId === userId) {
            window.location.href = withServerParam('/?error=kicked', DEFAULT_AUCTION_SERVER);
            return;
          }
          if (msg.type === 'room:expired') {
            const expStatus = msg.data?.status === 'cancelled' ? 'cancelled' : 'expired';
            setRoomError({
              code: expStatus === 'cancelled' ? 'ROOM_CANCELLED' : 'ROOM_EXPIRED',
              status: expStatus,
              message: msg.data?.message || msg.error || 'This auction room has expired.',
            });
            setCurrentAuction((prev) =>
              prev
                ? {
                    ...prev,
                    status: expStatus,
                    players: (prev.players || []).map((p) =>
                      p.isBot ? p : { ...p, isOnline: false, online: false, presenceStatus: 'offline' },
                    ),
                  }
                : prev,
            );
            setLoading(false);
            return;
          }
          if (msg.type === 'chat:message' && msg.data) {
            const incoming = mapBackendMessage(msg.data);
            setMessages((prev) =>
              prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming],
            );
            return;
          }
          if (msg.data?.auction) {
            applySnapshot(msg.data, { source: 'ws' });
            setLoading(false);
          }
        },
        onConnectionChange: (state) => {
          if (!isSessionAlive()) return;
          setSocketStatus(state);
          if (state === 'connected') {
            clearConnectionAlert();
            if (session.hasConnectedOnce) {
              apiFetch(`/api/auctions/${encodeURIComponent(auctionId)}`)
                .then((snap) => {
                  if (isSessionAlive() && snap) applySnapshot(snap, { source: 'ws_reconnect' });
                })
                .catch(() => {});
            }
            session.hasConnectedOnce = true;
          }
        },
      });
      session.socket = socket;
      socketRef.current = socket;

      return () => {
        session.subscribers = Math.max(0, session.subscribers - 1);
        if (session.subscribers === 0 && !session.disposed) {
          if (session.closeTimer) clearTimeout(session.closeTimer);
          session.closeTimer = setTimeout(() => {
            if (session.subscribers === 0) {
              session.dispose();
            }
          }, 300);
        }
      };
    },
    [applySnapshot, clearConnectionAlert, joinLocalSoloAuction, reportConnectionTrouble],
  );

  const takeOverSoloAuction = useCallback(async () => {
    if (localSoloStealFnRef.current) {
      try {
        const stolen = await localSoloStealFnRef.current();
        if (stolen?.acquired) {
          isSoloLockHeldRef.current = true;
          localSoloLockReleaseRef.current = stolen.release;
          setSoloLockStatus('active');
          soloBotLoopRef.current?.start();
        }
      } catch (err) {
        console.error('[solo] Failed to take over session lock', err);
      }
    }
  }, []);

  const updatePlayerTeam = useCallback(
    async (roomId, _userId, newTeamId) => {
      if (isLocalRoom(roomId, currentAuction?.server)) return;
      const snap = await apiFetch(`/api/auctions/${encodeURIComponent(roomId)}/team`, {
        method: 'PATCH',
        body: JSON.stringify({ teamId: newTeamId }),
      });
      applySnapshot(snap);
    },
    [applySnapshot, currentAuction?.server],
  );

  const kickPlayer = useCallback(
    async (roomId, playerObj) => {
      if (isLocalRoom(roomId, currentAuction?.server)) return;
      const snap = await apiFetch(`/api/auctions/${encodeURIComponent(roomId)}/kick`, {
        method: 'POST',
        body: JSON.stringify({
          participantId: playerObj?.participantId || undefined,
          userId: playerObj?.id || undefined,
        }),
      });
      applySnapshot(snap);
    },
    [applySnapshot, currentAuction?.server],
  );

  const updateRoomSettings = useCallback(
    async (roomId, settings) => {
      if (isLocalRoom(roomId, currentAuction?.server)) {
        updateLocalSoloState({ type: 'UPDATE_SETTINGS', settings, now: Date.now() });
        return;
      }
      const body = {};
      if (typeof settings?.isPublic === 'boolean') body.isPublic = settings.isPublic;
      if (settings?.bidTimer !== undefined || settings?.bidTimerSec !== undefined) {
        body.bidTimerSec = Number(settings.bidTimer ?? settings.bidTimerSec);
      }
      if (Object.keys(body).length === 0) return;

      const snap = await apiFetch(`/api/auctions/${encodeURIComponent(roomId)}/settings`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      applySnapshot(snap);
    },
    [applySnapshot, currentAuction?.server, updateLocalSoloState],
  );

  const addBotTeam = useCallback(
    async (roomId) => {
      if (isLocalRoom(roomId, currentAuction?.server)) return;
      const snap = await apiFetch(`/api/auctions/${encodeURIComponent(roomId)}/bots`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      applySnapshot(snap);
    },
    [applySnapshot, currentAuction?.server],
  );

  const fillEmptyTeamsWithBots = useCallback(
    async (roomId) => {
      if (isLocalRoom(roomId, currentAuction?.server)) return;
      const snap = await apiFetch(`/api/auctions/${encodeURIComponent(roomId)}/bots`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      applySnapshot(snap);
    },
    [applySnapshot, currentAuction?.server],
  );

  const removeBotTeam = useCallback(
    async (roomId, botParticipantId) => {
      if (isLocalRoom(roomId, currentAuction?.server)) return;
      const snap = await apiFetch(
        `/api/auctions/${encodeURIComponent(roomId)}/bots/${encodeURIComponent(botParticipantId)}`,
        { method: 'DELETE' },
      );
      applySnapshot(snap);
    },
    [applySnapshot, currentAuction?.server],
  );

  const startAuction = useCallback(
    async (roomId) => {
      if (isLocalRoom(roomId, currentAuction?.server)) {
        updateLocalSoloState({ type: 'START_AUCTION', now: Date.now() });
        return;
      }
      const snap = await apiFetch(`/api/auctions/${encodeURIComponent(roomId)}/start`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      applySnapshot(snap);
    },
    [applySnapshot, currentAuction?.server, updateLocalSoloState],
  );

  const resyncRoom = useCallback(
    async (roomId) => {
      const targetId = roomId || currentAuction?.id;
      if (!targetId || isLocalRoom(targetId, currentAuction?.server)) return null;
      const snap = await apiFetch(`/api/auctions/${encodeURIComponent(targetId)}`).catch(() => null);
      if (snap) applySnapshot(snap, { source: 'resync' });
      return snap;
    },
    [applySnapshot, currentAuction?.id, currentAuction?.server],
  );

  // Fallback HTTP catchup poll if WebSocket is degraded or disconnected while inside an active multiplayer room
  useEffect(() => {
    const roomId = currentAuction?.id;
    if (!roomId || isLocalRoom(roomId, currentAuction?.server)) return undefined;
    if (!['waiting', 'active', 'paused'].includes(currentAuction?.status)) return undefined;
    if (socketStatus === 'connected') return undefined;

    const timer = setInterval(() => {
      void resyncRoom(roomId);
    }, 2500);
    return () => clearInterval(timer);
  }, [currentAuction?.id, currentAuction?.server, currentAuction?.status, resyncRoom, socketStatus]);

  const placeBid = useCallback(
    async (targetBidAmount = null) => {
      if (!currentAuction || !team) {
        const authErr = new Error('You are not authorized to bid.');
        authErr.code = 'NO_FRANCHISE';
        throw authErr;
      }

      if (isLocalRoom(currentAuction.id, currentAuction.server)) {
        const bidderId = user?.uid || team.userId;
        const result = updateLocalSoloState({
          type: 'PLACE_BID',
          bidderId,
          targetBid: targetBidAmount,
          now: Date.now(),
        });
        if (result?.error) throw new Error(result.error);
        if (!result || result.currentAuction?.highBidderId !== bidderId) {
          const bidErr = new Error('Bid could not be placed. It may be below the next increment or over budget.');
          bidErr.code = 'INVALID_BID';
          throw bidErr;
        }
        return result;
      }

      const clientRequestId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `bid_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      try {
        let snap = null;
        let wsTransportFailed = true;

        if (socketRef.current?.isConnected?.()) {
          try {
            snap = await socketRef.current.request(
              'bid:place',
              {
                ...(targetBidAmount != null ? { amount: Number(targetBidAmount) } : {}),
                clientRequestId,
              },
              { timeoutMs: 4500 },
            );
            wsTransportFailed = false;
          } catch (wsErr) {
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
            `/api/auctions/${encodeURIComponent(currentAuction.id)}/bid`,
            {
              method: 'POST',
              body: JSON.stringify({
                ...(targetBidAmount != null ? { amount: Number(targetBidAmount) } : {}),
                clientRequestId,
              }),
            },
            { timeoutMs: 8000 },
          );
        }

        applySnapshot(snap, { source: 'http' });
        return snap;
      } catch (err) {
        if (err?.code === 'REQUEST_TIMEOUT' || err?.isTimeout || err?.status === 408) {
          const reconciledSnap = await apiFetch(
            `/api/auctions/${encodeURIComponent(currentAuction.id)}`,
            {},
            { timeoutMs: 6000 },
          ).catch(() => null);
          if (reconciledSnap?.auction) {
            applySnapshot(reconciledSnap, { source: 'resync' });
            const confirmedInDb =
              Array.isArray(reconciledSnap.recentBids) &&
              reconciledSnap.recentBids.some(
                (b) => (b.client_request_id || b.clientRequestId) === clientRequestId,
              );
            if (confirmedInDb) {
              return { ...reconciledSnap, reconciled: true };
            }
          }
          const timeoutErr = new Error('Bid request timed out.');
          timeoutErr.code = 'REQUEST_TIMEOUT';
          timeoutErr.status = 408;
          timeoutErr.isTimeout = true;
          throw timeoutErr;
        }
        if (
          err?.status === 409 ||
          err?.code === 'BID_TOO_LOW' ||
          err?.code === 'OUTBID_BY_HIGHER_BID' ||
          err?.code === 'LOT_CLOSED' ||
          err?.code === 'LOT_EXPIRED' ||
          err?.code === 'AUCTION_PAUSED' ||
          err?.code === 'AUCTION_ENDED'
        ) {
          void resyncRoom(currentAuction.id);
        }
        const normalizedErr = new Error(formatBidErrorMessage(err));
        normalizedErr.code = err?.code || 'BID_FAILED';
        normalizedErr.status = err?.status;
        throw normalizedErr;
      }
    },
    [applySnapshot, currentAuction, resyncRoom, team, updateLocalSoloState, user?.uid],
  );

  const settleCurrentLot = useCallback(
    async (roomId, action = 'auto') => {
      const targetId = roomId || currentAuction?.id;
      if (!targetId) return null;
      if (isLocalRoom(targetId, currentAuction?.server)) {
        updateLocalSoloState({ type: 'ADVANCE_LOT', now: Date.now() });
        return null;
      }
      const snap = await apiFetch(`/api/auctions/${encodeURIComponent(targetId)}/settle`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      if (snap) applySnapshot(snap, { source: 'http' });
      return snap;
    },
    [applySnapshot, currentAuction?.id, currentAuction?.server, updateLocalSoloState],
  );

  const passCurrentLot = useCallback(
    async (roomId) => {
      const targetId = roomId || currentAuction?.id;
      if (!targetId) return;

      if (isLocalRoom(targetId, currentAuction?.server)) {
        updateLocalSoloState({ type: 'PASS_LOT', now: Date.now() });
        return;
      }

      const snap = await apiFetch(`/api/auctions/${encodeURIComponent(targetId)}/pass`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      applySnapshot(snap);
    },
    [applySnapshot, currentAuction?.id, currentAuction?.server, updateLocalSoloState],
  );

  const votePassLot = useCallback(
    async (roomId) => passCurrentLot(roomId),
    [passCurrentLot],
  );

  const skipCurrentPlayerSolo = passCurrentLot;

  const fastForwardAuctionSolo = useCallback(
    async (roomId) => {
      if (isLocalRoom(roomId, currentAuction?.server)) {
        updateLocalSoloState({ type: 'FAST_FORWARD', now: Date.now() });
      }
    },
    [currentAuction?.server, updateLocalSoloState],
  );

  const sendPauseAction = useCallback(
    async (roomId, action) => {
      if (isLocalRoom(roomId, currentAuction?.server)) {
        updateLocalSoloState({
          type: action === 'pause' ? 'PAUSE_AUCTION' : 'RESUME_AUCTION',
          now: Date.now(),
        });
        return null;
      }
      const isCurrentlyPaused =
        currentAuction?.status === 'paused' || currentAuction?.currentAuction?.status === 'paused';
      if (action === 'pause' && isCurrentlyPaused) return null;
      if (action === 'resume' && !isCurrentlyPaused) return null;
      if (pauseInFlightRef.current) return null;

      pauseInFlightRef.current = true;
      const clientRequestId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `pause_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      try {
        let snap = null;
        let wsTransportFailed = true;

        if (socketRef.current?.isConnected?.() && socketRef.current?.request) {
          try {
            snap = await socketRef.current.request(
              'auction:pause',
              { action, clientRequestId },
              { timeoutMs: 4500 },
            );
            wsTransportFailed = false;
          } catch (wsErr) {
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
            `/api/auctions/${encodeURIComponent(roomId)}/pause`,
            {
              method: 'POST',
              body: JSON.stringify({ action }),
            },
            { timeoutMs: 8000 },
          );
        }

        applySnapshot(snap, { source: wsTransportFailed ? 'http' : 'ws' });
        return snap;
      } finally {
        pauseInFlightRef.current = false;
      }
    },
    [
      applySnapshot,
      currentAuction?.currentAuction?.status,
      currentAuction?.server,
      currentAuction?.status,
      updateLocalSoloState,
    ],
  );

  const pauseAuction = useCallback((roomId) => sendPauseAction(roomId, 'pause'), [sendPauseAction]);

  const resumeAuction = useCallback((roomId) => sendPauseAction(roomId, 'resume'), [sendPauseAction]);

  const endPlayerAuction = useCallback(
    async (roomId) => {
      if (isLocalRoom(roomId, currentAuction?.server)) {
        updateLocalSoloState({ type: 'ADVANCE_LOT', now: Date.now() });
        return;
      }
      // Server tick settles expired lots atomically; perform a lightweight resync
      if (!roomId) return;
      const snap = await apiFetch(`/api/auctions/${encodeURIComponent(roomId)}`).catch(() => null);
      if (snap) applySnapshot(snap);
    },
    [applySnapshot, currentAuction?.server, updateLocalSoloState],
  );

  const endAuction = useCallback(
    async (roomId) => {
      const isLocal = isLocalRoom(roomId, currentAuction?.server);
      if (isLocal) {
        const { handleSoloEndAuction } = await loadSoloModules();
        const soloResult = await handleSoloEndAuction({
          roomId,
          server: currentAuction?.server,
          isHost: true,
          updateLocalSoloState,
          saveLocalSoloRoom,
          navigate,
          onPersist: persistSoloAuction,
        });
        if (soloResult.handled) return;
      }

      const snap = await apiFetch(`/api/auctions/${encodeURIComponent(roomId)}/end`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      applySnapshot(snap);
    },
    [applySnapshot, currentAuction?.server, navigate, persistSoloAuction, updateLocalSoloState],
  );

  const sendMessage = useCallback(
    async (roomId, text) => {
      if (!roomId || !text?.trim()) return;

      if (isLocalRoom(roomId, currentAuction?.server)) {
        const { handleSoloSendMessage } = await loadSoloModules();
        const soloChat = handleSoloSendMessage({
          roomId,
          server: currentAuction?.server,
          user,
          team,
          text,
          updateLocalSoloState,
        });
        if (soloChat.handled) return;
      }

      const clean = text.trim();
      const sentViaSocket = socketRef.current?.send('chat:send', { text: clean });
      if (!sentViaSocket) {
        await apiFetch(`/api/auctions/${encodeURIComponent(roomId)}/messages`, {
          method: 'POST',
          body: JSON.stringify({ text: clean }),
        });
      }
    },
    [currentAuction?.server, team, updateLocalSoloState, user],
  );

  const claimHost = useCallback(
    async (roomId) => {
      if (!roomId || isLocalRoom(roomId, currentAuction?.server)) return null;
      const snap = await apiFetch(`/api/auctions/${encodeURIComponent(roomId)}/claim-host`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      if (snap) applySnapshot(snap);
      return snap;
    },
    [applySnapshot, currentAuction?.server],
  );

  // Sync paused remaining helper export parity
  useEffect(() => {
    void pausedRemainingMs;
  }, []);

  const value = useMemo(
    () => ({
      currentAuction,
      team,
      roomTeams,
      loading,
      socketStatus,
      roomError,
      claimHost,
      createRoom,
      joinRoomDb,
      kickPlayer,
      joinAuction,
      placeBid,
      resyncRoom,
      settleCurrentLot,
      updatePlayerTeam,
      updateRoomSettings,
      startAuction,
      endPlayerAuction,
      pauseAuction,
      resumeAuction,
      endAuction,
      sendMessage,
      messages,
      addBotTeam,
      removeBotTeam,
      fillEmptyTeamsWithBots,
      passCurrentLot,
      votePassLot,
      skipCurrentPlayerSolo,
      fastForwardAuctionSolo,
      getSyncedTime,
      soloLockStatus,
      takeOverSoloAuction,
    }),
    [
      currentAuction,
      team,
      roomTeams,
      loading,
      socketStatus,
      roomError,
      claimHost,
      createRoom,
      joinRoomDb,
      kickPlayer,
      joinAuction,
      placeBid,
      resyncRoom,
      settleCurrentLot,
      updatePlayerTeam,
      updateRoomSettings,
      startAuction,
      endPlayerAuction,
      pauseAuction,
      resumeAuction,
      endAuction,
      sendMessage,
      messages,
      addBotTeam,
      removeBotTeam,
      fillEmptyTeamsWithBots,
      passCurrentLot,
      votePassLot,
      skipCurrentPlayerSolo,
      fastForwardAuctionSolo,
      getSyncedTime,
      soloLockStatus,
      takeOverSoloAuction,
    ],
  );

  return <AuctionContext.Provider value={value}>{children}</AuctionContext.Provider>;
};
