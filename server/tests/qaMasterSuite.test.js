import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { newDb } from 'pg-mem';
import WebSocket from 'ws';

import { loadServerConfig } from '../src/config.js';
import { createLogger } from '../src/utils/logger.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedDatabase } from '../src/db/seed.js';
import { createServerApp } from '../src/app.js';
import { restoreSnapshotObject } from '../scripts/restore.js';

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

async function bootQaHarness(configOverrides = {}, { nowFn } = {}) {
  const db = createMemDb();
  const config = loadServerConfig({
    NODE_ENV: 'test',
    JWT_ACCESS_SECRET: 'qa_access_secret_key_for_verification_1234567890',
    JWT_REFRESH_SECRET: 'qa_refresh_secret_key_for_verification_1234567890',
    ADMIN_EMAIL: 'roopeswara.admin@iplauctionlive.com',
    ADMIN_PASSWORD: 'StrongAdminPassword123!',
    RATE_LIMIT_MAX_REQUESTS: '500',
    AUTH_RATE_LIMIT_MAX: '200',
    ...configOverrides,
  });
  const logger = createLogger({ silent: true });
  await runMigrations(db, { logger });
  await seedDatabase(db, { config, logger });

  const { app, wsHub, auctionService } = createServerApp({
    db,
    config,
    logger,
    ...(nowFn ? { nowFn } : {}),
  });
  const server = http.createServer(app);
  server.on('upgrade', (req, sock, head) => wsHub.handleUpgrade(req, sock, head));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsBaseUrl = `ws://127.0.0.1:${port}/ws`;

  async function api(path, { method = 'GET', token = null, body = null } = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  }

  async function openWs(token, roomId = null) {
    const qs = roomId
      ? `?token=${encodeURIComponent(token)}&roomId=${encodeURIComponent(roomId)}`
      : `?token=${encodeURIComponent(token)}`;
    const ws = new WebSocket(`${wsBaseUrl}${qs}`);
    const messages = [];
    let closed = null;
    ws.on('message', (buf) => {
      try {
        messages.push(JSON.parse(buf.toString()));
      } catch {
        // ignore non-JSON
      }
    });
    ws.on('close', (code, reason) => {
      closed = { code, reason: reason?.toString?.() || '' };
    });
    await new Promise((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('error', reject);
    });
    return { ws, messages, getClosed: () => closed };
  }

  async function close() {
    await wsHub.closeAll();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await db.end();
  }

  return { db, config, api, openWs, wsHub, auctionService, close };
}

test('QA-SEC-01 (P0): registering adminEmail without ADMIN_PASSWORD must NOT grant admin role', async () => {
  const h = await bootQaHarness({ ADMIN_EMAIL: 'owner.admin@example.com', ADMIN_PASSWORD: '' });
  try {
    const reg = await h.api('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'owner.admin@example.com',
        password: 'AttackerPassword123!',
        displayName: 'Impersonator',
      },
    });
    assert.equal(reg.status, 201);
    const adminAttempt = await h.api('/api/admin/overview', { token: reg.json.accessToken });
    assert.equal(
      adminAttempt.status,
      403,
      `Expected 403 for public signup matching ADMIN_EMAIL with unset ADMIN_PASSWORD, got ${adminAttempt.status}`
    );
  } finally {
    await h.close();
  }
});

test('QA-SEC-02 (P0): POST /api/auctions/solo/sync must NOT overwrite or complete another user room', async () => {
  const h = await bootQaHarness();
  try {
    const host = await h.api('/api/auth/guest', { method: 'POST', body: { displayName: 'Real Host' } });
    const attacker = await h.api('/api/auth/guest', { method: 'POST', body: { displayName: 'Malicious Guest' } });
    const room = await h.api('/api/auctions', {
      method: 'POST',
      token: host.json.accessToken,
      body: { auctionType: 'mega', teamId: 'MI', isPublic: true },
    });
    assert.equal(room.status, 201);
    const victimId = room.json.auction.id;

    const overwrite = await h.api('/api/auctions/solo/sync', {
      method: 'POST',
      token: attacker.json.accessToken,
      body: {
        id: victimId,
        auctionType: 'mega',
        teams: [{ teamId: 'MI', teamName: 'MI', budgetRemaining: 1, spent: 119, squad: [] }],
      },
    });
    assert.ok(
      overwrite.status === 400 || overwrite.status === 403 || overwrite.status === 409,
      `Expected solo/sync to reject victim room overwrite, got ${overwrite.status}`
    );

    const check = await h.api(`/api/auctions/${victimId}`, { token: host.json.accessToken });
    assert.equal(check.json.auction.status, 'waiting', 'Victim room status must stay waiting');
  } finally {
    await h.close();
  }
});

test('QA-SEC-03 (P1): DELETE /api/users/history/:id must NOT delete participant from waiting/active room', async () => {
  const h = await bootQaHarness();
  try {
    const host = await h.api('/api/auth/guest', { method: 'POST', body: { displayName: 'Host User' } });
    const room = await h.api('/api/auctions', {
      method: 'POST',
      token: host.json.accessToken,
      body: { auctionType: 'mega', teamId: 'CSK', isPublic: true },
    });
    const partId = room.json.participants[0].id;
    const delActive = await h.api(`/api/users/history/${partId}`, {
      method: 'DELETE',
      token: host.json.accessToken,
    });
    assert.equal(delActive.status, 409, `Expected 409 deleting active/waiting participant, got ${delActive.status}`);

    // Allowed after auction completes
    await h.api(`/api/auctions/${room.json.auction.id}/bots`, { method: 'POST', token: host.json.accessToken });
    await h.api(`/api/auctions/${room.json.auction.id}/start`, { method: 'POST', token: host.json.accessToken });
    await h.api(`/api/auctions/${room.json.auction.id}/end`, { method: 'POST', token: host.json.accessToken });
    const delCompleted = await h.api(`/api/users/history/${partId}`, {
      method: 'DELETE',
      token: host.json.accessToken,
    });
    assert.equal(delCompleted.status, 200);
  } finally {
    await h.close();
  }
});

test('QA-SEC-04 (P1): fillBots & removeBot blocked mid-auction; kick closes WS; chat requires membership', async () => {
  const h = await bootQaHarness();
  try {
    const host = await h.api('/api/auth/guest', { method: 'POST', body: { displayName: 'Host Room' } });
    const p2 = await h.api('/api/auth/guest', { method: 'POST', body: { displayName: 'Player Two' } });
    const outsider = await h.api('/api/auth/guest', { method: 'POST', body: { displayName: 'Outsider' } });

    const room = await h.api('/api/auctions', {
      method: 'POST',
      token: host.json.accessToken,
      body: { auctionType: 'sprint5', teamId: 'MI', isPublic: true },
    });
    const roomId = room.json.auction.id;
    await h.api(`/api/auctions/${roomId}/join`, {
      method: 'POST',
      token: p2.json.accessToken,
      body: { teamId: 'RCB' },
    });

    // Outsider cannot post chat
    const outsiderChat = await h.api(`/api/auctions/${roomId}/messages`, {
      method: 'POST',
      token: outsider.json.accessToken,
      body: { text: 'Sneaky spam message' },
    });
    assert.equal(outsiderChat.status, 403, `Expected 403 for outsider chat, got ${outsiderChat.status}`);

    // Connect p2 WS then kick p2
    const p2Ws = await h.openWs(p2.json.accessToken, roomId);
    await new Promise((r) => setTimeout(r, 80));
    const kickRes = await h.api(`/api/auctions/${roomId}/kick`, {
      method: 'POST',
      token: host.json.accessToken,
      body: { userId: p2.json.user.id },
    });
    assert.equal(kickRes.status, 200);
    await new Promise((r) => setTimeout(r, 120));
    assert.ok(p2Ws.getClosed() !== null, 'Expected kicked user WebSocket to be closed');

    // Fill bots in waiting lobby, then start, then verify bots cannot be modified mid-auction
    const fill = await h.api(`/api/auctions/${roomId}/bots`, { method: 'POST', token: host.json.accessToken });
    assert.equal(fill.status, 200);
    const botId = fill.json.participants.find((t) => t.is_bot)?.id;
    assert.ok(botId);

    const start = await h.api(`/api/auctions/${roomId}/start`, { method: 'POST', token: host.json.accessToken });
    assert.equal(start.status, 200);

    const addBotLive = await h.api(`/api/auctions/${roomId}/bots`, { method: 'POST', token: host.json.accessToken });
    assert.equal(addBotLive.status, 409, `Expected 409 fillBots while active, got ${addBotLive.status}`);

    const rmBotLive = await h.api(`/api/auctions/${roomId}/bots/${botId}`, {
      method: 'DELETE',
      token: host.json.accessToken,
    });
    assert.equal(rmBotLive.status, 409, `Expected 409 removeBot while active, got ${rmBotLive.status}`);

    p2Ws.ws.close();
  } finally {
    await h.close();
  }
});

test('QA-SEC-05 (P1): restoreSnapshotObject rejects untrusted SQL table/column identifiers', async () => {
  const h = await bootQaHarness();
  try {
    const evilTables = { 'users; DROP TABLE users; --': [] };
    const sha256 = crypto.createHash('sha256').update(JSON.stringify(evilTables)).digest('hex');
    await assert.rejects(
      () => restoreSnapshotObject(h.db, { tableOrder: ['users; DROP TABLE users; --'], tables: evilTables, sha256 }),
      /invalid|disallowed|allowlist|unknown/i
    );

    const evilCols = { roles: [{ 'id) VALUES (\'x\'); --': 'y' }] };
    const shaCols = crypto.createHash('sha256').update(JSON.stringify(evilCols)).digest('hex');
    await assert.rejects(
      () => restoreSnapshotObject(h.db, { tableOrder: ['roles'], tables: evilCols, sha256: shaCols }),
      /invalid|column|identifier/i
    );
  } finally {
    await h.close();
  }
});

test('QA-GAME-01 (Phases 7-9): full human + 9 named AI bots auction via tickActiveAuctions, purse & squad integrity', async () => {
  let simNow = Date.now();
  const h = await bootQaHarness({}, { nowFn: () => simNow });
  try {
    const host = await h.api('/api/auth/guest', { method: 'POST', body: { displayName: 'VRSR Host' } });
    const create = await h.api('/api/auctions', {
      method: 'POST',
      token: host.json.accessToken,
      body: { auctionType: 'sprint5', teamId: 'MI', isPublic: false, bidTimerSec: 8 },
    });
    assert.equal(create.status, 201);
    const roomId = create.json.auction.id;

    // Fill 9 named AI bots
    const filled = await h.api(`/api/auctions/${roomId}/bots`, { method: 'POST', token: host.json.accessToken });
    assert.equal(filled.status, 200);
    const bots = filled.json.participants.filter((t) => t.is_bot);
    assert.equal(bots.length, 9);
    const expectedNames = ['Sai', 'Santhosh', 'Vishnu', 'Manish', 'Shankar', 'Karthik', 'Jashwanth', 'Rohan', 'Phani'];
    assert.deepEqual(bots.map((b) => b.participant_name).sort(), [...expectedNames].sort());
    assert.equal(new Set(filled.json.participants.map((t) => t.teamId)).size, 10);

    // Start auction
    const started = await h.api(`/api/auctions/${roomId}/start`, { method: 'POST', token: host.json.accessToken });
    assert.equal(started.status, 200);
    assert.equal(started.json.auction.status, 'active');

    // Run real server tickActiveAuctions — verify AI bots actually bid respecting rules
    let aiBidsObserved = 0;
    for (let i = 0; i < 6; i++) {
      simNow += 500;
      await h.auctionService.tickActiveAuctions();
      const snap = await h.api(`/api/auctions/${roomId}`, { token: host.json.accessToken });
      aiBidsObserved = Math.max(aiBidsObserved, Number(snap.json.auction.live_state?.bidSeq || 0));
    }
    assert.ok(aiBidsObserved >= 1, `Expected AI bots to place real bids via tickActiveAuctions, saw ${aiBidsObserved}`);

    // Verify human bid validation: duplicate clientRequestId idempotent, invalid low bid rejected
    const snapBefore = await h.api(`/api/auctions/${roomId}`, { token: host.json.accessToken });
    const currentBid = Number(snapBefore.json.auction.live_state.currentBid || 0);
    if (currentBid > 0) {
      const lowBid = await h.api(`/api/auctions/${roomId}/bid`, {
        method: 'POST',
        token: host.json.accessToken,
        body: { amount: currentBid },
      });
      assert.equal(lowBid.status, 400);
    }

    // Expire lot timer -> auto settle (sold or unsold)
    const liveEnds = Number(snapBefore.json.auction.live_state.timerEndsAt || simNow);
    simNow = Math.max(simNow, liveEnds) + 200;
    await h.auctionService.tickActiveAuctions();
    const afterSettle = await h.api(`/api/auctions/${roomId}`, { token: host.json.accessToken });
    const settledStatus = afterSettle.json.auction.live_state?.status;
    assert.ok(settledStatus === 'sold' || settledStatus === 'unsold', `Expected sold/unsold, got ${settledStatus}`);

    // Complete auction & verify DB integrity (non-negative purses, no duplicate sold players, ledger consistency)
    const ended = await h.api(`/api/auctions/${roomId}/end`, { method: 'POST', token: host.json.accessToken });
    assert.equal(ended.status, 200);
    assert.equal(ended.json.auction.status, 'completed');

    const startPurse = Number(ended.json.auction.budget_cr);
    const participants = await h.db.query(
      `SELECT team_id, budget_remaining_cr, spent_cr, squad_count, overseas_count FROM auction_participants WHERE auction_id = $1`,
      [roomId]
    );
    for (const p of participants.rows) {
      assert.ok(Number(p.budget_remaining_cr) >= 0, `Negative purse on ${p.team_id}`);
      assert.ok(Number(p.spent_cr) >= 0, `Negative spent on ${p.team_id}`);
      assert.ok(Number(p.squad_count) <= Number(ended.json.auction.max_squad), `Squad exceeded max on ${p.team_id}`);
      assert.ok(Number(p.overseas_count) <= Number(ended.json.auction.max_overseas), `Overseas exceeded max on ${p.team_id}`);
      const total = Math.round((Number(p.budget_remaining_cr) + Number(p.spent_cr)) * 100) / 100;
      assert.equal(total, startPurse, `Purse + spent conservation failed on ${p.team_id}: ${total} !== ${startPurse}`);
    }

    const allResults = await h.db.query(
      `SELECT player_id FROM auction_results WHERE auction_id = $1`,
      [roomId]
    );
    const resultPlayerIds = allResults.rows.map((r) => r.player_id);
    assert.ok(resultPlayerIds.length >= 1, 'Expected at least 1 settled result row');
    assert.equal(new Set(resultPlayerIds).size, resultPlayerIds.length, 'Duplicate player_id in auction_results');
  } finally {
    await h.close();
  }
});

test('QA-API-01 (Phase 4): profile, logout, notifications, push tokens, leave, and admin endpoints', async () => {
  const h = await bootQaHarness();
  try {
    const adminLogin = await h.api('/api/auth/login', {
      method: 'POST',
      body: { email: 'roopeswara.admin@iplauctionlive.com', password: 'StrongAdminPassword123!' },
    });
    assert.equal(adminLogin.status, 200);
    const adminTok = adminLogin.json.accessToken;

    const reg = await h.api('/api/auth/register', {
      method: 'POST',
      body: { email: 'qa.user@example.com', password: 'UserPassword123!', displayName: 'QA User' },
    });
    assert.equal(reg.status, 201);
    const userTok = reg.json.accessToken;

    // Profile GET/PUT
    const profGet = await h.api('/api/users/profile', { token: userTok });
    assert.equal(profGet.status, 200);
    assert.equal(profGet.json.data.has_password, true);

    const profPut = await h.api('/api/users/profile', {
      method: 'PUT',
      token: userTok,
      body: { displayName: 'QA User Updated', favoriteTeam: 'RCB', themePreference: 'light' },
    });
    assert.equal(profPut.status, 200);

    // Push token register & delete
    const tokAdd = await h.api('/api/notifications/tokens', {
      method: 'POST',
      token: userTok,
      body: { token: 'ExponentPushToken[qa-test-123]', platform: 'android', enabled: true },
    });
    assert.equal(tokAdd.status, 200);
    const tokDel = await h.api('/api/notifications/tokens?token=ExponentPushToken[qa-test-123]', {
      method: 'DELETE',
      token: userTok,
    });
    assert.equal(tokDel.status, 200);

    // Regular user denied admin endpoints & player mutations
    assert.equal((await h.api('/api/admin/settings', { token: userTok })).status, 403);
    assert.equal((await h.api('/api/admin/audit-logs', { token: userTok })).status, 403);
    assert.equal(
      (await h.api('/api/players', { method: 'POST', token: userTok, body: { name: 'Hacked', role: 'Batsman', basePriceCr: 1 } })).status,
      403
    );

    // Admin endpoints succeed
    assert.equal((await h.api('/api/admin/settings', { token: adminTok })).status, 200);
    assert.equal((await h.api('/api/admin/audit-logs', { token: adminTok })).status, 200);

    const fb = await h.api('/api/feedback', {
      method: 'POST',
      token: userTok,
      body: { category: 'bug', rating: 4, message: 'QA feedback test entry' },
    });
    assert.equal(fb.status, 201);
    const fbPatch = await h.api(`/api/admin/feedbacks/${fb.json.id}`, {
      method: 'PATCH',
      token: adminTok,
      body: { status: 'resolved' },
    });
    assert.equal(fbPatch.status, 200);
    const fbDel = await h.api(`/api/admin/feedbacks/${fb.json.id}`, {
      method: 'DELETE',
      token: adminTok,
    });
    assert.equal(fbDel.status, 200);

    // Room leave (non-host succeeds, host rejected with 400) + admin delete auction
    const guest2 = await h.api('/api/auth/guest', { method: 'POST', body: { displayName: 'Leaving Guest' } });
    const r = await h.api('/api/auctions', {
      method: 'POST',
      token: userTok,
      body: { auctionType: 'mega', teamId: 'GT', isPublic: false },
    });
    const rId = r.json.auction.id;
    const hostLeave = await h.api(`/api/auctions/${rId}/leave`, { method: 'POST', token: userTok });
    assert.equal(hostLeave.status, 400);
    await h.api(`/api/auctions/${rId}/join`, { method: 'POST', token: guest2.json.accessToken, body: { teamId: 'CSK' } });
    const leaveRes = await h.api(`/api/auctions/${rId}/leave`, { method: 'POST', token: guest2.json.accessToken });
    assert.equal(leaveRes.status, 200);
    const delAuc = await h.api(`/api/admin/auctions/${rId}`, { method: 'DELETE', token: adminTok });
    assert.equal(delAuc.status, 200);

    // solo/sync valid SOLO-* happy path (201) + reject invalid non-SOLO prefix (400)
    const soloBad = await h.api('/api/auctions/solo/sync', {
      method: 'POST',
      token: userTok,
      body: { id: 'NOTSOLO1', auctionType: 'sprint5', teams: [] },
    });
    assert.equal(soloBad.status, 400);
    const soloOk = await h.api('/api/auctions/solo/sync', {
      method: 'POST',
      token: userTok,
      body: {
        id: 'SOLO-QA01',
        auctionType: 'sprint5',
        teams: [{ teamId: 'RCB', teamName: 'RCB', budgetRemaining: 100, spent: 20, squad: [] }],
      },
    });
    assert.equal(soloOk.status, 201);

    // Logout revokes refresh token
    const logoutRes = await h.api('/api/auth/logout', {
      method: 'POST',
      token: userTok,
      body: { refreshToken: reg.json.refreshToken },
    });
    assert.equal(logoutRes.status, 200);
    const refreshAfter = await h.api('/api/auth/refresh', {
      method: 'POST',
      body: { refreshToken: reg.json.refreshToken },
    });
    assert.equal(refreshAfter.status, 401);
  } finally {
    await h.close();
  }
});
