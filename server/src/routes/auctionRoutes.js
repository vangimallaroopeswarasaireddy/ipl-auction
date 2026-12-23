import express from 'express';
import { z } from 'zod';
import { asyncHandler, HttpError, validateBody } from '../middleware/validate.js';

const createAuctionSchema = z.object({
  auctionType: z.enum(['mini', 'mega', 'sprint11', 'sprint5', 'legends']).default('mega'),
  isPublic: z.boolean().optional().default(true),
  teamId: z.string().trim().min(2).max(10).default('MI'),
  bidTimerSec: z.number().int().min(5).max(30).optional().default(10),
  customRetainedIds: z.array(z.string().max(64)).max(60).nullable().optional(),
});

const soloTeamSyncSchema = z.object({
  teamId: z.string().trim().min(2).max(10),
  teamName: z.string().max(80).optional(),
  userId: z.string().max(80).optional(),
  isBot: z.boolean().optional(),
  budgetRemaining: z.number().min(0).max(200).optional(),
  spent: z.number().min(0).max(200).optional(),
  squad: z.array(z.any()).max(30).optional(),
});

const soloSyncSchema = z.object({
  id: z.string().trim().min(3).max(64).optional(),
  hostName: z.string().max(80).optional(),
  auctionType: z.enum(['mini', 'mega', 'sprint11', 'sprint5', 'legends']).optional(),
  squadLimit: z.number().int().min(5).max(30).optional(),
  overseasLimit: z.number().int().min(0).max(12).optional(),
  settings: z.record(z.string(), z.any()).optional(),
  teams: z.array(soloTeamSyncSchema).max(12).optional(),
});

const selectTeamSchema = z.object({
  teamId: z.string().trim().min(2).max(10),
});

const bidSchema = z.object({
  amount: z.number().positive().max(150).optional(),
  clientRequestId: z.string().min(4).max(120).optional(),
});

const chatSchema = z.object({
  text: z.string().trim().min(1).max(500),
});

const joinSchema = z.object({
  teamId: z.string().trim().min(2).max(10).optional(),
});

const kickSchema = z.object({
  participantId: z.string().trim().min(1).optional(),
  userId: z.string().trim().min(1).optional(),
});

const settingsSchema = z.object({
  isPublic: z.boolean().optional(),
  bidTimerSec: z.number().int().min(5).max(30).optional(),
  status: z.enum(['cancelled']).optional(),
});

const aiRatingSchema = z.object({
  force: z.boolean().optional().default(false),
});

const settleSchema = z.object({
  action: z.enum(['auto', 'settle', 'sell', 'unsold', 'next', 'advance']).optional().default('auto'),
});

const pauseSchema = z.object({
  action: z.enum(['pause', 'resume']).optional(),
});

const MAX_SSE_GLOBAL = 200;
const MAX_SSE_PER_IP = 10;

export function createAuctionRoutes({ db, auth, auctionService, wsHub }) {
  const router = express.Router();

  router.get(
    '/auctions/stats',
    asyncHandler(async (_req, res) => {
      const stats = await auctionService.getPlatformStats();
      res.json(stats);
    })
  );

  let sseTotalClients = 0;
  const sseClientsByIp = new Map();

  router.get('/auctions/activity/stream', (req, res) => {
    const clientIp = req.ip || 'unknown';
    const ipCount = sseClientsByIp.get(clientIp) || 0;
    if (sseTotalClients >= MAX_SSE_GLOBAL || ipCount >= MAX_SSE_PER_IP) {
      return res.status(429).json({
        error: 'Too many active event stream connections.',
        code: 'SSE_LIMIT_REACHED',
      });
    }
    sseTotalClients += 1;
    sseClientsByIp.set(clientIp, ipCount + 1);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    let closed = false;
    let debounceTimer = null;
    let inFlight = false;
    let pending = false;

    const pushSnapshot = async () => {
      if (closed) return;
      if (inFlight) {
        pending = true;
        return;
      }
      inFlight = true;
      try {
        const stats = await auctionService.getPlatformStats();
        if (!closed && !res.writableEnded) {
          res.write(`event: activity\ndata: ${JSON.stringify(stats)}\n\n`);
        }
      } catch {
        // Ignore transient query failure on stream tick
      } finally {
        inFlight = false;
        if (pending && !closed) {
          pending = false;
          void pushSnapshot();
        }
      }
    };

    const schedulePush = () => {
      if (closed || debounceTimer) return;
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void pushSnapshot();
      }, 120);
      if (debounceTimer.unref) debounceTimer.unref();
    };

    const keepAliveTimer = setInterval(() => {
      if (!closed && !res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 25_000);
    if (keepAliveTimer.unref) keepAliveTimer.unref();

    const unsubActivity = wsHub?.subscribeActivity ? wsHub.subscribeActivity(schedulePush) : () => {};
    let unsubClose = () => {};

    const cleanup = () => {
      if (closed) return;
      closed = true;
      sseTotalClients = Math.max(0, sseTotalClients - 1);
      const curIpCount = (sseClientsByIp.get(clientIp) || 1) - 1;
      if (curIpCount <= 0) sseClientsByIp.delete(clientIp);
      else sseClientsByIp.set(clientIp, curIpCount);
      if (debounceTimer) clearTimeout(debounceTimer);
      clearInterval(keepAliveTimer);
      unsubActivity();
      unsubClose();
      if (!res.writableEnded) {
        try {
          res.end();
        } catch {
          // Ignore close errors
        }
      }
    };

    unsubClose = wsHub?.onClose ? wsHub.onClose(cleanup) : () => {};
    req.on('close', cleanup);
    res.on('close', cleanup);

    void pushSnapshot();
  });

  let lastPublicSweepAt = 0;

  router.get(
    '/auctions/public',
    asyncHandler(async (_req, res) => {
      const nowMs = Date.now();
      if (nowMs - lastPublicSweepAt >= 3000) {
        lastPublicSweepAt = nowMs;
        await auctionService.sweepRoomLifecycles?.().catch(() => {});
      }
      const rows = await db.query(
        `SELECT id, host_name, auction_type, status, budget_cr, created_at,
                last_activity_at, expires_at, host_expires_at
         FROM auctions
         WHERE is_public = TRUE AND status = 'waiting'
         ORDER BY created_at DESC
         LIMIT 30`
      );
      const roomIds = rows.rows.map((r) => r.id);
      const teamCounts = new Map();
      const usersByRoom = new Map();
      if (roomIds.length > 0) {
        const inPlaceholders = roomIds.map((_, i) => `$${i + 1}`).join(', ');
        const [partRes, activeConnsRes] = await Promise.all([
          db.query(
            `SELECT auction_id, COUNT(*)::int AS cnt
             FROM auction_participants
             WHERE auction_id IN (${inPlaceholders})
             GROUP BY auction_id`,
            roomIds
          ),
          db.query(
            `SELECT DISTINCT auction_id, user_id
             FROM room_connections
             WHERE auction_id IN (${inPlaceholders}) AND expires_at > NOW()`,
            roomIds
          ),
        ]);
        for (const p of partRes.rows) {
          teamCounts.set(p.auction_id, Number(p.cnt || 0));
        }
        for (const rc of activeConnsRes.rows) {
          if (!usersByRoom.has(rc.auction_id)) usersByRoom.set(rc.auction_id, new Set());
          usersByRoom.get(rc.auction_id).add(rc.user_id);
        }
      }
      const roomsWithPresence = rows.rows.map((r) => ({
        ...r,
        team_count: teamCounts.get(r.id) || 0,
        connected_count: usersByRoom.get(r.id)?.size || 0,
      }));
      res.json({ data: roomsWithPresence });
    })
  );

  router.post(
    '/auctions',
    auth.authenticate,
    validateBody(createAuctionSchema),
    asyncHandler(async (req, res) => {
      const snap = await auctionService.createAuction({
        user: req.user,
        ...req.body,
      });
      res.status(201).json(snap);
    })
  );

  router.post(
    '/auctions/solo/sync',
    auth.authenticate,
    validateBody(soloSyncSchema),
    asyncHandler(async (req, res) => {
      const out = await auctionService.persistSoloAuction({
        user: req.user,
        payload: req.body || {},
      });
      res.status(201).json({ success: true, ...out });
    })
  );

  router.get(
    '/auctions/:id',
    auth.optionalAuth,
    asyncHandler(async (req, res) => {
      const snap = auctionService.getAuctionForRoute
        ? await auctionService.getAuctionForRoute(req.params.id, {
            user: req.user || null,
            enforceAccess: true,
          })
        : await (async () => {
            await auctionService.expireWaitingRoomIfDue?.(req.params.id).catch(() => {});
            await auctionService.settleOrAdvanceLot?.(req.params.id).catch(() => {});
            return auctionService.getAuctionSnapshot(req.params.id);
          })();
      if (!snap) throw new HttpError(404, 'Auction room not found', 'NOT_FOUND');
      res.json(snap);
    })
  );

  router.post(
    '/auctions/:id/join',
    auth.authenticate,
    validateBody(joinSchema),
    asyncHandler(async (req, res) => {
      const snap = await auctionService.joinAuction({
        roomId: req.params.id,
        user: req.user,
        teamId: req.body?.teamId || null,
      });
      res.json(snap);
    })
  );

  router.post(
    '/auctions/:id/leave',
    auth.authenticate,
    asyncHandler(async (req, res) => {
      const snap = await auctionService.leaveAuction({
        roomId: req.params.id,
        userId: req.user.id,
      });
      res.json(snap);
    })
  );

  router.patch(
    '/auctions/:id/team',
    auth.authenticate,
    validateBody(selectTeamSchema),
    asyncHandler(async (req, res) => {
      const snap = await auctionService.selectTeam({
        roomId: req.params.id,
        user: req.user,
        teamId: req.body.teamId,
      });
      res.json(snap);
    })
  );

  router.post(
    '/auctions/:id/kick',
    auth.authenticate,
    validateBody(kickSchema),
    asyncHandler(async (req, res) => {
      const snap = await auctionService.kickParticipant({
        roomId: req.params.id,
        userId: req.user.id,
        targetParticipantId: req.body.participantId || null,
        targetUserId: req.body.userId || null,
      });
      res.json(snap);
    })
  );

  router.patch(
    '/auctions/:id/settings',
    auth.authenticate,
    validateBody(settingsSchema),
    asyncHandler(async (req, res) => {
      const snap = await auctionService.updateAuctionSettings({
        roomId: req.params.id,
        userId: req.user.id,
        isPublic: req.body.isPublic,
        bidTimerSec: req.body.bidTimerSec,
        status: req.body.status,
      });
      res.json(snap);
    })
  );

  router.post(
    '/auctions/:id/bots',
    auth.authenticate,
    asyncHandler(async (req, res) => {
      const snap = await auctionService.fillBots({
        roomId: req.params.id,
        userId: req.user.id,
      });
      res.json(snap);
    })
  );

  router.delete(
    '/auctions/:id/bots/:participantId',
    auth.authenticate,
    asyncHandler(async (req, res) => {
      const snap = await auctionService.removeBot({
        roomId: req.params.id,
        userId: req.user.id,
        participantId: req.params.participantId,
      });
      res.json(snap);
    })
  );

  router.post(
    '/auctions/:id/start',
    auth.authenticate,
    asyncHandler(async (req, res) => {
      const snap = await auctionService.startAuction({
        roomId: req.params.id,
        userId: req.user.id,
      });
      res.json(snap);
    })
  );

  router.post(
    '/auctions/:id/bid',
    auth.authenticate,
    validateBody(bidSchema),
    asyncHandler(async (req, res) => {
      const result = await auctionService.placeBid({
        roomId: req.params.id,
        userId: req.user.id,
        amount: req.body.amount,
        clientRequestId: req.body.clientRequestId,
      });
      res.json(result);
    })
  );

  router.post(
    '/auctions/:id/pass',
    auth.authenticate,
    asyncHandler(async (req, res) => {
      const result = await auctionService.votePass({
        roomId: req.params.id,
        userId: req.user.id,
      });
      res.json(result);
    })
  );

  router.post(
    '/auctions/:id/settle',
    auth.authenticate,
    validateBody(settleSchema),
    asyncHandler(async (req, res) => {
      const result = await auctionService.auctioneerSettleOrAdvance({
        roomId: req.params.id,
        userId: req.user.id,
        action: req.body.action,
      });
      res.json(result);
    })
  );

  router.post(
    '/auctions/:id/pause',
    auth.authenticate,
    validateBody(pauseSchema),
    asyncHandler(async (req, res) => {
      const result = await auctionService.togglePause({
        roomId: req.params.id,
        userId: req.user.id,
        action: req.body.action || null,
      });
      res.json(result);
    })
  );

  router.post(
    '/auctions/:id/claim-host',
    auth.authenticate,
    asyncHandler(async (req, res) => {
      const result = await auctionService.claimHostAfterCreatorOffline({
        roomId: req.params.id,
        userId: req.user.id,
      });
      res.json(result);
    })
  );

  router.post(
    '/auctions/:id/end',
    auth.authenticate,
    asyncHandler(async (req, res) => {
      const result = await auctionService.endAuctionEarly({
        roomId: req.params.id,
        userId: req.user.id,
      });
      res.json(result);
    })
  );

  router.post(
    '/auctions/:id/messages',
    auth.authenticate,
    validateBody(chatSchema),
    asyncHandler(async (req, res) => {
      const out = await auctionService.sendChatMessage({
        roomId: req.params.id,
        user: req.user,
        text: req.body.text,
      });
      res.status(201).json(out);
    })
  );

  router.get(
    '/auctions/:id/ai-rating',
    auth.optionalAuth,
    asyncHandler(async (req, res) => {
      const out = await auctionService.getAiRating({
        roomId: req.params.id,
        user: req.user || null,
        enforceAccess: true,
      });
      res.json(out);
    })
  );

  router.post(
    '/auctions/:id/ai-rating',
    auth.authenticate,
    validateBody(aiRatingSchema),
    asyncHandler(async (req, res) => {
      const out = await auctionService.generateAiRating({
        roomId: req.params.id,
        userId: req.user.id,
        force: req.body?.force,
      });
      res.json(out);
    })
  );

  return router;
}
