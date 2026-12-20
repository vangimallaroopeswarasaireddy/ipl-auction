-- Complete Admin Platform Schema Extension (008_admin_platform.sql)
-- Additive and idempotent: preserves all existing tables, data, roles, and permissions.

-- 1. Extended Least-Privilege Roles (reusing existing roles table)
INSERT INTO roles (id, name, description) VALUES
  ('super_admin', 'Super Administrator', 'Full unrestricted access including role and permission matrix management'),
  ('analyst', 'Analyst', 'Read-only access to dashboard KPIs, analytics, and reports'),
  ('support', 'Support', 'Limited read-only user/room inspection and feedback support handling')
ON CONFLICT (id) DO NOTHING;

-- 2. Fine-Grained Least-Privilege Permissions (preserving all 8 legacy permission IDs)
INSERT INTO permissions (id, description) VALUES
  ('dashboard.read', 'View admin dashboard overview metrics'),
  ('analytics.read', 'View detailed user, auction, player, team, and AI analytics'),
  ('players.read', 'List and inspect player catalog in admin panel'),
  ('players.create', 'Create new players and bulk import CSV'),
  ('players.update', 'Edit existing player metadata and stats'),
  ('players.archive', 'Archive, restore, or safely delete eligible players'),
  ('teams.read', 'List and inspect franchises and squads'),
  ('teams.manage', 'Create, update, archive, or restore franchises'),
  ('users.read', 'Search and inspect user accounts and history'),
  ('users.moderate', 'Suspend or reactivate user accounts'),
  ('auctions.read', 'List and inspect auction details and bid histories'),
  ('auctions.moderate', 'Moderate or close eligible auctions'),
  ('rooms.read', 'Monitor active and waiting rooms'),
  ('rooms.moderate', 'Close eligible inactive/abandoned rooms'),
  ('ai.read', 'Inspect the 9 named AI bots and bidding stats'),
  ('ai.configure', 'Toggle AI bot enablement, difficulty, and strategy bounds'),
  ('notifications.manage', 'Create, publish, schedule, and disable announcements'),
  ('reports.read', 'Generate and preview administrative reports'),
  ('reports.export', 'Export CSV/printable reports'),
  ('audit.read', 'Search, filter, and inspect immutable audit logs'),
  ('system.read', 'View read-only backend, database, and WebSocket health'),
  ('settings.manage', 'Modify allowlisted application settings'),
  ('admins.manage', 'Manage role assignments and permission matrix')
ON CONFLICT (id) DO NOTHING;

-- Super Admin receives every permission
INSERT INTO role_permissions (role_id, permission_id)
SELECT 'super_admin', id FROM permissions
ON CONFLICT DO NOTHING;

-- Admin receives operational permissions (admins.manage reserved for super_admin by default)
INSERT INTO role_permissions (role_id, permission_id) VALUES
  ('admin', 'dashboard.read'),
  ('admin', 'analytics.read'),
  ('admin', 'players.read'),
  ('admin', 'players.create'),
  ('admin', 'players.update'),
  ('admin', 'players.archive'),
  ('admin', 'teams.read'),
  ('admin', 'teams.manage'),
  ('admin', 'users.read'),
  ('admin', 'users.moderate'),
  ('admin', 'auctions.read'),
  ('admin', 'auctions.moderate'),
  ('admin', 'rooms.read'),
  ('admin', 'rooms.moderate'),
  ('admin', 'ai.read'),
  ('admin', 'ai.configure'),
  ('admin', 'notifications.manage'),
  ('admin', 'reports.read'),
  ('admin', 'reports.export'),
  ('admin', 'audit.read'),
  ('admin', 'system.read'),
  ('admin', 'settings.manage')
ON CONFLICT DO NOTHING;

-- Moderator: rooms, auctions, users read, feedback, basic dashboard
INSERT INTO role_permissions (role_id, permission_id) VALUES
  ('moderator', 'dashboard.read'),
  ('moderator', 'users.read'),
  ('moderator', 'auctions.read'),
  ('moderator', 'auctions.moderate'),
  ('moderator', 'rooms.read'),
  ('moderator', 'rooms.moderate'),
  ('moderator', 'ai.read'),
  ('moderator', 'audit.read')
ON CONFLICT DO NOTHING;

-- Analyst: read-only dashboard, analytics, reports, players/teams/auctions/ai read
INSERT INTO role_permissions (role_id, permission_id) VALUES
  ('analyst', 'dashboard.read'),
  ('analyst', 'analytics.read'),
  ('analyst', 'players.read'),
  ('analyst', 'teams.read'),
  ('analyst', 'auctions.read'),
  ('analyst', 'ai.read'),
  ('analyst', 'reports.read'),
  ('analyst', 'reports.export'),
  ('analyst', 'system.read')
ON CONFLICT DO NOTHING;

-- Support: limited user/room support and feedback review
INSERT INTO role_permissions (role_id, permission_id) VALUES
  ('support', 'dashboard.read'),
  ('support', 'users.read'),
  ('support', 'rooms.read'),
  ('support', 'auctions.read'),
  ('support', 'feedback:manage')
ON CONFLICT DO NOTHING;

-- 3. Additive Columns on Existing Tables
ALTER TABLE players ADD COLUMN IF NOT EXISTS batting_style TEXT;
ALTER TABLE players ADD COLUMN IF NOT EXISTS bowling_style TEXT;
ALTER TABLE players ADD COLUMN IF NOT EXISTS age INTEGER;
ALTER TABLE players ADD COLUMN IF NOT EXISTS is_available BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE players ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE players ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

ALTER TABLE teams ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE teams ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended_reason TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ;

ALTER TABLE feedbacks ADD COLUMN IF NOT EXISTS admin_note TEXT;
ALTER TABLE feedbacks ADD COLUMN IF NOT EXISTS is_starred BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS result TEXT NOT NULL DEFAULT 'success';
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS before_state JSONB;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS after_state JSONB;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS correlation_id TEXT;

CREATE INDEX IF NOT EXISTS idx_players_archived ON players (is_archived, is_available);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs (action, created_at DESC);

-- 4. Admin Announcements Table
CREATE TABLE IF NOT EXISTS admin_announcements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical', 'success')),
  target_audience TEXT NOT NULL DEFAULT 'all' CHECK (target_audience IN ('all', 'registered', 'guests', 'admins')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'published', 'disabled')),
  scheduled_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_announcements_status ON admin_announcements (status, created_at DESC);

-- 5. Player Bulk Import Job History
CREATE TABLE IF NOT EXISTS player_import_jobs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  filename TEXT,
  total_rows INTEGER NOT NULL DEFAULT 0,
  imported_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  errors JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_player_import_jobs_created ON player_import_jobs (created_at DESC);

-- 6. AI Bot Administrative Configuration (exact 9 named bots)
CREATE TABLE IF NOT EXISTS ai_bot_configs (
  bot_name TEXT PRIMARY KEY,
  personality_key TEXT NOT NULL,
  personality_label TEXT NOT NULL,
  default_team_hint TEXT,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  difficulty TEXT NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  max_cap_percent NUMERIC(4, 2) NOT NULL DEFAULT 0.35 CHECK (max_cap_percent >= 0.10 AND max_cap_percent <= 0.65),
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO ai_bot_configs (bot_name, personality_key, personality_label, default_team_hint, enabled, difficulty, max_cap_percent) VALUES
  ('Sai', 'zigzag', 'Zigzag strategist', 'MI', TRUE, 'hard', 0.40),
  ('Santhosh', 'aggressive', 'Aggressive bidder', 'CSK', TRUE, 'hard', 0.45),
  ('Vishnu', 'conservative', 'Conservative bidder', 'RCB', TRUE, 'easy', 0.25),
  ('Manish', 'balanced', 'Balanced bidder', 'KKR', TRUE, 'medium', 0.32),
  ('Shankar', 'specialist', 'Specialist bidder', 'DC', TRUE, 'medium', 0.36),
  ('Karthik', 'strategic', 'Strategic bidder', 'PBKS', TRUE, 'hard', 0.38),
  ('Jashwanth', 'competitive', 'Competitive bidder', 'RR', TRUE, 'hard', 0.42),
  ('Rohan', 'budget', 'Budget-focused bidder', 'SRH', TRUE, 'easy', 0.22),
  ('Phani', 'adaptive', 'Adaptive bidder', 'GT', TRUE, 'medium', 0.35)
ON CONFLICT (bot_name) DO NOTHING;

-- 7. Seeded Admin Setting for AI Availability & Platform Branding
INSERT INTO application_settings (key, value, description) VALUES
  ('platform_name', '{"value": "IPL Auction"}'::jsonb, 'Display platform name across web and mobile'),
  ('default_theme', '{"mode": "dark"}'::jsonb, 'Default UI theme for new visitors (dark or light)'),
  ('ai_bots_enabled', '{"enabled": true}'::jsonb, 'Global availability toggle for AI auction bots')
ON CONFLICT (key) DO NOTHING;
