-- 006_fix_room_connections_platform.sql
-- Repairs pre-existing room_connections tables that were created before the platform column existed,
-- and ensures all presence/lifecycle indexes are present.

ALTER TABLE room_connections
  ADD COLUMN IF NOT EXISTS platform TEXT NOT NULL DEFAULT 'web';

CREATE INDEX IF NOT EXISTS idx_room_connections_auction_user
  ON room_connections (auction_id, user_id, expires_at);

CREATE INDEX IF NOT EXISTS idx_room_connections_expires
  ON room_connections (expires_at);

CREATE INDEX IF NOT EXISTS idx_room_connections_instance
  ON room_connections (instance_id);
