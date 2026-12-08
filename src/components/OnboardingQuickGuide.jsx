import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, X, BookOpen } from 'lucide-react';

const ONBOARDING_KEY = 'ipl_auction_onboarding_dismissed_v1';

export default function OnboardingQuickGuide() {
  const [visible, setVisible] = useState(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem(ONBOARDING_KEY) !== '1';
    } catch {
      return true;
    }
  });

  const dismiss = () => {
    setVisible(false);
    try {
      window.localStorage.setItem(ONBOARDING_KEY, '1');
    } catch {
      // Ignore storage write restriction
    }
  };

  if (!visible) return null;

  return (
    <div className="rounded-2xl bg-amber-500/[0.07] border border-amber-400/25 p-3.5 text-left space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 text-amber-300">
          <Sparkles size={14} className="shrink-0" />
          <span className="text-[10px] font-black uppercase tracking-widest">
            First Auction Quick Guide
          </span>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss quick guide"
          className="text-gray-400 hover:text-white p-0.5 cursor-pointer"
        >
          <X size={13} />
        </button>
      </div>
      <p className="text-[11px] text-gray-300 leading-relaxed">
        Pick a franchise below, choose an auction mode (<strong className="text-white">Mega ₹120 Cr</strong>,{' '}
        <strong className="text-white">Mini ₹130 Cr</strong>, <strong className="text-white">Classic XI</strong>, <strong className="text-white">Sprint</strong>, or <strong className="text-white">Legends</strong>), and practice offline vs AI bots or share a room code across Web, Android, and iOS. Bids step by +₹0.20 Cr below ₹5 Cr and +₹0.25 Cr above (max 8 overseas per Mega squad).
      </p>
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <Link
          to="/guide"
          className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300 hover:text-amber-200 underline"
        >
          <BookOpen size={11} />
          <span>Full Rulebook</span>
        </Link>
        <button
          type="button"
          onClick={dismiss}
          className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[10px] font-bold text-white cursor-pointer"
        >
          Got it
        </button>
      </div>
    </div>
  );
}
