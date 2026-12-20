import React, { useCallback, useEffect, useState } from 'react';
import { Download, Printer, Send } from 'lucide-react';
import { adminApi, hasPermission } from '../../lib/adminApi';

// ── 1. Notifications & Announcements ─────────────────────────────────────────
export function NotificationsAdminView({ refreshNonce = 0, onToast }) {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ title: '', body: '', severity: 'info', targetAudience: 'all', status: 'published' });
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await adminApi.listAnnouncements();
      setItems(res.data || []);
    } catch (err) {
      setError(err?.message || 'Failed to load announcements.');
    }
  }, []);

  useEffect(() => { void load(); }, [load, refreshNonce]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSending(true);
    setError('');
    try {
      const res = await adminApi.createAnnouncement(form);
      onToast?.(form.status === 'published' ? `Published to ${res.deliveredCount || 0} user(s).` : 'Draft saved.');
      setForm({ title: '', body: '', severity: 'info', targetAudience: 'all', status: 'published' });
      await load();
    } catch (err) {
      setError(err?.message || 'Failed to publish announcement.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5">
      <form onSubmit={handleSubmit} className="rounded-2xl bg-[#0c0d10] border border-white/10 p-5 space-y-3 text-xs">
        <h2 className="text-xs font-black uppercase tracking-wider text-white">Create Announcement</h2>
        {error && <div role="alert" className="text-red-400 font-bold">{error}</div>}
        <input required minLength={3} placeholder="Title..." value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white" />
        <textarea required minLength={5} rows={3} placeholder="Announcement message..." value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white" />
        <div className="flex flex-wrap gap-2">
          <select aria-label="Severity" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })} className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white">
            <option value="info">Info</option><option value="success">Success</option><option value="warning">Warning</option><option value="critical">Critical</option>
          </select>
          <select aria-label="Audience" value={form.targetAudience} onChange={(e) => setForm({ ...form, targetAudience: e.target.value })} className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white">
            <option value="all">All Active Users</option><option value="registered">Registered Only</option><option value="guests">Guests Only</option><option value="admins">Admins & Moderators</option>
          </select>
          <select aria-label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white">
            <option value="published">Publish Now</option><option value="draft">Save Draft</option>
          </select>
          <button type="submit" disabled={sending} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-black font-bold cursor-pointer disabled:opacity-50"><Send size={13} /> {sending ? 'Saving...' : 'Submit'}</button>
        </div>
      </form>

      <div className="rounded-2xl bg-[#0c0d10] border border-white/10 p-5 space-y-2 text-xs">
        <h2 className="text-xs font-black uppercase tracking-wider text-white mb-3">Announcement History</h2>
        {items.length === 0 ? <p className="text-slate-400">No announcements yet.</p> : items.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-white/5 border border-white/10">
            <div>
              <div className="font-bold text-white">{a.title}</div>
              <div className="text-slate-400 text-[11px]">{a.body}</div>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-white/10 text-amber-400">{a.status}</span>
              {a.status === 'draft' && (
                <button type="button" onClick={async () => { await adminApi.updateAnnouncement(a.id, { status: 'published' }); onToast?.('Announcement published.'); await load(); }} className="text-[11px] text-emerald-400 font-bold cursor-pointer">Publish</button>
              )}
              {a.status !== 'disabled' && (
                <button type="button" onClick={async () => { await adminApi.updateAnnouncement(a.id, { status: 'disabled' }); await load(); }} className="text-[11px] text-red-400 font-bold cursor-pointer">Disable</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── 2. Reports & Exports ─────────────────────────────────────────────────────
const REPORT_TYPES = [
  { id: 'users', label: 'User Report' },
  { id: 'players', label: 'Player Report' },
  { id: 'teams', label: 'Team Virtual Spending' },
  { id: 'auctions', label: 'Auction Report' },
  { id: 'sold-players', label: 'Sold Players Report' },
  { id: 'unsold-players', label: 'Unsold Players Report' },
  { id: 'ai-performance', label: 'AI Performance Report' },
  { id: 'admin-activity', label: 'Admin Activity Report' },
];

export function ReportsExportView({ user }) {
  const [selected, setSelected] = useState('players');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const canExport = hasPermission(user, 'reports.export');

  const load = useCallback(async (type) => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.getReport(type);
      setReport(res);
    } catch (err) {
      setError(err?.message || 'Failed to generate report.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(selected); }, [selected, load]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[#0c0d10] border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
        <select aria-label="Select report type" value={selected} onChange={(e) => setSelected(e.target.value)} className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white">
          {REPORT_TYPES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
        <div className="flex gap-2">
          {canExport && (
            <button type="button" onClick={() => adminApi.exportReportCsv(selected).catch((e) => setError(e.message))} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white text-black text-xs font-bold cursor-pointer"><Download size={14} /> Export CSV</button>
          )}
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-bold text-slate-200 cursor-pointer"><Printer size={14} /> Print / PDF</button>
        </div>
      </div>
      {error && <div role="alert" className="text-red-400 text-xs font-bold">{error}</div>}
      <p className="text-[11px] text-slate-400">Note: All auction spending amounts are <strong>virtual INR Crore (Cr) values</strong>, not real-money revenue.</p>
      <div className="rounded-2xl bg-[#0c0d10] border border-white/10 overflow-x-auto">
        {loading ? <p className="p-8 text-center text-xs text-slate-400">Generating preview...</p> : report && (
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="border-b border-white/10 text-[10px] uppercase text-slate-400">
              <tr>{report.headers.map((h) => <th key={h} className="p-3">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {report.rows.slice(0, 40).map((row, i) => (
                <tr key={i}>{report.headers.map((h) => <td key={h} className="p-3 text-slate-300 font-mono text-[11px]">{String(row[h] ?? '')}</td>)}</tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ── 3. Audit Logs ────────────────────────────────────────────────────────────
export function AuditLogsView({ refreshNonce = 0 }) {
  const [logs, setLogs] = useState([]);
  const [q, setQ] = useState('');
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    adminApi.searchAuditLogs({ q, action, from, to, page, limit: 25 })
      .then((res) => {
        if (!active) return;
        setLogs(res.data || []);
        setPagination(res.pagination || { page: 1, totalPages: 1, total: 0 });
        setError('');
      })
      .catch((err) => {
        if (active) setError(err?.message || 'Failed to load audit logs.');
      });
    return () => { active = false; };
  }, [q, action, from, to, page, refreshNonce]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[#0c0d10] border border-white/10 p-4 flex flex-wrap gap-2.5 items-center">
        <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search actor, target, or action..." className="w-full sm:w-64 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white" />
        <input type="text" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} placeholder="Filter action..." className="w-full sm:w-40 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white" />
        <input type="date" aria-label="Audit logs from date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className="px-2.5 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white" />
        <input type="date" aria-label="Audit logs to date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className="px-2.5 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white" />
        <button type="button" onClick={() => adminApi.exportAuditLogsCsv({ q, action, from, to }).catch((e) => setError(e.message))} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white text-black text-xs font-bold cursor-pointer ml-auto"><Download size={13} /> CSV</button>
      </div>
      {error && <div role="alert" className="text-red-400 text-xs font-bold">{error}</div>}
      <div className="rounded-2xl bg-[#0c0d10] border border-white/10 overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-xs">
          <thead className="border-b border-white/10 text-[10px] uppercase text-slate-400">
            <tr><th className="p-3">Time</th><th className="p-3">Action</th><th className="p-3">Target</th><th className="p-3">Actor</th><th className="p-3">Result</th><th className="p-3">Diff</th></tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {logs.length === 0 ? <tr><td colSpan={6} className="p-8 text-center text-slate-400">No audit entries found.</td></tr> : logs.map((l) => (
              <React.Fragment key={l.id}>
                <tr>
                  <td className="p-3 text-slate-400 whitespace-nowrap">{new Date(l.created_at).toLocaleString()}</td>
                  <td className="p-3 font-mono font-bold text-white">{l.action}</td>
                  <td className="p-3 text-slate-300 font-mono">{l.target_type}: {l.target_id || '—'}</td>
                  <td className="p-3 text-slate-400 font-mono">{l.actor_user_id || 'system'}</td>
                  <td className="p-3"><span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-400">{l.result || 'success'}</span></td>
                  <td className="p-3">
                    {(l.before_state || l.after_state) && (
                      <button type="button" onClick={() => setExpandedId(expandedId === l.id ? null : l.id)} className="text-amber-400 font-bold cursor-pointer">
                        {expandedId === l.id ? 'Hide' : 'View'}
                      </button>
                    )}
                  </td>
                </tr>
                {expandedId === l.id && (
                  <tr>
                    <td colSpan={6} className="p-3 bg-white/[0.02] font-mono text-[11px] text-slate-300">
                      Before: {JSON.stringify(l.before_state || {})} | After: {JSON.stringify(l.after_state || {})}
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex justify-between items-center text-xs text-slate-400">
        <span>Page {pagination.page} / {pagination.totalPages}</span>
        <div className="flex gap-2">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 disabled:opacity-40 cursor-pointer">Prev</button>
          <button type="button" disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 disabled:opacity-40 cursor-pointer">Next</button>
        </div>
      </div>
    </div>
  );
}

// ── 4. System Health (Read-Only, Zero Secrets) ───────────────────────────────
export function SystemHealthView({ refreshNonce = 0 }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    adminApi.getSystemHealth()
      .then((res) => { if (active) { setData(res); setError(''); } })
      .catch((err) => { if (active) setError(err?.message || 'Failed to load system health.'); });
    return () => { active = false; };
  }, [refreshNonce]);

  if (error) return <div role="alert" className="text-red-400 text-xs font-bold">{error}</div>;
  if (!data) return <p className="text-xs text-slate-400 py-8 text-center">Probing system health...</p>;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Backend Status', val: String(data.status || 'ok').toUpperCase() },
          { label: 'DB Latency', val: `${data.database?.latencyMs ?? 0} ms` },
          { label: 'Memory (RSS / Heap)', val: `${data.memory?.rssMb ?? 0} / ${data.memory?.heapUsedMb ?? 0} MB` },
          { label: 'Uptime', val: `${data.uptimeSec ?? 0}s` },
          { label: 'WS Clients', val: String(data.websocket?.connectedClients ?? 0) },
          { label: 'Active WS Rooms', val: String(data.websocket?.activeRoomsSubscribed ?? 0) },
          { label: 'Node Runtime', val: data.nodeVersion || '—' },
          { label: 'Environment', val: data.environment || '—' },
        ].map((c) => (
          <div key={c.label} className="rounded-2xl bg-[#0c0d10] border border-white/10 p-4">
            <div className="text-base font-black text-white">{c.val}</div>
            <div className="text-[11px] text-slate-400">{c.label}</div>
          </div>
        ))}
      </div>
      <div className="rounded-2xl bg-[#0c0d10] border border-white/10 p-5 text-xs space-y-2">
        <h2 className="text-xs font-black uppercase text-white">Latest Applied Migrations</h2>
        {(data.database?.latestMigrations || []).map((m) => (
          <div key={m.version} className="flex justify-between py-1.5 border-b border-white/10 last:border-0">
            <span className="font-mono text-slate-200">{m.version}</span>
            <span className="text-slate-400">{new Date(m.applied_at).toLocaleString()}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── 5. Permissions Matrix (Super Admin Protected) ────────────────────────────
export function PermissionsMatrixView({ onToast }) {
  const [matrix, setMatrix] = useState(null);
  const [error, setError] = useState('');

  const reloadPermissions = useCallback(async () => {
    try {
      const res = await adminApi.getPermissions();
      setMatrix(res);
      setError('');
    } catch (err) {
      setError(err?.message || 'Permission matrix requires Super Admin access.');
    }
  }, []);

  useEffect(() => {
    let active = true;
    adminApi.getPermissions()
      .then((res) => { if (active) { setMatrix(res); setError(''); } })
      .catch((err) => { if (active) setError(err?.message || 'Permission matrix requires Super Admin access.'); });
    return () => { active = false; };
  }, []);

  const togglePerm = async (roleId, permId) => {
    if (!matrix || roleId === 'super_admin') return;
    const cur = new Set(matrix.assignments[roleId] || []);
    if (cur.has(permId)) cur.delete(permId);
    else cur.add(permId);
    try {
      await adminApi.updateRolePermissions(roleId, Array.from(cur));
      onToast?.(`Updated permissions for ${roleId}.`);
      await reloadPermissions();
    } catch (err) {
      setError(err?.message || 'Could not update role permissions.');
    }
  };

  if (error && !matrix) return <div role="alert" className="text-red-400 text-xs font-bold">{error}</div>;
  if (!matrix) return <p className="text-xs text-slate-400 py-8 text-center">Loading permission matrix...</p>;

  return (
    <div className="space-y-4">
      {error && <div role="alert" className="text-red-400 text-xs font-bold">{error}</div>}
      <div className="rounded-2xl bg-[#0c0d10] border border-white/10 overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead className="border-b border-white/10 text-[10px] uppercase text-slate-400">
            <tr>
              <th className="p-3">Permission</th>
              {matrix.roles.map((r) => <th key={r.id} className="p-3 text-center">{r.id}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {matrix.permissions.map((p) => (
              <tr key={p.id}>
                <td className="p-3 font-mono text-white">{p.id}</td>
                {matrix.roles.map((r) => {
                  const checked = (matrix.assignments[r.id] || []).includes(p.id);
                  return (
                    <td key={r.id} className="p-3 text-center">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={r.id === 'super_admin'}
                        aria-label={`${r.id} ${p.id}`}
                        onChange={() => togglePerm(r.id, p.id)}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── 6. Application Settings (Allowlisted Keys) ───────────────────────────────
export function SettingsAdminView({ refreshNonce = 0, onToast }) {
  const [settings, setSettings] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [error, setError] = useState('');

  const reloadSettings = useCallback(async () => {
    try {
      const res = await adminApi.listSettings();
      const rows = res.data || [];
      setSettings(rows);
      const next = {};
      rows.forEach((r) => { next[r.key] = JSON.stringify(r.value); });
      setDrafts(next);
      setError('');
    } catch (err) {
      setError(err?.message || 'Failed to load settings.');
    }
  }, []);

  useEffect(() => {
    let active = true;
    adminApi.listSettings()
      .then((res) => {
        if (!active) return;
        const rows = res.data || [];
        setSettings(rows);
        const next = {};
        rows.forEach((r) => { next[r.key] = JSON.stringify(r.value); });
        setDrafts(next);
        setError('');
      })
      .catch((err) => { if (active) setError(err?.message || 'Failed to load settings.'); });
    return () => { active = false; };
  }, [refreshNonce]);

  const saveKey = async (key, description) => {
    try {
      const parsed = JSON.parse(drafts[key] || '{}');
      await adminApi.updateSetting(key, parsed, description);
      onToast?.(`Saved setting "${key}".`);
      await reloadSettings();
    } catch (err) {
      setError(err?.message || `Invalid JSON or save failed for ${key}.`);
    }
  };

  return (
    <div className="space-y-4">
      {error && <div role="alert" className="text-red-400 text-xs font-bold">{error}</div>}
      {settings.map((s) => (
        <div key={s.key} className="rounded-2xl bg-[#0c0d10] border border-white/10 p-5 space-y-2 text-xs">
          <div className="flex flex-wrap justify-between gap-2">
            <span className="font-mono font-bold text-white">{s.key}</span>
            <span className="text-slate-400">{s.description}</span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={drafts[s.key] || ''}
              onChange={(e) => setDrafts({ ...drafts, [s.key]: e.target.value })}
              aria-label={`Value for ${s.key}`}
              className="flex-1 px-3 py-2 rounded-xl bg-white/5 border border-white/10 font-mono text-white"
            />
            <button type="button" onClick={() => saveKey(s.key, s.description)} className="px-4 py-2 rounded-xl bg-white text-black font-bold cursor-pointer">Save</button>
          </div>
        </div>
      ))}
    </div>
  );
}
