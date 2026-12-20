import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AI_BOT_ROSTER,
  IPL_PLAYERS,
  TEAMS,
  assignAiBotsToTeams,
  calculateCustomTeamState,
  localAuctionReducer,
  evaluateBotAction,
  evaluateBotBid,
  buildAuctionServers,
  buildSoloPersistPayload,
  getNextBidAmount,
  normalizeRoomCode,
  shouldAcceptAuctionSnapshot,
  formatBidErrorMessage,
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

test('mobile named AI bots: exact 9 names, Zigzag oscillation, waiting lobby start, PASS_LOT, and recentBids', () => {
  const expectedNames = ['Sai', 'Santhosh', 'Vishnu', 'Manish', 'Shankar', 'Karthik', 'Jashwanth', 'Rohan', 'Phani'];
  assert.deepEqual(AI_BOT_ROSTER.map((b) => b.name), expectedNames);

  const assigned = assignAiBotsToTeams(TEAMS.filter((t) => t.id !== 'SRH'), [{ id: 'u1', team: 'SRH', isBot: false }]);
  assert.deepEqual(assigned.map((a) => a.botName), expectedNames);
  assert.equal(new Set(assigned.map((a) => a.team.id)).size, 9);

  let state = localAuctionReducer(null, {
    type: 'INIT_AUCTION',
    roomId: 'SOLO-MBL-AI',
    humanUser: { uid: 'mob_ai_user', displayName: 'Sai Mobile', team: 'SRH' },
    auctionType: 'mega',
    initialStatus: 'waiting',
    seed: 123,
    now: 1000,
    bidTimer: 10,
  });

  assert.equal(state.status, 'waiting');
  assert.deepEqual(state.players.filter((p) => p.isBot).map((p) => p.name), expectedNames);

  state = localAuctionReducer(state, { type: 'START_AUCTION', now: 2000 });
  assert.equal(state.status, 'active');

  state = localAuctionReducer(state, {
    type: 'PLACE_BID',
    bidderId: 'mob_ai_user',
    now: 2500,
  });
  assert.equal(state.currentAuction.highBidderId, 'mob_ai_user');
  assert.equal(state.recentBids.length, 1);

  const star = IPL_PLAYERS.find((p) => p.rating >= 90) || IPL_PLAYERS[0];
  const zz = evaluateBotAction({
    player: star,
    currentBid: 0,
    highBidderId: '',
    botTeam: { userId: 'bot_MI', teamId: 'MI', botName: 'Sai', personalityKey: 'zigzag', zigzagPhase: 'aggressive', budgetRemaining: 100, squad: [] },
    randomFn: () => 0.1,
  });
  assert.equal(zz.shouldBid, true);
  assert.equal(zz.nextZigzagPhase, 'cautious');
  assert.equal(zz.message, 'Sai placed a bid.');

  const prePass = state.currentAuction.playerId;
  state = localAuctionReducer(state, { type: 'PASS_LOT', now: 4000 });
  assert.equal(state.currentAuction.playerId, prePass);
  assert.ok(state.currentAuction.status === 'sold' || state.currentAuction.status === 'unsold');
});

test('mobile snapshot ordering, room code normalization, and bid error formatting match backend contract', () => {
  assert.equal(normalizeRoomCode('  ab12cd '), 'AB12CD');
  const first = shouldAcceptAuctionSnapshot({ auction: { id: 'R1', status: 'active', live_state: { lotSeq: 1, stateSeq: 5, bidSeq: 3 } } }, null);
  assert.equal(first.accept, true);
  const staleLot = shouldAcceptAuctionSnapshot({ auction: { id: 'R1', status: 'active', live_state: { lotSeq: 0, stateSeq: 9, bidSeq: 9 } } }, first.nextCursor);
  assert.equal(staleLot.accept, false);
  assert.equal(staleLot.reason, 'stale_lot');
  const stale = shouldAcceptAuctionSnapshot({ auction: { id: 'R1', status: 'active', live_state: { lotSeq: 1, stateSeq: 4, bidSeq: 2 } } }, first.nextCursor);
  assert.equal(stale.accept, false);
  assert.equal(stale.reason, 'stale_state_seq');
  const newer = shouldAcceptAuctionSnapshot({ auction: { id: 'R1', status: 'active', live_state: { lotSeq: 1, stateSeq: 6, bidSeq: 4 } } }, first.nextCursor);
  assert.equal(newer.accept, true);
  assert.equal(newer.reason, 'next_state_seq');
  assert.match(formatBidErrorMessage({ code: 'REQUEST_TIMEOUT', isTimeout: true }), /timed out/i);
});
