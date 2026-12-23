/**
 * Cloudflare Worker API for IPL Auction (Shared across Web, Android & iOS)
 * Database: Cloudflare D1 (SQLite) + Expo Push Notifications Relay
 */

const ALLOWED_CLIENTS = new Set([
  'ipl-auction-web',
  'ipl-auction-mobile',
  'ipl-auction-android',
  'ipl-auction-ios',
  'crickauction-web', // legacy web compatibility
]);

let cachedGoogleJwks = { keys: null, expiresAt: 0 };

async function verifyFirebaseBearer(request, env) {
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const decodeB64Url = (s) => {
      const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
      const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      const bin = atob(pad);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      return bytes;
    };

    const header = JSON.parse(new TextDecoder().decode(decodeB64Url(parts[0])));
    const payload = JSON.parse(new TextDecoder().decode(decodeB64Url(parts[1])));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.sub || (payload.exp && payload.exp < nowSec)) return null;
    if (env.FIREBASE_PROJECT_ID && payload.aud !== env.FIREBASE_PROJECT_ID) {
      return null;
    }

    if (!cachedGoogleJwks.keys || Date.now() > cachedGoogleJwks.expiresAt) {
      const jwksRes = await fetch(
        'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
      );
      if (jwksRes.ok) {
        const jwksJson = await jwksRes.json();
        cachedGoogleJwks = {
          keys: jwksJson.keys || [],
          expiresAt: Date.now() + 60 * 60 * 1000,
        };
      }
    }

    const matchingKey = (cachedGoogleJwks.keys || []).find((k) => k.kid === header.kid);
    if (!matchingKey) {
      return null;
    }

    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      matchingKey,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const data = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const sig = decodeB64Url(parts[2]);
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, sig, data);
    if (!valid) return null;

    return {
      uid: payload.sub,
      email: payload.email || null,
      name: payload.name || null,
    };
  } catch {
    return null;
  }
}

function isAllowedOrigin(origin, env = {}) {
  if (!origin) return false;
  try {
    const { hostname } = new URL(origin);
    const host = hostname.toLowerCase();
    const extraDomain = (env.ALLOWED_DOMAIN || '').toLowerCase();
    const extraOrigins = String(env.CORS_ORIGINS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (extraOrigins.includes(origin.toLowerCase())) return true;
    const isDev = env.NODE_ENV !== 'production' && env.ENVIRONMENT !== 'production';
    return (
      host === 'iplauction.app' ||
      host.endsWith('.iplauction.app') ||
      host === 'iplauctionlive.com' ||
      host.endsWith('.iplauctionlive.com') ||
      (extraDomain && (host === extraDomain || host.endsWith(`.${extraDomain}`))) ||
      (isDev && (host === 'localhost' || host === '127.0.0.1' || host === '[::1]'))
    );
  } catch {
    return false;
  }
}

function getCorsHeaders(origin, env = {}) {
  const allowed = isAllowedOrigin(origin, env);
  return {
    'Access-Control-Allow-Origin': allowed ? origin : (env.PUBLIC_WEB_ORIGIN || 'https://iplauction.app'),
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-IPL-Auction-Client, X-CrickAuction-Client',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}

function parseJsonField(val, fallback = null) {
  if (!val) return fallback;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

function stringifyJsonField(val) {
  if (val === undefined || val === null) return null;
  return typeof val === 'string' ? val : JSON.stringify(val);
}

// --- Rate Limiter (Sliding 60s Window per Client IP) ---
const rateLimitMap = new Map();
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
let lastRateLimitCleanup = Date.now();

function cleanupRateLimits(now) {
  if (now - lastRateLimitCleanup < 5 * 60 * 1000) return;
  lastRateLimitCleanup = now;
  for (const [key, entry] of rateLimitMap.entries()) {
    if (now > entry.resetAt) {
      rateLimitMap.delete(key);
    }
  }
}

function checkRateLimit(ip, category = 'read') {
  if (!ip) return { allowed: true };
  const now = Date.now();
  cleanupRateLimits(now);

  const key = `${category}:${ip}`;
  let entry = rateLimitMap.get(key);

  if (!entry || now > entry.resetAt) {
    entry = { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS };
    rateLimitMap.set(key, entry);
    return { allowed: true };
  }

  entry.count += 1;
  // Maximum operations per 60-second window per IP
  const maxLimit = category === 'write' ? 40 : 60;
  if (entry.count > maxLimit) {
    const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    return { allowed: false, retryAfter };
  }

  return { allowed: true };
}

/**
 * Epoch timestamp of midnight IST (00:00:00 of current day in Indian Standard Time, UTC+5:30).
 */
function getStartOfTodayIST() {
  const now = new Date();
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const istTime = new Date(now.getTime() + istOffsetMs);
  istTime.setUTCHours(0, 0, 0, 0);
  return istTime.getTime() - istOffsetMs;
}

/**
 * Reconciles platform stats at midnight.
 * HYPER-OPTIMIZED FOR CLOUDFLARE D1 FREE TIER:
 * - Exactly 1 single-row write (updates only platform_stats 'global' row).
 * - Index-only count read (queries only today's created rooms, scanning ~0-20 rows).
 * - Never modifies historical auction rows to avoid burning write quota.
 */
async function reconcileDailyStats(env) {
  const startOfTodayIST = getStartOfTodayIST();
  const now = Date.now();

  try {
    // 1. Read count of active rooms created today using the (status, created_at) index
    const countRow = await env.DB.prepare(
      `SELECT COUNT(*) as active_today 
       FROM auctions 
       WHERE status IN ('waiting', 'active', 'paused') AND created_at >= ?`
    ).bind(startOfTodayIST).first();

    const activeCount = countRow?.active_today ?? 0;

    // 2. Exactly 1 row write to update platform_stats
    await env.DB.prepare(
      `INSERT INTO platform_stats (id, total_count, active_count, updated_at)
       VALUES ('global', 0, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         active_count = excluded.active_count,
         updated_at = excluded.updated_at`
    ).bind(activeCount, now).run();

    return activeCount;
  } catch (err) {
    console.error('[reconcileDailyStats-error]', err);
    return 0;
  }
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin') || request.headers.get('Referer') || '';
    const clientHeader =
      request.headers.get('X-IPL-Auction-Client') ||
      request.headers.get('X-CrickAuction-Client') ||
      '';
    const verifiedUser = await verifyFirebaseBearer(request, env);

    const json = (data, status = 200, extraHeaders = {}) => {
      return new Response(JSON.stringify(data), {
        status,
        headers: {
          'Content-Type': 'application/json',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
          'Referrer-Policy': 'strict-origin-when-cross-origin',
          ...getCorsHeaders(origin, env),
          ...extraHeaders,
        },
      });
    };

    // --- 0. CORS Preflight ---
    if (request.method === 'OPTIONS') {
      const allowed = isAllowedOrigin(origin, env) || ALLOWED_CLIENTS.has(clientHeader);
      return new Response(null, {
        status: allowed ? 204 : 403,
        headers: {
          ...getCorsHeaders(origin, env),
          'Cache-Control': 'public, max-age=86400',
        },
      });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');

    // Health check endpoint
    if (request.method === 'GET' && (path === '' || path === '/api' || path === '/health')) {
      return json({
        status: 'ok',
        service: 'ipl-auction-api',
        platforms: ['web', 'android', 'ios'],
        timestamp: Date.now(),
      });
    }

    // --- Security Checks ---
    // 1. Origin Restriction: Reject browser requests from unauthorized origins on mutating endpoints
    const isPublicRead =
      request.method === 'GET' &&
      (path === '/api/stats' ||
        path === '/api/public-rooms' ||
        path === '/api/catalog' ||
        path.endsWith('/ai-rating'));
    if (origin && !isAllowedOrigin(origin, env) && !isPublicRead) {
      return new Response(JSON.stringify({ error: 'Origin not allowed' }), {
        status: 403,
        headers: {
          'Content-Type': 'application/json',
          ...getCorsHeaders(origin, env),
        },
      });
    }

    // 2. Mutating Operations Protection: Require a verified Firebase ID token when configured.
    //    (Legacy fallback checks Origin/client header only when Firebase auth is not configured.)
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
      const requireVerifiedAuth =
        env.REQUIRE_FIREBASE_AUTH === 'true' || Boolean(env.FIREBASE_PROJECT_ID);
      if (requireVerifiedAuth) {
        if (!verifiedUser) {
          return json({ error: 'Authentication required' }, 401);
        }
      } else {
        const isAllowed =
          isAllowedOrigin(origin, env) ||
          ALLOWED_CLIENTS.has(clientHeader) ||
          Boolean(verifiedUser);
        if (!isAllowed) {
          return json({ error: 'Unauthorized request source' }, 403);
        }
      }
    }

    // 3. Server-Side Rate Limiter (Per client IP)
    const clientIp =
      request.headers.get('CF-Connecting-IP') ||
      request.headers.get('X-Forwarded-For') ||
      'unknown';
    const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method);
    const rateLimit = checkRateLimit(clientIp, isMutation ? 'write' : 'read');

    if (!rateLimit.allowed) {
      return new Response(
        JSON.stringify({
          error: `Rate limit exceeded: Too many requests. Please wait ${rateLimit.retryAfter}s before retrying.`,
          retryAfter: rateLimit.retryAfter,
        }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'Retry-After': String(rateLimit.retryAfter),
            ...getCorsHeaders(origin, env),
          },
        },
      );
    }

    try {

      // --- 1. Public Rooms Directory & Stats Consolidated (Edge-Cached 15s) ---
      if (request.method === 'GET' && path === '/api/public-rooms') {
        const cache = caches.default;
        const cacheUrl = new URL(url.origin + '/api/public-rooms');
        const cacheKey = new Request(cacheUrl.toString(), { method: 'GET' });
        let cached = await cache.match(cacheKey);
        if (cached) return cached;

        // Active waiting rooms created in the last 20 minutes with online admin/host
        const twentyMinutesAgo = Date.now() - 20 * 60 * 1000;
        const startOfTodayIST = getStartOfTodayIST();
        const [roomsRes, statsRow] = await Promise.all([
          env.DB.prepare(
            `SELECT id, server, auction_type, squad_limit, overseas_limit, settings, players, host_online, created_at 
             FROM auctions 
             WHERE is_public = 1 AND status = 'waiting' AND host_online = 1 AND created_at >= ? 
             ORDER BY created_at DESC LIMIT 20`
          ).bind(twentyMinutesAgo).all(),
          env.DB.prepare(
            `SELECT active_count, updated_at FROM platform_stats WHERE id = 'global' LIMIT 1`
          ).first().catch(() => null),
        ]);

        let liveActiveCount = statsRow?.active_count ?? 0;
        if (!statsRow?.updated_at || statsRow.updated_at < startOfTodayIST) {
          liveActiveCount = await reconcileDailyStats(env);
        }

        const formatted = (roomsRes.results || []).map((r) => {
          const players = parseJsonField(r.players, []);
          const settings = parseJsonField(r.settings, {});
          return {
            id: r.id,
            server: r.server || 'server-1',
            type: r.auction_type || 'mega',
            playerCount: Array.isArray(players) ? players.length : 1,
            maxPlayers: 10,
            hostName: Array.isArray(players) && players[0] ? players[0].name : 'Host',
            hostOnline: r.host_online !== 0,
            budget: settings.budget || 120,
            createdAt: r.created_at,
          };
        });

        const response = json({ data: formatted, activeCount: liveActiveCount }, 200, {
          'Cache-Control': 'public, max-age=10, s-maxage=15, stale-while-revalidate=30',
        });
        ctx.waitUntil(cache.put(cacheKey, response.clone()));
        return response;
      }

      // --- 1.1 Fast Platform Stats (Single-Row Read, Edge-Cached 30s) ---
      if (request.method === 'GET' && path === '/api/stats') {
        const cache = caches.default;
        const cacheUrl = new URL(url.origin + '/api/stats');
        const cacheKey = new Request(cacheUrl.toString(), { method: 'GET' });
        let cached = await cache.match(cacheKey);
        if (cached) return cached;

        const startOfTodayIST = getStartOfTodayIST();
        const row = await env.DB.prepare(
          `SELECT active_count, updated_at FROM platform_stats WHERE id = 'global' LIMIT 1`
        ).first();

        let activeCount = row?.active_count || 0;
        if (!row?.updated_at || row.updated_at < startOfTodayIST) {
          activeCount = await reconcileDailyStats(env);
        }

        const data = {
          activeCount: Math.max(0, activeCount),
        };

        const response = json(data, 200, {
          'Cache-Control': 'public, max-age=30, s-maxage=30, stale-while-revalidate=60',
        });
        ctx.waitUntil(cache.put(cacheKey, response.clone()));
        return response;
      }

      // --- 2.0 AI Squad Rating & Analysis (Cached in D1) ---
      if (path.endsWith('/ai-rating')) {
        const id = path.replace('/api/auctions/', '').replace('/ai-rating', '').trim();

        if (request.method === 'GET') {
          const existing = await env.DB.prepare(
            `SELECT ai_analysis FROM auctions WHERE id = ? LIMIT 1`
          ).bind(id).first();

          if (existing?.ai_analysis) {
            const parsed = parseJsonField(existing.ai_analysis, null);
            // Only serve cache if it has modern 0-100 score
            if (parsed && parsed.winner && parsed.winner.score !== undefined) {
              return json({
                success: true,
                cached: true,
                analysis: parsed,
              });
            }
          }
          return json({ success: true, cached: false, analysis: null });
        }

        if (request.method === 'POST') {
          const body = await request.json();
          const { mode = 'Mega Auction', teams = [], force = false } = body;

          // Check if valid modern analysis is already cached or within 60s cooldown
          const existing = await env.DB.prepare(
            `SELECT ai_analysis FROM auctions WHERE id = ? LIMIT 1`
          ).bind(id).first();

          if (existing?.ai_analysis) {
            const parsed = parseJsonField(existing.ai_analysis, null);
            if (parsed && parsed.winner && parsed.winner.score !== undefined) {
              const ageMs = Date.now() - (parsed.generatedAt || 0);
              // 60-second cooldown per room prevents spamming or multiple concurrent member clicks
              if (!force || ageMs < 60 * 1000) {
                return json({
                  success: true,
                  cached: true,
                  cooldown: Math.max(0, Math.ceil((60 * 1000 - ageMs) / 1000)),
                  analysis: parsed,
                });
              }
            }
          }

          if (!teams || teams.length === 0) {
            return json({ error: 'No teams provided for evaluation' }, 400);
          }

          if (!env.GROQ_API_KEY) {
            return json({ error: 'AI analysis service unconfigured' }, 503);
          }

          // Build prompt with all players from each squad + mode context
          const teamsContext = teams.map((t) => {
            const roster = t.roster || t.players || (t.topStars ? t.topStars.map(s => s.name).join(', ') : 'None');
            return `- [${t.teamId || t.teamName}] ${t.teamName || t.teamId} (Spent ₹${t.spent || 0}Cr, ${t.playerCount || 0} players):\n  Roster: ${roster}`;
          }).join('\n');

          const prompt = `You are a world-class IPL cricket scout and analyst.
Analyze the complete squads for each franchise in the context of this game mode: ${mode}.
Evaluate every player's role, squad balance, depth, and fit for this specific format.
Give each squad a rating from 0 to 100 based on their readiness to win this format, and a 1-2 line punchy squad review.

Teams:
${teamsContext}

Respond ONLY with valid JSON in this exact structure without markdown:
{
  "winner": {
    "teamId": "Team code inside brackets e.g. CSK",
    "score": 92,
    "badge": "e.g. Best Overall Squad",
    "title": "e.g. Tournament Favorites",
    "verdict": "1-2 punchy lines explaining why they won the auction in this mode."
  },
  "teams": [
    {
      "teamId": "Team code inside brackets e.g. CSK",
      "score": 92,
      "grade": "A+",
      "title": "e.g. Bowling Powerhouse",
      "verdict": "1-2 punchy lines on squad strengths and weaknesses in this mode."
    }
  ]
}`;

          try {
            const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${env.GROQ_API_KEY}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                model: 'qwen/qwen3.8-27b',
                messages: [
                  { role: 'system', content: 'You are an IPL cricket auction scout engine. You output strictly raw JSON matching the schema.' },
                  { role: 'user', content: prompt },
                ],
                response_format: { type: 'json_object' },
                max_tokens: 1500,
                temperature: 0.5,
              }),
            });

            if (!groqRes.ok) {
              console.warn('[groq-error]', groqRes.status);
              return json({ success: false, error: 'AI rating service temporarily unavailable.' }, 502);
            }

            const groqData = await groqRes.json();
            const rawContent = groqData.choices?.[0]?.message?.content || '{}';
            const parsed = parseJsonField(rawContent, null);

            if (parsed && parsed.winner) {
              parsed.generatedAt = Date.now();
              // Persist to D1 (upsert so local solo rooms without an existing record also persist)
              try {
                await env.DB.prepare(
                  `INSERT INTO auctions (id, status, ai_analysis, created_at)
                   VALUES (?, 'completed', ?, unixepoch())
                   ON CONFLICT(id) DO UPDATE SET ai_analysis = excluded.ai_analysis`
                ).bind(id, JSON.stringify(parsed)).run();
              } catch (dbErr) {
                console.warn('[ai-d1-upsert-err]', dbErr);
              }

              return json({ success: true, cached: false, analysis: parsed });
            }

            return json({ success: false, error: 'Invalid analysis structure' }, 200);
          } catch (aiErr) {
            console.error('[ai-rating-error]', aiErr);
            return json({ success: false, error: 'AI rating failed.' }, 500);
          }
        }
      }

      // --- 2. Single Auction Lookup (Cached 10s) ---
      if (request.method === 'GET' && path.startsWith('/api/auctions/')) {
        const id = path.replace('/api/auctions/', '').trim();
        const row = await env.DB.prepare(
          `SELECT * FROM auctions WHERE id = ? LIMIT 1`
        ).bind(id).first();

        if (!row) {
          return json({ data: null }, 200, { 'Cache-Control': 'public, max-age=5' });
        }

        return json({
          data: {
            ...row,
            settings: parseJsonField(row.settings, {}),
            players: parseJsonField(row.players, []),
            banned_players: parseJsonField(row.banned_players, []),
          },
        }, 200, {
          'Cache-Control': 'public, max-age=10, s-maxage=15, stale-while-revalidate=30',
        });
      }

      // --- 3. Create / Upsert Auction ---
      if (request.method === 'POST' && path === '/api/auctions') {
        const body = await request.json();
        const {
          id,
          server = 'server-1',
          auction_type = 'mega',
          status = 'waiting',
          is_public = 1,
          host_online = 1,
          squad_limit = 25,
          overseas_limit = 8,
          settings,
          players,
          banned_players,
          mode = 'insert',
        } = body;

        if (!id) return json({ error: 'Missing id' }, 400);

        if (mode === 'insert') {
          // Check collision
          const existing = await env.DB.prepare(
            `SELECT id FROM auctions WHERE id = ? LIMIT 1`
          ).bind(id).first();

          if (existing) {
            return json({ error: 'Room code already taken', code: 'ROOM_CODE_TAKEN' }, 409);
          }
        }

        const insertAuctionStmt = env.DB.prepare(
          `INSERT INTO auctions (
            id, server, auction_type, status, is_public, host_online, squad_limit, overseas_limit, settings, players, banned_players, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            server = excluded.server,
            status = excluded.status,
            is_public = excluded.is_public,
            host_online = excluded.host_online,
            settings = COALESCE(excluded.settings, auctions.settings),
            players = COALESCE(excluded.players, auctions.players),
            banned_players = COALESCE(excluded.banned_players, auctions.banned_players)`
        ).bind(
          id,
          server,
          auction_type,
          status,
          is_public ? 1 : 0,
          host_online ? 1 : 0,
          squad_limit,
          overseas_limit,
          stringifyJsonField(settings),
          stringifyJsonField(players),
          stringifyJsonField(banned_players),
          Date.now()
        );

        if (mode === 'insert') {
          await env.DB.batch([
            insertAuctionStmt,
            env.DB.prepare(
              `UPDATE platform_stats SET total_count = total_count + 1, active_count = active_count + 1, updated_at = ? WHERE id = 'global'`
            ).bind(Date.now()),
          ]);
        } else {
          await insertAuctionStmt.run();
        }

        return json({ success: true, id });
      }

      // --- 4. Patch Auction Status / Players ---
      if (request.method === 'PATCH' && path.startsWith('/api/auctions/')) {
        const id = path.replace('/api/auctions/', '').trim();
        const body = await request.json();

        const updates = [];
        const bindings = [];

        if (body.status !== undefined) {
          updates.push('status = ?');
          bindings.push(body.status);
        }
        if (body.host_online !== undefined) {
          updates.push('host_online = ?');
          bindings.push(body.host_online ? 1 : 0);
        }
        if (body.players !== undefined) {
          updates.push('players = ?');
          bindings.push(stringifyJsonField(body.players));
        }
        if (body.banned_players !== undefined) {
          updates.push('banned_players = ?');
          bindings.push(stringifyJsonField(body.banned_players));
        }
        if (body.settings !== undefined) {
          updates.push('settings = ?');
          bindings.push(stringifyJsonField(body.settings));
        }

        if (updates.length > 0) {
          bindings.push(id);
          const stmts = [
            env.DB.prepare(`UPDATE auctions SET ${updates.join(', ')} WHERE id = ?`).bind(...bindings),
          ];

          if (body.status !== undefined) {
            const current = await env.DB.prepare(`SELECT status FROM auctions WHERE id = ? LIMIT 1`).bind(id).first();
            const prevStatus = current?.status || 'waiting';

            // Only update active_count when status genuinely transitions to terminal (completed/cancelled)
            if (body.status !== prevStatus && (body.status === 'completed' || body.status === 'cancelled')) {
              if (prevStatus === 'active' || prevStatus === 'waiting' || prevStatus === 'paused') {
                stmts.push(
                  env.DB.prepare(
                    `UPDATE platform_stats SET active_count = MAX(0, active_count - 1), updated_at = ? WHERE id = 'global'`
                  ).bind(Date.now())
                );
              }
            }
          }

          await env.DB.batch(stmts);
        }

        return json({ success: true, id });
      }

      // --- 5. Delete Auction (Cascades to Teams) ---
      if (request.method === 'DELETE' && path.startsWith('/api/auctions/')) {
        const id = path.replace('/api/auctions/', '').trim();
        await env.DB.batch([
          env.DB.prepare(`DELETE FROM teams WHERE auction_id = ?`).bind(id),
          env.DB.prepare(`DELETE FROM auctions WHERE id = ?`).bind(id),
          env.DB.prepare(
            `UPDATE platform_stats SET active_count = MAX(0, active_count - 1), updated_at = ? WHERE id = 'global'`
          ).bind(Date.now()),
        ]);
        return json({ success: true, id });
      }

      // --- 6. Upsert Teams (Single or Batch) ---
      if (request.method === 'POST' && (path === '/api/teams' || path === '/api/teams/batch')) {
        const body = await request.json();
        const items = Array.isArray(body) ? body : (body.teams ? body.teams : [body]);

        // Server-side guard: filter out bot teams (only human profile history is stored in teams table)
        const validTeams = items.filter((t) => {
          const uid = t.user_id || t.userId || '';
          return !String(uid).startsWith('bot_');
        });

        if (validTeams.length === 0) {
          return json({ success: true, count: 0, note: 'Skipped bot teams' });
        }

        const statements = validTeams.map((t) => {
          return env.DB.prepare(
            `INSERT INTO teams (
              id, auction_id, user_id, team_id, team_name, budget_remaining, spent, squad, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              team_name = excluded.team_name,
              budget_remaining = excluded.budget_remaining,
              spent = excluded.spent,
              squad = excluded.squad`
          ).bind(
            t.id,
            t.auction_id || t.auctionId,
            t.user_id || t.userId,
            t.team_id || t.teamId,
            t.team_name || t.teamName || 'Unknown',
            t.budget_remaining ?? t.budgetRemaining ?? 120,
            t.spent ?? 0,
            stringifyJsonField(t.squad || []),
            t.created_at || Date.now()
          );
        });

        if (statements.length > 0) {
          await env.DB.batch(statements);
        }

        return json({ success: true, count: statements.length });
      }

      // --- 7. Get Teams for Auction ---
      if (request.method === 'GET' && path === '/api/teams') {
        const auctionId = url.searchParams.get('auctionId');
        if (!auctionId) return json({ data: [] });

        // Fast path: check if auction row has complete finalTeams embedded in settings
        const auctionRow = await env.DB.prepare(
          `SELECT settings FROM auctions WHERE id = ? LIMIT 1`
        ).bind(auctionId).first();

        const settings = parseJsonField(auctionRow?.settings, {});
        if (Array.isArray(settings?.finalTeams) && settings.finalTeams.length > 0) {
          const normalized = settings.finalTeams.map((t) => ({
            ...t,
            id: t.id,
            auction_id: t.auction_id || t.auctionId,
            auctionId: t.auctionId || t.auction_id,
            user_id: t.user_id || t.userId,
            userId: t.userId || t.user_id,
            team_id: t.team_id || t.teamId,
            teamId: t.teamId || t.team_id,
            team_name: t.team_name || t.teamName,
            teamName: t.teamName || t.team_name,
            budget_remaining: t.budget_remaining ?? t.budgetRemaining ?? null,
            budgetRemaining: t.budgetRemaining ?? t.budget_remaining ?? null,
            spent: t.spent ?? 0,
            squad: parseJsonField(t.squad, t.squad || []),
          }));
          return json({ data: normalized }, 200, {
            'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=600',
          });
        }

        const { results } = await env.DB.prepare(
          `SELECT * FROM teams WHERE auction_id = ?`
        ).bind(auctionId).all();

        const formatted = (results || []).map((t) => ({
          ...t,
          auctionId: t.auction_id,
          userId: t.user_id,
          teamId: t.team_id,
          teamName: t.team_name,
          budgetRemaining: t.budget_remaining,
          squad: parseJsonField(t.squad, []),
        }));

        return json({ data: formatted }, 200, {
          'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=600',
        });
      }

      // --- 8. User History (Private Cached 60s) ---
      if (request.method === 'GET' && path === '/api/history') {
        const userId = url.searchParams.get('userId');
        if (!userId) return json({ data: [] });

        const { results: teamRows } = await env.DB.prepare(
          `SELECT t.*, a.settings AS auction_settings, a.status AS auction_status, 
                  a.auction_type, a.overseas_limit, a.squad_limit, a.server AS auction_server
           FROM teams t
           LEFT JOIN auctions a ON t.auction_id = a.id
           WHERE t.user_id = ?
           ORDER BY t.created_at DESC
           LIMIT 20`
        ).bind(userId).all();

        const formatted = (teamRows || []).map((t) => {
          const auctionSettings = parseJsonField(t.auction_settings, {});
          return {
            id: t.id,
            roomId: t.auction_id,
            server: t.auction_server || auctionSettings.server || 'server-1',
            teamId: t.team_id,
            teamName: t.team_name,
            mode: t.auction_type || 'mega',
            status: t.auction_status || 'waiting',
            budgetRemaining: t.budget_remaining,
            spent: t.spent,
            overseasLimit: t.overseas_limit || 8,
            squadLimit: t.squad_limit || 25,
            squad: parseJsonField(t.squad, []),
            createdAt: t.created_at,
          };
        });

        return json({ data: formatted }, 200, {
          'Cache-Control': 'private, max-age=60, stale-while-revalidate=120',
        });
      }

      // --- 9. Delete User History Entry ---
      if (request.method === 'DELETE' && path.startsWith('/api/teams/')) {
        const id = path.replace('/api/teams/', '').trim();
        await env.DB.prepare(`DELETE FROM teams WHERE id = ?`).bind(id).run();
        return json({ success: true, id });
      }

      // --- 10. Admin Auctions & Stats (Single-Row Stats Read) ---
      if (request.method === 'GET' && path === '/api/admin/auctions') {
        const [statsRes, listRes] = await env.DB.batch([
          env.DB.prepare(`SELECT total_count, active_count FROM platform_stats WHERE id = 'global' LIMIT 1`),
          env.DB.prepare(`SELECT id, server, auction_type, status, created_at FROM auctions ORDER BY created_at DESC LIMIT 100`),
        ]);

        const stats = statsRes.results?.[0] || {};
        const totalCount = stats.total_count || 0;
        const activeCount = stats.active_count || 0;

        return json({
          totalCount,
          activeCount,
          completedCount: Math.max(0, totalCount - activeCount),
          auctions: listRes.results || [],
        });
      }

      // --- 10.1 Admin Reconcile Stats (Manual or Automation Trigger) ---
      if ((request.method === 'POST' || request.method === 'GET') && path === '/api/admin/reconcile-stats') {
        const count = await reconcileDailyStats(env);
        return json({ success: true, activeCount: count, message: 'Stats reconciled to midnight IST window' });
      }

      // --- 11. Shared Catalog Metadata (Franchises & Modes for Web/Android/iOS) ---
      if (request.method === 'GET' && path === '/api/catalog') {
        return json({
          appName: 'IPL Auction',
          version: '2.0.0',
          platforms: ['web', 'android', 'ios'],
          modes: [
            { id: 'mini', name: 'Mini Auction (IPL 2027)', budgetCr: 130, maxSquad: 25, maxOverseas: 8 },
            { id: 'mega', name: 'Mega Auction', budgetCr: 120, maxSquad: 25, maxOverseas: 8 },
            { id: 'sprint11', name: 'Classic XI', budgetCr: 90, maxSquad: 11, maxOverseas: 4 },
            { id: 'sprint5', name: 'Mini Sprint', budgetCr: 60, maxSquad: 5, maxOverseas: 2 },
            { id: 'legends', name: 'All-Time Legends', budgetCr: 100, maxSquad: 15, maxOverseas: 5 },
          ],
          teams: ['MI', 'CSK', 'RCB', 'KKR', 'DC', 'PBKS', 'RR', 'SRH', 'GT', 'LSG'],
        }, 200, { 'Cache-Control': 'public, max-age=3600' });
      }

      // --- 12. Shared Cross-Platform User Profile (Settings & Preferences) ---
      if (path === '/api/profile') {
        if (request.method === 'GET') {
          const userId = verifiedUser?.uid || (url.searchParams.get('userId') || '').trim();
          if (!userId) return json({ error: 'userId is required' }, 400);
          const profile = await env.DB.prepare(
            `SELECT user_id, display_name, email, favorite_team, role, theme_preference, notifications_enabled, platform, updated_at
             FROM user_profiles WHERE user_id = ? LIMIT 1`
          ).bind(userId).first();
          return json({ data: profile || null });
        }

        if (request.method === 'PUT' || request.method === 'POST') {
          const body = await request.json();
          const userId = String(body.userId || verifiedUser?.uid || '').trim();
          if (!userId) return json({ error: 'userId is required' }, 400);
          if (verifiedUser?.uid && verifiedUser.uid !== userId) {
            return json({ error: 'Forbidden: cannot modify another user profile' }, 403);
          }

          const now = Date.now();
          await env.DB.prepare(
            `INSERT INTO user_profiles (
               user_id, display_name, email, favorite_team, role, theme_preference, notifications_enabled, platform, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(user_id) DO UPDATE SET
               display_name = COALESCE(excluded.display_name, user_profiles.display_name),
               email = COALESCE(excluded.email, user_profiles.email),
               favorite_team = COALESCE(excluded.favorite_team, user_profiles.favorite_team),
               theme_preference = COALESCE(excluded.theme_preference, user_profiles.theme_preference),
               notifications_enabled = excluded.notifications_enabled,
               platform = COALESCE(excluded.platform, user_profiles.platform),
               updated_at = excluded.updated_at`
          ).bind(
            userId,
            body.displayName || null,
            body.email || verifiedUser?.email || null,
            body.favoriteTeam || 'MI',
            body.role || 'manager',
            body.themePreference === 'light' ? 'light' : 'dark',
            body.notificationsEnabled === false || body.notificationsEnabled === 0 ? 0 : 1,
            body.platform || 'web',
            now
          ).run();

          return json({ success: true, userId, updatedAt: now });
        }
      }

      // --- 13. Expo Push Notification Token Registration & Dispatch ---
      if (path === '/api/notifications/register') {
        if (request.method === 'POST') {
          const body = await request.json();
          const token = String(body.token || '').trim();
          const userId = String(body.userId || verifiedUser?.uid || '').trim();
          const platform = String(body.platform || 'android').toLowerCase();
          if (!token || !userId) {
            return json({ error: 'token and userId are required' }, 400);
          }
          if (verifiedUser?.uid && verifiedUser.uid !== userId) {
            return json({ error: 'Forbidden: token user mismatch' }, 403);
          }

          await env.DB.prepare(
            `INSERT INTO push_tokens (token, user_id, platform, device_name, enabled, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(token) DO UPDATE SET
               user_id = excluded.user_id,
               platform = excluded.platform,
               device_name = excluded.device_name,
               enabled = excluded.enabled,
               updated_at = excluded.updated_at`
          ).bind(
            token,
            userId,
            platform === 'ios' ? 'ios' : 'android',
            body.deviceName || null,
            body.enabled === false ? 0 : 1,
            Date.now()
          ).run();

          return json({ success: true });
        }

        if (request.method === 'DELETE') {
          const body = await request.json().catch(() => ({}));
          const token = String(body.token || url.searchParams.get('token') || '').trim();
          if (!token) return json({ error: 'token is required' }, 400);
          await env.DB.prepare(`DELETE FROM push_tokens WHERE token = ?`).bind(token).run();
          return json({ success: true });
        }
      }

      if (request.method === 'POST' && path === '/api/notifications/dispatch') {
        const body = await request.json();
        const userIds = Array.isArray(body.userIds) ? body.userIds.filter(Boolean).slice(0, 20) : [];
        const title = String(body.title || 'IPL Auction').slice(0, 80);
        const messageBody = String(body.body || '').slice(0, 240);
        const data = body.data && typeof body.data === 'object' ? body.data : {};

        if (userIds.length === 0 || !messageBody) {
          return json({ sent: 0, skipped: true });
        }

        const placeholders = userIds.map(() => '?').join(', ');
        const tokenRows = await env.DB.prepare(
          `SELECT token FROM push_tokens WHERE enabled = 1 AND user_id IN (${placeholders})`
        ).bind(...userIds).all();

        const tokens = (tokenRows.results || []).map((r) => r.token).filter(Boolean);
        if (tokens.length === 0) {
          return json({ sent: 0 });
        }

        const messages = tokens.map((to) => ({
          to,
          sound: 'default',
          title,
          body: messageBody,
          data,
        }));

        const expoRes = await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(messages),
        });

        const expoBody = await expoRes.json().catch(() => ({}));
        return json({ sent: tokens.length, expo: expoBody });
      }

      return json({ error: 'Endpoint not found' }, 404);
    } catch (err) {
      console.error('[worker-error]', err);
      return json({ error: err.message || 'Internal error' }, 500);
    }
  },

  // --- Cloudflare Cron Scheduled Trigger (Every Midnight at 00:00 IST / 18:30 UTC) ---
  async scheduled(event, env, ctx) {
    ctx.waitUntil(reconcileDailyStats(env));
  },
};
