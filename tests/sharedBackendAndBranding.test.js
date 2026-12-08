import test from 'node:test';
import assert from 'node:assert/strict';

import {
  APP_NAME,
  DEVELOPER,
  DEVELOPER_NOTE,
  WHAT_POWERS_PLATFORM,
  ATTRIBUTION,
  AUCTION_MODES,
  AUCTION_MODE_MAP,
  buildAuctionServers,
  TEAM_THEME,
  TEAMS,
} from '../shared/index.js';
import worker from '../cloudflare/worker.js';

function createMockD1() {
  const profiles = new Map();
  const tokens = new Map();
  const stats = new Map([['global', { id: 'global', total_count: 5, active_count: 2, updated_at: Date.now() }]]);

  return {
    prepare(sql) {
      let params = [];
      const stmt = {
        bind(...args) {
          params = args;
          return stmt;
        },
        async first() {
          if (sql.includes('FROM user_profiles')) {
            return profiles.get(params[0]) || null;
          }
          if (sql.includes('FROM platform_stats')) {
            return stats.get('global') || { active_count: 0 };
          }
          return null;
        },
        async all() {
          if (sql.includes('FROM push_tokens')) {
            const rows = [];
            for (const row of tokens.values()) {
              if (row.enabled === 1 && params.includes(row.user_id)) {
                rows.push({ token: row.token });
              }
            }
            return { results: rows };
          }
          return { results: [] };
        },
        async run() {
          if (sql.includes('INSERT INTO user_profiles')) {
            const [userId, displayName, email, favoriteTeam, role, themePref, notifEnabled, platform, updatedAt] = params;
            profiles.set(userId, {
              user_id: userId,
              display_name: displayName,
              email,
              favorite_team: favoriteTeam,
              role,
              theme_preference: themePref,
              notifications_enabled: notifEnabled,
              platform,
              updated_at: updatedAt,
            });
          } else if (sql.includes('INSERT INTO push_tokens')) {
            const [token, userId, platform, deviceName, enabled, updatedAt] = params;
            tokens.set(token, { token, user_id: userId, platform, device_name: deviceName, enabled, updated_at: updatedAt });
          } else if (sql.includes('DELETE FROM push_tokens')) {
            tokens.delete(params[0]);
          }
          return { success: true };
        },
      };
      return stmt;
    },
    async batch(stmts) {
      const results = [];
      for (const s of stmts) {
        results.push(await s.all());
      }
      return results;
    },
  };
}

test('branding identity matches Vangimalla Roopeswara Sai Reddy and preserves Apache attribution', () => {
  assert.equal(APP_NAME, 'IPL Auction');
  assert.equal(DEVELOPER.name, 'Vangimalla Roopeswara Sai Reddy');
  assert.equal(DEVELOPER.college, 'Amrita Vishwa Vidyapeetham, Chennai');
  assert.equal(DEVELOPER.degree, 'B.Tech Computer Science and Engineering');
  assert.equal(DEVELOPER.batch, '2028');
  assert.equal(ATTRIBUTION.license, 'Apache-2.0');
  assert.ok(ATTRIBUTION.notice.includes('Shaurya Upadhyay'));
  assert.ok(DEVELOPER_NOTE.paragraphs.length >= 4);
  assert.equal(WHAT_POWERS_PLATFORM.length, 6);
});

test('auction modes and teams preserve canonical budgets across platforms', () => {
  assert.equal(AUCTION_MODES.length, 5);
  assert.equal(AUCTION_MODE_MAP.mini.budgetCr, 130);
  assert.equal(AUCTION_MODE_MAP.mega.budgetCr, 120);
  assert.equal(AUCTION_MODE_MAP.sprint11.budgetCr, 90);
  assert.equal(AUCTION_MODE_MAP.sprint5.budgetCr, 60);
  assert.equal(AUCTION_MODE_MAP.legends.budgetCr, 100);
  assert.equal(TEAMS.length, 10);
  for (const t of TEAMS) {
    assert.ok(TEAM_THEME[t.id]?.primary, `Missing primary hex color for ${t.id}`);
  }
});

test('shared auction server registry resolves both VITE_ and EXPO_PUBLIC_ env vars', () => {
  const servers = buildAuctionServers({
    EXPO_PUBLIC_RTDB_1_URL: 'https://mobile-node1-default-rtdb.firebaseio.com',
    EXPO_PUBLIC_RTDB_2_URL: 'https://mobile-node2-default-rtdb.firebaseio.com',
    EXPO_PUBLIC_ENABLED_SERVERS: 'server-2,server-1',
  });
  assert.equal(servers.length, 2);
  assert.equal(servers[0].id, 'server-2');
  assert.equal(servers[1].projectId, 'mobile-node1');
});

test('cloudflare worker supports shared catalog, cross-platform user profiles, push registration, and source security', async () => {
  const db = createMockD1();
  const env = { DB: db };
  const ctx = { waitUntil: () => {} };

  // Health & catalog
  const healthRes = await worker.fetch(new Request('https://iplauction.app/health'), env, ctx);
  assert.equal(healthRes.status, 200);
  const healthJson = await healthRes.json();
  assert.equal(healthJson.service, 'ipl-auction-api');
  assert.deepEqual(healthJson.platforms, ['web', 'android', 'ios']);

  const catalogRes = await worker.fetch(new Request('https://iplauction.app/api/catalog'), env, ctx);
  assert.equal(catalogRes.status, 200);
  const catalogJson = await catalogRes.json();
  assert.equal(catalogJson.teams.length, 10);

  // Reject unauthenticated mutation without valid origin or client header
  const blockedRes = await worker.fetch(
    new Request('https://iplauction.app/api/profile', {
      method: 'PUT',
      body: JSON.stringify({ userId: 'u1', displayName: 'Intruder' }),
    }),
    env,
    ctx
  );
  assert.equal(blockedRes.status, 403);

  // Mobile client profile upsert & fetch
  const saveRes = await worker.fetch(
    new Request('https://iplauction.app/api/profile', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-IPL-Auction-Client': 'ipl-auction-mobile',
      },
      body: JSON.stringify({
        userId: 'u_multi_1',
        displayName: 'Roopeswara',
        favoriteTeam: 'CSK',
        themePreference: 'light',
        notificationsEnabled: true,
        platform: 'android',
      }),
    }),
    env,
    ctx
  );
  assert.equal(saveRes.status, 200);

  const getRes = await worker.fetch(
    new Request('https://iplauction.app/api/profile?userId=u_multi_1'),
    env,
    ctx
  );
  assert.equal(getRes.status, 200);
  const profileBody = await getRes.json();
  assert.equal(profileBody.data.favorite_team, 'CSK');
  assert.equal(profileBody.data.theme_preference, 'light');

  // Push token register & delete
  const regRes = await worker.fetch(
    new Request('https://iplauction.app/api/notifications/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-IPL-Auction-Client': 'ipl-auction-ios',
      },
      body: JSON.stringify({
        token: 'ExponentPushToken[test_ios_123]',
        userId: 'u_multi_1',
        platform: 'ios',
        deviceName: 'iPad Pro',
      }),
    }),
    env,
    ctx
  );
  assert.equal(regRes.status, 200);

  const delRes = await worker.fetch(
    new Request('https://iplauction.app/api/notifications/register?token=ExponentPushToken[test_ios_123]', {
      method: 'DELETE',
      headers: {
        'X-IPL-Auction-Client': 'ipl-auction-ios',
      },
    }),
    env,
    ctx
  );
  assert.equal(delRes.status, 200);
});
