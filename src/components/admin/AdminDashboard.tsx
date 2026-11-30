import React, { useState, useEffect } from 'react';
import {
  User,
  Outlet,
  MasterTransaction,
  OutletSlug,
  TransactionStatus,
} from '../../types';
import { store, calculateDiscountBreakdown } from '../../db/store';
import { SidebarShell, SidebarNavItem } from '../common/SidebarShell';
import { StatTile } from '../common/StatTile';
import { StatusChip } from '../common/StatusChip';
import { TransactionDetailsModal } from '../common/TransactionDetailsModal';
import { CentralizedCalendar } from '../common/CentralizedCalendar';
import { SpaceAvailabilityBoard } from '../common/SpaceAvailabilityBoard';
import { FrontDeskTimerBoard, FrontDeskKpiGrid } from './FrontDeskKpiSection';
import {
  LayoutGrid,
  BookOpen,
  XCircle,
  ChevronDown,
  Eye,
  EyeOff,
} from 'lucide-react';

interface AdminDashboardProps {
  adminUser: User;
  onSelectOutlet: (outletSlug: OutletSlug) => void;
  onOpenProfile: () => void;
  onLogout: () => void;
}

function formatSignedPhp(amount: number): string {
  const abs = Math.abs(amount).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-₱${abs}` : `₱${abs}`;
}

/**
 * Revision 004: Front-Desk Staff Portal (non-admin).
 * Absorbs Gym, separates Parking-Lot & F&B POS, removes Approvals & Outlets admin tabs,
 * migrates KPI grid + privacy eye toggle to Master Ledger, and removes all tx editing.
 */
export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  adminUser,
  onSelectOutlet,
  onOpenProfile,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'ledger'>('dashboard');
  const [isPrivacyHidden, setIsPrivacyHidden] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [transactions, setTransactions] = useState<MasterTransaction[]>([]);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [bannerNotice, setBannerNotice] = useState<{ type: 'info' | 'warn'; text: string } | null>(
    null
  );

  // Filtering (Master Ledger)
  const [txStatusFilter, setTxStatusFilter] = useState<'all' | TransactionStatus>('all');
  const [txOutletFilter, setTxOutletFilter] = useState<'all' | string>('all');
  const [txSearch, setTxSearch] = useState('');

  // Transaction Details (Eye icon)
  const [detailTx, setDetailTx] = useState<MasterTransaction | null>(null);

  // Extend Timer Modal from Dashboard Rolling Timers
  const [extendTx, setExtendTx] = useState<MasterTransaction | null>(null);
  const [extendHours, setExtendHours] = useState<number>(1);

  // Void Request modal (Pending transactions only)
  const [voidingTx, setVoidingTx] = useState<MasterTransaction | null>(null);
  const [voidReason, setVoidReason] = useState<string>('Customer cancelled');
  const [voidNote, setVoidNote] = useState<string>('');

  const loadData = () => {
    setTransactions(store.getTransactions());
    setOutlets(store.getOutlets());
  };

  useEffect(() => {
    loadData();
    const unsub = store.subscribe(() => loadData());
    const ticker = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      unsub();
      window.clearInterval(ticker);
    };
  }, []);

  const showNotice = (type: 'info' | 'warn', text: string) => {
    setBannerNotice({ type, text });
    window.setTimeout(() => {
      setBannerNotice((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  const totalGrossSales = transactions
    .filter((t) => t.transactionStatus === 'paid')
    .reduce((acc, t) => acc + t.totalAmount, 0);

  const pendingBalancesTotal = transactions
    .filter((t) => t.transactionStatus === 'pending')
    .reduce((acc, t) => acc + (t.balanceDue > 0 ? t.balanceDue : t.totalAmount), 0);

  const pendingCount = transactions.filter((t) => t.transactionStatus === 'pending').length;
  const activeTimersCount = transactions.filter(
    (t) =>
      !t.isBorrowEntry &&
      Boolean(t.timerEndsAt) &&
      !t.timerStoppedAt &&
      !t.timerAcknowledged &&
      t.transactionStatus !== 'void' &&
      (!t.timerStartedAt || new Date(t.timerStartedAt).getTime() <= nowMs)
  ).length;

  const todayFormatted = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const filteredTransactions = transactions.filter((t) => {
    const matchesStatus = txStatusFilter === 'all' || t.transactionStatus === txStatusFilter;
    const matchesOutlet = txOutletFilter === 'all' || t.outletSlug === txOutletFilter;
    const q = txSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      t.transactionID.toLowerCase().includes(q) ||
      t.customerName.toLowerCase().includes(q) ||
      t.outletName.toLowerCase().includes(q) ||
      t.outletService.toLowerCase().includes(q);
    return matchesStatus && matchesOutlet && matchesSearch;
  });

  const navItems: SidebarNavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
    { id: 'ledger', label: 'Master Ledger', icon: BookOpen },
  ];

  const handleConfirmExtend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!extendTx || extendHours <= 0) return;
    store.extendTimedTransaction(extendTx.transactionID, extendHours);
    showNotice(
      'info',
      `Extended ${extendTx.customerName} (${extendTx.outletName}) by +${extendHours} hr.`
    );
    setExtendTx(null);
  };

  const handleSubmitFrontDeskVoidRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidingTx || !voidReason) return;
    const res = store.createVoidRequest(
      voidingTx.transactionID,
      adminUser.id,
      adminUser.name,
      adminUser.role,
      voidReason,
      voidNote
    );
    if (res.success) {
      showNotice(
        'info',
        `Void request for ${voidingTx.transactionID} sent to Admin / Accountant for approval.`
      );
    } else {
      showNotice('warn', res.error || 'Only pending transactions can be voided.');
    }
    setVoidingTx(null);
  };

  const frontDeskOutlets = store.getFrontDeskOutlets();

  const sidebarOutletSelector = (
    <div className="px-1 pt-0.5 space-y-1.5">
      <div className="px-2.5 text-[10px] font-extrabold uppercase tracking-wider text-[#1A1A1A]/60">
        Outlet Selector
      </div>
      <div className="relative">
        <select
          value=""
          onChange={(e) => {
            if (e.target.value) onSelectOutlet(e.target.value as OutletSlug);
          }}
          aria-label="Outlet Selector"
          className="w-full px-3.5 py-2.5 pr-8 rounded-xl bg-white/85 hover:bg-white text-[#1A1A1A] font-bold text-xs appearance-none cursor-pointer outline-none border border-[#1A1A1A]/10 shadow-2xs"
        >
          <option value="" disabled>
            Select an outlet...
          </option>
          {frontDeskOutlets.map((o) => (
            <option key={o.id} value={o.slug} className="bg-white text-[#1A1A1A]">
              {o.name}
            </option>
          ))}
        </select>
        <ChevronDown className="w-4 h-4 text-[#1A1A1A] absolute right-2.5 top-2.5 pointer-events-none" />
      </div>
    </div>
  );

  return (
    <SidebarShell
      brandSubLabel="Front-Desk"
      navItems={navItems}
      activeNavId={activeTab}
      onSelectNav={(id) => setActiveTab(id as any)}
      user={adminUser}
      onOpenProfile={onOpenProfile}
      onLogout={onLogout}
      sidebarExtra={sidebarOutletSelector}
    >
      {bannerNotice && (
        <div
          className={`mb-4 p-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            bannerNotice.type === 'warn'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-[#FFE27A] border-[#1A1A1A]/15 text-[#1A1A1A]'
          }`}
        >
          <span>{bannerNotice.text}</span>
          <button
            type="button"
            onClick={() => setBannerNotice(null)}
            className="text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* TAB 1: FRONT-DESK DASHBOARD (Operations: Timers, Space Occupancy, Sync Calendar) */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#1A1A1A]">
              Front-Desk operations
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Merged outlets (incl. Gym) · {todayFormatted}
            </p>
          </div>

          <FrontDeskTimerBoard
            transactions={transactions}
            nowMs={nowMs}
            isPrivacyHidden={isPrivacyHidden}
            onExtendTimer={(tx) => {
              setExtendHours(1);
              setExtendTx(tx);
            }}
          />

          <SpaceAvailabilityBoard />

          <CentralizedCalendar currentUser={adminUser} />
        </div>
      )}

      {/* TAB 2: MASTER LEDGER (Migrated KPIs + Privacy Eye Toggle + Central Transactions) */}
      {activeTab === 'ledger' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[#1A1A1A]">
                Master Ledger
              </h1>
              <p className="text-xs text-gray-500 mt-0.5">
                Centralized sales analytics &amp; transactions across Cafe Lupe · {todayFormatted}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setIsPrivacyHidden((prev) => !prev)}
              aria-label={isPrivacyHidden ? 'Show financial values' : 'Hide financial values'}
              title={isPrivacyHidden ? 'Show dashboard & ledger numbers' : 'Mask prices & totals'}
              className={`px-3.5 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors self-start sm:self-auto ${
                isPrivacyHidden
                  ? 'bg-[#1A1A1A] border-[#1A1A1A] text-white'
                  : 'bg-white border-gray-300 text-[#1A1A1A] hover:bg-gray-50'
              }`}
            >
              {isPrivacyHidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              <span>{isPrivacyHidden ? 'Values hidden' : 'Hide values'}</span>
            </button>
          </div>

          {/* 3-Tile Summary (Removed Managed Outlets & Pending Accounts) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatTile
              label="All outlets today"
              value={isPrivacyHidden ? '*****' : formatSignedPhp(totalGrossSales)}
              sub={isPrivacyHidden ? '***** transactions' : `${transactions.length} transactions`}
              isHighlight={true}
            />
            <StatTile
              label="Pending balances"
              value={isPrivacyHidden ? '*****' : `₱${pendingBalancesTotal.toLocaleString()}`}
              sub={isPrivacyHidden ? '***** open tickets' : `${pendingCount} open tickets`}
            />
            <StatTile
              label="Active timers"
              value={isPrivacyHidden ? '*****' : activeTimersCount}
              sub="Timed arena & KTV sessions"
            />
          </div>

          {/* Migrated KPI Cards & Charts */}
          <FrontDeskKpiGrid
            transactions={transactions}
            outlets={outlets}
            isPrivacyHidden={isPrivacyHidden}
          />

          {/* Central Transactions Table */}
          <div className="bg-white rounded-2xl border border-gray-200/90 overflow-hidden">
            <div className="p-4 sm:px-6 border-b border-gray-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="text-sm font-bold text-[#1A1A1A]">
                Central transactions ({filteredTransactions.length})
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                  placeholder="Search ID, customer, outlet..."
                  className="px-3 py-1.5 rounded-xl border border-gray-200 text-xs text-[#1A1A1A] outline-none w-48"
                />
                <div className="relative">
                  <select
                    value={txOutletFilter}
                    onChange={(e) => setTxOutletFilter(e.target.value)}
                    aria-label="Filter Master Ledger by outlet"
                    className="pl-3 pr-7 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-[#1A1A1A] appearance-none cursor-pointer outline-none"
                  >
                    <option value="all">All outlets</option>
                    {outlets.map((o) => (
                      <option key={o.id} value={o.slug}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-gray-500 absolute right-2 top-2 pointer-events-none" />
                </div>
                <div className="inline-flex p-1 bg-gray-100 rounded-xl gap-0.5">
                  {(['all', 'paid', 'pending', 'void'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setTxStatusFilter(st)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                        txStatusFilter === st
                          ? 'bg-white text-[#1A1A1A] shadow-2xs'
                          : 'text-gray-500 hover:text-[#1A1A1A]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-100 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    <th className="py-3 px-6">ID</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Service</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4">Time</th>
                    <th className="py-3 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-xs">
                  {filteredTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-gray-400">
                        No transactions match the current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredTransactions.map((tx) => {
                      const isBorrow = Boolean(tx.isBorrowEntry);
                      return (
                        <tr
                          key={tx.transactionID}
                          className={`transition-colors ${
                            isBorrow ? 'bg-red-50/75 hover:bg-red-100/70' : 'hover:bg-gray-50/70'
                          }`}
                        >
                          <td className="py-3.5 px-6 font-mono text-gray-500 whitespace-nowrap">
                            {tx.transactionID}
                          </td>
                          <td
                            className={`py-3.5 px-4 font-bold ${
                              isBorrow ? 'text-red-900' : 'text-[#1A1A1A]'
                            }`}
                          >
                            {tx.customerName}
                            {isBorrow && (
                              <span className="ml-2 px-1.5 py-0.5 rounded bg-red-100 text-red-800 text-[10px] font-bold">
                                {tx.isReimbursed ? 'Reimbursed' : 'Borrowed'}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-gray-600 max-w-xs truncate">
                            <span className="font-semibold text-[#1A1A1A]">
                              {tx.outletName.split(' ')[0]}
                            </span>{' '}
                            · {tx.outletService}
                          </td>
                          <td
                            className={`py-3.5 px-4 text-right font-bold tabular-nums whitespace-nowrap ${
                              isBorrow || tx.totalAmount < 0 ? 'text-[#DC2626]' : 'text-[#1A1A1A]'
                            }`}
                          >
                            {isPrivacyHidden ? '₱*****' : formatSignedPhp(tx.totalAmount)}
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <StatusChip status={tx.transactionStatus} size="sm" />
                          </td>
                          <td className="py-3.5 px-4 text-gray-500 whitespace-nowrap tabular-nums">
                            {new Date(tx.transactionDateTime).toLocaleTimeString([], {
                              hour: 'numeric',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="py-3.5 px-6 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setDetailTx(tx)}
                                className="p-1.5 rounded-lg text-gray-500 hover:text-[#1A1A1A] hover:bg-gray-100 cursor-pointer"
                                title="View transaction details"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              {tx.transactionStatus === 'pending' && !isBorrow && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setVoidingTx(tx);
                                    setVoidReason('Customer cancelled');
                                    setVoidNote('');
                                  }}
                                  className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                                  title="Request void (Pending only)"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Void Request Modal (Pending transactions only) */}
      {voidingTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-gray-200 shadow-2xl">
            <h3 className="text-base font-extrabold text-[#1A1A1A]">Request void</h3>
            <div className="mt-3 p-3.5 rounded-xl bg-[#FFE27A] text-[#1A1A1A] text-xs">
              <div className="font-bold font-mono">
                {voidingTx.transactionID} · {voidingTx.customerName}
              </div>
              <div className="text-[#1A1A1A]/80 mt-0.5">
                {voidingTx.outletName} · ₱
                {voidingTx.totalAmount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}
              </div>
            </div>
            <form onSubmit={handleSubmitFrontDeskVoidRequest} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-gray-600 mb-1">Reason *</label>
                <select
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-gray-300 bg-white"
                  required
                >
                  <option value="Customer cancelled">Customer cancelled</option>
                  <option value="Duplicate entry">Duplicate entry</option>
                  <option value="Incorrect service selected">Incorrect service selected</option>
                  <option value="Other adjustment">Other adjustment</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-gray-600 mb-1">Notes (optional)</label>
                <textarea
                  value={voidNote}
                  onChange={(e) => setVoidNote(e.target.value)}
                  placeholder="Add a short note"
                  rows={2}
                  className="w-full p-2.5 rounded-xl border border-gray-300"
                />
              </div>
              <p className="text-[11px] text-gray-500">
                Sent to Admin / Accountant for approval. Paid transactions cannot be voided.
              </p>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setVoidingTx(null)}
                  className="py-2.5 rounded-xl bg-white border border-gray-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2.5 rounded-xl bg-[#FF5252] text-[#1A1A1A] font-bold cursor-pointer"
                >
                  Send request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Extend Session Hours Modal */}
      {extendTx && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/75">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-gray-200 shadow-2xl space-y-4">
            <div>
              <h3 className="text-base font-extrabold text-[#1A1A1A]">Extend session hours</h3>
              <p className="text-xs text-gray-500 mt-0.5 font-mono">
                {extendTx.transactionID} · {extendTx.outletName} · {extendTx.customerName}
              </p>
            </div>
            <form onSubmit={handleConfirmExtend} className="space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-[#F7F7F7] border border-gray-200 space-y-1">
                <div className="flex justify-between text-gray-600">
                  <span>Remembered hourly rate</span>
                  <span className="font-bold text-[#1A1A1A] tabular-nums">
                    ₱{(extendTx.hourlyRate || 0).toLocaleString()}/hr
                  </span>
                </div>
                <div className="flex justify-between text-gray-600">
                  <span>Added charge ({extendHours}h)</span>
                  <span className="font-bold text-[#1A1A1A] tabular-nums">
                    +₱
                    {((extendTx.hourlyRate || 0) * extendHours).toLocaleString('en-PH', {
                      minimumFractionDigits: 2,
                    })}
                  </span>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-gray-600 mb-1.5">Additional hours</label>
                <div className="flex items-center gap-2">
                  {[1, 2, 3].map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setExtendHours(h)}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                        extendHours === h
                          ? 'bg-[#FFE27A] border-[#1A1A1A]/30 text-[#1A1A1A]'
                          : 'bg-white border-gray-300 text-gray-600'
                      }`}
                    >
                      +{h} hr
                    </button>
                  ))}
                  <input
                    type="number"
                    min="1"
                    max="12"
                    value={extendHours}
                    onChange={(e) => setExtendHours(Math.max(1, Number(e.target.value)))}
                    className="w-20 px-3 py-2 rounded-xl border border-gray-300 font-bold tabular-nums text-center"
                  />
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#FFE27A] text-[#1A1A1A] flex justify-between items-baseline">
                <span className="font-semibold">New total payable</span>
                <span className="text-lg font-extrabold tabular-nums">
                  ₱
                  {(
                    extendTx.totalAmount +
                    calculateDiscountBreakdown(
                      (extendTx.hourlyRate || 0) * extendHours,
                      extendTx.discountApplied
                    ).totalAmount
                  ).toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setExtendTx(null)}
                  className="py-2.5 px-4 rounded-xl bg-white border border-gray-300 text-[#1A1A1A] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2.5 px-4 rounded-xl bg-[#FF5252] hover:bg-[#ff3b3b] text-[#1A1A1A] font-bold cursor-pointer"
                >
                  Confirm extension
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {detailTx && (
        <TransactionDetailsModal transaction={detailTx} onClose={() => setDetailTx(null)} />
      )}
    </SidebarShell>
  );
};
