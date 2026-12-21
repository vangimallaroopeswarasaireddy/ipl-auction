import crypto from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { AI_BOT_ROSTER } from '../../../shared/index.js';
import { withTransaction } from '../db/pool.js';
import { invalidateUserAuthCache, recordAuditLog } from '../middleware/auth.js';
import { asyncHandler, HttpError, validateBody } from '../middleware/validate.js';

const safeHttpUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((u) => !u || /^https?:\/\//i.test(u) || u.startsWith('/'), 'URL must use http(s):// or a relative / path')
  .nullable()
  .optional();

const adminCreatePlayerSchema = z.object({
  id: z.string().trim().min(2).max(64).regex(/^[a-zA-Z0-9_-]+$/).optional(),
  name: z.string().trim().min(2).max(120),
  country: z.string().trim().min(2).max(40).default('IND'),
  role: z.enum(['Batsman', 'Bowler', 'All-Rounder', 'Wicket-Keeper']),
  battingStyle: z.string().trim().max(80).nullable().optional(),
  bowlingStyle: z.string().trim().max(80).nullable().optional(),
  age: z.number().int().min(14).max(60).nullable().optional(),
  basePriceCr: z.number().min(0.1).max(25),
  pool: z.string().trim().max(60).optional().default('General'),
  imageUrl: safeHttpUrlSchema,
  overallRating: z.number().min(40).max(100).optional().default(78),
  isAvailable: z.boolean().optional().default(true),
  isLegend: z.boolean().optional().default(false),
  retainedTeamId: z.string().trim().max(10).nullable().optional(),
  retainedPriceCr: z.number().min(0).max(30).nullable().optional(),
  stats: z
    .object({
      matches: z.number().int().min(0).max(1000).optional(),
      runs: z.number().int().min(0).max(30000).optional(),
      wickets: z.number().int().min(0).max(1000).optional(),
      battingAverage: z.number().min(0).max(200).optional(),
      strikeRate: z.number().min(0).max(400).optional(),
      economy: z.number().min(0).max(30).optional(),
      highestScore: z.string().trim().max(20).nullable().optional(),
    })
    .optional(),
});

const adminUpdatePlayerSchema = adminCreatePlayerSchema.partial();

const bulkImportSchema = z.object({
  filename: z.string().trim().max(160).optional().default('import.csv'),
  dryRun: z.boolean().optional().default(true),
  rows: z.array(z.record(z.string(), z.any())).min(1).max(500),
});

const teamSchema = z.object({
  id: z.string().trim().min(2).max(12).regex(/^[A-Za-z0-9_-]+$/),
  shortName: z.string().trim().min(2).max(12),
  fullName: z.string().trim().min(2).max(100),
  botCoachName: z.string().trim().min(1).max(80).default('AI Manager'),
  primaryColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default('#1D4ED8'),
  accentColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default('#D4AF37'),
  textColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default('#FFFFFF'),
  logoPath: safeHttpUrlSchema,
  slogan: z.string().trim().max(120).nullable().optional(),
});

const teamPatchSchema = teamSchema.partial().omit({ id: true });

const suspendSchema = z.object({
  reason: z.string().trim().min(3).max(240),
});

const moderateAuctionSchema = z.object({
  action: z.enum(['pause', 'close', 'cancel']),
  reason: z.string().trim().max(240).optional(),
});

const updateBotConfigSchema = z.object({
  enabled: z.boolean().optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
  maxCapPercent: z.number().min(0.1).max(0.65).optional(),
});

const announcementSchema = z.object({
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(5).max(1000),
  severity: z.enum(['info', 'warning', 'critical', 'success']).optional().default('info'),
  targetAudience: z.enum(['all', 'registered', 'guests', 'admins']).optional().default('all'),
  status: z.enum(['draft', 'scheduled', 'published', 'disabled']).optional().default('draft'),
  scheduledAt: z.string().datetime().nullable().optional(),
});

const updatePermissionsSchema = z.object({
  permissionIds: z.array(z.string().trim().min(1).max(64)).max(64),
});

function csvCell(value) {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

function toCsv(headers, rows) {
  const headLine = headers.map(csvCell).join(',');
  const bodyLines = rows.map((r) => headers.map((h) => csvCell(r[h])).join(','));
  return [headLine, ...bodyLines].join('\n');
}

function sendReport(res, { format, filename, headers, rows, meta = {} }) {
  if (format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
    return res.send(toCsv(headers, rows));
  }
  return res.json({ headers, rows, count: rows.length, meta });
}

function dayKey(ts) {
  if (!ts) return null;
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

export function createAdminPlatformRoutes({ db, auth, wsHub = null, config = {} }) {
  const router = express.Router();

  // Base guard for all /admin/* platform routes
  router.use('/admin', auth.authenticate, auth.requireRole('super_admin', 'admin', 'moderator', 'analyst', 'support'));

  // ── 1. Dashboard Overview (14 real KPIs + feeds) ────────────────────────────
  router.get(
    '/admin/dashboard',
    auth.requirePermission('dashboard.read'),
    asyncHandler(async (_req, res) => {
      const now = Date.now();
      const since24h = new Date(now - 24 * 60 * 60 * 1000).toISOString();
      const since7d = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();

      const [
        usersAll,
        usersActive,
        usersNew,
        playersAll,
        playersActive,
        teamsAll,
        auctionsAll,
        auctionsLive,
        auctionsWaiting,
        auctionsCompleted,
        soldCnt,
        unsoldCnt,
        txCnt,
        pendingFbCnt,
        recentUsersRes,
        recentAuctionsRes,
        recentAuditsRes,
        recentPlayersRes,
        activeRoomsRes,
      ] = await Promise.all([
        db.query('SELECT COUNT(*)::int AS cnt FROM users'),
        db.query('SELECT COUNT(*)::int AS cnt FROM users WHERE last_login_at >= $1', [since24h]),
        db.query('SELECT COUNT(*)::int AS cnt FROM users WHERE created_at >= $1', [since7d]),
        db.query('SELECT COUNT(*)::int AS cnt FROM players'),
        db.query('SELECT COUNT(*)::int AS cnt FROM players WHERE is_archived = FALSE AND is_available = TRUE'),
        db.query('SELECT COUNT(*)::int AS cnt FROM teams WHERE is_archived = FALSE'),
        db.query('SELECT COUNT(*)::int AS cnt FROM auctions'),
        db.query("SELECT COUNT(*)::int AS cnt FROM auctions WHERE status IN ('active', 'paused')"),
        db.query("SELECT COUNT(*)::int AS cnt FROM auctions WHERE status = 'waiting'"),
        db.query("SELECT COUNT(*)::int AS cnt FROM auctions WHERE status = 'completed'"),
        db.query("SELECT COUNT(*)::int AS cnt FROM auction_results WHERE status = 'sold'"),
        db.query("SELECT COUNT(*)::int AS cnt FROM auction_results WHERE status = 'unsold'"),
        db.query('SELECT COUNT(*)::int AS cnt FROM team_purse_transactions'),
        db.query("SELECT COUNT(*)::int AS cnt FROM feedbacks WHERE status IN ('new', 'in_progress')"),
        db.query(
          `SELECT id, display_name, email, is_guest, is_active, created_at
           FROM users ORDER BY created_at DESC LIMIT 6`
        ),
        db.query(
          `SELECT id, host_name, auction_type, status, is_public, created_at
           FROM auctions ORDER BY created_at DESC LIMIT 6`
        ),
        db.query(
          `SELECT id, actor_user_id, action, target_type, target_id, result, created_at
           FROM audit_logs ORDER BY created_at DESC LIMIT 8`
        ),
        db.query(
          `SELECT id, name, country, role, base_price_cr, is_archived, created_at
           FROM players ORDER BY created_at DESC LIMIT 6`
        ),
        db.query(
          `SELECT id, host_name, auction_type, status, is_public, last_activity_at
           FROM auctions WHERE status IN ('waiting', 'active', 'paused')
           ORDER BY last_activity_at DESC LIMIT 10`
        ),
      ]);

      const wsStats = wsHub?.getStats?.() || { connectedClients: 0, activeRoomsSubscribed: 0 };

      res.json({
        kpis: {
          totalRegisteredUsers: usersAll.rows[0]?.cnt || 0,
          activeUsers24h: usersActive.rows[0]?.cnt || 0,
          newUsers7d: usersNew.rows[0]?.cnt || 0,
          totalPlayers: playersAll.rows[0]?.cnt || 0,
          activePlayers: playersActive.rows[0]?.cnt || 0,
          totalTeams: teamsAll.rows[0]?.cnt || 0,
          totalAuctionRooms: auctionsAll.rows[0]?.cnt || 0,
          liveAuctionRooms: auctionsLive.rows[0]?.cnt || 0,
          waitingRooms: auctionsWaiting.rows[0]?.cnt || 0,
          completedAuctions: auctionsCompleted.rows[0]?.cnt || 0,
          soldPlayers: soldCnt.rows[0]?.cnt || 0,
          unsoldPlayers: unsoldCnt.rows[0]?.cnt || 0,
          totalAuctionTransactions: txCnt.rows[0]?.cnt || 0,
          pendingModerationReports: pendingFbCnt.rows[0]?.cnt || 0,
          systemStatus: 'ok',
          connectedWsClients: wsStats.connectedClients || 0,
        },
        recentRegistrations: recentUsersRes.rows,
        recentAuctions: recentAuctionsRes.rows,
        recentAdminActivity: recentAuditsRes.rows,
        latestPlayers: recentPlayersRes.rows,
        activeRooms: activeRoomsRes.rows,
        serverTime: now,
      });
    })
  );

  // ── 2. Real-Data Analytics (User, Auction, Player, Team, AI) ────────────────
  router.get(
    '/admin/analytics',
    auth.requirePermission('analytics.read'),
    asyncHandler(async (req, res) => {
      const days = Math.min(365, Math.max(1, parseInt(String(req.query.days || '30'), 10) || 30));
      const fromParam = req.query.from ? new Date(String(req.query.from)) : null;
      const toParam = req.query.to ? new Date(String(req.query.to)) : null;
      const hasCustomRange = fromParam && !Number.isNaN(fromParam.getTime()) && toParam && !Number.isNaN(toParam.getTime());
      const sinceMs = hasCustomRange ? fromParam.getTime() : Date.now() - days * 24 * 60 * 60 * 1000;
      const untilMs = hasCustomRange ? toParam.getTime() + 86400_000 : Date.now() + 1000;
      const sinceIso = new Date(sinceMs).toISOString();

      const [usersRes, auctionsRes, playersRes, resultsRes, participantsRes, bidsRes] = await Promise.all([
        db.query('SELECT id, is_guest, created_at, last_login_at FROM users'),
        db.query('SELECT id, status, auction_type, is_public, created_at, started_at, completed_at FROM auctions'),
        db.query('SELECT id, name, role, country, base_price_cr, is_archived, is_available FROM players'),
        db.query('SELECT auction_id, player_id, winning_team_id, status, final_price_cr, finalized_at FROM auction_results'),
        db.query('SELECT auction_id, team_id, participant_name, is_bot, budget_remaining_cr, spent_cr, squad_count, overseas_count FROM auction_participants'),
        db.query('SELECT auction_id, participant_id, team_id, bid_amount_cr, created_at FROM bids'),
      ]);

      const users = usersRes.rows;
      const now = Date.now();
      const dau = users.filter((u) => u.last_login_at && now - new Date(u.last_login_at).getTime() <= 86400_000).length;
      const wau = users.filter((u) => u.last_login_at && now - new Date(u.last_login_at).getTime() <= 7 * 86400_000).length;
      const mau = users.filter((u) => u.last_login_at && now - new Date(u.last_login_at).getTime() <= 30 * 86400_000).length;
      const guestUsers = users.filter((u) => u.is_guest).length;
      const userTrendMap = new Map();
      for (const u of users) {
        if (u.created_at && new Date(u.created_at).getTime() >= sinceMs && new Date(u.created_at).getTime() <= untilMs) {
          const dk = dayKey(u.created_at);
          if (dk) userTrendMap.set(dk, (userTrendMap.get(dk) || 0) + 1);
        }
      }

      const auctions = auctionsRes.rows;
      const auctionStatusCounts = {};
      const auctionTrendMap = new Map();
      let durationTotalMin = 0;
      let durationCount = 0;
      for (const a of auctions) {
        auctionStatusCounts[a.status] = (auctionStatusCounts[a.status] || 0) + 1;
        if (a.created_at && new Date(a.created_at).getTime() >= sinceMs && new Date(a.created_at).getTime() <= untilMs) {
          const dk = dayKey(a.created_at);
          if (dk) auctionTrendMap.set(dk, (auctionTrendMap.get(dk) || 0) + 1);
        }
        if (a.started_at && a.completed_at) {
          const dur = (new Date(a.completed_at).getTime() - new Date(a.started_at).getTime()) / 60000;
          if (dur > 0 && dur < 24 * 60) {
            durationTotalMin += dur;
            durationCount += 1;
          }
        }
      }
      const completedCount = auctionStatusCounts.completed || 0;
      const completionRate = auctions.length > 0 ? Math.round((completedCount / auctions.length) * 1000) / 10 : 0;

      const players = playersRes.rows;
      const roleCounts = {};
      const countryCounts = {};
      for (const p of players) {
        roleCounts[p.role || 'Unknown'] = (roleCounts[p.role || 'Unknown'] || 0) + 1;
        countryCounts[p.country || 'IND'] = (countryCounts[p.country || 'IND'] || 0) + 1;
      }

      const soldResults = resultsRes.rows.filter((r) => r.status === 'sold');
      const unsoldResults = resultsRes.rows.filter((r) => r.status === 'unsold');
      const prices = soldResults.map((r) => Number(r.final_price_cr || 0)).filter((n) => n > 0);
      const highestPrice = prices.length ? Math.max(...prices) : 0;
      const lowestPrice = prices.length ? Math.min(...prices) : 0;
      const avgPrice = prices.length ? Math.round((prices.reduce((a, b) => a + b, 0) / prices.length) * 100) / 100 : 0;

      // Team spending & AI vs Human breakdown
      const teamMap = new Map();
      const botPartIds = new Set();
      let botParticipants = 0;
      let humanParticipants = 0;
      let botSpent = 0;
      let humanSpent = 0;
      let botAcquisitions = 0;
      let humanAcquisitions = 0;

      for (const p of participantsRes.rows) {
        const spent = Number(p.spent_cr || 0);
        const rem = Number(p.budget_remaining_cr || 0);
        const squadCnt = Number(p.squad_count || 0);
        const cur = teamMap.get(p.team_id) || { teamId: p.team_id, totalSpentCr: 0, totalRemainingCr: 0, playersSigned: 0, overseasSigned: 0, appearances: 0 };
        cur.totalSpentCr = Math.round((cur.totalSpentCr + spent) * 100) / 100;
        cur.totalRemainingCr = Math.round((cur.totalRemainingCr + rem) * 100) / 100;
        cur.playersSigned += squadCnt;
        cur.overseasSigned += Number(p.overseas_count || 0);
        cur.appearances += 1;
        teamMap.set(p.team_id, cur);

        if (p.is_bot) {
          botPartIds.add(`${p.auction_id}:${p.team_id}`);
          botParticipants += 1;
          botSpent += spent;
          botAcquisitions += squadCnt;
        } else {
          humanParticipants += 1;
          humanSpent += spent;
          humanAcquisitions += squadCnt;
        }
      }

      let aiBids = 0;
      let humanBids = 0;
      for (const b of bidsRes.rows) {
        if (String(b.participant_id || '').startsWith('bot_') || botPartIds.has(`${b.auction_id}:${b.team_id}`)) {
          aiBids += 1;
        } else {
          humanBids += 1;
        }
      }

      const sortEntries = (obj, limit = 12) =>
        Object.entries(obj)
          .map(([label, value]) => ({ label, value }))
          .sort((a, b) => b.value - a.value)
          .slice(0, limit);

      res.json({
        rangeDays: days,
        since: sinceIso,
        note: 'All spending figures represent virtual auction purse values in INR Crores (Cr), not real revenue.',
        users: {
          total: users.length,
          registered: users.length - guestUsers,
          guests: guestUsers,
          dau,
          wau,
          mau,
          trend: Array.from(userTrendMap.entries())
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([date, count]) => ({ date, count })),
        },
        auctions: {
          total: auctions.length,
          byStatus: auctionStatusCounts,
          completionRatePct: completionRate,
          avgDurationMin: durationCount ? Math.round((durationTotalMin / durationCount) * 10) / 10 : 0,
          avgParticipants: auctions.length ? Math.round((participantsRes.rows.length / auctions.length) * 10) / 10 : 0,
          trend: Array.from(auctionTrendMap.entries())
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([date, count]) => ({ date, count })),
        },
        players: {
          total: players.length,
          active: players.filter((p) => !p.is_archived && p.is_available).length,
          archived: players.filter((p) => p.is_archived).length,
          soldEvents: soldResults.length,
          unsoldEvents: unsoldResults.length,
          highestSoldCr: highestPrice,
          lowestSoldCr: lowestPrice,
          avgSoldCr: avgPrice,
          byRole: sortEntries(roleCounts, 10),
          byCountry: sortEntries(countryCounts, 10),
        },
        teams: Array.from(teamMap.values()).sort((a, b) => b.totalSpentCr - a.totalSpentCr),
        aiVsHuman: {
          ai: {
            participants: botParticipants,
            bids: aiBids,
            acquisitions: botAcquisitions,
            virtualSpentCr: Math.round(botSpent * 100) / 100,
          },
          human: {
            participants: humanParticipants,
            bids: humanBids,
            acquisitions: humanAcquisitions,
            virtualSpentCr: Math.round(humanSpent * 100) / 100,
          },
        },
      });
    })
  );

  // ── 3. Complete Player Management CRUD + Archive/Restore + CSV Import/Export ─
  router.get(
    '/admin/players',
    auth.requirePermission('players.read'),
    asyncHandler(async (req, res) => {
      const q = String(req.query.q || '').trim().toLowerCase();
      const role = String(req.query.role || 'all');
      const country = String(req.query.country || 'all').toUpperCase();
      const status = String(req.query.status || 'all'); // all | active | archived | unavailable
      const sort = String(req.query.sort || 'price_desc');
      const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '20'), 10) || 20));

      const rowsRes = await db.query(
        `SELECT p.*, ps.matches, ps.runs, ps.wickets, ps.batting_average, ps.strike_rate, ps.economy, ps.highest_score
         FROM players p
         LEFT JOIN player_statistics ps ON ps.player_id = p.id`
      );
      let list = rowsRes.rows;

      if (q) {
        list = list.filter(
          (p) =>
            String(p.name || '').toLowerCase().includes(q) ||
            String(p.id || '').toLowerCase().includes(q) ||
            String(p.country || '').toLowerCase().includes(q)
        );
      }
      if (role && role !== 'all' && role !== 'All') {
        list = list.filter((p) => {
          const r = String(p.role || '').toLowerCase();
          if (role.toLowerCase() === 'batsman' || role.toLowerCase() === 'batter') {
            return r === 'batsman' || r === 'batter';
          }
          return r === role.toLowerCase();
        });
      }
      if (country && country !== 'ALL') {
        list = list.filter((p) => String(p.country || '').toUpperCase() === country);
      }
      if (status === 'active') list = list.filter((p) => !p.is_archived && p.is_available);
      if (status === 'archived') list = list.filter((p) => p.is_archived);
      if (status === 'unavailable') list = list.filter((p) => !p.is_archived && !p.is_available);

      if (sort === 'name_asc') list.sort((a, b) => String(a.name).localeCompare(String(b.name)));
      else if (sort === 'rating_desc') list.sort((a, b) => Number(b.overall_rating || 0) - Number(a.overall_rating || 0));
      else if (sort === 'price_asc') list.sort((a, b) => Number(a.base_price_cr || 0) - Number(b.base_price_cr || 0));
      else list.sort((a, b) => Number(b.base_price_cr || 0) - Number(a.base_price_cr || 0));

      const total = list.length;
      const offset = (page - 1) * limit;
      const items = list.slice(offset, offset + limit);

      res.json({
        data: items,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    })
  );

  router.get(
    '/admin/players/export',
    auth.requirePermission('reports.export'),
    asyncHandler(async (req, res) => {
      const format = req.query.format === 'json' ? 'json' : 'csv';
      const rowsRes = await db.query(
        `SELECT p.id, p.name, p.country, p.role, p.batting_style, p.bowling_style, p.age,
                p.base_price_cr, p.pool, p.is_overseas, p.is_available, p.is_archived, p.overall_rating,
                ps.matches, ps.runs, ps.wickets, ps.batting_average, ps.strike_rate, ps.economy
         FROM players p
         LEFT JOIN player_statistics ps ON ps.player_id = p.id
         ORDER BY p.name ASC`
      );
      const headers = [
        'id', 'name', 'country', 'role', 'batting_style', 'bowling_style', 'age',
        'base_price_cr', 'pool', 'is_overseas', 'is_available', 'is_archived',
        'overall_rating', 'matches', 'runs', 'wickets', 'batting_average', 'strike_rate', 'economy',
      ];
      return sendReport(res, { format, filename: 'ipl-auction-players', headers, rows: rowsRes.rows });
    })
  );

  router.get(
    '/admin/players/import-jobs',
    auth.requirePermission('players.read'),
    asyncHandler(async (_req, res) => {
      const rows = await db.query('SELECT * FROM player_import_jobs ORDER BY created_at DESC LIMIT 30');
      res.json({ data: rows.rows });
    })
  );

  router.post(
    '/admin/players/import',
    auth.requirePermission('players.create'),
    validateBody(bulkImportSchema),
    asyncHandler(async (req, res) => {
      const { filename, dryRun, rows } = req.body;
      const existingRes = await db.query('SELECT id, name, country FROM players');
      const existingIds = new Set(existingRes.rows.map((r) => String(r.id).toLowerCase()));
      const existingKeys = new Set(
        existingRes.rows.map((r) => `${String(r.name).trim().toLowerCase()}|${String(r.country).trim().toUpperCase()}`)
      );

      const seenBatchKeys = new Set();
      const validRows = [];
      const errors = [];
      let skippedCount = 0;

      for (let i = 0; i < rows.length; i += 1) {
        const raw = rows[i] || {};
        const name = String(raw.name || '').trim();
        const country = String(raw.country || 'IND').trim().toUpperCase();
        const roleRaw = String(raw.role || '').trim();
        const role = roleRaw === 'Batter' ? 'Batsman' : roleRaw;
        const basePriceCr = Number(raw.basePriceCr ?? raw.base_price_cr ?? 0);
        const overallRating = Number(raw.overallRating ?? raw.overall_rating ?? 75);
        const requestedId = raw.id ? String(raw.id).trim() : null;

        if (!name || name.length < 2) {
          errors.push({ row: i + 1, reason: 'Player name is required (min 2 chars).' });
          continue;
        }
        if (!['Batsman', 'Bowler', 'All-Rounder', 'Wicket-Keeper'].includes(role)) {
          errors.push({ row: i + 1, reason: `Invalid role "${roleRaw}".` });
          continue;
        }
        if (!Number.isFinite(basePriceCr) || basePriceCr < 0.1 || basePriceCr > 25) {
          errors.push({ row: i + 1, reason: `Invalid basePriceCr "${raw.basePriceCr ?? raw.base_price_cr}".` });
          continue;
        }

        const dedupeKey = `${name.toLowerCase()}|${country}`;
        if ((requestedId && existingIds.has(requestedId.toLowerCase())) || existingKeys.has(dedupeKey) || seenBatchKeys.has(dedupeKey)) {
          skippedCount += 1;
          errors.push({ row: i + 1, reason: `Duplicate skipped: ${name} (${country}) already exists.` });
          continue;
        }
        seenBatchKeys.add(dedupeKey);
        validRows.push({
          id: requestedId || `ply_${crypto.randomUUID().slice(0, 8)}`,
          name,
          country,
          role,
          basePriceCr,
          pool: String(raw.pool || 'General').trim() || 'General',
          battingStyle: raw.battingStyle || raw.batting_style || null,
          bowlingStyle: raw.bowlingStyle || raw.bowling_style || null,
          overallRating: Number.isFinite(overallRating) ? Math.min(100, Math.max(40, overallRating)) : 75,
        });
      }

      if (!dryRun && validRows.length > 0) {
        await withTransaction(db, async (client) => {
          for (const p of validRows) {
            await client.query(
              `INSERT INTO players (
                 id, name, country, role, batting_style, bowling_style, base_price_cr,
                 pool, is_overseas, is_available, is_archived, overall_rating
               ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE, FALSE, $10)`,
              [
                p.id,
                p.name,
                p.country,
                p.role,
                p.battingStyle,
                p.bowlingStyle,
                p.basePriceCr,
                p.pool,
                p.country !== 'IND',
                p.overallRating,
              ]
            );
            await client.query('INSERT INTO player_statistics (player_id) VALUES ($1) ON CONFLICT DO NOTHING', [p.id]);
          }
          await client.query(
            `INSERT INTO player_import_jobs (id, actor_user_id, filename, total_rows, imported_count, skipped_count, failed_count, errors)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
            [
              `imp_${crypto.randomUUID().slice(0, 10)}`,
              req.user.id,
              filename,
              rows.length,
              validRows.length,
              skippedCount,
              errors.length - skippedCount,
              JSON.stringify(errors.slice(0, 100)),
            ]
          );
        });
        await recordAuditLog(db, {
          actorUserId: req.user.id,
          action: 'admin.player.bulk_import',
          targetType: 'player_import',
          targetId: filename,
          afterState: { imported: validRows.length, skipped: skippedCount, failed: errors.length - skippedCount },
          ipAddress: req.ip,
        });
      }

      res.status(dryRun ? 200 : 201).json({
        dryRun,
        totalRows: rows.length,
        validCount: validRows.length,
        importedCount: dryRun ? 0 : validRows.length,
        skippedCount,
        failedCount: errors.length - skippedCount,
        preview: validRows.slice(0, 20),
        errors,
      });
    })
  );

  router.post(
    '/admin/players/bulk-status',
    auth.requirePermission('players.update'),
    validateBody(
      z.object({
        playerIds: z.array(z.string().trim().min(1).max(64)).min(1).max(200),
        action: z.enum(['activate', 'deactivate', 'archive', 'restore']),
      })
    ),
    asyncHandler(async (req, res) => {
      const { playerIds, action } = req.body;
      if ((action === 'archive' || action === 'restore') && !req.user.roles.includes('super_admin') && !req.user.permissions.includes('players.archive')) {
        throw new HttpError(403, 'Forbidden: missing players.archive', 'FORBIDDEN');
      }
      let updatedCount = 0;
      await withTransaction(db, async (client) => {
        for (const id of playerIds) {
          let sql = 'UPDATE players SET is_available = TRUE, updated_at = NOW() WHERE id = $1 RETURNING id';
          if (action === 'deactivate') sql = 'UPDATE players SET is_available = FALSE, updated_at = NOW() WHERE id = $1 RETURNING id';
          if (action === 'archive') sql = 'UPDATE players SET is_archived = TRUE, is_available = FALSE, archived_at = NOW(), updated_at = NOW() WHERE id = $1 RETURNING id';
          if (action === 'restore') sql = 'UPDATE players SET is_archived = FALSE, is_available = TRUE, archived_at = NULL, updated_at = NOW() WHERE id = $1 RETURNING id';
          const r = await client.query(sql, [id]);
          if (r.rows.length > 0) updatedCount += 1;
        }
      });
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: `admin.player.bulk_${action}`,
        targetType: 'player',
        targetId: `${updatedCount}_players`,
        afterState: { action, requested: playerIds.length, updatedCount },
        ipAddress: req.ip,
      });
      res.json({ success: true, action, updatedCount });
    })
  );

  router.post(
    '/admin/players',
    auth.requirePermission('players.create'),
    validateBody(adminCreatePlayerSchema),
    asyncHandler(async (req, res) => {
      const p = req.body;
      const country = p.country.toUpperCase();
      const dupRes = await db.query(
        'SELECT id FROM players WHERE LOWER(name) = LOWER($1) AND UPPER(country) = $2 LIMIT 1',
        [p.name, country]
      );
      if (dupRes.rows.length > 0) {
        throw new HttpError(409, `Duplicate player: ${p.name} (${country}) already exists.`, 'DUPLICATE_PLAYER');
      }
      const playerId = p.id || `ply_${crypto.randomUUID().slice(0, 8)}`;
      const created = await withTransaction(db, async (client) => {
        const resPlayer = await client.query(
          `INSERT INTO players (
             id, name, country, role, batting_style, bowling_style, age,
             base_price_cr, pool, image_url, is_overseas, is_available, is_archived,
             is_legend, overall_rating, retained_team_id, retained_price_cr
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,FALSE,$13,$14,$15,$16)
           RETURNING *`,
          [
            playerId,
            p.name,
            country,
            p.role,
            p.battingStyle || null,
            p.bowlingStyle || null,
            p.age ?? null,
            p.basePriceCr,
            p.pool,
            p.imageUrl || null,
            country !== 'IND',
            p.isAvailable ?? true,
            p.isLegend ?? false,
            p.overallRating,
            p.retainedTeamId ? p.retainedTeamId.toUpperCase() : null,
            p.retainedPriceCr ?? null,
          ]
        );
        const s = p.stats || {};
        await client.query(
          `INSERT INTO player_statistics (player_id, matches, runs, wickets, batting_average, strike_rate, economy, highest_score)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
          [playerId, s.matches || 0, s.runs || 0, s.wickets || 0, s.battingAverage || 0, s.strikeRate || 0, s.economy || 0, s.highestScore || null]
        );
        return resPlayer.rows[0];
      });
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.player.create',
        targetType: 'player',
        targetId: playerId,
        afterState: { name: created.name, role: created.role, country: created.country, basePriceCr: Number(created.base_price_cr) },
        ipAddress: req.ip,
      });
      res.status(201).json({ data: created });
    })
  );

  router.patch(
    '/admin/players/:id',
    auth.requirePermission('players.update'),
    validateBody(adminUpdatePlayerSchema),
    asyncHandler(async (req, res) => {
      const p = req.body;
      const curRes = await db.query('SELECT * FROM players WHERE id = $1 LIMIT 1', [req.params.id]);
      const cur = curRes.rows[0];
      if (!cur) throw new HttpError(404, 'Player not found', 'NOT_FOUND');

      const nextCountry = (p.country || cur.country).toUpperCase();
      const updated = await withTransaction(db, async (client) => {
        const resUpd = await client.query(
          `UPDATE players SET
             name = $2, country = $3, role = $4, batting_style = $5, bowling_style = $6, age = $7,
             base_price_cr = $8, pool = $9, image_url = $10, is_overseas = $11, is_available = $12,
             is_legend = $13, overall_rating = $14, retained_team_id = $15, retained_price_cr = $16,
             updated_at = NOW()
           WHERE id = $1 RETURNING *`,
          [
            cur.id,
            p.name ?? cur.name,
            nextCountry,
            p.role ?? cur.role,
            p.battingStyle !== undefined ? p.battingStyle : cur.batting_style,
            p.bowlingStyle !== undefined ? p.bowlingStyle : cur.bowling_style,
            p.age !== undefined ? p.age : cur.age,
            p.basePriceCr ?? cur.base_price_cr,
            p.pool ?? cur.pool,
            p.imageUrl !== undefined ? p.imageUrl : cur.image_url,
            nextCountry !== 'IND',
            p.isAvailable !== undefined ? p.isAvailable : cur.is_available,
            p.isLegend !== undefined ? p.isLegend : cur.is_legend,
            p.overallRating ?? cur.overall_rating,
            p.retainedTeamId !== undefined ? (p.retainedTeamId ? p.retainedTeamId.toUpperCase() : null) : cur.retained_team_id,
            p.retainedPriceCr !== undefined ? p.retainedPriceCr : cur.retained_price_cr,
          ]
        );
        if (p.stats) {
          const s = p.stats;
          await client.query(
            `UPDATE player_statistics SET
               matches = COALESCE($2, matches), runs = COALESCE($3, runs), wickets = COALESCE($4, wickets),
               batting_average = COALESCE($5, batting_average), strike_rate = COALESCE($6, strike_rate),
               economy = COALESCE($7, economy), highest_score = COALESCE($8, highest_score), updated_at = NOW()
             WHERE player_id = $1`,
            [cur.id, s.matches ?? null, s.runs ?? null, s.wickets ?? null, s.battingAverage ?? null, s.strikeRate ?? null, s.economy ?? null, s.highestScore ?? null]
          );
        }
        return resUpd.rows[0];
      });
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.player.update',
        targetType: 'player',
        targetId: cur.id,
        beforeState: { name: cur.name, role: cur.role, basePriceCr: Number(cur.base_price_cr) },
        afterState: { name: updated.name, role: updated.role, basePriceCr: Number(updated.base_price_cr) },
        ipAddress: req.ip,
      });
      res.json({ data: updated });
    })
  );

  router.post(
    '/admin/players/:id/archive',
    auth.requirePermission('players.archive'),
    asyncHandler(async (req, res) => {
      const upd = await db.query(
        'UPDATE players SET is_archived = TRUE, is_available = FALSE, archived_at = NOW(), updated_at = NOW() WHERE id = $1 RETURNING *',
        [req.params.id]
      );
      if (!upd.rows[0]) throw new HttpError(404, 'Player not found', 'NOT_FOUND');
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.player.archive',
        targetType: 'player',
        targetId: req.params.id,
        ipAddress: req.ip,
      });
      res.json({ data: upd.rows[0] });
    })
  );

  router.post(
    '/admin/players/:id/restore',
    auth.requirePermission('players.archive'),
    asyncHandler(async (req, res) => {
      const upd = await db.query(
        'UPDATE players SET is_archived = FALSE, is_available = TRUE, archived_at = NULL, updated_at = NOW() WHERE id = $1 RETURNING *',
        [req.params.id]
      );
      if (!upd.rows[0]) throw new HttpError(404, 'Player not found', 'NOT_FOUND');
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.player.restore',
        targetType: 'player',
        targetId: req.params.id,
        ipAddress: req.ip,
      });
      res.json({ data: upd.rows[0] });
    })
  );

  router.delete(
    '/admin/players/:id',
    auth.requirePermission('players.archive'),
    asyncHandler(async (req, res) => {
      const [bidRef, resRef] = await Promise.all([
        db.query('SELECT COUNT(*)::int AS cnt FROM bids WHERE player_id = $1', [req.params.id]),
        db.query('SELECT COUNT(*)::int AS cnt FROM auction_results WHERE player_id = $1', [req.params.id]),
      ]);
      const refs = (bidRef.rows[0]?.cnt || 0) + (resRef.rows[0]?.cnt || 0);
      if (refs > 0) {
        throw new HttpError(
          409,
          'This player appears in historical auction bids/results and cannot be hard-deleted. Archive instead to preserve history.',
          'PLAYER_HAS_HISTORY'
        );
      }
      const del = await db.query('DELETE FROM players WHERE id = $1 RETURNING id, name', [req.params.id]);
      if (del.rows.length === 0) throw new HttpError(404, 'Player not found', 'NOT_FOUND');
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.player.delete',
        targetType: 'player',
        targetId: req.params.id,
        beforeState: { name: del.rows[0].name },
        ipAddress: req.ip,
      });
      res.json({ success: true, id: req.params.id });
    })
  );

  // ── 4. Team Management CRUD + Archive/Restore + Details ─────────────────────
  router.get(
    '/admin/teams',
    auth.requirePermission('teams.read'),
    asyncHandler(async (_req, res) => {
      const [teamsRes, statsRes] = await Promise.all([
        db.query('SELECT * FROM teams ORDER BY id ASC'),
        db.query(
          `SELECT team_id,
                  COUNT(*)::int AS appearances,
                  COALESCE(SUM(squad_count), 0)::int AS total_players_signed,
                  COALESCE(SUM(spent_cr), 0) AS total_spent_cr,
                  COALESCE(SUM(budget_remaining_cr), 0) AS total_remaining_cr
           FROM auction_participants GROUP BY team_id`
        ),
      ]);
      const statsMap = new Map(statsRes.rows.map((s) => [s.team_id, s]));
      res.json({
        data: teamsRes.rows.map((t) => {
          const st = statsMap.get(t.id);
          return {
            ...t,
            stats: {
              appearances: st?.appearances || 0,
              totalPlayersSigned: st?.total_players_signed || 0,
              totalSpentCr: Number(st?.total_spent_cr || 0),
              totalRemainingCr: Number(st?.total_remaining_cr || 0),
            },
          };
        }),
      });
    })
  );

  router.get(
    '/admin/teams/:id/details',
    auth.requirePermission('teams.read'),
    asyncHandler(async (req, res) => {
      const id = req.params.id.toUpperCase();
      const teamRes = await db.query('SELECT * FROM teams WHERE id = $1 LIMIT 1', [id]);
      const team = teamRes.rows[0];
      if (!team) throw new HttpError(404, 'Team not found', 'NOT_FOUND');
      const [retainedRes, histRes] = await Promise.all([
        db.query('SELECT id, name, role, country, base_price_cr, retained_price_cr FROM players WHERE retained_team_id = $1 AND is_archived = FALSE ORDER BY retained_price_cr DESC NULLS LAST', [id]),
        db.query(
          `SELECT ap.auction_id, ap.participant_name, ap.is_bot, ap.spent_cr, ap.budget_remaining_cr, ap.squad_count, ap.overseas_count, a.status, a.auction_type, a.created_at
           FROM auction_participants ap
           JOIN auctions a ON a.id = ap.auction_id
           WHERE ap.team_id = $1 ORDER BY a.created_at DESC LIMIT 20`,
          [id]
        ),
      ]);
      res.json({ team, retainedPlayers: retainedRes.rows, recentAuctions: histRes.rows });
    })
  );

  router.post(
    '/admin/teams',
    auth.requirePermission('teams.manage'),
    validateBody(teamSchema),
    asyncHandler(async (req, res) => {
      const t = req.body;
      const id = t.id.toUpperCase();
      const dup = await db.query('SELECT id FROM teams WHERE id = $1 LIMIT 1', [id]);
      if (dup.rows.length > 0) throw new HttpError(409, `Team ${id} already exists.`, 'DUPLICATE_TEAM');
      const ins = await db.query(
        `INSERT INTO teams (id, short_name, full_name, bot_coach_name, primary_color, accent_color, text_color, logo_path, slogan, is_archived)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,FALSE) RETURNING *`,
        [id, t.shortName.toUpperCase(), t.fullName, t.botCoachName, t.primaryColor, t.accentColor, t.textColor, t.logoPath || null, t.slogan || null]
      );
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.team.create',
        targetType: 'team',
        targetId: id,
        afterState: { fullName: t.fullName },
        ipAddress: req.ip,
      });
      res.status(201).json({ data: ins.rows[0] });
    })
  );

  router.patch(
    '/admin/teams/:id',
    auth.requirePermission('teams.manage'),
    validateBody(teamPatchSchema),
    asyncHandler(async (req, res) => {
      const id = req.params.id.toUpperCase();
      const curRes = await db.query('SELECT * FROM teams WHERE id = $1 LIMIT 1', [id]);
      const cur = curRes.rows[0];
      if (!cur) throw new HttpError(404, 'Team not found', 'NOT_FOUND');
      const t = req.body;
      const upd = await db.query(
        `UPDATE teams SET
           short_name = $2, full_name = $3, bot_coach_name = $4, primary_color = $5,
           accent_color = $6, text_color = $7, logo_path = $8, slogan = $9, updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [
          id,
          t.shortName ? t.shortName.toUpperCase() : cur.short_name,
          t.fullName ?? cur.full_name,
          t.botCoachName ?? cur.bot_coach_name,
          t.primaryColor ?? cur.primary_color,
          t.accentColor ?? cur.accent_color,
          t.textColor ?? cur.text_color,
          t.logoPath !== undefined ? t.logoPath : cur.logo_path,
          t.slogan !== undefined ? t.slogan : cur.slogan,
        ]
      );
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.team.update',
        targetType: 'team',
        targetId: id,
        beforeState: { fullName: cur.full_name },
        afterState: { fullName: upd.rows[0].full_name },
        ipAddress: req.ip,
      });
      res.json({ data: upd.rows[0] });
    })
  );

  router.post(
    '/admin/teams/:id/archive',
    auth.requirePermission('teams.manage'),
    asyncHandler(async (req, res) => {
      const id = req.params.id.toUpperCase();
      const upd = await db.query(
        'UPDATE teams SET is_archived = TRUE, archived_at = NOW(), updated_at = NOW() WHERE id = $1 RETURNING *',
        [id]
      );
      if (!upd.rows[0]) throw new HttpError(404, 'Team not found', 'NOT_FOUND');
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.team.archive',
        targetType: 'team',
        targetId: id,
        ipAddress: req.ip,
      });
      res.json({ data: upd.rows[0] });
    })
  );

  router.post(
    '/admin/teams/:id/restore',
    auth.requirePermission('teams.manage'),
    asyncHandler(async (req, res) => {
      const id = req.params.id.toUpperCase();
      const upd = await db.query(
        'UPDATE teams SET is_archived = FALSE, archived_at = NULL, updated_at = NOW() WHERE id = $1 RETURNING *',
        [id]
      );
      if (!upd.rows[0]) throw new HttpError(404, 'Team not found', 'NOT_FOUND');
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.team.restore',
        targetType: 'team',
        targetId: id,
        ipAddress: req.ip,
      });
      res.json({ data: upd.rows[0] });
    })
  );

  // ── 5. User Details, Suspend & Reactivate ───────────────────────────────────
  router.get(
    '/admin/users/:id',
    auth.requirePermission('users.read'),
    asyncHandler(async (req, res) => {
      const userRes = await db.query(
        `SELECT u.id, u.email, u.display_name, u.auth_provider, u.is_guest, u.is_active,
                u.suspended_reason, u.suspended_at, u.last_login_at, u.created_at,
                p.favorite_team_id, p.theme_preference, p.preferred_platform, p.notifications_enabled
         FROM users u
         LEFT JOIN user_profiles p ON p.user_id = u.id
         WHERE u.id = $1 LIMIT 1`,
        [req.params.id]
      );
      const user = userRes.rows[0];
      if (!user) throw new HttpError(404, 'User not found', 'NOT_FOUND');
      const [rolesRes, histRes] = await Promise.all([
        db.query('SELECT role_id FROM user_roles WHERE user_id = $1', [user.id]),
        db.query(
          `SELECT ap.auction_id, ap.team_id, ap.spent_cr, ap.budget_remaining_cr, ap.squad_count, ap.joined_at, a.status, a.auction_type
           FROM auction_participants ap
           JOIN auctions a ON a.id = ap.auction_id
           WHERE ap.user_id = $1 ORDER BY ap.joined_at DESC LIMIT 20`,
          [user.id]
        ),
      ]);
      res.json({ data: { ...user, roles: rolesRes.rows.map((r) => r.role_id), history: histRes.rows } });
    })
  );

  router.post(
    '/admin/users/:id/suspend',
    auth.requirePermission('users.moderate'),
    validateBody(suspendSchema),
    asyncHandler(async (req, res) => {
      if (req.params.id === req.user.id) {
        throw new HttpError(400, 'You cannot suspend your own account.', 'SELF_SUSPEND_BLOCKED');
      }
      const rolesRes = await db.query('SELECT role_id FROM user_roles WHERE user_id = $1', [req.params.id]);
      const targetRoles = rolesRes.rows.map((r) => r.role_id);
      if (targetRoles.includes('super_admin') && !req.user.roles.includes('super_admin')) {
        throw new HttpError(403, 'Only a Super Admin can suspend a Super Admin.', 'FORBIDDEN');
      }
      const upd = await withTransaction(db, async (client) => {
        const resUpd = await client.query(
          `UPDATE users SET is_active = FALSE, suspended_reason = $2, suspended_at = NOW(), updated_at = NOW()
           WHERE id = $1 RETURNING id, display_name, is_active, suspended_reason, suspended_at`,
          [req.params.id, req.body.reason]
        );
        if (!resUpd.rows[0]) throw new HttpError(404, 'User not found', 'NOT_FOUND');
        await client.query(
          'UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
          [req.params.id]
        );
        return resUpd.rows[0];
      });
      invalidateUserAuthCache(db, req.params.id);
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.user.suspend',
        targetType: 'user',
        targetId: req.params.id,
        afterState: { isActive: false, reason: req.body.reason },
        ipAddress: req.ip,
      });
      res.json({ data: upd });
    })
  );

  router.post(
    '/admin/users/:id/reactivate',
    auth.requirePermission('users.moderate'),
    asyncHandler(async (req, res) => {
      const upd = await db.query(
        `UPDATE users SET is_active = TRUE, suspended_reason = NULL, suspended_at = NULL, updated_at = NOW()
         WHERE id = $1 RETURNING id, display_name, is_active`,
        [req.params.id]
      );
      if (!upd.rows[0]) throw new HttpError(404, 'User not found', 'NOT_FOUND');
      invalidateUserAuthCache(db, req.params.id);
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.user.reactivate',
        targetType: 'user',
        targetId: req.params.id,
        afterState: { isActive: true },
        ipAddress: req.ip,
      });
      res.json({ data: upd.rows[0] });
    })
  );

  // ── 6. Auction Details, Moderation & Room Management ────────────────────────
  router.get(
    '/admin/auctions/:id',
    auth.requirePermission('auctions.read'),
    asyncHandler(async (req, res) => {
      const aucRes = await db.query('SELECT * FROM auctions WHERE id = $1 LIMIT 1', [req.params.id]);
      const auction = aucRes.rows[0];
      if (!auction) throw new HttpError(404, 'Auction not found', 'NOT_FOUND');
      const [partRes, bidsRes, resultsRes] = await Promise.all([
        db.query('SELECT id, user_id, team_id, participant_name, is_bot, is_host, is_online, presence_status, budget_remaining_cr, spent_cr, squad_count, overseas_count FROM auction_participants WHERE auction_id = $1 ORDER BY joined_at ASC', [auction.id]),
        db.query('SELECT id, player_id, participant_id, team_id, bid_amount_cr, lot_index, bid_seq, created_at FROM bids WHERE auction_id = $1 ORDER BY lot_index DESC, bid_seq DESC LIMIT 50', [auction.id]),
        db.query('SELECT player_id, winning_team_id, status, final_price_cr, lot_index, finalized_at FROM auction_results WHERE auction_id = $1 ORDER BY lot_index ASC', [auction.id]),
      ]);
      res.json({ auction, participants: partRes.rows, bids: bidsRes.rows, results: resultsRes.rows });
    })
  );

  router.post(
    '/admin/auctions/:id/moderate',
    auth.requirePermission('auctions.moderate'),
    validateBody(moderateAuctionSchema),
    asyncHandler(async (req, res) => {
      const { action, reason } = req.body;
      const curRes = await db.query('SELECT id, status FROM auctions WHERE id = $1 LIMIT 1', [req.params.id]);
      const cur = curRes.rows[0];
      if (!cur) throw new HttpError(404, 'Auction not found', 'NOT_FOUND');
      if (['completed', 'cancelled', 'expired'].includes(cur.status)) {
        throw new HttpError(409, `Cannot moderate auction already in status "${cur.status}".`, 'INVALID_STATE');
      }
      const nextStatus = action === 'pause' ? 'paused' : action === 'cancel' ? 'cancelled' : 'completed';
      const upd = await db.query(
        `UPDATE auctions SET status = $2, completed_at = CASE WHEN $2 IN ('completed','cancelled') THEN NOW() ELSE completed_at END,
         paused_at = CASE WHEN $2 = 'paused' THEN NOW() ELSE paused_at END, pause_reason = COALESCE($3, pause_reason)
         WHERE id = $1 RETURNING id, status`,
        [cur.id, nextStatus, reason || `Moderated by admin (${action})`]
      );
      if (nextStatus === 'cancelled' || nextStatus === 'completed') {
        wsHub?.closeRoomSockets?.(cur.id, { status: nextStatus, reason: 'admin_moderated', message: reason || 'Closed by moderator.' });
      }
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: `admin.auction.${action}`,
        targetType: 'auction',
        targetId: cur.id,
        beforeState: { status: cur.status },
        afterState: { status: nextStatus, reason: reason || null },
        ipAddress: req.ip,
      });
      res.json({ data: upd.rows[0] });
    })
  );

  router.get(
    '/admin/rooms',
    auth.requirePermission('rooms.read'),
    asyncHandler(async (req, res) => {
      const status = String(req.query.status || 'all');
      const [aucRes, partRes, connRes] = await Promise.all([
        db.query('SELECT id, host_name, auction_type, status, is_public, created_at, last_activity_at, expires_at FROM auctions ORDER BY last_activity_at DESC LIMIT 120'),
        db.query('SELECT auction_id, COUNT(*)::int AS participants, SUM(CASE WHEN is_bot THEN 1 ELSE 0 END)::int AS bots FROM auction_participants GROUP BY auction_id'),
        db.query('SELECT auction_id, COUNT(*)::int AS active_conns FROM room_connections GROUP BY auction_id').catch(() => ({ rows: [] })),
      ]);
      const pMap = new Map(partRes.rows.map((r) => [r.auction_id, r]));
      const cMap = new Map(connRes.rows.map((r) => [r.auction_id, r.active_conns]));
      let rooms = aucRes.rows.map((a) => ({
        ...a,
        participantCount: pMap.get(a.id)?.participants || 0,
        botCount: pMap.get(a.id)?.bots || 0,
        activeConnections: cMap.get(a.id) || 0,
      }));
      if (status !== 'all') rooms = rooms.filter((r) => r.status === status);
      res.json({ data: rooms });
    })
  );

  router.post(
    '/admin/rooms/:id/close',
    auth.requirePermission('rooms.moderate'),
    asyncHandler(async (req, res) => {
      const curRes = await db.query('SELECT id, status FROM auctions WHERE id = $1 LIMIT 1', [req.params.id]);
      const cur = curRes.rows[0];
      if (!cur) throw new HttpError(404, 'Room not found', 'NOT_FOUND');
      if (cur.status === 'active') {
        throw new HttpError(409, 'Active auctions cannot be closed directly from Room Monitor; pause/moderate from Auctions.', 'ROOM_ACTIVE');
      }
      if (['completed', 'cancelled', 'expired', 'offline'].includes(cur.status)) {
        throw new HttpError(409, `Room is already "${cur.status}".`, 'INVALID_STATE');
      }
      await db.query("UPDATE auctions SET status = 'expired', expires_at = NOW() WHERE id = $1", [cur.id]);
      wsHub?.closeRoomSockets?.(cur.id, { status: 'expired', reason: 'admin_closed', message: 'Room closed by administrator.' });
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.room.close',
        targetType: 'room',
        targetId: cur.id,
        beforeState: { status: cur.status },
        afterState: { status: 'expired' },
        ipAddress: req.ip,
      });
      res.json({ success: true, id: cur.id, status: 'expired' });
    })
  );

  // ── 7. AI Bot Management (9 Named Bots + Live Stats + Config) ───────────────
  router.get(
    '/admin/ai-bots',
    auth.requirePermission('ai.read'),
    asyncHandler(async (_req, res) => {
      const [cfgRes, partRes, bidsRes] = await Promise.all([
        db.query('SELECT * FROM ai_bot_configs ORDER BY bot_name ASC'),
        db.query('SELECT auction_id, team_id, participant_name, spent_cr, squad_count FROM auction_participants WHERE is_bot = TRUE'),
        db.query('SELECT auction_id, team_id FROM bids WHERE participant_id LIKE $1', ['bot_%']),
      ]);
      const cfgMap = new Map(cfgRes.rows.map((r) => [r.bot_name, r]));
      const partStats = new Map();
      const botTeamLookup = new Map();
      for (const p of partRes.rows) {
        const cur = partStats.get(p.participant_name) || { appearances: 0, spentCr: 0, playersWon: 0, teams: new Set() };
        cur.appearances += 1;
        cur.spentCr = Math.round((cur.spentCr + Number(p.spent_cr || 0)) * 100) / 100;
        cur.playersWon += Number(p.squad_count || 0);
        if (p.team_id) cur.teams.add(p.team_id);
        partStats.set(p.participant_name, cur);
        botTeamLookup.set(`${p.auction_id}:${p.team_id}`, p.participant_name);
      }
      const bidCounts = new Map();
      for (const b of bidsRes.rows) {
        const name = botTeamLookup.get(`${b.auction_id}:${b.team_id}`);
        if (name) bidCounts.set(name, (bidCounts.get(name) || 0) + 1);
      }

      const data = AI_BOT_ROSTER.map((bot) => {
        const cfg = cfgMap.get(bot.name);
        const st = partStats.get(bot.name);
        return {
          name: bot.name,
          personalityKey: bot.personalityKey,
          personalityLabel: bot.personalityLabel,
          defaultTeamHint: cfg?.default_team_hint || null,
          enabled: cfg ? Boolean(cfg.enabled) : true,
          difficulty: cfg?.difficulty || 'medium',
          maxCapPercent: Number(cfg?.max_cap_percent ?? 0.35),
          updatedAt: cfg?.updated_at || null,
          stats: {
            appearances: st?.appearances || 0,
            bidsPlaced: bidCounts.get(bot.name) || 0,
            playersWon: st?.playersWon || 0,
            virtualSpentCr: st?.spentCr || 0,
            teamsAssigned: st ? Array.from(st.teams) : [],
          },
        };
      });
      res.json({ data });
    })
  );

  router.patch(
    '/admin/ai-bots/:botName',
    auth.requirePermission('ai.configure'),
    validateBody(updateBotConfigSchema),
    asyncHandler(async (req, res) => {
      const bot = AI_BOT_ROSTER.find((b) => b.name.toLowerCase() === String(req.params.botName).toLowerCase());
      if (!bot) throw new HttpError(404, 'Unknown AI bot name.', 'NOT_FOUND');
      const curRes = await db.query('SELECT * FROM ai_bot_configs WHERE bot_name = $1 LIMIT 1', [bot.name]);
      const cur = curRes.rows[0];
      const nextEnabled = req.body.enabled !== undefined ? req.body.enabled : (cur ? Boolean(cur.enabled) : true);
      const nextDiff = req.body.difficulty ?? (cur?.difficulty || 'medium');
      const nextCap = req.body.maxCapPercent ?? Number(cur?.max_cap_percent ?? 0.35);

      const upd = await db.query(
        `INSERT INTO ai_bot_configs (bot_name, personality_key, personality_label, enabled, difficulty, max_cap_percent, updated_by, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())
         ON CONFLICT (bot_name) DO UPDATE SET
           enabled = EXCLUDED.enabled, difficulty = EXCLUDED.difficulty,
           max_cap_percent = EXCLUDED.max_cap_percent, updated_by = EXCLUDED.updated_by, updated_at = NOW()
         RETURNING *`,
        [bot.name, bot.personalityKey, bot.personalityLabel, nextEnabled, nextDiff, nextCap, req.user.id]
      );
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.ai_bot.update',
        targetType: 'ai_bot',
        targetId: bot.name,
        beforeState: cur ? { enabled: cur.enabled, difficulty: cur.difficulty, maxCapPercent: Number(cur.max_cap_percent) } : null,
        afterState: { enabled: nextEnabled, difficulty: nextDiff, maxCapPercent: nextCap },
        ipAddress: req.ip,
      });
      res.json({ data: upd.rows[0] });
    })
  );

  // ── 8. Announcements & Notifications Management ─────────────────────────────
  router.get(
    '/admin/announcements',
    auth.requirePermission('notifications.manage'),
    asyncHandler(async (_req, res) => {
      const rows = await db.query('SELECT * FROM admin_announcements ORDER BY created_at DESC LIMIT 100');
      res.json({ data: rows.rows });
    })
  );

  router.post(
    '/admin/announcements',
    auth.requirePermission('notifications.manage'),
    validateBody(announcementSchema),
    asyncHandler(async (req, res) => {
      const { title, body, severity, targetAudience, status, scheduledAt } = req.body;
      const id = `ann_${crypto.randomUUID().slice(0, 10)}`;
      let deliveredCount = 0;

      const created = await withTransaction(db, async (client) => {
        const ins = await client.query(
          `INSERT INTO admin_announcements (id, title, body, severity, target_audience, status, scheduled_at, published_at, created_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
          [id, title, body, severity, targetAudience, status, scheduledAt || null, status === 'published' ? new Date() : null, req.user.id]
        );
        if (status === 'published') {
          let targetsSql = 'SELECT id FROM users WHERE is_active = TRUE LIMIT 500';
          if (targetAudience === 'registered') targetsSql = 'SELECT id FROM users WHERE is_active = TRUE AND is_guest = FALSE LIMIT 500';
          if (targetAudience === 'guests') targetsSql = 'SELECT id FROM users WHERE is_active = TRUE AND is_guest = TRUE LIMIT 500';
          if (targetAudience === 'admins') {
            targetsSql = "SELECT DISTINCT user_id AS id FROM user_roles WHERE role_id IN ('super_admin','admin','moderator')";
          }
          const targets = await client.query(targetsSql);
          for (const t of targets.rows) {
            await client.query(
              `INSERT INTO notifications (id, user_id, title, body, data) VALUES ($1,$2,$3,$4,$5::jsonb)`,
              [`ntf_${crypto.randomUUID()}`, t.id, title, body, JSON.stringify({ announcementId: id, severity })]
            );
            deliveredCount += 1;
          }
        }
        return ins.rows[0];
      });

      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: status === 'published' ? 'admin.announcement.publish' : 'admin.announcement.create',
        targetType: 'announcement',
        targetId: id,
        afterState: { title, status, targetAudience, deliveredCount },
        ipAddress: req.ip,
      });
      res.status(201).json({ data: created, deliveredCount });
    })
  );

  router.patch(
    '/admin/announcements/:id',
    auth.requirePermission('notifications.manage'),
    validateBody(announcementSchema.partial()),
    asyncHandler(async (req, res) => {
      const curRes = await db.query('SELECT * FROM admin_announcements WHERE id = $1 LIMIT 1', [req.params.id]);
      const cur = curRes.rows[0];
      if (!cur) throw new HttpError(404, 'Announcement not found', 'NOT_FOUND');
      const nextStatus = req.body.status ?? cur.status;
      const nextAudience = req.body.targetAudience ?? cur.target_audience;
      const nextTitle = req.body.title ?? cur.title;
      const nextBody = req.body.body ?? cur.body;
      const nextSeverity = req.body.severity ?? cur.severity;
      let deliveredCount = 0;
      const updated = await withTransaction(db, async (client) => {
        const upd = await client.query(
          `UPDATE admin_announcements SET
             title = $2, body = $3, severity = $4, target_audience = $5, status = $6,
             published_at = CASE WHEN $6 = 'published' AND published_at IS NULL THEN NOW() ELSE published_at END,
             updated_at = NOW()
           WHERE id = $1 RETURNING *`,
          [cur.id, nextTitle, nextBody, nextSeverity, nextAudience, nextStatus]
        );
        if (cur.status !== 'published' && nextStatus === 'published' && cur.published_at == null) {
          let targetsSql = 'SELECT id FROM users WHERE is_active = TRUE';
          if (nextAudience === 'registered') targetsSql = 'SELECT id FROM users WHERE is_active = TRUE AND is_guest = FALSE';
          if (nextAudience === 'guests') targetsSql = 'SELECT id FROM users WHERE is_active = TRUE AND is_guest = TRUE';
          if (nextAudience === 'admins') {
            targetsSql = "SELECT DISTINCT user_id AS id FROM user_roles WHERE role_id IN ('super_admin','admin','moderator')";
          }
          const targets = await client.query(targetsSql);
          for (const t of targets.rows) {
            await client.query(
              `INSERT INTO notifications (id, user_id, title, body, data) VALUES ($1,$2,$3,$4,$5::jsonb)`,
              [`ntf_${crypto.randomUUID()}`, t.id, nextTitle, nextBody, JSON.stringify({ announcementId: cur.id, severity: nextSeverity })]
            );
            deliveredCount += 1;
          }
        }
        return upd.rows[0];
      });
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: nextStatus === 'published' && cur.status !== 'published' ? 'admin.announcement.publish' : 'admin.announcement.update',
        targetType: 'announcement',
        targetId: cur.id,
        beforeState: { status: cur.status },
        afterState: { status: nextStatus, deliveredCount },
        ipAddress: req.ip,
      });
      res.json({ data: updated, deliveredCount });
    })
  );

  // ── 9. Reports & Exports (JSON / CSV, Virtual Spending Clearly Labelled) ───
  router.get(
    '/admin/reports/:type',
    auth.requirePermission('reports.read'),
    asyncHandler(async (req, res) => {
      const type = String(req.params.type);
      const format = req.query.format === 'csv' ? 'csv' : 'json';
      if (format === 'csv' && !req.user.roles.includes('super_admin') && !req.user.permissions.includes('reports.export')) {
        throw new HttpError(403, 'Forbidden: missing reports.export', 'FORBIDDEN');
      }

      if (type === 'users') {
        const r = await db.query(
          `SELECT u.id, u.display_name, u.is_guest, u.is_active, u.created_at, ur.role_id
           FROM users u LEFT JOIN user_roles ur ON ur.user_id = u.id ORDER BY u.created_at DESC LIMIT 500`
        );
        return sendReport(res, { format, filename: 'ipl-report-users', headers: ['id', 'display_name', 'is_guest', 'is_active', 'role_id', 'created_at'], rows: r.rows });
      }
      if (type === 'players') {
        const r = await db.query('SELECT id, name, country, role, base_price_cr, pool, is_overseas, is_available, is_archived, overall_rating FROM players ORDER BY name ASC');
        return sendReport(res, { format, filename: 'ipl-report-players', headers: ['id', 'name', 'country', 'role', 'base_price_cr', 'pool', 'is_overseas', 'is_available', 'is_archived', 'overall_rating'], rows: r.rows });
      }
      if (type === 'teams') {
        const r = await db.query(
          `SELECT team_id, COUNT(*)::int AS appearances, COALESCE(SUM(squad_count),0)::int AS players_signed, COALESCE(SUM(spent_cr),0) AS virtual_spent_cr
           FROM auction_participants GROUP BY team_id ORDER BY virtual_spent_cr DESC`
        );
        return sendReport(res, { format, filename: 'ipl-report-teams', headers: ['team_id', 'appearances', 'players_signed', 'virtual_spent_cr'], rows: r.rows, meta: { note: 'Virtual auction purse values (INR Cr)' } });
      }
      if (type === 'auctions') {
        const r = await db.query('SELECT id, host_name, auction_type, status, is_public, budget_cr, created_at, completed_at FROM auctions ORDER BY created_at DESC LIMIT 300');
        return sendReport(res, { format, filename: 'ipl-report-auctions', headers: ['id', 'host_name', 'auction_type', 'status', 'is_public', 'budget_cr', 'created_at', 'completed_at'], rows: r.rows });
      }
      if (type === 'sold-players' || type === 'unsold-players') {
        const st = type === 'sold-players' ? 'sold' : 'unsold';
        const r = await db.query(
          `SELECT ar.auction_id, ar.player_id, p.name AS player_name, ar.winning_team_id, ar.status, ar.final_price_cr AS virtual_price_cr, ar.finalized_at
           FROM auction_results ar LEFT JOIN players p ON p.id = ar.player_id
           WHERE ar.status = $1 ORDER BY ar.finalized_at DESC LIMIT 500`,
          [st]
        );
        return sendReport(res, { format, filename: `ipl-report-${type}`, headers: ['auction_id', 'player_id', 'player_name', 'winning_team_id', 'status', 'virtual_price_cr', 'finalized_at'], rows: r.rows, meta: { note: 'Virtual auction purse values (INR Cr)' } });
      }
      if (type === 'ai-performance') {
        const r = await db.query(
          `SELECT participant_name AS bot_name, COUNT(*)::int AS appearances, COALESCE(SUM(squad_count),0)::int AS players_won, COALESCE(SUM(spent_cr),0) AS virtual_spent_cr
           FROM auction_participants WHERE is_bot = TRUE GROUP BY participant_name ORDER BY players_won DESC`
        );
        return sendReport(res, { format, filename: 'ipl-report-ai-performance', headers: ['bot_name', 'appearances', 'players_won', 'virtual_spent_cr'], rows: r.rows });
      }
      if (type === 'admin-activity') {
        if (!req.user.roles.includes('super_admin') && !req.user.permissions.includes('audit.read')) {
          throw new HttpError(403, 'Forbidden: missing audit.read', 'FORBIDDEN');
        }
        const r = await db.query('SELECT id, actor_user_id, action, target_type, target_id, result, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 500');
        return sendReport(res, { format, filename: 'ipl-report-admin-activity', headers: ['id', 'actor_user_id', 'action', 'target_type', 'target_id', 'result', 'created_at'], rows: r.rows });
      }
      throw new HttpError(404, `Unknown report type: ${type}`, 'NOT_FOUND');
    })
  );

  // ── 10. Filtered / Paginated Audit Logs Search ──────────────────────────────
  router.get(
    '/admin/audit-logs/search',
    auth.requirePermission('audit.read'),
    asyncHandler(async (req, res) => {
      const q = String(req.query.q || '').trim().toLowerCase();
      const action = String(req.query.action || '').trim().toLowerCase();
      const targetType = String(req.query.targetType || '').trim().toLowerCase();
      const fromTs = req.query.from ? new Date(String(req.query.from)).getTime() : null;
      const toTs = req.query.to ? new Date(String(req.query.to)).getTime() + 86400_000 : null;
      const format = req.query.format === 'csv' ? 'csv' : 'json';
      const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '25'), 10) || 25));

      const rowsRes = await db.query('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 500');
      let list = rowsRes.rows;
      if (action) list = list.filter((r) => String(r.action || '').toLowerCase().includes(action));
      if (targetType) list = list.filter((r) => String(r.target_type || '').toLowerCase() === targetType);
      if (fromTs && Number.isFinite(fromTs)) list = list.filter((r) => new Date(r.created_at).getTime() >= fromTs);
      if (toTs && Number.isFinite(toTs)) list = list.filter((r) => new Date(r.created_at).getTime() <= toTs);
      if (q) {
        list = list.filter(
          (r) =>
            String(r.action || '').toLowerCase().includes(q) ||
            String(r.target_id || '').toLowerCase().includes(q) ||
            String(r.actor_user_id || '').toLowerCase().includes(q)
        );
      }
      if (format === 'csv') {
        if (!req.user.roles.includes('super_admin') && !req.user.permissions.includes('reports.export')) {
          throw new HttpError(403, 'Forbidden: missing reports.export', 'FORBIDDEN');
        }
        return sendReport(res, {
          format: 'csv',
          filename: 'ipl-audit-logs',
          headers: ['id', 'created_at', 'action', 'target_type', 'target_id', 'actor_user_id', 'result'],
          rows: list,
        });
      }
      const total = list.length;
      const offset = (page - 1) * limit;
      res.json({
        data: list.slice(offset, offset + limit),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    })
  );

  // ── 11. Read-Only System Health & Monitoring (Zero Secrets) ─────────────────
  router.get(
    '/admin/system-health',
    auth.requirePermission('system.read'),
    asyncHandler(async (_req, res) => {
      const start = Date.now();
      let dbStatus = 'ok';
      let dbLatencyMs = 0;
      try {
        await db.query('SELECT 1');
        dbLatencyMs = Date.now() - start;
      } catch {
        dbStatus = 'degraded';
      }
      const [migrationsRes, recentErrAuditsRes, importJobsRes] = await Promise.all([
        db.query('SELECT version, applied_at FROM schema_migrations ORDER BY version DESC LIMIT 10').catch(() => ({ rows: [] })),
        db.query("SELECT COUNT(*)::int AS cnt FROM audit_logs WHERE result <> 'success'").catch(() => ({ rows: [{ cnt: 0 }] })),
        db.query('SELECT COUNT(*)::int AS cnt, COALESCE(SUM(failed_count),0)::int AS failed_rows FROM player_import_jobs').catch(() => ({ rows: [{ cnt: 0, failed_rows: 0 }] })),
      ]);
      const mem = process.memoryUsage();
      res.json({
        status: dbStatus,
        service: 'ipl-auction-backend',
        environment: config?.nodeEnv || process.env.NODE_ENV || 'development',
        nodeVersion: process.version,
        uptimeSec: Math.round(process.uptime()),
        memory: {
          rssMb: Math.round(mem.rss / (1024 * 1024)),
          heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
        },
        database: {
          status: dbStatus,
          latencyMs: dbLatencyMs,
          latestMigrations: migrationsRes.rows,
        },
        websocket: wsHub?.getStats?.() || { connectedClients: 0, activeRoomsSubscribed: 0 },
        operations: {
          nonSuccessAuditEvents: recentErrAuditsRes.rows[0]?.cnt || 0,
          playerImportJobs: importJobsRes.rows[0]?.cnt || 0,
          failedImportRows: importJobsRes.rows[0]?.failed_rows || 0,
        },
        timestamp: Date.now(),
      });
    })
  );

  // ── 12. Permission Matrix Management (Super Admin Protected) ────────────────
  router.get(
    '/admin/permissions',
    auth.requirePermission('admins.manage'),
    asyncHandler(async (_req, res) => {
      const [rolesRes, permsRes, mapRes] = await Promise.all([
        db.query('SELECT * FROM roles ORDER BY id ASC'),
        db.query('SELECT * FROM permissions ORDER BY id ASC'),
        db.query('SELECT role_id, permission_id FROM role_permissions'),
      ]);
      const byRole = {};
      for (const r of rolesRes.rows) byRole[r.id] = [];
      for (const m of mapRes.rows) {
        if (!byRole[m.role_id]) byRole[m.role_id] = [];
        byRole[m.role_id].push(m.permission_id);
      }
      res.json({ roles: rolesRes.rows, permissions: permsRes.rows, assignments: byRole });
    })
  );

  router.put(
    '/admin/permissions/:roleId',
    auth.requirePermission('admins.manage'),
    validateBody(updatePermissionsSchema),
    asyncHandler(async (req, res) => {
      const roleId = String(req.params.roleId);
      if (roleId === 'super_admin') {
        throw new HttpError(400, 'Super Admin permissions are immutable to prevent accidental lockout.', 'SUPER_ADMIN_PROTECTED');
      }
      const actorIsSuper = req.user.roles.includes('super_admin');
      const actorPerms = new Set(req.user.permissions || []);
      const requested = Array.from(new Set(req.body.permissionIds));

      if (!actorIsSuper) {
        for (const perm of requested) {
          if (!actorPerms.has(perm)) {
            throw new HttpError(403, `Cannot grant permission "${perm}" beyond your own authority.`, 'ESCALATION_BLOCKED');
          }
        }
      }

      const roleCheck = await db.query('SELECT id FROM roles WHERE id = $1 LIMIT 1', [roleId]);
      if (roleCheck.rows.length === 0) throw new HttpError(404, 'Role not found', 'NOT_FOUND');

      await withTransaction(db, async (client) => {
        const validPermsRes = await client.query('SELECT id FROM permissions');
        const validSet = new Set(validPermsRes.rows.map((p) => p.id));
        const filtered = requested.filter((p) => validSet.has(p));
        await client.query('DELETE FROM role_permissions WHERE role_id = $1', [roleId]);
        for (const permId of filtered) {
          await client.query('INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2)', [roleId, permId]);
        }
      });
      invalidateUserAuthCache(db);
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.permissions.update',
        targetType: 'role',
        targetId: roleId,
        afterState: { permissionIds: requested },
        ipAddress: req.ip,
      });
      res.json({ success: true, roleId, permissionIds: requested });
    })
  );

  return router;
}
