import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Edit3, Archive, RotateCcw, Eye, X } from 'lucide-react';
import { adminApi, hasPermission } from '../../lib/adminApi';

const EMPTY_TEAM = {
  id: '',
  shortName: '',
  fullName: '',
  botCoachName: 'AI Manager',
  primaryColor: '#1D4ED8',
  accentColor: '#D4AF37',
  textColor: '#FFFFFF',
  logoPath: '',
  slogan: '',
};

export default function TeamManagementView({ user, refreshNonce = 0, onToast }) {
  const [teams, setTeams] = useState([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalMode, setModalMode] = useState(null);
  const [form, setForm] = useState(EMPTY_TEAM);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState(null);

  const openDetail = async (id) => {
    try {
      const res = await adminApi.getTeamDetail(id);
      setDetail(res);
    } catch (err) {
      setError(err?.message || 'Failed to load team details.');
    }
  };

  const canManage = hasPermission(user, 'teams.manage');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.listTeams();
      setTeams(res.data || []);
    } catch (err) {
      setError(err?.message || 'Failed to load teams.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshNonce]);

  const filtered = teams.filter((t) => {
    const term = q.trim().toLowerCase();
    if (!term) return true;
    return (
      String(t.id).toLowerCase().includes(term) ||
      String(t.full_name || '').toLowerCase().includes(term) ||
      String(t.short_name || '').toLowerCase().includes(term)
    );
  });

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (modalMode === 'edit') {
        await adminApi.updateTeam(form.id, {
          shortName: form.shortName,
          fullName: form.fullName,
          botCoachName: form.botCoachName,
          primaryColor: form.primaryColor,
          accentColor: form.accentColor,
          textColor: form.textColor,
          logoPath: form.logoPath || null,
          slogan: form.slogan || null,
        });
        onToast?.(`Updated team ${form.id}.`);
      } else {
        await adminApi.createTeam({ ...form, id: form.id.toUpperCase(), logoPath: form.logoPath || null, slogan: form.slogan || null });
        onToast?.(`Created team ${form.id.toUpperCase()}.`);
      }
      setModalMode(null);
      await load();
    } catch (err) {
      setError(err?.message || 'Could not save team.');
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async (t) => {
    try {
      if (t.is_archived) await adminApi.restoreTeam(t.id);
      else await adminApi.archiveTeam(t.id);
      onToast?.(`${t.is_archived ? 'Restored' : 'Archived'} ${t.id}.`);
      await load();
    } catch (err) {
      setError(err?.message || 'Could not update team status.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[#0c0d10] border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search teams"
          placeholder="Search franchise ID or name..."
          className="w-full sm:w-72 px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white"
        />
        {canManage && (
          <button
            type="button"
            onClick={() => { setForm(EMPTY_TEAM); setModalMode('add'); }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-black text-xs font-bold cursor-pointer"
          >
            <Plus size={14} /> Add Team
          </button>
        )}
      </div>

      {error && <div role="alert" className="rounded-xl bg-[#0c0d10] border border-red-500/30 p-3 text-xs font-bold text-red-400">{error}</div>}

      {loading ? (
        <p className="text-xs text-slate-400 py-8 text-center">Loading teams...</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((t) => (
            <div key={t.id} className="rounded-2xl bg-[#0c0d10] border border-white/10 p-5 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-11 h-11 rounded-xl flex items-center justify-center font-black text-xs shrink-0 border border-white/15"
                    style={{ backgroundColor: t.primary_color, color: t.text_color }}
                  >
                    {t.short_name || t.id}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-white truncate">{t.full_name}</div>
                    <div className="text-[11px] text-slate-400">
                      ID: {t.id} • {t.is_archived ? 'Archived' : 'Active'}
                    </div>
                  </div>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button type="button" aria-label={`Inspect ${t.id}`} onClick={() => openDetail(t.id)} className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer">
                    <Eye size={14} />
                  </button>
                  {canManage && (
                    <>
                    <button
                      type="button"
                      aria-label={`Edit ${t.id}`}
                      onClick={() => {
                        setForm({
                          id: t.id,
                          shortName: t.short_name || t.id,
                          fullName: t.full_name || '',
                          botCoachName: t.bot_coach_name || 'AI Manager',
                          primaryColor: t.primary_color || '#1D4ED8',
                          accentColor: t.accent_color || '#D4AF37',
                          textColor: t.text_color || '#FFFFFF',
                          logoPath: t.logo_path || '',
                          slogan: t.slogan || '',
                        });
                        setModalMode('edit');
                      }}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      type="button"
                      aria-label={t.is_archived ? `Restore ${t.id}` : `Archive ${t.id}`}
                      onClick={() => toggleArchive(t)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-amber-400 cursor-pointer"
                    >
                      {t.is_archived ? <RotateCcw size={14} /> : <Archive size={14} />}
                    </button>
                    </>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-xs pt-3 border-t border-white/10">
                <div>
                  <div className="font-black text-white">{t.stats?.appearances || 0}</div>
                  <div className="text-[10px] text-slate-400">Auctions</div>
                </div>
                <div>
                  <div className="font-black text-white">{t.stats?.totalPlayersSigned || 0}</div>
                  <div className="text-[10px] text-slate-400">Signed</div>
                </div>
                <div>
                  <div className="font-black text-amber-400">₹{Number(t.stats?.totalSpentCr || 0).toFixed(1)} Cr</div>
                  <div className="text-[10px] text-slate-400">Virtual Spent</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalMode && (
        <div role="dialog" aria-modal="true" aria-label={modalMode === 'edit' ? 'Edit Team' : 'Add Team'} className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) setModalMode(null); }}>
          <form onSubmit={handleSave} className="w-full max-w-md rounded-2xl bg-[#0c0d10] border border-white/15 p-6 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black uppercase text-white">{modalMode === 'edit' ? 'Edit Team' : 'Add Team'}</h2>
              <button type="button" aria-label="Close modal" onClick={() => setModalMode(null)} className="p-1 text-slate-400 hover:text-white cursor-pointer"><X size={16} /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-slate-400">Team ID *</span>
                <input required disabled={modalMode === 'edit'} value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white disabled:opacity-50" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Abbreviation *</span>
                <input required value={form.shortName} onChange={(e) => setForm({ ...form, shortName: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white" />
              </label>
              <label className="space-y-1 col-span-2">
                <span className="text-slate-400">Full Name *</span>
                <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Primary Color</span>
                <input type="color" value={form.primaryColor} onChange={(e) => setForm({ ...form, primaryColor: e.target.value })} className="w-full h-9 rounded-lg bg-white/5 border border-white/10" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Text Color</span>
                <input type="color" value={form.textColor} onChange={(e) => setForm({ ...form, textColor: e.target.value })} className="w-full h-9 rounded-lg bg-white/5 border border-white/10" />
              </label>
              <label className="space-y-1 col-span-2">
                <span className="text-slate-400">Logo Path / URL</span>
                <input value={form.logoPath} onChange={(e) => setForm({ ...form, logoPath: e.target.value })} placeholder="/logos/MI.svg or https://..." className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white" />
              </label>
              <label className="space-y-1 col-span-2">
                <span className="text-slate-400">Slogan</span>
                <input value={form.slogan} onChange={(e) => setForm({ ...form, slogan: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white" />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalMode(null)} className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 font-bold cursor-pointer">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-white text-black font-bold cursor-pointer disabled:opacity-50">{saving ? 'Saving...' : 'Save Team'}</button>
            </div>
          </form>
        </div>
      )}
      {detail && (
        <div role="dialog" aria-modal="true" aria-label={`${detail.team.full_name} details`} className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) setDetail(null); }}>
          <div className="w-full max-w-lg rounded-2xl bg-[#0c0d10] border border-white/15 p-6 space-y-4 text-xs max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black uppercase text-white">{detail.team.full_name} ({detail.team.id})</h2>
              <button type="button" aria-label="Close detail" onClick={() => setDetail(null)} className="p-1 text-slate-400 hover:text-white cursor-pointer"><X size={16} /></button>
            </div>
            <div>
              <h3 className="text-[11px] font-black uppercase text-slate-400 mb-2">Retained Players ({detail.retainedPlayers?.length || 0})</h3>
              {(detail.retainedPlayers || []).length === 0 ? <p className="text-slate-400">No retained players mapped.</p> : (
                <div className="space-y-1.5">
                  {detail.retainedPlayers.map((p) => (
                    <div key={p.id} className="flex justify-between px-3 py-1.5 rounded-lg bg-white/5 border border-white/10">
                      <span className="text-white font-semibold">{p.name} ({p.role})</span>
                      <span className="font-mono text-amber-400">₹{Number(p.retained_price_cr ?? p.base_price_cr ?? 0).toFixed(2)} Cr</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <h3 className="text-[11px] font-black uppercase text-slate-400 mb-2">Recent Auction Appearances</h3>
              {(detail.recentAuctions || []).length === 0 ? <p className="text-slate-400">No auctions yet.</p> : (
                <div className="space-y-1.5">
                  {detail.recentAuctions.map((a, i) => (
                    <div key={`${a.auction_id}-${i}`} className="flex justify-between px-3 py-1.5 rounded-lg bg-white/5 border border-white/10">
                      <span className="font-mono text-white">{a.auction_id} ({a.status})</span>
                      <span className="font-mono text-amber-400">Spent ₹{Number(a.spent_cr || 0).toFixed(1)} Cr • {a.squad_count} players</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
