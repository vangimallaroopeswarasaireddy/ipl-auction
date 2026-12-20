-- Add a stable Google account identifier.
ALTER TABLE users
ADD COLUMN IF NOT EXISTS google_sub TEXT;

-- A Google account can be linked to only one IPL Auction account.
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub
ON users (google_sub)
WHERE google_sub IS NOT NULL;