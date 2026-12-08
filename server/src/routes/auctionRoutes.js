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
  settings: z.record(z.any()).optional(),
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

export function createAuctionRoutes({ db, auth, auctionService }) {
  const router = express.Router();

  router.get(
    '/auctions/stats',
    asyncHandler(async (_req, res) => {
      const [tot, act] = await Promise.all([
        db.query('SELECT COUNT(*)::int AS cnt FROM auctions'),
        db.query("SELECT COUNT(*)::int AS cnt FROM auctions WHERE status IN ('waiting', 'active', 'paused')"),
      ]);
      res.json({
        totalCount: tot.rows[0]?.cnt || 0,
        activeCount: act.rows[0]?.cnt || 0,
      });
    })
  );

  router.get(
    '/auctions/public',
    asyncHandler(async (_req, res) => {
      const rows = await db.query(
        `SELECT a.id, a.host_name, a.auction_type, a.status, a.budget_cr, a.created_at,
                (SELECT COUNT(*)::int FROM auction_participants ap WHERE ap.auction_id = a.id) AS team_count
         FROM auctions a
         WHERE a.is_public = TRUE AND a.status = 'waiting'
         ORDER BY a.created_at DESC
         LIMIT 30`
      );
      res.json({ data: rows.rows });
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
      const snap = await auctionService.getAuctionSnapshot(req.params.id);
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
    '/auctions/:id/pause',
    auth.authenticate,
    asyncHandler(async (req, res) => {
      const result = await auctionService.togglePause({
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
      const out = await auctionService.getAiRating({ roomId: req.params.id });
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
