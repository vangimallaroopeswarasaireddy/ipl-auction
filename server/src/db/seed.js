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

export async function seedDatabase(db, { config = loadServerConfig(), logger = null } = {}) {
  const retentionMap = new Map();
  Object.entries(IPL_2027_RETENTIONS || {}).forEach(([teamId, info]) => {
    (info?.players || []).forEach((entry) => {
      if (entry?.id) {
        retentionMap.set(entry.id, { teamId, price: toFiniteNumber(entry.price, 0) });
      }
    });
  });

  await withTransaction(db, async (client) => {
    // 1. Seed Franchises
    for (const t of TEAMS) {
      const theme = TEAM_THEME[t.id] || {
        fullName: t.name,
        primary: '#1D4ED8',
        accent: '#D4AF37',
        text: '#FFFFFF',
      };
      await client.query(
        `INSERT INTO teams (
           id, short_name, full_name, bot_coach_name, primary_color, accent_color, text_color, logo_path, slogan
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO UPDATE SET
           full_name = EXCLUDED.full_name,
           bot_coach_name = EXCLUDED.bot_coach_name,
           primary_color = EXCLUDED.primary_color,
           accent_color = EXCLUDED.accent_color,
           slogan = EXCLUDED.slogan,
           updated_at = NOW()`,
        [
          t.id,
          t.shortName || t.id,
          theme.fullName,
          t.botName || `${t.id} Coach`,
          theme.primary,
          theme.accent,
          theme.text,
          t.logo || null,
          TEAM_SLOGANS[t.id] || null,
        ]
      );
    }

    // 2. Seed Players & Statistics
    for (const p of IPL_PLAYERS) {
      const retained = retentionMap.get(p.id);
      const imgUrl = p.image && !String(p.image).startsWith('data:image/svg') ? p.image : null;
      await client.query(
        `INSERT INTO players (
           id, name, country, role, base_price_cr, pool, image_url, is_overseas, is_legend, overall_rating, retained_team_id, retained_price_cr
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (id) DO UPDATE SET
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
        [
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
        ]
      );

      const s = p.stats || {};
      await client.query(
        `INSERT INTO player_statistics (
           player_id, matches, runs, wickets, batting_average, strike_rate, economy, highest_score, raw_stats
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
         ON CONFLICT (player_id) DO UPDATE SET
           matches = EXCLUDED.matches,
           runs = EXCLUDED.runs,
           wickets = EXCLUDED.wickets,
           raw_stats = EXCLUDED.raw_stats,
           updated_at = NOW()`,
        [
          p.id,
          Math.max(0, parseInt(s.matches ?? p.matches ?? 0, 10) || 0),
          Math.max(0, parseInt(s.runs ?? p.runs ?? 0, 10) || 0),
          Math.max(0, parseInt(s.wickets ?? p.wickets ?? 0, 10) || 0),
          toFiniteNumber(s.avg ?? s.average, 0),
          toFiniteNumber(s.sr ?? p.strikeRate, 0),
          toFiniteNumber(s.econ ?? p.economy, 0),
          s.hs != null ? String(s.hs) : null,
          JSON.stringify(s),
        ]
      );
    }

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
