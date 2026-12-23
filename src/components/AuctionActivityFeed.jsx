import React, { useState, useEffect, useMemo } from 'react';
import { TEAMS, TEAM_THEME } from '../data/teams';
import { getPlayerAvatar } from '../lib/auctionDisplay';
import { normalizeSoldSignings } from '../lib/directoryApi';
import { motion, AnimatePresence } from 'framer-motion';
import { Radio, Gavel } from 'lucide-react';
import { SingleAdUnit } from './AdSlot';
import { useOptionalConsent } from '../hooks/useCookieConsent';

const DEFAULT_CLIENT_ID = '';
const DEFAULT_ACTIVITY_FEED_SLOT = import.meta.env.VITE_ADSENSE_ACTIVITY_FEED_SLOT || '';

const TEAM_BY_ID = new Map(TEAMS.map((t) => [t.id, t]));

const formatRelativeTime = (ts, nowMs) => {
  if (!ts) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 5) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
};

export default function AuctionActivityFeed({
  activeCount = 0,
  stats = null,
  streamStatus = 'connecting',
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const hasOptionalConsent = useOptionalConsent();

  const hasKnownCounts = stats?.liveAuctionsCount !== null && stats?.liveAuctionsCount !== undefined;
  const liveBiddingCount = hasKnownCounts
    ? Number(stats.liveAuctionsCount || 0) + Number(stats.pausedAuctionsCount || 0)
    : stats?.activeCount ?? activeCount ?? 0;

  const waitingRoomsCount = stats?.waitingRoomsCount ?? null;
  const connectedClients = Number(stats?.connectedClients || 0);
  const totalRooms = stats?.totalCount ?? null;

  const rawLiveFeed = stats?.liveFeed;
  const rawRecentSignings = stats?.recentSignings;

  const signings = useMemo(() => {
    const source =
      Array.isArray(rawRecentSignings) && rawRecentSignings.length > 0
        ? rawRecentSignings
        : Array.isArray(rawLiveFeed)
        ? rawLiveFeed
        : [];
    return normalizeSoldSignings(source)
      .sort((a, b) => (Number(b.priceCr || 0) - Number(a.priceCr || 0)) || ((b.timestamp || 0) - (a.timestamp || 0)))
      .slice(0, 10)
      .map((item) => {
      const teamMeta = TEAM_BY_ID.get(item.teamId);
      const fullTeamName =
        item.teamName && item.teamName !== item.teamId
          ? item.teamName
          : TEAM_THEME[item.teamId]?.fullName || teamMeta?.name || item.teamId;
      return {
        ...item,
        teamName: fullTeamName,
        teamLogo: item.teamLogo || teamMeta?.logo || '/logos/MI.svg',
      };
    });
  }, [rawLiveFeed, rawRecentSignings]);

  useEffect(() => {
    if (signings.length === 0) return undefined;
    const id = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, [signings.length]);

  const isConnected = streamStatus === 'connected';
  const isReconnecting = streamStatus === 'reconnecting' || streamStatus === 'connecting';

  const clientId = import.meta.env.VITE_ADSENSE_CLIENT_ID || DEFAULT_CLIENT_ID;
  const adSlot =
    import.meta.env.VITE_ADSENSE_ACTIVITY_FEED_SLOT ||
    import.meta.env.VITE_ADSENSE_SIDEBAR_ACTIVITY_SLOT ||
    import.meta.env.VITE_ADSENSE_LANDING_SLOT_2 ||
    DEFAULT_ACTIVITY_FEED_SLOT;

  return (
    <>
      {/* Background glow blob */}
      <div className="absolute -top-12 -right-12 w-24 h-24 bg-white/5 blur-[40px] rounded-full pointer-events-none" />

      {/* Card Header */}
      <div className="flex flex-col flex-shrink-0">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-pixel uppercase text-white tracking-wider leading-none flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                liveBiddingCount > 0 || isConnected
                  ? 'bg-emerald-400 animate-pulse'
                  : isReconnecting
                  ? 'bg-amber-400 animate-pulse'
                  : 'bg-slate-500'
              }`}
            />
            <span>LIVE AUCTION ACTIVITY</span>
          </h2>

          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[8px] sm:text-[9px] font-black uppercase tracking-wider border ${
              isConnected
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                : isReconnecting
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                : 'bg-slate-500/10 border-white/10 text-slate-400'
            }`}
          >
            <Radio size={10} />
            <span>{isConnected ? 'Live Stream' : isReconnecting ? 'Connecting' : 'Offline'}</span>
          </span>
        </div>

        {/* Dynamic Activity Stats Badges */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 mt-2.5 select-none">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
            <span className="text-[9px] sm:text-[10px] font-pixel uppercase tracking-widest leading-none">
              {liveBiddingCount} Live
            </span>
          </div>
          {waitingRoomsCount !== null && waitingRoomsCount > 0 && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-300">
              <span className="text-[9px] sm:text-[10px] font-pixel uppercase tracking-widest leading-none">
                {waitingRoomsCount} Waiting
              </span>
            </div>
          )}
          {connectedClients > 0 && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-300">
              <span className="text-[9px] sm:text-[10px] font-pixel uppercase tracking-widest leading-none">
                {connectedClients} Connected
              </span>
            </div>
          )}
          {totalRooms !== null && totalRooms > 0 && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/10 text-gray-300">
              <span className="text-[9px] sm:text-[10px] font-pixel uppercase tracking-widest leading-none">
                {totalRooms} Rooms Total
              </span>
            </div>
          )}
        </div>

        {/* Divider Line */}
        <div className="w-full h-px bg-white/10 my-3.5" />

        {/* Live Signings Header Label */}
        <div className="flex items-center justify-between gap-2 mb-2.5 flex-shrink-0">
          <span className="text-[10px] text-gray-300 font-pixel uppercase tracking-widest">
            Confirmed Signings
          </span>
          <span className="text-[9px] font-semibold uppercase tracking-wider text-gray-500">
            PostgreSQL Real-Time Feed
          </span>
        </div>
      </div>

      {/* Real-Time Committed SOLD Signings Feed */}
      <div className="min-h-[168px] max-h-[250px] overflow-y-auto custom-scrollbar relative flex flex-col gap-2 pr-0.5">
        {signings.length === 0 ? (
          <div className="flex-1 min-h-[148px] flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-white/10 bg-white/[0.015] px-4 py-5">
            <Gavel size={20} className="text-slate-500 mb-2" />
            <p className="text-[11px] font-black uppercase tracking-wider text-slate-300">
              No players sold yet.
            </p>
            <p className="text-[10px] text-slate-500 mt-1 max-w-xs leading-relaxed">
              Confirmed player signings appear here automatically once completed in an auction.
            </p>
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {signings.slice(0, 12).map((item) => {
              const relTime = formatRelativeTime(item.timestamp, nowMs);
              const exactTime = item.timestamp
                ? new Date(item.timestamp).toLocaleString()
                : undefined;

              return (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="w-full flex-shrink-0"
                >
                  <div className="glisse-feed-row flex items-center justify-between gap-3 p-2.5 rounded-xl group">
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                      <img
                        src={item.playerImage || getPlayerAvatar(item.playerName)}
                        alt={item.playerName}
                        decoding="async"
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = getPlayerAvatar(item.playerName);
                        }}
                        className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg object-cover object-top border border-white/10 bg-white/5 shrink-0"
                      />

                      <div className="min-w-0 flex-1">
                        <p className="text-xs sm:text-[13px] font-black text-white tracking-tight truncate">
                          {item.playerName}
                        </p>
                        <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                          <img
                            src={item.teamLogo || '/logos/MI.svg'}
                            alt={item.teamName}
                            decoding="async"
                            loading="lazy"
                            className="w-3.5 h-3.5 object-contain shrink-0"
                          />
                          <span className="text-[10px] sm:text-[11px] font-semibold text-slate-300 truncate">
                            {item.teamName}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end shrink-0 gap-1">
                      <div className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[8px] font-black uppercase tracking-wider leading-none">
                          SOLD
                        </span>
                        <span className="text-xs sm:text-[13px] font-black text-amber-300 tabular-nums tracking-tight whitespace-nowrap">
                          ₹{Number(item.priceCr || 0).toFixed(2)} Cr
                        </span>
                      </div>
                      {relTime && (
                        <span
                          title={exactTime}
                          className="text-[9px] font-mono text-gray-400 uppercase whitespace-nowrap"
                        >
                          {relTime}
                        </span>
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        )}
      </div>

      {/* Divider between Signings and Sponsored Ad (Desktop/Laptop only) */}
      {hasOptionalConsent && clientId && adSlot && (
        <>
          <div className="hidden sm:block w-full h-px bg-white/10 my-2.5 sm:my-3" />

          {/* Bottom Half: Sponsored Display Ad (Desktop/Laptop only) */}
          <div className="hidden sm:flex flex-col flex-1 min-h-0 pt-0.5">
            <div className="flex items-center justify-between mb-1.5 px-0.5">
              <span className="text-[9px] font-pixel uppercase tracking-widest text-gray-400">
                Sponsored Link
              </span>
            </div>
            <SingleAdUnit slot={adSlot} clientId={clientId} />
          </div>
        </>
      )}
    </>
  );
}
