-- IPL Auction Independent PostgreSQL Schema (001_initial_schema.sql)
-- Owner: Vangimalla Roopeswara Sai Reddy

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. Users & Authentication
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  password_hash TEXT,
  display_name TEXT NOT NULL,
  auth_provider TEXT NOT NULL DEFAULT 'local',
  is_guest BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users (created_at DESC);

-- 2. User Profiles (Synced across Web, Android & iOS)
CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  favorite_team_id TEXT NOT NULL DEFAULT 'MI',
  theme_preference TEXT NOT NULL DEFAULT 'dark' CHECK (theme_preference IN ('dark', 'light')),
  notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  preferred_platform TEXT NOT NULL DEFAULT 'web',
  bio TEXT,
  avatar_url TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Roles & Permissions (RBAC)
CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT
);

CREATE TABLE IF NOT EXISTS permissions (
  id TEXT PRIMARY KEY,
  description TEXT
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id TEXT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, role_id)
);

-- 4. Rotating Refresh Tokens
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  device_info TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens (user_id, revoked_at);

-- 5. Teams
CREATE TABLE IF NOT EXISTS teams (
  id TEXT PRIMARY KEY,
  short_name TEXT NOT NULL,
  full_name TEXT NOT NULL,
  bot_coach_name TEXT NOT NULL,
  primary_color TEXT NOT NULL,
  accent_color TEXT NOT NULL,
  text_color TEXT NOT NULL,
  logo_path TEXT,
  slogan TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Players & 7. Player Statistics
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'IND',
  role TEXT NOT NULL,
  base_price_cr NUMERIC(10, 2) NOT NULL DEFAULT 0.20 CHECK (base_price_cr >= 0),
  pool TEXT,
  image_url TEXT,
  is_overseas BOOLEAN NOT NULL DEFAULT FALSE,
  is_legend BOOLEAN NOT NULL DEFAULT FALSE,
  overall_rating NUMERIC(5, 2) DEFAULT 75,
  retained_team_id TEXT REFERENCES teams(id) ON DELETE SET NULL,
  retained_price_cr NUMERIC(10, 2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_players_role ON players (role);
CREATE INDEX IF NOT EXISTS idx_players_overseas ON players (is_overseas);
CREATE INDEX IF NOT EXISTS idx_players_retained_team ON players (retained_team_id);

CREATE TABLE IF NOT EXISTS player_statistics (
  player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  matches INTEGER NOT NULL DEFAULT 0,
  runs INTEGER NOT NULL DEFAULT 0,
  wickets INTEGER NOT NULL DEFAULT 0,
  batting_average NUMERIC(6, 2) DEFAULT 0,
  strike_rate NUMERIC(6, 2) DEFAULT 0,
  economy NUMERIC(5, 2) DEFAULT 0,
  highest_score TEXT,
  raw_stats JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Auctions
CREATE TABLE IF NOT EXISTS auctions (
  id TEXT PRIMARY KEY,
  host_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  host_name TEXT NOT NULL,
  auction_type TEXT NOT NULL DEFAULT 'mega',
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'active', 'paused', 'completed', 'cancelled')),
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  budget_cr NUMERIC(10, 2) NOT NULL DEFAULT 120.00,
  min_squad INTEGER NOT NULL DEFAULT 15,
  max_squad INTEGER NOT NULL DEFAULT 25,
  max_overseas INTEGER NOT NULL DEFAULT 8,
  bid_timer_sec INTEGER NOT NULL DEFAULT 10,
  current_player_index INTEGER NOT NULL DEFAULT 0,
  player_order JSONB NOT NULL DEFAULT '[]'::jsonb,
  live_state JSONB,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  ai_analysis JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_auctions_public_status ON auctions (is_public, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auctions_host ON auctions (host_user_id);

-- 9. Auction Participants (Franchise Slots & Live Purses)
CREATE TABLE IF NOT EXISTS auction_participants (
  id TEXT PRIMARY KEY,
  auction_id TEXT NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  team_id TEXT NOT NULL REFERENCES teams(id),
  participant_name TEXT NOT NULL,
  is_bot BOOLEAN NOT NULL DEFAULT FALSE,
  is_host BOOLEAN NOT NULL DEFAULT FALSE,
  is_online BOOLEAN NOT NULL DEFAULT TRUE,
  is_banned BOOLEAN NOT NULL DEFAULT FALSE,
  budget_remaining_cr NUMERIC(10, 2) NOT NULL DEFAULT 120.00 CHECK (budget_remaining_cr >= 0),
  spent_cr NUMERIC(10, 2) NOT NULL DEFAULT 0.00 CHECK (spent_cr >= 0),
  squad JSONB NOT NULL DEFAULT '[]'::jsonb,
  squad_count INTEGER NOT NULL DEFAULT 0,
  overseas_count INTEGER NOT NULL DEFAULT 0,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (auction_id, team_id)
);

CREATE INDEX IF NOT EXISTS idx_participants_auction ON auction_participants (auction_id);
CREATE INDEX IF NOT EXISTS idx_participants_user ON auction_participants (user_id, joined_at DESC);

-- 10. Immutable Bids Audit Trail (Duplicate protection via client_request_id)
CREATE TABLE IF NOT EXISTS bids (
  id TEXT PRIMARY KEY,
  auction_id TEXT NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
  lot_index INTEGER NOT NULL DEFAULT 0,
  player_id TEXT NOT NULL REFERENCES players(id),
  participant_id TEXT NOT NULL REFERENCES auction_participants(id) ON DELETE CASCADE,
  user_id TEXT,
  team_id TEXT NOT NULL,
  bid_amount_cr NUMERIC(10, 2) NOT NULL CHECK (bid_amount_cr > 0),
  bid_seq INTEGER NOT NULL,
  client_request_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (auction_id, client_request_id)
);

CREATE INDEX IF NOT EXISTS idx_bids_auction_lot ON bids (auction_id, lot_index, bid_seq DESC);

-- 11. Auction Results (Final Sold/Unsold/Retained per Player)
CREATE TABLE IF NOT EXISTS auction_results (
  id TEXT PRIMARY KEY,
  auction_id TEXT NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
  lot_index INTEGER NOT NULL DEFAULT 0,
  player_id TEXT NOT NULL REFERENCES players(id),
  winning_participant_id TEXT REFERENCES auction_participants(id) ON DELETE SET NULL,
  winning_team_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('sold', 'unsold', 'retained')),
  final_price_cr NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  finalized_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (auction_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_results_auction ON auction_results (auction_id);

-- 12. Team Purse Transactions Ledger
CREATE TABLE IF NOT EXISTS team_purse_transactions (
  id TEXT PRIMARY KEY,
  auction_id TEXT NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
  participant_id TEXT NOT NULL REFERENCES auction_participants(id) ON DELETE CASCADE,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('initial', 'retention_deduction', 'bid_debit', 'refund', 'adjustment')),
  amount_cr NUMERIC(10, 2) NOT NULL,
  balance_after_cr NUMERIC(10, 2) NOT NULL,
  reference_player_id TEXT,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_purse_tx_participant ON team_purse_transactions (participant_id, created_at DESC);

-- Room Chat & Event Feed
CREATE TABLE IF NOT EXISTS auction_messages (
  id TEXT PRIMARY KEY,
  auction_id TEXT NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
  user_id TEXT,
  sender_name TEXT NOT NULL,
  team_id TEXT,
  message_type TEXT NOT NULL DEFAULT 'chat',
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_auction ON auction_messages (auction_id, created_at ASC);

-- 13. Notifications & Push Device Tokens
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS push_tokens (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('android', 'ios', 'web')),
  device_name TEXT,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_push_tokens_user ON push_tokens (user_id, enabled);

-- 14. Application Settings
CREATE TABLE IF NOT EXISTS application_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  description TEXT,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. Security & Administrative Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC);

-- 16. Platform Feedback (Replaces External Firestore Feedbacks)
CREATE TABLE IF NOT EXISTS feedbacks (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  user_name TEXT,
  email TEXT,
  auth_type TEXT DEFAULT 'web',
  category TEXT NOT NULL DEFAULT 'general',
  rating INTEGER NOT NULL DEFAULT 5 CHECK (rating >= 1 AND rating <= 5),
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_progress', 'resolved', 'starred')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
