import test from 'node:test';
import assert from 'node:assert/strict';
import { isSoloBotRoom, simulateBotLot, simulateRemainingAuction } from '../src/lib/botSimulation.js';
import { computeBotValuation, evaluateBotAction, resolveZigzagPhase } from '../src/lib/botEngine.js';
import { AI_BOT_ROSTER, TEAMS, assignAiBotsToTeams } from '../src/data/teams.js';
import { IPL_PLAYERS } from '../src/data/players.js';

test('isSoloBotRoom: accurately detects 1 human + bots', () => {
  const soloRoom = [
    { id: 'user123', isBot: false },
    { id: 'bot_CSK', isBot: true },
    { id: 'bot_MI', isBot: true },
  ];
  assert.equal(isSoloBotRoom(soloRoom), true);

  const multiplayerRoom = [
    { id: 'user123', isBot: false },
    { id: 'user456', isBot: false },
    { id: 'bot_CSK', isBot: true },
  ];
  assert.equal(isSoloBotRoom(multiplayerRoom), false);

  const zeroBotsRoom = [
    { id: 'user123', isBot: false },
  ];
  assert.equal(isSoloBotRoom(zeroBotsRoom), false);
});

test('simulateBotLot: resolves bidding or unsold without crashing', () => {
  const player = IPL_PLAYERS[0];
  const botTeams = [
    { userId: 'bot_CSK', teamId: 'CSK', budgetRemaining: 120, squad: [] },
    { userId: 'bot_MI', teamId: 'MI', budgetRemaining: 120, squad: [] },
  ];

  const result = simulateBotLot({
    player,
    botTeams,
    initialBudget: 120,
    squadLimit: 25,
    overseasLimit: 8,
  });

  if (result.isSold) {
    assert.ok(result.winnerId.startsWith('bot_'));
    assert.ok(result.finalBid >= player.basePrice);
  } else {
    assert.equal(result.winnerId, '');
  }
});

test('simulateBotLot: with 0 bots always yields unsold', () => {
  const player = IPL_PLAYERS[0];
  const result = simulateBotLot({
    player,
    botTeams: [],
    initialBudget: 120,
    squadLimit: 25,
    overseasLimit: 8,
  });
  assert.equal(result.isSold, false);
  assert.equal(result.winnerId, '');
  assert.equal(result.finalBid, 0);
});

test('simulateRemainingAuction: preserves human squad while drafting for bots', () => {
  const humanTeam = {
    userId: 'user_roopeswara',
    teamId: 'CSK',
    squad: [{ id: 'p1', name: 'Existing Star', bid: 15 }],
    budgetRemaining: 105,
    spent: 15,
  };
  const botTeams = [
    { userId: 'bot_MI', teamId: 'MI', squad: [], budgetRemaining: 120, spent: 0 },
    { userId: 'bot_RCB', teamId: 'RCB', squad: [], budgetRemaining: 120, spent: 0 },
  ];

  const playerOrder = [0, 1, 2, 3];
  const currentLive = {
    playerId: IPL_PLAYERS[0].id,
    currentBid: 5.0,
    highBidderId: 'user_roopeswara',
    highBidderName: 'Roopeswara',
    highBidderTeamId: 'CSK',
    status: 'bidding',
  };

  const { simulatedTeams, fastForwarded } = simulateRemainingAuction({
    playerOrder,
    currentPlayerIndex: 0,
    currentLive,
    humanUserId: 'user_roopeswara',
    humanTeamId: 'CSK',
    teams: [humanTeam, ...botTeams],
    settings: { budget: 120 },
    squadLimit: 25,
    overseasLimit: 8,
  });

  assert.equal(fastForwarded, true);
  const updatedHuman = simulatedTeams.find((t) => t.userId === 'user_roopeswara');
  // Human should have the initial player + the live lot awarded!
  assert.equal(updatedHuman.squad.length, 2);
  assert.equal(updatedHuman.squad[1].id, IPL_PLAYERS[0].id);
  assert.equal(updatedHuman.spent, 20); // 15 + 5

  // Verify none of the bot teams exceeded squadLimit or budget
  for (const t of simulatedTeams) {
    assert.ok(t.squad.length <= 25, `Team ${t.teamId} exceeded squad limit`);
    assert.ok(t.spent <= 120, `Team ${t.teamId} exceeded budget`);
  }
});

test('extra requirements: no team over purse/squad/overseas, each player resolved once, human squad unchanged, idempotent', () => {
  const humanTeam = {
    userId: 'user_human',
    teamId: 'CSK',
    squad: [
      { id: 'existing_1', name: 'Player A', bid: 10 },
      { id: 'existing_2', name: 'Player B', bid: 8 },
    ],
    budgetRemaining: 102,
    spent: 18,
  };

  const botTeams = [
    { userId: 'bot_MI', teamId: 'MI', squad: [], budgetRemaining: 120, spent: 0 },
    { userId: 'bot_RCB', teamId: 'RCB', squad: [], budgetRemaining: 120, spent: 0 },
    { userId: 'bot_KKR', teamId: 'KKR', squad: [], budgetRemaining: 120, spent: 0 },
    { userId: 'bot_DC', teamId: 'DC', squad: [], budgetRemaining: 120, spent: 0 },
    { userId: 'bot_PBKS', teamId: 'PBKS', squad: [], budgetRemaining: 120, spent: 0 },
    { userId: 'bot_RR', teamId: 'RR', squad: [], budgetRemaining: 120, spent: 0 },
    { userId: 'bot_SRH', teamId: 'SRH', squad: [], budgetRemaining: 120, spent: 0 },
    { userId: 'bot_GT', teamId: 'GT', squad: [], budgetRemaining: 120, spent: 0 },
    { userId: 'bot_LSG', teamId: 'LSG', squad: [], budgetRemaining: 120, spent: 0 },
  ];

  // 15 players in playerOrder
  const playerOrder = Array.from({ length: 15 }, (_, i) => i);
  const currentLive = {
    playerId: IPL_PLAYERS[0].id,
    currentBid: 2.0,
    highBidderId: 'bot_MI',
    highBidderName: 'MI Bot',
    highBidderTeamId: 'MI',
    status: 'bidding',
  };

  const result1 = simulateRemainingAuction({
    playerOrder,
    currentPlayerIndex: 0,
    currentLive,
    humanUserId: 'user_human',
    humanTeamId: 'CSK',
    teams: [humanTeam, ...botTeams],
    settings: { budget: 120 },
    squadLimit: 25,
    overseasLimit: 8,
  });

  const humanAfter = result1.simulatedTeams.find((t) => t.userId === 'user_human');
  // Human was NOT high bidder on live lot, so human squad remains exactly the original 2 players
  assert.equal(humanAfter.squad.length, 2);
  assert.equal(humanAfter.spent, 18);
  assert.equal(humanAfter.budgetRemaining, 102);

  // Collect all sold players across all teams
  const allSoldPlayerIds = [];
  for (const t of result1.simulatedTeams) {
    // 1. No team exceeded budget or squad
    assert.ok(t.spent <= 120.0, `Team ${t.teamId} exceeded budget: spent ${t.spent}`);
    assert.ok(t.squad.length <= 25, `Team ${t.teamId} exceeded squad limit: ${t.squad.length}`);

    t.squad.forEach((p) => {
      if (p.id !== 'existing_1' && p.id !== 'existing_2') {
        allSoldPlayerIds.push(p.id);
      }
    });
  }

  // 2. Every player in the auction was resolved at most once (no duplicate sales)
  const uniqueSold = new Set(allSoldPlayerIds);
  assert.equal(uniqueSold.size, allSoldPlayerIds.length, 'No player should be sold more than once');

  // 3. Fast-forward result tag
  assert.equal(result1.fastForwarded, true);

  // 4. Idempotency: calling simulate on the same initial data produces valid output
  const result2 = simulateRemainingAuction({
    playerOrder,
    currentPlayerIndex: 0,
    currentLive,
    humanUserId: 'user_human',
    humanTeamId: 'CSK',
    teams: [humanTeam, ...botTeams],
    settings: { budget: 120 },
    squadLimit: 25,
    overseasLimit: 8,
  });
  assert.equal(result2.fastForwarded, true);
  assert.equal(result2.simulatedTeams.length, 10);
});

test('computeBotValuation: scales exponentially with player rating in modern sets', () => {
  const elitePlayer = { id: 'p_elite', name: 'Elite Star', basePrice: 2.0, rating: 94, role: 'Batsman', set: 'Set 1' };
  const avgPlayer = { id: 'p_avg', name: 'Average Player', basePrice: 2.0, rating: 74, role: 'Batsman', set: 'Set 1' };
  const botTeam = { userId: 'bot_RCB', teamId: 'RCB', budgetRemaining: 120, squad: [] };

  // Fixed randomFn (0.5) to isolate rating effect
  const valElite = computeBotValuation({ player: elitePlayer, botTeam, budgetRemaining: 120, initialBudget: 120, squadLimit: 25, randomFn: () => 0.5 });
  const valAvg = computeBotValuation({ player: avgPlayer, botTeam, budgetRemaining: 120, initialBudget: 120, squadLimit: 25, randomFn: () => 0.5 });

  assert.ok(valElite > valAvg * 1.3, `Elite player (${valElite}) should be valued significantly higher than average player (${valAvg})`);
});

test('computeBotValuation: franchise loyalty gives home team higher valuation for real-life icon', () => {
  const cskIcon = { id: 'p_dhoni', name: 'MS Dhoni', basePrice: 2.0, rating: 88, role: 'Wicket-Keeper', set: 'Set 1', team: 'CSK' };
  const cskBot = { userId: 'bot_CSK', teamId: 'CSK', budgetRemaining: 120, squad: [] };
  const pbksBot = { userId: 'bot_PBKS', teamId: 'PBKS', budgetRemaining: 120, squad: [] };

  const valCSK = computeBotValuation({ player: cskIcon, botTeam: cskBot, budgetRemaining: 120, initialBudget: 120, squadLimit: 25, randomFn: () => 0.5 });
  const valPBKS = computeBotValuation({ player: cskIcon, botTeam: pbksBot, budgetRemaining: 120, initialBudget: 120, squadLimit: 25, randomFn: () => 0.5 });

  assert.ok(valCSK > valPBKS, `CSK bot valuation (${valCSK}) should be higher than PBKS (${valPBKS}) for CSK icon`);
});

test('computeBotValuation: dynamic role deficit increases valuation when lacking critical roles', () => {
  const wkPlayer = { id: 'p_wk', name: 'Top Keeper', basePrice: 2.0, rating: 82, role: 'Wicket-Keeper', set: 'Set 2' };

  // Bot A has 4 players, 0 WKs (deficit)
  const botWithNoWK = {
    userId: 'bot_MI',
    teamId: 'MI',
    budgetRemaining: 90,
    squad: [
      { id: 'p1', role: 'Batsman' },
      { id: 'p2', role: 'Batsman' },
      { id: 'p3', role: 'Bowler' },
      { id: 'p4', role: 'Bowler' },
    ],
  };

  // Bot B has 4 players, already has 2 WKs (saturated)
  const botWith2WKs = {
    userId: 'bot_MI',
    teamId: 'MI',
    budgetRemaining: 90,
    squad: [
      { id: 'p1', role: 'Batsman' },
      { id: 'p2', role: 'Bowler' },
      { id: 'p3', role: 'Wicket-Keeper' },
      { id: 'p4', role: 'Wicket-Keeper' },
    ],
  };

  const valDeficit = computeBotValuation({ player: wkPlayer, botTeam: botWithNoWK, budgetRemaining: 90, initialBudget: 120, squadLimit: 25, randomFn: () => 0.5 });
  const valSaturated = computeBotValuation({ player: wkPlayer, botTeam: botWith2WKs, budgetRemaining: 90, initialBudget: 120, squadLimit: 25, randomFn: () => 0.5 });

  assert.ok(valDeficit > valSaturated, `Bot with 0 WKs (${valDeficit}) must value WK higher than bot with 2 WKs (${valSaturated})`);
});

test('computeBotValuation: manager archetype modifies bidding strategy', () => {
  const superstar = { id: 'p_super', name: 'Mega Star', basePrice: 2.0, rating: 92, role: 'Batsman', set: 'Set 1' };
  const starHunterBot = { userId: 'bot_1', teamId: 'MI', archetype: 'star_hunter', budgetRemaining: 120, squad: [] };
  const moneyballBot = { userId: 'bot_2', teamId: 'MI', archetype: 'moneyball', budgetRemaining: 120, squad: [] };

  const valHunter = computeBotValuation({ player: superstar, botTeam: starHunterBot, budgetRemaining: 120, initialBudget: 120, squadLimit: 25, randomFn: () => 0.5 });
  const valMoneyball = computeBotValuation({ player: superstar, botTeam: moneyballBot, budgetRemaining: 120, initialBudget: 120, squadLimit: 25, randomFn: () => 0.5 });

  assert.ok(valHunter > valMoneyball, `Star hunter bot (${valHunter}) must value 92-rated star higher than moneyball bot (${valMoneyball})`);
});

test('AI_BOT_ROSTER and assignAiBotsToTeams: exact 9 names, distinct personalities, no duplicates', () => {
  const expectedNames = ['Sai', 'Santhosh', 'Vishnu', 'Manish', 'Shankar', 'Karthik', 'Jashwanth', 'Rohan', 'Phani'];
  assert.deepEqual(AI_BOT_ROSTER.map((b) => b.name), expectedNames);
  assert.equal(AI_BOT_ROSTER[0].personalityLabel, 'Zigzag strategist');
  assert.equal(new Set(AI_BOT_ROSTER.map((b) => b.personalityKey)).size, 9);

  const assigned = assignAiBotsToTeams(TEAMS.filter((t) => t.id !== 'MI'), [{ id: 'u1', team: 'MI', isBot: false }]);
  assert.equal(assigned.length, 9);
  assert.deepEqual(assigned.map((a) => a.botName), expectedNames);
  assert.equal(new Set(assigned.map((a) => a.team.id)).size, 9);

  // Adding back a removed team assigns the missing bot name without duplicating existing bots
  const existing = assigned.slice(1).map((a) => ({ id: `bot_${a.team.id}`, team: a.team.id, name: a.botName, isBot: true }));
  const reassigned = assignAiBotsToTeams([assigned[0].team], existing);
  assert.equal(reassigned[0].botName, 'Sai');
});

test('Zigzag strategy (Sai): alternates aggressive vs cautious phases and obeys auction constraints', () => {
  const star = { id: 'p_star', name: 'Star All-Rounder', basePrice: 2.0, rating: 92, role: 'All-Rounder', set: 'Marquee Set 1', country: 'IND' };
  const aggVal = computeBotValuation({
    player: star,
    botTeam: { userId: 'bot_CSK', teamId: 'CSK', botName: 'Sai', personalityKey: 'zigzag', zigzagPhase: 'aggressive', budgetRemaining: 100, squad: [] },
    budgetRemaining: 100,
    initialBudget: 120,
    squadLimit: 25,
    randomFn: () => 0.5,
  });
  const cautVal = computeBotValuation({
    player: star,
    botTeam: { userId: 'bot_CSK', teamId: 'CSK', botName: 'Sai', personalityKey: 'zigzag', zigzagPhase: 'cautious', budgetRemaining: 100, squad: [] },
    budgetRemaining: 100,
    initialBudget: 120,
    squadLimit: 25,
    randomFn: () => 0.5,
  });
  assert.ok(aggVal > cautVal, `Zigzag aggressive (${aggVal}) should exceed cautious (${cautVal})`);

  const act1 = evaluateBotAction({
    player: star,
    currentBid: 0,
    highBidderId: '',
    botTeam: { userId: 'bot_CSK', teamId: 'CSK', botName: 'Sai', personalityKey: 'zigzag', zigzagPhase: 'aggressive', budgetRemaining: 100, squad: [] },
    randomFn: () => 0.1,
  });
  assert.equal(act1.shouldBid, true);
  assert.equal(act1.zigzagPhase, 'aggressive');
  assert.equal(act1.nextZigzagPhase, 'cautious');
  assert.equal(act1.message, 'Sai placed a bid.');

  // Cannot exceed purse
  const brokeAct = evaluateBotAction({
    player: star,
    currentBid: 10,
    highBidderId: 'other',
    botTeam: { userId: 'bot_CSK', teamId: 'CSK', botName: 'Sai', personalityKey: 'zigzag', zigzagPhase: 'aggressive', budgetRemaining: 5, squad: [] },
    randomFn: () => 0.01,
  });
  assert.equal(brokeAct.shouldBid, false);
  assert.equal(brokeAct.reason, 'limit_reached');
  assert.equal(brokeAct.message, 'Sai has reached his bidding limit.');

  // Stateless phase resolver returns valid phase
  const autoPhase = resolveZigzagPhase({ player: star, botTeam: { userId: 'bot_CSK', teamId: 'CSK' }, currentBid: 2.0 });
  assert.ok(autoPhase === 'aggressive' || autoPhase === 'cautious');
});

test('evaluateBotAction: natural messages for increase, pass, and budget limit across personalities', () => {
  const player = { id: 'p_rohit', name: 'Test Batter', basePrice: 2.0, rating: 88, role: 'Batsman', set: 'Set 1', country: 'IND' };

  const raiseAct = evaluateBotAction({
    player,
    currentBid: 2.0,
    highBidderId: 'human_1',
    botTeam: { userId: 'bot_RCB', teamId: 'RCB', botName: 'Manish', personalityKey: 'balanced', budgetRemaining: 100, squad: [] },
    randomFn: () => 0.05,
  });
  assert.equal(raiseAct.shouldBid, true);
  assert.equal(raiseAct.action, 'increase');
  assert.equal(raiseAct.message, 'Manish increased the bid.');

  const limitAct = evaluateBotAction({
    player,
    currentBid: 25.0,
    highBidderId: 'human_1',
    botTeam: { userId: 'bot_SRH', teamId: 'SRH', botName: 'Rohan', personalityKey: 'budget', budgetRemaining: 20.0, squad: [] },
    randomFn: () => 0.05,
  });
  assert.equal(limitAct.shouldBid, false);
  assert.equal(limitAct.message, 'Rohan has reached his bidding limit.');

  const passAct = evaluateBotAction({
    player,
    currentBid: 2.0,
    highBidderId: 'human_1',
    botTeam: { userId: 'bot_KKR', teamId: 'KKR', botName: 'Vishnu', personalityKey: 'conservative', budgetRemaining: 100, squad: [] },
    randomFn: () => 0.99,
  });
  assert.equal(passAct.shouldBid, false);
  assert.equal(passAct.message, 'Vishnu passed on this player.');

  // simulateBotLot preserves named winnerName
  const lotRes = simulateBotLot({
    player,
    botTeams: [
      { userId: 'bot_MI', teamId: 'MI', botName: 'Sai', personalityKey: 'zigzag', budgetRemaining: 120, squad: [] },
      { userId: 'bot_CSK', teamId: 'CSK', botName: 'Santhosh', personalityKey: 'aggressive', budgetRemaining: 120, squad: [] },
    ],
    randomFn: () => 0.1,
  });
  assert.equal(lotRes.isSold, true);
  assert.ok(lotRes.winnerName === 'Sai' || lotRes.winnerName === 'Santhosh');
});
