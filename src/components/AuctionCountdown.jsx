import React, { useState, useEffect, useRef, memo, useCallback } from 'react';
import { motion } from 'framer-motion';
import { clampTimer, pausedRemainingMs, timerProgress } from '../lib/auctionDisplay';

const AuctionCountdown = ({
   displayAuctionState,
   configuredBidTimer = 10,
   isAdmin = false,
   roomId,
   endPlayerAuction,
   getSyncedTime,
   playBeep,
   variant = 'all'
}) => {
   const timerTotal = configuredBidTimer > 0 ? configuredBidTimer : 10;
   const isTimerBidding = displayAuctionState?.status === 'bidding';
   const isTimerPaused = displayAuctionState?.status === 'paused';

   const getTime = useCallback(() => {
      return getSyncedTime ? getSyncedTime() : Date.now();
   }, [getSyncedTime]);

   const getTimeRef = useRef(getTime);
   const playBeepRef = useRef(playBeep);
   const endPlayerAuctionRef = useRef(endPlayerAuction);
   useEffect(() => {
      getTimeRef.current = getTime;
   }, [getTime]);
   useEffect(() => {
      playBeepRef.current = playBeep;
   }, [playBeep]);
   useEffect(() => {
      endPlayerAuctionRef.current = endPlayerAuction;
   }, [endPlayerAuction]);

   const calculateTimeState = useCallback(() => {
      const nowMs = getTime();
      const rawMsRemaining = isTimerPaused
         ? pausedRemainingMs(displayAuctionState)
         : (isTimerBidding && displayAuctionState?.timerEndsAt
            ? Math.max(0, displayAuctionState.timerEndsAt - nowMs)
            : 0);
      const rawSecondsRemaining = (isTimerBidding || isTimerPaused)
         ? Math.ceil(rawMsRemaining / 1000)
         : 0;
      const secondsRemaining = (isTimerBidding || isTimerPaused)
         ? clampTimer(rawSecondsRemaining, timerTotal)
         : 0;
      const timerPercent = (isTimerBidding || isTimerPaused)
         ? timerProgress(rawSecondsRemaining, timerTotal)
         : 0;

      return { rawMsRemaining, rawSecondsRemaining, secondsRemaining, timerPercent };
   }, [displayAuctionState, getTime, isTimerPaused, isTimerBidding, timerTotal]);

   const [timeState, setTimeState] = useState(calculateTimeState);

   // Synchronize time state when core auction state changes
   useEffect(() => {
      setTimeState(calculateTimeState());
   }, [calculateTimeState]);

   const lastBeepedSecRef = useRef(-1);
   const lastSyncTriggerAtRef = useRef(0);
   const syncRetryCountRef = useRef(0);
   const endTimerRef = useRef(null);

   // Reset sync retry counter when player, bid sequence, or timer deadline changes
   useEffect(() => {
      lastSyncTriggerAtRef.current = 0;
      syncRetryCountRef.current = 0;
      if (endTimerRef.current) {
         clearTimeout(endTimerRef.current);
         endTimerRef.current = null;
      }
   }, [displayAuctionState?.playerId, displayAuctionState?.lotSeq, displayAuctionState?.bidSeq, displayAuctionState?.timerEndsAt]);

   const auctionStatus = displayAuctionState?.status;
   const auctionTimerEndsAt = displayAuctionState?.timerEndsAt;

   // Independent 200ms timer loop isolated inside AuctionCountdown without teardown churn
   useEffect(() => {
      if (!auctionStatus || (auctionStatus !== 'bidding' && auctionStatus !== 'paused')) {
         return;
      }

      if (auctionStatus === 'paused') {
         setTimeState(calculateTimeState());
         return;
      }

      lastBeepedSecRef.current = -1;

      const interval = setInterval(() => {
         const rawMs = auctionTimerEndsAt - getTimeRef.current();
         const diff = Math.max(0, Math.ceil(rawMs / 1000));

         if (diff > 0) {
            syncRetryCountRef.current = 0;
         }

         if (diff <= 5 && diff > 0 && diff !== lastBeepedSecRef.current) {
            lastBeepedSecRef.current = diff;
            if (playBeepRef.current) {
               playBeepRef.current(diff === 1 ? 880 : 440, 0.1);
            }
         }

         const rawSec = auctionStatus === 'bidding' ? Math.ceil(rawMs / 1000) : 0;
         const sec = clampTimer(rawSec, timerTotal);
         const pct = timerProgress(rawSec, timerTotal);

         setTimeState({
            rawMsRemaining: rawMs,
            rawSecondsRemaining: rawSec,
            secondsRemaining: sec,
            timerPercent: pct
         });

         if (diff === 0 && auctionStatus === 'bidding') {
            const thresholdMs = isAdmin ? -250 : -900;
            const nowWall = Date.now();
            const canRetry =
               rawMs <= thresholdMs &&
               syncRetryCountRef.current < 4 &&
               nowWall - lastSyncTriggerAtRef.current >= 1400;
            if (canRetry) {
               lastSyncTriggerAtRef.current = nowWall;
               syncRetryCountRef.current += 1;
               if (endTimerRef.current) clearTimeout(endTimerRef.current);
               endTimerRef.current = setTimeout(() => {
                  if (endPlayerAuctionRef.current && roomId) {
                     endPlayerAuctionRef.current(roomId);
                  }
               }, 200);
            }
         }
      }, 200);

      return () => {
         clearInterval(interval);
         if (endTimerRef.current) {
            clearTimeout(endTimerRef.current);
            endTimerRef.current = null;
         }
      };
   }, [
      auctionTimerEndsAt,
      auctionStatus,
      displayAuctionState?.remainingMs,
      displayAuctionState?.pausedAt,
      displayAuctionState?.playerId,
      isAdmin,
      roomId,
      timerTotal,
      calculateTimeState
   ]);

   const { secondsRemaining, timerPercent } = timeState;

   const renderProgressBar = () => (
      <div className="absolute top-0 inset-x-0 h-0.5 sm:h-1 bg-white/5 pointer-events-none z-30">
         <motion.div
            initial={{ width: "100%" }}
            animate={{ width: `${timerPercent}%` }}
            className={`h-full transition-colors duration-1000 ${
               isTimerPaused
                  ? 'bg-gray-500'
                  : secondsRemaining < 5
                     ? 'bg-red-500 shadow-[0_0_15px_rgba(239,68,68,0.5)]'
                     : 'bg-green-500 shadow-[0_0_15px_rgba(34,197,94,0.5)]'
            }`}
         />
      </div>
   );

   const renderBadge = () => (
      <div
         className={`w-12 h-12 sm:w-14 sm:h-14 xl:w-16 xl:h-16 rounded-full flex flex-col items-center justify-center transition-all duration-300 border-2 ${
            isTimerPaused
               ? 'border-slate-500/50 bg-[#0c0d10] text-slate-300'
               : secondsRemaining < 5
                  ? 'border-red-500 bg-[#0c0d10] text-red-500'
                  : 'border-emerald-500/50 bg-[#0c0d10] text-emerald-400'
         }`}
      >
         {isTimerPaused ? (
            <>
               <span className="text-base sm:text-lg xl:text-xl font-black leading-none">{secondsRemaining}</span>
               <span className="text-[6px] md:text-[7px] font-bold tracking-widest uppercase mt-0.5 text-slate-400">PAUSED</span>
            </>
         ) : (
            <>
               <span className="text-base sm:text-lg xl:text-xl font-black leading-none">{secondsRemaining}</span>
               <span className="text-[6px] md:text-[7px] font-bold tracking-widest uppercase mt-0.5">Sec</span>
            </>
         )}
      </div>
   );

   if (variant === 'bar') return renderProgressBar();
   if (variant === 'badge') return renderBadge();

   return (
      <>
         {renderProgressBar()}
         {renderBadge()}
      </>
   );
};

export default memo(AuctionCountdown);

