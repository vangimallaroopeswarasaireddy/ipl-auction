-- 005_room_lifecycle_and_presence.sql
-- Adds durable PostgreSQL room lifecycle timestamps, creator auto-close tracking,
-- expanded room statuses ('expired', 'offline'), participant presence states,
-- and multi-tab / multi-instance WebSocket connection leases.

ALTER TABLE auctions
  DROP CONSTRAINT IF EXISTS auctions_status_check;

ALTER TABLE auctions
  DROP CONSTRAINT IF EXISTS auctions_constraint_1;

ALTER TABLE auctions
  ADD CONSTRAINT auctions_status_check
  CHECK (status IN ('waiting', 'active', 'paused', 'completed', 'cancelled', 'expired', 'offline'));

ALTER TABLE auctions
  ADD COLUMN IF NOT EXISTS created_by_user_id TEXT,
  ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS expired_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS host_offline_since TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS host_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS paused_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS pause_reason TEXT;

UPDATE auctions
SET created_by_user_id = COALESCE(created_by_user_id, host_user_id),
    last_activity_at = COALESCE(started_at, created_at, NOW())
WHERE created_by_user_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_auctions_lifecycle_expiry
  ON auctions (status, expires_at, host_expires_at);

ALTER TABLE auction_participants
  ALTER COLUMN is_online SET DEFAULT FALSE;

ALTER TABLE auction_participants
  ADD COLUMN IF NOT EXISTS presence_status TEXT NOT NULL DEFAULT 'offline',
  ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reconnect_deadline_at TIMESTAMPTZ;

ALTER TABLE auction_participants
  DROP CONSTRAINT IF EXISTS auction_participants_presence_status_check;

ALTER TABLE auction_participants
  ADD CONSTRAINT auction_participants_presence_status_check
  CHECK (presence_status IN ('online', 'reconnecting', 'offline'));

UPDATE auction_participants
SET is_online = FALSE,
    presence_status = 'offline'
WHERE is_bot = FALSE
  AND presence_status = 'offline'
  AND is_online = TRUE;

CREATE TABLE IF NOT EXISTS room_connections (
  connection_id TEXT PRIMARY KEY,
  auction_id TEXT NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  instance_id TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'web',
  connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_room_connections_auction_user
  ON room_connections (auction_id, user_id, expires_at);

CREATE INDEX IF NOT EXISTS idx_room_connections_expires
  ON room_connections (expires_at);

CREATE INDEX IF NOT EXISTS idx_room_connections_instance
  ON room_connections (instance_id);
