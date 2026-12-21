import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  Users,
  Globe,
  Shield,
  SlidersHorizontal,
  X,
  ArrowUpDown,
  ChevronDown,
  Trophy,
  Sparkles,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import PageBackground from '../components/PageBackground';
import useDocumentTitle from '../hooks/useDocumentTitle';
import { IPL_PLAYERS } from '../data/players';
import { buildRetentionLookup } from '../data/retentions';
import { TEAM_THEME } from '../data/teams';
import { formatCrores, getPlayerAvatar, isOverseasPlayer } from '../lib/auctionDisplay';

const ROLES = ['All', 'Batsman', 'Bowler', 'All-Rounder', 'Wicket-Keeper'];
const PAGE_SIZE = 36;

export default function PlayersDirectory() {
  useDocumentTitle(
    'Players Pool & Profiles | IPL Auction',
    'Browse, search, and filter all cricketers in the IPL Auction pool with stats, roles, base prices, and 2027 franchise retentions.'
  );

  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
  const [originFilter, setOriginFilter] = useState('all'); // all | indian | overseas
  const [poolFilter, setPoolFilter] = useState('all');
  const [sortBy, setSortBy] = useState('price_desc');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selectedPlayer, setSelectedPlayer] = useState(null);

  useEffect(() => {
    if (!selectedPlayer) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSelectedPlayer(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPlayer]);

  const retentionLookup = useMemo(() => buildRetentionLookup(), []);

  const pools = useMemo(() => {
    const set = new Set();
    IPL_PLAYERS.forEach((p) => {
      if (p?.pool || p?.set) set.add(p.pool || p.set);
    });
    return ['all', ...Array.from(set).sort()];
  }, []);

  const filteredPlayers = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = IPL_PLAYERS.filter((p) => {
      if (q) {
        const hay = `${p.name || ''} ${p.country || ''} ${p.role || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (roleFilter !== 'All') {
        const role = String(p.role || '').toLowerCase();
        if (roleFilter === 'Batsman') {
          if (!role.includes('batsman') && !role.includes('batter')) return false;
        } else if (!role.includes(roleFilter.toLowerCase())) {
          return false;
        }
      }
      if (originFilter === 'indian' && isOverseasPlayer(p)) return false;
      if (originFilter === 'overseas' && !isOverseasPlayer(p)) return false;
      if (poolFilter !== 'all' && (p.pool || p.set) !== poolFilter) return false;
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'price_desc') return (b.basePrice || 0) - (a.basePrice || 0);
      if (sortBy === 'rating_desc') return (b.rating || b.overall || b.points || 0) - (a.rating || a.overall || a.points || 0);
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
    return sorted;
  }, [query, roleFilter, originFilter, poolFilter, sortBy]);

  const displayedPlayers = useMemo(
    () => filteredPlayers.slice(0, visibleCount),
    [filteredPlayers, visibleCount]
  );

  return (
    <div className="relative min-h-screen bg-transparent text-white flex flex-col">
      <PageBackground showArt={false} />
      <Navbar />

      <main id="main-content" className="relative z-10 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 flex-1">
        {/* Header Hero */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8 pb-6 border-b border-white/10">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-400/25 text-amber-300 text-[10px] font-pixel uppercase tracking-widest mb-3">
              <Sparkles size={12} />
              <span>Unified Shared Pool • {IPL_PLAYERS.length} Players</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-pixel uppercase tracking-tight text-white">
              Player Catalog
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-2 max-w-2xl">
              Explore every player available across Web, Android, and iOS rooms—complete with base valuation, role specialization, overseas status, and 2027 Mini Auction retentions.
            </p>
          </div>

          <Link
            to="/"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white text-black font-pixel text-[11px] uppercase tracking-wider hover:bg-slate-200 transition-colors shrink-0"
          >
            <Trophy size={14} />
            <span>Launch Auction Room</span>
          </Link>
        </div>

        {/* Filter Bar */}
        <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 mb-6 space-y-4 backdrop-blur-md">
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-[minmax(220px,1.5fr)_repeat(3,minmax(160px,1fr))] items-center gap-3">
            <div className="sm:col-span-3 lg:col-span-1 relative flex items-center">
              <Search size={16} className="absolute left-3.5 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setVisibleCount(PAGE_SIZE);
                }}
                aria-label="Search players by name, country, or role"
                placeholder="Search player name, country, or role..."
                className="w-full h-10 pl-10 pr-4 rounded-xl bg-black/40 border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400/50"
              />
            </div>

            <div className="min-w-0 flex items-center gap-2">
              <Globe size={15} className="text-slate-400 shrink-0" />
              <div className="relative flex-1 min-w-0 flex items-center">
                <select
                  value={originFilter}
                  onChange={(e) => {
                    setOriginFilter(e.target.value);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  aria-label="Filter by nationality"
                  className="appearance-none w-full h-10 min-w-0 pl-3 pr-8 rounded-xl bg-black/50 border border-white/10 text-xs leading-normal font-semibold text-white whitespace-nowrap truncate focus:outline-none cursor-pointer"
                >
                  <option value="all">All Nationalities</option>
                  <option value="indian">Indian Players</option>
                  <option value="overseas">Overseas Players</option>
                </select>
                <ChevronDown size={14} className="absolute right-2.5 text-slate-400 pointer-events-none" />
              </div>
            </div>

            <div className="min-w-0 flex items-center gap-2">
              <SlidersHorizontal size={15} className="text-slate-400 shrink-0" />
              <div className="relative flex-1 min-w-0 flex items-center">
                <select
                  value={poolFilter}
                  onChange={(e) => {
                    setPoolFilter(e.target.value);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  aria-label="Filter by auction set or pool"
                  className="appearance-none w-full h-10 min-w-0 pl-3 pr-8 rounded-xl bg-black/50 border border-white/10 text-xs leading-normal font-semibold text-white whitespace-nowrap truncate focus:outline-none cursor-pointer"
                >
                  {pools.map((pool) => (
                    <option key={pool} value={pool}>
                      {pool === 'all' ? 'All Sets / Pools' : pool}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} className="absolute right-2.5 text-slate-400 pointer-events-none" />
              </div>
            </div>

            <div className="min-w-0 flex items-center gap-2">
              <ArrowUpDown size={15} className="text-slate-400 shrink-0" />
              <div className="relative flex-1 min-w-0 flex items-center">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  aria-label="Sort players"
                  className="appearance-none w-full h-10 min-w-0 pl-3 pr-8 rounded-xl bg-black/50 border border-white/10 text-xs leading-normal font-semibold text-white whitespace-nowrap truncate focus:outline-none cursor-pointer"
                >
                  <option value="price_desc">Base Price (High)</option>
                  <option value="rating_desc">Rating (High)</option>
                  <option value="name_asc">Name (A–Z)</option>
                </select>
                <ChevronDown size={14} className="absolute right-2.5 text-slate-400 pointer-events-none" />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap gap-1.5">
              {ROLES.map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => {
                    setRoleFilter(role);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                    roleFilter === role
                      ? 'bg-amber-400 text-black'
                      : 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.09] border border-white/10'
                  }`}
                >
                  {role}
                </button>
              ))}
            </div>

            <span className="text-xs text-slate-400 font-mono">
              Showing {displayedPlayers.length} of {filteredPlayers.length} matching players
            </span>
          </div>
        </div>

        {/* Player Cards Grid */}
        {displayedPlayers.length === 0 ? (
          <div className="rounded-2xl bg-white/[0.03] border border-dashed border-white/15 py-16 px-6 text-center">
            <Users size={36} className="mx-auto text-slate-400 mb-3 opacity-60" />
            <h2 className="text-base font-black uppercase tracking-wider text-white mb-1">
              No matching players found
            </h2>
            <p className="text-xs text-slate-400 max-w-sm mx-auto mb-5">
              Try broadening your search term or clearing the active role, nationality, and pool filters.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setRoleFilter('All');
                setOriginFilter('all');
                setPoolFilter('all');
                setSortBy('price_desc');
                setVisibleCount(PAGE_SIZE);
              }}
              className="px-5 py-2.5 rounded-xl bg-white text-black hover:bg-slate-200 text-xs font-black uppercase tracking-wider transition-all cursor-pointer"
            >
              Clear Filters
            </button>
          </div>
        ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {displayedPlayers.map((player) => {
            const retained = retentionLookup.get(player.id);
            const teamMeta = retained ? TEAM_THEME[retained.teamId] : null;
            const overseas = isOverseasPlayer(player);

            return (
              <motion.button
                key={player.id}
                type="button"
                whileHover={{ y: -3 }}
                onClick={() => setSelectedPlayer(player)}
                className="text-left rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 hover:border-amber-400/35 p-4 transition-all flex flex-col justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-xl bg-black/50 border border-white/10 overflow-hidden shrink-0">
                    <img
                      src={player.image || getPlayerAvatar(player.name)}
                      alt={player.name}
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = getPlayerAvatar(player.name);
                      }}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-pixel uppercase px-2 py-0.5 rounded bg-white/10 text-slate-200">
                        {player.role || 'Player'}
                      </span>
                      {overseas && (
                        <span className="text-[9px] font-pixel uppercase px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-400/25">
                          OS
                        </span>
                      )}
                    </div>
                    <h2 className="text-sm font-black text-white truncate mt-1">
                      {player.name}
                    </h2>
                    <p className="text-[11px] text-slate-400">
                      {player.country || 'IND'} {player.pool || player.set ? `• ${player.pool || player.set}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2.5 border-t border-white/10 text-xs">
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                      Base Price
                    </span>
                    <span className="font-black text-amber-300">
                      ₹{formatCrores(player.basePrice || 0)} Cr
                    </span>
                  </div>

                  {retained && teamMeta ? (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-black uppercase"
                      style={{
                        backgroundColor: teamMeta.primary,
                        color: teamMeta.text,
                      }}
                    >
                      <Shield size={10} />
                      {retained.teamId} ₹{formatCrores(retained.price)}Cr
                    </span>
                  ) : (
                    <span className="text-[11px] font-mono text-slate-400">
                      Rating: {player.rating || player.overall || player.points || '—'}
                    </span>
                  )}
                </div>
              </motion.button>
            );
          })}
        </div>
        )}

        {visibleCount < filteredPlayers.length && (
          <div className="mt-8 flex justify-center">
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
              className="px-6 py-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-pixel uppercase tracking-wider text-white transition-all cursor-pointer"
            >
              Load More Players ({filteredPlayers.length - visibleCount} remaining)
            </button>
          </div>
        )}
      </main>

      {/* Player Profile Modal */}
      <AnimatePresence>
        {selectedPlayer && (
          <motion.div
            key="player-profile-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`${selectedPlayer.name} profile`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedPlayer(null);
            }}
            className="fixed inset-0 z-[1200] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-lg rounded-3xl bg-[#0d1017] border border-white/15 p-6 shadow-2xl relative"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedPlayer(null);
                }}
                aria-label="Close player profile"
                className="absolute top-5 right-5 z-10 p-2 rounded-full bg-white/5 hover:bg-white/15 text-slate-400 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>

              <div className="flex items-center gap-4 mb-5">
                <div className="w-20 h-20 rounded-2xl bg-black/50 border border-white/15 overflow-hidden shrink-0">
                  <img
                    src={selectedPlayer.image || getPlayerAvatar(selectedPlayer.name)}
                    alt={selectedPlayer.name}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = getPlayerAvatar(selectedPlayer.name);
                    }}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <span className="text-[10px] font-pixel uppercase tracking-widest text-amber-300">
                    {selectedPlayer.role} • {selectedPlayer.country || 'IND'}
                  </span>
                  <h2 className="text-2xl font-black text-white mt-0.5">{selectedPlayer.name}</h2>
                  <p className="text-xs text-slate-400 mt-1">
                    {selectedPlayer.pool || selectedPlayer.set || 'Auction Pool'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 mb-5 text-center">
                <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10">
                  <span className="text-[10px] uppercase text-slate-400 block">Base Price</span>
                  <span className="text-sm font-black text-amber-300">
                    ₹{formatCrores(selectedPlayer.basePrice || 0)} Cr
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10">
                  <span className="text-[10px] uppercase text-slate-400 block">Rating</span>
                  <span className="text-sm font-black text-white">
                    {selectedPlayer.rating || selectedPlayer.overall || selectedPlayer.points || '—'}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10">
                  <span className="text-[10px] uppercase text-slate-400 block">Category</span>
                  <span className="text-sm font-black text-white">
                    {isOverseasPlayer(selectedPlayer) ? 'Overseas' : 'Domestic'}
                  </span>
                </div>
              </div>

              {selectedPlayer.stats && (
                <div className="rounded-2xl bg-black/40 border border-white/10 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center text-xs">
                  {Object.entries(selectedPlayer.stats).slice(0, 8).map(([key, val]) => (
                    <div key={key}>
                      <span className="text-[10px] uppercase text-slate-400 block">{key}</span>
                      <span className="font-bold text-white">{String(val ?? '—')}</span>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <Footer />
    </div>
  );
}
