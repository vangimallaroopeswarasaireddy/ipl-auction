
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
import { createSnapshotObject } from '../scripts/backup.js';
import { restoreSnapshotObject } from '../scripts/restore.js';

async function createTestHarness() {
  const mem = newDb({
    autoCreateForeignKeyIndices: true,
    noAstCoverageCheck: true,
  });

  const pgAdapter = mem.adapters.createPg();
  const pool = new pgAdapter.Pool();

  const db = {
    query: (text, params) => pool.query(text, params),
    connect: () => pool.connect(),
    execScript: (sql) => {
      mem.public.none(sql);
    },
    end: () => pool.end(),
  };

  const config = loadServerConfig({
    NODE_ENV: 'test',
    JWT_ACCESS_SECRET: 'test_access_secret_key_for_verification_123456',
    JWT_REFRESH_SECRET: 'test_refresh_secret_key_for_verification_123456',
    ADMIN_EMAIL: 'roopeswara.admin@iplauction.app',
    ADMIN_PASSWORD: 'StrongAdminPassword123!',
    RATE_LIMIT_MAX_REQUESTS: '500',
    AUTH_RATE_LIMIT_MAX: '100',
    GOOGLE_CLIENT_ID: 'test-google-client-id',
  });

  const logger = createLogger({ silent: true });

  // Test-only Google token verifier.
  // Production continues to use Google's real token verification.
  const googleTokenVerifier = async ({ idToken, audience }) => {
    assert.equal(audience, 'test-google-client-id');

    if (idToken === 'invalid-google-token-123456') {
      throw new Error('Invalid test Google token');
    }

    if (idToken === 'existing-email-token-123456') {
      return {
        sub: 'google-sub-existing-email',
        email: 'player1@example.com',
        email_verified: true,
        name: 'Existing Email User',
      };
    }

    if (idToken === 'valid-google-token-123456') {
      return {
        sub: 'google-sub-test-123',
        email: 'google.player@example.com',
        email_verified: true,
        name: 'Google Test Player',
      };
    }

    throw new Error('Unknown test Google token');
  };

  await runMigrations(db, { logger });
  await seedDatabase(db, { config, logger });

  const { app, wsHub, auctionService } = createServerApp({
    db,
    config,
    logger,
    googleTokenVerifier,
  });

  const server = http.createServer(app);

  server.on('upgrade', (req, sock, head) => {
    wsHub.handleUpgrade(req, sock, head);
  });

  await new Promise((resolve) =>
    server.listen(0, '127.0.0.1', resolve)
  );

  const { port } = server.address();

  const baseUrl = `http://127.0.0.1:${port}`;
  const wsBaseUrl = `ws://127.0.0.1:${port}/ws`;

  async function api(
    path,
    { method = 'GET', token = null, body = null } = {}
  ) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token
          ? { Authorization: `Bearer ${token}` }
          : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    const json = await res.json().catch(() => ({}));

    return {
      status: res.status,
      json,
    };
  }

  async function close() {
    wsHub.closeAll();

    await new Promise((resolve) =>
      server.close(resolve)
    );

    await db.end();
  }

  return {
    db,
    config,
    baseUrl,
    wsBaseUrl,
    api,
    auctionService,
    close,
  };
}

// ============================================================
// GOOGLE AUTHENTICATION TEST
// ============================================================

test('Google authentication: registration, returning login, invalid credentials, and existing-account protection', async () => {
  const h = await createTestHarness();

  try {
    // 1. Register a new Google user.
    const googleRegister = await h.api('/api/auth/google', {
      method: 'POST',
      body: {
        credential: 'valid-google-token-123456',
        platform: 'web',
      },
    });

    assert.equal(
      googleRegister.status,
      201,
      JSON.stringify(googleRegister.json)
    );

    assert.ok(googleRegister.json.accessToken);
    assert.ok(googleRegister.json.refreshToken);
    assert.ok(googleRegister.json.user);

    assert.equal(
      googleRegister.json.user.email,
      'google.player@example.com'
    );
    assert.equal(googleRegister.json.user.hasPassword, false);

    // /api/auth/me exposes hasPassword: false without leaking password_hash
    const googleMe = await h.api('/api/auth/me', {
      token: googleRegister.json.accessToken,
    });
    assert.equal(googleMe.status, 200);
    assert.equal(googleMe.json.user.hasPassword, false);
    assert.equal('password_hash' in googleMe.json.user, false);

    // /api/users/profile also exposes has_password: false safely
    const googleProfile = await h.api('/api/users/profile', {
      token: googleRegister.json.accessToken,
    });
    assert.equal(googleProfile.status, 200);
    assert.equal(googleProfile.json.data.has_password, false);
    assert.equal('password_hash' in googleProfile.json.data, false);

    // Verify that the Google account was stored correctly.
    const storedGoogleUser = await h.db.query(
      `SELECT id, email, google_sub, auth_provider
       FROM users
       WHERE email = $1`,
      ['google.player@example.com']
    );

    assert.equal(storedGoogleUser.rows.length, 1);

    assert.equal(
      storedGoogleUser.rows[0].google_sub,
      'google-sub-test-123'
    );

    assert.equal(
      storedGoogleUser.rows[0].auth_provider,
      'google'
    );

    // 2. Sign in again using the same Google identity.
    const googleLogin = await h.api('/api/auth/google', {
      method: 'POST',
      body: {
        credential: 'valid-google-token-123456',
        platform: 'web',
      },
    });

    assert.equal(
      googleLogin.status,
      200,
      JSON.stringify(googleLogin.json)
    );

    assert.ok(googleLogin.json.accessToken);
    assert.ok(googleLogin.json.refreshToken);

    // Verify Google-only user deletes via confirm: 'DELETE' (no password required)
    const missingConfirmDel = await h.api('/api/users/me', {
      method: 'DELETE',
      token: googleLogin.json.accessToken,
      body: {},
    });
    assert.equal(missingConfirmDel.status, 400);

    const googleDel = await h.api('/api/users/me', {
      method: 'DELETE',
      token: googleLogin.json.accessToken,
      body: { confirm: 'DELETE' },
    });
    assert.equal(googleDel.status, 200);
    assert.equal(googleDel.json.deleted, true);

    // Ensure repeat sign-in did not create a duplicate account.
    const duplicateCheck = await h.db.query(
      `SELECT COUNT(*)::int AS count
       FROM users
       WHERE google_sub = $1`,
      ['google-sub-test-123']
    );

    assert.equal(duplicateCheck.rows[0].count, 0);

    // 3. Reject an invalid Google credential.
    const invalidGoogle = await h.api('/api/auth/google', {
      method: 'POST',
      body: {
        credential: 'invalid-google-token-123456',
        platform: 'web',
      },
    });

    assert.equal(
      invalidGoogle.status,
      401,
      JSON.stringify(invalidGoogle.json)
    );

    assert.equal(
      invalidGoogle.json.code,
      'GOOGLE_TOKEN_INVALID'
    );

    // 4. Create an existing local email account.
    const existingEmailRegister = await h.api(
      '/api/auth/register',
      {
        method: 'POST',
        body: {
          email: 'player1@example.com',
          password: 'Password123!',
          displayName: 'Existing Local User',
          platform: 'web',
        },
      }
    );

    assert.equal(
      existingEmailRegister.status,
      201,
      JSON.stringify(existingEmailRegister.json)
    );

    // Attempt to sign in with Google using the same email.
    // The backend must not silently link these accounts.
    const accountLinkAttempt = await h.api(
      '/api/auth/google',
      {
        method: 'POST',
        body: {
          credential: 'existing-email-token-123456',
          platform: 'web',
        },
      }
    );

    assert.equal(
      accountLinkAttempt.status,
      409,
      JSON.stringify(accountLinkAttempt.json)
    );

    assert.equal(
      accountLinkAttempt.json.code,
      'ACCOUNT_LINK_REQUIRED'
    );

    // Verify the existing account was not silently linked.
    const existingAccount = await h.db.query(
      `SELECT google_sub
       FROM users
       WHERE email = $1`,
      ['player1@example.com']
    );

    assert.equal(existingAccount.rows.length, 1);
    assert.equal(existingAccount.rows[0].google_sub, null);
  } finally {
    await h.close();
  }
});

// ============================================================
// HEALTH, DATABASE, MIGRATION AND RBAC TEST
// ============================================================

test('health endpoint, schema migrations, seed data, and RBAC auth work end-to-end', async () => {
  const h = await createTestHarness();

  try {
    const health = await h.api('/health');

    assert.equal(health.status, 200);
    assert.equal(health.json.status, 'ok');
    assert.equal(health.json.service, 'ipl-auction-backend');

    const catalog = await h.api('/api/catalog');

    assert.equal(catalog.status, 200);
    assert.equal(catalog.json.teams.length, 10);
    assert.equal(catalog.json.modes.length, 5);

    const players = await h.api('/api/players?role=Batsman&limit=10');

    assert.equal(players.status, 200);
    assert.ok(players.json.data.length > 0);

    // SQL injection attempt via search query must fail safely.
    const inj = await h.api("/api/players?q=' OR 1=1;--");

    assert.equal(inj.status, 200);
    assert.equal(inj.json.data.length, 0);

    // Register normal user.
    const reg = await h.api('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'player1@example.com',
        password: 'Password123!',
        displayName: 'Web Manager',
        favoriteTeam: 'CSK',
        platform: 'web',
      },
    });

    assert.equal(reg.status, 201);
    assert.ok(reg.json.accessToken);
    assert.ok(reg.json.refreshToken);

    // Non-admin user blocked by RBAC.
    const adminBlocked = await h.api('/api/admin/overview', {
      token: reg.json.accessToken,
    });

    assert.equal(adminBlocked.status, 403);

    // Admin login succeeds and passes RBAC.
    const adminLogin = await h.api('/api/auth/login', {
      method: 'POST',
      body: {
        email: 'roopeswara.admin@iplauction.app',
        password: 'StrongAdminPassword123!',
      },
    });

    assert.equal(adminLogin.status, 200);

    const adminOverview = await h.api('/api/admin/overview', {
      token: adminLogin.json.accessToken,
    });

    assert.equal(adminOverview.status, 200);
    assert.ok(adminOverview.json.totalUsers >= 2);

    // Refresh token rotation invalidates old refresh token.
    const rotated = await h.api('/api/auth/refresh', {
      method: 'POST',
      body: {
        refreshToken: reg.json.refreshToken,
      },
    });

    assert.equal(rotated.status, 200);
    assert.notEqual(rotated.json.refreshToken, reg.json.refreshToken);

    const reuseRes = await h.api('/api/auth/refresh', {
      method: 'POST',
      body: {
        refreshToken: reg.json.refreshToken,
      },
    });

    assert.equal(reuseRes.status, 401);

    // /metrics requires admin or moderator RBAC.
    const metricsUnauth = await h.api('/metrics');

    assert.equal(metricsUnauth.status, 401);

    const metricsUser = await h.api('/metrics', {
      token: rotated.json.accessToken,
    });

    assert.equal(metricsUser.status, 403);

    const metricsAdmin = await h.api('/metrics', {
      token: adminLogin.json.accessToken,
    });

    assert.equal(metricsAdmin.status, 200);
    assert.ok(metricsAdmin.json.users >= 2);

    // OpenAPI spec, docs endpoints, and team detail API.
    const specRes = await h.api('/api/openapi.json');

    assert.equal(specRes.status, 200);
    assert.ok(specRes.json.paths['/api/auctions']);

    const teamDetail = await h.api('/api/teams/MI');

    assert.equal(teamDetail.status, 200);
    assert.ok(teamDetail.json.data.retentions2027);

    // Change password + forgot-password + reset-password workflow.
    const cpRes = await h.api('/api/auth/change-password', {
      method: 'POST',
      token: rotated.json.accessToken,
      body: {
        currentPassword: 'Password123!',
        newPassword: 'NewPassword456!',
      },
    });

    assert.equal(cpRes.status, 200);
    assert.ok(cpRes.json.accessToken);

    const fpRes = await h.api('/api/auth/forgot-password', {
      method: 'POST',
      body: {
        email: 'player1@example.com',
      },
    });

    assert.equal(fpRes.status, 200);
    assert.ok(fpRes.json.devResetToken);

    const rpRes = await h.api('/api/auth/reset-password', {
      method: 'POST',
      body: {
        email: 'player1@example.com',
        resetToken: fpRes.json.devResetToken,
        newPassword: 'ResetPassword789!',
      },
    });

    assert.equal(rpRes.status, 200);

    const oldLogin = await h.api('/api/auth/login', {
      method: 'POST',
      body: {
        email: 'player1@example.com',
        password: 'NewPassword456!',
      },
    });

    assert.equal(oldLogin.status, 401);

    const newLogin = await h.api('/api/auth/login', {
      method: 'POST',
      body: {
        email: 'player1@example.com',
        password: 'ResetPassword789!',
      },
    });

    assert.equal(newLogin.status, 200);
  } finally {
    await h.close();
  }
});

// ============================================================
// WEBSOCKET, AUCTION AND BACKUP/RESTORE TEST
// ============================================================

test('cross-platform WebSocket auth + atomic PostgreSQL bidding + purse ledger sync between Web, Android & iOS clients', async () => {
  const h = await createTestHarness();

  try {
    // Reject unauthenticated WebSocket upgrade.
    await assert.rejects(
      () =>
        new Promise((resolve, reject) => {
          const badWs = new WebSocket(h.wsBaseUrl);
          badWs.on('open', () => resolve());
          badWs.on('error', reject);
        })
    );

    // Create 2 users: Web host & Android bidder.
    const hostReg = await h.api('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'host.web@example.com',
        password: 'Password123!',
        displayName: 'Host Web',
        platform: 'web',
      },
    });

    const androidReg = await h.api('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'bidder.android@example.com',
        password: 'Password123!',
        displayName: 'Android Bidder',
        platform: 'android',
      },
    });

    assert.equal(hostReg.status, 201);
    assert.equal(androidReg.status, 201);

    // Host creates auction room on Web (MI).
    const createRes = await h.api('/api/auctions', {
      method: 'POST',
      token: hostReg.json.accessToken,
      body: {
        auctionType: 'mega',
        isPublic: true,
        teamId: 'MI',
      },
    });

    assert.equal(createRes.status, 201);

    const roomId = createRes.json.auction.id;

    // Android claims RCB in the same room.
    const claimRes = await h.api(`/api/auctions/${roomId}/team`, {
      method: 'PATCH',
      token: androidReg.json.accessToken,
      body: {
        teamId: 'RCB',
      },
    });

    assert.equal(claimRes.status, 200);
    assert.equal(claimRes.json.participants.length, 2);

    // Connect both Web and Android authenticated WebSockets.
    const webEvents = [];
    const androidEvents = [];

    const connectWs = (token, sink) =>
      new Promise((resolve, reject) => {
        const ws = new WebSocket(
          `${h.wsBaseUrl}?token=${encodeURIComponent(token)}&roomId=${roomId}`
        );

        ws.on('message', (buf) => {
          sink.push(JSON.parse(buf.toString()));
        });

        ws.once('open', () => resolve(ws));
        ws.once('error', reject);
      });

    const webWs = await connectWs(hostReg.json.accessToken, webEvents);
    const androidWs = await connectWs(androidReg.json.accessToken, androidEvents);

    // Start auction.
    const startRes = await h.api(`/api/auctions/${roomId}/start`, {
      method: 'POST',
      token: hostReg.json.accessToken,
    });

    assert.equal(startRes.status, 200);
    assert.equal(startRes.json.auction.status, 'active');

    // Android places opening bid with explicit idempotency key.
    const bidRes = await h.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: androidReg.json.accessToken,
      body: {
        clientRequestId: 'android_bid_1',
      },
    });

    assert.equal(bidRes.status, 200);

    const winningBidAmt = Number(
      bidRes.json.auction.live_state.currentBid
    );

    assert.ok(winningBidAmt > 0);
    assert.equal(bidRes.json.auction.live_state.highBidderTeamId, 'RCB');

    // Duplicate clientRequestId must be idempotent.
    const dupRes = await h.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: androidReg.json.accessToken,
      body: {
        clientRequestId: 'android_bid_1',
      },
    });

    assert.equal(dupRes.status, 200);
    assert.equal(dupRes.json.duplicate, true);
    assert.equal(dupRes.json.auction.live_state.bidSeq, 1);

    // Self-outbid rejected.
    const selfBidRes = await h.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: androidReg.json.accessToken,
      body: {
        amount: winningBidAmt + 1,
        clientRequestId: 'android_bid_self',
      },
    });

    assert.equal(selfBidRes.status, 409);

    // Give WebSocket loop time to deliver broadcast events.
    await new Promise((resolve) => setTimeout(resolve, 50));

    assert.ok(webEvents.some((event) => event.type === 'bid:placed'));
    assert.ok(androidEvents.some((event) => event.type === 'bid:placed'));

    // Settle current lot and verify purse ledger.
    const settled = await h.auctionService.settleOrAdvanceLot(
      roomId,
      { forceSettle: true }
    );

    assert.equal(settled.auction.live_state.status, 'sold');
    assert.equal(settled.results.length, 1);
    assert.equal(settled.results[0].winning_team_id, 'RCB');

    const rcbParticipant = settled.participants.find(
      (participant) => participant.team_id === 'RCB'
    );

    assert.equal(Number(rcbParticipant.spent), winningBidAmt);
    assert.equal(
      Number(rcbParticipant.budgetRemaining),
      120 - winningBidAmt
    );

    const txRows = await h.db.query(
      `SELECT tx_type, amount_cr, balance_after_cr
       FROM team_purse_transactions
       WHERE participant_id = $1
       ORDER BY created_at ASC`,
      [rcbParticipant.id]
    );

    assert.equal(txRows.rows.length, 2);
    assert.equal(txRows.rows[0].tx_type, 'initial');
    assert.equal(txRows.rows[1].tx_type, 'bid_debit');

    // Advance lot and verify WebSocket bid placement.
    const nextLot = await h.auctionService.settleOrAdvanceLot(
      roomId,
      { forceAdvance: true }
    );

    assert.equal(nextLot.auction.live_state.status, 'bidding');
    assert.equal(nextLot.auction.live_state.currentPlayerIndex, 1);

    webWs.send(
      JSON.stringify({
        type: 'bid:place',
        roomId,
        clientRequestId: 'ws_web_bid_1',
      })
    );

    await new Promise((resolve) => setTimeout(resolve, 80));

    assert.ok(
      androidEvents.some(
        (event) =>
          event.type === 'bid:placed' &&
          event.data?.auction?.live_state?.highBidderTeamId === 'MI'
      )
    );

    // Generate and retrieve server-side tactical scout AI rating.
    const aiPost = await h.api(`/api/auctions/${roomId}/ai-rating`, {
      method: 'POST',
      token: hostReg.json.accessToken,
      body: {
        force: true,
      },
    });

    assert.equal(aiPost.status, 200);
    assert.ok(Array.isArray(aiPost.json.analysis.teams));
    assert.equal(aiPost.json.analysis.teams.length, 2);

    const aiGet = await h.api(`/api/auctions/${roomId}/ai-rating`);

    assert.equal(aiGet.status, 200);
    assert.equal(aiGet.json.analysis, null);

    // Create a second lobby room.
    const lobbyRes = await h.api('/api/auctions', {
      method: 'POST',
      token: hostReg.json.accessToken,
      body: {
        auctionType: 'sprint5',
        isPublic: false,
        teamId: 'CSK',
        bidTimerSec: 12,
      },
    });

    assert.equal(lobbyRes.status, 201);

    const room2 = lobbyRes.json.auction.id;

    const settingsRes = await h.api(`/api/auctions/${room2}/settings`, {
      method: 'PATCH',
      token: hostReg.json.accessToken,
      body: {
        isPublic: true,
        bidTimerSec: 8,
      },
    });

    assert.equal(settingsRes.status, 200);
    assert.equal(settingsRes.json.auction.bid_timer_sec, 8);
    assert.equal(settingsRes.json.auction.is_public, true);

    const joinRes = await h.api(`/api/auctions/${room2}/join`, {
      method: 'POST',
      token: androidReg.json.accessToken,
      body: {
        teamId: 'KKR',
      },
    });

    assert.equal(joinRes.status, 200);
    assert.equal(joinRes.json.participants.length, 2);

    const kickRes = await h.api(`/api/auctions/${room2}/kick`, {
      method: 'POST',
      token: hostReg.json.accessToken,
      body: {
        userId: androidReg.json.user.id,
      },
    });

    assert.equal(kickRes.status, 200);
    assert.equal(kickRes.json.participants.length, 1);

    // Kicked user must be blocked from re-joining or chatting.
    const bannedJoin = await h.api(`/api/auctions/${room2}/join`, {
      method: 'POST',
      token: androidReg.json.accessToken,
      body: {
        teamId: 'KKR',
      },
    });

    assert.equal(bannedJoin.status, 403);

    const bannedChat = await h.api(`/api/auctions/${room2}/messages`, {
      method: 'POST',
      token: androidReg.json.accessToken,
      body: {
        text: 'Trying to chat after kick',
      },
    });

    assert.equal(bannedChat.status, 403);

    webWs.close();
    androidWs.close();

    // Backup and transactional restore integrity check.
    const snapshot = await createSnapshotObject(h.db);

    assert.ok(snapshot.sha256);
    assert.ok(snapshot.counts.auctions >= 2);
    assert.ok(snapshot.counts.bids >= 1);

    await h.db.query('DELETE FROM bids');

    const emptiedBids = await h.db.query(
      'SELECT COUNT(*)::int AS cnt FROM bids'
    );

    assert.equal(emptiedBids.rows[0].cnt, 0);

    await restoreSnapshotObject(h.db, snapshot);

    const restoredBids = await h.db.query(
      'SELECT COUNT(*)::int AS cnt FROM bids'
    );

    assert.equal(restoredBids.rows[0].cnt, snapshot.counts.bids);
  } finally {
    await h.close();
  }
});
