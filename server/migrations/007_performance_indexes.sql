-- Performance indexes verified via Neon EXPLAIN ANALYZE on bids history & live signings feed
CREATE INDEX IF NOT EXISTS idx_bids_auction_recent
  ON bids (auction_id, lot_index DESC, bid_seq DESC);

CREATE INDEX IF NOT EXISTS idx_results_sold_feed
  ON auction_results (status, finalized_at DESC);
