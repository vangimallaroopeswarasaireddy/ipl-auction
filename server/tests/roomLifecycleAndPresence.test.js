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
import { signAccessToken } from '../src/utils/crypto.js';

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

async function bootServerOnDb(db, { nowFn = () => Date.now(), configOverrides = {} } = {}) {
  const config = loadServerConfig({
    NODE_ENV: 'test',
    JWT_ACCESS_SECRET: 'test_access_secret_key_for_verification_123456',
    JWT_REFRESH_SECRET: 'test_refresh_secret_key_for_verification_123456',
    ADMIN_EMAIL: 'roopeswara.admin@iplauctionlive.com',
    ADMIN_PASSWORD: 'StrongAdminPassword123!',
    RATE_LIMIT_MAX_REQUESTS: '500',
    AUTH_RATE_LIMIT_MAX: '100',
    ROOM_INACTIVITY_TIMEOUT_MS: String(5 * 60 * 1000),
    CREATOR_OFFLINE_CLOSE_MS: String(5 * 60 * 1000),
    PRESENCE_RECONNECT_GRACE_MS: '0',
    WS_HEARTBEAT_TIMEOUT_MS: '35000',
    WS_CONNECTION_LEASE_MS: '45000',
    ...configOverrides,
  });
  const logger = createLogger({ silent: true });
  const { app, wsHub, auctionService } = createServerApp({ db, config, logger, nowFn });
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

  async function stopHttpOnly() {
    await wsHub.closeAll({ isShutdown: true });
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }

  return { config, logger, baseUrl, wsBaseUrl, api, wsHub, auctionService, stopHttpOnly };
}

function openRoomWs(wsBaseUrl, token, roomId, { platform = 'web' } = {}) {
  const events = [];
  const closeInfo = { closed: false, code: null, reason: '' };
  const ws = new WebSocket(
    `${wsBaseUrl}?token=${encodeURIComponent(token)}&roomId=${encodeURIComponent(roomId)}&platform=${platform}`
  );
  ws.on('message', (buf) => {
    try {
      events.push(JSON.parse(buf.toString('utf8')));
    } catch {
      /* ignore */
    }
  });
  ws.on('close', (code, reasonBuf) => {
    closeInfo.closed = true;
    closeInfo.code = code;
    closeInfo.reason = reasonBuf ? reasonBuf.toString('utf8') : '';
  });

  return new Promise((resolve, reject) => {
    ws.once('open', () => {
      setTimeout(() => resolve({ ws, events, closeInfo }), 40);
    });
    ws.once('error', reject);
  });
}

async function waitFor(predicate, timeoutMs = 1500) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await predicate()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('Timed out waiting for condition');
}

async function sendAppPing(conn) {
  const prevPongs = conn.events.filter((e) => e.type === 'pong').length;
  conn.ws.send(JSON.stringify({ type: 'ping' }));
  await waitFor(() => conn.events.filter((e) => e.type === 'pong').length > prevPongs);
}

test('waiting room expires after 5 minutes of continuous inactivity, cancels on reconnect, and rejects expired joins', async () => {
  const db = createMemDb();
  let fakeNow = Date.now();
  const srv = await bootServerOnDb(db, { nowFn: () => fakeNow });

  try {
    await runMigrations(db, { logger: srv.logger });
    await seedDatabase(db, { logger: srv.logger });

    const hostAuth = await srv.api('/api/auth/guest', {
      method: 'POST',
      body: { displayName: 'Waiting Host' },
    });
    const guestAuth = await srv.api('/api/auth/guest', {
      method: 'POST',
      body: { displayName: 'Late Comer' },
    });
    assert.equal(hostAuth.status, 201);
    assert.equal(guestAuth.status, 201);

    // Host creates public waiting room via REST without connecting WS yet
    const created = await srv.api('/api/auctions', {
      method: 'POST',
      token: hostAuth.json.accessToken,
      body: { auctionType: 'mega', isPublic: true, teamId: 'MI' },
    });
    assert.equal(created.status, 201);
    const roomId = created.json.auction.id;
    assert.equal(created.json.auction.status, 'waiting');
    assert.equal(created.json.participants[0].is_online, false);
    assert.equal(created.json.participants[0].presence_status, 'offline');

    // Public directory lists it before 5m
    let pubRes = await srv.api('/api/auctions/public');
    assert.equal(pubRes.status, 200, JSON.stringify(pubRes.json));
    assert.ok(pubRes.json.data.some((r) => r.id === roomId && r.connected_count === 0));

    // At 4m 59s -> still waiting!
    fakeNow += 4 * 60 * 1000 + 59 * 1000;
    await srv.auctionService.sweepRoomLifecycles();
    let snap = await srv.api(`/api/auctions/${roomId}`);
    assert.equal(snap.json.auction.status, 'waiting');

    // Creator connects WS at 4m 59s -> cancels BOTH inactivity & creator offline countdowns!
    const hostConn = await openRoomWs(srv.wsBaseUrl, hostAuth.json.accessToken, roomId);
    await waitFor(async () => {
      const s = await srv.api(`/api/auctions/${roomId}`);
      return s.json.participants[0]?.presence_status === 'online';
    });

    // Advance 4m 50s while creator connected -> stays waiting with cleared expirations
    fakeNow += 4 * 60 * 1000 + 50 * 1000;
    // Refresh lease via app ping/heartbeat check
    await sendAppPing(hostConn);
    await srv.wsHub.runHeartbeatCheck();
    await srv.auctionService.sweepRoomLifecycles();
    snap = await srv.api(`/api/auctions/${roomId}`);
    assert.equal(snap.json.auction.status, 'waiting');
    assert.equal(snap.json.auction.expires_at, null);
    assert.equal(snap.json.auction.host_expires_at, null);

    // Creator disconnects -> starts fresh 5-min countdown from this disconnect!
    hostConn.ws.close();
    await waitFor(async () => {
      const s = await srv.api(`/api/auctions/${roomId}`);
      return s.json.participants[0]?.presence_status === 'offline' && s.json.auction.expires_at !== null;
    });

    // Advance 4m 58s -> still waiting
    fakeNow += 4 * 60 * 1000 + 58 * 1000;
    await srv.auctionService.sweepRoomLifecycles();
    snap = await srv.api(`/api/auctions/${roomId}`);
    assert.equal(snap.json.auction.status, 'waiting');

    // Advance +3s (total 5m 01s offline) -> expired!
    fakeNow += 3 * 1000;
    await srv.auctionService.sweepRoomLifecycles();
    snap = await srv.api(`/api/auctions/${roomId}`);
    assert.equal(snap.json.auction.status, 'expired');

    // Public directory no longer returns expired room
    pubRes = await srv.api('/api/auctions/public');
    assert.equal(pubRes.json.data.some((r) => r.id === roomId), false);

    // Rejects new joins, team selections, and starts cleanly while preserving history
    const joinExpired = await srv.api(`/api/auctions/${roomId}/join`, {
      method: 'POST',
      token: guestAuth.json.accessToken,
      body: { teamId: 'CSK' },
    });
    assert.equal(joinExpired.status, 410);
    assert.equal(joinExpired.json.code, 'ROOM_EXPIRED');

    const selExpired = await srv.api(`/api/auctions/${roomId}/team`, {
      method: 'PATCH',
      token: guestAuth.json.accessToken,
      body: { teamId: 'CSK' },
    });
    assert.equal(selExpired.status, 410);

    // Preserves participant and room records
    assert.equal(snap.json.participants.length, 1);
    assert.equal(snap.json.participants[0].team_id, 'MI');
  } finally {
    await srv.stopHttpOnly();
    await db.end();
  }
});

test('creator offline auto-close: multi-tab support, reconnect cancels, survives restart, concurrent sweep safe, and closes even with other participants online', async () => {
  const db = createMemDb();
  let fakeNow = Date.now();
  let srv1 = await bootServerOnDb(db, { nowFn: () => fakeNow });
  let srv2 = null;
  let srv3 = null;

  try {
    await runMigrations(db, { logger: srv1.logger });
    await seedDatabase(db, { logger: srv1.logger });

    const creator = await srv1.api('/api/auth/guest', { method: 'POST', body: { displayName: 'CreatorHost' } });
    const otherUser = await srv1.api('/api/auth/guest', { method: 'POST', body: { displayName: 'OtherManager' } });

    const roomRes = await srv1.api('/api/auctions', {
      method: 'POST',
      token: creator.json.accessToken,
      body: { auctionType: 'mega', isPublic: true, teamId: 'RCB' },
    });
    const roomId = roomRes.json.auction.id;

    await srv1.api(`/api/auctions/${roomId}/team`, {
      method: 'PATCH',
      token: otherUser.json.accessToken,
      body: { teamId: 'CSK' },
    });

    // Creator opens TWO tabs; other user opens ONE tab
    const tab1 = await openRoomWs(srv1.wsBaseUrl, creator.json.accessToken, roomId, { platform: 'web' });
    const tab2 = await openRoomWs(srv1.wsBaseUrl, creator.json.accessToken, roomId, { platform: 'android' });
    let otherConn = await openRoomWs(srv1.wsBaseUrl, otherUser.json.accessToken, roomId, { platform: 'ios' });

    await waitFor(async () => {
      const s = await srv1.api(`/api/auctions/${roomId}`);
      const c = s.json.participants.find((p) => p.team_id === 'RCB');
      return c?.active_connections === 2 && c?.presence_status === 'online';
    });

    // Closing 1 of 2 creator tabs MUST keep creator ONLINE and NOT start host_expires_at!
    tab1.ws.close();
    await new Promise((r) => setTimeout(r, 50));
    let snap = await srv1.api(`/api/auctions/${roomId}`);
    let cRow = snap.json.participants.find((p) => p.team_id === 'RCB');
    assert.equal(cRow.presence_status, 'online');
    assert.equal(cRow.is_online, true);
    assert.equal(cRow.active_connections, 1);
    assert.equal(snap.json.auction.host_expires_at, null);

    // Closing creator's FINAL tab while OtherManager stays ONLINE -> creator becomes OFFLINE & starts 5m creator timer!
    tab2.ws.close();
    await waitFor(async () => {
      const s = await srv1.api(`/api/auctions/${roomId}`);
      const c = s.json.participants.find((p) => p.team_id === 'RCB');
      const o = s.json.participants.find((p) => p.team_id === 'CSK');
      return c?.presence_status === 'offline' && o?.presence_status === 'online' && s.json.auction.host_expires_at !== null;
    });

    // Keep otherConn alive while advancing 4m 20s (< 5m)
    fakeNow += 4 * 60 * 1000 + 20 * 1000;
    await sendAppPing(otherConn);
    await srv1.wsHub.runHeartbeatCheck();
    await srv1.auctionService.sweepRoomLifecycles();
    snap = await srv1.api(`/api/auctions/${roomId}`);
    assert.equal(snap.json.auction.status, 'waiting');

    // Creator reconnects before 5m -> cancels closure countdown!
    const tab3 = await openRoomWs(srv1.wsBaseUrl, creator.json.accessToken, roomId);
    await waitFor(async () => {
      const s = await srv1.api(`/api/auctions/${roomId}`);
      return s.json.auction.host_expires_at === null && s.json.participants.find((p) => p.team_id === 'RCB')?.is_online === true;
    });

    // Creator disconnects AGAIN -> fresh 5-minute countdown starts!
    tab3.ws.close();
    await waitFor(async () => {
      const s = await srv1.api(`/api/auctions/${roomId}`);
      return s.json.auction.host_expires_at !== null;
    });

    // Simulate server restart mid-countdown (srv1 stops, srv2 + srv3 boot sharing PostgreSQL DB)
    otherConn.ws.close();
    await srv1.stopHttpOnly();
    srv2 = await bootServerOnDb(db, { nowFn: () => fakeNow });
    srv3 = await bootServerOnDb(db, { nowFn: () => fakeNow });
    await srv2.auctionService.reconcileOnStartup();

    // OtherManager reconnects to srv2, stays online while creator stays offline past 5m
    otherConn = await openRoomWs(srv2.wsBaseUrl, otherUser.json.accessToken, roomId);
    await waitFor(async () => {
      const s = await srv2.api(`/api/auctions/${roomId}`);
      return s.json.participants.find((p) => p.team_id === 'CSK')?.is_online === true;
    });

    // Advance 5m 02s and run concurrent expiration sweeps across two instances simultaneously!
    fakeNow += 5 * 60 * 1000 + 2000;
    await sendAppPing(otherConn);
    await srv2.wsHub.runHeartbeatCheck();
    await Promise.all([
      srv2.auctionService.sweepRoomLifecycles(),
      srv3.auctionService.sweepRoomLifecycles(),
    ]);

    snap = await srv2.api(`/api/auctions/${roomId}`);
    assert.equal(snap.json.auction.status, 'expired');

    // Connected OtherManager received 'room:expired' notification and WS close 4010!
    await waitFor(() => otherConn.closeInfo.closed);
    assert.equal(otherConn.closeInfo.code, 4010);
    assert.ok(otherConn.events.some((e) => e.type === 'room:expired' && e.data?.reason === 'creator_offline'));
  } finally {
    await srv3?.stopHttpOnly().catch(() => {});
    await srv2?.stopHttpOnly().catch(() => {});
    await db.end();
  }
});

test('active auction safety: F5 grace avoids spurious pause, unattended/creator disconnect auto-pauses preserving state, and acting host claims after 5m', async () => {
  const db = createMemDb();
  let fakeNow = Date.now();
  // Enable 4s reconnect grace to test RECONNECTING -> OFFLINE state transitions realistically
  const srv = await bootServerOnDb(db, {
    nowFn: () => fakeNow,
    configOverrides: { PRESENCE_RECONNECT_GRACE_MS: '4000', JWT_ACCESS_EXPIRES_IN: '1h' },
  });

  try {
    await runMigrations(db, { logger: srv.logger });
    await seedDatabase(db, { logger: srv.logger });

    const creator = await srv.api('/api/auth/guest', { method: 'POST', body: { displayName: 'AuctionHost' } });
    const bidder = await srv.api('/api/auth/guest', { method: 'POST', body: { displayName: 'BidderCSK' } });

    const created = await srv.api('/api/auctions', {
      method: 'POST',
      token: creator.json.accessToken,
      body: { auctionType: 'mega', isPublic: false, teamId: 'MI' },
    });
    const roomId = created.json.auction.id;

    await srv.api(`/api/auctions/${roomId}/team`, {
      method: 'PATCH',
      token: bidder.json.accessToken,
      body: { teamId: 'CSK' },
    });

    let hostWs = await openRoomWs(srv.wsBaseUrl, creator.json.accessToken, roomId);
    let bidderWs = await openRoomWs(srv.wsBaseUrl, bidder.json.accessToken, roomId);
    await waitFor(async () => {
      const s = await srv.api(`/api/auctions/${roomId}`, { token: creator.json.accessToken });
      return s.json.auction.connected_humans_count === 2;
    });

    // Start live auction & place a valid bid
    const started = await srv.api(`/api/auctions/${roomId}/start`, {
      method: 'POST',
      token: creator.json.accessToken,
      body: {},
    });
    assert.equal(started.status, 200);
    assert.equal(started.json.auction.status, 'active');

    const bidRes = await srv.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: bidder.json.accessToken,
      body: { clientRequestId: 'safe-pause-bid-1' },
    });
    assert.equal(bidRes.status, 200);
    const savedHighBid = bidRes.json.auction.live_state.currentBid;
    const savedPlayerId = bidRes.json.auction.live_state.playerId;

    // 1. Browser F5 refresh (< 4s grace): bidder closes tab -> enters RECONNECTING, auction stays ACTIVE!
    bidderWs.ws.close();
    await waitFor(async () => {
      const s = await srv.api(`/api/auctions/${roomId}`, { token: creator.json.accessToken });
      return s.json.participants.find((p) => p.team_id === 'CSK')?.presence_status === 'reconnecting';
    });
    let snap = await srv.api(`/api/auctions/${roomId}`, { token: creator.json.accessToken });
    assert.equal(snap.json.auction.status, 'active');

    // Reconnect within 4s grace -> returns ONLINE cleanly without pause
    fakeNow += 1500;
    bidderWs = await openRoomWs(srv.wsBaseUrl, bidder.json.accessToken, roomId);
    await waitFor(async () => {
      const s = await srv.api(`/api/auctions/${roomId}`, { token: creator.json.accessToken });
      return s.json.participants.find((p) => p.team_id === 'CSK')?.presence_status === 'online';
    });

    // 2. Simultaneous disconnect -> after 4s grace expires -> OFFLINE & auto-PAUSED preserving state!
    hostWs.ws.close();
    bidderWs.ws.close();
    await waitFor(async () => {
      const s = await srv.api(`/api/auctions/${roomId}`, { token: creator.json.accessToken });
      return s.json.participants.every((p) => p.presence_status === 'reconnecting');
    });

    fakeNow += 5000;
    await srv.auctionService.sweepRoomLifecycles();
    snap = await srv.api(`/api/auctions/${roomId}`, { token: creator.json.accessToken });
    assert.equal(snap.json.auction.status, 'paused');
    assert.equal(snap.json.auction.pause_reason, 'all_participants_offline');
    assert.equal(snap.json.auction.live_state.status, 'paused');
    assert.equal(snap.json.auction.live_state.currentBid, savedHighBid);
    assert.equal(snap.json.auction.live_state.highBidderTeamId, 'CSK');

    // Even after 15 minutes paused, live auction MUST NOT be destroyed/expired!
    fakeNow += 15 * 60 * 1000;
    await srv.auctionService.sweepRoomLifecycles();
    snap = await srv.api(`/api/auctions/${roomId}`, { token: creator.json.accessToken });
    assert.equal(snap.json.auction.status, 'paused');

    // After 15m, clients refresh their JWT tokens cleanly before reconnecting
    const creatorRefresh = await srv.api('/api/auth/refresh', {
      method: 'POST',
      body: { refreshToken: creator.json.refreshToken },
    });
    const bidderRefresh = await srv.api('/api/auth/refresh', {
      method: 'POST',
      body: { refreshToken: bidder.json.refreshToken },
    });
    assert.equal(creatorRefresh.status, 200);
    assert.equal(bidderRefresh.status, 200);
    creator.json.accessToken = creatorRefresh.json.accessToken;
    bidder.json.accessToken = bidderRefresh.json.accessToken;

    // Host reconnects & safely resumes -> state restored!
    hostWs = await openRoomWs(srv.wsBaseUrl, creator.json.accessToken, roomId);
    bidderWs = await openRoomWs(srv.wsBaseUrl, bidder.json.accessToken, roomId);
    await waitFor(async () => {
      const s = await srv.api(`/api/auctions/${roomId}`, { token: creator.json.accessToken });
      return s.json.auction.connected_humans_count === 2;
    });

    const resumed = await srv.api(`/api/auctions/${roomId}/pause`, {
      method: 'POST',
      token: creator.json.accessToken,
      body: {},
    });
    assert.equal(resumed.status, 200);
    assert.equal(resumed.json.auction.status, 'active');
    assert.equal(resumed.json.auction.live_state.status, 'bidding');
    assert.equal(resumed.json.auction.live_state.playerId, savedPlayerId);
    assert.equal(resumed.json.auction.live_state.currentBid, savedHighBid);

    // 3. Creator disconnects alone during ACTIVE auction -> immediately auto-pauses once offline!
    hostWs.ws.close();
    await waitFor(async () => {
      const s = await srv.api(`/api/auctions/${roomId}`, { token: creator.json.accessToken });
      return s.json.participants.find((p) => p.team_id === 'MI')?.presence_status === 'reconnecting';
    });
    fakeNow += 5000;
    await srv.auctionService.sweepRoomLifecycles();

    snap = await srv.api(`/api/auctions/${roomId}`, { token: creator.json.accessToken });
    assert.equal(snap.json.auction.status, 'paused');
    assert.equal(snap.json.auction.pause_reason, 'creator_offline');
    assert.equal(snap.json.participants.find((p) => p.team_id === 'CSK').is_online, true);

    // Before 5 minutes, CSK cannot claim acting host yet
    fakeNow += 2 * 60 * 1000;
    await sendAppPing(bidderWs);
    await srv.wsHub.runHeartbeatCheck();
    const earlyClaim = await srv.api(`/api/auctions/${roomId}/claim-host`, {
      method: 'POST',
      token: bidder.json.accessToken,
      body: {},
    });
    assert.equal(earlyClaim.status, 409);
    assert.equal(earlyClaim.json.code, 'HOST_RECOVERY_WAIT');

    // After 5m creator offline, CSK claims acting host while preserving original creator attribution
    fakeNow += 3 * 60 * 1000 + 2000;
    await sendAppPing(bidderWs);
    await srv.wsHub.runHeartbeatCheck();
    const claimed = await srv.api(`/api/auctions/${roomId}/claim-host`, {
      method: 'POST',
      token: bidder.json.accessToken,
      body: {},
    });
    assert.equal(claimed.status, 200);
    assert.equal(claimed.json.auction.host_user_id, bidder.json.user.id);
    assert.equal(claimed.json.auction.created_by_user_id, creator.json.user.id);

    const resumedByNewHost = await srv.api(`/api/auctions/${roomId}/pause`, {
      method: 'POST',
      token: bidder.json.accessToken,
      body: {},
    });
    assert.equal(resumedByNewHost.status, 200);
    assert.equal(resumedByNewHost.json.auction.status, 'active');

    hostWs.ws?.close?.();
    bidderWs.ws?.close?.();
  } finally {
    await srv.stopHttpOnly();
    await db.end();
  }
});

test('heartbeat timeout, stale WebSocket cleanup, expired JWT termination (4001), and server crash reconciliation', async () => {
  const db = createMemDb();
  let fakeNow = Date.now();
  let srv1 = await bootServerOnDb(db, {
    nowFn: () => fakeNow,
    configOverrides: { PRESENCE_RECONNECT_GRACE_MS: '0' },
  });
  let srv2 = null;

  try {
    await runMigrations(db, { logger: srv1.logger });
    await seedDatabase(db, { logger: srv1.logger });

    const host = await srv1.api('/api/auth/guest', { method: 'POST', body: { displayName: 'HeartbeatHost' } });
    const staleUser = await srv1.api('/api/auth/guest', { method: 'POST', body: { displayName: 'StaleUser' } });

    const roomRes = await srv1.api('/api/auctions', {
      method: 'POST',
      token: host.json.accessToken,
      body: { auctionType: 'mega', isPublic: false, teamId: 'MI' },
    });
    const roomId = roomRes.json.auction.id;
    await srv1.api(`/api/auctions/${roomId}/team`, {
      method: 'PATCH',
      token: staleUser.json.accessToken,
      body: { teamId: 'RR' },
    });

    // Short-lived JWT expiring in 5 seconds for staleUser
    const shortJwt = signAccessToken(
      { sub: staleUser.json.user.id, role: 'user', guest: true },
      { ...srv1.config, jwtAccessExpiresIn: '5s' }
    );

    const hostWs = await openRoomWs(srv1.wsBaseUrl, host.json.accessToken, roomId);
    const shortWs = await openRoomWs(srv1.wsBaseUrl, shortJwt, roomId);
    await waitFor(async () => {
      const s = await srv1.api(`/api/auctions/${roomId}`, { token: host.json.accessToken });
      return s.json.auction.connected_humans_count === 2;
    });

    // Advance +10s: shortJwt expired -> runHeartbeatCheck kicks it with 4001 & marks RR OFFLINE!
    fakeNow += 10_000;
    await sendAppPing(hostWs);
    await srv1.wsHub.runHeartbeatCheck();
    await waitFor(() => shortWs.closeInfo.closed);
    assert.equal(shortWs.closeInfo.code, 4001);

    let snap = await srv1.api(`/api/auctions/${roomId}`, { token: host.json.accessToken });
    assert.equal(snap.json.participants.find((p) => p.team_id === 'RR').presence_status, 'offline');
    assert.equal(snap.json.participants.find((p) => p.team_id === 'MI').presence_status, 'online');

    // Now advance +40s without hostWs sending ping -> stale heartbeat timeout closes hostWs!
    fakeNow += 40_000;
    await srv1.wsHub.runHeartbeatCheck();
    await srv1.wsHub.runHeartbeatCheck();
    await waitFor(() => hostWs.closeInfo.closed);

    snap = await srv1.api(`/api/auctions/${roomId}`, { token: host.json.accessToken });
    assert.equal(snap.json.participants.find((p) => p.team_id === 'MI').presence_status, 'offline');

    // Simulate ungraceful crash leaving a zombie 'online' row & expired lease in DB
    await db.query(
      `UPDATE auction_participants SET is_online = TRUE, presence_status = 'online' WHERE auction_id = $1 AND team_id = 'MI'`,
      [roomId]
    );
    await db.query(
      `INSERT INTO room_connections (connection_id, auction_id, user_id, instance_id, expires_at)
       VALUES ($1, $2, $3, 'crashed_pod', $4)`,
      ['crashed_conn_1', roomId, host.json.user.id, new Date(fakeNow - 5000)]
    );

    // Boot srv2 and run reconcileOnStartup -> clears stale zombie ONLINE immediately!
    srv2 = await bootServerOnDb(db, {
      nowFn: () => fakeNow,
      configOverrides: { PRESENCE_RECONNECT_GRACE_MS: '0' },
    });
    await srv2.auctionService.reconcileOnStartup();

    const reconciledSnap = await srv2.api(`/api/auctions/${roomId}`, { token: host.json.accessToken });
    assert.equal(reconciledSnap.json.participants.find((p) => p.team_id === 'MI').is_online, false);
    assert.equal(reconciledSnap.json.participants.find((p) => p.team_id === 'MI').presence_status, 'offline');
  } finally {
    await srv2?.stopHttpOnly().catch(() => {});
    await srv1.stopHttpOnly().catch(() => {});
    await db.end();
  }
});

test('two lobby users presence: both display ONLINE immediately, survive StrictMode/refresh/multi-tab, transition RECONNECTING -> OFFLINE, and repair missing platform column', async () => {
  const db = createMemDb();
  let fakeNow = Date.now();
  let srv1 = await bootServerOnDb(db, {
    nowFn: () => fakeNow,
    configOverrides: { PRESENCE_RECONNECT_GRACE_MS: '4000' },
  });
  let srv2 = null;

  try {
    await runMigrations(db, { logger: srv1.logger });
    // Simulate legacy database where room_connections existed without the 'platform' column and 006 hasn't run yet
    await db.query(`ALTER TABLE room_connections DROP COLUMN platform`);
    await db.query(`DELETE FROM schema_migrations WHERE version = '006_fix_room_connections_platform.sql'`);
    await runMigrations(db, { logger: srv1.logger });
    await seedDatabase(db, { logger: srv1.logger });

    const host = await srv1.api('/api/auth/guest', { method: 'POST', body: { displayName: 'GG FY' } });
    const guest = await srv1.api('/api/auth/guest', { method: 'POST', body: { displayName: 'KKK' } });

    const created = await srv1.api('/api/auctions', {
      method: 'POST',
      token: host.json.accessToken,
      body: { auctionType: 'mega', isPublic: true, teamId: 'MI' },
    });
    const roomId = created.json.auction.id;

    // Host simulates React StrictMode rapid open-close followed by active WS connection
    const strictDummy = new WebSocket(
      `${srv1.wsBaseUrl}?token=${encodeURIComponent(host.json.accessToken)}&roomId=${encodeURIComponent(roomId)}&platform=web`
    );
    strictDummy.on('error', () => {});
    strictDummy.close();
    const hostTab1 = await openRoomWs(srv1.wsBaseUrl, host.json.accessToken, roomId, { platform: 'web' });

    // Guest connects WS to lobby BEFORE claiming team, then claims LSG
    let guestWs = await openRoomWs(srv1.wsBaseUrl, guest.json.accessToken, roomId, { platform: 'web' });
    await srv1.api(`/api/auctions/${roomId}/team`, {
      method: 'PATCH',
      token: guest.json.accessToken,
      body: { teamId: 'LSG' },
    });

    // Scenario 1 & 7: Two users join same room -> BOTH immediately display ONLINE and host & participant see identical counts
    await waitFor(async () => {
      const s = await srv1.api(`/api/auctions/${roomId}`);
      const hostP = s.json.participants.find((p) => p.team_id === 'MI');
      const guestP = s.json.participants.find((p) => p.team_id === 'LSG');
      return (
        hostP?.is_online === true &&
        hostP?.presence_status === 'online' &&
        guestP?.is_online === true &&
        guestP?.presence_status === 'online' &&
        s.json.auction.connected_humans_count === 2
      );
    });
    assert.ok(hostTab1.events.some((e) => e.type === 'room:updated' && e.data?.participants?.filter((p) => p.is_online).length === 2));
    assert.ok(guestWs.events.some((e) => e.type === 'room:updated' && e.data?.participants?.filter((p) => p.is_online).length === 2));

    // Scenario 2: User refreshes browser -> transient close + fast reconnect returns ONLINE cleanly
    guestWs.ws.close();
    await waitFor(async () => {
      const s = await srv1.api(`/api/auctions/${roomId}`);
      return s.json.participants.find((p) => p.team_id === 'LSG')?.presence_status === 'reconnecting';
    });
    guestWs = await openRoomWs(srv1.wsBaseUrl, guest.json.accessToken, roomId, { platform: 'web' });
    await waitFor(async () => {
      const s = await srv1.api(`/api/auctions/${roomId}`);
      return s.json.participants.find((p) => p.team_id === 'LSG')?.presence_status === 'online';
    });

    // Scenario 3: Host opens 2nd tab, closes 1st tab -> MUST stay ONLINE
    const hostTab2 = await openRoomWs(srv1.wsBaseUrl, host.json.accessToken, roomId, { platform: 'android' });
    await waitFor(async () => {
      const s = await srv1.api(`/api/auctions/${roomId}`);
      return s.json.participants.find((p) => p.team_id === 'MI')?.active_connections === 2;
    });
    hostTab1.ws.close();
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(hostTab2.ws.readyState, 1);
    let snap = await srv1.api(`/api/auctions/${roomId}`);
    assert.equal(snap.json.participants.find((p) => p.team_id === 'MI').presence_status, 'online');
    assert.equal(snap.json.participants.find((p) => p.team_id === 'MI').is_online, true);

    // Scenario 4 & 5: Guest loses internet (grace -> RECONNECTING, then OFFLINE after timeout)
    guestWs.ws.close();
    await waitFor(async () => {
      const s = await srv1.api(`/api/auctions/${roomId}`);
      return s.json.participants.find((p) => p.team_id === 'LSG')?.presence_status === 'reconnecting';
    });
    fakeNow += 5000;
    await srv1.wsHub.runHeartbeatCheck();
    await srv1.auctionService.sweepRoomLifecycles();
    snap = await srv1.api(`/api/auctions/${roomId}`);
    assert.equal(snap.json.participants.find((p) => p.team_id === 'LSG').presence_status, 'offline');
    assert.equal(snap.json.participants.find((p) => p.team_id === 'LSG').is_online, false);

    // Scenario 6: Guest reconnects -> immediately ONLINE again
    guestWs = await openRoomWs(srv1.wsBaseUrl, guest.json.accessToken, roomId, { platform: 'web' });
    await waitFor(async () => {
      const s = await srv1.api(`/api/auctions/${roomId}`);
      const g = s.json.participants.find((p) => p.team_id === 'LSG');
      return g?.is_online === true && g?.presence_status === 'online' && s.json.auction.connected_humans_count === 2;
    });

    // Scenario 8: Server restart -> stale connections are not retained as ONLINE
    await srv1.stopHttpOnly();
    srv2 = await bootServerOnDb(db, {
      nowFn: () => fakeNow,
      configOverrides: { PRESENCE_RECONNECT_GRACE_MS: '0' },
    });
    await srv2.auctionService.reconcileOnStartup();
    const afterRestart = await srv2.api(`/api/auctions/${roomId}`);
    assert.equal(afterRestart.json.auction.connected_humans_count, 0);
    assert.equal(afterRestart.json.participants.find((p) => p.team_id === 'MI').is_online, false);
    assert.equal(afterRestart.json.participants.find((p) => p.team_id === 'LSG').is_online, false);
  } finally {
    await srv2?.stopHttpOnly().catch(() => {});
    await srv1.stopHttpOnly().catch(() => {});
    await db.end();
  }
});
