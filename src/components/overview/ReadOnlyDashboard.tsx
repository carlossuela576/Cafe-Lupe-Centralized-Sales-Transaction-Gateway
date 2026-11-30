import React, { useEffect, useState } from 'react';
import { MasterTransaction, User } from '../../types';
import { store } from '../../db/store';
import { CentralizedCalendar } from '../common/CentralizedCalendar';
import { SpaceAvailabilityBoard } from '../common/SpaceAvailabilityBoard';
import { formatCountdownClock, formatTimerEndManila } from '../../utils/timeFormat';
import { LogOut, Timer } from 'lucide-react';

interface ReadOnlyDashboardProps {
  currentUser: User;
  onLogout: () => void;
}

/**
 * Revision 004 General View Log-in Interface
 * Strictly includes ONLY:
 * 1. Pending Rolling Timers (with Remaining Session Time + Philippine Time TimerEndDisplay)
 * 2. Available tables/rooms on each outlet
 * 3. Centralized Calendar (Read-Only)
 */
export const ReadOnlyDashboard: React.FC<ReadOnlyDashboardProps> = ({ currentUser, onLogout }) => {
  const [transactions, setTransactions] = useState<MasterTransaction[]>(() => store.getTransactions());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const refresh = () => setTransactions(store.getTransactions());
    refresh();
    const unsub = store.subscribe(refresh);
    const ticker = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      unsub();
      window.clearInterval(ticker);
    };
  }, []);

  const rollingTimers = transactions.filter(
    (t) =>
      t.timerEndsAt &&
      !t.timerStoppedAt &&
      t.transactionStatus !== 'void' &&
      !t.isBorrowEntry &&
      (!t.timerStartedAt || new Date(t.timerStartedAt).getTime() <= nowMs) &&
      (!t.timerAcknowledged || new Date(t.timerEndsAt).getTime() > nowMs)
  );

  return (
    <div className="min-h-[100dvh] bg-[#F7F7F7] text-[#1A1A1A] flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between gap-6">
        <div className="flex items-center gap-3">
          <img
            src="/assets/aistudio/cafelupelogo_3e1124ea.png"
            alt="Cafe Lupe"
            className="h-9 w-auto object-contain"
          />
          <div>
            <h1 className="text-base font-extrabold text-[#1A1A1A] tracking-tight whitespace-nowrap">
              General Staff Overview
            </h1>
            <p className="text-xs text-gray-500 whitespace-nowrap">
              Read-only live operations monitor · Signed in as {currentUser.name}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="px-4 py-2 rounded-xl bg-white border border-gray-300 hover:bg-gray-50 text-[#1A1A1A] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          Exit Overview
        </button>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-6 space-y-6">
        {/* 1. Pending Rolling Timers */}
        <section className="bg-white rounded-2xl border border-gray-200/90 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#FFE27A] text-[#1A1A1A] flex items-center justify-center shrink-0">
                <Timer className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-[#1A1A1A]">
                  Pending rolling session timers
                </h2>
                <p className="text-xs text-gray-500">
                  Remaining session countdown and Philippine Time (PHT) end timestamp
                </p>
              </div>
            </div>
            <span className="text-xs font-bold text-[#1A1A1A] tabular-nums">
              {rollingTimers.length} active
            </span>
          </div>

          {rollingTimers.length === 0 ? (
            <div className="p-5 rounded-xl bg-[#F7F7F7] border border-gray-200 text-xs text-gray-500 text-center">
              No active or pending timed sessions at the moment.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {rollingTimers.map((tx) => {
                const diffSec = tx.timerEndsAt
                  ? Math.max(0, Math.floor((new Date(tx.timerEndsAt).getTime() - nowMs) / 1000))
                  : 0;
                const isExpired = diffSec <= 0;

                return (
                  <div
                    key={tx.transactionID}
                    className={`p-4 rounded-xl border space-y-2 ${
                      isExpired
                        ? 'bg-red-50 border-red-300 text-red-950'
                        : 'bg-[#FFFDF5] border-[#FFE27A] text-[#1A1A1A]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold truncate">{tx.customerName}</div>
                        <div className="text-[11px] text-gray-600 truncate">
                          {tx.outletName} · {tx.outletService}
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-bold uppercase whitespace-nowrap shrink-0 ${
                          isExpired ? 'text-[#DC2626]' : 'text-amber-700'
                        }`}
                      >
                        {isExpired ? 'Expired' : 'Rolling'}
                      </span>
                    </div>

                    <div className="pt-2 border-t border-gray-200/80 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-semibold text-gray-500 uppercase">
                          Remaining Session Time
                        </div>
                        <div className="font-mono text-base font-extrabold tabular-nums">
                          {formatCountdownClock(diffSec)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] font-semibold text-gray-500 uppercase">
                          TimerEndDisplay
                        </div>
                        <div className="font-mono text-xs font-bold tabular-nums text-[#1A1A1A]">
                          {formatTimerEndManila(tx.timerEndsAt)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 2. Available Rooms / Tables / Courts */}
        <SpaceAvailabilityBoard title="Available rooms, courts & tables across outlets" />

        {/* 3. Centralized Calendar (Read-Only) */}
        <CentralizedCalendar
          currentUser={currentUser}
          title="Centralized outlet calendar (Read-only)"
          readOnly={true}
        />
      </main>
    </div>
  );
};
