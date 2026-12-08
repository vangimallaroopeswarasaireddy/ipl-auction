import crypto from 'node:crypto';
import {
  AUCTION_MODE_MAP,
  IPL_PLAYERS,
  TEAMS,
  calculateCustomTeamState,
  computeSquadDepartmentBalance,
  countOverseas,
  evaluateBotBid,
  generatePlayerOrder,
  generateRoomCode,
  getNextBidAmount,
  getNextUnsoldPlayerIndex,
  getSquadConstraintError,
  r2,
  toFiniteNumber,
} from '../../../shared/index.js';
import { withTransaction } from '../db/pool.js';
import { HttpError } from '../middleware/validate.js';
import { recordAuditLog } from '../middleware/auth.js';

const PLAYER_BY_ID = new Map(IPL_PLAYERS.map((p) => [p.id, p]));

function getModeDefaults(auctionType = 'mega') {
  const mode = AUCTION_MODE_MAP[auctionType] || AUCTION_MODE_MAP.mega;
  return {
    auctionType: mode.id,
    budgetCr: mode.budgetCr,
    minSquad: mode.minSquad,
    maxSquad: mode.maxSquad,
    maxOverseas: mode.maxOverseas,
    bidTimerSec: 10,
  };
}

function buildDepartmentRatings(participants) {
  const out = {};
  for (const p of participants) {
    const squad = Array.isArray(p.squad) ? p.squad : [];
    const enriched = squad.map((entry) => {
      const id = typeof entry === 'string' ? entry : entry?.id;
      const base = PLAYER_BY_ID.get(id) || {};
      return { ...base, ...(typeof entry === 'object' ? entry : {}), id };
    });
    const bal = computeSquadDepartmentBalance(enriched, enriched.length === 0);
    out[p.team_id] = bal;
  }
  return out;
}

export function createAuctionService({ db, config, logger, broadcaster }) {
  const roomLocks = new Map();
  const withRoomLock = (roomId, fn) => {
    const prev = roomLocks.get(roomId) || Promise.resolve();
    const next = prev.then(fn, fn);
    const tail = next.catch(() => {});
    roomLocks.set(roomId, tail);
    tail.finally(() => {
      if (roomLocks.get(roomId) === tail) {
        roomLocks.delete(roomId);
      }
    });
    return next;
  };

  const emitRoom = (roomId, type, data) => {
    broadcaster?.broadcastToRoom(roomId, {
      type,
      roomId,
      serverTime: Date.now(),
      data,
    });
  };

  async function notifyParticipants(userIds, title, body, data = {}) {
    if (!userIds.length) return;
    const nowTitle = title.slice(0, 80);
    const nowBody = body.slice(0, 240);
    for (const uid of userIds) {
      await db
        .query(
          `INSERT INTO notifications (id, user_id, title, body, data) VALUES ($1, $2, $3, $4, $5::jsonb)`,
          [`ntf_${crypto.randomUUID()}`, uid, nowTitle, nowBody, JSON.stringify(data)]
        )
        .catch(() => {});
    }

    // Best-effort Expo remote push for mobile devices
    try {
      const placeholders = userIds.map((_, i) => `$${i + 1}`).join(', ');
      const tokRes = await db.query(
        `SELECT token FROM push_tokens WHERE enabled = TRUE AND user_id IN (${placeholders})`,
        userIds
      );
      const tokens = tokRes.rows.map((r) => r.token).filter(Boolean);
      if (tokens.length > 0 && typeof fetch === 'function') {
        const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
        if (config.expoAccessToken) {
          headers.Authorization = `Bearer ${config.expoAccessToken}`;
        }
        await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers,
          body: JSON.stringify(
            tokens.map((to) => ({
              to,
              sound: 'default',
              title: nowTitle,
              body: nowBody,
              data,
            }))
          ),
        }).catch(() => {});
      }
    } catch {
      // Non-fatal
    }
  }

  async function getAuctionSnapshot(roomId) {
    const aucRes = await db.query('SELECT * FROM auctions WHERE id = $1 LIMIT 1', [roomId]);
    const auction = aucRes.rows[0];
    if (!auction) return null;

    const [partRes, msgRes, bidsRes, resRes] = await Promise.all([
      db.query(
        `SELECT * FROM auction_participants WHERE auction_id = $1 ORDER BY joined_at ASC`,
        [roomId]
      ),
      db.query(
        `SELECT * FROM auction_messages WHERE auction_id = $1 ORDER BY created_at ASC LIMIT 100`,
        [roomId]
      ),
      db.query(
        `SELECT * FROM bids WHERE auction_id = $1 ORDER BY bid_seq DESC LIMIT 20`,
        [roomId]
      ),
      db.query(
        `SELECT * FROM auction_results WHERE auction_id = $1 ORDER BY lot_index ASC`,
        [roomId]
      ),
    ]);

    return {
      serverTime: Date.now(),
      auction,
      participants: partRes.rows.map((p) => ({
        ...p,
        budgetRemaining: Number(p.budget_remaining_cr),
        spent: Number(p.spent_cr),
        userId: p.user_id || p.id,
        teamId: p.team_id,
        teamName: p.participant_name,
        squad: Array.isArray(p.squad) ? p.squad : [],
      })),
      messages: msgRes.rows.map((m) => ({
        id: m.id,
        sender: m.sender_name,
        senderId: m.user_id,
        teamId: m.team_id,
        type: m.message_type,
        text: m.body,
        timestamp: new Date(m.created_at).getTime(),
      })),
      recentBids: bidsRes.rows,
      results: resRes.rows,
    };
  }

  async function createAuction({ user, auctionType = 'mega', isPublic = true, teamId = 'MI', bidTimerSec = 10, customRetainedIds = null }) {
    const defaults = getModeDefaults(auctionType);
    const chosenTeam = TEAMS.find((t) => t.id === teamId) || TEAMS[0];
    const isMini = defaults.auctionType === 'mini';
    const customState = isMini ? calculateCustomTeamState(chosenTeam.id, customRetainedIds) : null;

    const budgetRemaining = customState ? customState.remainingPurse : defaults.budgetCr;
    const spent = customState ? customState.totalSpent : 0;
    const retainedSquad = customState ? customState.retainedSquad : [];
    const timerSec = Math.max(5, Math.min(30, Number(bidTimerSec || defaults.bidTimerSec)));

    let roomId = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = generateRoomCode();
      const exists = await db.query('SELECT id FROM auctions WHERE id = $1 LIMIT 1', [candidate]);
      if (exists.rows.length === 0) {
        roomId = candidate;
        break;
      }
    }
    if (!roomId) throw new HttpError(500, 'Could not allocate unique room code', 'CODE_ALLOC_FAILED');

    const participantId = `part_${roomId}_${chosenTeam.id}`;

    await withTransaction(db, async (client) => {
      await client.query(
        `INSERT INTO auctions (
           id, host_user_id, host_name, auction_type, status, is_public,
           budget_cr, min_squad, max_squad, max_overseas, bid_timer_sec, settings
         ) VALUES ($1, $2, $3, $4, 'waiting', $5, $6, $7, $8, $9, $10, $11::jsonb)`,
        [
          roomId,
          user.id,
          user.displayName || 'Host',
          defaults.auctionType,
          Boolean(isPublic),
          defaults.budgetCr,
          defaults.minSquad,
          defaults.maxSquad,
          defaults.maxOverseas,
          timerSec,
          JSON.stringify({
            budget: defaults.budgetCr,
            bidTimer: timerSec,
            customRetainedIds: customRetainedIds || null,
          }),
        ]
      );

      await client.query(
        `INSERT INTO auction_participants (
           id, auction_id, user_id, team_id, participant_name, is_bot, is_host,
           budget_remaining_cr, spent_cr, squad, squad_count, overseas_count
         ) VALUES ($1, $2, $3, $4, $5, FALSE, TRUE, $6, $7, $8::jsonb, $9, $10)`,
        [
          participantId,
          roomId,
          user.id,
          chosenTeam.id,
          user.displayName || chosenTeam.name,
          budgetRemaining,
          spent,
          JSON.stringify(retainedSquad),
          retainedSquad.length,
          countOverseas(retainedSquad, IPL_PLAYERS),
        ]
      );

      await client.query(
        `INSERT INTO team_purse_transactions (
           id, auction_id, participant_id, tx_type, amount_cr, balance_after_cr, description
         ) VALUES ($1, $2, $3, 'initial', $4, $5, $6)`,
        [
          `ptx_${crypto.randomUUID()}`,
          roomId,
          participantId,
          budgetRemaining,
          budgetRemaining,
          `Initial franchise allocation (${defaults.auctionType})`,
        ]
      );

      if (spent > 0) {
        await client.query(
          `INSERT INTO team_purse_transactions (
             id, auction_id, participant_id, tx_type, amount_cr, balance_after_cr, description
           ) VALUES ($1, $2, $3, 'retention_deduction', $4, $5, $6)`,
          [
            `ptx_${crypto.randomUUID()}`,
            roomId,
            participantId,
            -spent,
            budgetRemaining,
            `IPL 2027 core retentions deduction (${retainedSquad.length} players)`,
          ]
        );
      }
    });

    await recordAuditLog(db, {
      actorUserId: user.id,
      action: 'auction.create',
      targetType: 'auction',
      targetId: roomId,
      metadata: { auctionType: defaults.auctionType, teamId: chosenTeam.id },
    });

    return getAuctionSnapshot(roomId);
  }

  async function leaveAuction({ roomId, userId }) {
    await withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
      const auction = aucRes.rows[0];
      if (!auction) throw new HttpError(404, 'Auction room not found', 'NOT_FOUND');
      if (auction.host_user_id === userId) {
        throw new HttpError(400, 'Host must cancel or end the room instead of leaving.', 'HOST_CANNOT_LEAVE');
      }
      if (auction.status !== 'waiting') {
        throw new HttpError(409, 'Cannot leave once the auction has started.', 'AUCTION_STARTED');
      }
      await client.query(
        `DELETE FROM auction_participants WHERE auction_id = $1 AND user_id = $2 AND is_bot = FALSE`,
        [roomId, userId]
      );
    });
    const fresh = await getAuctionSnapshot(roomId);
    emitRoom(roomId, 'room:updated', fresh);
    return fresh;
  }

  async function selectTeam({ roomId, user, teamId }) {
    const teamObj = TEAMS.find((t) => t.id === teamId);
    if (!teamObj) throw new HttpError(400, 'Invalid team code', 'INVALID_TEAM');

    const snapshot = await withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
      const auction = aucRes.rows[0];
      if (!auction) throw new HttpError(404, 'Auction room not found', 'NOT_FOUND');
      if (auction.status !== 'waiting') {
        throw new HttpError(409, 'Teams can only be changed while waiting in lobby', 'AUCTION_STARTED');
      }

      const bannedIds = Array.isArray(auction.settings?.bannedUserIds) ? auction.settings.bannedUserIds : [];
      if (bannedIds.includes(user.id)) {
        throw new HttpError(403, 'You were removed from this auction room', 'BANNED');
      }
      const banned = await client.query(
        `SELECT id FROM auction_participants WHERE auction_id = $1 AND user_id = $2 AND is_banned = TRUE`,
        [roomId, user.id]
      );
      if (banned.rows.length > 0) {
        throw new HttpError(403, 'You were removed from this auction room', 'BANNED');
      }

      const taken = await client.query(
        `SELECT id, user_id FROM auction_participants WHERE auction_id = $1 AND team_id = $2`,
        [roomId, teamId]
      );
      if (taken.rows.length > 0 && taken.rows[0].user_id !== user.id) {
        throw new HttpError(409, `Franchise ${teamId} is already claimed.`, 'TEAM_TAKEN');
      }

      // Remove user's previous non-bot franchise in this room before claiming the new one
      await client.query(
        `DELETE FROM auction_participants WHERE auction_id = $1 AND user_id = $2 AND is_bot = FALSE`,
        [roomId, user.id]
      );

      const isMini = auction.auction_type === 'mini';
      const customState = isMini ? calculateCustomTeamState(teamObj.id) : null;
      const budgetRemaining = customState ? customState.remainingPurse : Number(auction.budget_cr);
      const spent = customState ? customState.totalSpent : 0;
      const retainedSquad = customState ? customState.retainedSquad : [];
      const participantId = `part_${roomId}_${teamObj.id}`;
      const isHost = auction.host_user_id === user.id;

      await client.query(
        `INSERT INTO auction_participants (
           id, auction_id, user_id, team_id, participant_name, is_bot, is_host,
           budget_remaining_cr, spent_cr, squad, squad_count, overseas_count
         ) VALUES ($1, $2, $3, $4, $5, FALSE, $6, $7, $8, $9::jsonb, $10, $11)`,
        [
          participantId,
          roomId,
          user.id,
          teamObj.id,
          user.displayName || teamObj.name,
          isHost,
          budgetRemaining,
          spent,
          JSON.stringify(retainedSquad),
          retainedSquad.length,
          countOverseas(retainedSquad, IPL_PLAYERS),
        ]
      );

      await client.query(
        `INSERT INTO team_purse_transactions (
           id, auction_id, participant_id, tx_type, amount_cr, balance_after_cr, description
         ) VALUES ($1, $2, $3, 'initial', $4, $5, $6)`,
        [
          `ptx_${crypto.randomUUID()}`,
          roomId,
          participantId,
          budgetRemaining,
          budgetRemaining,
          `Manager ${user.displayName || user.id} claimed ${teamObj.id}`,
        ]
      );

      return true;
    });

    if (snapshot) {
      const fresh = await getAuctionSnapshot(roomId);
      emitRoom(roomId, 'room:updated', fresh);
      return fresh;
    }
    return null;
  }

  async function fillBots({ roomId, userId }) {
    await withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
      const auction = aucRes.rows[0];
      if (!auction) throw new HttpError(404, 'Auction room not found', 'NOT_FOUND');
      if (auction.host_user_id !== userId) {
        throw new HttpError(403, 'Only the host can add AI bots', 'FORBIDDEN');
      }

      const existing = await client.query(
        `SELECT team_id FROM auction_participants WHERE auction_id = $1`,
        [roomId]
      );
      const claimedSet = new Set(existing.rows.map((r) => r.team_id));
      const unclaimed = TEAMS.filter((t) => !claimedSet.has(t.id));

      for (const t of unclaimed) {
        const isMini = auction.auction_type === 'mini';
        const customState = isMini ? calculateCustomTeamState(t.id) : null;
        const budgetRemaining = customState ? customState.remainingPurse : Number(auction.budget_cr);
        const spent = customState ? customState.totalSpent : 0;
        const retainedSquad = customState ? customState.retainedSquad : [];
        const botPartId = `bot_${roomId}_${t.id}`;

        await client.query(
          `INSERT INTO auction_participants (
             id, auction_id, user_id, team_id, participant_name, is_bot, is_host,
             budget_remaining_cr, spent_cr, squad, squad_count, overseas_count
           ) VALUES ($1, $2, NULL, $3, $4, TRUE, FALSE, $5, $6, $7::jsonb, $8, $9)`,
          [
            botPartId,
            roomId,
            t.id,
            t.botName || `${t.id} Bot`,
            budgetRemaining,
            spent,
            JSON.stringify(retainedSquad),
            retainedSquad.length,
            countOverseas(retainedSquad, IPL_PLAYERS),
          ]
        );
      }
    });

    const fresh = await getAuctionSnapshot(roomId);
    emitRoom(roomId, 'room:updated', fresh);
    return fresh;
  }

  async function removeBot({ roomId, userId, participantId }) {
    await withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT host_user_id FROM auctions WHERE id = $1', [roomId]);
      if (!aucRes.rows[0]) throw new HttpError(404, 'Auction not found', 'NOT_FOUND');
      if (aucRes.rows[0].host_user_id !== userId) {
        throw new HttpError(403, 'Only the host can remove bots', 'FORBIDDEN');
      }
      await client.query(
        `DELETE FROM auction_participants WHERE auction_id = $1 AND id = $2 AND is_bot = TRUE`,
        [roomId, participantId]
      );
    });
    const fresh = await getAuctionSnapshot(roomId);
    emitRoom(roomId, 'room:updated', fresh);
    return fresh;
  }

  async function joinAuction({ roomId, user, teamId = null }) {
    const aucRes = await db.query('SELECT * FROM auctions WHERE id = $1 LIMIT 1', [roomId]);
    const auction = aucRes.rows[0];
    if (!auction) throw new HttpError(404, 'Auction room not found', 'NOT_FOUND');

    const bannedIds = Array.isArray(auction.settings?.bannedUserIds) ? auction.settings.bannedUserIds : [];
    if (bannedIds.includes(user.id)) {
      throw new HttpError(403, 'You have been kicked from this auction room and cannot rejoin.', 'BANNED');
    }

    const existing = await db.query(
      `SELECT id, is_banned FROM auction_participants WHERE auction_id = $1 AND user_id = $2 LIMIT 1`,
      [roomId, user.id]
    );
    if (existing.rows[0]?.is_banned) {
      throw new HttpError(403, 'You have been kicked from this auction room and cannot rejoin.', 'BANNED');
    }

    if (existing.rows[0]) {
      await db.query(
        `UPDATE auction_participants SET is_online = TRUE WHERE id = $1`,
        [existing.rows[0].id]
      );
      return getAuctionSnapshot(roomId);
    }

    if (teamId && auction.status === 'waiting') {
      return selectTeam({ roomId, user, teamId });
    }

    return getAuctionSnapshot(roomId);
  }

  async function kickParticipant({ roomId, userId, targetParticipantId = null, targetUserId = null }) {
    const kickResult = await withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
      const auction = aucRes.rows[0];
      if (!auction) throw new HttpError(404, 'Auction room not found', 'NOT_FOUND');
      if (auction.host_user_id !== userId) {
        throw new HttpError(403, 'Only the host can remove participants', 'FORBIDDEN');
      }

      const partRes = await client.query(
        `SELECT * FROM auction_participants WHERE auction_id = $1`,
        [roomId]
      );
      const target = partRes.rows.find(
        (p) =>
          (targetParticipantId && p.id === targetParticipantId) ||
          (targetUserId && (p.user_id === targetUserId || p.id === targetUserId))
      );
      if (!target) {
        throw new HttpError(404, 'Participant not found in room', 'NOT_FOUND');
      }
      if (target.is_host || target.user_id === userId) {
        throw new HttpError(400, 'Host cannot remove themselves from the room', 'CANNOT_KICK_HOST');
      }

      const prevSettings = auction.settings && typeof auction.settings === 'object' ? auction.settings : {};
      const bannedSet = new Set(Array.isArray(prevSettings.bannedUserIds) ? prevSettings.bannedUserIds : []);
      if (target.user_id && !target.is_bot) {
        bannedSet.add(target.user_id);
      }
      const nextSettings = {
        ...prevSettings,
        bannedUserIds: Array.from(bannedSet),
      };

      await client.query(`UPDATE auctions SET settings = $2::jsonb WHERE id = $1`, [
        roomId,
        JSON.stringify(nextSettings),
      ]);

      await client.query(`DELETE FROM auction_participants WHERE id = $1`, [target.id]);

      await client.query(
        `INSERT INTO auction_messages (id, auction_id, user_id, sender_name, message_type, body)
         VALUES ($1, $2, NULL, 'System', 'system', $3)`,
        [
          `msg_${crypto.randomUUID()}`,
          roomId,
          `${target.participant_name || target.team_id} was removed from the auction room by the host.`,
        ]
      );

      return target;
    });

    await recordAuditLog(db, {
      actorUserId: userId,
      action: 'auction.kick',
      targetType: 'auction',
      targetId: roomId,
      metadata: {
        kickedParticipantId: kickResult.id,
        kickedUserId: kickResult.user_id,
        teamId: kickResult.team_id,
      },
    });

    const fresh = await getAuctionSnapshot(roomId);
    emitRoom(roomId, 'participant:kicked', {
      participantId: kickResult.id,
      userId: kickResult.user_id,
      teamId: kickResult.team_id,
    });
    emitRoom(roomId, 'room:updated', fresh);
    return fresh;
  }

  async function updateAuctionSettings({ roomId, userId, isPublic, bidTimerSec, status }) {
    await withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
      const auction = aucRes.rows[0];
      if (!auction) throw new HttpError(404, 'Auction room not found', 'NOT_FOUND');
      if (auction.host_user_id !== userId) {
        throw new HttpError(403, 'Only the host can update auction settings', 'FORBIDDEN');
      }

      const prevSettings = auction.settings && typeof auction.settings === 'object' ? auction.settings : {};
      const nextPublic = typeof isPublic === 'boolean' ? isPublic : auction.is_public;
      const nextTimer =
        bidTimerSec !== undefined
          ? Math.max(5, Math.min(30, Number(bidTimerSec)))
          : auction.bid_timer_sec;
      const nextStatus =
        status === 'cancelled' && auction.status === 'waiting' ? 'cancelled' : auction.status;

      const nextSettings = {
        ...prevSettings,
        isPublic: nextPublic,
        bidTimer: nextTimer,
      };

      await client.query(
        `UPDATE auctions
         SET is_public = $2,
             bid_timer_sec = $3,
             status = $4,
             settings = $5::jsonb
         WHERE id = $1`,
        [roomId, nextPublic, nextTimer, nextStatus, JSON.stringify(nextSettings)]
      );
    });

    const fresh = await getAuctionSnapshot(roomId);
    emitRoom(roomId, 'room:updated', fresh);
    return fresh;
  }

  async function startAuction({ roomId, userId }) {
    const startInfo = await withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
      const auction = aucRes.rows[0];
      if (!auction) throw new HttpError(404, 'Auction room not found', 'NOT_FOUND');
      if (auction.host_user_id !== userId) {
        throw new HttpError(403, 'Only the host can start the auction', 'FORBIDDEN');
      }
      if (auction.status !== 'waiting') {
        throw new HttpError(409, 'Auction has already started', 'ALREADY_STARTED');
      }

      const partRes = await client.query(
        `SELECT * FROM auction_participants WHERE auction_id = $1`,
        [roomId]
      );
      if (partRes.rows.length < 2) {
        throw new HttpError(400, 'At least 2 franchises are required to start the auction.', 'MIN_TEAMS');
      }

      const order = generatePlayerOrder(auction.auction_type);
      const firstIdx = order[0] ?? 0;
      const firstPlayer = IPL_PLAYERS[firstIdx] || IPL_PLAYERS[0];
      const now = Date.now();
      const timerMs = (auction.bid_timer_sec || 10) * 1000;

      const liveState = {
        playerId: firstPlayer.id,
        currentPlayerIndex: 0,
        lotSeq: 1,
        bidSeq: 0,
        currentBid: 0,
        highBidderId: null,
        highBidderName: null,
        highBidderTeamId: null,
        highParticipantId: null,
        status: 'bidding',
        passVotes: {},
        timerStartedAt: now,
        timerEndsAt: now + timerMs,
        pausedRemainingMs: null,
      };

      await client.query(
        `UPDATE auctions
         SET status = 'active',
             player_order = $2::jsonb,
             current_player_index = 0,
             live_state = $3::jsonb,
             started_at = NOW()
         WHERE id = $1`,
        [roomId, JSON.stringify(order), JSON.stringify(liveState)]
      );

      await client.query(
        `INSERT INTO auction_messages (id, auction_id, user_id, sender_name, message_type, body)
         VALUES ($1, $2, NULL, 'Auctioneer', 'system', $3)`,
        [
          `msg_${crypto.randomUUID()}`,
          roomId,
          `🔨 Auction started! First up: ${firstPlayer.name} (Base ₹${Number(firstPlayer.basePrice || 0.2).toFixed(2)} Cr)`,
        ]
      );

      const humanIds = partRes.rows
        .map((p) => p.user_id)
        .filter((uid) => uid && uid !== userId);
      return { humanIds, firstPlayer };
    });

    const fresh = await getAuctionSnapshot(roomId);
    emitRoom(roomId, 'auction:started', fresh);
    notifyParticipants(
      startInfo.humanIds,
      `Auction #${roomId} Live!`,
      `Bidding is live — first player: ${startInfo.firstPlayer.name}.`,
      { roomId }
    ).catch(() => {});

    return fresh;
  }

  async function placeBid({ roomId, userId, participantIdOverride = null, amount = null, clientRequestId = null }) {
    const reqKey = clientRequestId || `req_${crypto.randomUUID()}`;

    const bidResult = await withRoomLock(roomId, () => withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
      const auction = aucRes.rows[0];
      if (!auction) throw new HttpError(404, 'Auction room not found', 'NOT_FOUND');

      // Re-check after acquiring FOR UPDATE lock so concurrent duplicate clientRequestIds serialize cleanly
      const dupCheck = await client.query(
        `SELECT * FROM bids WHERE auction_id = $1 AND client_request_id = $2 LIMIT 1`,
        [roomId, reqKey]
      );
      if (dupCheck.rows[0]) {
        return { duplicate: true, bid: dupCheck.rows[0] };
      }

      if (auction.status !== 'active') {
        throw new HttpError(409, 'Auction is not currently active', 'AUCTION_NOT_ACTIVE');
      }

      const live = auction.live_state;
      if (!live || live.status !== 'bidding') {
        throw new HttpError(409, 'Current lot is not open for bidding', 'LOT_CLOSED');
      }

      const now = Date.now();
      if (live.timerEndsAt && now > live.timerEndsAt + 350) {
        throw new HttpError(409, 'Lot countdown expired', 'LOT_EXPIRED');
      }

      const partRes = participantIdOverride
        ? await client.query(
            `SELECT * FROM auction_participants WHERE auction_id = $1 AND id = $2 FOR UPDATE`,
            [roomId, participantIdOverride]
          )
        : await client.query(
            `SELECT * FROM auction_participants WHERE auction_id = $1 AND user_id = $2 AND is_bot = FALSE FOR UPDATE`,
            [roomId, userId]
          );

      const participant = partRes.rows[0];
      if (!participant) {
        throw new HttpError(403, 'Select a franchise in this room before bidding', 'NO_FRANCHISE');
      }
      if (participant.is_banned) {
        throw new HttpError(403, 'Participant is banned from this room', 'BANNED');
      }

      const bidderActorId = participant.is_bot ? participant.id : participant.user_id;
      if (live.highBidderId && live.highBidderId === bidderActorId) {
        throw new HttpError(409, 'You already hold the highest bid', 'SELF_OUTBID');
      }

      const player = PLAYER_BY_ID.get(live.playerId);
      if (!player) throw new HttpError(404, 'Active player lot not found', 'PLAYER_NOT_FOUND');

      const soldRes = await client.query(
        `SELECT status FROM auction_results WHERE auction_id = $1 AND player_id = $2 AND status = 'sold' LIMIT 1`,
        [roomId, player.id]
      );
      if (soldRes.rows[0]) {
        throw new HttpError(409, 'Player has already been sold in this auction', 'ALREADY_SOLD');
      }

      const minNext =
        live.highBidderId && Number(live.currentBid) > 0
          ? getNextBidAmount(player, Number(live.currentBid))
          : r2(toFiniteNumber(player.basePrice, 0.2));

      const targetAmount = amount != null ? r2(Number(amount)) : minNext;
      if (!Number.isFinite(targetAmount) || targetAmount < minNext) {
        throw new HttpError(
          400,
          `Minimum valid bid is ₹${minNext.toFixed(2)} Cr`,
          'BID_TOO_LOW'
        );
      }

      const constraintErr = getSquadConstraintError({
        team: {
          squad: participant.squad || [],
          budgetRemaining: Number(participant.budget_remaining_cr),
        },
        player,
        nextBid: targetAmount,
        squadLimit: auction.max_squad,
        overseasLimit: auction.max_overseas,
        budget: Number(auction.budget_cr),
        playerIndex: IPL_PLAYERS,
      });
      if (constraintErr) {
        throw new HttpError(400, constraintErr, 'CONSTRAINT_VIOLATION');
      }

      const nextSeq = (live.bidSeq || 0) + 1;
      const timerMs = (auction.bid_timer_sec || 10) * 1000;
      const previousHighUid = live.highBidderId;

      const updatedLive = {
        ...live,
        currentBid: targetAmount,
        bidSeq: nextSeq,
        highBidderId: bidderActorId,
        highBidderName: participant.participant_name,
        highBidderTeamId: participant.team_id,
        highParticipantId: participant.id,
        passVotes: {},
        timerStartedAt: now,
        timerEndsAt: now + timerMs,
      };

      const bidId = `bid_${crypto.randomUUID()}`;
      await client.query(
        `INSERT INTO bids (
           id, auction_id, lot_index, player_id, participant_id, user_id, team_id, bid_amount_cr, bid_seq, client_request_id
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          bidId,
          roomId,
          live.currentPlayerIndex || 0,
          player.id,
          participant.id,
          participant.user_id || null,
          participant.team_id,
          targetAmount,
          nextSeq,
          reqKey,
        ]
      );

      await client.query(
        `UPDATE auctions SET live_state = $2::jsonb WHERE id = $1`,
        [roomId, JSON.stringify(updatedLive)]
      );

      return {
        duplicate: false,
        liveState: updatedLive,
        previousHighUid,
        player,
        participant,
        amount: targetAmount,
      };
    }));

    if (bidResult.duplicate) {
      const snap = await getAuctionSnapshot(roomId);
      return { duplicate: true, ...snap };
    }

    const fresh = await getAuctionSnapshot(roomId);
    emitRoom(roomId, 'bid:placed', fresh);

    if (
      bidResult.previousHighUid &&
      !String(bidResult.previousHighUid).startsWith('bot_') &&
      bidResult.previousHighUid !== bidResult.participant.user_id
    ) {
      notifyParticipants(
        [bidResult.previousHighUid],
        `Outbid on ${bidResult.player.name}!`,
        `${bidResult.participant.team_id} raised the bid to ₹${bidResult.amount.toFixed(2)} Cr.`,
        { roomId, playerId: bidResult.player.id }
      ).catch(() => {});
    }

    return fresh;
  }

  async function votePass({ roomId, userId }) {
    await withRoomLock(roomId, () => withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
      const auction = aucRes.rows[0];
      if (!auction || auction.status !== 'active' || auction.live_state?.status !== 'bidding') {
        throw new HttpError(409, 'No active lot to pass', 'INVALID_STATE');
      }

      const partRes = await client.query(
        `SELECT * FROM auction_participants WHERE auction_id = $1 AND is_bot = FALSE`,
        [roomId]
      );
      const me = partRes.rows.find((p) => p.user_id === userId);
      if (!me) throw new HttpError(403, 'Not a participant in this room', 'FORBIDDEN');
      if (auction.live_state.highBidderId === userId) {
        throw new HttpError(409, 'Current highest bidder cannot pass', 'HIGH_BIDDER_CANNOT_PASS');
      }

      const nextVotes = { ...(auction.live_state.passVotes || {}), [userId]: true };
      const eligibleHumans = partRes.rows.filter((p) => p.user_id !== auction.live_state.highBidderId);
      const allHumansPassed =
        eligibleHumans.length > 0 && eligibleHumans.every((p) => Boolean(nextVotes[p.user_id]));

      const now = Date.now();
      const updatedLive = {
        ...auction.live_state,
        passVotes: nextVotes,
        timerEndsAt: allHumansPassed
          ? Math.min(auction.live_state.timerEndsAt || now, now + 200)
          : auction.live_state.timerEndsAt,
      };

      await client.query(`UPDATE auctions SET live_state = $2::jsonb WHERE id = $1`, [
        roomId,
        JSON.stringify(updatedLive),
      ]);
    }));

    const fresh = await getAuctionSnapshot(roomId);
    emitRoom(roomId, 'lot:pass_voted', fresh);
    return fresh;
  }

  async function settleOrAdvanceLot(roomId, { forceSettle = false, forceAdvance = false } = {}) {
    const outcome = await withRoomLock(roomId, () => withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
      const auction = aucRes.rows[0];
      if (!auction || auction.status !== 'active' || !auction.live_state) return null;

      const live = auction.live_state;
      const now = Date.now();

      // Step A: Finalize active bidding lot when timer expired
      if (live.status === 'bidding' && (forceSettle || (live.timerEndsAt && now >= live.timerEndsAt))) {
        const player = PLAYER_BY_ID.get(live.playerId);
        const isSold = Boolean(live.highParticipantId && Number(live.currentBid) > 0 && player);

        if (isSold) {
          const partRes = await client.query(
            `SELECT * FROM auction_participants WHERE id = $1 FOR UPDATE`,
            [live.highParticipantId]
          );
          const winner = partRes.rows[0];
          if (winner) {
            const bidAmt = r2(Number(live.currentBid));
            const curSquad = Array.isArray(winner.squad) ? [...winner.squad] : [];
            const alreadyInSquad = curSquad.some((s) => (typeof s === 'string' ? s : s?.id) === player.id);

            if (!alreadyInSquad) {
              if (Number(winner.budget_remaining_cr) < bidAmt) {
                throw new HttpError(409, 'Winner purse balance is insufficient at settlement', 'INSUFFICIENT_PURSE');
              }
              const newRemaining = r2(Number(winner.budget_remaining_cr) - bidAmt);
              const newSpent = r2(Number(winner.spent_cr) + bidAmt);
              curSquad.push({
                id: player.id,
                name: player.name,
                role: player.role || 'All-Rounder',
                country: player.country || 'IND',
                bid: bidAmt,
                image: player.image,
              });
              const osCnt = countOverseas(curSquad, IPL_PLAYERS);

              await client.query(
                `UPDATE auction_participants
                 SET budget_remaining_cr = $2, spent_cr = $3, squad = $4::jsonb, squad_count = $5, overseas_count = $6
                 WHERE id = $1`,
                [winner.id, newRemaining, newSpent, JSON.stringify(curSquad), curSquad.length, osCnt]
              );

              await client.query(
                `INSERT INTO team_purse_transactions (
                   id, auction_id, participant_id, tx_type, amount_cr, balance_after_cr, reference_player_id, description
                 ) VALUES ($1, $2, $3, 'bid_debit', $4, $5, $6, $7)`,
                [
                  `ptx_${crypto.randomUUID()}`,
                  roomId,
                  winner.id,
                  -bidAmt,
                  newRemaining,
                  player.id,
                  `Signed ${player.name} for ₹${bidAmt.toFixed(2)} Cr`,
                ]
              );

              await client.query(
                `INSERT INTO auction_results (
                   id, auction_id, lot_index, player_id, winning_participant_id, winning_team_id, status, final_price_cr
                 ) VALUES ($1, $2, $3, $4, $5, $6, 'sold', $7)
                 ON CONFLICT (auction_id, player_id) DO NOTHING`,
                [
                  `res_${crypto.randomUUID()}`,
                  roomId,
                  live.currentPlayerIndex || 0,
                  player.id,
                  winner.id,
                  winner.team_id,
                  bidAmt,
                ]
              );

              await client.query(
                `INSERT INTO auction_messages (id, auction_id, sender_name, team_id, message_type, body)
                 VALUES ($1, $2, 'Auctioneer', $3, 'sold', $4)`,
                [
                  `msg_${crypto.randomUUID()}`,
                  roomId,
                  winner.team_id,
                  `🔨 SOLD! ${player.name} goes to ${winner.team_id} for ₹${bidAmt.toFixed(2)} Cr!`,
                ]
              );
            }
          }
        } else if (player) {
          await client.query(
            `INSERT INTO auction_results (
               id, auction_id, lot_index, player_id, winning_participant_id, winning_team_id, status, final_price_cr
             ) VALUES ($1, $2, $3, $4, NULL, NULL, 'unsold', 0)
             ON CONFLICT (auction_id, player_id) DO NOTHING`,
            [`res_${crypto.randomUUID()}`, roomId, live.currentPlayerIndex || 0, player.id]
          );

          await client.query(
            `INSERT INTO auction_messages (id, auction_id, sender_name, message_type, body)
             VALUES ($1, $2, 'Auctioneer', 'unsold', $3)`,
            [`msg_${crypto.randomUUID()}`, roomId, `Passed: ${player.name} went UNSOLD.`]
          );
        }

        const terminalLive = {
          ...live,
          status: isSold ? 'sold' : 'unsold',
          finalizedAt: now,
          advanceAt: now + 2400,
        };
        await client.query(`UPDATE auctions SET live_state = $2::jsonb WHERE id = $1`, [
          roomId,
          JSON.stringify(terminalLive),
        ]);
        return { event: isSold ? 'lot:sold' : 'lot:unsold' };
      }

      // Step B: Advance terminal lot to next player or complete auction
      if ((live.status === 'sold' || live.status === 'unsold') && (forceAdvance || (live.advanceAt && now >= live.advanceAt))) {
        const partRes = await client.query(
          `SELECT * FROM auction_participants WHERE auction_id = $1`,
          [roomId]
        );
        const teamsForCheck = partRes.rows.map((p) => ({ squad: p.squad || [] }));
        const playerOrder = Array.isArray(auction.player_order) ? auction.player_order : [];
        const nextIdx = getNextUnsoldPlayerIndex(playerOrder, live.playerId, teamsForCheck);

        if (nextIdx === undefined || nextIdx === null || nextIdx === -1) {
          const ratings = buildDepartmentRatings(partRes.rows);
          await client.query(
            `UPDATE auctions
             SET status = 'completed',
                 completed_at = NOW(),
                 ai_analysis = COALESCE(ai_analysis, $2::jsonb)
             WHERE id = $1`,
            [roomId, JSON.stringify({ departmentRatings: ratings, generatedAt: now })]
          );
          return { event: 'auction:completed' };
        }

        const nextPlayer = IPL_PLAYERS[nextIdx];
        const orderPos = playerOrder.indexOf(nextIdx);
        const timerMs = (auction.bid_timer_sec || 10) * 1000;
        const nextLive = {
          playerId: nextPlayer.id,
          currentPlayerIndex: orderPos >= 0 ? orderPos : (live.currentPlayerIndex || 0) + 1,
          lotSeq: (live.lotSeq || 1) + 1,
          bidSeq: 0,
          currentBid: 0,
          highBidderId: null,
          highBidderName: null,
          highBidderTeamId: null,
          highParticipantId: null,
          status: 'bidding',
          passVotes: {},
          timerStartedAt: now,
          timerEndsAt: now + timerMs,
          pausedRemainingMs: null,
        };

        await client.query(
          `UPDATE auctions SET current_player_index = $2, live_state = $3::jsonb WHERE id = $1`,
          [roomId, nextLive.currentPlayerIndex, JSON.stringify(nextLive)]
        );
        return { event: 'lot:advanced' };
      }

      return null;
    }));

    if (outcome) {
      const fresh = await getAuctionSnapshot(roomId);
      emitRoom(roomId, outcome.event, fresh);
      return fresh;
    }
    return null;
  }

  async function togglePause({ roomId, userId }) {
    await withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
      const auction = aucRes.rows[0];
      if (!auction) throw new HttpError(404, 'Auction room not found', 'NOT_FOUND');
      if (auction.host_user_id !== userId) {
        throw new HttpError(403, 'Only host can pause or resume auction', 'FORBIDDEN');
      }
      const now = Date.now();
      const live = auction.live_state || {};

      if (auction.status === 'active') {
        const rem = Math.max(1000, (live.timerEndsAt || now) - now);
        await client.query(
          `UPDATE auctions SET status = 'paused', live_state = $2::jsonb WHERE id = $1`,
          [roomId, JSON.stringify({ ...live, pausedRemainingMs: rem })]
        );
      } else if (auction.status === 'paused') {
        const rem = toFiniteNumber(live.pausedRemainingMs, (auction.bid_timer_sec || 10) * 1000);
        await client.query(
          `UPDATE auctions SET status = 'active', live_state = $2::jsonb WHERE id = $1`,
          [roomId, JSON.stringify({ ...live, timerStartedAt: now, timerEndsAt: now + rem, pausedRemainingMs: null })]
        );
      }
    });

    const fresh = await getAuctionSnapshot(roomId);
    emitRoom(roomId, 'auction:paused', fresh);
    return fresh;
  }

  async function endAuctionEarly({ roomId, userId }) {
    await withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
      const auction = aucRes.rows[0];
      if (!auction) throw new HttpError(404, 'Auction room not found', 'NOT_FOUND');
      if (auction.host_user_id !== userId) {
        throw new HttpError(403, 'Only host can end auction early', 'FORBIDDEN');
      }
      const partRes = await client.query(
        `SELECT * FROM auction_participants WHERE auction_id = $1`,
        [roomId]
      );
      const ratings = buildDepartmentRatings(partRes.rows);
      await client.query(
        `UPDATE auctions
         SET status = 'completed', completed_at = NOW(), ai_analysis = COALESCE(ai_analysis, $2::jsonb)
         WHERE id = $1`,
        [roomId, JSON.stringify({ departmentRatings: ratings, generatedAt: Date.now() })]
      );
    });

    const fresh = await getAuctionSnapshot(roomId);
    emitRoom(roomId, 'auction:completed', fresh);
    return fresh;
  }

  async function sendChatMessage({ roomId, user, text }) {
    const clean = String(text || '').trim().slice(0, 500);
    if (!clean) throw new HttpError(400, 'Message cannot be empty', 'EMPTY_MESSAGE');

    const aucRes = await db.query(`SELECT settings FROM auctions WHERE id = $1 LIMIT 1`, [roomId]);
    const bannedIds = Array.isArray(aucRes.rows[0]?.settings?.bannedUserIds)
      ? aucRes.rows[0].settings.bannedUserIds
      : [];
    if (bannedIds.includes(user.id)) {
      throw new HttpError(403, 'Banned participants cannot send messages', 'BANNED');
    }

    const partRes = await db.query(
      `SELECT team_id, is_banned FROM auction_participants WHERE auction_id = $1 AND user_id = $2 LIMIT 1`,
      [roomId, user.id]
    );
    if (partRes.rows[0]?.is_banned) {
      throw new HttpError(403, 'Banned participants cannot send messages', 'BANNED');
    }

    const msgId = `msg_${crypto.randomUUID()}`;
    await db.query(
      `INSERT INTO auction_messages (id, auction_id, user_id, sender_name, team_id, message_type, body)
       VALUES ($1, $2, $3, $4, $5, 'chat', $6)`,
      [msgId, roomId, user.id, user.displayName || 'Manager', partRes.rows[0]?.team_id || null, clean]
    );

    emitRoom(roomId, 'chat:message', {
      id: msgId,
      sender: user.displayName || 'Manager',
      senderId: user.id,
      teamId: partRes.rows[0]?.team_id || null,
      type: 'chat',
      text: clean,
      timestamp: Date.now(),
    });

    return { id: msgId };
  }

  async function persistSoloAuction({ user, payload }) {
    const auctionId = payload?.id || generateRoomCode();
    await withTransaction(db, async (client) => {
      await client.query(
        `INSERT INTO auctions (
           id, host_user_id, host_name, auction_type, status, is_public,
           budget_cr, max_squad, max_overseas, settings, completed_at
         ) VALUES ($1, $2, $3, $4, 'completed', FALSE, $5, $6, $7, $8::jsonb, NOW())
         ON CONFLICT (id) DO UPDATE SET status = 'completed', completed_at = NOW()`,
        [
          auctionId,
          user.id,
          user.displayName || payload.hostName || 'Manager',
          payload.auctionType || 'mega',
          toFiniteNumber(payload.settings?.budget, 120),
          toFiniteNumber(payload.squadLimit, 25),
          toFiniteNumber(payload.overseasLimit, 8),
          JSON.stringify(payload.settings || { server: 'local-sync' }),
        ]
      );

      for (const t of payload.teams || []) {
        if (!t.teamId) continue;
        const pId = `solo_${auctionId}_${t.teamId}`;
        const squad = Array.isArray(t.squad) ? t.squad : [];
        const isBot = Boolean(t.isBot || String(t.userId || '').startsWith('bot_'));
        await client.query(
          `INSERT INTO auction_participants (
             id, auction_id, user_id, team_id, participant_name, is_bot, is_host,
             budget_remaining_cr, spent_cr, squad, squad_count, overseas_count
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12)
           ON CONFLICT (auction_id, team_id) DO UPDATE SET
             budget_remaining_cr = EXCLUDED.budget_remaining_cr,
             spent_cr = EXCLUDED.spent_cr,
             squad = EXCLUDED.squad,
             squad_count = EXCLUDED.squad_count`,
          [
            pId,
            auctionId,
            isBot ? null : user.id,
            t.teamId,
            t.teamName || t.teamId,
            isBot,
            !isBot,
            toFiniteNumber(t.budgetRemaining, 0),
            toFiniteNumber(t.spent, 0),
            JSON.stringify(squad),
            squad.length,
            countOverseas(squad, IPL_PLAYERS),
          ]
        );
      }
    });
    return { auctionId };
  }

  /**
   * Periodic engine tick: settles expired timers, advances celebrated lots, and evaluates AI bot bids.
   */
  async function tickActiveAuctions() {
    const activeRes = await db.query(
      `SELECT id, live_state, max_squad, max_overseas, budget_cr FROM auctions WHERE status = 'active'`
    );
    const now = Date.now();

    for (const row of activeRes.rows) {
      const live = row.live_state;
      if (!live) continue;

      if (live.status === 'bidding' && live.timerEndsAt && now >= live.timerEndsAt) {
        await settleOrAdvanceLot(row.id).catch((e) =>
          logger?.warn('Tick settle failed', { roomId: row.id, error: e?.message })
        );
        continue;
      }

      if ((live.status === 'sold' || live.status === 'unsold') && live.advanceAt && now >= live.advanceAt) {
        await settleOrAdvanceLot(row.id).catch((e) =>
          logger?.warn('Tick advance failed', { roomId: row.id, error: e?.message })
        );
        continue;
      }

      // Evaluate AI bot bidder if lot is actively bidding with > 1.2s remaining
      if (live.status === 'bidding' && live.timerEndsAt && live.timerEndsAt - now > 1200) {
        const botsRes = await db.query(
          `SELECT * FROM auction_participants WHERE auction_id = $1 AND is_bot = TRUE`,
          [row.id]
        );
        if (botsRes.rows.length > 0) {
          const lotPlayer = PLAYER_BY_ID.get(live.playerId);
          if (!lotPlayer) continue;
          const candidates = botsRes.rows.filter((bot) => {
            if (live.highBidderId === bot.id) return false;
            const evalRes = evaluateBotBid({
              botTeam: {
                userId: bot.id,
                teamId: bot.team_id,
                budgetRemaining: Number(bot.budget_remaining_cr),
                squad: bot.squad || [],
              },
              player: lotPlayer,
              currentBid: Number(live.currentBid || 0),
              highBidderId: live.highBidderId || '',
              squadLimit: row.max_squad,
              overseasLimit: row.max_overseas,
              initialBudget: Number(row.budget_cr),
            });
            return Boolean(evalRes?.shouldBid);
          });

          if (candidates.length > 0) {
            const chosen = candidates[Math.floor(Math.random() * candidates.length)];
            await placeBid({
              roomId: row.id,
              userId: chosen.id,
              participantIdOverride: chosen.id,
            }).catch(() => {});
          }
        }
      }
    }
  }

  async function getAiRating({ roomId }) {
    const aucRes = await db.query(
      `SELECT id, ai_analysis FROM auctions WHERE id = $1 LIMIT 1`,
      [roomId]
    );
    const row = aucRes.rows[0];
    if (!row) throw new HttpError(404, 'Auction room not found', 'NOT_FOUND');
    const cached = row.ai_analysis && row.ai_analysis.winner ? row.ai_analysis : null;
    return { analysis: cached };
  }

  async function generateAiRating({ roomId, userId, force = false }) {
    const aucRes = await db.query(`SELECT * FROM auctions WHERE id = $1 LIMIT 1`, [roomId]);
    const auction = aucRes.rows[0];
    if (!auction) throw new HttpError(404, 'Auction room not found', 'NOT_FOUND');

    const existing = auction.ai_analysis && auction.ai_analysis.winner ? auction.ai_analysis : null;
    if (existing && !force) {
      return { analysis: existing, cooldown: 60, cached: true };
    }

    if (auction.host_user_id !== userId) {
      throw new HttpError(403, 'Only the room host can generate or refresh squad ratings', 'FORBIDDEN');
    }

    const partRes = await db.query(
      `SELECT * FROM auction_participants WHERE auction_id = $1 ORDER BY joined_at ASC`,
      [roomId]
    );

    const defaults = getModeDefaults(auction.auction_type);
    const minPlayers = auction.min_squad || defaults.minSquad || 5;
    const modeLabel = AUCTION_MODE_MAP[auction.auction_type]?.name || auction.auction_type || 'Mega Auction';
    const departmentRatings = buildDepartmentRatings(partRes.rows);

    const scoredTeams = [];
    const disqualifiedTeams = [];

    for (const p of partRes.rows) {
      const squad = Array.isArray(p.squad) ? p.squad : [];
      const playersWithInfo = squad.map((entry) => {
        const pid = typeof entry === 'string' ? entry : entry?.id;
        const info = PLAYER_BY_ID.get(pid) || {};
        return {
          id: pid,
          name: info.name || entry?.name || pid,
          role: info.role || entry?.role || 'Player',
          rating: Number(info.rating || entry?.rating || 75),
        };
      });

      if (playersWithInfo.length < minPlayers) {
        disqualifiedTeams.push({
          teamId: p.team_id,
          score: 0,
          grade: 'F',
          title: 'Disqualified',
          verdict: `Disqualified: Did not meet the minimum ${minPlayers} players required (${playersWithInfo.length}/${minPlayers} signed).`,
        });
        continue;
      }

      const avgRating =
        playersWithInfo.reduce((sum, pl) => sum + (pl.rating || 75), 0) /
        Math.max(1, playersWithInfo.length);
      const bowlers = playersWithInfo.filter((pl) => pl.role === 'Bowler').length;
      const allRounders = playersWithInfo.filter((pl) => pl.role === 'All-Rounder').length;
      const batsmen = playersWithInfo.filter((pl) => pl.role === 'Batsman' || pl.role === 'Batter').length;
      const keepers = playersWithInfo.filter((pl) => pl.role === 'Wicket-Keeper').length;

      let balanceBonus = 0;
      if (keepers >= 1) balanceBonus += 2;
      if (bowlers + allRounders >= 4) balanceBonus += 3;
      if (batsmen >= 3) balanceBonus += 2;

      const score = Math.min(98, Math.max(55, Math.round(avgRating * 0.95 + balanceBonus)));
      let grade = 'B';
      if (score >= 90) grade = 'A+';
      else if (score >= 82) grade = 'A';
      else if (score >= 75) grade = 'B+';
      else if (score >= 68) grade = 'B';
      else grade = 'C';

      let title = 'Balanced Contender';
      let verdict = `Solid squad depth with dependable balance for ${modeLabel}.`;
      if (bowlers >= 4 && bowlers > batsmen) {
        title = 'Bowling Powerhouse';
        verdict = 'Formidable bowling lineup with genuine wicket-takers and death-over specialists.';
      } else if (batsmen >= 4 && batsmen > bowlers) {
        title = 'Batting Heavyweights';
        verdict = 'Explosive batting depth capable of chasing or setting tournament-winning totals.';
      } else if (allRounders >= 3) {
        title = 'Dynamic All-Round XI';
        verdict = 'Outstanding tactical flexibility with multi-dimensional match-winners.';
      } else if (score >= 85) {
        title = 'Tournament Favorites';
        verdict = 'Complete roster balance with match-winners across powerplay, middle, and death phases.';
      }

      scoredTeams.push({
        teamId: p.team_id,
        score,
        grade,
        title,
        verdict,
        departmentBalance: departmentRatings[p.team_id] || null,
      });
    }

    scoredTeams.sort((a, b) => b.score - a.score);
    const best = scoredTeams[0] || null;
    const analysis = {
      winner: best
        ? {
            teamId: best.teamId,
            score: best.score,
            badge: 'Best Overall Squad',
            title: 'Tournament Champions',
            verdict: `${best.teamId} assembled the highest-rated squad for ${modeLabel}, combining star power with complete tactical balance.`,
          }
        : null,
      teams: [...scoredTeams, ...disqualifiedTeams],
      departmentRatings,
      generatedAt: Date.now(),
    };

    await db.query(`UPDATE auctions SET ai_analysis = $2::jsonb WHERE id = $1`, [
      roomId,
      JSON.stringify(analysis),
    ]);

    return { analysis, cooldown: 30 };
  }

  return {
    getAuctionSnapshot,
    createAuction,
    joinAuction,
    leaveAuction,
    selectTeam,
    fillBots,
    removeBot,
    kickParticipant,
    updateAuctionSettings,
    startAuction,
    placeBid,
    votePass,
    settleOrAdvanceLot,
    togglePause,
    endAuctionEarly,
    sendChatMessage,
    getAiRating,
    generateAiRating,
    persistSoloAuction,
    tickActiveAuctions,
  };
}
