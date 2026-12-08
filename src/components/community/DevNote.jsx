import React, { useState } from 'react';
import { MessageSquare, GraduationCap } from 'lucide-react';
import { DEV_NOTE_CONFIG } from '../../data/feedback';

export default function DevNote() {
  const [avatarError, setAvatarError] = useState(false);

  const openFeedback = () => {
    window.dispatchEvent(new CustomEvent('open-feedback-modal'));
    document.getElementById('feedback-fab-button')?.click();
  };

  return (
    <div className="w-full h-full rounded-2xl sm:rounded-3xl bg-white/[0.02] border border-white/10 p-5 sm:p-7 flex flex-col justify-between backdrop-blur-sm relative overflow-hidden">
      <div>
        {/* Header with Monogram / Avatar & Heading */}
        <div className="flex items-start gap-3.5 mb-5 pb-4 border-b border-white/5">
          <div className="relative w-12 h-12 rounded-2xl overflow-hidden bg-gradient-to-br from-blue-600/30 to-amber-500/20 border border-white/15 shrink-0 shadow-md">
            {DEV_NOTE_CONFIG.avatarUrl && !avatarError ? (
              <img
                src={DEV_NOTE_CONFIG.avatarUrl}
                alt={DEV_NOTE_CONFIG.name}
                onError={() => setAvatarError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center font-pixel text-xs text-white font-bold">
                {DEV_NOTE_CONFIG.initials || 'VR'}
              </div>
            )}
            <div className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-black" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-pixel text-sm sm:text-base uppercase tracking-wider text-white">
                {DEV_NOTE_CONFIG.heading}
              </h3>
            </div>
            <p className="text-[11px] sm:text-xs text-amber-300/90 font-semibold mt-0.5">
              {DEV_NOTE_CONFIG.subtitle || `${DEV_NOTE_CONFIG.name} | ${DEV_NOTE_CONFIG.role}`}
            </p>
            <p className="inline-flex items-center gap-1.5 text-[10px] text-slate-400 mt-1">
              <GraduationCap size={12} className="text-blue-400 shrink-0" />
              <span>{DEV_NOTE_CONFIG.institutionLine}</span>
            </p>
          </div>
        </div>

        {/* Personalized Developer Note */}
        <div className="space-y-2.5 text-xs sm:text-[13px] leading-relaxed text-slate-300 font-normal mb-6">
          {(DEV_NOTE_CONFIG.paragraphs || [DEV_NOTE_CONFIG.copy]).map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>

        {/* What Powers This Platform Strip */}
        <div className="mb-6">
          <span className="text-[9px] font-pixel uppercase tracking-widest text-slate-400 block mb-2.5">
            WHAT POWERS THIS PLATFORM
          </span>
          <div className="flex flex-wrap gap-2">
            {DEV_NOTE_CONFIG.chips.map((chip, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/40 border border-white/10 font-pixel text-[9px] uppercase tracking-wider text-slate-200"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                {chip}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Action Buttons Row */}
      <div className="pt-4 border-t border-white/5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={openFeedback}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-200 text-slate-950 font-pixel text-[10px] uppercase tracking-wider transition-all cursor-pointer shadow-md active:scale-95"
        >
          <MessageSquare size={13} />
          <span>{DEV_NOTE_CONFIG.feedbackBtnText}</span>
        </button>
      </div>
    </div>
  );
}
