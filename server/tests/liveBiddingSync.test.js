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

async function bootServer(db, nowFn = () => Date.now()) {
  const config = loadServerConfig({
    NODE_ENV: 'test',
    JWT_ACCESS_SECRET: 'test_access_secret_key_for_verification_123456',
    JWT_REFRESH_SECRET: 'test_refresh_secret_key_for_verification_123456',
    ADMIN_EMAIL: 'roopeswara.admin@iplauctionlive.com',
    ADMIN_PASSWORD: 'StrongAdminPassword123!',
    RATE_LIMIT_MAX_REQUESTS: '500',
    AUTH_RATE_LIMIT_MAX: '100',
    PRESENCE_RECONNECT_GRACE_MS: '0',
    WS_HEARTBEAT_TIMEOUT_MS: '35000',
    WS_CONNECTION_LEASE_MS: '45000',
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

  async function stop() {
    await wsHub.closeAll({ isShutdown: true });
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }

  return { api, wsHub, auctionService, wsBaseUrl, stop };
}

function connectWsClient(wsBaseUrl, token, roomId) {
  const events = [];
  const ws = new WebSocket(`${wsBaseUrl}?token=${encodeURIComponent(token)}&roomId=${encodeURIComponent(roomId)}&platform=web`);
  ws.on('message', (buf) => {
    try {
      events.push(JSON.parse(buf.toString('utf8')));
    } catch {
      /* ignore */
    }
  });
  return { ws, events };
}

async function waitFor(predicate, timeoutMs = 4000, msg = 'condition timeout') {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const val = predicate();
    if (val) return val;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(msg);
}

test('live multi-browser bidding sync, outbid recovery, error validation, and lot advancement', async () => {
  let fakeNow = Date.now();
  const db = createMemDb();
  await runMigrations(db, { logger: createLogger({ silent: true }) });
  await seedDatabase(db, {
    config: loadServerConfig({
      NODE_ENV: 'test',
      JWT_ACCESS_SECRET: 'test_access_secret_key_for_verification_123456',
      JWT_REFRESH_SECRET: 'test_refresh_secret_key_for_verification_123456',
    }),
    logger: createLogger({ silent: true }),
  });

  const srv = await bootServer(db, () => fakeNow);

  try {
    // Sign in User A (Host / MI) and User B (Guest / CSK = VRSR)
    const authA = await srv.api('/api/auth/guest', { method: 'POST', body: { displayName: 'gg Fy' } });
    const authB = await srv.api('/api/auth/guest', { method: 'POST', body: { displayName: 'VRSR' } });
    const tokenA = authA.json.accessToken;
    const tokenB = authB.json.accessToken;

    // Host creates room with MI; User B joins & selects CSK
    const created = await srv.api('/api/auctions', {
      method: 'POST',
      token: tokenA,
      body: { auctionType: 'mega', isPublic: true, teamId: 'MI', bidTimerSec: 10 },
    });
    assert.equal(created.status, 201);
    const roomId = created.json.auction.id;

    const joinedB = await srv.api(`/api/auctions/${roomId}/join`, {
      method: 'POST',
      token: tokenB,
      body: { teamId: 'CSK' },
    });
    assert.equal(joinedB.status, 200);

    // Connect both browsers via WebSocket
    const clientA = connectWsClient(srv.wsBaseUrl, tokenA, roomId);
    const clientB = connectWsClient(srv.wsBaseUrl, tokenB, roomId);

    await waitFor(
      () =>
        clientA.events.some((e) => e.type === 'room:snapshot') &&
        clientB.events.some((e) => e.type === 'room:snapshot'),
      4000,
      'both browsers should receive initial room:snapshot'
    );

    // Start auction
    const started = await srv.api(`/api/auctions/${roomId}/start`, { method: 'POST', token: tokenA });
    assert.equal(started.status, 200);
    assert.equal(started.json.auction.live_state.bidSeq, 0);
    assert.equal(started.json.auction.live_state.currentBid, 0);

    await waitFor(
      () =>
        clientA.events.some((e) => e.type === 'auction:started') &&
        clientB.events.some((e) => e.type === 'auction:started'),
      4000,
      'both clients should receive auction:started'
    );

    // Non-participant / spectator attempt cannot bid
    const authC = await srv.api('/api/auth/guest', { method: 'POST', body: { displayName: 'Spectator' } });
    const spectBid = await srv.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: authC.json.accessToken,
    });
    assert.equal(spectBid.status, 403);
    assert.equal(spectBid.json.code, 'NO_FRANCHISE');

    // Scenario 2: User B (CSK / VRSR) places opening bid -> User A MUST see exact bid + CSK + VRSR
    fakeNow += 2000;
    const bid1 = await srv.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: tokenB,
      body: { clientRequestId: 'csk-open-1' },
    });
    assert.equal(bid1.status, 200);
    const openAmt = bid1.json.auction.live_state.currentBid;
    assert.ok(openAmt > 0);
    assert.equal(bid1.json.auction.live_state.highBidderTeamId, 'CSK');
    assert.equal(bid1.json.auction.live_state.highBidderName, 'VRSR');
    assert.equal(bid1.json.auction.live_state.bidSeq, 1);

    const wsBidForA = await waitFor(
      () => clientA.events.find((e) => e.type === 'bid:placed' && e.data?.auction?.live_state?.bidSeq === 1),
      4000,
      'User A must receive bid:placed broadcast immediately'
    );
    assert.equal(wsBidForA.data.auction.live_state.currentBid, openAmt);
    assert.equal(wsBidForA.data.auction.live_state.highBidderTeamId, 'CSK');
    assert.equal(wsBidForA.data.auction.live_state.highBidderName, 'VRSR');

    // Self-outbid rejected cleanly
    const selfOutbid = await srv.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: tokenB,
      body: { clientRequestId: 'csk-self-retry' },
    });
    assert.equal(selfOutbid.status, 409);
    assert.equal(selfOutbid.json.code, 'SELF_OUTBID');

    // Duplicate clientRequestId stays idempotent (no new bid row)
    const dupReq = await srv.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: tokenB,
      body: { clientRequestId: 'csk-open-1' },
    });
    assert.equal(dupReq.status, 200);
    assert.equal(dupReq.json.duplicate, true);
    assert.equal(dupReq.json.auction.live_state.bidSeq, 1);

    // Scenario 4: Simultaneous competing bid or stale lower bid attempt from User A gets explicit higher-bid feedback
    const staleLower = await srv.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: tokenA,
      body: { amount: openAmt, clientRequestId: 'mi-stale-open' },
    });
    assert.equal(staleLower.status, 400);
    assert.equal(staleLower.json.code, 'BID_TOO_LOW');
    assert.equal(staleLower.json.error, 'Another team has already placed a higher bid.');

    // Scenario 3: User A outbids CSK cleanly -> both browsers switch Leading Bidder to MI / gg Fy
    fakeNow += 1500;
    const bid2 = await srv.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: tokenA,
      body: { clientRequestId: 'mi-counter-1' },
    });
    assert.equal(bid2.status, 200);
    assert.equal(bid2.json.auction.live_state.highBidderTeamId, 'MI');
    assert.equal(bid2.json.auction.live_state.bidSeq, 2);
    assert.ok(bid2.json.recentBids.length >= 2);
    assert.equal(bid2.json.recentBids[0].bidderName, 'gg Fy');

    const wsBidForB = await waitFor(
      () => clientB.events.find((e) => e.type === 'bid:placed' && e.data?.auction?.live_state?.bidSeq === 2),
      4000,
      'User B must receive counter-bid WS update immediately'
    );
    assert.equal(wsBidForB.data.auction.live_state.highBidderTeamId, 'MI');

    // Scenario 5: Reconnect while another bid occurs recovers exact state
    clientB.ws.close();
    await new Promise((r) => setTimeout(r, 80));

    // User B tries insufficient purse error check before reconnecting
    const hugeBid = await srv.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: tokenB,
      body: { amount: 145, clientRequestId: 'csk-too-high' },
    });
    assert.equal(hugeBid.status, 400);
    assert.equal(hugeBid.json.code, 'CONSTRAINT_VIOLATION');
    assert.equal(hugeBid.json.error, 'Insufficient remaining purse.');

    // User B bids valid higher amount and reconnects WS -> receives latest snapshot
    fakeNow += 1000;
    const bid3 = await srv.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: tokenB,
      body: { clientRequestId: 'csk-counter-2' },
    });
    assert.equal(bid3.status, 200);
    assert.equal(bid3.json.auction.live_state.bidSeq, 3);

    const clientBReconnected = connectWsClient(srv.wsBaseUrl, tokenB, roomId);
    const reconnectedSnap = await waitFor(
      () => clientBReconnected.events.find((e) => e.type === 'room:snapshot'),
      4000,
      'reconnected browser receives full latest snapshot'
    );
    assert.equal(reconnectedSnap.data.auction.live_state.bidSeq, 3);
    assert.equal(reconnectedSnap.data.auction.live_state.highBidderTeamId, 'CSK');

    // Scenario: Pause rejects bids with AUCTION_PAUSED
    const paused = await srv.api(`/api/auctions/${roomId}/pause`, { method: 'POST', token: tokenA });
    assert.equal(paused.status, 200);
    const bidWhilePaused = await srv.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: tokenA,
      body: { clientRequestId: 'mi-while-paused' },
    });
    assert.equal(bidWhilePaused.status, 409);
    assert.equal(bidWhilePaused.json.code, 'AUCTION_PAUSED');
    assert.equal(bidWhilePaused.json.error, 'Auction is paused.');

    // Resume and settle Lot 1 via host Confirm Hammer -> SOLD, then host NEXT button -> Lot 2!
    const resumed = await srv.api(`/api/auctions/${roomId}/pause`, { method: 'POST', token: tokenA });
    assert.equal(resumed.status, 200);

    const settledSold = await srv.api(`/api/auctions/${roomId}/settle`, {
      method: 'POST',
      token: tokenA,
      body: { action: 'settle' },
    });
    assert.equal(settledSold.status, 200);
    assert.equal(settledSold.json.auction.live_state.status, 'sold');
    const soldPrice = settledSold.json.auction.live_state.currentBid;
    const cskAfter = settledSold.json.participants.find((p) => p.team_id === 'CSK');
    assert.equal(cskAfter.squad.length, 1);
    assert.equal(Number(cskAfter.budgetRemaining), Number((120 - soldPrice).toFixed(2)));

    // Host clicks NEXT during celebration via /pass or /settle (must advance to Lot 2 cleanly!)
    const advanced = await srv.api(`/api/auctions/${roomId}/pass`, {
      method: 'POST',
      token: tokenA,
    });
    assert.equal(advanced.status, 200);
    assert.equal(advanced.json.auction.live_state.status, 'bidding');
    assert.equal(advanced.json.auction.live_state.lotSeq, 2);
    assert.equal(advanced.json.auction.live_state.bidSeq, 0);
    assert.equal(advanced.json.auction.live_state.currentBid, 0);

    // Bid on Lot 2 -> verify Lot 2's bid_seq=1 IS first in recentBids (not buried behind Lot 1 bid_seq=3!)
    fakeNow += 1000;
    const lot2Bid1 = await srv.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: tokenA,
      body: { clientRequestId: 'mi-lot2-open' },
    });
    assert.equal(lot2Bid1.status, 200);
    assert.equal(lot2Bid1.json.recentBids[0].lotIndex, 1);
    assert.equal(lot2Bid1.json.recentBids[0].bidSeq, 1);
    assert.equal(lot2Bid1.json.recentBids[0].teamId, 'MI');

    // End auction -> subsequent bid returns AUCTION_ENDED
    const ended = await srv.api(`/api/auctions/${roomId}/end`, { method: 'POST', token: tokenA });
    assert.equal(ended.status, 200);
    const bidAfterEnd = await srv.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: tokenB,
      body: { clientRequestId: 'csk-after-end' },
    });
    assert.equal(bidAfterEnd.status, 409);
    assert.equal(bidAfterEnd.json.code, 'AUCTION_ENDED');

    clientA.ws.close();
    clientBReconnected.ws.close();
  } finally {
    await srv.stop();
  }
});

test('WS bid:ack, pause/resume event sync, late team claim while paused, and UNSOLD live-feed omission', async () => {
  const db = createMemDb();
  let fakeNow = 1_798_000_000_000;
  const srv = await bootServer(db, () => fakeNow);

  try {
    await runMigrations(db);
    await seedDatabase(db, { config: srv.config });

    const authHost = await srv.api('/api/auth/guest', { method: 'POST', body: { displayName: 'HostOne' } });
    const authGuest = await srv.api('/api/auth/guest', { method: 'POST', body: { displayName: 'GuestTwo' } });
    const authLate = await srv.api('/api/auth/guest', { method: 'POST', body: { displayName: 'LateThree' } });

    const created = await srv.api('/api/auctions', {
      method: 'POST',
      token: authHost.json.accessToken,
      body: { auctionType: 'mega', teamId: 'MI', isPublic: true },
    });
    const roomId = created.json.auction.id;

    await srv.api(`/api/auctions/${roomId}/join`, {
      method: 'POST',
      token: authGuest.json.accessToken,
      body: { teamId: 'CSK' },
    });

    const hostWs = connectWsClient(srv.wsBaseUrl, authHost.json.accessToken, roomId);
    const guestWs = connectWsClient(srv.wsBaseUrl, authGuest.json.accessToken, roomId);
    await waitFor(
      () =>
        hostWs.events.some((e) => e.type === 'room:snapshot') &&
        guestWs.events.some((e) => e.type === 'room:snapshot'),
      4000,
      'both WS clients receive initial room:snapshot'
    );

    await srv.api(`/api/auctions/${roomId}/start`, { method: 'POST', token: authHost.json.accessToken });
    await waitFor(() => hostWs.events.some((e) => e.type === 'auction:started'));

    // 1. Place bid directly over WebSocket -> requester gets direct bid:ack + room gets bid:placed
    hostWs.ws.send(JSON.stringify({ type: 'bid:place', roomId, clientRequestId: 'ws_ack_bid_1' }));
    const ack = await waitFor(
      () => hostWs.events.find((e) => e.type === 'bid:ack' && e.clientRequestId === 'ws_ack_bid_1'),
      4000,
      'requester must receive direct bid:ack over WebSocket'
    );
    assert.equal(ack.data.auction.live_state.bidSeq, 1);
    assert.equal(ack.data.auction.live_state.highBidderTeamId, 'MI');

    // Rejected WS bid correlates error with clientRequestId
    hostWs.ws.send(JSON.stringify({ type: 'bid:place', roomId, clientRequestId: 'ws_self_err_1' }));
    const wsErr = await waitFor(
      () => hostWs.events.find((e) => e.type === 'error' && e.clientRequestId === 'ws_self_err_1'),
      4000,
      'rejected WS bid must include correlated clientRequestId'
    );
    assert.equal(wsErr.code, 'SELF_OUTBID');

    // 2. Host pauses manually -> emits auction:paused; reconnecting host stays manually paused; resume emits auction:resumed
    const pauseRes = await srv.api(`/api/auctions/${roomId}/pause`, { method: 'POST', token: authHost.json.accessToken });
    assert.equal(pauseRes.status, 200);
    assert.equal(pauseRes.json.auction.status, 'paused');
    assert.equal(pauseRes.json.auction.pause_reason, 'manual');
    await waitFor(
      () => guestWs.events.find((e) => e.type === 'auction:paused' && e.data?.auction?.status === 'paused'),
      4000
    );

    // Late joiner without a franchise can claim a vacant team even while auction is paused
    const lateClaim = await srv.api(`/api/auctions/${roomId}/join`, {
      method: 'POST',
      token: authLate.json.accessToken,
      body: { teamId: 'RCB' },
    });
    assert.equal(lateClaim.status, 200);
    assert.ok(lateClaim.json.participants.some((p) => p.team_id === 'RCB'));

    // Host disconnects and reconnects -> manual pause must NOT auto-resume
    hostWs.ws.close();
    const hostWsRe = connectWsClient(srv.wsBaseUrl, authHost.json.accessToken, roomId);
    const reSnap = await waitFor(
      () => hostWsRe.events.find((e) => e.type === 'room:snapshot'),
      4000
    );
    assert.equal(reSnap.data.auction.status, 'paused');

    // Host resumes -> emits auction:resumed
    const resumeRes = await srv.api(`/api/auctions/${roomId}/pause`, { method: 'POST', token: authHost.json.accessToken });
    assert.equal(resumeRes.status, 200);
    assert.equal(resumeRes.json.auction.status, 'active');
    await waitFor(
      () => guestWs.events.find((e) => e.type === 'auction:resumed' && e.data?.auction?.status === 'active'),
      4000
    );

    // 3. Advance to Lot 2 and settle with 0 bids -> UNSOLD preserved in results DB, omitted from messages feed
    await srv.api(`/api/auctions/${roomId}/settle`, {
      method: 'POST',
      token: authHost.json.accessToken,
      body: { action: 'settle' },
    });
    await srv.api(`/api/auctions/${roomId}/settle`, {
      method: 'POST',
      token: authHost.json.accessToken,
      body: { action: 'advance' },
    });
    const lot2Unsold = await srv.api(`/api/auctions/${roomId}/settle`, {
      method: 'POST',
      token: authHost.json.accessToken,
      body: { action: 'settle' },
    });
    assert.equal(lot2Unsold.status, 200);
    assert.equal(lot2Unsold.json.auction.live_state.status, 'unsold');
    assert.ok(lot2Unsold.json.results.some((r) => r.status === 'unsold'));
    assert.equal(
      lot2Unsold.json.messages.some((m) => m.type === 'unsold' || /\bUNSOLD\b/i.test(m.text || '')),
      false,
      'Live activity messages feed must omit UNSOLD entries while preserving auction_results'
    );

    hostWsRe.ws.close();
    guestWs.ws.close();
  } finally {
    await srv.stop();
  }
});

test('3-participant WS bid:place, rapid simultaneous bids, explicit WS auction:pause/resume idempotency, brief disconnect, and refresh recovery', async () => {
  let fakeNow = Date.now();
  const db = createMemDb();
  await runMigrations(db, { logger: createLogger({ silent: true }) });
  await seedDatabase(db, {
    config: loadServerConfig({
      NODE_ENV: 'test',
      JWT_ACCESS_SECRET: 'test_access_secret_key_for_verification_123456',
      JWT_REFRESH_SECRET: 'test_refresh_secret_key_for_verification_123456',
    }),
    logger: createLogger({ silent: true }),
  });

  const srv = await bootServer(db, () => fakeNow);

  try {
    const authA = await srv.api('/api/auth/guest', { method: 'POST', body: { displayName: 'HostA' } });
    const authB = await srv.api('/api/auth/guest', { method: 'POST', body: { displayName: 'BidderB' } });
    const authC = await srv.api('/api/auth/guest', { method: 'POST', body: { displayName: 'BidderC' } });

    const created = await srv.api('/api/auctions', {
      method: 'POST',
      token: authA.json.accessToken,
      body: { auctionType: 'mega', isPublic: true, teamId: 'MI', bidTimerSec: 12 },
    });
    assert.equal(created.status, 201);
    const roomId = created.json.auction.id;

    await srv.api(`/api/auctions/${roomId}/join`, {
      method: 'POST',
      token: authB.json.accessToken,
      body: { teamId: 'CSK' },
    });
    await srv.api(`/api/auctions/${roomId}/join`, {
      method: 'POST',
      token: authC.json.accessToken,
      body: { teamId: 'RCB' },
    });

    const wsA = connectWsClient(srv.wsBaseUrl, authA.json.accessToken, roomId);
    const wsB = connectWsClient(srv.wsBaseUrl, authB.json.accessToken, roomId);
    const wsC = connectWsClient(srv.wsBaseUrl, authC.json.accessToken, roomId);

    await waitFor(
      () =>
        wsA.events.some((e) => e.type === 'room:snapshot') &&
        wsB.events.some((e) => e.type === 'room:snapshot') &&
        wsC.events.some((e) => e.type === 'room:snapshot'),
      4000,
      'all 3 participants must receive room:snapshot'
    );

    const started = await srv.api(`/api/auctions/${roomId}/start`, {
      method: 'POST',
      token: authA.json.accessToken,
    });
    assert.equal(started.status, 200);
    await waitFor(
      () =>
        wsA.events.some((e) => e.type === 'auction:started') &&
        wsB.events.some((e) => e.type === 'auction:started') &&
        wsC.events.some((e) => e.type === 'auction:started'),
      4000
    );

    // 1. User B bids over WS -> all 3 receive partial:true bid:placed with identical state
    fakeNow += 500;
    wsB.ws.send(JSON.stringify({ type: 'bid:place', roomId, clientRequestId: 'tri_ws_1' }));
    const ackB1 = await waitFor(
      () => wsB.events.find((e) => e.type === 'bid:ack' && e.clientRequestId === 'tri_ws_1'),
      4000
    );
    assert.equal(ackB1.data.partial, true);
    assert.equal(ackB1.data.auction.live_state.highBidderTeamId, 'CSK');

    await waitFor(
      () =>
        wsA.events.some((e) => e.type === 'bid:placed' && e.data?.auction?.live_state?.bidSeq === 1) &&
        wsB.events.some((e) => e.type === 'bid:placed' && e.data?.auction?.live_state?.bidSeq === 1) &&
        wsC.events.some((e) => e.type === 'bid:placed' && e.data?.auction?.live_state?.bidSeq === 1),
      4000,
      'all 3 participants must synchronize bidSeq 1 via WS'
    );

    // 2. Rapid consecutive WS bids B -> C -> A + simultaneous race
    fakeNow += 300;
    wsC.ws.send(JSON.stringify({ type: 'bid:place', roomId, clientRequestId: 'tri_ws_2' }));
    await waitFor(
      () => wsC.events.find((e) => e.type === 'bid:ack' && e.clientRequestId === 'tri_ws_2'),
      4000
    );

    // Simultaneous bid attempt at identical target amount between HostA and BidderB -> strictly serialized, no corruption
    const currentSnap = await srv.api(`/api/auctions/${roomId}`, { token: authA.json.accessToken });
    const nextTarget = Number(currentSnap.json.auction.live_state.currentBid) + 0.25;
    const [raceA, raceB] = await Promise.all([
      srv.api(`/api/auctions/${roomId}/bid`, {
        method: 'POST',
        token: authA.json.accessToken,
        body: { amount: nextTarget, clientRequestId: 'race_a_3' },
      }),
      srv.api(`/api/auctions/${roomId}/bid`, {
        method: 'POST',
        token: authB.json.accessToken,
        body: { amount: nextTarget, clientRequestId: 'race_b_3' },
      }),
    ]);
    const statuses = [raceA.status, raceB.status].sort((x, y) => x - y);
    assert.deepEqual(statuses, [200, 400]);
    const rejectedRace = raceA.status === 400 ? raceA : raceB;
    assert.equal(rejectedRace.json.code, 'BID_TOO_LOW');

    await waitFor(
      () =>
        wsA.events.some((e) => e.type === 'bid:placed' && e.data?.auction?.live_state?.bidSeq === 3) &&
        wsB.events.some((e) => e.type === 'bid:placed' && e.data?.auction?.live_state?.bidSeq === 3) &&
        wsC.events.some((e) => e.type === 'bid:placed' && e.data?.auction?.live_state?.bidSeq === 3),
      4000,
      'all 3 clients must converge on bidSeq 3 after concurrent race'
    );

    // Brief single-participant disconnect while others stay online must NOT false-pause the active auction
    wsC.ws.close();
    await new Promise((r) => setTimeout(r, 80));
    const afterBriefDrop = await srv.api(`/api/auctions/${roomId}`, { token: authA.json.accessToken });
    assert.equal(afterBriefDrop.json.auction.status, 'active');
    const wsC2 = connectWsClient(srv.wsBaseUrl, authC.json.accessToken, roomId);
    await waitFor(() => wsC2.events.some((e) => e.type === 'room:snapshot'), 4000);

    // 3. Explicit WS pause (`action: 'pause'`) + duplicate pause idempotency (never accidentally resumes)
    fakeNow += 2000;
    wsA.ws.send(JSON.stringify({ type: 'auction:pause', roomId, action: 'pause', clientRequestId: 'ws_pause_1' }));
    const pauseAck = await waitFor(
      () => wsA.events.find((e) => e.type === 'pause:ack' && e.clientRequestId === 'ws_pause_1'),
      4000,
      'Host must receive pause:ack over WS'
    );
    assert.equal(pauseAck.data.partial, true);
    assert.equal(pauseAck.data.auction.status, 'paused');
    assert.equal(pauseAck.data.auction.live_state.status, 'paused');
    const savedRemaining = pauseAck.data.auction.live_state.pausedRemainingMs;
    assert.ok(savedRemaining >= 1000 && savedRemaining <= 12000);

    await waitFor(
      () =>
        wsB.events.some((e) => e.type === 'auction:paused' && e.data?.auction?.status === 'paused') &&
        wsC2.events.some((e) => e.type === 'auction:paused' && e.data?.auction?.status === 'paused'),
      4000,
      'all remaining participants must receive auction:paused'
    );

    // Duplicate explicit pause must stay paused cleanly (no toggle bug!)
    wsA.ws.send(JSON.stringify({ type: 'auction:pause', roomId, action: 'pause', clientRequestId: 'ws_pause_dup' }));
    const dupPauseAck = await waitFor(
      () => wsA.events.find((e) => e.type === 'pause:ack' && e.clientRequestId === 'ws_pause_dup'),
      4000
    );
    assert.equal(dupPauseAck.data.auction.status, 'paused');

    // Bids rejected while paused, and lot timer does not expire during paused interval
    const blockedBid = await srv.api(`/api/auctions/${roomId}/bid`, {
      method: 'POST',
      token: authB.json.accessToken,
      body: { clientRequestId: 'paused_bid_blocked' },
    });
    assert.equal(blockedBid.status, 409);
    assert.equal(blockedBid.json.code, 'AUCTION_PAUSED');

    fakeNow += 60000;
    await srv.auctionService.tickActiveAuctions();
    const stillPaused = await srv.api(`/api/auctions/${roomId}`, { token: authA.json.accessToken });
    assert.equal(stillPaused.json.auction.status, 'paused');

    // Explicit WS resume (`action: 'resume'`) + idempotency
    wsA.ws.send(JSON.stringify({ type: 'auction:pause', roomId, action: 'resume', clientRequestId: 'ws_resume_1' }));
    const resumeAck = await waitFor(
      () => wsA.events.find((e) => e.type === 'pause:ack' && e.clientRequestId === 'ws_resume_1'),
      4000,
      'Host must receive resume pause:ack over WS'
    );
    assert.equal(resumeAck.data.auction.status, 'active');
    assert.equal(resumeAck.data.auction.live_state.status, 'bidding');

    await waitFor(
      () =>
        wsB.events.some((e) => e.type === 'auction:resumed' && e.data?.auction?.status === 'active') &&
        wsC2.events.some((e) => e.type === 'auction:resumed' && e.data?.auction?.status === 'active'),
      4000,
      'all 3 participants must synchronize resumed state'
    );

    // Refresh recovery check returns full coherent PostgreSQL snapshot
    const refreshed = await srv.api(`/api/auctions/${roomId}`, { token: authC.json.accessToken });
    assert.equal(refreshed.status, 200);
    assert.equal(refreshed.json.auction.status, 'active');
    assert.equal(refreshed.json.auction.live_state.bidSeq, 3);
    assert.equal(refreshed.json.participants.length, 3);

    wsA.ws.close();
    wsB.ws.close();
    wsC2.ws.close();
  } finally {
    await srv.stop();
  }
});
