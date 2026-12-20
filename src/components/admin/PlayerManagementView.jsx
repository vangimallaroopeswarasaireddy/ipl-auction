import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Upload, Download, Archive, RotateCcw, Edit3, Trash2, Search, X } from 'lucide-react';
import { adminApi, hasPermission } from '../../lib/adminApi';
import { getPlayerAvatar } from '../../lib/auctionDisplay';

const EMPTY_FORM = {
  name: '',
  country: 'IND',
  role: 'Batsman',
  battingStyle: '',
  bowlingStyle: '',
  age: '',
  basePriceCr: '0.5',
  pool: 'General',
  overallRating: '78',
  imageUrl: '',
  isAvailable: true,
  matches: '0',
  runs: '0',
  wickets: '0',
  strikeRate: '0',
  economy: '0',
};

function parseCsvText(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const splitLine = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') { cur += '"'; i += 1; }
        else inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim()); cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = splitLine(lines[0]);
  return lines.slice(1).map((l) => {
    const vals = splitLine(l);
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = vals[idx] ?? ''; });
    return obj;
  });
}

export default function PlayerManagementView({ user, refreshNonce = 0, onToast }) {
  const [players, setPlayers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [q, setQ] = useState('');
  const [role, setRole] = useState('all');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState('price_desc');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalMode, setModalMode] = useState(null); // 'add' | 'edit' | 'import' | null
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [csvFilename, setCsvFilename] = useState('');
  const [csvRows, setCsvRows] = useState([]);
  const [importPreview, setImportPreview] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [deleteCandidate, setDeleteCandidate] = useState(null);
  const [importJobs, setImportJobs] = useState([]);
  const [showJobs, setShowJobs] = useState(false);

  const canCreate = hasPermission(user, 'players.create');
  const canUpdate = hasPermission(user, 'players.update');
  const canArchive = hasPermission(user, 'players.archive');
  const canExport = hasPermission(user, 'reports.export');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.listPlayers({ q, role, status, sort, page, limit: 15 });
      setPlayers(res.data || []);
      setPagination(res.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setError(err?.message || 'Failed to load players.');
    } finally {
      setLoading(false);
    }
  }, [q, role, status, sort, page]);

  useEffect(() => {
    void load();
  }, [load, refreshNonce]);

  useEffect(() => {
    if (!modalMode) return;
    const onKey = (e) => { if (e.key === 'Escape') setModalMode(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalMode]);

  const openAdd = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalMode('add');
  };

  const openEdit = (p) => {
    setEditingId(p.id);
    setForm({
      name: p.name || '',
      country: p.country || 'IND',
      role: p.role || 'Batsman',
      battingStyle: p.batting_style || '',
      bowlingStyle: p.bowling_style || '',
      age: p.age ? String(p.age) : '',
      basePriceCr: String(p.base_price_cr ?? 0.5),
      pool: p.pool || 'General',
      overallRating: String(p.overall_rating ?? 78),
      imageUrl: p.image_url || '',
      isAvailable: p.is_available !== false,
      matches: String(p.matches ?? 0),
      runs: String(p.runs ?? 0),
      wickets: String(p.wickets ?? 0),
      strikeRate: String(p.strike_rate ?? 0),
      economy: String(p.economy ?? 0),
    });
    setModalMode('edit');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = {
        name: form.name.trim(),
        country: form.country.trim().toUpperCase(),
        role: form.role,
        battingStyle: form.battingStyle.trim() || null,
        bowlingStyle: form.bowlingStyle.trim() || null,
        age: form.age ? Number(form.age) : null,
        basePriceCr: Number(form.basePriceCr),
        pool: form.pool.trim() || 'General',
        overallRating: Number(form.overallRating),
        imageUrl: form.imageUrl.trim() || null,
        isAvailable: Boolean(form.isAvailable),
        stats: {
          matches: Math.max(0, Number(form.matches) || 0),
          runs: Math.max(0, Number(form.runs) || 0),
          wickets: Math.max(0, Number(form.wickets) || 0),
          strikeRate: Math.max(0, Number(form.strikeRate) || 0),
          economy: Math.max(0, Number(form.economy) || 0),
        },
      };
      if (modalMode === 'edit' && editingId) {
        await adminApi.updatePlayer(editingId, payload);
        onToast?.('Player updated.');
      } else {
        await adminApi.createPlayer(payload);
        onToast?.('Player created.');
      }
      setModalMode(null);
      await load();
    } catch (err) {
      setError(err?.message || 'Failed to save player.');
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveToggle = async (p) => {
    try {
      if (p.is_archived) {
        await adminApi.restorePlayer(p.id);
        onToast?.(`Restored ${p.name}.`);
      } else {
        await adminApi.archivePlayer(p.id);
        onToast?.(`Archived ${p.name}.`);
      }
      await load();
    } catch (err) {
      setError(err?.message || 'Could not update player status.');
    }
  };

  const handleDelete = async (p) => {
    try {
      await adminApi.deletePlayer(p.id);
      onToast?.(`Deleted ${p.name}.`);
      setDeleteCandidate(null);
      await load();
    } catch (err) {
      setError(err?.message || 'Cannot delete player with auction history. Archive instead.');
      setDeleteCandidate(null);
    }
  };

  const handleBulkAction = async (action) => {
    if (selectedIds.length === 0) return;
    try {
      const res = await adminApi.bulkPlayerStatus(selectedIds, action);
      onToast?.(`Updated ${res.updatedCount} player(s) (${action}).`);
      setSelectedIds([]);
      await load();
    } catch (err) {
      setError(err?.message || 'Bulk action failed.');
    }
  };

  const toggleShowJobs = async () => {
    if (!showJobs) {
      try {
        const res = await adminApi.listImportJobs();
        setImportJobs(res.data || []);
      } catch {
        setImportJobs([]);
      }
    }
    setShowJobs((v) => !v);
  };

  const handleFileSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseCsvText(text);
    setCsvFilename(file.name);
    setCsvRows(parsed);
    setImportPreview(null);
    if (parsed.length > 0) {
      try {
        const prev = await adminApi.importPlayers({ filename: file.name, dryRun: true, rows: parsed });
        setImportPreview(prev);
      } catch (err) {
        setError(err?.message || 'Import preview failed.');
      }
    }
  };

  const handleCommitImport = async () => {
    setSaving(true);
    try {
      const res = await adminApi.importPlayers({ filename: csvFilename || 'import.csv', dryRun: false, rows: csvRows });
      onToast?.(`Imported ${res.importedCount} player(s); skipped ${res.skippedCount}, failed ${res.failedCount}.`);
      setModalMode(null);
      setCsvRows([]);
      setImportPreview(null);
      await load();
    } catch (err) {
      setError(err?.message || 'Bulk import failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[#0c0d10] border border-white/10 p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-400">
            {pagination.total} player(s) in PostgreSQL catalog
          </div>
          <div className="flex flex-wrap gap-2">
            {canCreate && (
              <button type="button" onClick={openAdd} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white text-black text-xs font-bold cursor-pointer">
                <Plus size={14} /> Add Player
              </button>
            )}
            {canCreate && (
              <button type="button" onClick={() => { setImportPreview(null); setCsvRows([]); setModalMode('import'); }} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer">
                <Upload size={14} /> CSV Import
              </button>
            )}
            {canCreate && (
              <button type="button" onClick={toggleShowJobs} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer">
                {showJobs ? 'Hide Imports' : 'Import History'}
              </button>
            )}
            {canExport && (
              <button type="button" onClick={() => adminApi.exportPlayersCsv().catch((e) => setError(e.message))} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer">
                <Download size={14} /> Export CSV
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="lg:col-span-2 relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="search"
              value={q}
              onChange={(e) => { setQ(e.target.value); setPage(1); }}
              aria-label="Search players"
              placeholder="Search name, ID, or country..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white"
            />
          </div>
          <select aria-label="Filter by role" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }} className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white">
            <option value="all">All Roles</option>
            <option value="Batsman">Batsman</option>
            <option value="Bowler">Bowler</option>
            <option value="All-Rounder">All-Rounder</option>
            <option value="Wicket-Keeper">Wicket-Keeper</option>
          </select>
          <select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white">
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="unavailable">Unavailable</option>
            <option value="archived">Archived</option>
          </select>
          <select aria-label="Sort players" value={sort} onChange={(e) => setSort(e.target.value)} className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white">
            <option value="price_desc">Price High → Low</option>
            <option value="price_asc">Price Low → High</option>
            <option value="rating_desc">Rating High → Low</option>
            <option value="name_asc">Name A → Z</option>
          </select>
        </div>
      </div>

      {showJobs && (
        <div className="rounded-2xl bg-[#0c0d10] border border-white/10 p-4 text-xs space-y-2">
          <h3 className="font-black uppercase text-[11px] text-white">Recent CSV Import Jobs</h3>
          {importJobs.length === 0 ? (
            <p className="text-slate-400">No CSV imports recorded yet.</p>
          ) : importJobs.slice(0, 10).map((j) => (
            <div key={j.id} className="flex flex-wrap justify-between gap-2 py-1.5 border-b border-white/10 last:border-0">
              <span className="font-mono text-white">{j.filename}</span>
              <span className="text-slate-300">Imported: <strong className="text-emerald-400">{j.imported_count}</strong> • Skipped: {j.skipped_count} • Failed: {j.failed_count}</span>
            </div>
          ))}
        </div>
      )}

      {selectedIds.length > 0 && (
        <div className="rounded-xl bg-[#0c0d10] border border-amber-500/30 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-amber-400">{selectedIds.length} player(s) selected</span>
          <div className="flex flex-wrap gap-1.5">
            {canUpdate && <button type="button" onClick={() => handleBulkAction('activate')} className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 font-bold cursor-pointer">Set Active</button>}
            {canUpdate && <button type="button" onClick={() => handleBulkAction('deactivate')} className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-400 font-bold cursor-pointer">Set Unavailable</button>}
            {canArchive && <button type="button" onClick={() => handleBulkAction('archive')} className="px-2.5 py-1 rounded-lg bg-white/10 text-slate-200 font-bold cursor-pointer">Archive</button>}
            {canArchive && <button type="button" onClick={() => handleBulkAction('restore')} className="px-2.5 py-1 rounded-lg bg-white/10 text-slate-200 font-bold cursor-pointer">Restore</button>}
            <button type="button" onClick={() => setSelectedIds([])} className="px-2.5 py-1 rounded-lg text-slate-400 hover:text-white cursor-pointer">Clear</button>
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl bg-[#0c0d10] border border-red-500/30 p-3 text-xs font-bold text-red-400">
          {error}
        </div>
      )}

      <div className="rounded-2xl bg-[#0c0d10] border border-white/10 overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400">
            <tr>
              <th className="p-3 w-8">
                <input
                  type="checkbox"
                  aria-label="Select all players on page"
                  checked={players.length > 0 && players.every((p) => selectedIds.includes(p.id))}
                  onChange={(e) => setSelectedIds(e.target.checked ? players.map((p) => p.id) : [])}
                />
              </th>
              <th className="p-3">Player</th>
              <th className="p-3">ID</th>
              <th className="p-3">Country</th>
              <th className="p-3">Role</th>
              <th className="p-3">Base Price</th>
              <th className="p-3">Rating</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {loading ? (
              <tr><td colSpan={9} className="p-8 text-center text-slate-400">Loading players...</td></tr>
            ) : players.length === 0 ? (
              <tr><td colSpan={9} className="p-8 text-center text-slate-400">No players match your filters.</td></tr>
            ) : players.map((p) => (
              <tr key={p.id} className="hover:bg-white/[0.02]">
                <td className="p-3">
                  <input
                    type="checkbox"
                    aria-label={`Select ${p.name}`}
                    checked={selectedIds.includes(p.id)}
                    onChange={(e) =>
                      setSelectedIds((prev) =>
                        e.target.checked ? Array.from(new Set([...prev, p.id])) : prev.filter((id) => id !== p.id)
                      )
                    }
                  />
                </td>
                <td className="p-3">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={p.image_url || getPlayerAvatar(p.name)}
                      alt={p.name}
                      loading="lazy"
                      onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = getPlayerAvatar(p.name); }}
                      className="w-8 h-8 rounded-lg object-cover border border-white/10 shrink-0"
                    />
                    <span className="font-bold text-white">{p.name}</span>
                  </div>
                </td>
                <td className="p-3 font-mono text-slate-400">{p.id}</td>
                <td className="p-3 text-slate-300">{p.country}</td>
                <td className="p-3 text-slate-300">{p.role}</td>
                <td className="p-3 font-mono text-amber-400">₹{Number(p.base_price_cr).toFixed(2)} Cr</td>
                <td className="p-3 font-mono text-slate-200">{Number(p.overall_rating || 0).toFixed(0)}</td>
                <td className="p-3">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    p.is_archived ? 'bg-slate-500/20 text-slate-300' : p.is_available ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'
                  }`}>
                    {p.is_archived ? 'Archived' : p.is_available ? 'Active' : 'Unavailable'}
                  </span>
                </td>
                <td className="p-3 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    {canUpdate && (
                      <button type="button" onClick={() => openEdit(p)} aria-label={`Edit ${p.name}`} className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer">
                        <Edit3 size={14} />
                      </button>
                    )}
                    {canArchive && (
                      <button type="button" onClick={() => handleArchiveToggle(p)} aria-label={p.is_archived ? `Restore ${p.name}` : `Archive ${p.name}`} className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-amber-400 cursor-pointer">
                        {p.is_archived ? <RotateCcw size={14} /> : <Archive size={14} />}
                      </button>
                    )}
                    {canArchive && (
                      <button type="button" onClick={() => setDeleteCandidate(p)} aria-label={`Delete ${p.name}`} className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 cursor-pointer">
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>Page {pagination.page} of {pagination.totalPages}</span>
        <div className="flex gap-2">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 disabled:opacity-40 cursor-pointer">Prev</button>
          <button type="button" disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 disabled:opacity-40 cursor-pointer">Next</button>
        </div>
      </div>

      {/* Add / Edit Player Modal */}
      {(modalMode === 'add' || modalMode === 'edit') && (
        <div role="dialog" aria-modal="true" aria-label={modalMode === 'edit' ? 'Edit Player' : 'Add Player'} className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) setModalMode(null); }}>
          <form onSubmit={handleSave} className="w-full max-w-lg rounded-2xl bg-[#0c0d10] border border-white/15 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black uppercase text-white">{modalMode === 'edit' ? 'Edit Player' : 'Add Player'}</h2>
              <button type="button" aria-label="Close modal" onClick={() => setModalMode(null)} className="p-1.5 text-slate-400 hover:text-white cursor-pointer"><X size={16} /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1 sm:col-span-2">
                <span className="text-slate-400">Name *</span>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Country Code *</span>
                <input required value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white uppercase" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Role *</span>
                <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white">
                  <option value="Batsman">Batsman</option>
                  <option value="Bowler">Bowler</option>
                  <option value="All-Rounder">All-Rounder</option>
                  <option value="Wicket-Keeper">Wicket-Keeper</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Base Price (Cr) *</span>
                <input required type="number" step="0.05" min="0.1" max="25" value={form.basePriceCr} onChange={(e) => setForm({ ...form, basePriceCr: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Rating (40–100)</span>
                <input type="number" min="40" max="100" value={form.overallRating} onChange={(e) => setForm({ ...form, overallRating: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Batting Style</span>
                <input value={form.battingStyle} onChange={(e) => setForm({ ...form, battingStyle: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Bowling Style</span>
                <input value={form.bowlingStyle} onChange={(e) => setForm({ ...form, bowlingStyle: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Pool / Set</span>
                <input value={form.pool} onChange={(e) => setForm({ ...form, pool: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Age</span>
                <input type="number" min="14" max="60" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white" />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-slate-400">Image URL (https://)</span>
                <input value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} placeholder="https://..." className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Matches</span>
                <input type="number" min="0" value={form.matches} onChange={(e) => setForm({ ...form, matches: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Runs</span>
                <input type="number" min="0" value={form.runs} onChange={(e) => setForm({ ...form, runs: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Wickets</span>
                <input type="number" min="0" value={form.wickets} onChange={(e) => setForm({ ...form, wickets: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Strike Rate / Economy</span>
                <div className="flex gap-2">
                  <input type="number" step="0.01" min="0" aria-label="Strike rate" placeholder="SR" value={form.strikeRate} onChange={(e) => setForm({ ...form, strikeRate: e.target.value })} className="w-1/2 px-2 py-2 rounded-xl bg-white/5 border border-white/10 text-white" />
                  <input type="number" step="0.01" min="0" aria-label="Economy" placeholder="Econ" value={form.economy} onChange={(e) => setForm({ ...form, economy: e.target.value })} className="w-1/2 px-2 py-2 rounded-xl bg-white/5 border border-white/10 text-white" />
                </div>
              </label>
              <label className="flex items-center gap-2 sm:col-span-2">
                <input type="checkbox" checked={form.isAvailable} onChange={(e) => setForm({ ...form, isAvailable: e.target.checked })} />
                <span className="text-slate-300">Available for auctions</span>
              </label>
            </div>
            {form.imageUrl && /^https?:\/\//i.test(form.imageUrl) && (
              <div className="flex items-center gap-3 p-2 rounded-xl bg-white/5 border border-white/10">
                <img src={form.imageUrl} alt="Preview" className="w-12 h-12 rounded-lg object-cover" />
                <span className="text-[11px] text-slate-400">Image preview</span>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalMode(null)} className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-bold cursor-pointer">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-white text-black text-xs font-bold cursor-pointer disabled:opacity-50">{saving ? 'Saving...' : 'Save Player'}</button>
            </div>
          </form>
        </div>
      )}

      {/* CSV Import Modal */}
      {modalMode === 'import' && (
        <div role="dialog" aria-modal="true" aria-label="Bulk CSV Player Import" className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) setModalMode(null); }}>
          <div className="w-full max-w-xl rounded-2xl bg-[#0c0d10] border border-white/15 p-6 space-y-4 max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black uppercase text-white">Bulk CSV Import</h2>
              <button type="button" aria-label="Close modal" onClick={() => setModalMode(null)} className="p-1.5 text-slate-400 hover:text-white cursor-pointer"><X size={16} /></button>
            </div>
            <p className="text-slate-400">Columns: <code>name,country,role,basePriceCr,pool,overallRating</code>. Duplicates are skipped automatically (never overwritten).</p>
            <input type="file" accept=".csv,text/csv" onChange={handleFileSelect} className="w-full text-xs text-slate-300" />
            {importPreview && (
              <div className="rounded-xl bg-white/5 border border-white/10 p-4 space-y-2">
                <div className="flex flex-wrap gap-3 font-bold">
                  <span className="text-emerald-400">Valid: {importPreview.validCount}</span>
                  <span className="text-amber-400">Duplicates Skipped: {importPreview.skippedCount}</span>
                  <span className="text-red-400">Errors: {importPreview.failedCount}</span>
                </div>
                {importPreview.errors?.length > 0 && (
                  <ul className="max-h-32 overflow-y-auto text-[11px] text-slate-300 space-y-1">
                    {importPreview.errors.slice(0, 20).map((er, idx) => (
                      <li key={idx}>Row {er.row}: {er.reason}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalMode(null)} className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 font-bold cursor-pointer">Close</button>
              <button type="button" disabled={saving || !importPreview || importPreview.validCount === 0} onClick={handleCommitImport} className="px-4 py-2 rounded-xl bg-white text-black font-bold cursor-pointer disabled:opacity-40">
                {saving ? 'Importing...' : `Import ${importPreview?.validCount || 0} Valid Row(s)`}
              </button>
            </div>
          </div>
        </div>
      )}
      {deleteCandidate && (
        <div role="dialog" aria-modal="true" aria-label="Confirm player deletion" className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) setDeleteCandidate(null); }}>
          <div className="w-full max-w-sm rounded-2xl bg-[#0c0d10] border border-red-500/30 p-6 space-y-4 text-xs">
            <h2 className="text-sm font-black uppercase text-white">Remove {deleteCandidate.name}?</h2>
            <p className="text-slate-400">
              If this player appears in historical bids or auction results, the backend will reject deletion (409) to preserve history — use Archive instead.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteCandidate(null)} className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 font-bold cursor-pointer">Cancel</button>
              <button type="button" onClick={() => handleDelete(deleteCandidate)} className="px-4 py-2 rounded-xl bg-red-600 text-white font-bold cursor-pointer">Confirm Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
