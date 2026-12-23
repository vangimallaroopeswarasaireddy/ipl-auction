import crypto from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import {
  APP_NAME,
  APP_VERSION,
  AUCTION_MODES,
  DEVELOPER,
  IPL_2027_RETENTIONS,
  TEAMS,
} from '../../../shared/index.js';
import { withTransaction } from '../db/pool.js';
import { recordAuditLog } from '../middleware/auth.js';
import { asyncHandler, HttpError, validateBody } from '../middleware/validate.js';

const createPlayerSchema = z.object({
  id: z.string().trim().min(2).max(64).optional(),
  name: z.string().trim().min(2).max(120),
  country: z.string().trim().min(2).max(40).default('IND'),
  role: z.enum(['Batsman', 'Bowler', 'All-Rounder', 'Wicket-Keeper']),
  basePriceCr: z.number().min(0.1).max(25),
  pool: z.string().trim().max(60).optional().default('General'),
  imageUrl: z
    .string()
    .url()
    .refine((u) => /^https?:\/\//i.test(u), 'Image URL must use http or https')
    .nullable()
    .optional(),
  overallRating: z.number().min(40).max(100).optional().default(78),
  retainedTeamId: z.string().max(10).nullable().optional(),
  retainedPriceCr: z.number().min(0).max(30).nullable().optional(),
});

const patchPlayerSchema = createPlayerSchema.partial();

export function createCatalogRoutes({ db, auth }) {
  const router = express.Router();

  router.get('/catalog', asyncHandler(async (_req, res) => {
    const teamsRes = await db.query('SELECT * FROM teams ORDER BY id ASC');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({
      appName: APP_NAME,
      version: APP_VERSION,
      owner: DEVELOPER.name,
      platforms: ['web', 'android', 'ios'],
      modes: AUCTION_MODES,
      teams: teamsRes.rows,
    });
  }));

  router.get('/teams', asyncHandler(async (_req, res) => {
    const result = await db.query('SELECT * FROM teams ORDER BY id ASC');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ data: result.rows });
  }));

  router.get('/teams/:id', asyncHandler(async (req, res) => {
    const teamId = String(req.params.id || '').toUpperCase();
    const teamRes = await db.query('SELECT * FROM teams WHERE id = $1 LIMIT 1', [teamId]);
    const dbTeam = teamRes.rows[0];
    const sharedTeam = TEAMS.find((t) => t.id === teamId);
    if (!dbTeam && !sharedTeam) {
      throw new HttpError(404, 'Franchise not found', 'NOT_FOUND');
    }

    const statsRes = await db.query(
      `SELECT
         COUNT(*)::int AS appearances,
         COALESCE(SUM(squad_count), 0)::int AS total_players_signed,
         COALESCE(SUM(spent_cr), 0) AS total_spent_cr
       FROM auction_participants
       WHERE team_id = $1`,
      [teamId]
    );

    res.json({
      data: {
        ...(dbTeam || {}),
        ...(sharedTeam || {}),
        retentions2027: IPL_2027_RETENTIONS[teamId] || null,
        stats: {
          appearances: statsRes.rows[0]?.appearances || 0,
          totalPlayersSigned: statsRes.rows[0]?.total_players_signed || 0,
          totalSpentCr: Number(statsRes.rows[0]?.total_spent_cr || 0),
        },
      },
    });
  }));

  router.get('/players', asyncHandler(async (req, res) => {
    const search = String(req.query.q || '').trim().toLowerCase();
    const role = String(req.query.role || '').trim();
    const origin = String(req.query.origin || '').trim();
    const pool = String(req.query.pool || '').trim();
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit || '100', 10) || 100));
    const offset = Math.max(0, parseInt(req.query.offset || '0', 10) || 0);

    const conditions = [];
    const params = [];
    if (search) {
      const sanitized = search.replace(/[%_\\]/g, '');
      if (sanitized) {
        params.push(`%${sanitized}%`);
        conditions.push(`LOWER(p.name) LIKE $${params.length}`);
      } else {
        conditions.push('FALSE');
      }
    }
    if (role && role !== 'All') {
      if (role.toLowerCase() === 'batsman' || role.toLowerCase() === 'batter') {
        conditions.push("(LOWER(p.role) = 'batsman' OR LOWER(p.role) = 'batter')");
      } else {
        params.push(role.toLowerCase());
        conditions.push(`LOWER(p.role) = $${params.length}`);
      }
    }
    if (origin === 'indian') {
      conditions.push('p.is_overseas = FALSE');
    } else if (origin === 'overseas') {
      conditions.push('p.is_overseas = TRUE');
    }
    if (pool && pool !== 'all') {
      params.push(pool);
      conditions.push(`p.pool = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(limit);
    const limitParam = `$${params.length}`;
    params.push(offset);
    const offsetParam = `$${params.length}`;

    const rows = await db.query(
      `SELECT p.*, ps.matches, ps.runs, ps.wickets, ps.batting_average, ps.strike_rate, ps.economy, ps.highest_score
       FROM players p
       LEFT JOIN player_statistics ps ON ps.player_id = p.id
       ${whereClause}
       ORDER BY p.base_price_cr DESC, p.overall_rating DESC
       LIMIT ${limitParam} OFFSET ${offsetParam}`,
      params
    );

    res.setHeader('Cache-Control', 'public, max-age=120');
    res.json({ data: rows.rows });
  }));

  router.get('/players/:id', asyncHandler(async (req, res) => {
    const result = await db.query(
      `SELECT p.*, ps.matches, ps.runs, ps.wickets, ps.batting_average, ps.strike_rate, ps.economy, ps.highest_score, ps.raw_stats
       FROM players p
       LEFT JOIN player_statistics ps ON ps.player_id = p.id
       WHERE p.id = $1 LIMIT 1`,
      [req.params.id]
    );
    if (!result.rows[0]) {
      throw new HttpError(404, 'Player not found', 'NOT_FOUND');
    }
    res.json({ data: result.rows[0] });
  }));

  router.post(
    '/players',
    auth.authenticate,
    auth.requirePermission('players:manage'),
    validateBody(createPlayerSchema),
    asyncHandler(async (req, res) => {
      const p = req.body;
      const playerId = p.id || `ply_${crypto.randomUUID().slice(0, 8)}`;
      const isOverseas = p.country.toUpperCase() !== 'IND';

      const created = await withTransaction(db, async (client) => {
        const resPlayer = await client.query(
          `INSERT INTO players (
             id, name, country, role, base_price_cr, pool, image_url, is_overseas, overall_rating, retained_team_id, retained_price_cr
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           RETURNING *`,
          [
            playerId,
            p.name,
            p.country.toUpperCase(),
            p.role,
            p.basePriceCr,
            p.pool,
            p.imageUrl || null,
            isOverseas,
            p.overallRating,
            p.retainedTeamId || null,
            p.retainedPriceCr ?? null,
          ]
        );
        await client.query(
          `INSERT INTO player_statistics (player_id) VALUES ($1) ON CONFLICT DO NOTHING`,
          [playerId]
        );
        return resPlayer.rows[0];
      });

      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'player.create',
        targetType: 'player',
        targetId: playerId,
        ipAddress: req.ip,
      });

      res.status(201).json({ data: created });
    })
  );

  router.patch(
    '/players/:id',
    auth.authenticate,
    auth.requirePermission('players:manage'),
    validateBody(patchPlayerSchema),
    asyncHandler(async (req, res) => {
      const p = req.body;
      const existingRes = await db.query('SELECT * FROM players WHERE id = $1 LIMIT 1', [req.params.id]);
      const cur = existingRes.rows[0];
      if (!cur) throw new HttpError(404, 'Player not found', 'NOT_FOUND');

      const nextCountry = (p.country || cur.country).toUpperCase();
      const updated = await db.query(
        `UPDATE players SET
           name = $2,
           country = $3,
           role = $4,
           base_price_cr = $5,
           pool = $6,
           image_url = $7,
           is_overseas = $8,
           overall_rating = $9,
           updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [
          cur.id,
          p.name ?? cur.name,
          nextCountry,
          p.role ?? cur.role,
          p.basePriceCr ?? cur.base_price_cr,
          p.pool ?? cur.pool,
          p.imageUrl !== undefined ? p.imageUrl : cur.image_url,
          nextCountry !== 'IND',
          p.overallRating ?? cur.overall_rating,
        ]
      );

      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'player.update',
        targetType: 'player',
        targetId: cur.id,
        ipAddress: req.ip,
      });

      res.json({ data: updated.rows[0] });
    })
  );

  return router;
}
