import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  HelpCircle,
  Gavel,
  Coins,
  Users,
  Timer,
  WifiOff,
  CheckCircle2,
  BookOpen,
  ChevronDown,
  ShieldCheck,
} from 'lucide-react';
import { AUCTION_MODES } from '../../shared/branding.js';

const SECTIONS = [
  {
    id: 'overview',
    num: '1',
    icon: BookOpen,
    title: 'Overview',
    summary:
      'IPL Auction is a real-time multiplayer cricket draft where franchise managers compete to sign marquee stars, capped internationals, all-rounders, and uncapped prospects.',
    bullets: [
      'Every franchise enters with an authoritative salary purse and squad quota rules.',
      'Your objective is to build the highest-rated, role-balanced squad without exceeding your budget or overseas limit.',
      'All bids, timers, team budgets, and sold rosters are synchronized through PostgreSQL and WebSockets so every participant sees the same live state.',
    ],
  },
  {
    id: 'flow',
    num: '2',
    icon: Gavel,
    title: 'Step-by-Step Auction Flow',
    summary:
      'Follow a structured 9-stage auction lifecycle from room creation to final squad scoring:',
    bullets: [
      '1. Join or create a room and claim one of the 10 available IPL franchises in the lobby.',
      '2. Once at least 2 franchises are claimed (humans or AI bots), the host starts the auction.',
      '3. The server loads the shuffled player pool and presents the first player with role badges, career stats, and base price.',
      '4. Any eligible manager submits the opening bid at the base price (or jumps ahead with quick-increment buttons).',
      '5. Valid bids update the Current Bid and Leading Bidder immediately across all connected browsers and mobile clients.',
      '6. Each valid bid resets the countdown clock so rivals have time to respond.',
      '7. When the countdown reaches 0 (or all non-leading humans vote to pass), the lot closes automatically.',
      '8. If a valid highest bidder exists, the player is marked SOLD, added to that franchise squad, and their purse is deducted atomically; otherwise the player is marked UNSOLD.',
      '9. After a brief celebration transition, the auction advances to the next player until all lots finish or the host ends the auction.',
    ],
  },
  {
    id: 'bidding',
    num: '3',
    icon: ShieldCheck,
    title: 'Bidding Rules',
    summary:
      'Every bid follows official paddle increments and strict server-side authorization checks:',
    bullets: [
      'Opening Bid: First valid bid on any player starts at their listed Base Price (e.g., ₹0.20 Cr to ₹2.00 Cr).',
      'Standard Increment Below ₹5.00 Cr: Each paddle raise adds +₹20 Lakhs (+₹0.20 Cr).',
      'Standard Increment At or Above ₹5.00 Cr: Each paddle raise adds +₹25 Lakhs (+₹0.25 Cr).',
      'Quick Jump Controls: You can also use +0.5 Cr, +0.75 Cr, or +1 Cr jump buttons when you want to accelerate bidding.',
      'No Self-Outbidding: While your franchise is already the Leading Bidder, bid buttons are locked so you cannot outbid yourself.',
      'Authoritative Confirmation: Bids are committed in PostgreSQL first—no unconfirmed bid becomes official until the server broadcasts it to the room.',
    ],
  },
  {
    id: 'purse',
    num: '4',
    icon: Coins,
    title: 'Purse / Budget Rules',
    summary:
      'Strict budget enforcement prevents negative balances or unfunded bids across every mode:',
    bullets: [
      'Remaining purse is checked on the backend before accepting every single bid.',
      'Your purse is deducted only when the hammer comes down and the player is officially SOLD to your team.',
      'In Mini Auction mode (₹130.0 Cr cap), pre-existing IPL retentions are pre-deducted from your starting remaining purse.',
    ],
  },
  {
    id: 'squad',
    num: '5',
    icon: Users,
    title: 'Squad & Overseas Player Rules',
    summary:
      'Squad size ceilings and overseas quotas are enforced automatically by the auction engine:',
    bullets: [
      'Once your franchise reaches the mode maximum squad limit, bidding is blocked so you cannot exceed roster capacity.',
      'Players whose country is not IND count toward your overseas slot limit.',
      'When your overseas quota is full (e.g., max 8 overseas in Mega/Mini), bids on overseas players are rejected automatically.',
    ],
  },
  {
    id: 'timer',
    num: '6',
    icon: Timer,
    title: 'Countdown & Simultaneous Bid Handling',
    summary:
      'A server-authoritative clock keeps all connected players synchronized regardless of local device clock differences:',
    bullets: [
      'The backend sets an exact timer deadline (default 10s, configurable by host to 5s, 10s, 15s, or 20s) and calibrates client clocks via serverTime offsets.',
      'Every accepted bid resets the lot countdown back to the full configured duration and clears pass votes.',
      'If two teams click Place Bid at the exact same moment, PostgreSQL row locking serializes the requests: the first valid transaction wins the current amount, and the trailing request is safely rejected with "Another team has already placed a higher bid."',
    ],
  },
  {
    id: 'connections',
    num: '7',
    icon: WifiOff,
    title: 'Disconnection, Reconnection & Room Lifecycle Rules',
    summary:
      'Built-in resilience ensures browser refreshes and network drops never corrupt bids or squads:',
    bullets: [
      'Multi-Tab & Multi-Device Safe: Presence tracks active authenticated WebSocket connections—closing one tab does not mark you offline if another tab remains open.',
      'Seamless Reconnect: Refreshing or reconnecting restores the exact current player, current bid, leading bidder, timer, purses, and squads.',
      'Active Auction Safety: If the room creator or all human managers disconnect during a live auction, the auction pauses automatically with state preserved.',
      '5-Minute Room Expiration: Waiting rooms with no connected users—or whose creator stays offline for 5 continuous minutes—automatically expire while keeping recorded history intact.',
    ],
  },
  {
    id: 'sold-unsold',
    num: '8',
    icon: CheckCircle2,
    title: 'Sold & Unsold Players',
    summary:
      'Only backend-confirmed transactions finalize ownership:',
    bullets: [
      'SOLD: Player is added to the winning franchise squad, purchase price is debited in PostgreSQL, and the signing is recorded in room history and the global SOLD signings feed.',
      'UNSOLD: If timer expires with NO BIDS (or eligible managers agree to Pass with zero bids), the player is marked UNSOLD with zero purse deducted.',
      'Host Controls: The room host can also Pause/Resume the timer, finalize an expired/ready lot cleanly, or advance directly from celebration cards via NEXT.',
    ],
  },
];

const HOW_IT_WORKS_FAQS = [
  {
    q: 'What happens when two teams bid at the same time?',
    a: 'All bids go through an atomic PostgreSQL transaction lock on the auction room. The first committed bid updates the current bid, sets that team as the Leading Bidder, and resets the timer. The second simultaneous request immediately receives "Another team has already placed a higher bid" so two teams can never win at the same price.',
  },
  {
    q: 'Why did the timer reset?',
    a: 'Every newly confirmed bid resets the countdown back to the room bid timer (default 10 seconds, or the host setting) and clears prior pass votes so competing franchises get a fair chance to respond.',
  },
  {
    q: "Why can't I place a bid?",
    a: 'You cannot bid if: (1) you have not joined a franchise or you are spectating, (2) you already hold the highest bid, (3) your remaining purse is lower than the next required bid, (4) your squad has hit its maximum size or overseas player limit, (5) the auction is paused or ended, or (6) your internet connection is currently reconnecting.',
  },
  {
    q: 'What happens if I lose internet connection?',
    a: 'Your browser automatically shifts to Reconnecting state and retries WebSocket connection while fetching any missed PostgreSQL snapshot updates upon recovery. Your team, purse, and signed players remain completely intact on the server. If the creator or all participants drop during an active auction, the room auto-pauses safely.',
  },
  {
    q: 'What happens when a player goes unsold?',
    a: 'If the countdown hits zero with zero valid bids (or all eligible managers vote to pass), the backend records the lot as UNSOLD, leaves all franchise purses untouched, shows an Unsold card briefly, and advances to the next player.',
  },
  {
    q: "Why can't the leading bidder bid again on the same player?",
    a: 'Once your franchise holds the highest confirmed bid, the Place Bid button locks ("You Hold Highest Bid") to protect you from accidentally raising the price against yourself. It unlocks automatically as soon as another franchise outbids you.',
  },
  {
    q: 'How is a room closed automatically?',
    a: 'Waiting rooms close automatically after 5 continuous minutes with zero connected participants, or if the room creator disconnects and remains offline for 5 continuous minutes. Live/active auctions never silently vanish after 5 minutes—they auto-pause safely to preserve bids and squads, allowing acting host recovery after timeout.',
  },
];

const HowAuctionWorksModal = ({ isOpen, onClose }) => {
  const [openFaq, setOpenFaq] = useState(0);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/80 backdrop-blur-md z-[130]"
          />
          <div className="fixed inset-0 z-[140] flex items-center justify-center p-2.5 sm:p-6 pointer-events-none">
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="how-auction-works-title"
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto w-full max-w-4xl max-h-[90vh] bg-[#0c0d10] border border-white/15 rounded-2xl sm:rounded-3xl shadow-[0_32px_90px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden text-white"
            >
              {/* Modal Header */}
              <div className="px-4 sm:px-6 py-4 border-b border-white/10 bg-[#0e1015] flex items-center justify-between gap-4 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
                    <HelpCircle size={20} />
                  </div>
                  <div className="min-w-0">
                    <h2
                      id="how-auction-works-title"
                      className="text-sm sm:text-lg font-pixel uppercase tracking-wider text-white truncate"
                    >
                      How IPL Auction Works
                    </h2>
                    <p className="text-[10px] sm:text-xs text-slate-400 font-medium truncate">
                      Live bidding mechanics, purse constraints, timer rules &amp; FAQs
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close How Auction Works modal"
                  className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Scrollable Content */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 custom-scrollbar">
                {/* Quick Mode Summary Strip */}
                <div className="bg-white/[0.02] border border-white/10 rounded-2xl p-3.5 sm:p-4">
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">
                    Supported Auction Formats &amp; Limits
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                    {AUCTION_MODES.map((m) => (
                      <div
                        key={m.id}
                        className="bg-[#12141a] border border-white/10 rounded-xl p-2.5 flex flex-col justify-between"
                      >
                        <div>
                          <span className="text-[8px] font-mono uppercase tracking-widest text-emerald-400 block">
                            {m.badge}
                          </span>
                          <h4 className="text-xs font-black text-white mt-0.5 truncate" title={m.name}>
                            {m.shortName}
                          </h4>
                        </div>
                        <div className="mt-2 pt-2 border-t border-white/5 space-y-0.5 text-[10px] font-mono text-slate-300">
                          <div className="flex justify-between">
                            <span className="text-slate-500">Purse</span>
                            <span className="font-bold text-white">₹{m.budgetCr} Cr</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Squad</span>
                            <span>{m.minSquad === m.maxSquad ? `${m.maxSquad}` : `${m.minSquad}-${m.maxSquad}`}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Max OS</span>
                            <span>{m.maxOverseas}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 8 Structured Sections */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
                  {SECTIONS.map((sec) => {
                    const Icon = sec.icon;
                    return (
                      <section
                        key={sec.id}
                        className="bg-[#111318] border border-white/10 rounded-2xl p-4 flex flex-col gap-2.5"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 text-emerald-400 flex items-center justify-center shrink-0">
                            <Icon size={16} />
                          </div>
                          <div>
                            <span className="text-[9px] font-mono font-bold uppercase tracking-widest text-slate-500 block leading-none">
                              Section {sec.num}
                            </span>
                            <h3 className="text-xs sm:text-sm font-black uppercase tracking-wide text-white mt-0.5">
                              {sec.title}
                            </h3>
                          </div>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">{sec.summary}</p>
                        <ul className="space-y-1.5 text-[11px] sm:text-xs text-slate-400 leading-relaxed pl-1">
                          {sec.bullets.map((line, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400/70 mt-1.5 shrink-0" />
                              <span>{line}</span>
                            </li>
                          ))}
                        </ul>
                      </section>
                    );
                  })}
                </div>

                {/* 7 Interactive FAQs */}
                <section className="bg-[#111318] border border-white/10 rounded-2xl p-4 sm:p-5">
                  <h3 className="text-xs sm:text-sm font-pixel uppercase tracking-wider text-white mb-1">
                    Frequently Asked Questions
                  </h3>
                  <p className="text-[11px] text-slate-400 mb-4">
                    Quick answers to common live-bidding &amp; connection scenarios.
                  </p>
                  <div className="divide-y divide-white/10 border-t border-white/10">
                    {HOW_IT_WORKS_FAQS.map((faq, idx) => {
                      const expanded = openFaq === idx;
                      return (
                        <div key={idx}>
                          <button
                            type="button"
                            onClick={() => setOpenFaq(expanded ? -1 : idx)}
                            className="w-full py-3 flex items-center justify-between gap-3 text-left text-xs sm:text-sm font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer"
                          >
                            <span>{faq.q}</span>
                            <ChevronDown
                              size={16}
                              className={`shrink-0 text-slate-400 transition-transform duration-200 ${
                                expanded ? 'rotate-180 text-emerald-400' : ''
                              }`}
                            />
                          </button>
                          {expanded && (
                            <div className="pb-3 text-[11px] sm:text-xs text-slate-400 leading-relaxed">
                              {faq.a}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>

              {/* Footer */}
              <div className="px-4 sm:px-6 py-3 border-t border-white/10 bg-[#0e1015] flex items-center justify-end shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs uppercase tracking-wider transition-all cursor-pointer active:scale-95"
                >
                  Got It — Back to Auction
                </button>
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
};

export default HowAuctionWorksModal;
