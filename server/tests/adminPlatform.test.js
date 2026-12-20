import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { newDb } from 'pg-mem';

import { loadServerConfig } from '../src/config.js';
import { createLogger } from '../src/utils/logger.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedDatabase } from '../src/db/seed.js';
import { createServerApp } from '../src/app.js';

async function bootAdminHarness() {
  const mem = newDb({ autoCreateForeignKeyIndices: true, noAstCoverageCheck: true });
  const pgAdapter = mem.adapters.createPg();
  const pool = new pgAdapter.Pool();
  const db = {
    query: (text, params) => pool.query(text, params),
    connect: () => pool.connect(),
    execScript: (sql) => mem.public.none(sql),
    end: () => pool.end(),
  };
  const config = loadServerConfig({
    NODE_ENV: 'test',
    JWT_ACCESS_SECRET: 'admin_test_access_secret_key_1234567890_abcdef',
    JWT_REFRESH_SECRET: 'admin_test_refresh_secret_key_1234567890_abcdef',
    ADMIN_EMAIL: 'superadmin@iplauctionlive.com',
    ADMIN_PASSWORD: 'SuperStrongAdminPassword123!',
    RATE_LIMIT_MAX_REQUESTS: '1000',
    AUTH_RATE_LIMIT_MAX: '200',
  });
  const logger = createLogger({ silent: true });
  await runMigrations(db, { logger });
  await seedDatabase(db, { config, logger });

  const { app, wsHub, auctionService } = createServerApp({ db, config, logger });
  const server = http.createServer(app);
  server.on('upgrade', (req, sock, head) => wsHub.handleUpgrade(req, sock, head));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function api(path, { method = 'GET', token = null, body = null } = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('text/csv') ? await res.text() : await res.json().catch(() => ({}));
    return { status: res.status, data, contentType: ct };
  }

  async function close() {
    await wsHub.closeAll();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await db.end();
  }

  return { db, api, close, auctionService };
}

test('admin platform RBAC: migration 008, least-privilege roles, non-admin blocked, Super Admin protected', async () => {
  const h = await bootAdminHarness();
  try {
    const superLogin = await h.api('/api/auth/login', {
      method: 'POST',
      body: { email: 'superadmin@iplauctionlive.com', password: 'SuperStrongAdminPassword123!' },
    });
    assert.equal(superLogin.status, 200);
    const superTok = superLogin.data.accessToken;

    const regUser = await h.api('/api/auth/register', {
      method: 'POST',
      body: { email: 'normal@example.com', password: 'UserPass123!', displayName: 'Normal User' },
    });
    assert.equal(regUser.status, 201);
    const userTok = regUser.data.accessToken;

    // Normal user denied across admin platform
    assert.equal((await h.api('/api/admin/dashboard', { token: userTok })).status, 403);
    assert.equal((await h.api('/api/admin/analytics', { token: userTok })).status, 403);
    assert.equal((await h.api('/api/admin/players', { token: userTok })).status, 403);
    assert.equal((await h.api('/api/admin/permissions', { token: userTok })).status, 403);

    // Promote user to analyst (read-only)
    const setAnalyst = await h.api(`/api/admin/users/${regUser.data.user.id}/role`, {
      method: 'PATCH',
      token: superTok,
      body: { role: 'analyst' },
    });
    assert.equal(setAnalyst.status, 200);
    assert.equal((await h.api('/api/admin/dashboard', { token: userTok })).status, 200);
    assert.equal((await h.api('/api/admin/analytics', { token: userTok })).status, 200);
    assert.equal((await h.api('/api/admin/players', { token: userTok })).status, 200);
    assert.equal((await h.api('/api/admin/players', { method: 'POST', token: userTok, body: { name: 'Blocked Player', role: 'Batsman', basePriceCr: 1 } })).status, 403);
    assert.equal((await h.api('/api/admin/permissions', { token: userTok })).status, 403);

    // Super Admin cannot self-demote or edit super_admin permission matrix
    const selfDemote = await h.api(`/api/admin/users/${superLogin.data.user.id}/role`, {
      method: 'PATCH',
      token: superTok,
      body: { role: 'user' },
    });
    assert.equal(selfDemote.status, 400);

    const editSuperPerms = await h.api('/api/admin/permissions/super_admin', {
      method: 'PUT',
      token: superTok,
      body: { permissionIds: ['dashboard.read'] },
    });
    assert.equal(editSuperPerms.status, 400);

    // Permission matrix read & analyst role update
    const perms = await h.api('/api/admin/permissions', { token: superTok });
    assert.equal(perms.status, 200);
    assert.ok(perms.data.roles.some((r) => r.id === 'super_admin'));
    assert.ok(perms.data.roles.some((r) => r.id === 'analyst'));
    assert.ok(perms.data.roles.some((r) => r.id === 'support'));
  } finally {
    await h.close();
  }
});

test('admin platform player CRUD, duplicate protection, CSV bulk import preview/commit/export, archive/restore, and history guard', async () => {
  const h = await bootAdminHarness();
  try {
    const login = await h.api('/api/auth/login', {
      method: 'POST',
      body: { email: 'superadmin@iplauctionlive.com', password: 'SuperStrongAdminPassword123!' },
    });
    const tok = login.data.accessToken;

    // Create player + reject duplicate + reject unsafe javascript: image URL
    const badImg = await h.api('/api/admin/players', {
      method: 'POST',
      token: tok,
      body: { name: 'Bad URL Player', country: 'IND', role: 'Batsman', basePriceCr: 1.5, imageUrl: 'javascript:alert(1)' },
    });
    assert.equal(badImg.status, 400);

    const created = await h.api('/api/admin/players', {
      method: 'POST',
      token: tok,
      body: {
        name: 'QA Test Batter',
        country: 'IND',
        role: 'Batsman',
        battingStyle: 'Right-hand bat',
        basePriceCr: 2.0,
        pool: 'Marquee',
        overallRating: 85,
        stats: { matches: 40, runs: 1200, strikeRate: 145.5 },
      },
    });
    assert.equal(created.status, 201);
    const playerId = created.data.data.id;

    const dup = await h.api('/api/admin/players', {
      method: 'POST',
      token: tok,
      body: { name: 'qa test batter', country: 'ind', role: 'Batsman', basePriceCr: 1.0 },
    });
    assert.equal(dup.status, 409);

    // Edit, Archive, Restore
    const edited = await h.api(`/api/admin/players/${playerId}`, {
      method: 'PATCH',
      token: tok,
      body: { basePriceCr: 3.5, stats: { runs: 1400 } },
    });
    assert.equal(edited.status, 200);
    assert.equal(Number(edited.data.data.base_price_cr), 3.5);

    const arch = await h.api(`/api/admin/players/${playerId}/archive`, { method: 'POST', token: tok });
    assert.equal(arch.status, 200);
    assert.equal(arch.data.data.is_archived, true);

    const rest = await h.api(`/api/admin/players/${playerId}/restore`, { method: 'POST', token: tok });
    assert.equal(rest.status, 200);
    assert.equal(rest.data.data.is_archived, false);

    // Bulk import preview & commit (1 valid, 1 duplicate, 1 invalid role)
    const preview = await h.api('/api/admin/players/import', {
      method: 'POST',
      token: tok,
      body: {
        filename: 'qa.csv',
        dryRun: true,
        rows: [
          { name: 'CSV Star One', country: 'AUS', role: 'All-Rounder', basePriceCr: 2 },
          { name: 'QA Test Batter', country: 'IND', role: 'Batsman', basePriceCr: 2 },
          { name: 'Invalid Role Guy', country: 'IND', role: 'Referee', basePriceCr: 1 },
        ],
      },
    });
    assert.equal(preview.status, 200);
    assert.equal(preview.data.validCount, 1);
    assert.equal(preview.data.skippedCount, 1);
    assert.equal(preview.data.failedCount, 1);

    const commit = await h.api('/api/admin/players/import', {
      method: 'POST',
      token: tok,
      body: {
        filename: 'qa.csv',
        dryRun: false,
        rows: [{ name: 'CSV Star One', country: 'AUS', role: 'All-Rounder', basePriceCr: 2 }],
      },
    });
    assert.equal(commit.status, 201);
    assert.equal(commit.data.importedCount, 1);

    // Export CSV
    const csvRes = await h.api('/api/admin/players/export?format=csv', { token: tok });
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.contentType, /text\/csv/);
    assert.match(csvRes.data, /CSV Star One/);

    // Hard-delete allowed when unreferenced
    const delOk = await h.api(`/api/admin/players/${playerId}`, { method: 'DELETE', token: tok });
    assert.equal(delOk.status, 200);

    // Hard-delete blocked when player appears in auction_results
    const host = await h.api('/api/auth/guest', { method: 'POST', body: { displayName: 'Ref Host' } });
    const auc = await h.api('/api/auctions', { method: 'POST', token: host.data.accessToken, body: { teamId: 'MI', auctionType: 'mega' } });
    const anyPlayer = (await h.api('/api/admin/players?limit=1', { token: tok })).data.data[0].id;
    await h.db.query(
      `INSERT INTO auction_results (id, auction_id, player_id, lot_index, status, final_price_cr)
       VALUES ('res_ref_1', $1, $2, 0, 'unsold', 0)`,
      [auc.data.auction.id, anyPlayer]
    );
    const delBlocked = await h.api(`/api/admin/players/${anyPlayer}`, { method: 'DELETE', token: tok });
    assert.equal(delBlocked.status, 409);
  } finally {
    await h.close();
  }
});

test('admin platform teams, users suspend/reactivate, auctions, rooms, 9 AI bots, announcements, analytics, reports, feedback notes, health & audit', async () => {
  const h = await bootAdminHarness();
  try {
    const login = await h.api('/api/auth/login', {
      method: 'POST',
      body: { email: 'superadmin@iplauctionlive.com', password: 'SuperStrongAdminPassword123!' },
    });
    const tok = login.data.accessToken;

    // Teams CRUD + archive/restore
    const tAdd = await h.api('/api/admin/teams', {
      method: 'POST',
      token: tok,
      body: { id: 'QAFC', shortName: 'QAF', fullName: 'QA Franchise', primaryColor: '#1E40AF', accentColor: '#D4AF37', textColor: '#FFFFFF' },
    });
    assert.equal(tAdd.status, 201);
    assert.equal((await h.api('/api/admin/teams/QAFC/archive', { method: 'POST', token: tok })).status, 200);
    assert.equal((await h.api('/api/admin/teams/QAFC/restore', { method: 'POST', token: tok })).status, 200);

    // Users suspend & reactivate revokes session
    const u = await h.api('/api/auth/register', {
      method: 'POST',
      body: { email: 'suspend@example.com', password: 'UserPass123!', displayName: 'Suspend Me' },
    });
    const susp = await h.api(`/api/admin/users/${u.data.user.id}/suspend`, {
      method: 'POST',
      token: tok,
      body: { reason: 'QA moderation check' },
    });
    assert.equal(susp.status, 200);
    assert.equal((await h.api('/api/auth/refresh', { method: 'POST', body: { refreshToken: u.data.refreshToken } })).status, 401);
    assert.equal((await h.api(`/api/admin/users/${u.data.user.id}/reactivate`, { method: 'POST', token: tok })).status, 200);

    // AI bots: exact 9 names & config update
    const bots = await h.api('/api/admin/ai-bots', { token: tok });
    assert.equal(bots.status, 200);
    assert.deepEqual(
      bots.data.data.map((b) => b.name),
      ['Sai', 'Santhosh', 'Vishnu', 'Manish', 'Shankar', 'Karthik', 'Jashwanth', 'Rohan', 'Phani']
    );
    const patchBot = await h.api('/api/admin/ai-bots/Sai', {
      method: 'PATCH',
      token: tok,
      body: { difficulty: 'hard', maxCapPercent: 0.42 },
    });
    assert.equal(patchBot.status, 200);

    // Announcements publish delivers real notifications
    const ann = await h.api('/api/admin/announcements', {
      method: 'POST',
      token: tok,
      body: { title: 'QA Notice', body: 'Scheduled maintenance test notice.', severity: 'info', targetAudience: 'all', status: 'published' },
    });
    assert.equal(ann.status, 201);
    assert.ok(ann.data.deliveredCount >= 1);

    // Feedback adminNote & isStarred persisted in PostgreSQL
    const fb = await h.api('/api/feedback', {
      method: 'POST',
      body: { category: 'ui', rating: 5, message: 'Admin note persistence test.' },
    });
    const fbUpd = await h.api(`/api/admin/feedbacks/${fb.data.id}`, {
      method: 'PATCH',
      token: tok,
      body: { status: 'starred', adminNote: 'Investigated and verified', isStarred: true },
    });
    assert.equal(fbUpd.status, 200);
    assert.equal(fbUpd.data.data.admin_note, 'Investigated and verified');
    assert.equal(fbUpd.data.data.is_starred, true);

    // Dashboard, Analytics, Reports (JSON + CSV), Rooms, System Health, Audit Logs Search
    const dash = await h.api('/api/admin/dashboard', { token: tok });
    assert.equal(dash.status, 200);
    assert.equal(dash.data.kpis.totalTeams, 11);

    const analytics = await h.api('/api/admin/analytics?days=30', { token: tok });
    assert.equal(analytics.status, 200);
    assert.match(analytics.data.note, /virtual auction/i);

    const repCsv = await h.api('/api/admin/reports/players?format=csv', { token: tok });
    assert.equal(repCsv.status, 200);
    assert.match(repCsv.contentType, /text\/csv/);

    const rooms = await h.api('/api/admin/rooms', { token: tok });
    assert.equal(rooms.status, 200);

    const health = await h.api('/api/admin/system-health', { token: tok });
    assert.equal(health.status, 200);
    assert.equal(health.data.database.status, 'ok');
    assert.equal(health.data.databaseUrl, undefined);

    const audits = await h.api('/api/admin/audit-logs/search?action=admin.team', { token: tok });
    assert.equal(audits.status, 200);
    assert.ok(audits.data.data.length >= 1);

    // Settings allowlist blocks unknown keys
    const badSetting = await h.api('/api/admin/settings', {
      method: 'PATCH',
      token: tok,
      body: { key: 'arbitrary_unknown_key', value: { enabled: true } },
    });
    assert.equal(badSetting.status, 400);
  } finally {
    await h.close();
  }
});

test('admin platform gap-closure: bulk player status, team details, audit CSV + date filters, custom analytics range, draft publish delivery, and live AI bot config gating', async () => {
  const h = await bootAdminHarness();
  try {
    const login = await h.api('/api/auth/login', {
      method: 'POST',
      body: { email: 'superadmin@iplauctionlive.com', password: 'SuperStrongAdminPassword123!' },
    });
    assert.equal(login.status, 200);
    const tok = login.data.accessToken;

    const analystReg = await h.api('/api/auth/register', {
      method: 'POST',
      body: { email: 'gap-analyst@example.com', password: 'UserPass123!', displayName: 'Gap Analyst' },
    });
    await h.api(`/api/admin/users/${analystReg.data.user.id}/role`, {
      method: 'PATCH',
      token: tok,
      body: { role: 'analyst' },
    });
    const analystTok = analystReg.data.accessToken;

    // 1. Bulk player status (deactivate -> activate -> archive -> restore + analyst blocked)
    const p1 = await h.api('/api/admin/players', {
      method: 'POST',
      token: tok,
      body: { name: 'Bulk Alpha', country: 'IND', role: 'Batsman', basePriceCr: 1.5 },
    });
    const p2 = await h.api('/api/admin/players', {
      method: 'POST',
      token: tok,
      body: { name: 'Bulk Beta', country: 'AUS', role: 'Bowler', basePriceCr: 2.0 },
    });
    const ids = [p1.data.data.id, p2.data.data.id];

    const bulkDenied = await h.api('/api/admin/players/bulk-status', {
      method: 'POST',
      token: analystTok,
      body: { playerIds: ids, action: 'deactivate' },
    });
    assert.equal(bulkDenied.status, 403);

    const bulkDeact = await h.api('/api/admin/players/bulk-status', {
      method: 'POST',
      token: tok,
      body: { playerIds: ids, action: 'deactivate' },
    });
    assert.equal(bulkDeact.status, 200);
    assert.equal(bulkDeact.data.updatedCount, 2);
    const checkUnavail = await h.api('/api/admin/players?status=unavailable&limit=50', { token: tok });
    assert.ok(checkUnavail.data.data.some((p) => p.id === ids[0]));
    assert.ok(checkUnavail.data.data.some((p) => p.id === ids[1]));

    assert.equal((await h.api('/api/admin/players/bulk-status', { method: 'POST', token: tok, body: { playerIds: ids, action: 'archive' } })).status, 200);
    const checkArch = await h.api('/api/admin/players?status=archived&limit=50', { token: tok });
    assert.ok(checkArch.data.data.some((p) => p.id === ids[0]));

    assert.equal((await h.api('/api/admin/players/bulk-status', { method: 'POST', token: tok, body: { playerIds: ids, action: 'restore' } })).status, 200);
    assert.equal((await h.api('/api/admin/players/bulk-status', { method: 'POST', token: tok, body: { playerIds: ids, action: 'activate' } })).status, 200);

    // 2. Team details endpoint (including auction history)
    const host = await h.api('/api/auth/guest', { method: 'POST', body: { displayName: 'AI Config Host' } });
    const hostTok = host.data.accessToken;
    const roomRes = await h.api('/api/auctions', {
      method: 'POST',
      token: hostTok,
      body: { teamId: 'MI', auctionType: 'mega' },
    });
    assert.equal(roomRes.status, 201);
    const roomId = roomRes.data.auction.id;

    const miDetails = await h.api('/api/admin/teams/MI/details', { token: tok });
    assert.equal(miDetails.status, 200);
    assert.equal(miDetails.data.team.id, 'MI');
    assert.ok(Array.isArray(miDetails.data.retainedPlayers));
    assert.ok(miDetails.data.recentAuctions.some((a) => a.auction_id === roomId));

    const missingTeam = await h.api('/api/admin/teams/DOESNOTEXIST/details', { token: tok });
    assert.equal(missingTeam.status, 404);

    // 3. Audit log search with from/to date filters & CSV export
    const today = new Date().toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
    const auditCsv = await h.api(`/api/admin/audit-logs/search?from=${today}&to=${tomorrow}&format=csv`, { token: tok });
    assert.equal(auditCsv.status, 200);
    assert.match(auditCsv.contentType, /text\/csv/);
    assert.match(auditCsv.data, /"id","created_at","action","target_type","target_id","actor_user_id","result"/);
    assert.match(auditCsv.data, /admin\.player\.bulk_deactivate/);

    const futureAudit = await h.api('/api/admin/audit-logs/search?from=2099-01-01&to=2099-01-02', { token: tok });
    assert.equal(futureAudit.status, 200);
    assert.equal(futureAudit.data.data.length, 0);

    // 4. Analytics custom from/to range
    const analyticsRange = await h.api(`/api/admin/analytics?from=${today}&to=${tomorrow}`, { token: tok });
    assert.equal(analyticsRange.status, 200);
    assert.ok(analyticsRange.data.users.trend.length >= 1);
    assert.ok(analyticsRange.data.auctions.trend.length >= 1);

    const analyticsEmpty = await h.api('/api/admin/analytics?from=2099-01-01&to=2099-01-02', { token: tok });
    assert.equal(analyticsEmpty.status, 200);
    assert.equal(analyticsEmpty.data.users.trend.length, 0);

    // 5. Draft announcement published via PATCH delivers notifications
    const draft = await h.api('/api/admin/announcements', {
      method: 'POST',
      token: tok,
      body: { title: 'Draft Notice', body: 'Publishing from draft delivers alerts.', severity: 'info', targetAudience: 'all', status: 'draft' },
    });
    assert.equal(draft.status, 201);
    assert.equal(draft.data.deliveredCount, 0);
    const pubDraft = await h.api(`/api/admin/announcements/${draft.data.data.id}`, {
      method: 'PATCH',
      token: tok,
      body: { status: 'published' },
    });
    assert.equal(pubDraft.status, 200);
    assert.ok(pubDraft.data.deliveredCount >= 1);

    // 6. Live AI bot configuration gating in tickActiveAuctions()
    const fill = await h.api(`/api/auctions/${roomId}/bots`, { method: 'POST', token: hostTok });
    assert.equal(fill.status, 200);
    const start = await h.api(`/api/auctions/${roomId}/start`, { method: 'POST', token: hostTok });
    assert.equal(start.status, 200);

    // Disable global ai_bots_enabled -> zero AI bids placed
    assert.equal(
      (await h.api('/api/admin/settings', {
        method: 'PATCH',
        token: tok,
        body: { key: 'ai_bots_enabled', value: { enabled: false } },
      })).status,
      200
    );
    await h.auctionService.tickActiveAuctions();
    await h.auctionService.tickActiveAuctions();
    let aucState = await h.api(`/api/auctions/${roomId}`, { token: hostTok });
    assert.equal(Number(aucState.data.auction.live_state?.bidSeq || 0), 0);

    // Re-enable global toggle, disable ALL 9 bots individually -> still zero AI bids placed
    assert.equal(
      (await h.api('/api/admin/settings', {
        method: 'PATCH',
        token: tok,
        body: { key: 'ai_bots_enabled', value: { enabled: true } },
      })).status,
      200
    );
    const botNames = ['Sai', 'Santhosh', 'Vishnu', 'Manish', 'Shankar', 'Karthik', 'Jashwanth', 'Rohan', 'Phani'];
    for (const bName of botNames) {
      assert.equal(
        (await h.api(`/api/admin/ai-bots/${bName}`, {
          method: 'PATCH',
          token: tok,
          body: { enabled: false },
        })).status,
        200
      );
    }
    await h.auctionService.tickActiveAuctions();
    await h.auctionService.tickActiveAuctions();
    aucState = await h.api(`/api/auctions/${roomId}`, { token: hostTok });
    assert.equal(Number(aucState.data.auction.live_state?.bidSeq || 0), 0);

    // Re-enable Sai only -> tickActiveAuctions places a bid by Sai (or another tick succeeds)
    assert.equal(
      (await h.api('/api/admin/ai-bots/Sai', {
        method: 'PATCH',
        token: tok,
        body: { enabled: true, difficulty: 'hard', maxCapPercent: 0.6 },
      })).status,
      200
    );
    let bidPlaced = false;
    for (let i = 0; i < 15; i += 1) {
      await h.auctionService.tickActiveAuctions();
      aucState = await h.api(`/api/auctions/${roomId}`, { token: hostTok });
      if (Number(aucState.data.auction.live_state?.bidSeq || 0) > 0) {
        bidPlaced = true;
        break;
      }
    }
    assert.equal(bidPlaced, true, 'Expected re-enabled bot Sai to place a bid during tickActiveAuctions()');
    assert.equal(aucState.data.auction.live_state.highBidderName, 'Sai');
  } finally {
    await h.close();
  }
});
