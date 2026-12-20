import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Ban, CheckCircle2, X } from 'lucide-react';
import { adminApi, hasPermission } from '../../lib/adminApi';

const ROLES = ['user', 'support', 'analyst', 'moderator', 'admin', 'super_admin'];

export default function UserManagementView({ user, refreshNonce = 0, onToast }) {
  const [users, setUsers] = useState([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState(null);
  const [suspendTarget, setSuspendTarget] = useState(null);
  const [suspendReason, setSuspendReason] = useState('');

  const canModerate = hasPermission(user, 'users.moderate');
  const canManageAdmins = hasPermission(user, 'admins.manage');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.listUsers();
      setUsers(res.data || []);
    } catch (err) {
      setError(err?.message || 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshNonce]);

  const filtered = users.filter((u) => {
    const term = q.trim().toLowerCase();
    if (!term) return true;
    return (
      String(u.display_name || '').toLowerCase().includes(term) ||
      String(u.email || '').toLowerCase().includes(term) ||
      String(u.id || '').toLowerCase().includes(term)
    );
  });

  const handleOpenDetail = async (id) => {
    try {
      const res = await adminApi.getUserDetail(id);
      setDetail(res.data);
    } catch (err) {
      setError(err?.message || 'Failed to load user profile.');
    }
  };

  const handleRoleChange = async (id, role) => {
    try {
      await adminApi.changeUserRole(id, role);
      onToast?.(`Role updated to ${role}.`);
      await load();
    } catch (err) {
      setError(err?.message || 'Could not update role.');
    }
  };

  const handleSuspendSubmit = async (e) => {
    e.preventDefault();
    if (!suspendTarget || suspendReason.trim().length < 3) return;
    try {
      await adminApi.suspendUser(suspendTarget.id, suspendReason.trim());
      onToast?.(`Suspended ${suspendTarget.display_name}.`);
      setSuspendTarget(null);
      setSuspendReason('');
      await load();
    } catch (err) {
      setError(err?.message || 'Failed to suspend user.');
    }
  };

  const handleReactivate = async (u) => {
    try {
      await adminApi.reactivateUser(u.id);
      onToast?.(`Reactivated ${u.display_name}.`);
      await load();
    } catch (err) {
      setError(err?.message || 'Failed to reactivate user.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[#0c0d10] border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search users"
          placeholder="Search username, email, or user ID..."
          className="w-full sm:w-80 px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white"
        />
        <span className="text-xs text-slate-400 font-semibold">{filtered.length} user(s)</span>
      </div>

      {error && <div role="alert" className="rounded-xl bg-[#0c0d10] border border-red-500/30 p-3 text-xs font-bold text-red-400">{error}</div>}

      <div className="rounded-2xl bg-[#0c0d10] border border-white/10 overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400">
            <tr>
              <th className="p-3">User</th>
              <th className="p-3">Type</th>
              <th className="p-3">Role</th>
              <th className="p-3">Status</th>
              <th className="p-3">Joined</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {loading ? (
              <tr><td colSpan={6} className="p-8 text-center text-slate-400">Loading users...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={6} className="p-8 text-center text-slate-400">No users found.</td></tr>
            ) : filtered.map((u) => (
              <tr key={u.id} className="hover:bg-white/[0.02]">
                <td className="p-3">
                  <div className="font-bold text-white">{u.display_name}</div>
                  <div className="text-[11px] text-slate-400 font-mono">{u.email || u.id}</div>
                </td>
                <td className="p-3 text-slate-300">{u.is_guest ? 'Guest' : (u.auth_provider || 'Local')}</td>
                <td className="p-3">
                  {canManageAdmins ? (
                    <select
                      aria-label={`Role for ${u.display_name}`}
                      value={u.role_id || 'user'}
                      onChange={(e) => handleRoleChange(u.id, e.target.value)}
                      className="px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-[11px] text-white"
                    >
                      {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-bold uppercase text-amber-400">
                      {u.role_id || 'user'}
                    </span>
                  )}
                </td>
                <td className="p-3">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${u.is_active ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'}`}>
                    {u.is_active ? 'Active' : 'Suspended'}
                  </span>
                </td>
                <td className="p-3 text-slate-400">{new Date(u.created_at).toLocaleDateString()}</td>
                <td className="p-3 text-right">
                  <div className="inline-flex gap-1.5">
                    <button type="button" onClick={() => handleOpenDetail(u.id)} aria-label={`Inspect ${u.display_name}`} className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"><Eye size={14} /></button>
                    {canModerate && u.id !== user?.id && (
                      u.is_active ? (
                        <button type="button" onClick={() => { setSuspendTarget(u); setSuspendReason(''); }} aria-label={`Suspend ${u.display_name}`} className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 cursor-pointer"><Ban size={14} /></button>
                      ) : (
                        <button type="button" onClick={() => handleReactivate(u)} aria-label={`Reactivate ${u.display_name}`} className="p-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 cursor-pointer"><CheckCircle2 size={14} /></button>
                      )
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {detail && (
        <div role="dialog" aria-modal="true" aria-label="User detail" className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) setDetail(null); }}>
          <div className="w-full max-w-lg rounded-2xl bg-[#0c0d10] border border-white/15 p-6 space-y-4 text-xs max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black uppercase text-white">{detail.display_name}</h2>
              <button type="button" aria-label="Close detail" onClick={() => setDetail(null)} className="p-1 text-slate-400 hover:text-white cursor-pointer"><X size={16} /></button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-slate-300">
              <div>ID: <span className="font-mono text-white">{detail.id}</span></div>
              <div>Status: <strong className={detail.is_active ? 'text-emerald-400' : 'text-red-400'}>{detail.is_active ? 'Active' : 'Suspended'}</strong></div>
              <div>Roles: <strong className="text-amber-400">{(detail.roles || []).join(', ') || 'user'}</strong></div>
              <div>Fav Team: <strong className="text-white">{detail.favorite_team_id || 'MI'}</strong></div>
              {detail.suspended_reason && <div className="col-span-2 text-red-400">Reason: {detail.suspended_reason}</div>}
            </div>
            <div>
              <h3 className="font-black uppercase text-[11px] text-slate-400 mb-2">Recent Auction History</h3>
              {(detail.history || []).length === 0 ? (
                <p className="text-slate-400">No auction participations recorded.</p>
              ) : (
                <div className="space-y-1.5">
                  {detail.history.map((h, i) => (
                    <div key={`${h.auction_id}-${i}`} className="flex items-center justify-between px-3 py-2 rounded-lg bg-white/5 border border-white/10">
                      <span><strong className="font-mono text-white">{h.auction_id}</strong> ({h.team_id})</span>
                      <span className="text-amber-400 font-mono">₹{Number(h.spent_cr || 0).toFixed(1)} Cr • {h.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {suspendTarget && (
        <div role="dialog" aria-modal="true" aria-label="Suspend user" className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) setSuspendTarget(null); }}>
          <form onSubmit={handleSuspendSubmit} className="w-full max-w-sm rounded-2xl bg-[#0c0d10] border border-red-500/30 p-6 space-y-4 text-xs">
            <h2 className="text-sm font-black uppercase text-white">Suspend {suspendTarget.display_name}</h2>
            <p className="text-slate-400">This revokes active refresh sessions immediately and logs an audit entry.</p>
            <input
              required
              minLength={3}
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              placeholder="Moderation reason..."
              className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSuspendTarget(null)} className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 font-bold cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-red-600 text-white font-bold cursor-pointer">Suspend</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
