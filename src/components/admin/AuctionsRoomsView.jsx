import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Pause, XCircle, Trash2, X } from 'lucide-react';
import { adminApi, hasPermission } from '../../lib/adminApi';

export default function AuctionsRoomsView({ mode = 'auctions', user, refreshNonce = 0, onToast }) {
  const [items, setItems] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState(null);

  const canModAuction = hasPermission(user, 'auctions.moderate');
  const canModRoom = hasPermission(user, 'rooms.moderate');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (mode === 'rooms') {
        const res = await adminApi.listRooms(statusFilter);
        setItems(res.data || []);
      } else {
        const res = await adminApi.listAuctions();
        setItems(res.auctions || []);
      }
    } catch (err) {
      setError(err?.message || `Failed to load ${mode}.`);
    } finally {
      setLoading(false);
    }
  }, [mode, statusFilter]);

  useEffect(() => {
    void load();
  }, [load, refreshNonce]);

  const filtered = items.filter((a) => {
    if (mode === 'auctions' && statusFilter !== 'all' && a.status !== statusFilter) return false;
    const term = q.trim().toLowerCase();
    if (!term) return true;
    return String(a.id).toLowerCase().includes(term) || String(a.host_name || '').toLowerCase().includes(term);
  });

  const handleInspect = async (id) => {
    try {
      const res = await adminApi.getAuctionDetail(id);
      setDetail(res);
    } catch (err) {
      setError(err?.message || 'Could not load auction details.');
    }
  };

  const handleModerate = async (id, action) => {
    try {
      await adminApi.moderateAuction(id, action, `Moderated from Admin Console (${action})`);
      onToast?.(`Auction ${id} updated (${action}).`);
      await load();
    } catch (err) {
      setError(err?.message || 'Moderation failed.');
    }
  };

  const handleCloseRoom = async (id) => {
    try {
      await adminApi.closeRoom(id);
      onToast?.(`Room ${id} closed.`);
      await load();
    } catch (err) {
      setError(err?.message || 'Could not close room.');
    }
  };

  const handleDelete = async (id) => {
    try {
      await adminApi.deleteAuction(id);
      onToast?.(`Auction ${id} removed.`);
      await load();
    } catch (err) {
      setError(err?.message || 'Failed to delete auction.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[#0c0d10] border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label={`Search ${mode}`}
          placeholder="Search room code or host..."
          className="w-full sm:w-72 px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white"
        />
        <select aria-label="Filter status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white">
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="waiting">Waiting</option>
          <option value="paused">Paused</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
          <option value="expired">Expired</option>
        </select>
      </div>

      {error && <div role="alert" className="rounded-xl bg-[#0c0d10] border border-red-500/30 p-3 text-xs font-bold text-red-400">{error}</div>}

      <div className="rounded-2xl bg-[#0c0d10] border border-white/10 overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400">
            <tr>
              <th className="p-3">Room Code</th>
              <th className="p-3">Host</th>
              <th className="p-3">Type</th>
              <th className="p-3">Status</th>
              <th className="p-3">{mode === 'rooms' ? 'Participants / WS' : 'Visibility'}</th>
              <th className="p-3">Created</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {loading ? (
              <tr><td colSpan={7} className="p-8 text-center text-slate-400">Loading {mode}...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={7} className="p-8 text-center text-slate-400">No {mode} found.</td></tr>
            ) : filtered.map((a) => (
              <tr key={a.id} className="hover:bg-white/[0.02]">
                <td className="p-3 font-mono font-bold text-white">{a.id}</td>
                <td className="p-3 text-slate-300">{a.host_name}</td>
                <td className="p-3 uppercase text-slate-300">{a.auction_type}</td>
                <td className="p-3">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-white/5 border border-white/10 text-amber-400">{a.status}</span>
                </td>
                <td className="p-3 text-slate-300">
                  {mode === 'rooms'
                    ? `${a.participantCount || 0} (${a.botCount || 0} AI) • ${a.activeConnections || 0} WS`
                    : (a.is_public ? 'Public' : 'Private')}
                </td>
                <td className="p-3 text-slate-400">{new Date(a.created_at).toLocaleDateString()}</td>
                <td className="p-3 text-right">
                  <div className="inline-flex gap-1.5">
                    <button type="button" onClick={() => handleInspect(a.id)} aria-label={`Inspect ${a.id}`} className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"><Eye size={14} /></button>
                    {mode === 'auctions' && canModAuction && ['active', 'waiting'].includes(a.status) && (
                      <button type="button" onClick={() => handleModerate(a.id, 'pause')} aria-label={`Pause ${a.id}`} className="p-1.5 rounded-lg bg-amber-500/10 text-amber-400 cursor-pointer"><Pause size={14} /></button>
                    )}
                    {mode === 'rooms' && canModRoom && ['waiting', 'paused'].includes(a.status) && (
                      <button type="button" onClick={() => handleCloseRoom(a.id)} aria-label={`Close room ${a.id}`} className="p-1.5 rounded-lg bg-amber-500/10 text-amber-400 cursor-pointer"><XCircle size={14} /></button>
                    )}
                    {mode === 'auctions' && canModAuction && (
                      <button type="button" onClick={() => handleDelete(a.id)} aria-label={`Delete ${a.id}`} className="p-1.5 rounded-lg bg-red-500/10 text-red-400 cursor-pointer"><Trash2 size={14} /></button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {detail && (
        <div role="dialog" aria-modal="true" aria-label={`Auction ${detail.auction.id}`} className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) setDetail(null); }}>
          <div className="w-full max-w-2xl rounded-2xl bg-[#0c0d10] border border-white/15 p-6 space-y-4 text-xs max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black uppercase text-white">Room {detail.auction.id} — {detail.auction.status}</h2>
              <button type="button" aria-label="Close detail" onClick={() => setDetail(null)} className="p-1 text-slate-400 hover:text-white cursor-pointer"><X size={16} /></button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="p-2.5 rounded-xl bg-white/5">Participants: <strong className="text-white">{detail.participants.length}</strong></div>
              <div className="p-2.5 rounded-xl bg-white/5">Bids: <strong className="text-white">{detail.bids.length}</strong></div>
              <div className="p-2.5 rounded-xl bg-white/5">Results: <strong className="text-white">{detail.results.length}</strong></div>
              <div className="p-2.5 rounded-xl bg-white/5">Purse: <strong className="text-amber-400">₹{detail.auction.budget_cr} Cr</strong></div>
            </div>
            <div className="space-y-1.5">
              <h3 className="text-[11px] font-black uppercase text-slate-400">Franchises</h3>
              {detail.participants.map((p) => (
                <div key={p.id} className="flex justify-between px-3 py-2 rounded-lg bg-white/5 border border-white/10">
                  <span><strong className="text-white">{p.team_id}</strong> — {p.participant_name} {p.is_bot ? '(AI)' : ''}</span>
                  <span className="font-mono text-amber-400">Left ₹{Number(p.budget_remaining_cr).toFixed(2)} Cr • {p.squad_count} players</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
