import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { newDb } from 'pg-mem';
import WebSocket from 'ws';

import { loadServerConfig } from '../src/config.js';
import { createLogger } from '../src/utils/logger.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedDatabase } from '../src/db/seed.js';
import { createServerApp } from '../src/app.js';

function createMemDb() {
  const mem = newDb({ autoCreateForeignKeyIndices: true, noAstCoverageCheck: true });
  const pgAdapter = mem.adapters.createPg();
  const pool = new pgAdapter.Pool();
  return {
    query: (text, params) => pool.query(text, params),
    connect: () => pool.connect(),
    execScript: (sql) => mem.public.none(sql),
    end: () => pool.end(),
  };
}

async function bootServerOnDb(db, configOverrides = {}) {
  const config = loadServerConfig({
    NODE_ENV: 'test',
    JWT_ACCESS_SECRET: 'test_access_secret_key_for_verification_123456',
    JWT_REFRESH_SECRET: 'test_refresh_secret_key_for_verification_123456',
    ADMIN_EMAIL: 'roopeswara.admin@iplauctionlive.com',
    ADMIN_PASSWORD: 'StrongAdminPassword123!',
    RATE_LIMIT_MAX_REQUESTS: '500',
    AUTH_RATE_LIMIT_MAX: '100',
    ...configOverrides,
  });
  const logger = createLogger({ silent: true });
  const { app, wsHub, auctionService } = createServerApp({ db, config, logger });
  const server = http.createServer(app);
  server.on('upgrade', (req, sock, head) => wsHub.handleUpgrade(req, sock, head));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsBaseUrl = `ws://127.0.0.1:${port}/ws`;

  async function api(path, { method = 'GET', token = null, body = null, headers = {} } = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  }

  async function stopHttpOnly() {
    wsHub.closeAll();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }

  return { config, logger, baseUrl, wsBaseUrl, api, wsHub, auctionService, stopHttpOnly };
}

test('security hardening: production secret enforcement, CORS, solo sync validation, and rate limits', async () => {
  assert.throws(() =>
    loadServerConfig({
      NODE_ENV: 'production',
      JWT_ACCESS_SECRET: 'dev_only_ipl_auction_access_secret_replace_in_production',
      JWT_REFRESH_SECRET: 'unique_valid_prod_refresh_secret_at_least_32_characters_long',
    })
  );
  assert.throws(() =>
    loadServerConfig({
      NODE_ENV: 'production',
      JWT_ACCESS_SECRET: 'identical_32_char_secret_for_both_tokens_12345',
      JWT_REFRESH_SECRET: 'identical_32_char_secret_for_both_tokens_12345',
    })
  );
  assert.throws(() =>
    loadServerConfig({
      NODE_ENV: 'production',
      JWT_ACCESS_SECRET: 'prod_access_secret_unique_random_value_64chars_minimum_xyz123',
      JWT_REFRESH_SECRET: 'prod_refresh_secret_unique_random_value_64chars_minimum_abc789',
      DATABASE_URL: '',
    })
  );
  const validProd = loadServerConfig({
    NODE_ENV: 'production',
    JWT_ACCESS_SECRET: 'prod_access_secret_unique_random_value_64chars_minimum_xyz123',
    JWT_REFRESH_SECRET: 'prod_refresh_secret_unique_random_value_64chars_minimum_abc789',
    DATABASE_URL: 'postgres://iplauction:test@localhost:5432/ipl_auction_test',
  });
  assert.equal(validProd.isProd, true);

  const db = createMemDb();
  const srv = await bootServerOnDb(db, {
    NODE_ENV: 'production',
    CORS_ORIGINS: 'https://www.iplauctionlive.com',
    JWT_ACCESS_SECRET: 'prod_access_secret_unique_random_value_64chars_minimum_xyz123',
    JWT_REFRESH_SECRET: 'prod_refresh_secret_unique_random_value_64chars_minimum_abc789',
    DATABASE_URL: 'postgres://iplauction:test@localhost:5432/ipl_auction_test',
    AUTH_RATE_LIMIT_MAX: '5',
  });

  try {
    await runMigrations(db, { logger: srv.logger });
    await seedDatabase(db, { config: srv.config, logger: srv.logger });

    // Strict prod CORS blocks untrusted localhost/evil origins
    const badCors = await fetch(`${srv.baseUrl}/health`, {
      headers: { Origin: 'https://evil-phishing.example' },
    });
    assert.equal(badCors.status, 403);
    assert.equal(badCors.headers.get('access-control-allow-origin'), null);
    const badCorsJson = await badCors.json();
    assert.equal(badCorsJson.code, 'CORS_BLOCKED');

    const goodCors = await fetch(`${srv.baseUrl}/health`, {
      headers: { Origin: 'https://www.iplauctionlive.com' },
    });
    assert.equal(goodCors.status, 200);
    assert.equal(goodCors.headers.get('access-control-allow-origin'), 'https://www.iplauctionlive.com');

    // Guest login + password change block
    const guestRes = await srv.api('/api/auth/guest', {
      method: 'POST',
      body: { displayName: 'Guest Security Check', platform: 'ios' },
    });
    assert.equal(guestRes.status, 201);

    const chgGuest = await srv.api('/api/auth/change-password', {
      method: 'POST',
      token: guestRes.json.accessToken,
      body: { currentPassword: 'any', newPassword: 'NewPassword123!' },
    });
    assert.equal(chgGuest.status, 403);

    // Malformed solo sync payload rejected by strict Zod schema
    const badSync = await srv.api('/api/auctions/solo/sync', {
      method: 'POST',
      token: guestRes.json.accessToken,
      body: { auctionType: 'invalid_mode', teams: [{ teamId: 'X' }] },
    });
    assert.equal(badSync.status, 400);
    assert.equal(badSync.json.code, 'VALIDATION_ERROR');

    // Brute-force auth rate limit triggers 429 after 5 attempts
    for (let i = 0; i < 4; i++) {
      await srv.api('/api/auth/login', {
        method: 'POST',
        body: { email: 'nonexistent@example.com', password: 'WrongPassword123!' },
      });
    }
    const limited = await srv.api('/api/auth/login', {
      method: 'POST',
      body: { email: 'nonexistent@example.com', password: 'WrongPassword123!' },
    });
    assert.equal(limited.status, 429);
    assert.equal(limited.json.code, 'AUTH_RATE_LIMITED');
  } finally {
    await srv.stopHttpOnly();
    await db.end();
  }
});

test('auction engine 14-scenario suite: concurrency, constraints, disconnect/reconnect, countdown tick, sold/unsold, and backend restart recovery', async () => {
  const db = createMemDb();
  let activeSrv = await bootServerOnDb(db);
  const srv1 = activeSrv;
  let webWs = null;
  let andWs = null;
  await runMigrations(db, { logger: srv1.logger });
  await seedDatabase(db, { config: srv1.config, logger: srv1.logger });

  try {
    // Register 3 multi-platform users: Web Host (MI), Android (CSK), iOS (RCB)
    const [uWeb, uAnd, uIos, uViewer] = await Promise.all([
      srv1.api('/api/auth/register', {
        method: 'POST',
        body: { email: 'mi.web@example.com', password: 'Password123!', displayName: 'MI Web', platform: 'web' },
      }),
      srv1.api('/api/auth/register', {
        method: 'POST',
        body: { email: 'csk.and@example.com', password: 'Password123!', displayName: 'CSK Android', platform: 'android' },
      }),
      srv1.api('/api/auth/register', {
        method: 'POST',
        body: { email: 'rcb.ios@example.com', password: 'Password123!', displayName: 'RCB iOS', platform: 'ios' },
      }),
      srv1.api('/api/auth/guest', {
        method: 'POST',
        body: { displayName: 'Unjoined Viewer', platform: 'web' },
      }),
    ]);

    // Host creates auction room (MI)
    const createRes = await srv1.api('/api/auctions', {
      method: 'POST',
      token: uWeb.json.accessToken,
      body: { auctionType: 'mega', isPublic: true, teamId: 'MI', bidTimerSec: 10 },
    });
    assert.equal(createRes.status, 201);
    const roomId = createRes.json.auction.id;

    // Android & iOS claim CSK & RCB
    await srv1.api(`/api/auctions/${roomId}/team`, {
      method: 'PATCH',
      token: uAnd.json.accessToken,
      body: { teamId: 'CSK' },
    });
    await srv1.api(`/api/auctions/${roomId}/team`, {
      method: 'PATCH',
      token: uIos.json.accessToken,
      body: { teamId: 'RCB' },
    });

    // Connect WebSocket clients
    const openWs = (baseUrl, token, sink) =>
      new Promise((resolve, reject) => {
        const ws = new WebSocket(`${baseUrl}?token=${encodeURIComponent(token)}&roomId=${roomId}`);
        ws.on('message', (b) => sink.push(JSON.parse(b.toString())));
        ws.once('open', () => resolve(ws));
        ws.once('error', reject);
      });

    const webSink = [];
    const andSink = [];
    webWs = await openWs(srv1.wsBaseUrl, uWeb.json.accessToken, webSink);
    andWs = await openWs(srv1.wsBaseUrl, uAnd.json.accessToken, andSink);

    // Verify CSK marked online on WS join
    await new Promise((r) => setTimeout(r, 40));
    let partStatus = await db.query(
      `SELECT is_online FROM auction_participants WHERE auction_id = $1 AND team_id = 'CSK'`,
      [roomId]
    );
    assert.equal(partStatus.rows[0].is_online, true);

    // Start auction
    const startRes = await srv1.api(`/api/auctions/${roomId}/start`, {
      method: 'POST',
      token: uWeb.json.accessToken,
    });
    assert.equal(startRes.status, 200);

    // Scenario 1: One user placing opening bid (MI)
    const bid1 = await srv1.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: uWeb.json.accessToken,
      body: { clientRequestId: 'seq_open_1' },
    });
    assert.equal(bid1.status, 200);
    const bid1Amt = Number(bid1.json.auction.live_state.currentBid);

    // Scenario 4 & 5 & 6: Invalid bid, below-min increment, viewer bid, insufficient purse
    const viewerBid = await srv1.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: uViewer.json.accessToken,
      body: { clientRequestId: 'bad_viewer' },
    });
    assert.equal(viewerBid.status, 403);

    const lowBid = await srv1.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: uAnd.json.accessToken,
      body: { amount: bid1Amt, clientRequestId: 'too_low_1' },
    });
    assert.equal(lowBid.status, 400);
    assert.equal(lowBid.json.code, 'BID_TOO_LOW');

    const overPurseBid = await srv1.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: uIos.json.accessToken,
      body: { amount: 145, clientRequestId: 'over_purse_1' },
    });
    assert.equal(overPurseBid.status, 400);
    assert.equal(overPurseBid.json.code, 'CONSTRAINT_VIOLATION');

    // Scenario 7: Concurrent identical duplicate clientRequestId bids serialize cleanly (no 500 error)
    const dupRace = await Promise.all([
      srv1.api(`/api/auctions/${roomId}/bid`, {
        method: 'POST',
        token: uAnd.json.accessToken,
        body: { amount: bid1Amt + 5, clientRequestId: 'concurrent_dup_key' },
      }),
      srv1.api(`/api/auctions/${roomId}/bid`, {
        method: 'POST',
        token: uAnd.json.accessToken,
        body: { amount: bid1Amt + 5, clientRequestId: 'concurrent_dup_key' },
      }),
    ]);
    assert.ok(dupRace.every((r) => r.status === 200));
    const dupBidRows = await db.query(
      `SELECT COUNT(*)::int AS cnt FROM bids WHERE auction_id = $1 AND client_request_id = 'concurrent_dup_key'`,
      [roomId]
    );
    assert.equal(dupBidRows.rows[0].cnt, 1);

    // Scenario 2 & 3: Multiple teams bidding simultaneously at identical target amount -> only one succeeds!
    const highBeforeRace = bid1Amt + 5;
    const samePriceRace = await Promise.all([
      srv1.api(`/api/auctions/${roomId}/bid`, {
        method: 'POST',
        token: uWeb.json.accessToken,
        body: { amount: highBeforeRace + 2, clientRequestId: 'race_mi' },
      }),
      srv1.api(`/api/auctions/${roomId}/bid`, {
        method: 'POST',
        token: uIos.json.accessToken,
        body: { amount: highBeforeRace + 2, clientRequestId: 'race_rcb' },
      }),
    ]);
    const raceSuccesses = samePriceRace.filter((r) => r.status === 200);
    const raceRejects = samePriceRace.filter((r) => r.status === 400);
    assert.equal(raceSuccesses.length, 1);
    assert.equal(raceRejects.length, 1);
    const winningBidAmt = highBeforeRace + 2;
    const expectedWinnerTeam = raceSuccesses[0].json.auction.live_state.highBidderTeamId;

    // Outbid notification delivered to CSK Android user
    await new Promise((r) => setTimeout(r, 40));
    const notifRes = await srv1.api('/api/notifications', { token: uAnd.json.accessToken });
    assert.equal(notifRes.status, 200);
    assert.ok(notifRes.json.data.some((n) => n.title.includes('Outbid on')));

    // Scenario 8 & 9: CSK disconnects via WS close -> marked offline cleanly, then reconnects -> online + snapshot
    andWs.close();
    await new Promise((r) => setTimeout(r, 50));
    partStatus = await db.query(
      `SELECT is_online FROM auction_participants WHERE auction_id = $1 AND team_id = 'CSK'`,
      [roomId]
    );
    assert.equal(partStatus.rows[0].is_online, false);

    andSink.length = 0;
    andWs = await openWs(srv1.wsBaseUrl, uAnd.json.accessToken, andSink);
    await new Promise((r) => setTimeout(r, 50));
    assert.ok(andSink.some((e) => e.type === 'room:snapshot' && e.data?.auction?.live_state?.currentBid === winningBidAmt));

    // Scenario 14: Backend RESTART mid-auction cleanly preserves active lot & reconnects on new server instance!
    webWs.close();
    andWs.close();
    webWs = null;
    andWs = null;
    await srv1.stopHttpOnly();

    const srv2 = await bootServerOnDb(db);
    activeSrv = srv2;
    const recoveredSnap = await srv2.api(`/api/auctions/${roomId}`);
    assert.equal(recoveredSnap.status, 200);
    assert.equal(recoveredSnap.json.auction.status, 'active');
    assert.equal(recoveredSnap.json.auction.live_state.currentBid, winningBidAmt);
    assert.equal(recoveredSnap.json.auction.live_state.highBidderTeamId, expectedWinnerTeam);

    // Scenario 10 & 11: Countdown expires -> tickActiveAuctions automatically marks player SOLD & updates purse
    const expireLot = async () => {
      const r = await db.query(`SELECT live_state FROM auctions WHERE id = $1`, [roomId]);
      const expired = { ...r.rows[0].live_state, timerEndsAt: Date.now() - 500 };
      await db.query(`UPDATE auctions SET live_state = $2::jsonb WHERE id = $1`, [
        roomId,
        JSON.stringify(expired),
      ]);
    };

    await expireLot();
    await srv2.auctionService.tickActiveAuctions();

    const afterSold = await srv2.api(`/api/auctions/${roomId}`);
    assert.equal(afterSold.json.auction.live_state.status, 'sold');
    assert.equal(afterSold.json.results.length, 1);
    assert.equal(afterSold.json.results[0].status, 'sold');
    assert.equal(afterSold.json.results[0].final_price_cr, winningBidAmt);

    const winnerTeamRow = afterSold.json.participants.find((p) => p.team_id === expectedWinnerTeam);
    assert.equal(Number(winnerTeamRow.budgetRemaining), Number((120 - winningBidAmt).toFixed(2)));
    assert.equal(winnerTeamRow.squad.length, 1);

    // Scenario 12: Advance to Lot 2, expire timer with zero bids -> automatically marked UNSOLD with zero purse impact
    await srv2.auctionService.settleOrAdvanceLot(roomId, { forceAdvance: true });
    await expireLot();
    await srv2.auctionService.tickActiveAuctions();

    const afterUnsold = await srv2.api(`/api/auctions/${roomId}`);
    assert.equal(afterUnsold.json.auction.live_state.status, 'unsold');
    assert.equal(afterUnsold.json.results.length, 2);
    const unsoldRow = afterUnsold.json.results.find((r) => r.status === 'unsold');
    assert.ok(unsoldRow);
    assert.equal(Number(unsoldRow.final_price_cr), 0);

    // Scenario 13: Early / unexpected end closes room cleanly with final ratings
    const ended = await srv2.api(`/api/auctions/${roomId}/end`, {
      method: 'POST',
      token: uWeb.json.accessToken,
    });
    assert.equal(ended.status, 200);
    assert.equal(ended.json.auction.status, 'completed');

    // Participant purses across room all strictly non-negative
    const purses = await db.query(
      `SELECT budget_remaining_cr, spent_cr FROM auction_participants WHERE auction_id = $1`,
      [roomId]
    );
    assert.ok(purses.rows.every((p) => Number(p.budget_remaining_cr) >= 0 && Number(p.spent_cr) >= 0));
  } finally {
    webWs?.close();
    andWs?.close();
    await activeSrv.stopHttpOnly();
    await db.end();
  }
});

test('admin analytics overview and self-service account deletion', async () => {
  const db = createMemDb();
  const srv = await bootServerOnDb(db);
  try {
    await runMigrations(db, { logger: srv.logger });
    await seedDatabase(db, { config: srv.config, logger: srv.logger });

    const adminLogin = await srv.api('/api/auth/login', {
      method: 'POST',
      body: {
        email: srv.config.adminEmail,
        password: srv.config.adminPassword,
        deviceInfo: 'test',
      },
    });
    assert.equal(adminLogin.status, 200);

    const overviewRes = await srv.api('/api/admin/overview', {
      token: adminLogin.json.accessToken,
    });
    assert.equal(overviewRes.status, 200);
    assert.equal(typeof overviewRes.json.completedAuctions, 'number');
    assert.equal(typeof overviewRes.json.activeUsers24h, 'number');
    assert.equal(typeof overviewRes.json.totalParticipants, 'number');
    assert.ok(overviewRes.json.activeUsers24h >= 1);

    const reg = await srv.api('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'delete-me@iplauctionlive.com',
        password: 'DeleteMePass123!',
        displayName: 'Delete Me User',
        favoriteTeam: 'CSK',
        platform: 'web',
      },
    });
    assert.equal(reg.status, 201);
    const userToken = reg.json.accessToken;

    const fb = await srv.api('/api/feedback', {
      method: 'POST',
      token: userToken,
      body: { category: 'bug', rating: 4, message: 'Sample feedback before deletion.' },
    });
    assert.equal(fb.status, 201);

    // Join an admin-hosted room, post chat, start, place a bid, then delete the participant account
    const room = await srv.api('/api/auctions', {
      method: 'POST',
      token: adminLogin.json.accessToken,
      body: { auctionType: 'sprint5', isPublic: false, teamId: 'MI', bidTimerSec: 15 },
    });
    assert.equal(room.status, 201);
    const roomId = room.json.auction.id;
    const joinedRoom = await srv.api(`/api/auctions/${roomId}/join`, {
      method: 'POST',
      token: userToken,
      body: { teamId: 'CSK' },
    });
    assert.equal(joinedRoom.status, 200);
    const chatRes = await srv.api(`/api/auctions/${roomId}/messages`, {
      method: 'POST',
      token: userToken,
      body: { text: 'Hello before deletion' },
    });
    assert.equal(chatRes.status, 201);
    const startRes = await srv.api(`/api/auctions/${roomId}/start`, {
      method: 'POST',
      token: adminLogin.json.accessToken,
    });
    assert.equal(startRes.status, 200);
    const bidRes = await srv.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: userToken,
      body: { clientRequestId: 'del-test-bid-1' },
    });
    assert.equal(bidRes.status, 200);

    const missingPw = await srv.api('/api/users/me', {
      method: 'DELETE',
      token: userToken,
      body: {},
    });
    assert.equal(missingPw.status, 400);

    const wrongPw = await srv.api('/api/users/me', {
      method: 'DELETE',
      token: userToken,
      body: { password: 'WrongPassword123' },
    });
    assert.equal(wrongPw.status, 401);

    const deleted = await srv.api('/api/users/me', {
      method: 'DELETE',
      token: userToken,
      body: { password: 'DeleteMePass123!' },
    });
    assert.equal(deleted.status, 200);
    assert.equal(deleted.json.deleted, true);

    const relogin = await srv.api('/api/auth/login', {
      method: 'POST',
      body: {
        email: 'delete-me@iplauctionlive.com',
        password: 'DeleteMePass123!',
      },
    });
    assert.equal(relogin.status, 401);

    const fbRow = await db.query(
      `SELECT user_id, user_name, email FROM feedbacks WHERE id = $1 LIMIT 1`,
      [fb.json.id]
    );
    assert.equal(fbRow.rows[0].user_id, null);
    assert.equal(fbRow.rows[0].user_name, 'Deleted User');
    assert.equal(fbRow.rows[0].email, null);

    // Room hosted by admin remains intact while deleted participant records are anonymized
    const partRow = await db.query(
      `SELECT user_id, participant_name FROM auction_participants WHERE auction_id = $1 AND team_id = 'CSK' LIMIT 1`,
      [roomId]
    );
    assert.equal(partRow.rows[0].user_id, null);
    assert.equal(partRow.rows[0].participant_name, 'Deleted User');

    const msgRow = await db.query(
      `SELECT user_id, sender_name FROM auction_messages WHERE auction_id = $1 AND body = 'Hello before deletion' LIMIT 1`,
      [roomId]
    );
    assert.equal(msgRow.rows[0].user_id, null);
    assert.equal(msgRow.rows[0].sender_name, 'Deleted User');

    const bidRow = await db.query(
      `SELECT user_id FROM bids WHERE auction_id = $1 AND client_request_id = 'del-test-bid-1' LIMIT 1`,
      [roomId]
    );
    assert.equal(bidRow.rows[0].user_id, null);

    const guestReg = await srv.api('/api/auth/guest', {
      method: 'POST',
      body: { displayName: 'Temp Guest', platform: 'android' },
    });
    assert.equal(guestReg.status, 201);

    const guestFail = await srv.api('/api/users/me', {
      method: 'DELETE',
      token: guestReg.json.accessToken,
      body: {},
    });
    assert.equal(guestFail.status, 400);

    const guestDel = await srv.api('/api/users/me', {
      method: 'DELETE',
      token: guestReg.json.accessToken,
      body: { confirm: 'DELETE' },
    });
    assert.equal(guestDel.status, 200);
    assert.equal(guestDel.json.deleted, true);

    const statsRes = await srv.api('/api/auctions/stats');
    assert.equal(statsRes.status, 200);
    assert.equal(typeof statsRes.json.activeCount, 'number');
    assert.ok(Array.isArray(statsRes.json.recentSignings));
    assert.ok(Array.isArray(statsRes.json.liveFeed));
  } finally {
    await srv.stopHttpOnly();
    await db.end();
  }
});

test('live auction activity stream: SSE pushes committed SOLD signings only, hides UNSOLD/pending, omits Room ID, and prevents duplicates', async () => {
  const db = createMemDb();
  const srv = await bootServerOnDb(db);
  await runMigrations(db, { logger: srv.logger });
  await seedDatabase(db, { config: srv.config, logger: srv.logger });

  const abortCtrl = new AbortController();
  try {
    const initialStats = await srv.api('/api/auctions/stats');
    assert.equal(initialStats.status, 200);
    assert.equal(initialStats.json.liveAuctionsCount, 0);
    assert.equal(initialStats.json.waitingRoomsCount, 0);
    assert.deepEqual(initialStats.json.recentSignings, []);
    assert.deepEqual(initialStats.json.liveFeed, []);

    const streamRes = await fetch(`${srv.baseUrl}/api/auctions/activity/stream`, {
      signal: abortCtrl.signal,
    });
    assert.equal(streamRes.status, 200);
    assert.match(streamRes.headers.get('content-type') || '', /text\/event-stream/);

    const reader = streamRes.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const events = [];

    const readNextActivity = async () => {
      const deadline = Date.now() + 4000;
      while (Date.now() < deadline) {
        const idx = buffer.indexOf('\n\n');
        if (idx !== -1) {
          const frame = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          const dataLine = frame
            .split('\n')
            .find((line) => line.startsWith('data: '));
          if (dataLine) {
            const payload = JSON.parse(dataLine.slice(6));
            events.push(payload);
            return payload;
          }
          continue;
        }
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
      }
      throw new Error('Timed out waiting for SSE activity event');
    };

    const firstEvt = await readNextActivity();
    assert.deepEqual(firstEvt.liveFeed, []);

    const [host, bidder] = await Promise.all([
      srv.api('/api/auth/guest', { method: 'POST', body: { displayName: 'Host Manager' } }),
      srv.api('/api/auth/guest', { method: 'POST', body: { displayName: 'Bidder Two' } }),
    ]);

    const roomRes = await srv.api('/api/auctions', {
      method: 'POST',
      token: host.json.accessToken,
      body: { auctionType: 'mega', isPublic: true, teamId: 'MI', bidTimerSec: 10 },
    });
    assert.equal(roomRes.status, 201);
    const roomId = roomRes.json.auction.id;

    await srv.api(`/api/auctions/${roomId}/team`, {
      method: 'PATCH',
      token: bidder.json.accessToken,
      body: { teamId: 'CSK' },
    });

    const started = await srv.api(`/api/auctions/${roomId}/start`, {
      method: 'POST',
      token: host.json.accessToken,
    });
    const firstPlayerId = started.json.auction.live_state.playerId;

    // Place a pending bid on Lot 1 — MUST NOT appear in liveFeed/recentSignings while bidding is active
    const bidRes = await srv.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: bidder.json.accessToken,
      body: { clientRequestId: 'sse_live_bid_1' },
    });
    assert.equal(bidRes.status, 200);

    const midStats = await srv.api('/api/auctions/stats');
    assert.equal(midStats.json.liveAuctionsCount, 1);
    assert.deepEqual(midStats.json.liveFeed, []);
    assert.deepEqual(midStats.json.recentSignings, []);

    // Commit Lot 1 sale as SOLD -> pushed immediately over SSE with SOLD metadata and NO Room ID
    await srv.auctionService.settleOrAdvanceLot(roomId, { forceSettle: true });

    let foundSoldEvent = null;
    const waitStart = Date.now();
    while (!foundSoldEvent && Date.now() - waitStart < 4000) {
      const evt = await readNextActivity();
      if (evt.liveFeed?.some((item) => item.playerId === firstPlayerId && item.status === 'SOLD')) {
        foundSoldEvent = evt;
      }
    }

    assert.ok(foundSoldEvent, 'Expected SSE stream to push committed SOLD signing');
    const firstSold = foundSoldEvent.liveFeed[0];
    assert.equal(firstSold.kind, 'sold');
    assert.equal(firstSold.status, 'SOLD');
    assert.equal(firstSold.teamId, 'CSK');
    assert.equal(firstSold.teamName, 'Chennai Super Kings');
    assert.ok(firstSold.playerName);
    assert.ok(firstSold.priceCr > 0);
    assert.ok(firstSold.timestamp > 0);
    assert.equal(firstSold.auctionId, undefined, 'Room ID must never be exposed in signing feed items');

    // Duplicate settle attempt on already-sold Lot 1 must not duplicate entry
    await srv.auctionService.settleOrAdvanceLot(roomId, { forceSettle: true });
    const afterDupStats = await srv.api('/api/auctions/stats');
    assert.equal(afterDupStats.json.liveFeed.length, 1);

    // Advance to Lot 2 and settle with 0 bids -> UNSOLD (saved in DB, hidden from feed)
    await srv.auctionService.settleOrAdvanceLot(roomId, { forceAdvance: true });
    await srv.auctionService.settleOrAdvanceLot(roomId, { forceSettle: true });

    const dbResultsAfterUnsold = await db.query(
      `SELECT status FROM auction_results WHERE auction_id = $1`,
      [roomId]
    );
    assert.equal(dbResultsAfterUnsold.rows.filter((r) => r.status === 'unsold').length, 1);

    const statsWithUnsold = await srv.api('/api/auctions/stats');
    assert.equal(statsWithUnsold.json.liveFeed.length, 1);
    assert.ok(statsWithUnsold.json.liveFeed.every((item) => item.status === 'SOLD'));

    // Advance to Lot 3, place bid as MI (pending hidden), then commit SOLD -> newest signing appears first
    await new Promise((r) => setTimeout(r, 20));
    const lot3Adv = await srv.api(`/api/auctions/${roomId}`, { method: 'GET' });
    void lot3Adv;
    await srv.auctionService.settleOrAdvanceLot(roomId, { forceAdvance: true });

    const lot3Bid = await srv.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: host.json.accessToken,
      body: { clientRequestId: 'sse_live_bid_lot3' },
    });
    assert.equal(lot3Bid.status, 200);
    const thirdPlayerId = lot3Bid.json.auction.live_state.playerId;

    const beforeLot3Settle = await srv.api('/api/auctions/stats');
    assert.equal(beforeLot3Settle.json.liveFeed.some((i) => i.playerId === thirdPlayerId), false);

    await srv.auctionService.settleOrAdvanceLot(roomId, { forceSettle: true });
    const finalStats = await srv.api('/api/auctions/stats');
    assert.equal(finalStats.json.liveFeed.length, 2);
    assert.equal(finalStats.json.liveFeed[0].playerId, thirdPlayerId);
    assert.equal(finalStats.json.liveFeed[0].teamName, 'Mumbai Indians');
    assert.equal(finalStats.json.liveFeed[1].playerId, firstPlayerId);
    assert.ok(finalStats.json.liveFeed.every((i) => i.auctionId === undefined));
  } finally {
    abortCtrl.abort();
    await srv.stopHttpOnly();
    await db.end();
  }
});

test('multiplayer room stays bot-free by default; fillBots adds exact 9 named bots idempotently with unique teams and personalities', async () => {
  const db = createMemDb();
  const srv = await bootServerOnDb(db);
  await runMigrations(db, { logger: srv.logger });
  await seedDatabase(db, { config: srv.config, logger: srv.logger });

  try {
    const host = await srv.api('/api/auth/guest', {
      method: 'POST',
      body: { displayName: 'RoomHost', platform: 'web' },
    });
    assert.equal(host.status, 201);

    const created = await srv.api('/api/auctions', {
      method: 'POST',
      token: host.json.accessToken,
      body: { auctionType: 'mega', teamId: 'MI', isPublic: true },
    });
    assert.equal(created.status, 201);
    const roomId = created.json.auction.id;

    // Normal multiplayer room must NOT auto-add bots
    assert.equal(created.json.participants.length, 1);
    assert.equal(created.json.participants.filter((p) => p.is_bot).length, 0);

    // Explicitly fill empty teams with bots
    const filled1 = await srv.api(`/api/auctions/${roomId}/bots`, {
      method: 'POST',
      token: host.json.accessToken,
      body: {},
    });
    assert.equal(filled1.status, 200);
    const bots1 = filled1.json.participants.filter((p) => p.is_bot);
    const expectedNames = ['Sai', 'Santhosh', 'Vishnu', 'Manish', 'Shankar', 'Karthik', 'Jashwanth', 'Rohan', 'Phani'];
    assert.deepEqual(bots1.map((b) => b.participant_name), expectedNames);
    assert.equal(new Set(bots1.map((b) => b.team_id)).size, 9);
    assert.equal(bots1.some((b) => b.team_id === 'MI'), false);
    assert.equal(bots1.find((b) => b.participant_name === 'Sai')?.personalityLabel, 'Zigzag strategist');

    // Calling fillBots again must NOT duplicate bots
    const filled2 = await srv.api(`/api/auctions/${roomId}/bots`, {
      method: 'POST',
      token: host.json.accessToken,
      body: {},
    });
    assert.equal(filled2.status, 200);
    assert.equal(filled2.json.participants.length, 10);
    assert.equal(filled2.json.participants.filter((p) => p.is_bot).length, 9);
  } finally {
    await srv.stopHttpOnly();
    await db.end();
  }
});
