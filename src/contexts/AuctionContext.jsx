import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, connectRoomSocket, getSyncedServerTime } from '../lib/backendClient';
import { enterLocalMode, exitLocalMode } from '../lib/firebase';
import { TEAMS } from '../data/teams';
import { useAuth } from './AuthContext';
import { useConnectionAlert } from './ConnectionAlertContext';
import { pausedRemainingMs, toFiniteNumber } from '../lib/auctionDisplay';
import { DEFAULT_AUCTION_SERVER, SERVER_LOCAL, withServerParam } from '../lib/auctionServers';
import {
  isLocalRoom,
  loadLocalSoloRoom,
  saveLocalSoloRoom,
  localAuctionReducer,
  acquireSoloRoomLock,
  buildSoloPersistPayload,
} from '../lib/localAuctionEngine';
import {
  createSoloBotLoop,
  createSoloStateManager,
  handleSoloEndAuction,
  handleSoloSendMessage,
} from '../lib/soloAuctionSession';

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
      isOnline: p.is_online !== false,
      online: p.is_online !== false,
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
    hostName: auc.host_name,
    status: auc.status,
    auctionType: auc.auction_type || 'mega',
    isPublic: auc.is_public !== false,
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

export const AuctionProvider = ({ children }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { clearConnectionAlert } = useConnectionAlert();

  const [currentAuction, setCurrentAuction] = useState(null);
  const [team, setTeam] = useState(null);
  const [roomTeams, setRoomTeams] = useState([]);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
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

  const applySnapshot = useCallback(
    (snap) => {
      const mapped = normalizeBackendSnapshot(snap, user?.uid || user?.id);
      if (!mapped) return null;
      setCurrentAuction(mapped.normalizedAuction);
      setRoomTeams(mapped.roomTeams);
      setTeam(mapped.myTeam);
      if (mapped.messages.length > 0 || !snap.partial) {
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
    if (!mgr) return null;
    return mgr.dispatch(localAuctionReducer, action);
  }, []);

  const persistSoloAuction = useCallback(async (state) => {
    const roomId = state?.roomId || state?.id;
    if (!roomId || persistedSoloRoomsRef.current.has(roomId)) return true;
    persistedSoloRoomsRef.current.add(roomId);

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
          teams: payload.teams || state?.teams || [],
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

      const stateManager = createSoloStateManager({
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

      const botLoop = createSoloBotLoop({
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
        return joinLocalSoloAuction(auctionId, userId);
      }

      exitLocalMode();
      clearConnectionAlert();
      setLoading(true);
      activeRoomIdRef.current = auctionId;
      let alive = true;

      apiFetch(`/api/auctions/${encodeURIComponent(auctionId)}/join`, {
        method: 'POST',
        body: JSON.stringify({}),
      })
        .catch(() => apiFetch(`/api/auctions/${encodeURIComponent(auctionId)}`))
        .then((snap) => {
          if (!alive) return;
          applySnapshot(snap);
          setLoading(false);
        })
        .catch((err) => {
          if (!alive) return;
          if (err?.code === 'BANNED' || err?.status === 403) {
            window.location.href = withServerParam('/?error=kicked', DEFAULT_AUCTION_SERVER);
            return;
          }
          setCurrentAuction(null);
          setLoading(false);
        });

      const socket = connectRoomSocket(auctionId, {
        onEvent: (msg) => {
          if (!alive || !msg) return;
          if (msg.type === 'participant:kicked' && msg.data?.userId === userId) {
            window.location.href = withServerParam('/?error=kicked', DEFAULT_AUCTION_SERVER);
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
            applySnapshot(msg.data);
            setLoading(false);
          }
        },
        onConnectionChange: (state) => {
          if (!alive) return;
          if (state === 'connected') {
            clearConnectionAlert();
          }
        },
      });
      socketRef.current = socket;

      return () => {
        alive = false;
        if (activeRoomIdRef.current === auctionId) {
          activeRoomIdRef.current = null;
        }
        socket.close();
        if (socketRef.current === socket) {
          socketRef.current = null;
        }
      };
    },
    [applySnapshot, clearConnectionAlert, joinLocalSoloAuction],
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
      if (isLocalRoom(roomId, currentAuction?.server)) return;
      const snap = await apiFetch(`/api/auctions/${encodeURIComponent(roomId)}/start`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      applySnapshot(snap);
    },
    [applySnapshot, currentAuction?.server],
  );

  const placeBid = useCallback(
    async (targetBidAmount = null) => {
      if (!currentAuction || !team) return;

      if (isLocalRoom(currentAuction.id, currentAuction.server)) {
        const result = updateLocalSoloState({
          type: 'PLACE_BID',
          targetBid: targetBidAmount,
          now: Date.now(),
        });
        if (result?.error) throw new Error(result.error);
        return;
      }

      const clientRequestId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `bid_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      const snap = await apiFetch(
        `/api/auctions/${encodeURIComponent(currentAuction.id)}/bid`,
        {
          method: 'POST',
          body: JSON.stringify({
            ...(targetBidAmount != null ? { amount: Number(targetBidAmount) } : {}),
            clientRequestId,
          }),
        },
      );
      applySnapshot(snap);
    },
    [applySnapshot, currentAuction, team, updateLocalSoloState],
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

  const pauseAuction = useCallback(
    async (roomId) => {
      if (isLocalRoom(roomId, currentAuction?.server)) {
        updateLocalSoloState({ type: 'PAUSE_AUCTION', now: Date.now() });
        return;
      }
      if (currentAuction?.currentAuction?.status !== 'bidding') return;
      const snap = await apiFetch(`/api/auctions/${encodeURIComponent(roomId)}/pause`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      applySnapshot(snap);
    },
    [applySnapshot, currentAuction?.currentAuction?.status, currentAuction?.server, updateLocalSoloState],
  );

  const resumeAuction = useCallback(
    async (roomId) => {
      if (isLocalRoom(roomId, currentAuction?.server)) {
        updateLocalSoloState({ type: 'RESUME_AUCTION', now: Date.now() });
        return;
      }
      if (currentAuction?.currentAuction?.status !== 'paused') return;
      const snap = await apiFetch(`/api/auctions/${encodeURIComponent(roomId)}/pause`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      applySnapshot(snap);
    },
    [applySnapshot, currentAuction?.currentAuction?.status, currentAuction?.server, updateLocalSoloState],
  );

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
      const soloResult = await handleSoloEndAuction({
        roomId,
        server: currentAuction?.server,
        isHost: isLocal ? true : currentAuction?.hostId === user?.uid,
        updateLocalSoloState,
        saveLocalSoloRoom,
        navigate,
        onPersist: persistSoloAuction,
      });
      if (soloResult.handled) return;

      const snap = await apiFetch(`/api/auctions/${encodeURIComponent(roomId)}/end`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      applySnapshot(snap);
    },
    [applySnapshot, currentAuction?.hostId, currentAuction?.server, navigate, persistSoloAuction, updateLocalSoloState, user?.uid],
  );

  const sendMessage = useCallback(
    async (roomId, text) => {
      if (!roomId || !text?.trim()) return;

      const soloChat = handleSoloSendMessage({
        roomId,
        server: currentAuction?.server,
        user,
        team,
        text,
        updateLocalSoloState,
      });
      if (soloChat.handled) return;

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

  // Sync paused remaining helper export parity
  useEffect(() => {
    void pausedRemainingMs;
  }, []);

  const value = {
    currentAuction,
    team,
    roomTeams,
    loading,
    createRoom,
    joinRoomDb,
    kickPlayer,
    joinAuction,
    placeBid,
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
  };

  return <AuctionContext.Provider value={value}>{children}</AuctionContext.Provider>;
};
