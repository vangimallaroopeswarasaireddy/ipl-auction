import crypto from 'node:crypto';
import {
  AUCTION_MODE_MAP,
  IPL_PLAYERS,
  TEAMS,
  TEAM_THEME,
  assignAiBotsToTeams,
  calculateCustomTeamState,
  computeSquadDepartmentBalance,
  countOverseas,
  evaluateBotAction,
  generatePlayerOrder,
  getBotProfileByName,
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

export function createAuctionService({ db, config, logger, broadcaster, nowFn = () => Date.now() }) {
  const roomInactivityTimeoutMs = Math.max(1000, Number(config.roomInactivityTimeoutMs || 5 * 60 * 1000));
  const creatorOfflineCloseMs = Math.max(1000, Number(config.creatorOfflineCloseMs || 5 * 60 * 1000));
  const reconnectGraceMs = Math.max(
    0,
    Number(config.presenceReconnectGraceMs !== undefined ? config.presenceReconnectGraceMs : 4_000)
  );
  let lastLifecycleSweepAt = 0;

  const isRealPostgres = Boolean(db?.rawPool);
  const recentBidsCache = new Map(); // roomId -> mapped recentBid[] (max 20)
  const participantNamesCache = new Map(); // participantId -> participant_name
  const botStatesByRoom = new Map(); // roomId -> Map<botId, { zigzagPhase }>
  let statsCache = null;
  let statsCacheAt = 0;
  let statsInFlight = null;

  const invalidateStatsCache = () => {
    statsCache = null;
    statsCacheAt = 0;
  };

  const isWaitingExpiryDue = (auction, now) => {
    if (!auction || auction.status !== 'waiting') return false;
    const expMs = auction.expires_at ? new Date(auction.expires_at).getTime() : null;
    const hostExpMs = auction.host_expires_at ? new Date(auction.host_expires_at).getTime() : null;
    return Boolean((expMs && now >= expMs) || (hostExpMs && now >= hostExpMs));
  };

  const formatRecentBid = (b, bidderNameOverride = null, fallbackNow = nowFn()) => {
    const playerMeta = PLAYER_BY_ID.get(b.player_id);
    const resolvedBidder = bidderNameOverride || participantNamesCache.get(b.participant_id) || b.team_id;
    return {
      ...b,
      bidAmount: Number(b.bid_amount_cr),
      bidSeq: Number(b.bid_seq || 0),
      lotIndex: Number(b.lot_index || 0),
      playerId: b.player_id,
      playerName: playerMeta?.name || b.player_id,
      teamId: b.team_id,
      teamName: TEAM_THEME[b.team_id]?.fullName || b.team_id,
      bidderName: resolvedBidder,
      createdAt: b.created_at,
      timestamp: b.created_at ? new Date(b.created_at).getTime() : fallbackNow,
    };
  };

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
    if (type !== 'presence:updated') {
      invalidateStatsCache();
    }
    broadcaster?.broadcastToRoom(roomId, {
      type,
      roomId,
      serverTime: nowFn(),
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

  async function getAuctionSnapshot(roomId, { preloadedAuction = null } = {}) {
    let auction = preloadedAuction;
    if (!auction) {
      const aucRes = await db.query('SELECT * FROM auctions WHERE id = $1 LIMIT 1', [roomId]);
      auction = aucRes.rows[0];
    }
    if (!auction) return null;

    const queryAt = nowFn();
    const isWaitingRoom = auction.status === 'waiting';
    const [partRes, msgRes, bidsRes, resRes, connRes] = await Promise.all([
      db.query(
        `SELECT * FROM auction_participants WHERE auction_id = $1 ORDER BY joined_at ASC`,
        [roomId]
      ),
      db.query(
        `SELECT * FROM auction_messages
         WHERE auction_id = $1 AND message_type <> 'unsold'
         ORDER BY created_at DESC LIMIT 60`,
        [roomId]
      ),
      isWaitingRoom
        ? Promise.resolve({ rows: [] })
        : db.query(
            `SELECT * FROM bids WHERE auction_id = $1 ORDER BY lot_index DESC, bid_seq DESC LIMIT 20`,
            [roomId]
          ),
      isWaitingRoom
        ? Promise.resolve({ rows: [] })
        : db.query(
            `SELECT * FROM auction_results WHERE auction_id = $1 ORDER BY lot_index ASC`,
            [roomId]
          ),
      db.query(
        `SELECT user_id, COUNT(*)::int AS conn_count
         FROM room_connections
         WHERE auction_id = $1 AND expires_at > $2
         GROUP BY user_id`,
        [roomId, new Date(queryAt)]
      ),
    ]);

    const now = nowFn();
    const connCountByUser = new Map(connRes.rows.map((r) => [r.user_id, Number(r.conn_count || 0)]));
    const activeConnectionCount = connRes.rows.reduce((sum, r) => sum + Number(r.conn_count || 0), 0);
    const participantById = new Map(partRes.rows.map((p) => [p.id, p]));
    for (const p of partRes.rows) {
      if (p.id && p.participant_name) participantNamesCache.set(p.id, p.participant_name);
    }

    const mappedRecentBids = bidsRes.rows.map((b) =>
      formatRecentBid(b, participantById.get(b.participant_id)?.participant_name, now)
    );
    recentBidsCache.set(roomId, mappedRecentBids);

    return {
      serverTime: now,
      stateSeq: Number(auction.live_state?.stateSeq || 0),
      auction: {
        ...auction,
        created_by_user_id: auction.created_by_user_id || auction.host_user_id,
        connected_humans_count: connCountByUser.size,
        active_connections_count: activeConnectionCount,
      },
      participants: partRes.rows.map((p) => {
        const activeConns = p.is_bot ? 0 : (connCountByUser.get(p.user_id) || 0);
        const presenceStatus = p.is_bot
          ? 'online'
          : activeConns > 0
          ? 'online'
          : p.presence_status === 'reconnecting'
          ? 'reconnecting'
          : 'offline';
        const isOnline = p.is_bot ? true : activeConns > 0;
        const botProfile = p.is_bot ? getBotProfileByName(p.participant_name) : null;
        return {
          ...p,
          is_online: isOnline,
          presence_status: presenceStatus,
          active_connections: activeConns,
          budgetRemaining: Number(p.budget_remaining_cr),
          spent: Number(p.spent_cr),
          userId: p.user_id || p.id,
          teamId: p.team_id,
          teamName: p.participant_name,
          personalityKey: botProfile?.personalityKey || null,
          personalityLabel: botProfile?.personalityLabel || null,
          squad: Array.isArray(p.squad) ? p.squad : [],
        };
      }),
      messages: msgRes.rows
        .slice()
        .reverse()
        .map((m) => ({
          id: m.id,
          sender: m.sender_name,
          senderId: m.user_id,
          teamId: m.team_id,
          type: m.message_type,
          text: m.body,
          timestamp: new Date(m.created_at).getTime(),
        })),
      recentBids: mappedRecentBids,
      results: resRes.rows,
    };
  }

  const STAFF_READ_ROLES = ['super_admin', 'admin', 'moderator', 'analyst', 'support'];

  function hasStaffReadRole(user) {
    return Array.isArray(user?.roles) && user.roles.some((r) => STAFF_READ_ROLES.includes(r));
  }

  async function assertCanReadAuction(auction, user, { requireParticipantWhenStarted = true } = {}) {
    if (!auction) throw new HttpError(404, 'Auction room not found', 'NOT_FOUND');

    const bannedIds = Array.isArray(auction.settings?.bannedUserIds) ? auction.settings.bannedUserIds : [];
    if (user?.id && bannedIds.includes(user.id)) {
      throw new HttpError(403, 'You are banned from this auction room.', 'BANNED');
    }

    let participant = null;
    if (user?.id) {
      const pRes = await db.query(
        `SELECT id, is_banned FROM auction_participants
         WHERE auction_id = $1 AND user_id = $2 AND is_bot = FALSE
         LIMIT 1`,
        [auction.id, user.id]
      );
      participant = pRes.rows[0] || null;
      if (participant?.is_banned) {
        throw new HttpError(403, 'You are banned from this auction room.', 'BANNED');
      }
    }

    if (auction.is_public === false) {
      if (!user?.id) {
        throw new HttpError(401, 'Authentication required to access this private auction room.', 'AUTH_REQUIRED');
      }
      if (requireParticipantWhenStarted && auction.status !== 'waiting') {
        const isHostOrCreator =
          auction.host_user_id === user.id || auction.created_by_user_id === user.id;
        if (!isHostOrCreator && !participant && !hasStaffReadRole(user)) {
          throw new HttpError(
            403,
            'This is a private auction room. Only participants can access it.',
            'PRIVATE_ROOM'
          );
        }
      }
    }
  }

  async function getAuctionForRoute(roomId, { user = null, enforceAccess = false } = {}) {
    const now = nowFn();
    const aucRes = await db.query('SELECT * FROM auctions WHERE id = $1 LIMIT 1', [roomId]);
    const auction = aucRes.rows[0];
    if (!auction) return null;

    if (enforceAccess) {
      await assertCanReadAuction(auction, user);
    }

    if (isWaitingExpiryDue(auction, now)) {
      await expireWaitingRoomIfDue(roomId, now).catch(() => {});
      return getAuctionSnapshot(roomId);
    }

    const live = auction.live_state;
    const lotDue =
      auction.status === 'active' &&
      live &&
      ((live.status === 'bidding' && live.timerEndsAt && now >= live.timerEndsAt) ||
        ((live.status === 'sold' || live.status === 'unsold') &&
          live.celebrationEndsAt &&
          now >= live.celebrationEndsAt));
    if (lotDue) {
      const settled = await settleOrAdvanceLot(roomId).catch(() => null);
      if (settled) return settled;
      return getAuctionSnapshot(roomId);
    }

    return getAuctionSnapshot(roomId, { preloadedAuction: auction });
  }

  function ensureRoomWritable(auction) {
    if (!auction) {
      throw new HttpError(404, 'Auction room not found', 'NOT_FOUND');
    }
    if (auction.status === 'expired' || auction.status === 'offline') {
      throw new HttpError(
        410,
        'This auction room expired due to inactivity or creator offline timeout.',
        'ROOM_EXPIRED'
      );
    }
    if (auction.status === 'cancelled') {
      throw new HttpError(410, 'This auction room was closed by the host.', 'ROOM_CANCELLED');
    }
  }

  async function countActiveUserConnections(clientOrDb, roomId, now) {
    const res = await clientOrDb.query(
      `SELECT user_id, COUNT(*)::int AS cnt
       FROM room_connections
       WHERE auction_id = $1 AND expires_at > $2
       GROUP BY user_id`,
      [roomId, new Date(now)]
    );
    return new Map(res.rows.map((r) => [r.user_id, Number(r.cnt || 0)]));
  }

  function evaluateWaitingExpiration(auction, connMap, now) {
    if (!auction || auction.status !== 'waiting') {
      return { shouldExpire: false, reason: null, codeReason: null };
    }
    const creatorId = auction.created_by_user_id || auction.host_user_id;
    const creatorOnline = creatorId ? (connMap.get(creatorId) || 0) > 0 : false;
    const anyOnline = connMap.size > 0;
    const expiresAtMs = auction.expires_at ? new Date(auction.expires_at).getTime() : null;
    const hostExpiresAtMs = auction.host_expires_at ? new Date(auction.host_expires_at).getTime() : null;

    if (hostExpiresAtMs && now >= hostExpiresAtMs && !creatorOnline) {
      return {
        shouldExpire: true,
        codeReason: 'creator_offline',
        reason: 'Room closed automatically because the creator remained offline for 5 continuous minutes.',
      };
    }
    if (expiresAtMs && now >= expiresAtMs && !anyOnline) {
      return {
        shouldExpire: true,
        codeReason: 'inactivity',
        reason: 'Room expired automatically after 5 continuous minutes with no active participants.',
      };
    }
    return { shouldExpire: false, reason: null, codeReason: null };
  }

  async function expireWaitingRoomInTx(client, auction, reason, now) {
    const nowDate = new Date(now);
    const effectiveExpiresAt = auction.expires_at ? auction.expires_at : nowDate;
    await client.query(
      `UPDATE auctions
       SET status = 'expired',
           expired_at = $2,
           expires_at = $3
       WHERE id = $1 AND status = 'waiting'`,
      [auction.id, nowDate, effectiveExpiresAt]
    );
    await client.query(
      `UPDATE auction_participants
       SET is_online = FALSE, presence_status = 'offline', reconnect_deadline_at = NULL
       WHERE auction_id = $1 AND is_bot = FALSE`,
      [auction.id]
    );
    await client.query(`DELETE FROM room_connections WHERE auction_id = $1`, [auction.id]);
    await client.query(
      `INSERT INTO auction_messages (id, auction_id, user_id, sender_name, message_type, body)
       VALUES ($1, $2, NULL, 'System', 'system', $3)`,
      [`msg_${crypto.randomUUID()}`, auction.id, reason]
    );
  }

  async function expireWaitingRoomIfDue(roomId, now = nowFn()) {
    const outcome = await withRoomLock(roomId, () =>
      withTransaction(db, async (client) => {
        const aucRes = await client.query(
          `SELECT * FROM auctions WHERE id = $1 FOR UPDATE`,
          [roomId]
        );
        const auction = aucRes.rows[0];
        if (!auction || auction.status !== 'waiting') return null;

        const connMap = await countActiveUserConnections(client, roomId, now);
        const check = evaluateWaitingExpiration(auction, connMap, now);
        if (!check.shouldExpire) return null;

        await expireWaitingRoomInTx(client, auction, check.reason, now);
        return check;
      })
    );

    if (outcome?.shouldExpire) {
      await recordAuditLog(db, {
        actorUserId: null,
        action: 'auction.expire',
        targetType: 'auction',
        targetId: roomId,
        metadata: { codeReason: outcome.codeReason, reason: outcome.reason },
      }).catch(() => {});

      broadcaster?.closeRoomSockets?.(roomId, {
        status: 'expired',
        reason: outcome.codeReason,
        message: outcome.reason,
        auction: { id: roomId, status: 'expired', expiredAt: now },
      });
      broadcaster?.notifyGlobalActivity?.({ type: 'auction:expired', roomId });
      return true;
    }
    return false;
  }

  async function applyOfflineLifecycleForRoom(client, auction, offlineUserIds = [], now = nowFn()) {
    const nowDate = new Date(now);
    const offlineSet = new Set(offlineUserIds.filter(Boolean));
    const connMap = await countActiveUserConnections(client, auction.id, now);
    const partRes = await client.query(
      `SELECT * FROM auction_participants WHERE auction_id = $1 AND is_bot = FALSE FOR UPDATE`,
      [auction.id]
    );
    const humanParts = partRes.rows;
    const creatorId = auction.created_by_user_id || auction.host_user_id;

    const effectiveStateByUser = new Map();
    for (const p of humanParts) {
      const uid = p.user_id;
      const activeConns = connMap.get(uid) || 0;
      const deadlineMs = p.reconnect_deadline_at ? new Date(p.reconnect_deadline_at).getTime() : null;
      let nextStatus = 'offline';
      let nextOnline = false;
      let nextDeadline = null;

      if (activeConns > 0) {
        nextStatus = 'online';
        nextOnline = true;
      } else if (!offlineSet.has(uid) && p.presence_status === 'reconnecting' && deadlineMs && deadlineMs > now) {
        nextStatus = 'reconnecting';
        nextOnline = false;
        nextDeadline = p.reconnect_deadline_at;
      }

      effectiveStateByUser.set(uid, nextStatus);
      if (p.presence_status !== nextStatus || Boolean(p.is_online) !== nextOnline) {
        await client.query(
          `UPDATE auction_participants
           SET is_online = $2,
               presence_status = $3,
               reconnect_deadline_at = $4
           WHERE id = $1`,
          [p.id, nextOnline, nextStatus, nextDeadline]
        );
      }
    }

    const creatorState = creatorId
      ? effectiveStateByUser.get(creatorId) || ((connMap.get(creatorId) || 0) > 0 ? 'online' : 'offline')
      : 'online';

    const nextHostOfflineSince =
      creatorState === 'online'
        ? null
        : creatorState === 'offline'
        ? auction.host_offline_since || nowDate
        : auction.host_offline_since;
    const nextHostExpiresAt =
      creatorState === 'online'
        ? null
        : creatorState === 'offline'
        ? auction.host_expires_at || new Date(now + creatorOfflineCloseMs)
        : auction.host_expires_at;

    const anyConnectedOrReconnecting =
      connMap.size > 0 ||
      Array.from(effectiveStateByUser.values()).some((st) => st === 'online' || st === 'reconnecting');

    if (auction.status === 'waiting') {
      const nextExpiresAt = anyConnectedOrReconnecting
        ? connMap.size > 0
          ? null
          : auction.expires_at
        : auction.expires_at || new Date(now + roomInactivityTimeoutMs);

      await client.query(
        `UPDATE auctions
         SET expires_at = $2,
             host_offline_since = $3,
             host_expires_at = $4
         WHERE id = $1`,
        [auction.id, nextExpiresAt, nextHostOfflineSince, nextHostExpiresAt]
      );
      return { autoPaused: false };
    }

    if (auction.status === 'paused') {
      await client.query(
        `UPDATE auctions
         SET host_offline_since = $2,
             host_expires_at = $3
         WHERE id = $1`,
        [auction.id, nextHostOfflineSince, nextHostExpiresAt]
      );
      return { autoPaused: false };
    }

    if (auction.status === 'active') {
      const allHumansOffline =
        humanParts.length > 0 &&
        humanParts.every((p) => (effectiveStateByUser.get(p.user_id) || 'offline') === 'offline');

      const activeHostId = auction.host_user_id;
      const activeHostState = activeHostId
        ? effectiveStateByUser.get(activeHostId) || ((connMap.get(activeHostId) || 0) > 0 ? 'online' : 'offline')
        : 'offline';
      const creatorIsActiveHost = creatorId && activeHostId && creatorId === activeHostId;

      if (allHumansOffline || activeHostState === 'offline' || (creatorIsActiveHost && creatorState === 'offline')) {
        const live = auction.live_state || {};
        const rem = Math.max(1000, (live.timerEndsAt || now) - now);
        const pauseReason = allHumansOffline ? 'all_participants_offline' : 'creator_offline';
        const pausedLive = {
          ...live,
          stateSeq: (live.stateSeq || live.bidSeq || 0) + 1,
          status: 'paused',
          previousStatus: live.status && live.status !== 'paused' ? live.status : 'bidding',
          pausedAt: now,
          pausedRemainingMs: rem,
        };
        await client.query(
          `UPDATE auctions
           SET status = 'paused',
               paused_at = $2,
               pause_reason = $3,
               host_offline_since = $4,
               host_expires_at = $5,
               live_state = $6::jsonb
           WHERE id = $1`,
          [
            auction.id,
            nowDate,
            pauseReason,
            nextHostOfflineSince,
            nextHostExpiresAt,
            JSON.stringify(pausedLive),
          ]
        );
        const pauseMsg =
          pauseReason === 'all_participants_offline'
            ? '⏸️ Auction automatically paused because all human managers disconnected. Bids, purses, and squad state are preserved.'
            : '⏸️ Auction automatically paused because the room creator went offline. Reconnect to resume, or an online manager can claim acting host after 5 minutes.';
        await client.query(
          `INSERT INTO auction_messages (id, auction_id, user_id, sender_name, message_type, body)
           VALUES ($1, $2, NULL, 'System', 'system', $3)`,
          [`msg_${crypto.randomUUID()}`, auction.id, pauseMsg]
        );
        return { autoPaused: true, pauseReason };
      }

      await client.query(
        `UPDATE auctions
         SET host_offline_since = $2,
             host_expires_at = $3
         WHERE id = $1`,
        [auction.id, nextHostOfflineSince, nextHostExpiresAt]
      );
    }

    return { autoPaused: false };
  }

  async function handleUserConnected({ roomId, userId, now = nowFn() }) {
    const result = await withRoomLock(roomId, () =>
      withTransaction(db, async (client) => {
        const aucRes = await client.query(`SELECT * FROM auctions WHERE id = $1 FOR UPDATE`, [roomId]);
        const auction = aucRes.rows[0];
        if (!auction) return { rejected: true, status: 'not_found' };
        if (auction.status === 'expired' || auction.status === 'offline' || auction.status === 'cancelled') {
          await client.query(`DELETE FROM room_connections WHERE auction_id = $1 AND user_id = $2`, [roomId, userId]);
          return { rejected: true, status: auction.status };
        }

        const nowDate = new Date(now);
        const creatorId = auction.created_by_user_id || auction.host_user_id;

        if (auction.status === 'waiting') {
          const expiresAtMs = auction.expires_at ? new Date(auction.expires_at).getTime() : null;
          const hostExpiresAtMs = auction.host_expires_at ? new Date(auction.host_expires_at).getTime() : null;
          if ((expiresAtMs && now >= expiresAtMs) || (hostExpiresAtMs && now >= hostExpiresAtMs)) {
            const reason =
              hostExpiresAtMs && now >= hostExpiresAtMs
                ? 'Room closed automatically because the creator remained offline for 5 continuous minutes.'
                : 'Room expired automatically after 5 continuous minutes with no active participants.';
            await expireWaitingRoomInTx(client, auction, reason, now);
            return {
              rejected: true,
              status: 'expired',
              justExpired: true,
              codeReason: hostExpiresAtMs && now >= hostExpiresAtMs ? 'creator_offline' : 'inactivity',
              reason,
            };
          }
        }

        const partRes = await client.query(
          `SELECT id, presence_status FROM auction_participants
           WHERE auction_id = $1 AND user_id = $2 AND is_bot = FALSE`,
          [roomId, userId]
        );
        const wasOffline = partRes.rows[0] && partRes.rows[0].presence_status !== 'online';

        if (partRes.rows[0]) {
          await client.query(
            `UPDATE auction_participants
             SET is_online = TRUE,
                 presence_status = 'online',
                 last_seen_at = $3,
                 reconnect_deadline_at = NULL
             WHERE auction_id = $1 AND user_id = $2 AND is_bot = FALSE`,
            [roomId, userId, nowDate]
          );
        }

        const nextExpiresAt = auction.status === 'waiting' ? null : auction.expires_at;
        const nextHostOfflineSince = userId === creatorId ? null : auction.host_offline_since;
        const nextHostExpiresAt = userId === creatorId ? null : auction.host_expires_at;
        await client.query(
          `UPDATE auctions
           SET last_activity_at = $2,
               expires_at = $3,
               host_offline_since = $4,
               host_expires_at = $5
           WHERE id = $1`,
          [roomId, nowDate, nextExpiresAt, nextHostOfflineSince, nextHostExpiresAt]
        );

        if (
          wasOffline &&
          auction.status === 'paused' &&
          userId === auction.host_user_id &&
          (auction.pause_reason === 'creator_offline' || auction.pause_reason === 'all_participants_offline')
        ) {
          await client.query(
            `INSERT INTO auction_messages (id, auction_id, user_id, sender_name, message_type, body)
             VALUES ($1, $2, NULL, 'System', 'system', $3)`,
            [
              `msg_${crypto.randomUUID()}`,
              roomId,
              '✅ Host reconnected. Auction state is intact — host may resume when ready.',
            ]
          );
        }

        return { rejected: false };
      })
    );

    if (result?.justExpired) {
      broadcaster?.closeRoomSockets?.(roomId, {
        status: 'expired',
        reason: result.codeReason,
        message: result.reason,
        auction: { id: roomId, status: 'expired', expiredAt: now },
      });
      broadcaster?.notifyGlobalActivity?.({ type: 'auction:expired', roomId });
    }
    if (result?.rejected) return result;

    const fresh = await getAuctionSnapshot(roomId);
    emitRoom(roomId, 'presence:updated', fresh);
    return { rejected: false, snapshot: fresh };
  }

  async function handleUserDisconnected({
    roomId,
    userId,
    immediateOffline = false,
    reason = 'disconnect',
    now = nowFn(),
  }) {
    if (!roomId || !userId || reason === 'server_shutdown') return null;

    const outcome = await withRoomLock(roomId, () =>
      withTransaction(db, async (client) => {
        const aucRes = await client.query(`SELECT * FROM auctions WHERE id = $1 FOR UPDATE`, [roomId]);
        const auction = aucRes.rows[0];
        if (!auction || ['completed', 'expired', 'offline', 'cancelled'].includes(auction.status)) {
          return null;
        }

        const connMap = await countActiveUserConnections(client, roomId, now);
        const remainingConns = connMap.get(userId) || 0;
        const nowDate = new Date(now);

        if (remainingConns > 0) {
          await client.query(
            `UPDATE auction_participants
             SET is_online = TRUE,
                 presence_status = 'online',
                 last_seen_at = $3,
                 reconnect_deadline_at = NULL
             WHERE auction_id = $1 AND user_id = $2 AND is_bot = FALSE`,
            [roomId, userId, nowDate]
          );
          return { autoPaused: false, changed: true };
        }

        const goImmediateOffline = immediateOffline || reconnectGraceMs === 0;
        if (goImmediateOffline) {
          await client.query(
            `UPDATE auction_participants
             SET is_online = FALSE,
                 presence_status = 'offline',
                 last_seen_at = $3,
                 reconnect_deadline_at = NULL
             WHERE auction_id = $1 AND user_id = $2 AND is_bot = FALSE`,
            [roomId, userId, nowDate]
          );
          const lifecycle = await applyOfflineLifecycleForRoom(client, auction, [userId], now);
          return { ...lifecycle, changed: true };
        }

        const deadline = new Date(now + reconnectGraceMs);
        await client.query(
          `UPDATE auction_participants
           SET is_online = FALSE,
               presence_status = 'reconnecting',
               last_seen_at = $3,
               reconnect_deadline_at = $4
           WHERE auction_id = $1 AND user_id = $2 AND is_bot = FALSE`,
          [roomId, userId, nowDate, deadline]
        );
        return { autoPaused: false, changed: true };
      })
    );

    if (!outcome) return null;
    const fresh = await getAuctionSnapshot(roomId);
    emitRoom(roomId, 'presence:updated', fresh);
    if (outcome.autoPaused) {
      emitRoom(roomId, 'auction:paused', fresh);
    }
    return fresh;
  }

  async function claimHostAfterCreatorOffline({ roomId, userId }) {
    const now = nowFn();
    const nowDate = new Date(now);

    const claimMeta = await withRoomLock(roomId, () =>
      withTransaction(db, async (client) => {
        const aucRes = await client.query(`SELECT * FROM auctions WHERE id = $1 FOR UPDATE`, [roomId]);
        const auction = aucRes.rows[0];
        ensureRoomWritable(auction);

        if (auction.status !== 'active' && auction.status !== 'paused') {
          throw new HttpError(409, 'Acting host recovery is only available during active or paused auctions', 'INVALID_STATE');
        }
        if (auction.host_user_id === userId) {
          return { alreadyHost: true };
        }

        const partRes = await client.query(
          `SELECT * FROM auction_participants
           WHERE auction_id = $1 AND user_id = $2 AND is_bot = FALSE AND is_banned = FALSE`,
          [roomId, userId]
        );
        const me = partRes.rows[0];
        if (!me) {
          throw new HttpError(403, 'Only participating managers can claim acting host', 'FORBIDDEN');
        }

        const connMap = await countActiveUserConnections(client, roomId, now);
        if ((connMap.get(userId) || 0) === 0) {
          throw new HttpError(409, 'Connect to the live room before claiming acting host', 'NOT_CONNECTED');
        }
        if ((connMap.get(auction.host_user_id) || 0) > 0) {
          throw new HttpError(409, 'Current host is online — acting host transfer is not allowed', 'HOST_ONLINE');
        }

        const hostExpiresAtMs = auction.host_expires_at ? new Date(auction.host_expires_at).getTime() : null;
        if (!hostExpiresAtMs || now < hostExpiresAtMs) {
          const waitSec = hostExpiresAtMs ? Math.max(1, Math.ceil((hostExpiresAtMs - now) / 1000)) : Math.ceil(creatorOfflineCloseMs / 1000);
          throw new HttpError(
            409,
            `Host recovery unlocks after 5 minutes of creator inactivity (${waitSec}s remaining).`,
            'HOST_RECOVERY_WAIT'
          );
        }

        await client.query(
          `UPDATE auctions
           SET host_user_id = $2,
               host_name = $3,
               last_activity_at = $4,
               host_offline_since = NULL,
               host_expires_at = NULL
           WHERE id = $1`,
          [roomId, userId, me.participant_name || me.team_id, nowDate]
        );
        await client.query(
          `UPDATE auction_participants
           SET is_host = (user_id = $2)
           WHERE auction_id = $1 AND is_bot = FALSE`,
          [roomId, userId]
        );
        await client.query(
          `INSERT INTO auction_messages (id, auction_id, user_id, sender_name, message_type, body)
           VALUES ($1, $2, NULL, 'System', 'system', $3)`,
          [
            `msg_${crypto.randomUUID()}`,
            roomId,
            `🛡️ ${me.participant_name || me.team_id} became acting host after the original creator remained offline for 5 minutes.`,
          ]
        );

        return { alreadyHost: false, newHostName: me.participant_name || me.team_id };
      })
    );

    if (!claimMeta?.alreadyHost) {
      await recordAuditLog(db, {
        actorUserId: userId,
        action: 'auction.host_claim',
        targetType: 'auction',
        targetId: roomId,
        metadata: { newHostName: claimMeta?.newHostName },
      }).catch(() => {});
    }

    const fresh = await getAuctionSnapshot(roomId);
    emitRoom(roomId, 'room:updated', fresh);
    return fresh;
  }

  async function sweepRoomLifecycles() {
    const now = nowFn();
    const nowDate = new Date(now);
    const affectedByRoom = new Map();
    const addAffected = (roomId, uid) => {
      if (!roomId) return;
      if (!affectedByRoom.has(roomId)) affectedByRoom.set(roomId, new Set());
      if (uid) affectedByRoom.get(roomId).add(uid);
    };

    // 1. Delete expired WebSocket leases (e.g. crashed server / dead tabs)
    const expiredConns = await db.query(
      `SELECT DISTINCT auction_id, user_id FROM room_connections WHERE expires_at <= $1`,
      [nowDate]
    );
    if (expiredConns.rows.length > 0) {
      await db.query(`DELETE FROM room_connections WHERE expires_at <= $1`, [nowDate]);
      for (const r of expiredConns.rows) {
        addAffected(r.auction_id, r.user_id);
      }
    }

    // 2. Find reconnecting participants past grace deadline or stale 'online' participants with 0 leases
    const [graceRes, onlineRes, liveConnsRes] = await Promise.all([
      db.query(
        `SELECT auction_id, user_id
         FROM auction_participants
         WHERE is_bot = FALSE
           AND presence_status = 'reconnecting'
           AND reconnect_deadline_at IS NOT NULL
           AND reconnect_deadline_at <= $1`,
        [nowDate]
      ),
      db.query(
        `SELECT ap.auction_id, ap.user_id
         FROM auction_participants ap
         JOIN auctions a ON a.id = ap.auction_id
         WHERE ap.is_bot = FALSE
           AND ap.presence_status = 'online'
           AND a.status IN ('waiting', 'active', 'paused')`
      ),
      db.query(`SELECT DISTINCT auction_id, user_id FROM room_connections WHERE expires_at > $1`, [nowDate]),
    ]);

    const activePairSet = new Set(liveConnsRes.rows.map((r) => `${r.auction_id}:${r.user_id}`));
    const expiredLeasePairSet = new Set(expiredConns.rows.map((r) => `${r.auction_id}:${r.user_id}`));
    for (const r of graceRes.rows) {
      if (!activePairSet.has(`${r.auction_id}:${r.user_id}`)) {
        addAffected(r.auction_id, r.user_id);
      }
    }
    const graceMovedRooms = new Set();
    for (const r of onlineRes.rows) {
      const pairKey = `${r.auction_id}:${r.user_id}`;
      if (activePairSet.has(pairKey)) continue;
      if (expiredLeasePairSet.has(pairKey) || reconnectGraceMs === 0) {
        addAffected(r.auction_id, r.user_id);
      } else {
        await db.query(
          `UPDATE auction_participants
           SET is_online = FALSE, presence_status = 'reconnecting', reconnect_deadline_at = $3
           WHERE auction_id = $1 AND user_id = $2 AND is_bot = FALSE AND presence_status = 'online'`,
          [r.auction_id, r.user_id, new Date(now + reconnectGraceMs)]
        );
        graceMovedRooms.add(r.auction_id);
      }
    }
    for (const rId of graceMovedRooms) {
      if (!affectedByRoom.has(rId)) {
        const fresh = await getAuctionSnapshot(rId);
        if (fresh) emitRoom(rId, 'presence:updated', fresh);
      }
    }

    for (const [roomId, userSet] of affectedByRoom.entries()) {
      const lifecycleOut = await withRoomLock(roomId, () =>
        withTransaction(db, async (client) => {
          const aucRes = await client.query(
            `SELECT * FROM auctions WHERE id = $1 FOR UPDATE`,
            [roomId]
          );
          const auction = aucRes.rows[0];
          if (!auction || !['waiting', 'active', 'paused'].includes(auction.status)) return null;
          return applyOfflineLifecycleForRoom(client, auction, Array.from(userSet), now);
        })
      ).catch((err) => {
        logger?.warn('Lifecycle room update failed', { roomId, error: err?.message });
        return null;
      });

      if (lifecycleOut) {
        const fresh = await getAuctionSnapshot(roomId);
        emitRoom(roomId, 'presence:updated', fresh);
        if (lifecycleOut.autoPaused) {
          emitRoom(roomId, 'auction:paused', fresh);
        }
      }
    }

    // 3. Expire WAITING rooms past 5-minute empty-room or creator-offline deadlines
    const candidateRes = await db.query(
      `SELECT id FROM auctions
       WHERE status = 'waiting'
         AND (
           (expires_at IS NOT NULL AND expires_at <= $1)
           OR (host_expires_at IS NOT NULL AND host_expires_at <= $1)
         )`,
      [nowDate]
    );

    for (const row of candidateRes.rows) {
      const expireRes = await withRoomLock(row.id, () =>
        withTransaction(db, async (client) => {
          const aucRes = await client.query(
            `SELECT * FROM auctions WHERE id = $1 AND status = 'waiting' FOR UPDATE`,
            [row.id]
          );
          const auction = aucRes.rows[0];
          if (!auction) return null;

          const connMap = await countActiveUserConnections(client, row.id, now);
          const check = evaluateWaitingExpiration(auction, connMap, now);
          if (!check.shouldExpire) {
            const creatorId = auction.created_by_user_id || auction.host_user_id;
            const creatorOnline = creatorId ? (connMap.get(creatorId) || 0) > 0 : false;
            await client.query(
              `UPDATE auctions
               SET expires_at = $2,
                   host_offline_since = $3,
                   host_expires_at = $4
               WHERE id = $1`,
              [
                row.id,
                connMap.size > 0 ? null : auction.expires_at,
                creatorOnline ? null : auction.host_offline_since,
                creatorOnline ? null : auction.host_expires_at,
              ]
            );
            return { expired: false };
          }

          await expireWaitingRoomInTx(client, auction, check.reason, now);
          return { expired: true, codeReason: check.codeReason, reason: check.reason };
        })
      ).catch((err) => {
        logger?.warn('Waiting room expire sweep failed', { roomId: row.id, error: err?.message });
        return null;
      });

      if (expireRes?.expired) {
        await recordAuditLog(db, {
          actorUserId: null,
          action: 'auction.expire',
          targetType: 'auction',
          targetId: row.id,
          metadata: { codeReason: expireRes.codeReason, reason: expireRes.reason },
        }).catch(() => {});

        broadcaster?.closeRoomSockets?.(row.id, {
          status: 'expired',
          reason: expireRes.codeReason,
          message: expireRes.reason,
          auction: { id: row.id, status: 'expired', expiredAt: now },
        });
        broadcaster?.notifyGlobalActivity?.({ type: 'auction:expired', roomId: row.id });
      }
    }
  }

  async function reconcileOnStartup() {
    const now = nowFn();
    const nowDate = new Date(now);
    const activeConnsRes = await db.query(
      `SELECT DISTINCT auction_id, user_id FROM room_connections WHERE expires_at > $1`,
      [nowDate]
    );
    const activeSet = new Set(activeConnsRes.rows.map((r) => `${r.auction_id}:${r.user_id}`));
    const staleOnlineRes = await db.query(
      `SELECT ap.id, ap.auction_id, ap.user_id
       FROM auction_participants ap
       JOIN auctions a ON a.id = ap.auction_id
       WHERE ap.is_bot = FALSE
         AND ap.presence_status = 'online'
         AND a.status IN ('waiting', 'active', 'paused')`
    );

    if (reconnectGraceMs > 0) {
      const deadline = new Date(now + reconnectGraceMs);
      for (const p of staleOnlineRes.rows) {
        if (!activeSet.has(`${p.auction_id}:${p.user_id}`)) {
          await db.query(
            `UPDATE auction_participants
             SET is_online = FALSE, presence_status = 'reconnecting', reconnect_deadline_at = $2
             WHERE id = $1`,
            [p.id, deadline]
          );
        }
      }
    }

    await sweepRoomLifecycles();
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

    const now = nowFn();
    const nowDate = new Date(now);
    const initialExpiryDate = new Date(now + roomInactivityTimeoutMs);
    const initialHostExpiryDate = new Date(now + creatorOfflineCloseMs);

    const { roomId, createdAuction, createdParticipant } = await withTransaction(db, async (client) => {
      let allocatedRoomId = null;
      let insertedRow = null;
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = generateRoomCode();
        const insRes = await client.query(
          `INSERT INTO auctions (
             id, host_user_id, created_by_user_id, host_name, auction_type, status, is_public,
             budget_cr, min_squad, max_squad, max_overseas, bid_timer_sec, settings,
             last_activity_at, expires_at, host_offline_since, host_expires_at
           ) VALUES ($1, $2, $2, $3, $4, 'waiting', $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, $12, $14)
           ON CONFLICT (id) DO NOTHING
           RETURNING *`,
          [
            candidate,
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
            nowDate,
            initialExpiryDate,
            initialHostExpiryDate,
          ]
        );
        if (insRes.rows[0]) {
          allocatedRoomId = candidate;
          insertedRow = insRes.rows[0];
          break;
        }
      }
      if (!allocatedRoomId) {
        throw new HttpError(500, 'Could not allocate unique room code', 'CODE_ALLOC_FAILED');
      }

      const participantId = `part_${allocatedRoomId}_${chosenTeam.id}`;

      const partRes = await client.query(
        `INSERT INTO auction_participants (
           id, auction_id, user_id, team_id, participant_name, is_bot, is_host, is_online, presence_status,
           budget_remaining_cr, spent_cr, squad, squad_count, overseas_count
         ) VALUES ($1, $2, $3, $4, $5, FALSE, TRUE, FALSE, 'offline', $6, $7, $8::jsonb, $9, $10)
         RETURNING *`,
        [
          participantId,
          allocatedRoomId,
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

      if (spent > 0) {
        await client.query(
          `INSERT INTO team_purse_transactions (
             id, auction_id, participant_id, tx_type, amount_cr, balance_after_cr, description
           ) VALUES
             ($1, $2, $3, 'initial', $4, $5, $6),
             ($7, $2, $3, 'retention_deduction', $8, $5, $9)`,
          [
            `ptx_${crypto.randomUUID()}`,
            allocatedRoomId,
            participantId,
            budgetRemaining,
            budgetRemaining,
            `Initial franchise allocation (${defaults.auctionType})`,
            `ptx_${crypto.randomUUID()}`,
            -spent,
            `IPL 2027 core retentions deduction (${retainedSquad.length} players)`,
          ]
        );
      } else {
        await client.query(
          `INSERT INTO team_purse_transactions (
             id, auction_id, participant_id, tx_type, amount_cr, balance_after_cr, description
           ) VALUES ($1, $2, $3, 'initial', $4, $5, $6)`,
          [
            `ptx_${crypto.randomUUID()}`,
            allocatedRoomId,
            participantId,
            budgetRemaining,
            budgetRemaining,
            `Initial franchise allocation (${defaults.auctionType})`,
          ]
        );
      }

      return {
        roomId: allocatedRoomId,
        createdAuction: insertedRow,
        createdParticipant: partRes.rows[0],
      };
    });

    invalidateStatsCache();
    recordAuditLog(db, {
      actorUserId: user.id,
      action: 'auction.create',
      targetType: 'auction',
      targetId: roomId,
      metadata: { auctionType: defaults.auctionType, teamId: chosenTeam.id },
    }).catch(() => {});

    broadcaster?.notifyGlobalActivity?.({ type: 'auction:created', roomId });
    if (createdParticipant?.id && createdParticipant?.participant_name) {
      participantNamesCache.set(createdParticipant.id, createdParticipant.participant_name);
    }
    recentBidsCache.set(roomId, []);

    return {
      serverTime: nowFn(),
      stateSeq: Number(createdAuction.live_state?.stateSeq || 0),
      auction: {
        ...createdAuction,
        created_by_user_id: createdAuction.created_by_user_id || createdAuction.host_user_id,
        connected_humans_count: 0,
        active_connections_count: 0,
      },
      participants: [
        {
          ...createdParticipant,
          is_online: false,
          presence_status: 'offline',
          active_connections: 0,
          budgetRemaining: Number(createdParticipant.budget_remaining_cr),
          spent: Number(createdParticipant.spent_cr),
          userId: createdParticipant.user_id || createdParticipant.id,
          teamId: createdParticipant.team_id,
          teamName: createdParticipant.participant_name,
          personalityKey: null,
          personalityLabel: null,
          squad: Array.isArray(createdParticipant.squad) ? createdParticipant.squad : [],
        },
      ],
      messages: [],
      recentBids: [],
      results: [],
    };
  }

  async function leaveAuction({ roomId, userId }) {
    const now = nowFn();
    if (await expireWaitingRoomIfDue(roomId, now)) {
      throw new HttpError(410, 'This auction room expired due to inactivity.', 'ROOM_EXPIRED');
    }

    await withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
      const auction = aucRes.rows[0];
      ensureRoomWritable(auction);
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
      await client.query(
        `DELETE FROM room_connections WHERE auction_id = $1 AND user_id = $2`,
        [roomId, userId]
      );
      await client.query(
        `UPDATE auctions SET last_activity_at = $2 WHERE id = $1`,
        [roomId, new Date(now)]
      );
      await applyOfflineLifecycleForRoom(client, auction, [userId], now);
    });
    const fresh = await getAuctionSnapshot(roomId);
    emitRoom(roomId, 'room:updated', fresh);
    return fresh;
  }

  async function selectTeam({ roomId, user, teamId, allowLiveClaim = false }) {
    const teamObj = TEAMS.find((t) => t.id === teamId);
    if (!teamObj) throw new HttpError(400, 'Invalid team code', 'INVALID_TEAM');

    const now = nowFn();

    const txOut = await withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
      const auction = aucRes.rows[0];
      ensureRoomWritable(auction);

      if (isWaitingExpiryDue(auction, now)) {
        const connMap = await countActiveUserConnections(client, roomId, now);
        const check = evaluateWaitingExpiration(auction, connMap, now);
        if (check.shouldExpire) {
          await expireWaitingRoomInTx(client, auction, check.reason, now);
          return { expired: true, check };
        }
      }

      const bannedIds = Array.isArray(auction.settings?.bannedUserIds) ? auction.settings.bannedUserIds : [];
      if (bannedIds.includes(user.id)) {
        throw new HttpError(403, 'You were removed from this auction room', 'BANNED');
      }

      const partsRes = await client.query(
        `SELECT id, user_id, team_id, is_bot, is_banned
         FROM auction_participants
         WHERE auction_id = $1`,
        [roomId]
      );
      if (partsRes.rows.some((p) => p.user_id === user.id && p.is_banned)) {
        throw new HttpError(403, 'You were removed from this auction room', 'BANNED');
      }

      if (auction.status !== 'waiting') {
        const existingMine = partsRes.rows.some((p) => p.user_id === user.id && !p.is_bot);
        const canClaimVacancy =
          allowLiveClaim &&
          (auction.status === 'active' || auction.status === 'paused') &&
          !existingMine;
        if (!canClaimVacancy) {
          throw new HttpError(409, 'Teams can only be changed while waiting in lobby', 'AUCTION_STARTED');
        }
      }

      const taken = partsRes.rows.find((p) => p.team_id === teamId);
      if (taken && taken.user_id !== user.id) {
        throw new HttpError(409, `Franchise ${teamId} is already claimed.`, 'TEAM_TAKEN');
      }

      // Remove user's previous non-bot franchise in this room before claiming the new one
      await client.query(
        `DELETE FROM auction_participants WHERE auction_id = $1 AND user_id = $2 AND is_bot = FALSE`,
        [roomId, user.id]
      );

      const connMap = await countActiveUserConnections(client, roomId, now);
      const isOnline = (connMap.get(user.id) || 0) > 0;
      const presenceStatus = isOnline ? 'online' : 'offline';
      const nowDate = new Date(now);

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
           is_online, presence_status, last_seen_at,
           budget_remaining_cr, spent_cr, squad, squad_count, overseas_count
         ) VALUES ($1, $2, $3, $4, $5, FALSE, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, $14)`,
        [
          participantId,
          roomId,
          user.id,
          teamObj.id,
          user.displayName || teamObj.name,
          isHost,
          isOnline,
          presenceStatus,
          isOnline ? nowDate : null,
          budgetRemaining,
          spent,
          JSON.stringify(retainedSquad),
          retainedSquad.length,
          countOverseas(retainedSquad, IPL_PLAYERS),
        ]
      );

      const updAucRes = await client.query(
        `UPDATE auctions SET last_activity_at = $2 WHERE id = $1 RETURNING *`,
        [roomId, nowDate]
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

      return { expired: false, updatedAuction: updAucRes.rows[0] };
    });

    if (txOut?.expired) {
      invalidateStatsCache();
      recordAuditLog(db, {
        actorUserId: null,
        action: 'auction.expire',
        targetType: 'auction',
        targetId: roomId,
        metadata: { codeReason: txOut.check.codeReason, reason: txOut.check.reason },
      }).catch(() => {});
      broadcaster?.closeRoomSockets?.(roomId, {
        status: 'expired',
        reason: txOut.check.codeReason,
        message: txOut.check.reason,
        auction: { id: roomId, status: 'expired', expiredAt: now },
      });
      broadcaster?.notifyGlobalActivity?.({ type: 'auction:expired', roomId });
      throw new HttpError(410, 'This auction room expired due to inactivity.', 'ROOM_EXPIRED');
    }

    if (txOut?.updatedAuction) {
      const fresh = await getAuctionSnapshot(roomId, { preloadedAuction: txOut.updatedAuction });
      emitRoom(roomId, 'room:updated', fresh);
      return fresh;
    }
    return null;
  }

  async function fillBots({ roomId, userId }) {
    const now = nowFn();
    const txOut = await withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
      const auction = aucRes.rows[0];
      ensureRoomWritable(auction);

      if (isWaitingExpiryDue(auction, now)) {
        const connMap = await countActiveUserConnections(client, roomId, now);
        const check = evaluateWaitingExpiration(auction, connMap, now);
        if (check.shouldExpire) {
          await expireWaitingRoomInTx(client, auction, check.reason, now);
          return { expired: true, check };
        }
      }

      if (auction.host_user_id !== userId) {
        throw new HttpError(403, 'Only the host can add AI bots', 'FORBIDDEN');
      }
      if (auction.status !== 'waiting') {
        throw new HttpError(409, 'AI bots can only be added while the room is in the waiting lobby.', 'INVALID_STATE');
      }

      const existing = await client.query(
        `SELECT id, team_id, participant_name, is_bot FROM auction_participants WHERE auction_id = $1`,
        [roomId]
      );
      const claimedSet = new Set(existing.rows.map((r) => r.team_id));
      const unclaimed = TEAMS.filter((t) => !claimedSet.has(t.id));

      if (unclaimed.length > 0) {
        const assignments = assignAiBotsToTeams(unclaimed, existing.rows);
        const valueClauses = [];
        const params = [];
        let idx = 1;
        for (const { team: t, botName } of assignments) {
          const isMini = auction.auction_type === 'mini';
          const customState = isMini ? calculateCustomTeamState(t.id) : null;
          const budgetRemaining = customState ? customState.remainingPurse : Number(auction.budget_cr);
          const spent = customState ? customState.totalSpent : 0;
          const retainedSquad = customState ? customState.retainedSquad : [];
          const botPartId = `bot_${roomId}_${t.id}`;
          valueClauses.push(
            `($${idx}, $${idx + 1}, NULL, $${idx + 2}, $${idx + 3}, TRUE, FALSE, TRUE, 'online', $${idx + 4}, $${idx + 5}, $${idx + 6}::jsonb, $${idx + 7}, $${idx + 8})`
          );
          params.push(
            botPartId,
            roomId,
            t.id,
            botName || t.botName || `${t.id} Bot`,
            budgetRemaining,
            spent,
            JSON.stringify(retainedSquad),
            retainedSquad.length,
            countOverseas(retainedSquad, IPL_PLAYERS)
          );
          idx += 9;
        }
        await client.query(
          `INSERT INTO auction_participants (
             id, auction_id, user_id, team_id, participant_name, is_bot, is_host,
             is_online, presence_status,
             budget_remaining_cr, spent_cr, squad, squad_count, overseas_count
           ) VALUES ${valueClauses.join(', ')}
           ON CONFLICT (auction_id, team_id) DO NOTHING`,
          params
        );
      }

      const updAucRes = await client.query(
        `UPDATE auctions SET last_activity_at = $2 WHERE id = $1 RETURNING *`,
        [roomId, new Date(now)]
      );
      return { expired: false, updatedAuction: updAucRes.rows[0] };
    });

    if (txOut?.expired) {
      invalidateStatsCache();
      broadcaster?.closeRoomSockets?.(roomId, {
        status: 'expired',
        reason: txOut.check.codeReason,
        message: txOut.check.reason,
        auction: { id: roomId, status: 'expired', expiredAt: now },
      });
      broadcaster?.notifyGlobalActivity?.({ type: 'auction:expired', roomId });
      throw new HttpError(410, 'This auction room expired due to inactivity.', 'ROOM_EXPIRED');
    }

    const fresh = await getAuctionSnapshot(roomId, { preloadedAuction: txOut.updatedAuction });
    emitRoom(roomId, 'room:updated', fresh);
    return fresh;
  }

  async function removeBot({ roomId, userId, participantId }) {
    const now = nowFn();
    await withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
      const auction = aucRes.rows[0];
      ensureRoomWritable(auction);
      if (auction.host_user_id !== userId) {
        throw new HttpError(403, 'Only the host can remove bots', 'FORBIDDEN');
      }
      if (auction.status !== 'waiting') {
        throw new HttpError(409, 'AI bots can only be removed while the room is in the waiting lobby.', 'INVALID_STATE');
      }
      await client.query(
        `DELETE FROM auction_participants WHERE auction_id = $1 AND id = $2 AND is_bot = TRUE`,
        [roomId, participantId]
      );
      await client.query(`UPDATE auctions SET last_activity_at = $2 WHERE id = $1`, [roomId, new Date(now)]);
    });
    const fresh = await getAuctionSnapshot(roomId);
    emitRoom(roomId, 'room:updated', fresh);
    return fresh;
  }

  async function joinAuction({ roomId, user, teamId = null }) {
    const now = nowFn();
    const [aucRes, existing] = await Promise.all([
      db.query('SELECT * FROM auctions WHERE id = $1 LIMIT 1', [roomId]),
      db.query(
        `SELECT id, is_banned FROM auction_participants WHERE auction_id = $1 AND user_id = $2 LIMIT 1`,
        [roomId, user.id]
      ),
    ]);

    const auction = aucRes.rows[0];
    ensureRoomWritable(auction);

    const bannedIds = Array.isArray(auction.settings?.bannedUserIds) ? auction.settings.bannedUserIds : [];
    if (bannedIds.includes(user.id) || existing.rows[0]?.is_banned) {
      throw new HttpError(403, 'You have been kicked from this auction room and cannot rejoin.', 'BANNED');
    }

    if (auction.is_public === false && auction.status !== 'waiting') {
      const isHostOrCreator =
        auction.host_user_id === user.id || auction.created_by_user_id === user.id;
      if (!isHostOrCreator && !existing.rows[0] && !hasStaffReadRole(user)) {
        throw new HttpError(
          403,
          'This is a private auction room. Only participants can join once it has started.',
          'PRIVATE_ROOM'
        );
      }
    }

    if (isWaitingExpiryDue(auction, now) && (await expireWaitingRoomIfDue(roomId, now))) {
      throw new HttpError(410, 'This auction room expired due to inactivity.', 'ROOM_EXPIRED');
    }

    if (!existing.rows[0] && teamId && ['waiting', 'active', 'paused'].includes(auction.status)) {
      return selectTeam({ roomId, user, teamId, allowLiveClaim: auction.status !== 'waiting' });
    }

    const nowDate = new Date(now);
    const [, snapshot] = await Promise.all([
      db.query(`UPDATE auctions SET last_activity_at = $2 WHERE id = $1`, [roomId, nowDate]),
      getAuctionSnapshot(roomId, {
        preloadedAuction: {
          ...auction,
          last_activity_at: nowDate,
        },
      }),
    ]);

    return snapshot;
  }

  async function kickParticipant({ roomId, userId, targetParticipantId = null, targetUserId = null }) {
    const now = nowFn();
    const kickResult = await withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
      const auction = aucRes.rows[0];
      ensureRoomWritable(auction);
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

      await client.query(`UPDATE auctions SET settings = $2::jsonb, last_activity_at = $3 WHERE id = $1`, [
        roomId,
        JSON.stringify(nextSettings),
        new Date(now),
      ]);

      await client.query(`DELETE FROM auction_participants WHERE id = $1`, [target.id]);
      if (target.user_id) {
        await client.query(`DELETE FROM room_connections WHERE auction_id = $1 AND user_id = $2`, [
          roomId,
          target.user_id,
        ]);
      }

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
    if (kickResult.user_id) {
      broadcaster?.closeUserRoomSockets?.(roomId, kickResult.user_id, {
        reason: 'kicked',
        code: 4003,
      });
    }
    emitRoom(roomId, 'room:updated', fresh);
    return fresh;
  }

  async function updateAuctionSettings({ roomId, userId, isPublic, bidTimerSec, status }) {
    const now = nowFn();
    if (await expireWaitingRoomIfDue(roomId, now)) {
      throw new HttpError(410, 'This auction room expired due to inactivity.', 'ROOM_EXPIRED');
    }

    const cancelledNow = await withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
      const auction = aucRes.rows[0];
      ensureRoomWritable(auction);
      if (auction.host_user_id !== userId) {
        throw new HttpError(403, 'Only the host can update auction settings', 'FORBIDDEN');
      }

      const prevSettings = auction.settings && typeof auction.settings === 'object' ? auction.settings : {};
      const nextPublic = typeof isPublic === 'boolean' ? isPublic : auction.is_public;
      const nextTimer =
        bidTimerSec !== undefined
          ? Math.max(5, Math.min(30, Number(bidTimerSec)))
          : auction.bid_timer_sec;
      const isCancelling = status === 'cancelled' && auction.status === 'waiting';
      const nextStatus = isCancelling ? 'cancelled' : auction.status;
      const nowDate = new Date(now);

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
             settings = $5::jsonb,
             last_activity_at = $6,
             expired_at = $7
         WHERE id = $1`,
        [
          roomId,
          nextPublic,
          nextTimer,
          nextStatus,
          JSON.stringify(nextSettings),
          nowDate,
          isCancelling ? nowDate : auction.expired_at,
        ]
      );

      if (isCancelling) {
        await client.query(
          `UPDATE auction_participants
           SET is_online = FALSE, presence_status = 'offline', reconnect_deadline_at = NULL
           WHERE auction_id = $1 AND is_bot = FALSE`,
          [roomId]
        );
        await client.query(`DELETE FROM room_connections WHERE auction_id = $1`, [roomId]);
      }

      return isCancelling;
    });

    const fresh = await getAuctionSnapshot(roomId);
    emitRoom(roomId, 'room:updated', fresh);
    if (cancelledNow) {
      broadcaster?.closeRoomSockets?.(roomId, {
        status: 'cancelled',
        reason: 'cancelled',
        message: 'This auction room was cancelled by the host.',
        auction: { id: roomId, status: 'cancelled' },
      });
      broadcaster?.notifyGlobalActivity?.({ type: 'auction:cancelled', roomId });
    }
    return fresh;
  }

  async function startAuction({ roomId, userId }) {
    const now = nowFn();
    if (await expireWaitingRoomIfDue(roomId, now)) {
      throw new HttpError(410, 'This auction room expired due to inactivity.', 'ROOM_EXPIRED');
    }

    const startInfo = await withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
      const auction = aucRes.rows[0];
      ensureRoomWritable(auction);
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
      const timerMs = (auction.bid_timer_sec || 10) * 1000;
      const nowDate = new Date(now);

      const liveState = {
        playerId: firstPlayer.id,
        currentPlayerIndex: 0,
        lotSeq: 1,
        stateSeq: 1,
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
             started_at = $4,
             last_activity_at = $4,
             expires_at = NULL,
             expired_at = NULL,
             host_offline_since = NULL,
             host_expires_at = NULL,
             paused_at = NULL,
             pause_reason = NULL
         WHERE id = $1`,
        [roomId, JSON.stringify(order), JSON.stringify(liveState), nowDate]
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
      const partParam = participantIdOverride || userId;
      let auction;
      let pre;

      if (isRealPostgres) {
        const singleRes = await client.query(
          `SELECT
             a.*,
             ap.id AS p_id,
             ap.auction_id AS p_auction_id,
             ap.user_id AS p_user_id,
             ap.team_id AS p_team_id,
             ap.participant_name AS p_participant_name,
             ap.is_bot AS p_is_bot,
             ap.is_banned AS p_is_banned,
             ap.budget_remaining_cr AS p_budget_remaining_cr,
             ap.squad AS p_squad,
             b.id AS dup_bid_id,
             ar.status AS sold_status
           FROM auctions a
           LEFT JOIN auction_participants ap
             ON ap.auction_id = a.id AND ${
               participantIdOverride ? 'ap.id = $2' : 'ap.user_id = $2 AND ap.is_bot = FALSE'
             }
           LEFT JOIN bids b
             ON b.auction_id = a.id AND b.client_request_id = $3
           LEFT JOIN auction_results ar
             ON ar.auction_id = a.id AND ar.player_id = COALESCE(a.live_state->>'playerId', '__none__') AND ar.status = 'sold'
           WHERE a.id = $1
           FOR UPDATE OF a
           LIMIT 1`,
          [roomId, partParam, reqKey]
        );
        const row = singleRes.rows[0];
        if (row) {
          const {
            p_id, p_auction_id, p_user_id, p_team_id, p_participant_name, p_is_bot, p_is_banned,
            p_budget_remaining_cr, p_squad, dup_bid_id, sold_status, ...auctionCols
          } = row;
          auction = auctionCols;
          pre = {
            p_id, p_auction_id, p_user_id, p_team_id, p_participant_name, p_is_bot, p_is_banned,
            p_budget_remaining_cr, p_squad, dup_bid_id, sold_status,
          };
        }
      } else {
        const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
        auction = aucRes.rows[0];
        if (auction) {
          const live = auction.live_state;
          const precheckRes = await client.query(
            `SELECT
               ap.id AS p_id,
               ap.auction_id AS p_auction_id,
               ap.user_id AS p_user_id,
               ap.team_id AS p_team_id,
               ap.participant_name AS p_participant_name,
               ap.is_bot AS p_is_bot,
               ap.is_banned AS p_is_banned,
               ap.budget_remaining_cr AS p_budget_remaining_cr,
               ap.squad AS p_squad,
               b.id AS dup_bid_id,
               ar.status AS sold_status
             FROM auctions a
             LEFT JOIN auction_participants ap
               ON ap.auction_id = a.id AND ${
                 participantIdOverride ? 'ap.id = $2' : 'ap.user_id = $2 AND ap.is_bot = FALSE'
               }
             LEFT JOIN bids b
               ON b.auction_id = a.id AND b.client_request_id = $3
             LEFT JOIN auction_results ar
               ON ar.auction_id = a.id AND ar.player_id = $4 AND ar.status = 'sold'
             WHERE a.id = $1
             LIMIT 1`,
            [roomId, partParam, reqKey, live?.playerId || '__none__']
          );
          pre = precheckRes.rows[0];
        }
      }

      if (!auction) {
        throw new HttpError(404, 'Auction room not found', 'NOT_FOUND');
      }
      if (auction.status === 'completed') {
        throw new HttpError(409, 'Auction has ended.', 'AUCTION_ENDED');
      }
      ensureRoomWritable(auction);

      const live = auction.live_state;
      if (pre?.dup_bid_id) {
        return { duplicate: true, prevBidSeq: Number(live?.bidSeq || 0), prevLotIndex: Number(live?.currentPlayerIndex || 0), updatedAuction: auction };
      }

      if (auction.status === 'paused' || live?.status === 'paused') {
        throw new HttpError(409, 'Auction is paused.', 'AUCTION_PAUSED');
      }
      if (auction.status !== 'active') {
        throw new HttpError(409, 'Auction is not currently active', 'AUCTION_NOT_ACTIVE');
      }
      if (!live || live.status !== 'bidding') {
        throw new HttpError(409, 'Current lot is not open for bidding', 'LOT_CLOSED');
      }

      const now = nowFn();
      if (live.timerEndsAt && now > live.timerEndsAt + 350) {
        throw new HttpError(409, 'Bidding timer expired for this player.', 'LOT_EXPIRED');
      }

      const participant = pre?.p_id
        ? {
            id: pre.p_id,
            auction_id: pre.p_auction_id,
            user_id: pre.p_user_id,
            team_id: pre.p_team_id,
            participant_name: pre.p_participant_name,
            is_bot: pre.p_is_bot,
            is_banned: pre.p_is_banned,
            budget_remaining_cr: pre.p_budget_remaining_cr,
            squad: pre.p_squad,
          }
        : null;
      if (!participant) {
        throw new HttpError(403, 'You are not authorized to bid — select a franchise first.', 'NO_FRANCHISE');
      }
      if (participant.is_banned) {
        throw new HttpError(403, 'You are not authorized to bid in this room.', 'BANNED');
      }
      if (participant.participant_name) {
        participantNamesCache.set(participant.id, participant.participant_name);
      }

      const bidderActorId = participant.is_bot ? participant.id : participant.user_id;
      if (live.highBidderId && live.highBidderId === bidderActorId) {
        throw new HttpError(409, 'You already hold the highest bid.', 'SELF_OUTBID');
      }

      const player = PLAYER_BY_ID.get(live.playerId);
      if (!player) throw new HttpError(404, 'Active player lot not found', 'PLAYER_NOT_FOUND');

      if (pre?.sold_status === 'sold') {
        throw new HttpError(409, 'Player has already been sold in this auction', 'ALREADY_SOLD');
      }

      const minNext =
        live.highBidderId && Number(live.currentBid) > 0
          ? getNextBidAmount(player, Number(live.currentBid))
          : r2(toFiniteNumber(player.basePrice, 0.2));

      const targetAmount = amount != null ? r2(Number(amount)) : minNext;
      if (!Number.isFinite(targetAmount) || targetAmount < minNext) {
        if (live.highBidderId && Number(live.currentBid) > 0 && targetAmount <= Number(live.currentBid)) {
          throw new HttpError(400, 'Another team has already placed a higher bid.', 'BID_TOO_LOW');
        }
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
        const lowerErr = String(constraintErr).toLowerCase();
        const mappedMsg = lowerErr.includes('insufficient purse')
          ? 'Insufficient remaining purse.'
          : lowerErr.includes('squad is full')
          ? 'Squad limit reached.'
          : lowerErr.includes('overseas')
          ? 'Overseas player limit reached.'
          : constraintErr;
        throw new HttpError(400, mappedMsg, 'CONSTRAINT_VIOLATION');
      }

      const prevBidSeq = Number(live.bidSeq || 0);
      const prevLotIndex = Number(live.currentPlayerIndex || 0);
      const nextSeq = prevBidSeq + 1;
      const nextStateSeq = (live.stateSeq || prevBidSeq || 0) + 1;
      const timerMs = (auction.bid_timer_sec || 10) * 1000;
      const previousHighUid = live.highBidderId;

      const updatedLive = {
        ...live,
        currentBid: targetAmount,
        bidSeq: nextSeq,
        stateSeq: nextStateSeq,
        highBidderId: bidderActorId,
        highBidderName: participant.participant_name,
        highBidderTeamId: participant.team_id,
        highParticipantId: participant.id,
        passVotes: {},
        timerStartedAt: now,
        timerEndsAt: now + timerMs,
      };

      const bidId = `bid_${crypto.randomUUID()}`;
      const nowDate = new Date(now);
      let updatedAuctionRow;
      let bidCreatedAt = nowDate;

      if (isRealPostgres) {
        const cteRes = await client.query(
          `WITH ins AS (
             INSERT INTO bids (
               id, auction_id, lot_index, player_id, participant_id, user_id, team_id, bid_amount_cr, bid_seq, client_request_id
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
             RETURNING created_at
           )
           UPDATE auctions
           SET live_state = $11::jsonb,
               last_activity_at = $12
           WHERE id = $2
           RETURNING *, (SELECT created_at FROM ins LIMIT 1) AS bid_created_at`,
          [
            bidId,
            roomId,
            prevLotIndex,
            player.id,
            participant.id,
            participant.user_id || null,
            participant.team_id,
            targetAmount,
            nextSeq,
            reqKey,
            JSON.stringify(updatedLive),
            nowDate,
          ]
        );
        const rawUpd = cteRes.rows[0];
        if (rawUpd) {
          bidCreatedAt = rawUpd.bid_created_at || nowDate;
          const { bid_created_at: _unused, ...cleanAuc } = rawUpd;
          updatedAuctionRow = cleanAuc;
        }
      } else {
        await client.query(
          `INSERT INTO bids (
             id, auction_id, lot_index, player_id, participant_id, user_id, team_id, bid_amount_cr, bid_seq, client_request_id
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            bidId,
            roomId,
            prevLotIndex,
            player.id,
            participant.id,
            participant.user_id || null,
            participant.team_id,
            targetAmount,
            nextSeq,
            reqKey,
          ]
        );
        const updAucRes = await client.query(
          `UPDATE auctions SET live_state = $2::jsonb, last_activity_at = $3 WHERE id = $1 RETURNING *`,
          [roomId, JSON.stringify(updatedLive), nowDate]
        );
        updatedAuctionRow = updAucRes.rows[0];
      }

      const rawBidRow = {
        id: bidId,
        auction_id: roomId,
        lot_index: prevLotIndex,
        player_id: player.id,
        participant_id: participant.id,
        user_id: participant.user_id || null,
        team_id: participant.team_id,
        bid_amount_cr: targetAmount,
        bid_seq: nextSeq,
        client_request_id: reqKey,
        created_at: bidCreatedAt,
      };

      return {
        duplicate: false,
        prevBidSeq,
        prevLotIndex,
        updatedAuction: updatedAuctionRow || { ...auction, live_state: updatedLive, last_activity_at: nowDate },
        rawBidRow,
        liveState: updatedLive,
        previousHighUid,
        player,
        participant,
        amount: targetAmount,
      };
    }));

    const emitTime = nowFn();
    const aucRow = bidResult.updatedAuction;

    if (bidResult.duplicate) {
      let cached = recentBidsCache.get(roomId);
      if (!cached) {
        const bidsRes = await db.query(
          `SELECT * FROM bids WHERE auction_id = $1 ORDER BY lot_index DESC, bid_seq DESC LIMIT 15`,
          [roomId]
        );
        cached = bidsRes.rows.map((b) => formatRecentBid(b, null, emitTime));
        recentBidsCache.set(roomId, cached);
      }
      return {
        duplicate: true,
        serverTime: emitTime,
        stateSeq: Number(aucRow.live_state?.stateSeq || 0),
        partial: true,
        auction: {
          ...aucRow,
          created_by_user_id: aucRow.created_by_user_id || aucRow.host_user_id,
        },
        recentBids: cached,
      };
    }

    const latestBid = formatRecentBid(bidResult.rawBidRow, bidResult.participant.participant_name, emitTime);
    let nextRecentBids = null;
    const prevCached = recentBidsCache.get(roomId);
    const cacheAligned =
      Array.isArray(prevCached) &&
      (bidResult.prevBidSeq === 0 ||
        prevCached.some(
          (b) => Number(b.lotIndex) === bidResult.prevLotIndex && Number(b.bidSeq) === bidResult.prevBidSeq
        ));

    if (cacheAligned) {
      nextRecentBids = [latestBid, ...prevCached.filter((b) => b.id !== latestBid.id)].slice(0, 20);
    } else {
      const bidsRes = await db.query(
        `SELECT * FROM bids WHERE auction_id = $1 ORDER BY lot_index DESC, bid_seq DESC LIMIT 15`,
        [roomId]
      );
      nextRecentBids = bidsRes.rows.map((b) => formatRecentBid(b, null, emitTime));
    }
    recentBidsCache.set(roomId, nextRecentBids);

    const fresh = {
      serverTime: emitTime,
      stateSeq: Number(aucRow.live_state?.stateSeq || 0),
      partial: true,
      auction: {
        ...aucRow,
        created_by_user_id: aucRow.created_by_user_id || aucRow.host_user_id,
      },
      latestBid,
      recentBids: nextRecentBids,
    };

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
    const passAction = await withRoomLock(roomId, () => withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
      const auction = aucRes.rows[0];
      if (!auction || auction.status !== 'active' || !auction.live_state) {
        throw new HttpError(409, 'No active lot to pass', 'INVALID_STATE');
      }

      if (
        (auction.live_state.status === 'sold' || auction.live_state.status === 'unsold') &&
        auction.host_user_id === userId
      ) {
        return { advanceNow: true };
      }

      if (auction.live_state.status !== 'bidding') {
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

      const now = nowFn();
      const updatedLive = {
        ...auction.live_state,
        stateSeq: (auction.live_state.stateSeq || auction.live_state.bidSeq || 0) + 1,
        passVotes: nextVotes,
        timerEndsAt: allHumansPassed
          ? Math.min(auction.live_state.timerEndsAt || now, now + 200)
          : auction.live_state.timerEndsAt,
      };

      await client.query(`UPDATE auctions SET live_state = $2::jsonb, last_activity_at = $3 WHERE id = $1`, [
        roomId,
        JSON.stringify(updatedLive),
        new Date(now),
      ]);
      return { advanceNow: false };
    }));

    if (passAction?.advanceNow) {
      const advancedSnap = await settleOrAdvanceLot(roomId, { forceAdvance: true });
      if (advancedSnap) return advancedSnap;
    }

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
      const now = nowFn();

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
          // Preserve UNSOLD result internally in PostgreSQL for history and unsold rounds;
          // do not post noisy UNSOLD entries into the live activity/signings feed.
          await client.query(
            `INSERT INTO auction_results (
               id, auction_id, lot_index, player_id, winning_participant_id, winning_team_id, status, final_price_cr
             ) VALUES ($1, $2, $3, $4, NULL, NULL, 'unsold', 0)
             ON CONFLICT (auction_id, player_id) DO NOTHING`,
            [`res_${crypto.randomUUID()}`, roomId, live.currentPlayerIndex || 0, player.id]
          );
        }

        const terminalLive = {
          ...live,
          stateSeq: (live.stateSeq || live.bidSeq || 0) + 1,
          status: isSold ? 'sold' : 'unsold',
          finalizedAt: now,
          advanceAt: now + 2400,
        };
        await client.query(`UPDATE auctions SET live_state = $2::jsonb, last_activity_at = $3 WHERE id = $1`, [
          roomId,
          JSON.stringify(terminalLive),
          new Date(now),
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
          const nowDate = new Date(now);
          await client.query(
            `UPDATE auctions
             SET status = 'completed',
                 completed_at = $3,
                 last_activity_at = $3,
                 expires_at = NULL,
                 host_expires_at = NULL,
                 paused_at = NULL,
                 pause_reason = NULL,
                 ai_analysis = COALESCE(ai_analysis, $2::jsonb)
             WHERE id = $1`,
            [roomId, JSON.stringify({ departmentRatings: ratings, generatedAt: now }), nowDate]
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
          stateSeq: (live.stateSeq || live.bidSeq || 0) + 1,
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
          `UPDATE auctions SET current_player_index = $2, live_state = $3::jsonb, last_activity_at = $4 WHERE id = $1`,
          [roomId, nextLive.currentPlayerIndex, JSON.stringify(nextLive), new Date(now)]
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

  async function auctioneerSettleOrAdvance({ roomId, userId, action = 'auto' }) {
    const aucRes = await db.query('SELECT id, host_user_id, status, live_state FROM auctions WHERE id = $1 LIMIT 1', [
      roomId,
    ]);
    const auction = aucRes.rows[0];
    if (!auction) throw new HttpError(404, 'Auction room not found', 'NOT_FOUND');
    if (auction.host_user_id !== userId) {
      throw new HttpError(403, 'Only the host can perform auctioneer controls.', 'FORBIDDEN');
    }
    if (auction.status !== 'active' || !auction.live_state) {
      throw new HttpError(409, 'Auction must be active to finalize or advance lot.', 'INVALID_STATE');
    }

    const status = auction.live_state.status;
    if (action === 'advance' || status === 'sold' || status === 'unsold') {
      const snap = await settleOrAdvanceLot(roomId, { forceAdvance: true });
      return snap || getAuctionSnapshot(roomId);
    }
    const snap = await settleOrAdvanceLot(roomId, { forceSettle: true });
    return snap || getAuctionSnapshot(roomId);
  }

  async function togglePause({ roomId, userId, action = null }) {
    const now = nowFn();
    const nowDate = new Date(now);
    const requestedAction = action === 'pause' || action === 'resume' ? action : null;

    const txOut = await withRoomLock(roomId, async () => {
      const aucRes = await db.query('SELECT * FROM auctions WHERE id = $1 LIMIT 1', [roomId]);
      const auction = aucRes.rows[0];
      ensureRoomWritable(auction);
      if (auction.host_user_id !== userId) {
        throw new HttpError(403, 'Only host can pause or resume auction', 'FORBIDDEN');
      }

      if (requestedAction === 'pause' && auction.status === 'paused') {
        return { action: 'paused', alreadySet: true, updatedAuction: auction };
      }
      if (requestedAction === 'resume' && auction.status === 'active') {
        return { action: 'resumed', alreadySet: true, updatedAuction: auction };
      }

      const live = auction.live_state || {};

      if (auction.status === 'active') {
        const rem = Math.max(1000, (live.timerEndsAt || now) - now);
        const pausedLive = {
          ...live,
          stateSeq: (live.stateSeq || live.bidSeq || 0) + 1,
          status: 'paused',
          previousStatus: live.status && live.status !== 'paused' ? live.status : 'bidding',
          pausedAt: now,
          pausedRemainingMs: rem,
        };
        const upd = await db.query(
          `UPDATE auctions
           SET status = 'paused',
               paused_at = $2,
               pause_reason = 'manual',
               last_activity_at = $2,
               live_state = $3::jsonb
           WHERE id = $1 AND status = 'active'
           RETURNING *`,
          [roomId, nowDate, JSON.stringify(pausedLive)]
        );
        if (upd.rows.length === 0) {
          const check = await db.query('SELECT * FROM auctions WHERE id = $1 LIMIT 1', [roomId]);
          if (check.rows[0]?.status === 'paused') {
            return { action: 'paused', alreadySet: true, updatedAuction: check.rows[0] };
          }
          throw new HttpError(409, 'Auction must be active or paused', 'INVALID_STATE');
        }
        return { action: 'paused', alreadySet: false, updatedAuction: upd.rows[0] };
      } else if (auction.status === 'paused') {
        const rem = toFiniteNumber(live.pausedRemainingMs, (auction.bid_timer_sec || 10) * 1000);
        const restoredStatus =
          live.previousStatus === 'sold' || live.previousStatus === 'unsold'
            ? live.previousStatus
            : 'bidding';
        const resumedLive = {
          ...live,
          stateSeq: (live.stateSeq || live.bidSeq || 0) + 1,
          status: restoredStatus,
          timerStartedAt: now,
          timerEndsAt: now + rem,
          pausedAt: null,
          pausedRemainingMs: null,
          previousStatus: null,
        };
        const upd = await db.query(
          `UPDATE auctions
           SET status = 'active',
               paused_at = NULL,
               pause_reason = NULL,
               last_activity_at = $2,
               live_state = $3::jsonb
           WHERE id = $1 AND status = 'paused'
           RETURNING *`,
          [roomId, nowDate, JSON.stringify(resumedLive)]
        );
        if (upd.rows.length === 0) {
          const check = await db.query('SELECT * FROM auctions WHERE id = $1 LIMIT 1', [roomId]);
          if (check.rows[0]?.status === 'active') {
            return { action: 'resumed', alreadySet: true, updatedAuction: check.rows[0] };
          }
          throw new HttpError(409, 'Auction must be active or paused', 'INVALID_STATE');
        }
        return { action: 'resumed', alreadySet: false, updatedAuction: upd.rows[0] };
      } else {
        throw new HttpError(409, 'Auction must be active or paused', 'INVALID_STATE');
      }
    });

    const updated = txOut.updatedAuction;
    const slimSnap = {
      serverTime: now,
      stateSeq: Number(updated.live_state?.stateSeq || 0),
      partial: true,
      auction: {
        ...updated,
        created_by_user_id: updated.created_by_user_id || updated.host_user_id,
      },
    };
    if (!txOut.alreadySet) {
      emitRoom(roomId, txOut.action === 'resumed' ? 'auction:resumed' : 'auction:paused', slimSnap);
    }
    return slimSnap;
  }

  async function endAuctionEarly({ roomId, userId }) {
    const now = nowFn();
    const nowDate = new Date(now);
    await withTransaction(db, async (client) => {
      const aucRes = await client.query('SELECT * FROM auctions WHERE id = $1 FOR UPDATE', [roomId]);
      const auction = aucRes.rows[0];
      ensureRoomWritable(auction);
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
         SET status = 'completed',
             completed_at = $3,
             last_activity_at = $3,
             expires_at = NULL,
             host_expires_at = NULL,
             paused_at = NULL,
             pause_reason = NULL,
             ai_analysis = COALESCE(ai_analysis, $2::jsonb)
         WHERE id = $1`,
        [roomId, JSON.stringify({ departmentRatings: ratings, generatedAt: now }), nowDate]
      );
    });

    const fresh = await getAuctionSnapshot(roomId);
    emitRoom(roomId, 'auction:completed', fresh);
    return fresh;
  }

  async function sendChatMessage({ roomId, user, text }) {
    const clean = String(text || '').trim().slice(0, 500);
    if (!clean) throw new HttpError(400, 'Message cannot be empty', 'EMPTY_MESSAGE');

    const aucRes = await db.query(`SELECT status, settings FROM auctions WHERE id = $1 LIMIT 1`, [roomId]);
    const auction = aucRes.rows[0];
    ensureRoomWritable(auction);
    const bannedIds = Array.isArray(auction?.settings?.bannedUserIds)
      ? auction.settings.bannedUserIds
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
    const aucHostRes = await db.query(`SELECT host_user_id FROM auctions WHERE id = $1 LIMIT 1`, [roomId]);
    const isHost = aucHostRes.rows[0]?.host_user_id === user.id;
    if (!isHost && partRes.rows.length === 0) {
      throw new HttpError(403, 'Join the room before sending messages.', 'FORBIDDEN');
    }

    const now = nowFn();
    const msgId = `msg_${crypto.randomUUID()}`;
    await db.query(
      `INSERT INTO auction_messages (id, auction_id, user_id, sender_name, team_id, message_type, body)
       VALUES ($1, $2, $3, $4, $5, 'chat', $6)`,
      [msgId, roomId, user.id, user.displayName || 'IPL Fan', partRes.rows[0]?.team_id || null, clean]
    );
    await db.query(`UPDATE auctions SET last_activity_at = $2 WHERE id = $1`, [roomId, new Date(now)]);

    emitRoom(roomId, 'chat:message', {
      id: msgId,
      sender: user.displayName || 'IPL Fan',
      senderId: user.id,
      teamId: partRes.rows[0]?.team_id || null,
      type: 'chat',
      text: clean,
      timestamp: now,
    });

    return { id: msgId };
  }

  async function persistSoloAuction({ user, payload }) {
    const requestedId = payload?.id ? String(payload.id).trim() : null;
    if (requestedId && !requestedId.startsWith('SOLO-')) {
      throw new HttpError(400, 'Solo sync ID must start with SOLO-.', 'INVALID_SOLO_ID');
    }
    const auctionId = requestedId || `SOLO-${generateRoomCode()}`;
    await withTransaction(db, async (client) => {
      const existingRes = await client.query(
        `SELECT id, host_user_id, settings FROM auctions WHERE id = $1 LIMIT 1`,
        [auctionId]
      );
      const existing = existingRes.rows[0];
      if (existing) {
        const isLocalSolo = existing.settings?.server === 'local' || existing.id.startsWith('SOLO-');
        if (existing.host_user_id !== user.id || !isLocalSolo) {
          throw new HttpError(403, 'You cannot overwrite another user or multiplayer room.', 'FORBIDDEN');
        }
      }

      await client.query(
        `INSERT INTO auctions (
           id, host_user_id, host_name, auction_type, status, is_public,
           budget_cr, max_squad, max_overseas, settings, completed_at
         ) VALUES ($1, $2, $3, $4, 'completed', FALSE, $5, $6, $7, $8::jsonb, NOW())
         ON CONFLICT (id) DO UPDATE SET status = 'completed', completed_at = NOW()`,
        [
          auctionId,
          user.id,
          user.displayName || payload.hostName || 'IPL Fan',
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
             squad_count = EXCLUDED.squad_count,
             overseas_count = EXCLUDED.overseas_count`,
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
    broadcaster?.notifyGlobalActivity?.({ type: 'auction:solo_synced', roomId: auctionId });
    return { auctionId };
  }

  async function getPlatformStats() {
    const now = nowFn();
    if (statsCache && now >= statsCacheAt && now - statsCacheAt < 1500) {
      const wsStats = broadcaster?.getStats?.() || { connectedClients: 0, activeRoomsSubscribed: 0 };
      return {
        ...statsCache,
        connectedClients: wsStats.connectedClients || 0,
        serverTime: now,
      };
    }

    if (statsInFlight) {
      return statsInFlight;
    }

    statsInFlight = (async () => {
      const [aggRes, resultsRes] = await Promise.all([
        db.query(
          `SELECT
             COUNT(*)::int AS total_count,
             COALESCE(SUM(CASE WHEN status IN ('waiting', 'active', 'paused') THEN 1 ELSE 0 END), 0)::int AS active_count,
             COALESCE(SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END), 0)::int AS live_count,
             COALESCE(SUM(CASE WHEN status = 'waiting' THEN 1 ELSE 0 END), 0)::int AS waiting_count,
             COALESCE(SUM(CASE WHEN status = 'paused' THEN 1 ELSE 0 END), 0)::int AS paused_count
           FROM auctions`
        ),
        db.query(
          `SELECT ar.id,
                  ar.auction_id,
                  ar.player_id,
                  ar.status,
                  p.name AS player_name,
                  p.image_url AS player_image_url,
                  ar.winning_team_id AS team_id,
                  t.full_name AS team_name,
                  t.logo_path AS team_logo_path,
                  ar.final_price_cr,
                  ar.finalized_at
           FROM auction_results ar
           JOIN players p ON p.id = ar.player_id
           LEFT JOIN teams t ON t.id = ar.winning_team_id
           WHERE ar.status = 'sold'
             AND ar.winning_team_id IS NOT NULL
           ORDER BY ar.finalized_at DESC
           LIMIT 15`
        ),
      ]);

      const agg = aggRes.rows[0] || {};
      const seenResultKeys = new Set();
      const soldSignings = [];
      for (const r of resultsRes.rows) {
        if (r.status !== 'sold' || !r.team_id) continue;
        const dedupeKey = `${r.auction_id}:${r.player_id}`;
        if (seenResultKeys.has(r.id) || seenResultKeys.has(dedupeKey)) continue;
        seenResultKeys.add(r.id);
        seenResultKeys.add(dedupeKey);

        const playerMeta = PLAYER_BY_ID.get(r.player_id);
        const teamName = r.team_name || TEAM_THEME[r.team_id]?.fullName || r.team_id;
        const finalizedTs = r.finalized_at ? new Date(r.finalized_at).getTime() : now;

        soldSignings.push({
          id: r.id,
          kind: 'sold',
          status: 'SOLD',
          playerId: r.player_id,
          playerName: r.player_name || playerMeta?.name || 'Player',
          playerImage: r.player_image_url || playerMeta?.image || null,
          teamId: r.team_id,
          teamName,
          teamLogo: r.team_logo_path || `/logos/${r.team_id}.svg`,
          priceCr: Number(r.final_price_cr || 0),
          finalizedAt: r.finalized_at,
          timestamp: finalizedTs,
        });
      }

      soldSignings.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

      const wsStats = broadcaster?.getStats?.() || { connectedClients: 0, activeRoomsSubscribed: 0 };

      const payload = {
        totalCount: Number(agg.total_count || 0),
        activeCount: Number(agg.active_count || 0),
        liveAuctionsCount: Number(agg.live_count || 0),
        waitingRoomsCount: Number(agg.waiting_count || 0),
        pausedAuctionsCount: Number(agg.paused_count || 0),
        connectedClients: wsStats.connectedClients || 0,
        recentSignings: soldSignings,
        liveFeed: soldSignings,
        serverTime: now,
      };
      statsCache = payload;
      statsCacheAt = nowFn();
      return payload;
    })();

    try {
      return await statsInFlight;
    } finally {
      statsInFlight = null;
    }
  }

  /**
   * Periodic engine tick: sweeps room expirations / offline transitions, settles expired timers, and evaluates bots.
   */
  async function tickActiveAuctions() {
    const now = nowFn();
    if (now - lastLifecycleSweepAt >= 1000) {
      lastLifecycleSweepAt = now;
      await sweepRoomLifecycles().catch((e) =>
        logger?.warn('Lifecycle sweep failed', { error: e?.message })
      );
    }

    const activeRes = await db.query(
      `SELECT id, live_state, max_squad, max_overseas, budget_cr FROM auctions WHERE status = 'active'`
    );
    const loopNow = nowFn();

    for (const row of activeRes.rows) {
      const live = row.live_state;
      if (!live) continue;

      if (live.status === 'bidding' && live.timerEndsAt && loopNow >= live.timerEndsAt) {
        await settleOrAdvanceLot(row.id).catch((e) =>
          logger?.warn('Tick settle failed', { roomId: row.id, error: e?.message })
        );
        continue;
      }

      if ((live.status === 'sold' || live.status === 'unsold') && live.advanceAt && loopNow >= live.advanceAt) {
        await settleOrAdvanceLot(row.id).catch((e) =>
          logger?.warn('Tick advance failed', { roomId: row.id, error: e?.message })
        );
        continue;
      }

      // Evaluate AI bot bidder if lot is actively bidding with > 1.2s remaining
      if (live.status === 'bidding' && live.timerEndsAt && live.timerEndsAt - loopNow > 1200) {
        const [botsRes, botCfgRes, globalAiSettingRes] = await Promise.all([
          db.query(
            `SELECT * FROM auction_participants WHERE auction_id = $1 AND is_bot = TRUE`,
            [row.id]
          ),
          db.query(`SELECT bot_name, enabled, difficulty, max_cap_percent FROM ai_bot_configs`).catch(() => ({ rows: [] })),
          db.query(`SELECT value FROM application_settings WHERE key = 'ai_bots_enabled' LIMIT 1`).catch(() => ({ rows: [] })),
        ]);
        const globalAiVal = globalAiSettingRes.rows[0]?.value;
        if (globalAiVal && globalAiVal.enabled === false) {
          continue;
        }
        const botCfgMap = new Map(botCfgRes.rows.map((c) => [c.bot_name, c]));
        if (botsRes.rows.length > 0) {
          const lotPlayer = PLAYER_BY_ID.get(live.playerId);
          if (!lotPlayer) continue;
          let roomBotState = botStatesByRoom.get(row.id);
          if (!roomBotState) {
            roomBotState = new Map();
            botStatesByRoom.set(row.id, roomBotState);
          }
          const initialBudgetNum = Number(row.budget_cr);
          const pendingZigzagUpdates = new Map();
          const candidates = botsRes.rows.filter((bot) => {
            if (live.highBidderId === bot.id) return false;
            const cfg = botCfgMap.get(bot.participant_name);
            if (cfg && cfg.enabled === false) return false;
            const profile = getBotProfileByName(bot.participant_name);
            const prevMem = roomBotState.get(bot.id) || {};
            const difficultyScale =
              cfg?.difficulty === 'easy' ? 0.85 : cfg?.difficulty === 'hard' ? 1.05 : 1.0;
            const maxCapPct = cfg?.max_cap_percent ? Number(cfg.max_cap_percent) : null;
            const rawBudget = Number(bot.budget_remaining_cr);
            const spendSoFar = Math.max(0, initialBudgetNum - rawBudget);
            const effectiveBudget =
              maxCapPct && Number.isFinite(maxCapPct)
                ? Math.max(0, Math.min(rawBudget, initialBudgetNum * maxCapPct * difficultyScale - spendSoFar + Math.min(rawBudget, initialBudgetNum * 0.25)))
                : rawBudget;
            const evalRes = evaluateBotAction({
              botTeam: {
                userId: bot.id,
                teamId: bot.team_id,
                botName: bot.participant_name,
                personalityKey: profile?.personalityKey || null,
                personalityLabel: profile?.personalityLabel || null,
                zigzagPhase: prevMem.zigzagPhase || (profile?.personalityKey === 'zigzag' ? 'aggressive' : undefined),
                budgetRemaining: Math.min(rawBudget, effectiveBudget),
                squad: bot.squad || [],
              },
              player: lotPlayer,
              currentBid: Number(live.currentBid || 0),
              highBidderId: live.highBidderId || '',
              squadLimit: row.max_squad,
              overseasLimit: row.max_overseas,
              initialBudget: initialBudgetNum,
            });
            if (evalRes?.nextZigzagPhase) {
              pendingZigzagUpdates.set(bot.id, { ...prevMem, zigzagPhase: evalRes.nextZigzagPhase });
            }
            return Boolean(evalRes?.shouldBid);
          });

          if (candidates.length > 0) {
            const chosen = candidates[Math.floor(Math.random() * candidates.length)];
            await placeBid({
              roomId: row.id,
              userId: chosen.id,
              participantIdOverride: chosen.id,
            })
              .then(() => {
                const nextPhase = pendingZigzagUpdates.get(chosen.id);
                if (nextPhase) roomBotState.set(chosen.id, nextPhase);
              })
              .catch(() => {});
          }
        }
      }
    }
    return { activeCount: activeRes.rows.length };
  }

  async function getAiRating({ roomId, user = null, enforceAccess = false }) {
    const aucRes = await db.query(
      `SELECT id, is_public, status, host_user_id, created_by_user_id, settings, ai_analysis
       FROM auctions WHERE id = $1 LIMIT 1`,
      [roomId]
    );
    const row = aucRes.rows[0];
    if (!row) throw new HttpError(404, 'Auction room not found', 'NOT_FOUND');
    if (enforceAccess) {
      await assertCanReadAuction(row, user);
    }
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
    getAuctionForRoute,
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
    auctioneerSettleOrAdvance,
    togglePause,
    endAuctionEarly,
    sendChatMessage,
    getAiRating,
    generateAiRating,
    persistSoloAuction,
    getPlatformStats,
    tickActiveAuctions,
    handleUserConnected,
    handleUserDisconnected,
    claimHostAfterCreatorOffline,
    expireWaitingRoomIfDue,
    sweepRoomLifecycles,
    reconcileOnStartup,
  };
}
