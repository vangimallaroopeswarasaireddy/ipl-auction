import { IPL_PLAYERS } from '../data/players.js';
import { TEAMS, assignAiBotsToTeams } from '../data/teams.js';
import { calculateCustomTeamState } from '../data/retentions.js';
import { toFiniteNumber, countOverseas, isOverseasPlayer, r2 } from './auctionDisplay.js';
import { getNextBidAmount, generatePlayerOrder } from './auctionRules.js';
import { evaluateBotAction } from './botEngine.js';
import { simulateBotLot, simulateRemainingAuction } from './botSimulation.js';

export const SCHEMA_VERSION = 1;
export const MAX_SOLO_SAVES = 5;
export const LEGACY_STORAGE_PREFIX = 'crickauction_solo_';
export const STORAGE_PREFIX = 'ipl_auction_solo_';
export const LEGACY_STORAGE_INDEX_KEY = 'crickauction_solo_index';
export const STORAGE_INDEX_KEY = 'ipl_auction_solo_index';
export const LEGACY_STORAGE_LOCK_PREFIX = 'crickauction_solo_lock_';
export const STORAGE_LOCK_PREFIX = 'ipl_auction_solo_lock_';

/**
 * Unified detector for local-mode solo auction rooms.
 *
 * Rules:
 * 1. An explicit cloud server parameter (e.g. ?server=server-1) ALWAYS wins over a stale local store.
 * 2. If server is explicitly 'local' (or ?server=local), returns true.
 * 3. If hasLocalStore is true and no explicit cloud server was requested, returns true.
 * 4. Otherwise returns false.
 */
export function isLocalRoom(roomId, serverOrParams, hasLocalStore = false) {
  if (!roomId) return false;

  let serverVal = null;
  if (typeof serverOrParams === 'string') {
    serverVal = serverOrParams;
  } else if (serverOrParams && typeof serverOrParams.get === 'function') {
    serverVal = serverOrParams.get('server');
  }

  // An explicit cloud server parameter ALWAYS overrides a stale local store
  if (serverVal && serverVal !== 'local') {
    return false;
  }

  if (serverVal === 'local') {
    return true;
  }

  if (typeof roomId === 'string' && roomId.startsWith('SOLO-')) {
    return true;
  }

  return Boolean(hasLocalStore);
}

/**
 * Deterministic pseudo-random number generator (LCG) using 32-bit integer arithmetic.
 * Returns a function that produces [0, 1) float and advances the internal seed.
 */
export function createSeededRng(seed = 123456789) {
  let s = (Math.floor(seed) || 123456789) >>> 0;
  return function nextRandom() {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Pure reducer for local solo auction state transitions.
 * Zero Firebase, zero Supabase dependencies.
 */
export function localAuctionReducer(state, action) {
  if (!action) return state;

  switch (action.type) {
    case 'INIT_AUCTION': {
      const {
        roomId,
        humanUser,
        auctionType = 'mega',
        seed = Date.now(),
        settings: initialSettings = {},
      } = action;
      const bidTimer = Number(initialSettings?.bidTimer || action.bidTimer || 10);

      const isSprint5 = auctionType === 'sprint5';
      const isSprint11 = auctionType === 'sprint11';
      const isLegends = auctionType === 'legends';
      const isMini = auctionType === 'mini';

      const budget = isSprint5 ? 60.0 : isSprint11 ? 90.0 : isLegends ? 100.0 : isMini ? 130.0 : 120.0;
      const squadLimit = isSprint5 ? 5 : (isSprint11 || isLegends) ? 11 : 25;
      const overseasLimit = isSprint5 ? 2 : (isSprint11 || isLegends) ? 4 : 8;

      const humanTeamId = humanUser.team;
      const humanTeamObj = TEAMS.find((t) => t.id === humanTeamId) || TEAMS[0];

      const humanState = isMini
        ? calculateCustomTeamState(humanTeamId, action.customRetainedIds || action.customRetentions?.[humanTeamId])
        : null;

      // 1 human player + 9 AI bot franchises
      const players = [
        {
          id: humanUser.uid,
          name: humanUser.displayName || 'Manager',
          team: humanTeamId,
          teamName: humanTeamObj.name,
          isHost: true,
          isBot: false,
          spent: humanState ? humanState.totalSpent : 0,
          squadCount: humanState ? humanState.retainedSquad.length : 0,
        },
      ];

      const roomTeams = [
        {
          id: `${roomId}_${humanUser.uid}`,
          auctionId: roomId,
          userId: humanUser.uid,
          teamId: humanTeamId,
          teamName: humanTeamObj.name,
          budgetRemaining: humanState ? humanState.remainingPurse : budget,
          spent: humanState ? humanState.totalSpent : 0,
          squad: humanState ? humanState.retainedSquad : [],
        },
      ];

      const ARCHETYPES = ['star_hunter', 'moneyball', 'bowling_first', 'balanced'];
      const availableBotTeams = TEAMS.filter((t) => t.id !== humanTeamId);
      const botAssignments = assignAiBotsToTeams(availableBotTeams, players);
      const botStates = {};

      botAssignments.forEach(({ team: t, botName, personalityKey, personalityLabel, archetype }, idx) => {
        const botId = `bot_${t.id}`;
        const botState = isMini ? calculateCustomTeamState(t.id) : null;
        const resolvedArchetype = archetype || ARCHETYPES[(idx + (Math.abs(Number(seed)) || 0)) % ARCHETYPES.length];
        const initialZigzagPhase = personalityKey === 'zigzag' ? 'aggressive' : null;

        botStates[botId] = {
          name: botName,
          teamId: t.id,
          personalityKey: personalityKey || resolvedArchetype,
          personalityLabel: personalityLabel || '',
          zigzagPhase: initialZigzagPhase,
          lastStatusLotId: null,
        };

        players.push({
          id: botId,
          name: botName,
          team: t.id,
          teamName: t.name,
          isHost: false,
          isBot: true,
          isOnline: true,
          presenceStatus: 'online',
          personalityKey: personalityKey || resolvedArchetype,
          personalityLabel: personalityLabel || '',
          spent: botState ? botState.totalSpent : 0,
          squadCount: botState ? botState.retainedSquad.length : 0,
        });

        roomTeams.push({
          id: `${roomId}_${botId}`,
          auctionId: roomId,
          userId: botId,
          teamId: t.id,
          teamName: t.name,
          botName,
          personalityKey: personalityKey || resolvedArchetype,
          personalityLabel: personalityLabel || '',
          archetype: resolvedArchetype,
          zigzagPhase: initialZigzagPhase,
          budgetRemaining: botState ? botState.remainingPurse : budget,
          spent: botState ? botState.totalSpent : 0,
          squad: botState ? botState.retainedSquad : [],
        });
      });

      // Same lot order as cloud: fully randomized across players.
      const userReleased = humanState ? humanState.releasedPlayers.map(p => p.id) : [];
      const playerOrder = generatePlayerOrder(auctionType, { userReleasedPlayerIds: userReleased });

      const firstPlayer = IPL_PLAYERS[playerOrder[0]] || IPL_PLAYERS[0];
      const now = action.now || Date.now();
      const initialStatus = action.initialStatus === 'waiting' ? 'waiting' : 'active';
      const botNamesSummary = botAssignments.map((a) => a.botName).join(', ');
      const lotState = {
        playerId: firstPlayer.id,
        currentBid: 0,
        bidSeq: 0,
        highBidderId: '',
        highBidderName: '',
        highBidderTeamId: '',
        thinkingBot: null,
        timerEndsAt: initialStatus === 'active' ? now + bidTimer * 1000 : null,
        status: 'bidding',
        pausedRemainingMs: null,
      };

      return {
        id: roomId,
        hostId: humanUser.uid,
        hostName: humanUser.displayName || 'Manager',
        status: initialStatus,
        auctionType,
        server: 'local',
        isSoloBotRoom: true,
        squadLimit,
        overseasLimit,
        settings: { bidTimer, budget },
        players,
        roomTeams,
        teams: roomTeams,
        botStates,
        recentBids: [],
        playerOrder,
        currentPlayerIndex: 0,
        rngSeed: seed,
        fastForwarded: false,
        isFastForwarding: false,
        messages: [
          {
            id: `msg_init_${roomId}`,
            text: `AI auction ready with ${botNamesSummary}. Mode: ${auctionType.toUpperCase()}.`,
            type: 'log',
            timestamp: now,
          },
        ],
        currentAuction: lotState,
        currentLot: lotState,
      };
    }

    case 'START_AUCTION': {
      if (!state || state.status !== 'waiting') return state;
      const { now = Date.now() } = action;
      const timerSec = state.settings?.bidTimer || 10;
      const live = state.currentAuction || state.currentLot || {};
      const activeLot = {
        ...live,
        status: 'bidding',
        thinkingBot: null,
        timerEndsAt: now + timerSec * 1000,
        pausedRemainingMs: null,
      };
      return {
        ...state,
        status: 'active',
        currentAuction: activeLot,
        currentLot: activeLot,
        messages: [
          ...(state.messages || []).slice(-50),
          {
            id: `msg_start_${now}`,
            text: 'Auction started',
            type: 'log',
            timestamp: now,
          },
        ],
      };
    }

    case 'BOT_THINKING': {
      if (!state || state.status !== 'active') return state;
      const live = state.currentAuction;
      if (!live || live.status !== 'bidding') return state;
      const thinkingBot = action.bot && action.bot.name
        ? {
            botId: action.bot.botId || '',
            name: action.bot.name,
            teamId: action.bot.teamId || '',
            personality: action.bot.personality || '',
          }
        : null;
      const updatedLot = { ...live, thinkingBot };
      return {
        ...state,
        currentAuction: updatedLot,
        currentLot: updatedLot,
      };
    }

    case 'PLACE_BID': {
      if (!state || state.status !== 'active') return state;
      const live = state.currentAuction;
      if (!live || live.status !== 'bidding') return state;

      const { bidderId, now = Date.now() } = action;
      if (!bidderId) return state;

      const bidderTeam = state.roomTeams.find((t) => t.userId === bidderId);
      if (!bidderTeam) return state;

      const player = IPL_PLAYERS.find((p) => p.id === live.playerId);
      if (!player) return state;

      // Don't bid against self
      if (live.highBidderId === bidderId) return state;

      // Calculate next bid
      const minNextBid = getNextBidAmount(player, live.currentBid);
      const requestedBid = typeof action.targetBid === 'number' && Number.isFinite(action.targetBid)
        ? toFiniteNumber(action.targetBid, 0)
        : null;
      if (requestedBid != null && requestedBid < minNextBid) return state;

      const nextBid = requestedBid != null ? r2(requestedBid) : minNextBid;

      // Validate budget
      const currentSquad = bidderTeam.squad || [];
      const slotsRemaining = state.squadLimit - currentSquad.length;
      if (slotsRemaining <= 0) return state;

      // Reserve budget check for human
      const slotsAfterThis = Math.max(0, slotsRemaining - 1);
      const minReserve = slotsAfterThis * 0.30;
      const budgetRemaining = toFiniteNumber(bidderTeam.budgetRemaining, state.settings?.budget || 120);

      if (budgetRemaining < nextBid || (budgetRemaining - nextBid) < minReserve) {
        return state;
      }

      // Overseas check
      if (isOverseasPlayer(player)) {
        const count = countOverseas(currentSquad, IPL_PLAYERS);
        if (count >= state.overseasLimit) return state;
      }

      const timerSec = state.settings?.bidTimer || 10;
      const teamObj = TEAMS.find((t) => t.id === bidderTeam.teamId);
      const bidderParticipant = (state.players || []).find((p) => p.id === bidderId);
      const bidderName = bidderParticipant?.name
        || (bidderTeam.userId.startsWith('bot_')
          ? (bidderTeam.botName || teamObj?.botName || `${teamObj?.name || 'Bot'} Bot`)
          : state.hostName || 'Manager');
      const isIncrease = Boolean(live.highBidderId && toFiniteNumber(live.currentBid, 0) > 0);
      const nextBidSeq = toFiniteNumber(live.bidSeq, 0) + 1;

      const updatedLot = {
        ...live,
        currentBid: nextBid,
        bidSeq: nextBidSeq,
        highBidderId: bidderId,
        highBidderName: bidderName,
        highBidderTeamId: bidderTeam.teamId,
        thinkingBot: null,
        timerEndsAt: now + timerSec * 1000,
      };

      const bidEntry = {
        id: `bid_${now}_${nextBidSeq}`,
        bidSeq: nextBidSeq,
        lotIndex: state.currentPlayerIndex,
        playerId: player.id,
        playerName: player.name,
        teamId: bidderTeam.teamId,
        bidderName,
        bidAmount: nextBid,
        timestamp: now,
      };

      return {
        ...state,
        currentAuction: updatedLot,
        currentLot: updatedLot,
        recentBids: [bidEntry, ...(state.recentBids || [])].slice(0, 20),
        messages: [
          ...state.messages.slice(-50),
          {
            id: `bid_${now}_${Math.random().toString(36).slice(2, 7)}`,
            text: isIncrease
              ? `${bidderName} (${bidderTeam.teamId}) increased the bid to ₹${nextBid.toFixed(2)} Cr.`
              : `${bidderName} (${bidderTeam.teamId}) placed a bid of ₹${nextBid.toFixed(2)} Cr.`,
            type: 'log',
            metadata: {
              action: isIncrease ? 'increase' : 'bid',
              bidderName,
              teamId: bidderTeam.teamId,
              bid: nextBid,
            },
            timestamp: now,
          },
        ],
      };
    }

    case 'BOT_BID': {
      if (!state || state.status !== 'active') return state;
      const live = state.currentAuction;
      if (!live || live.status !== 'bidding') return state;

      const { now = Date.now() } = action;
      const player = IPL_PLAYERS.find((p) => p.id === live.playerId);
      if (!player) return state;

      // Filter eligible bots
      const botTeams = state.roomTeams.filter((t) => t.userId && t.userId.startsWith('bot_'));
      if (botTeams.length === 0) return state;

      const rng = createSeededRng(state.rngSeed + now);
      const shuffledBots = [...botTeams].sort(() => rng() - 0.5);
      const nextBotStates = { ...(state.botStates || {}) };
      const updatedRoomTeams = state.roomTeams.map((t) => ({ ...t }));
      let statusMessage = null;

      for (const bTeam of shuffledBots) {
        if (bTeam.userId === live.highBidderId) continue;

        const mem = nextBotStates[bTeam.userId] || {};
        const botParticipant = (state.players || []).find((p) => p.id === bTeam.userId);
        const resolvedBotName = bTeam.botName || botParticipant?.name || mem.name;
        const enrichedBotTeam = {
          ...bTeam,
          botName: resolvedBotName,
          personalityKey: bTeam.personalityKey || botParticipant?.personalityKey || mem.personalityKey || bTeam.archetype,
          personalityLabel: bTeam.personalityLabel || botParticipant?.personalityLabel || mem.personalityLabel,
          zigzagPhase: mem.zigzagPhase || bTeam.zigzagPhase,
        };

        const decision = evaluateBotAction({
          player,
          currentBid: live.currentBid,
          highBidderId: live.highBidderId,
          botTeam: enrichedBotTeam,
          squadLimit: state.squadLimit,
          overseasLimit: state.overseasLimit,
          initialBudget: state.settings?.budget || 120,
          randomFn: rng,
        });

        if (decision?.nextZigzagPhase) {
          nextBotStates[bTeam.userId] = {
            ...mem,
            zigzagPhase: decision.nextZigzagPhase,
          };
          const teamIdx = updatedRoomTeams.findIndex((t) => t.userId === bTeam.userId);
          if (teamIdx >= 0) {
            updatedRoomTeams[teamIdx] = {
              ...updatedRoomTeams[teamIdx],
              zigzagPhase: decision.nextZigzagPhase,
            };
          }
        }

        if (decision && decision.shouldBid) {
          const teamObj = TEAMS.find((t) => t.id === decision.teamId);
          const botName = decision.botName || resolvedBotName || teamObj?.botName || (teamObj ? `${teamObj.name} Bot` : 'Bot');
          const timerSec = state.settings?.bidTimer || 10;
          const nextBidSeq = toFiniteNumber(live.bidSeq, 0) + 1;
          const isIncrease = decision.action === 'increase';

          const updatedLot = {
            ...live,
            currentBid: decision.nextBid,
            bidSeq: nextBidSeq,
            highBidderId: decision.botUserId,
            highBidderName: botName,
            highBidderTeamId: decision.teamId,
            thinkingBot: null,
            timerEndsAt: now + timerSec * 1000,
          };

          const bidEntry = {
            id: `bid_bot_${now}_${nextBidSeq}`,
            bidSeq: nextBidSeq,
            lotIndex: state.currentPlayerIndex,
            playerId: player.id,
            playerName: player.name,
            teamId: decision.teamId,
            bidderName: botName,
            bidAmount: decision.nextBid,
            personality: decision.personalityLabel || '',
            timestamp: now,
          };

          return {
            ...state,
            rngSeed: (state.rngSeed + 1) >>> 0,
            botStates: nextBotStates,
            roomTeams: updatedRoomTeams,
            teams: updatedRoomTeams,
            currentAuction: updatedLot,
            currentLot: updatedLot,
            recentBids: [bidEntry, ...(state.recentBids || [])].slice(0, 20),
            messages: [
              ...state.messages.slice(-50),
              {
                id: `bid_bot_${now}_${Math.random().toString(36).slice(2, 7)}`,
                text: isIncrease
                  ? `${botName} (${decision.teamId}) increased the bid to ₹${decision.nextBid.toFixed(2)} Cr.`
                  : `${botName} (${decision.teamId}) placed a bid of ₹${decision.nextBid.toFixed(2)} Cr.`,
                type: 'log',
                metadata: {
                  action: decision.action,
                  botName,
                  teamId: decision.teamId,
                  bid: decision.nextBid,
                  personality: decision.personalityLabel || '',
                },
                timestamp: now,
              },
            ],
          };
        }

        if (
          !statusMessage &&
          decision &&
          !decision.shouldBid &&
          decision.message &&
          mem.lastStatusLotId !== live.playerId &&
          (decision.reason === 'limit_reached' || decision.reason === 'passed')
        ) {
          nextBotStates[bTeam.userId] = {
            ...(nextBotStates[bTeam.userId] || mem),
            lastStatusLotId: live.playerId,
          };
          statusMessage = {
            id: `bot_status_${now}_${bTeam.userId}`,
            text:
              decision.reason === 'limit_reached'
                ? `${decision.botName} (${decision.teamId}) has reached his bidding limit.`
                : `${decision.botName} (${decision.teamId}) passed on this player.`,
            type: 'log',
            metadata: {
              action: decision.reason,
              botName: decision.botName,
              teamId: decision.teamId,
              personality: decision.personalityLabel || '',
            },
            timestamp: now,
          };
        }
      }

      const clearedLot = { ...live, thinkingBot: null };
      return {
        ...state,
        rngSeed: (state.rngSeed + 1) >>> 0,
        botStates: nextBotStates,
        roomTeams: updatedRoomTeams,
        teams: updatedRoomTeams,
        currentAuction: clearedLot,
        currentLot: clearedLot,
        messages: statusMessage ? [...state.messages.slice(-50), statusMessage] : state.messages,
      };
    }

    case 'RESOLVE_LOT': {
      if (!state || state.status !== 'active') return state;
      const live = state.currentAuction;
      if (!live) return state;

      // A duplicate resolve (e.g. the timer and the bot loop both firing) must not
      // skip the sold/unsold celebration. ADVANCE_LOT is the only way forward.
      if (live.status === 'sold' || live.status === 'unsold') return state;

      if (live.status !== 'bidding') return state;

      const { now = Date.now() } = action;
      const player = IPL_PLAYERS.find((p) => p.id === live.playerId);
      if (!player) return state;

      const isSold = Boolean(live.highBidderId && live.currentBid > 0);
      let updatedRoomTeams = state.roomTeams;
      let updatedPlayers = state.players;

      if (isSold) {
        updatedRoomTeams = state.roomTeams.map((t) => {
          if (t.userId !== live.highBidderId) return t;
          const newSquad = [
            ...(t.squad || []),
            {
              id: player.id,
              name: player.name,
              role: player.role,
              bid: live.currentBid,
              team: live.highBidderTeamId,
            },
          ];
          const newSpent = toFiniteNumber(t.spent, 0) + live.currentBid;
          const newBudget = Math.max(0, toFiniteNumber(t.budgetRemaining, state.settings?.budget || 120) - live.currentBid);
          return {
            ...t,
            squad: newSquad,
            spent: newSpent,
            budgetRemaining: newBudget,
          };
        });

        updatedPlayers = state.players.map((p) => {
          if (p.id !== live.highBidderId) return p;
          return {
            ...p,
            spent: toFiniteNumber(p.spent, 0) + live.currentBid,
            squadCount: toFiniteNumber(p.squadCount, 0) + 1,
          };
        });
      }

      // Find the next player in playerOrder who is NOT already sold or retained in any squad
      const soldIds = new Set();
      (updatedRoomTeams || state.roomTeams || []).forEach((t) => {
        (t.squad || []).forEach((p) => {
          const pid = typeof p === 'string' ? p : p?.id;
          if (pid) soldIds.add(pid);
        });
      });

      let nextIndex = state.currentPlayerIndex + 1;
      while (nextIndex < state.playerOrder.length) {
        const candidateIdx = state.playerOrder[nextIndex];
        const candidate = IPL_PLAYERS[candidateIdx];
        if (candidate && !soldIds.has(candidate.id)) {
          break;
        }
        nextIndex++;
      }

      const allDone = nextIndex >= state.playerOrder.length;

      const resultMsg = isSold
        ? `${player.name} SOLD to ${live.highBidderName} for ₹${live.currentBid.toFixed(2)} Cr`
        : `${player.name} UNSOLD`;

      const newMessages = [
        ...state.messages.slice(-50),
        {
          id: `res_${now}_${player.id}`,
          text: resultMsg,
          type: isSold ? 'sold_card' : 'log',
          metadata: isSold ? {
            playerId: player.id,
            teamId: live.highBidderTeamId,
            bid: live.currentBid,
            buyerId: live.highBidderId,
            buyerName: live.highBidderName,
          } : null,
          timestamp: now,
        },
      ];

      // Celebration stage: pause on sold/unsold animation before advancing
      if (action.celebrate) {
        // Match cloud timing: 5s on a sale, 2s on unsold.
        const celebrationMs = action.celebrationMs || (isSold ? 5000 : 2000);
        const resolvedLot = {
          ...live,
          status: isSold ? 'sold' : 'unsold',
          thinkingBot: null,
          celebrationEndsAt: now + celebrationMs,
          timerEndsAt: now + celebrationMs,
        };
        return {
          ...state,
          roomTeams: updatedRoomTeams,
          teams: updatedRoomTeams,
          players: updatedPlayers,
          messages: newMessages,
          currentAuction: resolvedLot,
          currentLot: resolvedLot,
        };
      }

      if (allDone) {
        const completedLot = {
          ...live,
          status: isSold ? 'sold' : 'unsold',
        };
        return {
          ...state,
          status: 'completed',
          roomTeams: updatedRoomTeams,
          teams: updatedRoomTeams,
          players: updatedPlayers,
          currentPlayerIndex: nextIndex,
          messages: [
            ...newMessages,
            {
              id: `msg_comp_${now}`,
              text: 'The Solo Mega Auction is officially complete!',
              type: 'log',
              timestamp: now,
            },
          ],
          currentAuction: completedLot,
          currentLot: completedLot,
        };
      }

      const nextPlayerId = state.playerOrder[nextIndex];
      const nextPlayer = IPL_PLAYERS[nextPlayerId];
      if (!nextPlayer) {
        // Safe completion if no player exists
        return {
          ...state,
          status: 'completed',
          currentPlayerIndex: nextIndex,
          currentAuction: { ...(state.currentAuction || {}), status: 'sold' },
          currentLot: { ...(state.currentLot || {}), status: 'sold' },
        };
      }
      const timerSec = state.settings?.bidTimer || 10;
      const nextLot = {
        playerId: nextPlayer.id,
        // Cloud opens each lot at 0; the first bid equals the base price.
        currentBid: 0,
        bidSeq: 0,
        highBidderId: '',
        highBidderName: '',
        highBidderTeamId: '',
        thinkingBot: null,
        timerEndsAt: now + timerSec * 1000,
        status: 'bidding',
        pausedRemainingMs: null,
      };

      return {
        ...state,
        roomTeams: updatedRoomTeams,
        teams: updatedRoomTeams,
        players: updatedPlayers,
        currentPlayerIndex: nextIndex,
        messages: newMessages,
        currentAuction: nextLot,
        currentLot: nextLot,
      };
    }

    case 'ADVANCE_LOT': {
      if (!state || state.status !== 'active') return state;
      const { now = Date.now() } = action;
      // Find the next player in playerOrder who is NOT already sold or retained in any squad
      const soldIds = new Set();
      (state.roomTeams || []).forEach((t) => {
        (t.squad || []).forEach((p) => {
          const pid = typeof p === 'string' ? p : p?.id;
          if (pid) soldIds.add(pid);
        });
      });

      let nextIndex = state.currentPlayerIndex + 1;
      while (nextIndex < state.playerOrder.length) {
        const candidateIdx = state.playerOrder[nextIndex];
        const candidate = IPL_PLAYERS[candidateIdx];
        if (candidate && !soldIds.has(candidate.id)) {
          break;
        }
        nextIndex++;
      }

      const allDone = nextIndex >= state.playerOrder.length;

      if (allDone) {
        const completedLot = {
          ...(state.currentAuction || {}),
          status: 'sold',
        };
        return {
          ...state,
          status: 'completed',
          currentPlayerIndex: nextIndex,
          messages: [
            ...state.messages.slice(-50),
            {
              id: `msg_comp_${now}`,
              text: 'The Solo Mega Auction is officially complete!',
              type: 'log',
              timestamp: now,
            },
          ],
          currentAuction: completedLot,
          currentLot: completedLot,
        };
      }

      const nextPlayerId = state.playerOrder[nextIndex];
      const nextPlayer = IPL_PLAYERS[nextPlayerId];
      if (!nextPlayer) {
        // Safe completion if no player exists
        return {
          ...state,
          status: 'completed',
          currentPlayerIndex: nextIndex,
          currentAuction: { ...(state.currentAuction || {}), status: 'sold' },
          currentLot: { ...(state.currentLot || {}), status: 'sold' },
        };
      }
      const timerSec = state.settings?.bidTimer || 10;
      const nextLot = {
        playerId: nextPlayer.id,
        // Cloud opens each lot at 0; the first bid equals the base price.
        currentBid: 0,
        bidSeq: 0,
        highBidderId: '',
        highBidderName: '',
        highBidderTeamId: '',
        thinkingBot: null,
        timerEndsAt: now + timerSec * 1000,
        status: 'bidding',
        pausedRemainingMs: null,
      };

      return {
        ...state,
        currentPlayerIndex: nextIndex,
        currentAuction: nextLot,
        currentLot: nextLot,
      };
    }

    case 'PAUSE_AUCTION': {
      if (!state || state.status !== 'active') return state;
      const live = state.currentAuction;
      if (!live || live.status !== 'bidding') return state;

      const { now = Date.now() } = action;
      const remainingMs = Math.max(0, (live.timerEndsAt || 0) - now);
      const pausedLot = {
        ...live,
        status: 'paused',
        thinkingBot: null,
        pausedRemainingMs: remainingMs,
      };

      return {
        ...state,
        currentAuction: pausedLot,
        currentLot: pausedLot,
      };
    }

    case 'RESUME_AUCTION': {
      if (!state || state.status !== 'active') return state;
      const live = state.currentAuction;
      if (!live || live.status !== 'paused') return state;

      const { now = Date.now() } = action;
      const remaining = live.pausedRemainingMs ?? (state.settings?.bidTimer || 10) * 1000;
      const resumedLot = {
        ...live,
        status: 'bidding',
        timerEndsAt: now + remaining,
        pausedRemainingMs: null,
      };

      return {
        ...state,
        currentAuction: resumedLot,
        currentLot: resumedLot,
      };
    }

    case 'PASS_LOT':
    case 'SKIP_LOT': {
      if (!state || state.status !== 'active') return state;
      const live = state.currentAuction;
      if (!live) return state;
      if (live.status === 'sold' || live.status === 'unsold') {
        return localAuctionReducer(state, { type: 'ADVANCE_LOT', now: action.now || Date.now() });
      }
      if (live.status !== 'bidding') return state;

      const { now = Date.now() } = action;
      const player = IPL_PLAYERS.find((p) => p.id === live.playerId);
      if (!player) return state;

      const botTeams = state.roomTeams.filter((t) => t.userId !== state.hostId);
      const rng = createSeededRng(state.rngSeed + now);

      const simRes = simulateBotLot({
        player,
        botTeams,
        currentBid: live.currentBid,
        highBidderId: live.highBidderId,
        highBidderName: live.highBidderName,
        highBidderTeamId: live.highBidderTeamId,
        squadLimit: state.squadLimit,
        overseasLimit: state.overseasLimit,
        initialBudget: state.settings?.budget || 120,
        randomFn: rng,
      });

      // Advance with simulated winner or unsold into celebration phase
      const interimState = {
        ...state,
        currentAuction: {
          ...live,
          currentBid: simRes.finalBid,
          highBidderId: simRes.winnerId,
          highBidderName: simRes.winnerName,
          highBidderTeamId: simRes.winnerTeamId,
        },
      };

      const isSold = Boolean(simRes.winnerId && simRes.finalBid > 0);
      return localAuctionReducer(interimState, {
        type: 'RESOLVE_LOT',
        now,
        celebrate: true,
        celebrationMs: isSold ? 2000 : 1200,
      });
    }

    case 'FAST_FORWARD': {
      if (!state || state.status !== 'active') return state;
      if (state.isFastForwarding) return state;

      const { now = Date.now() } = action;
      const live = state.currentAuction;
      const humanTeam = state.roomTeams.find((t) => t.userId === state.hostId);
      const humanTeamId = humanTeam?.teamId || '';

      const rng = createSeededRng(state.rngSeed + now);

      // Runs pure in-memory simulation for all remaining lots
      // Note: If human is leading on active lot, simulateRemainingAuction automatically awards it to human!
      const simResult = simulateRemainingAuction({
        playerOrder: state.playerOrder,
        currentPlayerIndex: state.currentPlayerIndex,
        currentLive: live,
        humanUserId: state.hostId,
        humanTeamId,
        teams: state.roomTeams,
        settings: state.settings,
        squadLimit: state.squadLimit,
        overseasLimit: state.overseasLimit,
        randomFn: rng,
      });

      const simulatedTeams = Array.isArray(simResult)
        ? simResult
        : simResult?.simulatedTeams || [];

      const updatedPlayers = state.players.map((p) => {
        const matchingTeam = simulatedTeams.find((t) => t.userId === p.id);
        if (!matchingTeam) return p;
        return {
          ...p,
          spent: matchingTeam.spent,
          squadCount: matchingTeam.squad?.length || 0,
        };
      });

      return {
        ...state,
        status: 'completed',
        roomTeams: simulatedTeams,
        teams: simulatedTeams,
        players: updatedPlayers,
        fastForwarded: true,
        isFastForwarding: false,
        currentPlayerIndex: state.playerOrder.length,
        currentAuction: {
          ...(live || {}),
          status: 'sold',
        },
        currentLot: {
          ...(live || {}),
          status: 'sold',
        },
        messages: [
          ...state.messages.slice(-50),
          {
            id: `ff_${now}`,
            text: 'Fast-Forward complete: Remaining lots were drafted by AI bots.',
            type: 'log',
            timestamp: now,
          },
        ],
      };
    }

    case 'END_AUCTION': {
      if (!state) return state;
      const { now = Date.now() } = action;
      return {
        ...state,
        status: 'completed',
        isFastForwarding: false,
        currentAuction: {
          ...(state.currentAuction || {}),
          status: 'sold',
        },
        currentLot: {
          ...(state.currentAuction || {}),
          status: 'sold',
        },
        messages: [
          ...state.messages.slice(-50),
          {
            id: `msg_end_${now}`,
            text: 'Auction COMPLETED by Admin.',
            type: 'log',
            timestamp: now,
          },
        ],
      };
    }

    case 'UPDATE_SETTINGS': {
      if (!state) return state;
      const { settings = {} } = action;
      return {
        ...state,
        settings: {
          ...state.settings,
          ...settings,
        },
      };
    }

    default:
      return state;
  }
}

/**
 * Rows for Supabase when a device-local auction ends. Mirrors the cloud flush
 * (auction + one team row per franchise) so the summary survives this device.
 */
export function buildSoloPersistPayload(state) {
  if (!state?.id) return null;
  const roomId = state.id;
  const teams = state.roomTeams || state.teams || [];
  const budget = toFiniteNumber(state.settings?.budget, 120);

  return {
    auction: {
      id: roomId,
      host_id: state.hostId || '',
      host_name: state.hostName || 'Manager',
      is_public: false,
      status: state.status || 'completed',
      auction_type: state.auctionType || 'mega',
      players: state.players || [],
      settings: { ...(state.settings || {}), server: 'local', finalTeams: teams },
      banned_players: [],
      overseas_limit: toFiniteNumber(state.overseasLimit, 8),
      squad_limit: toFiniteNumber(state.squadLimit, 25),
    },
    // Only persist genuine human player teams to the teams table (for user history)
    teams: teams
      .filter((t) => t.userId && !String(t.userId).startsWith('bot_'))
      .map((t) => ({
        id: `${roomId}_${t.userId}`,
        auction_id: roomId,
        user_id: t.userId || '',
        team_id: t.teamId || '',
        team_name: t.teamName || 'Unknown',
        budget_remaining: toFiniteNumber(t.budgetRemaining, budget),
        spent: toFiniteNumber(t.spent, 0),
        squad: t.squad || [],
      })),
  };
}
