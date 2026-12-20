import { pathToFileURL } from 'node:url';
import crypto from 'node:crypto';
import {
  IPL_PLAYERS,
  IPL_2027_RETENTIONS,
  TEAMS,
  TEAM_THEME,
  TEAM_SLOGANS,
  isOverseasPlayer,
  toFiniteNumber,
} from '../../../shared/index.js';
import { loadServerConfig } from '../config.js';
import { createPgPool, withTransaction } from './pool.js';
import { runMigrations } from './migrate.js';
import { hashPassword } from '../utils/crypto.js';

const PLAYER_SEED_BATCH_SIZE = 100;

async function runBatchInsert(client, rows, { table, columns, onConflictSql, jsonbColumns = new Set() }) {
  for (let start = 0; start < rows.length; start += PLAYER_SEED_BATCH_SIZE) {
    const chunk = rows.slice(start, start + PLAYER_SEED_BATCH_SIZE);
    const params = [];
    const valueTuples = chunk.map((row) => {
      const placeholders = columns.map((col, idx) => {
        params.push(row[idx]);
        const paramRef = `$${params.length}`;
        return jsonbColumns.has(col) ? `${paramRef}::jsonb` : paramRef;
      });
      return `(${placeholders.join(', ')})`;
    });

    await client.query(
      `INSERT INTO ${table} (${columns.join(', ')})
       VALUES ${valueTuples.join(', ')}
       ${onConflictSql}`,
      params
    );
  }
}

export async function seedDatabase(db, { config = loadServerConfig(), logger = null, force = false } = {}) {
  const forceSeed =
    force ||
    process.env.FORCE_SEED === 'true' ||
    (Array.isArray(process.argv) && process.argv.includes('--force'));

  if (!forceSeed) {
    const [teamCnt, playerCnt, statCnt] = await Promise.all([
      db.query('SELECT COUNT(*)::int AS cnt FROM teams'),
      db.query('SELECT COUNT(*)::int AS cnt FROM players'),
      db.query('SELECT COUNT(*)::int AS cnt FROM player_statistics'),
    ]);
    const catalogAlreadySeeded =
      (teamCnt.rows[0]?.cnt || 0) >= TEAMS.length &&
      (playerCnt.rows[0]?.cnt || 0) >= IPL_PLAYERS.length &&
      (statCnt.rows[0]?.cnt || 0) >= IPL_PLAYERS.length;

    if (catalogAlreadySeeded) {
      if (config.adminEmail && config.adminPassword) {
        const existingAdmin = await db.query(
          `SELECT u.id, ur.role_id
           FROM users u
           LEFT JOIN user_roles ur ON ur.user_id = u.id AND ur.role_id = 'admin'
           WHERE u.email = $1
           LIMIT 1`,
          [config.adminEmail]
        );
        const row = existingAdmin.rows[0];
        if (!row) {
          const adminId = `usr_${crypto.randomUUID()}`;
          const pwHash = await hashPassword(config.adminPassword);
          await db.query(
            `INSERT INTO users (id, email, password_hash, display_name, auth_provider, is_guest)
             VALUES ($1, $2, $3, $4, 'local', FALSE)`,
            [adminId, config.adminEmail, pwHash, config.adminDisplayName]
          );
          await db.query(
            `INSERT INTO user_profiles (user_id, favorite_team_id, theme_preference)
             VALUES ($1, 'MI', 'dark') ON CONFLICT DO NOTHING`,
            [adminId]
          );
          await db.query(
            `INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'admin') ON CONFLICT DO NOTHING`,
            [adminId]
          );
        } else if (!row.role_id) {
          await db.query(
            `INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'admin') ON CONFLICT DO NOTHING`,
            [row.id]
          );
        }
      }
      logger?.info('Database seed skipped (baseline catalog already present)', {
        teams: teamCnt.rows[0]?.cnt || 0,
        players: playerCnt.rows[0]?.cnt || 0,
      });
      return;
    }
  }

  const retentionMap = new Map();
  Object.entries(IPL_2027_RETENTIONS || {}).forEach(([teamId, info]) => {
    (info?.players || []).forEach((entry) => {
      if (entry?.id) {
        retentionMap.set(entry.id, { teamId, price: toFiniteNumber(entry.price, 0) });
      }
    });
  });

  await withTransaction(db, async (client) => {
    // 1. Seed Franchises (batched for fast remote PostgreSQL startups)
    const teamRows = TEAMS.map((t) => {
      const theme = TEAM_THEME[t.id] || {
        fullName: t.name,
        primary: '#1D4ED8',
        accent: '#D4AF37',
        text: '#FFFFFF',
      };
      return [
        t.id,
        t.shortName || t.id,
        theme.fullName,
        t.botName || `${t.id} Coach`,
        theme.primary,
        theme.accent,
        theme.text,
        t.logo || null,
        TEAM_SLOGANS[t.id] || null,
      ];
    });

    await runBatchInsert(client, teamRows, {
      table: 'teams',
      columns: [
        'id',
        'short_name',
        'full_name',
        'bot_coach_name',
        'primary_color',
        'accent_color',
        'text_color',
        'logo_path',
        'slogan',
      ],
      onConflictSql: `ON CONFLICT (id) DO UPDATE SET
        full_name = EXCLUDED.full_name,
        bot_coach_name = EXCLUDED.bot_coach_name,
        primary_color = EXCLUDED.primary_color,
        accent_color = EXCLUDED.accent_color,
        slogan = EXCLUDED.slogan,
        updated_at = NOW()`,
    });

    // 2. Seed Players & Statistics
    const playerRows = [];
    const statRows = [];

    for (const p of IPL_PLAYERS) {
      const retained = retentionMap.get(p.id);
      const imgUrl = p.image && !String(p.image).startsWith('data:image/svg') ? p.image : null;
      playerRows.push([
        p.id,
        p.name,
        p.country || 'IND',
        p.role || 'All-Rounder',
        toFiniteNumber(p.basePrice, 0.2),
        p.pool || p.set || 'General',
        imgUrl,
        isOverseasPlayer(p),
        String(p.set || '').toLowerCase() === 'legends' || Boolean(p.isLegend),
        toFiniteNumber(p.rating ?? p.overall ?? p.points, 75),
        retained?.teamId || null,
        retained ? retained.price : null,
      ]);

      const s = p.stats || {};
      statRows.push([
        p.id,
        Math.max(0, parseInt(s.matches ?? p.matches ?? 0, 10) || 0),
        Math.max(0, parseInt(s.runs ?? p.runs ?? 0, 10) || 0),
        Math.max(0, parseInt(s.wickets ?? p.wickets ?? 0, 10) || 0),
        toFiniteNumber(s.avg ?? s.average, 0),
        toFiniteNumber(s.sr ?? p.strikeRate, 0),
        toFiniteNumber(s.econ ?? p.economy, 0),
        s.hs != null ? String(s.hs) : null,
        JSON.stringify(s),
      ]);
    }

    await runBatchInsert(client, playerRows, {
      table: 'players',
      columns: [
        'id',
        'name',
        'country',
        'role',
        'base_price_cr',
        'pool',
        'image_url',
        'is_overseas',
        'is_legend',
        'overall_rating',
        'retained_team_id',
        'retained_price_cr',
      ],
      onConflictSql: `ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        country = EXCLUDED.country,
        role = EXCLUDED.role,
        base_price_cr = EXCLUDED.base_price_cr,
        pool = EXCLUDED.pool,
        image_url = COALESCE(EXCLUDED.image_url, players.image_url),
        is_overseas = EXCLUDED.is_overseas,
        overall_rating = EXCLUDED.overall_rating,
        retained_team_id = EXCLUDED.retained_team_id,
        retained_price_cr = EXCLUDED.retained_price_cr,
        updated_at = NOW()`,
    });

    await runBatchInsert(client, statRows, {
      table: 'player_statistics',
      columns: [
        'player_id',
        'matches',
        'runs',
        'wickets',
        'batting_average',
        'strike_rate',
        'economy',
        'highest_score',
        'raw_stats',
      ],
      jsonbColumns: new Set(['raw_stats']),
      onConflictSql: `ON CONFLICT (player_id) DO UPDATE SET
        matches = EXCLUDED.matches,
        runs = EXCLUDED.runs,
        wickets = EXCLUDED.wickets,
        raw_stats = EXCLUDED.raw_stats,
        updated_at = NOW()`,
    });

    // 3. Optional Bootstrap Admin Account (when ADMIN_PASSWORD is supplied)
    if (config.adminEmail && config.adminPassword) {
      const existingAdmin = await client.query(
        'SELECT id FROM users WHERE email = $1',
        [config.adminEmail]
      );
      let adminId = existingAdmin.rows[0]?.id;
      if (!adminId) {
        adminId = `usr_${crypto.randomUUID()}`;
        const pwHash = await hashPassword(config.adminPassword);
        await client.query(
          `INSERT INTO users (id, email, password_hash, display_name, auth_provider, is_guest)
           VALUES ($1, $2, $3, $4, 'local', FALSE)`,
          [adminId, config.adminEmail, pwHash, config.adminDisplayName]
        );
        await client.query(
          `INSERT INTO user_profiles (user_id, favorite_team_id, theme_preference)
           VALUES ($1, 'MI', 'dark') ON CONFLICT DO NOTHING`,
          [adminId]
        );
      }
      await client.query(
        `INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'admin')
         ON CONFLICT DO NOTHING`,
        [adminId]
      );
      await client.query(
        `INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'super_admin')
         ON CONFLICT DO NOTHING`,
        [adminId]
      );
    }
  });

  logger?.info('Database seed completed', {
    teams: TEAMS.length,
    players: IPL_PLAYERS.length,
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = loadServerConfig();
  const db = createPgPool(config);
  runMigrations(db, { logger: console })
    .then(() => seedDatabase(db, { config, logger: console }))
    .catch((err) => {
      console.error('[seed] Failed:', err);
      process.exitCode = 1;
    })
    .finally(() => db.end());
}
