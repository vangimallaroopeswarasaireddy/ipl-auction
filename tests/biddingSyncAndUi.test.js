import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  extractSnapshotCursor,
  formatBidErrorMessage,
  shouldAcceptAuctionSnapshot,
} from '../src/lib/auctionDisplay.js';

function makeSnapshot({
  id = '2FJNN6',
  status = 'active',
  lotSeq = 1,
  stateSeq = 1,
  bidSeq = 0,
  lotStatus = 'bidding',
  currentBid = 0,
  playerId = 'p_120',
  highBidderId = null,
  highBidderTeamId = null,
  serverTime = 1_000_000,
} = {}) {
  return {
    serverTime,
    stateSeq,
    auction: {
      id,
      status,
      live_state: {
        lotSeq,
        stateSeq,
        bidSeq,
        status: lotStatus,
        playerId,
        currentBid,
        highBidderId,
        highBidderTeamId,
      },
    },
  };
}

test('monotonic snapshot guard blocks stale bid/lot/phase snapshots from overwriting newer state', () => {
  const initialSnap = makeSnapshot({
    lotSeq: 1,
    stateSeq: 1,
    bidSeq: 0,
    currentBid: 0,
    serverTime: 1000,
  });
  const firstCheck = shouldAcceptAuctionSnapshot(initialSnap, null);
  assert.equal(firstCheck.accept, true);

  // Bid 1 committed on server (serverTime even if close/same ms)
  const bid1Snap = makeSnapshot({
    lotSeq: 1,
    stateSeq: 2,
    bidSeq: 1,
    currentBid: 2.0,
    highBidderId: 'user-a',
    highBidderTeamId: 'CSK',
    serverTime: 1050,
  });
  const secondCheck = shouldAcceptAuctionSnapshot(bid1Snap, firstCheck.nextCursor);
  assert.equal(secondCheck.accept, true);

  // Stale HTTP response from earlier read arrives later with a higher clock stamp -> MUST REJECT!
  const staleHttp = makeSnapshot({
    lotSeq: 1,
    stateSeq: 1,
    bidSeq: 0,
    currentBid: 0,
    highBidderId: null,
    highBidderTeamId: null,
    serverTime: 1200,
  });
  const staleCheck = shouldAcceptAuctionSnapshot(staleHttp, secondCheck.nextCursor);
  assert.equal(staleCheck.accept, false);
  assert.equal(staleCheck.reason, 'stale_state_seq');

  // Even without stateSeq (legacy frame), lower bidSeq is blocked
  const legacyCursor = extractSnapshotCursor(
    makeSnapshot({ lotSeq: 1, stateSeq: 0, bidSeq: 2, currentBid: 2.2, serverTime: 2000 })
  );
  const legacyStale = shouldAcceptAuctionSnapshot(
    makeSnapshot({ lotSeq: 1, stateSeq: 0, bidSeq: 1, currentBid: 2.0, serverTime: 2500 }),
    legacyCursor
  );
  assert.equal(legacyStale.accept, false);
  assert.equal(legacyStale.reason, 'stale_bid_seq');
});

test('monotonic snapshot guard allows next lot (bidSeq resets to 0) and rejects old lots', () => {
  const lot1Sold = shouldAcceptAuctionSnapshot(
    makeSnapshot({
      lotSeq: 1,
      stateSeq: 5,
      bidSeq: 4,
      lotStatus: 'sold',
      currentBid: 3.5,
      serverTime: 5000,
    }),
    null
  ).nextCursor;

  // Regressing back to bidding within lot 1 must be rejected
  const staleLot1Bidding = shouldAcceptAuctionSnapshot(
    makeSnapshot({
      lotSeq: 1,
      stateSeq: 4,
      bidSeq: 4,
      lotStatus: 'bidding',
      currentBid: 3.5,
      serverTime: 5200,
    }),
    lot1Sold
  );
  assert.equal(staleLot1Bidding.accept, false);

  // Advancing to Lot 2 with bidSeq=0 must be ACCEPTED
  const lot2Start = shouldAcceptAuctionSnapshot(
    makeSnapshot({
      lotSeq: 2,
      stateSeq: 6,
      bidSeq: 0,
      lotStatus: 'bidding',
      currentBid: 0,
      serverTime: 7500,
    }),
    lot1Sold
  );
  assert.equal(lot2Start.accept, true);
  assert.equal(lot2Start.reason, 'next_lot');

  // Old Lot 1 frame arriving late must be REJECTED
  const lateLot1 = shouldAcceptAuctionSnapshot(
    makeSnapshot({ lotSeq: 1, stateSeq: 5, bidSeq: 4, lotStatus: 'sold', serverTime: 9000 }),
    lot2Start.nextCursor
  );
  assert.equal(lateLot1.accept, false);
  assert.equal(lateLot1.reason, 'stale_lot');
});

test('formatBidErrorMessage translates backend and network error codes cleanly', () => {
  assert.equal(
    formatBidErrorMessage({ code: 'OUTBID_BY_HIGHER_BID' }),
    'Another team has already placed a higher bid.'
  );
  assert.equal(
    formatBidErrorMessage({ code: 'INSUFFICIENT_PURSE' }),
    'Insufficient remaining purse.'
  );
  assert.equal(formatBidErrorMessage({ code: 'SQUAD_FULL' }), 'Squad limit reached.');
  assert.equal(formatBidErrorMessage({ code: 'AUCTION_PAUSED' }), 'Auction is paused.');
  assert.equal(formatBidErrorMessage({ code: 'AUCTION_ENDED' }), 'Auction has ended.');
  assert.equal(formatBidErrorMessage({ code: 'NO_FRANCHISE' }), 'You are not authorized to bid.');
  assert.equal(
    formatBidErrorMessage({ code: 'NETWORK_ERROR', isNetwork: true }),
    'Connection lost. Reconnecting...'
  );
  assert.equal(
    formatBidErrorMessage({ code: 'REQUEST_TIMEOUT', isTimeout: true, status: 408 }),
    'Bid request timed out.'
  );
});

test('AuctionRoom and Lobby enforce timeouts, paused redirects, error recovery, and UNSOLD live-feed omission', () => {
  const modalSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/HowAuctionWorksModal.jsx'),
    'utf8'
  );
  const roomSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/AuctionRoom.jsx'),
    'utf8'
  );
  const lobbySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/Lobby.jsx'),
    'utf8'
  );
  const clientSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/lib/backendClient.js'),
    'utf8'
  );

  // Verify HowAuctionWorksModal has all 8 sections and 7 required FAQs
  assert.match(modalSrc, /Overview/);
  assert.match(modalSrc, /Step-by-Step Auction Flow/);
  assert.match(modalSrc, /Bidding Rules/);
  assert.match(modalSrc, /Purse \/ Budget Rules/);
  assert.match(modalSrc, /Squad & Overseas Player Rules/);
  assert.match(modalSrc, /Countdown & Simultaneous Bid Handling/);
  assert.match(modalSrc, /Disconnection, Reconnection & Room Lifecycle Rules/);
  assert.match(modalSrc, /Sold & Unsold Players/);
  assert.match(modalSrc, /What happens when two teams bid at the same time\?/);
  assert.match(modalSrc, /Why did the timer reset\?/);
  assert.match(modalSrc, /Why can't I place a bid\?/);
  assert.match(modalSrc, /What happens if I lose internet connection\?/);
  assert.match(modalSrc, /What happens when a player goes unsold\?/);
  assert.match(modalSrc, /Why can't the leading bidder bid again on the same player\?/);
  assert.match(modalSrc, /How is a room closed automatically\?/);

  // Verify AuctionRoom removes broken unconfirmed optimistic state & generic button text
  assert.equal(roomSrc.includes('setOptimisticState'), false);
  // Verify ONLY SELL NOW and UNSOLD buttons/handlers were removed while Pause/Resume, Place Bid & Next/Pass remain
  assert.equal(roomSrc.includes('SELL NOW'), false);
  assert.equal(roomSrc.includes('handleHostConfirmHammer'), false);
  assert.equal(roomSrc.includes('isSettlingLot'), false);
  assert.match(roomSrc, /PLACE BID/);
  assert.match(roomSrc, /pauseAuction/);
  assert.match(roomSrc, /resumeAuction/);
  assert.match(roomSrc, /settleCurrentLot/);
  assert.match(roomSrc, /votePassLot/);
  assert.match(roomSrc, /HOW AUCTION WORKS/);
  assert.match(roomSrc, /YOU HOLD HIGHEST BID/i);
  assert.match(roomSrc, /NO BIDS/);
  assert.match(roomSrc, /Bid placed successfully!/);
  // Verify paused routing, live-activity UNSOLD exclusion, partial snapshot merge, WS pause ACK, and HTTP timeout guards
  assert.match(lobbySrc, /currentAuction\?\.status === 'paused'/);
  assert.match(roomSrc, /roomError && \(!currentAuction \|\| currentAuction\.id !== id\)/);
  assert.match(roomSrc, /m\.type !== 'unsold'/);
  assert.match(clientSrc, /AbortController/);
  assert.match(clientSrc, /pause:ack/);

  const auctionCtxSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/contexts/AuctionContext.jsx'),
    'utf8'
  );
  assert.match(auctionCtxSrc, /mergePartialAuctionState/);
  assert.match(auctionCtxSrc, /auction:pause/);
  assert.match(auctionCtxSrc, /useMemo/);
  assert.match(auctionCtxSrc, /activeWsSessionRef/);
  assert.match(auctionCtxSrc, /verifiedRoomSeedRef/);
  assert.match(auctionCtxSrc, /localSoloStore/);

  const landingSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/LandingPage.jsx'),
    'utf8'
  );
  assert.equal(/from ["']\.\.\/data\/players["']/.test(landingSrc), false);
  assert.equal(/from ["']\.\.\/data\/retentions["']/.test(landingSrc), false);
  assert.match(landingSrc, /lazy\(\(\) => import\(["']\.\.\/components\/community\/CommunitySection["']\)\)/);

  const authCtxSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/contexts/AuthContext.jsx'),
    'utf8'
  );
  assert.match(authCtxSrc, /useMemo/);

  const cfHeaders = fs.readFileSync(
    path.resolve(process.cwd(), 'public/_headers'),
    'utf8'
  );
  assert.match(cfHeaders, /\/assets\/\*/);
  assert.match(cfHeaders, /immutable/);
  assert.match(cfHeaders, /no-store/);
});
