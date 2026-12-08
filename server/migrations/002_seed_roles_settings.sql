-- Seed Roles, Permissions & Default Application Settings (002_seed_roles_settings.sql)

INSERT INTO roles (id, name, description) VALUES
  ('user', 'Manager', 'Standard auction player: create/join rooms, bid, chat, manage profile'),
  ('moderator', 'Moderator', 'Review feedbacks, moderate public lobbies and chat'),
  ('admin', 'Administrator', 'Full system management: players, teams, settings, audits, user roles')
ON CONFLICT (id) DO NOTHING;

INSERT INTO permissions (id, description) VALUES
  ('auctions:play', 'Create, join, and participate in auctions'),
  ('players:manage', 'Create, edit, or delete players in catalog'),
  ('teams:manage', 'Manage franchise metadata'),
  ('auctions:moderate', 'Pause, terminate, or delete public/active auctions'),
  ('users:manage', 'Assign user roles and disable accounts'),
  ('settings:manage', 'Modify application settings'),
  ('audit:read', 'View audit logs and system monitoring metrics'),
  ('feedback:manage', 'Review and update platform feedback status')
ON CONFLICT (id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id) VALUES
  ('user', 'auctions:play'),
  ('moderator', 'auctions:play'),
  ('moderator', 'auctions:moderate'),
  ('moderator', 'feedback:manage'),
  ('admin', 'auctions:play'),
  ('admin', 'players:manage'),
  ('admin', 'teams:manage'),
  ('admin', 'auctions:moderate'),
  ('admin', 'users:manage'),
  ('admin', 'settings:manage'),
  ('admin', 'audit:read'),
  ('admin', 'feedback:manage')
ON CONFLICT DO NOTHING;

INSERT INTO application_settings (key, value, description) VALUES
  ('maintenance_mode', '{"enabled": false, "message": ""}'::jsonb, 'Toggle platform-wide maintenance banner'),
  ('default_bid_timer_sec', '{"seconds": 10}'::jsonb, 'Default lot countdown duration in seconds'),
  ('allow_guest_login', '{"enabled": true}'::jsonb, 'Allow instant guest accounts across Web, Android, and iOS'),
  ('room_cooldown_sec', '{"seconds": 15}'::jsonb, 'Minimum cooldown between public room creations per user')
ON CONFLICT (key) DO NOTHING;
