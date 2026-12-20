-- 009_preserve_auctions_on_host_delete.sql
-- Prevents deleting a host user account from cascade-deleting auction rooms,
-- bids, squads, and results belonging to other participants.

ALTER TABLE auctions
  ALTER COLUMN host_user_id DROP NOT NULL;

-- Real PostgreSQL names the inline FK auctions_host_user_id_fkey;
-- pg-mem names it auctions_host_user_id_fk.
ALTER TABLE auctions
  DROP CONSTRAINT IF EXISTS auctions_host_user_id_fkey;

ALTER TABLE auctions
  DROP CONSTRAINT IF EXISTS auctions_host_user_id_fk;

ALTER TABLE auctions
  ADD CONSTRAINT auctions_host_user_id_fkey
  FOREIGN KEY (host_user_id) REFERENCES users(id) ON DELETE SET NULL;
