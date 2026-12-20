import React, { useCallback, useEffect, useState } from 'react';
import {
  Users,
  UserCheck,
  UserPlus,
  Database,
  Shield,
  Gavel,
  Radio,
  CheckCircle2,
  Clock,
  TrendingUp,
  AlertTriangle,
  Activity,
  ArrowRight,
  Coins,
} from 'lucide-react';
import { Glass, Button, Spinner } from 'glisse';
import { adminApi } from '../../lib/adminApi';

const KPI_META = [
  { key: 'totalRegisteredUsers', label: 'Registered Users', icon: Users, color: 'text-blue-400' },
  { key: 'activeUsers24h', label: 'Active Users (24h)', icon: UserCheck, color: 'text-emerald-400' },
  { key: 'newUsers7d', label: 'New Users (7d)', icon: UserPlus, color: 'text-sky-400' },
  { key: 'totalPlayers', label: 'Total Players', icon: Database, color: 'text-amber-400' },
  { key: 'activePlayers', label: 'Active Players', icon: CheckCircle2, color: 'text-emerald-400' },
  { key: 'totalTeams', label: 'Active Teams', icon: Shield, color: 'text-purple-400' },
  { key: 'totalAuctionRooms', label: 'Total Rooms', icon: Gavel, color: 'text-slate-300' },
  { key: 'liveAuctionRooms', label: 'Live Rooms', icon: Radio, color: 'text-rose-400' },
  { key: 'waitingRooms', label: 'Waiting Rooms', icon: Clock, color: 'text-amber-400' },
  { key: 'completedAuctions', label: 'Completed Auctions', icon: CheckCircle2, color: 'text-emerald-400' },
  { key: 'soldPlayers', label: 'Sold Events', icon: TrendingUp, color: 'text-emerald-400' },
  { key: 'unsoldPlayers', label: 'Unsold Events', icon: AlertTriangle, color: 'text-amber-400' },
  { key: 'totalAuctionTransactions', label: 'Purse Transactions', icon: Coins, color: 'text-sky-400' },
  { key: 'pendingModerationReports', label: 'Pending Reports', icon: AlertTriangle, color: 'text-rose-400' },
];

export default function AdminDashboardView({ onNavigate, refreshNonce = 0 }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.getDashboard();
      setData(res);
    } catch (err) {
      setError(err?.message || 'Failed to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshNonce]);

  if (loading && !data) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-3" aria-busy="true">
        <Spinner size="lg" aria-label="Loading dashboard metrics" />
        <span className="text-xs admin-glisse-muted">Loading live PostgreSQL metrics...</span>
      </div>
    );
  }

  if (error) {
    return (
      <Glass variant="regular" tint="#ef4444" role="alert" style={{ borderRadius: 22, padding: 24, textAlign: 'center' }}>
        <div className="space-y-3">
          <p className="text-sm font-bold text-red-400">{error}</p>
          <Button variant="filled" onClick={load}>
            Retry
          </Button>
        </div>
      </Glass>
    );
  }

  const kpis = data?.kpis || {};

  return (
    <div className="space-y-6">
      {/* System Status Banner */}
      <Glass variant="regular" style={{ borderRadius: 22, padding: '16px 20px' }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Activity size={18} className="text-emerald-400" />
            <div>
              <p className="text-xs font-black uppercase tracking-wider admin-glisse-heading">
                System Status: {String(kpis.systemStatus || 'ok').toUpperCase()}
              </p>
              <p className="text-[11px] admin-glisse-muted">
                {kpis.connectedWsClients || 0} active WebSocket connections • Live PostgreSQL data
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => onNavigate('players')}>
              Manage Players
            </Button>
            <Button size="sm" variant="filled" onClick={() => onNavigate('analytics')}>
              View Analytics
            </Button>
          </div>
        </div>
      </Glass>

      {/* 14 Real KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-7 gap-3">
        {KPI_META.map(({ key, label, icon, color }) => (
          <Glass
            key={key}
            variant="regular"
            style={{ borderRadius: 20, padding: 16 }}
          >
            <div className="flex flex-col justify-between gap-2 h-full">
              <div className="flex items-center justify-between">
                {React.createElement(icon, { size: 16, className: color })}
              </div>
              <div>
                <div className="text-2xl font-black admin-glisse-heading tabular-nums">
                  {Number(kpis[key] || 0).toLocaleString()}
                </div>
                <div className="text-[11px] font-semibold admin-glisse-muted leading-tight mt-0.5">
                  {label}
                </div>
              </div>
            </div>
          </Glass>
        ))}
      </div>

      {/* Operational Feeds */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Active Rooms */}
        <Glass variant="regular" style={{ borderRadius: 22, padding: 20 }}>
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-black uppercase tracking-wider admin-glisse-heading">Active & Waiting Rooms</h2>
              <Button size="sm" onClick={() => onNavigate('rooms')}>
                All Rooms <ArrowRight size={13} />
              </Button>
            </div>
            {(data?.activeRooms || []).length === 0 ? (
              <p className="text-xs admin-glisse-muted py-6 text-center">No active or waiting rooms right now.</p>
            ) : (
              <div className="divide-y divide-white/10">
                {data.activeRooms.map((r) => (
                  <div key={r.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-mono font-bold admin-glisse-heading">{r.id}</span>
                      <span className="admin-glisse-muted ml-2 truncate">{r.host_name}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-white/10 border border-white/15 text-amber-400">
                      {r.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </Glass>

        {/* Recent Admin Activity */}
        <Glass variant="regular" style={{ borderRadius: 22, padding: 20 }}>
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-black uppercase tracking-wider admin-glisse-heading">Recent Admin Activity</h2>
              <Button size="sm" onClick={() => onNavigate('audit-logs')}>
                Audit Logs <ArrowRight size={13} />
              </Button>
            </div>
            {(data?.recentAdminActivity || []).length === 0 ? (
              <p className="text-xs admin-glisse-muted py-6 text-center">No audit events recorded yet.</p>
            ) : (
              <div className="divide-y divide-white/10">
                {data.recentAdminActivity.map((log) => (
                  <div key={log.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-mono font-bold admin-glisse-heading truncate">{log.action}</div>
                      <div className="text-[11px] admin-glisse-muted truncate">
                        {log.target_type}: {log.target_id || '—'}
                      </div>
                    </div>
                    <span className="text-[10px] admin-glisse-muted shrink-0">
                      {new Date(log.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </Glass>

        {/* Recent Registrations */}
        <Glass variant="regular" style={{ borderRadius: 22, padding: 20 }}>
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-black uppercase tracking-wider admin-glisse-heading">Recent Registrations</h2>
              <Button size="sm" onClick={() => onNavigate('users')}>
                All Users <ArrowRight size={13} />
              </Button>
            </div>
            {(data?.recentRegistrations || []).length === 0 ? (
              <p className="text-xs admin-glisse-muted py-6 text-center">No users found.</p>
            ) : (
              <div className="divide-y divide-white/10">
                {data.recentRegistrations.map((u) => (
                  <div key={u.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold admin-glisse-heading truncate">{u.display_name}</div>
                      <div className="text-[11px] admin-glisse-muted truncate">{u.is_guest ? 'Guest session' : (u.email || 'Account')}</div>
                    </div>
                    <span className="text-[10px] admin-glisse-muted shrink-0">
                      {new Date(u.created_at).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </Glass>

        {/* Latest Players */}
        <Glass variant="regular" style={{ borderRadius: 22, padding: 20 }}>
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-black uppercase tracking-wider admin-glisse-heading">Latest Catalog Players</h2>
              <Button size="sm" onClick={() => onNavigate('players')}>
                Players <ArrowRight size={13} />
              </Button>
            </div>
            {(data?.latestPlayers || []).length === 0 ? (
              <p className="text-xs admin-glisse-muted py-6 text-center">No players found in catalog.</p>
            ) : (
              <div className="divide-y divide-white/10">
                {data.latestPlayers.map((p) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold admin-glisse-heading truncate">{p.name}</div>
                      <div className="text-[11px] admin-glisse-muted">{p.role} • {p.country}</div>
                    </div>
                    <span className="font-mono text-amber-400 shrink-0">₹{Number(p.base_price_cr).toFixed(2)} Cr</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </Glass>
      </div>
    </div>
  );
}
