import React, { useCallback, useEffect, useState } from 'react';
import { Glass, SegmentedControl, Spinner } from 'glisse';
import { adminApi } from '../../lib/adminApi';

const RANGE_ITEMS = [
  { value: '1', label: 'Today' },
  { value: '7', label: '7D' },
  { value: '30', label: '30D' },
  { value: '90', label: '90D' },
  { value: '365', label: '1Y' },
];

function BarList({ items, suffix = '', maxValOverride = null, colorClass = 'bg-amber-400' }) {
  if (!items || items.length === 0) {
    return <p className="text-xs text-slate-400 py-4">No data available for this range.</p>;
  }
  const maxVal = maxValOverride || Math.max(1, ...items.map((i) => Number(i.value || 0)));
  return (
    <div className="space-y-2.5">
      {items.map((item) => {
        const val = Number(item.value || 0);
        const pct = Math.max(2, Math.round((val / maxVal) * 100));
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-200 truncate">{item.label}</span>
              <span className="font-mono text-slate-300 tabular-nums shrink-0 ml-2">
                {val.toLocaleString()}{suffix}
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/5 border border-white/10 overflow-hidden">
              <div className={`h-full rounded-full ${colorClass}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TrendBars({ data, label }) {
  if (!data || data.length === 0) {
    return <p className="text-xs text-slate-400 py-6 text-center">No {label} recorded in this date window.</p>;
  }
  const max = Math.max(1, ...data.map((d) => d.count));
  const slice = data.slice(-14);
  return (
    <div className="space-y-2">
      <div className="h-36 flex items-end gap-1.5 px-1">
        {slice.map((d) => {
          const pct = Math.max(6, Math.round((d.count / max) * 100));
          return (
            <div key={d.date} className="flex-1 flex flex-col items-center justify-end h-full gap-1" title={`${d.date}: ${d.count}`}>
              <span className="text-[10px] font-mono text-slate-300">{d.count}</span>
              <div className="w-full rounded-t bg-amber-400" style={{ height: `${pct}%` }} />
            </div>
          );
        })}
      </div>
      <div className="flex justify-between text-[10px] font-mono text-slate-400">
        <span>{slice[0]?.date}</span>
        <span>{slice[slice.length - 1]?.date}</span>
      </div>
    </div>
  );
}

function DonutSoldChart({ sold, unsold }) {
  const total = Math.max(1, sold + unsold);
  const soldPct = Math.round((sold / total) * 100);
  const r = 42;
  const circ = 2 * Math.PI * r;
  const dash = (sold / total) * circ;
  return (
    <div className="flex items-center gap-5">
      <svg width="108" height="108" viewBox="0 0 108 108" aria-label={`Sold ${sold}, Unsold ${unsold}`}>
        <circle cx="54" cy="54" r={r} fill="none" stroke="rgba(245,158,11,0.35)" strokeWidth="14" />
        <circle
          cx="54" cy="54" r={r} fill="none" stroke="#10b981" strokeWidth="14"
          strokeDasharray={`${dash} ${circ}`} transform="rotate(-90 54 54)"
        />
        <text x="54" y="58" textAnchor="middle" fill="currentColor" className="text-sm font-black text-white">{sold + unsold === 0 ? '0%' : `${soldPct}%`}</text>
      </svg>
      <div className="text-xs space-y-1.5">
        <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Sold: <strong className="text-white">{sold}</strong></div>
        <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> Unsold: <strong className="text-white">{unsold}</strong></div>
      </div>
    </div>
  );
}

export default function AnalyticsView({ refreshNonce = 0 }) {
  const [days, setDays] = useState(30);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.getAnalytics(days, { from: fromDate || undefined, to: toDate || undefined });
      setData(res);
    } catch (err) {
      setError(err?.message || 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  }, [days, fromDate, toDate]);

  useEffect(() => {
    void load();
  }, [load, refreshNonce]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-black uppercase tracking-wider admin-glisse-heading">Real-Data Analytics</h2>
          <p className="text-xs admin-glisse-muted">
            {data?.note || 'All spending figures reflect virtual auction purse values in INR Crores (Cr).'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Analytics date range">
          <SegmentedControl
            size="sm"
            aria-label="Analytics preset date range"
            items={RANGE_ITEMS}
            value={fromDate || toDate ? null : String(days)}
            onValueChange={(val) => {
              setFromDate('');
              setToDate('');
              setDays(Number(val));
            }}
          />
          <input type="date" aria-label="From date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="px-2 py-1 rounded-lg bg-white/10 border border-white/15 text-[11px] admin-glisse-heading" />
          <input type="date" aria-label="To date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="px-2 py-1 rounded-lg bg-white/10 border border-white/15 text-[11px] admin-glisse-heading" />
        </div>
      </div>

      {error && (
        <Glass variant="regular" tint="#ef4444" role="alert" style={{ borderRadius: 16, padding: 14 }}>
          <span className="text-xs font-bold text-red-400">{error}</span>
        </Glass>
      )}

      {loading && !data ? (
        <div className="flex items-center justify-center py-14 gap-3" aria-busy="true">
          <Spinner size="lg" aria-label="Loading analytics" />
          <span className="text-xs admin-glisse-muted">Loading analytics...</span>
        </div>
      ) : data && (
        <>
          {/* Summary KPI strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'DAU / WAU / MAU', val: `${data.users.dau}/${data.users.wau}/${data.users.mau}` },
              { label: 'Registered / Guests', val: `${data.users.registered}/${data.users.guests}` },
              { label: 'Completion Rate', val: `${data.auctions.completionRatePct}%` },
              { label: 'Avg Duration', val: `${data.auctions.avgDurationMin}m` },
              { label: 'Highest Sold (Virtual)', val: `₹${data.players.highestSoldCr} Cr` },
              { label: 'Avg Sold (Virtual)', val: `₹${data.players.avgSoldCr} Cr` },
            ].map((k) => (
              <div key={k.label} className="rounded-2xl bg-[#0c0d10] border border-white/10 p-4">
                <div className="text-lg font-black text-white tabular-nums">{k.val}</div>
                <div className="text-[11px] font-semibold text-slate-400 mt-0.5">{k.label}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="rounded-2xl bg-[#0c0d10] border border-white/10 p-5 space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-white">User Registrations Trend</h3>
              <TrendBars data={data.users.trend} label="registrations" />
            </section>

            <section className="rounded-2xl bg-[#0c0d10] border border-white/10 p-5 space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-white">Auctions Created Trend</h3>
              <TrendBars data={data.auctions.trend} label="auctions" />
            </section>

            <section className="rounded-2xl bg-[#0c0d10] border border-white/10 p-5 space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-white">Players by Role</h3>
              <BarList items={data.players.byRole} colorClass="bg-blue-500" />
            </section>

            <section className="rounded-2xl bg-[#0c0d10] border border-white/10 p-5 space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-white">Players by Country (Top 10)</h3>
              <BarList items={data.players.byCountry} colorClass="bg-emerald-500" />
            </section>

            <section className="rounded-2xl bg-[#0c0d10] border border-white/10 p-5 space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-white">Team Virtual Spending (INR Cr)</h3>
              <BarList
                items={data.teams.map((t) => ({ label: `${t.teamId} (${t.playersSigned} players)`, value: t.totalSpentCr }))}
                suffix=" Cr"
                colorClass="bg-amber-400"
              />
            </section>

            <section className="rounded-2xl bg-[#0c0d10] border border-white/10 p-5 space-y-4">
              <h3 className="text-xs font-black uppercase tracking-wider text-white">AI vs Human Activity</h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-white/5 border border-white/10 p-4 space-y-1.5">
                  <div className="text-[11px] font-black uppercase text-blue-400">Human Managers</div>
                  <div>Participations: <strong className="text-white">{data.aiVsHuman.human.participants}</strong></div>
                  <div>Bids Placed: <strong className="text-white">{data.aiVsHuman.human.bids}</strong></div>
                  <div>Players Won: <strong className="text-white">{data.aiVsHuman.human.acquisitions}</strong></div>
                  <div>Virtual Spent: <strong className="text-amber-400">₹{data.aiVsHuman.human.virtualSpentCr} Cr</strong></div>
                </div>
                <div className="rounded-xl bg-white/5 border border-white/10 p-4 space-y-1.5">
                  <div className="text-[11px] font-black uppercase text-purple-400">AI Bots (9 Named)</div>
                  <div>Participations: <strong className="text-white">{data.aiVsHuman.ai.participants}</strong></div>
                  <div>Bids Placed: <strong className="text-white">{data.aiVsHuman.ai.bids}</strong></div>
                  <div>Players Won: <strong className="text-white">{data.aiVsHuman.ai.acquisitions}</strong></div>
                  <div>Virtual Spent: <strong className="text-amber-400">₹{data.aiVsHuman.ai.virtualSpentCr} Cr</strong></div>
                </div>
              </div>
              <DonutSoldChart sold={data.players.soldEvents} unsold={data.players.unsoldEvents} />
            </section>
          </div>
        </>
      )}
    </div>
  );
}
