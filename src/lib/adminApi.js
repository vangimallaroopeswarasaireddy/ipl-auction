import { apiFetch, getAccessToken, API_BASE_URL } from './backendClient';

const ADMIN_ROLE_IDS = ['super_admin', 'admin', 'moderator', 'analyst', 'support'];

export function hasAdminPanelAccess(user, adminEmailEnv) {
  if (!user) return false;
  const roles = Array.isArray(user.roles) ? user.roles : [];
  if (roles.some((r) => ADMIN_ROLE_IDS.includes(r))) return true;
  if (adminEmailEnv && user.email && user.email.trim().toLowerCase() === adminEmailEnv.trim().toLowerCase()) {
    return true;
  }
  return false;
}

export function hasPermission(user, perm) {
  if (!user) return false;
  const roles = Array.isArray(user.roles) ? user.roles : [];
  if (roles.includes('super_admin') || roles.includes('admin')) {
    if (perm === 'admins.manage' && !roles.includes('super_admin')) {
      return Array.isArray(user.permissions) && user.permissions.includes('admins.manage');
    }
    return true;
  }
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  return perms.includes(perm);
}

async function downloadCsv(path, filename) {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error(`Export failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const adminApi = {
  getDashboard: () => apiFetch('/api/admin/dashboard'),
  getAnalytics: (days = 30, range = {}) => {
    const qs = new URLSearchParams({ days: String(days) });
    if (range.from) qs.set('from', range.from);
    if (range.to) qs.set('to', range.to);
    return apiFetch(`/api/admin/analytics?${qs.toString()}`);
  },

  listPlayers: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return apiFetch(`/api/admin/players?${qs.toString()}`);
  },
  createPlayer: (payload) => apiFetch('/api/admin/players', { method: 'POST', body: JSON.stringify(payload) }),
  updatePlayer: (id, payload) => apiFetch(`/api/admin/players/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  archivePlayer: (id) => apiFetch(`/api/admin/players/${encodeURIComponent(id)}/archive`, { method: 'POST' }),
  restorePlayer: (id) => apiFetch(`/api/admin/players/${encodeURIComponent(id)}/restore`, { method: 'POST' }),
  deletePlayer: (id) => apiFetch(`/api/admin/players/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  bulkPlayerStatus: (playerIds, action) => apiFetch('/api/admin/players/bulk-status', { method: 'POST', body: JSON.stringify({ playerIds, action }) }),
  importPlayers: (payload) => apiFetch('/api/admin/players/import', { method: 'POST', body: JSON.stringify(payload) }),
  listImportJobs: () => apiFetch('/api/admin/players/import-jobs'),
  exportPlayersCsv: () => downloadCsv('/api/admin/players/export?format=csv', 'ipl-auction-players.csv'),

  listTeams: () => apiFetch('/api/admin/teams'),
  getTeamDetail: (id) => apiFetch(`/api/admin/teams/${encodeURIComponent(id)}/details`),
  createTeam: (payload) => apiFetch('/api/admin/teams', { method: 'POST', body: JSON.stringify(payload) }),
  updateTeam: (id, payload) => apiFetch(`/api/admin/teams/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  archiveTeam: (id) => apiFetch(`/api/admin/teams/${encodeURIComponent(id)}/archive`, { method: 'POST' }),
  restoreTeam: (id) => apiFetch(`/api/admin/teams/${encodeURIComponent(id)}/restore`, { method: 'POST' }),

  listUsers: () => apiFetch('/api/admin/users'),
  getUserDetail: (id) => apiFetch(`/api/admin/users/${encodeURIComponent(id)}`),
  changeUserRole: (id, role) => apiFetch(`/api/admin/users/${encodeURIComponent(id)}/role`, { method: 'PATCH', body: JSON.stringify({ role }) }),
  suspendUser: (id, reason) => apiFetch(`/api/admin/users/${encodeURIComponent(id)}/suspend`, { method: 'POST', body: JSON.stringify({ reason }) }),
  reactivateUser: (id) => apiFetch(`/api/admin/users/${encodeURIComponent(id)}/reactivate`, { method: 'POST' }),

  listAuctions: () => apiFetch('/api/admin/auctions'),
  getAuctionDetail: (id) => apiFetch(`/api/admin/auctions/${encodeURIComponent(id)}`),
  moderateAuction: (id, action, reason) => apiFetch(`/api/admin/auctions/${encodeURIComponent(id)}/moderate`, { method: 'POST', body: JSON.stringify({ action, reason }) }),
  deleteAuction: (id) => apiFetch(`/api/admin/auctions/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listRooms: (status = 'all') => apiFetch(`/api/admin/rooms?status=${encodeURIComponent(status)}`),
  closeRoom: (id) => apiFetch(`/api/admin/rooms/${encodeURIComponent(id)}/close`, { method: 'POST' }),

  listAiBots: () => apiFetch('/api/admin/ai-bots'),
  updateAiBot: (botName, payload) => apiFetch(`/api/admin/ai-bots/${encodeURIComponent(botName)}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  listAnnouncements: () => apiFetch('/api/admin/announcements'),
  createAnnouncement: (payload) => apiFetch('/api/admin/announcements', { method: 'POST', body: JSON.stringify(payload) }),
  updateAnnouncement: (id, payload) => apiFetch(`/api/admin/announcements/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  listFeedbacks: () => apiFetch('/api/admin/feedbacks'),
  updateFeedback: (id, payload) => apiFetch(`/api/admin/feedbacks/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteFeedback: (id) => apiFetch(`/api/admin/feedbacks/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getReport: (type) => apiFetch(`/api/admin/reports/${encodeURIComponent(type)}?format=json`),
  exportReportCsv: (type) => downloadCsv(`/api/admin/reports/${encodeURIComponent(type)}?format=csv`, `ipl-report-${type}.csv`),

  searchAuditLogs: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return apiFetch(`/api/admin/audit-logs/search?${qs.toString()}`);
  },
  exportAuditLogsCsv: (params = {}) => {
    const qs = new URLSearchParams({ format: 'csv' });
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return downloadCsv(`/api/admin/audit-logs/search?${qs.toString()}`, 'ipl-audit-logs.csv');
  },

  getSystemHealth: () => apiFetch('/api/admin/system-health'),

  listSettings: () => apiFetch('/api/admin/settings'),
  updateSetting: (key, value, description) => apiFetch('/api/admin/settings', { method: 'PATCH', body: JSON.stringify({ key, value, description }) }),

  getPermissions: () => apiFetch('/api/admin/permissions'),
  updateRolePermissions: (roleId, permissionIds) => apiFetch(`/api/admin/permissions/${encodeURIComponent(roleId)}`, { method: 'PUT', body: JSON.stringify({ permissionIds }) }),
};
