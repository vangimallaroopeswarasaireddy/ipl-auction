import { APP_NAME, APP_VERSION, DEVELOPER } from '../../../shared/index.js';

export function buildOpenApiSpec(baseUrl = 'http://localhost:4000') {
  return {
    openapi: '3.0.3',
    info: {
      title: `${APP_NAME} Backend API`,
      version: APP_VERSION,
      description:
        'Independent REST & WebSocket API for Web, Android, and iOS clients backed by PostgreSQL transactions.',
      contact: {
        name: DEVELOPER.name,
        email: DEVELOPER.contactEmail,
      },
      license: {
        name: 'Apache 2.0',
        url: 'https://www.apache.org/licenses/LICENSE-2.0',
      },
    },
    servers: [{ url: baseUrl }],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
    paths: {
      '/health': { get: { summary: 'Database and WebSocket liveness check', tags: ['System'] } },
      '/metrics': {
        get: { summary: 'Operational telemetry (Admin / Moderator only)', security: [{ BearerAuth: [] }], tags: ['System'] },
      },
      '/api/auth/register': { post: { summary: 'Register manager account', tags: ['Auth'] } },
      '/api/auth/login': { post: { summary: 'Email & password sign-in', tags: ['Auth'] } },
      '/api/auth/google': { post: { summary: 'Verify Google ID token and issue session tokens', tags: ['Auth'] } },
      '/api/auth/guest': { post: { summary: 'Temporary guest sign-in', tags: ['Auth'] } },
      '/api/auth/refresh': { post: { summary: 'Rotate refresh token pair', tags: ['Auth'] } },
      '/api/auth/logout': { post: { summary: 'Revoke active session refresh tokens', tags: ['Auth'] } },
      '/api/auth/me': { get: { summary: 'Current user & profile', security: [{ BearerAuth: [] }], tags: ['Auth'] } },
      '/api/auth/change-password': {
        post: { summary: 'Change authenticated password', security: [{ BearerAuth: [] }], tags: ['Auth'] },
      },
      '/api/auth/forgot-password': { post: { summary: 'Request password reset token', tags: ['Auth'] } },
      '/api/auth/reset-password': { post: { summary: 'Complete password reset with token', tags: ['Auth'] } },
      '/api/catalog': { get: { summary: 'Fetch modes, franchises, and catalog metadata', tags: ['Catalog'] } },
      '/api/teams': { get: { summary: 'List all 10 IPL franchises', tags: ['Teams'] } },
      '/api/teams/{id}': { get: { summary: 'Franchise details, retentions & aggregated stats', tags: ['Teams'] } },
      '/api/players': {
        get: { summary: 'Search and filter auction players', tags: ['Players'] },
        post: { summary: 'Create player record (players:manage permission)', security: [{ BearerAuth: [] }], tags: ['Players'] },
      },
      '/api/players/{id}': {
        get: { summary: 'Player detail profile & statistics', tags: ['Players'] },
        patch: { summary: 'Update player record (players:manage permission)', security: [{ BearerAuth: [] }], tags: ['Players'] },
      },
      '/api/users/me': {
        delete: { summary: 'Permanently delete authenticated user account and scrub personal fields', security: [{ BearerAuth: [] }], tags: ['Users'] },
      },
      '/api/users/profile': {
        get: { summary: 'Get user profile', security: [{ BearerAuth: [] }], tags: ['Users'] },
        put: { summary: 'Update profile preferences', security: [{ BearerAuth: [] }], tags: ['Users'] },
      },
      '/api/users/history': { get: { summary: 'List user auction history', security: [{ BearerAuth: [] }], tags: ['Users'] } },
      '/api/notifications': { get: { summary: 'Fetch user notifications inbox', security: [{ BearerAuth: [] }], tags: ['Notifications'] } },
      '/api/notifications/tokens': {
        post: { summary: 'Register Android/iOS Expo push token', security: [{ BearerAuth: [] }], tags: ['Notifications'] },
        delete: { summary: 'Unregister Expo push token', security: [{ BearerAuth: [] }], tags: ['Notifications'] },
      },
      '/api/feedback': { post: { summary: 'Submit platform feedback or bug report', tags: ['Feedback'] } },
      '/api/auctions/stats': { get: { summary: 'Active, live, and recent auction telemetry', tags: ['Auctions'] } },
      '/api/auctions/activity/stream': { get: { summary: 'Server-Sent Events real-time global auction activity stream', tags: ['Auctions'] } },
      '/api/auctions/public': { get: { summary: 'Public waiting rooms directory', tags: ['Auctions'] } },
      '/api/auctions': { post: { summary: 'Create multiplayer auction room', security: [{ BearerAuth: [] }], tags: ['Auctions'] } },
      '/api/auctions/solo/sync': {
        post: { summary: 'Persist finished offline solo session', security: [{ BearerAuth: [] }], tags: ['Auctions'] },
      },
      '/api/auctions/{id}': { get: { summary: 'Get authoritative room snapshot', tags: ['Auctions'] } },
      '/api/auctions/{id}/join': { post: { summary: 'Join or reconnect to room', security: [{ BearerAuth: [] }], tags: ['Auctions'] } },
      '/api/auctions/{id}/leave': { post: { summary: 'Leave waiting lobby and free slot', security: [{ BearerAuth: [] }], tags: ['Auctions'] } },
      '/api/auctions/{id}/team': { patch: { summary: 'Claim or switch waiting franchise', security: [{ BearerAuth: [] }], tags: ['Auctions'] } },
      '/api/auctions/{id}/kick': { post: { summary: 'Remove/ban participant (host only)', security: [{ BearerAuth: [] }], tags: ['Auctions'] } },
      '/api/auctions/{id}/settings': { patch: { summary: 'Update room visibility, timer, or cancel room (host only)', security: [{ BearerAuth: [] }], tags: ['Auctions'] } },
      '/api/auctions/{id}/bots': { post: { summary: 'Fill remaining empty franchises with AI bots (host only)', security: [{ BearerAuth: [] }], tags: ['Auctions'] } },
      '/api/auctions/{id}/bots/{participantId}': { delete: { summary: 'Remove an AI bot from waiting lobby (host only)', security: [{ BearerAuth: [] }], tags: ['Auctions'] } },
      '/api/auctions/{id}/messages': { post: { summary: 'Send room chat message', security: [{ BearerAuth: [] }], tags: ['Auctions'] } },
      '/api/auctions/{id}/start': { post: { summary: 'Start live auction (host only)', security: [{ BearerAuth: [] }], tags: ['Auctions'] } },
      '/api/auctions/{id}/bid': { post: { summary: 'Place idempotent server-validated bid', security: [{ BearerAuth: [] }], tags: ['Bidding'] } },
      '/api/auctions/{id}/pass': { post: { summary: 'Vote pass on active lot', security: [{ BearerAuth: [] }], tags: ['Bidding'] } },
      '/api/auctions/{id}/pause': { post: { summary: 'Pause or resume auction (host only)', security: [{ BearerAuth: [] }], tags: ['Bidding'] } },
      '/api/auctions/{id}/claim-host': { post: { summary: 'Claim acting host after creator 5-min offline recovery window', security: [{ BearerAuth: [] }], tags: ['Bidding'] } },
      '/api/auctions/{id}/end': { post: { summary: 'End auction early (host only)', security: [{ BearerAuth: [] }], tags: ['Bidding'] } },
      '/api/auctions/{id}/ai-rating': {
        get: { summary: 'Get cached squad tactical rating', tags: ['Auctions'] },
        post: { summary: 'Generate squad tactical rating (host only)', security: [{ BearerAuth: [] }], tags: ['Auctions'] },
      },
      '/api/admin/overview': { get: { summary: 'Platform overview KPIs', security: [{ BearerAuth: [] }], tags: ['Admin'] } },
      '/api/admin/auctions': { get: { summary: 'Admin auction list', security: [{ BearerAuth: [] }], tags: ['Admin'] } },
      '/api/admin/feedbacks': { get: { summary: 'Admin feedback triage list', security: [{ BearerAuth: [] }], tags: ['Admin'] } },
      '/api/admin/users': { get: { summary: 'User list & RBAC roles', security: [{ BearerAuth: [] }], tags: ['Admin'] } },
      '/api/admin/audit-logs': { get: { summary: 'Security audit trail', security: [{ BearerAuth: [] }], tags: ['Admin'] } },
    },
  };
}

export function renderDocsHtml() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>IPL Auction API Docs</title>
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #090d16; color: #e2e8f0; margin: 0; padding: 32px; }
    .wrap { max-width: 960px; margin: 0 auto; }
    h1 { color: #f8fafc; margin-bottom: 6px; }
    .sub { color: #94a3b8; margin-bottom: 24px; font-size: 14px; }
    .card { background: #111827; border: 1px solid #1e293b; border-radius: 12px; padding: 16px 20px; margin-bottom: 12px; }
    .row { display: flex; align-items: center; gap: 12px; margin-bottom: 6px; flex-wrap: wrap; }
    .method { font-weight: 800; font-size: 11px; padding: 3px 8px; border-radius: 6px; text-transform: uppercase; }
    .get { background: #064e3b; color: #34d399; }
    .post { background: #1e3a8a; color: #93c5fd; }
    .patch, .put { background: #78350f; color: #fcd34d; }
    .delete { background: #7f1d1d; color: #fca5a5; }
    code { font-family: ui-monospace, monospace; color: #f8fafc; font-size: 13px; }
    .tag { font-size: 11px; color: #94a3b8; margin-left: auto; }
    .desc { font-size: 13px; color: #cbd5e1; }
    a { color: #60a5fa; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>IPL Auction — Independent Backend API</h1>
    <p class="sub">OpenAPI 3.0 Spec: <a href="/api/openapi.json">/api/openapi.json</a> • WebSocket Hub: <code>/ws?token=&lt;JWT&gt;&amp;roomId=&lt;CODE&gt;</code></p>
    <div id="endpoints">Loading specification...</div>
  </div>
  <script>
    fetch('/api/openapi.json').then(r => r.json()).then(spec => {
      const root = document.getElementById('endpoints');
      root.textContent = '';
      Object.entries(spec.paths || {}).forEach(([path, ops]) => {
        Object.entries(ops).forEach(([method, meta]) => {
          const el = document.createElement('div');
          el.className = 'card';
          const row = document.createElement('div');
          row.className = 'row';
          const methodBadge = document.createElement('span');
          methodBadge.className = 'method ' + String(method || '').replace(/[^a-z]/gi, '');
          methodBadge.textContent = String(method || '');
          const codeEl = document.createElement('code');
          codeEl.textContent = String(path || '');
          const tagEl = document.createElement('span');
          tagEl.className = 'tag';
          tagEl.textContent = String((meta.tags || [])[0] || '');
          row.appendChild(methodBadge);
          row.appendChild(codeEl);
          row.appendChild(tagEl);
          const descEl = document.createElement('div');
          descEl.className = 'desc';
          descEl.textContent = String(meta.summary || '') + (meta.security ? ' 🔒 Bearer JWT' : '');
          el.appendChild(row);
          el.appendChild(descEl);
          root.appendChild(el);
        });
      });
    });
  </script>
</body>
</html>`;
}
