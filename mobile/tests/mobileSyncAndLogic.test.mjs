import test from 'node:test';
import assert from 'node:assert/strict';

import {
  IPL_PLAYERS,
  TEAMS,
  calculateCustomTeamState,
  localAuctionReducer,
  evaluateBotBid,
  buildAuctionServers,
  buildSoloPersistPayload,
  getNextBidAmount,
  SERVER_LOCAL,
} from '../../shared/index.js';

test('mobile offline solo initialization creates synchronized 10-team league using shared engine', () => {
  const state = localAuctionReducer(null, {
    type: 'INIT_AUCTION',
    roomId: 'SOLO-MBL1',
    humanUser: { uid: 'mob_user_1', displayName: 'Roopeswara Mobile', team: 'RCB' },
    auctionType: 'mega',
    settings: { bidTimer: 10 },
    bidTimer: 10,
  });

  assert.equal(state.id, 'SOLO-MBL1');
  assert.equal(state.roomTeams.length, 10);
  const humanTeam = state.roomTeams.find((t) => t.userId === 'mob_user_1');
  assert.equal(humanTeam.teamId, 'RCB');
  assert.equal(humanTeam.budgetRemaining, 120);
  assert.ok(state.playerOrder.length > 50);
  assert.ok(state.currentAuction.playerId);
});

test('mobile bidding & purse calculations enforce exact shared increments and caps across platforms', () => {
  let state = localAuctionReducer(null, {
    type: 'INIT_AUCTION',
    roomId: 'SOLO-MBL2',
    humanUser: { uid: 'mob_user_2', displayName: 'Vangimalla', team: 'MI' },
    auctionType: 'sprint11',
    settings: { bidTimer: 10 },
    bidTimer: 10,
  });

  const activePlayer = IPL_PLAYERS.find((p) => p.id === state.currentAuction.playerId);
  assert.ok(activePlayer);

  const nextBid = getNextBidAmount(activePlayer, 0);
  state = localAuctionReducer(state, {
    type: 'PLACE_BID',
    bidderId: 'mob_user_2',
    targetBid: nextBid,
    now: Date.now(),
  });

  assert.equal(state.currentAuction.highBidderId, 'mob_user_2');
  assert.equal(state.currentAuction.highBidderTeamId, 'MI');
  assert.equal(state.currentAuction.currentBid, nextBid);

  // Verify pause & resume transitions match reducer state
  state = localAuctionReducer(state, { type: 'PAUSE_AUCTION', now: Date.now() });
  assert.equal(state.currentAuction.status, 'paused');
  state = localAuctionReducer(state, { type: 'RESUME_AUCTION', now: Date.now() });
  assert.equal(state.currentAuction.status, 'bidding');

  state = localAuctionReducer(state, { type: 'END_AUCTION', now: Date.now() });
  assert.equal(state.status, 'completed');
  const payload = buildSoloPersistPayload(state);
  assert.equal(payload.auction.settings.server, SERVER_LOCAL);
  assert.equal(payload.auction.auction_type, 'sprint11');
});

test('mobile mini-2027 retention math matches web rules and bot engine respects budget limits', () => {
  const cskState = calculateCustomTeamState('CSK');
  assert.ok(cskState.retainedSquad.length > 0);
  assert.ok(cskState.remainingPurse > 0 && cskState.remainingPurse <= 130);

  const player = IPL_PLAYERS[0];
  const evalResult = evaluateBotBid({
    botTeam: {
      userId: 'bot_CSK',
      teamId: 'CSK',
      budgetRemaining: 20,
      squad: [],
    },
    player,
    currentBid: 24.75,
    highBidderId: 'mob_user_1',
    squadLimit: 25,
    overseasLimit: 8,
    initialBudget: 120,
  });
  assert.equal(evalResult, null);
});

test('mobile multi-server EXPO_PUBLIC config connects to same RTDB nodes as web', () => {
  const servers = buildAuctionServers({
    EXPO_PUBLIC_RTDB_1_URL: 'https://ipl-node1-default-rtdb.asia-southeast1.firebasedatabase.app',
    EXPO_PUBLIC_RTDB_2_URL: 'https://ipl-node2-default-rtdb.asia-southeast1.firebasedatabase.app',
    EXPO_PUBLIC_ENABLED_SERVERS: 'server-1,server-2',
  });
  assert.equal(servers.length, 2);
  assert.equal(servers[0].id, 'server-1');
  assert.equal(servers[1].id, 'server-2');
  assert.equal(TEAMS.length, 10);
});
