import React, { useState, useEffect } from 'react';
import {
  User,
  Outlet,
  OutletSlug,
  MasterTransaction,
  TransactionStatus,
  CashConfirmation,
  VoidRequest,
  BorrowRecord,
  DepositSlipRecord,
} from '../../types';
import { store } from '../../db/store';
import { SidebarShell, SidebarNavItem } from '../common/SidebarShell';
import { StatTile } from '../common/StatTile';
import { StatusChip } from '../common/StatusChip';
import { TransactionDetailsModal } from '../common/TransactionDetailsModal';
import { CentralizedCalendar } from '../common/CentralizedCalendar';
import { formatDateTimeManila } from '../../utils/timeFormat';
import {
  CashDepositValidationView,
  FinancialAnalysisView,
  ForecastingView,
  DecisionAdvisorView,
  ForecastResult,
} from './AccountantAiViews';
import {
  LayoutGrid,
  Banknote,
  CheckSquare,
  Building2,
  HandCoins,
  Eye,
  Search,
  FileCheck2,
  LineChart,
  TrendingUp,
  Bot,
  Trash2,
  Plus,
  RotateCcw,
  ChevronDown,
} from 'lucide-react';

interface AccountantDashboardProps {
  user: User;
  onOpenProfile: () => void;
  onLogout: () => void;
}

type AccountantTab =
  | 'dashboard'
  | 'cash'
  | 'approvals'
  | 'outlets'
  | 'borrow'
  | 'deposit'
  | 'analysis'
  | 'forecasting'
  | 'advisor';

const SHORT_OUTLET_LABELS: Record<string, string> = {
  pickleball: 'Pickle',
  hostel: 'Hostel',
  gym: 'Gym',
  pool: 'Pool',
  ktv: 'KTV',
  fnb: 'F&B',
  billiards: 'Billiards',
  tabletennis: 'TT',
  parking: 'Park',
  events: 'Events',
};

function formatSignedPhp(amount: number): string {
  const abs = Math.abs(amount).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-₱${abs}` : `₱${abs}`;
}

export const AccountantDashboard: React.FC<AccountantDashboardProps> = ({
  user,
  onOpenProfile,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<AccountantTab>('dashboard');
  const [timeFilter, setTimeFilter] = useState<'day' | 'week' | 'month' | 'year'>('day');

  // Master Ledger filters
  const [statusFilter, setStatusFilter] = useState<'all' | TransactionStatus>('all');
  const [channelFilter, setChannelFilter] = useState<'all' | 'Cash' | 'QRPh'>('all');
  const [outletFilter, setOutletFilter] = useState<'all' | string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Cash Confirm filter
  const [cashSearch, setCashSearch] = useState('');

  // Store state
  const [transactions, setTransactions] = useState<MasterTransaction[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [cashConfirmations, setCashConfirmations] = useState<CashConfirmation[]>([]);
  const [voidRequests, setVoidRequests] = useState<VoidRequest[]>([]);
  const [borrowRecords, setBorrowRecords] = useState<BorrowRecord[]>([]);
  const [depositSlips, setDepositSlips] = useState<DepositSlipRecord[]>([]);

  // Details Modal (Eye)
  const [detailTx, setDetailTx] = useState<MasterTransaction | null>(null);
  const [bannerNotice, setBannerNotice] = useState<{ type: 'info' | 'warn'; text: string } | null>(
    null
  );

  // Borrow Money Form State
  const [borrowOutletSlug, setBorrowOutletSlug] = useState<OutletSlug>('pickleball');
  const [borrowAmount, setBorrowAmount] = useState<string>('');
  const [borrowNote, setBorrowNote] = useState<string>('');

  // Outlets & Services Modals
  const [showAddOutlet, setShowAddOutlet] = useState(false);
  const [newOutletName, setNewOutletName] = useState('');
  const [newOutletDesc, setNewOutletDesc] = useState('');
  const [newOutletCategory, setNewOutletCategory] = useState<Outlet['category']>('sports');
  const [newOutletTemplate, setNewOutletTemplate] = useState('generic');

  const [serviceModalOutlet, setServiceModalOutlet] = useState<Outlet | null>(null);
  const [newServiceName, setNewServiceName] = useState('');
  const [newServicePrice, setNewServicePrice] = useState<number>(300);

  // Shared latest AI forecast so Decision Advisor has forecast context
  const [latestForecast, setLatestForecast] = useState<ForecastResult | null>(null);

  const loadData = () => {
    const allOutlets = store.getOutlets();
    setTransactions(store.getTransactions());
    setUsers(store.getUsers());
    setOutlets(allOutlets);
    setCashConfirmations(store.getCashConfirmations());
    setVoidRequests(store.getVoidRequests());
    setBorrowRecords(store.getBorrowRecords());
    setDepositSlips(store.getDepositSlipRecords());
    if (allOutlets.length > 0 && !allOutlets.some((o) => o.slug === borrowOutletSlug)) {
      setBorrowOutletSlug(allOutlets[0].slug);
    }
  };

  useEffect(() => {
    loadData();
    const unsub = store.subscribe(() => loadData());
    return () => unsub();
  }, []);

  const showNotice = (type: 'info' | 'warn', text: string) => {
    setBannerNotice({ type, text });
    window.setTimeout(() => {
      setBannerNotice((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  const now = Date.now();
  const filteredByTime = transactions.filter((t) => {
    if (t.isBorrowEntry) return false;
    const txTime = new Date(t.transactionDateTime).getTime();
    const diffHours = (now - txTime) / (1000 * 60 * 60);
    if (timeFilter === 'day') return diffHours <= 24;
    if (timeFilter === 'week') return diffHours <= 24 * 7;
    if (timeFilter === 'month') return diffHours <= 24 * 30;
    return diffHours <= 24 * 365;
  });

  const paidItems = filteredByTime.filter((t) => t.transactionStatus === 'paid');
  const pendingItems = filteredByTime.filter((t) => t.transactionStatus === 'pending');

  const paidSales = paidItems.reduce((acc, t) => acc + t.totalAmount, 0);
  const pendingSales = pendingItems.reduce((acc, t) => acc + t.totalAmount, 0);
  const totalSales = paidSales + pendingSales;

  const pendingCashItems = cashConfirmations.filter((c) => c.status === 'pending_audit');
  const pendingUsers = users.filter((u) => u.approvalStatus === 'pending');
  const pendingVoids = voidRequests.filter((v) => v.status === 'pending');
  const activeBorrows = borrowRecords.filter((b) => b.status === 'active');

  const todayFormatted = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const outletBars = outlets.map((o) => {
    const oTx = filteredByTime.filter(
      (t) => t.outletSlug === o.slug && t.transactionStatus !== 'void'
    );
    const paid = oTx
      .filter((t) => t.transactionStatus === 'paid')
      .reduce((acc, t) => acc + t.totalAmount, 0);
    const pending = oTx
      .filter((t) => t.transactionStatus === 'pending')
      .reduce((acc, t) => acc + t.totalAmount, 0);
    return {
      slug: o.slug,
      shortName: SHORT_OUTLET_LABELS[o.slug] || o.name.slice(0, 8),
      fullName: o.name,
      paid,
      pending,
      total: paid + pending,
    };
  });

  const maxOutletVal = Math.max(1, ...outletBars.map((b) => b.total));

  const ledgerRows = transactions.filter((t) => {
    const matchesStatus = statusFilter === 'all' || t.transactionStatus === statusFilter;
    const matchesOutlet = outletFilter === 'all' || t.outletSlug === outletFilter;
    const matchesChannel =
      channelFilter === 'all' ||
      t.paymentChannel === channelFilter ||
      t.initialPaymentMode === channelFilter ||
      t.balancePaymentMode === channelFilter;

    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      t.transactionID.toLowerCase().includes(q) ||
      t.customerName.toLowerCase().includes(q) ||
      t.outletName.toLowerCase().includes(q) ||
      t.outletService.toLowerCase().includes(q) ||
      t.employeeHandler.toLowerCase().includes(q) ||
      (t.cashReceivedBy || '').toLowerCase().includes(q) ||
      t.paymentChannel.toLowerCase().includes(q) ||
      t.paymentArrangement.toLowerCase().includes(q) ||
      t.transactionStatus.toLowerCase().includes(q) ||
      String(t.totalAmount).includes(q);

    return matchesStatus && matchesOutlet && matchesChannel && matchesSearch;
  });

  const filteredCashConfirmations = cashConfirmations.filter((c) => {
    const q = cashSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      c.transactionId.toLowerCase().includes(q) ||
      c.customerName.toLowerCase().includes(q) ||
      c.outletName.toLowerCase().includes(q) ||
      (c.cashReceivedBy || '').toLowerCase().includes(q) ||
      c.status.toLowerCase().includes(q) ||
      String(c.amount).includes(q)
    );
  });

  const navItems: SidebarNavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
    {
      id: 'cash',
      label: 'Cash Confirm',
      icon: Banknote,
      badge: pendingCashItems.length,
    },
    {
      id: 'approvals',
      label: 'Approvals',
      icon: CheckSquare,
      badge: pendingUsers.length + pendingVoids.length,
    },
    { id: 'outlets', label: 'Outlets & Services', icon: Building2 },
    {
      id: 'borrow',
      label: 'Borrow Money',
      icon: HandCoins,
      badge: activeBorrows.length,
    },
    {
      id: 'deposit',
      label: 'Cash Deposit',
      icon: FileCheck2,
      dividerBefore: true,
      sectionLabel: 'AI Suite',
    },
    { id: 'analysis', label: 'Revenue Analysis', icon: LineChart },
    { id: 'forecasting', label: 'Forecasting', icon: TrendingUp },
    { id: 'advisor', label: 'Decision Advisor', icon: Bot },
  ];

  const inspectTransactionById = (txId: string) => {
    const found = store.getTransactionById(txId);
    if (found) setDetailTx(found);
  };

  const handleReimburse = (borrowIdOrTxId: string) => {
    const res = store.reimburseBorrow(borrowIdOrTxId, user.name);
    if (res.success) {
      showNotice('info', 'Borrowed funds marked as reimbursed and restored to outlet net cash.');
    } else {
      showNotice('warn', res.error || 'Could not reimburse borrowed entry.');
    }
  };

  const handleDeleteAccount = (targetUser: User) => {
    if (targetUser.id === user.id) {
      showNotice('warn', 'Cannot delete your currently signed-in Accountant account.');
      return;
    }
    const res = store.deleteUser(targetUser.id);
    if (res.success) {
      showNotice('info', `Account ${targetUser.name} (${targetUser.email}) deleted.`);
    } else {
      showNotice('warn', res.error || 'Could not delete account.');
    }
  };

  const handleDecideVoid = (id: string, decision: 'approved' | 'rejected') => {
    const res = store.decideVoidRequest(id, decision, user.name);
    if (!res.success) {
      showNotice('warn', res.error || 'Void decision blocked.');
    } else {
      showNotice('info', `Void request ${decision}.`);
    }
  };

  const handleBorrowSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(borrowAmount);
    const res = store.borrowFromOutlet({
      outletSlug: borrowOutletSlug,
      amount: numericAmount,
      note: borrowNote,
      borrowedBy: user.name,
      borrowedById: user.id,
    });
    if (!res.success) {
      showNotice('warn', res.error || 'Unable to record cash borrow.');
      return;
    }
    setBorrowAmount('');
    setBorrowNote('');
    showNotice(
      'info',
      `Recorded borrow of ₱${numericAmount.toLocaleString('en-PH', {
        minimumFractionDigits: 2,
      })} (${res.transaction?.transactionID}) and synced to Master Ledger.`
    );
  };

  const handleCreateOutlet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOutletName.trim()) return;
    store.addOutlet(
      newOutletName.trim(),
      newOutletDesc.trim() || 'Custom outlet',
      newOutletCategory,
      newOutletTemplate
    );
    setShowAddOutlet(false);
    setNewOutletName('');
    setNewOutletDesc('');
    showNotice('info', `Outlet "${newOutletName.trim()}" created.`);
  };

  const handleAddServiceToOutlet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!serviceModalOutlet || !newServiceName.trim()) return;
    store.addService(serviceModalOutlet.id, newServiceName.trim(), newServicePrice);
    setNewServiceName('');
    setNewServicePrice(300);
    showNotice('info', 'Service preset added.');
  };

  return (
    <SidebarShell
      brandSubLabel="Accountant"
      navItems={navItems}
      activeNavId={activeTab}
      onSelectNav={(id) => setActiveTab(id as AccountantTab)}
      user={user}
      onOpenProfile={onOpenProfile}
      onLogout={onLogout}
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

      {/* TAB 1: DASHBOARD (Period KPIs + Sales Chart + Master Ledger + Centralized Calendar) */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[#1A1A1A]">
                Accountant Dashboard
              </h1>
              <p className="text-xs text-gray-500 mt-0.5">
                All outlets · {todayFormatted} · Immutable transaction audit &amp; Master Ledger
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-gray-500">Period</span>
              <div className="inline-flex p-1 bg-white border border-gray-200 rounded-xl gap-0.5">
                {(['day', 'week', 'month', 'year'] as const).map((period) => (
                  <button
                    key={period}
                    type="button"
                    onClick={() => setTimeFilter(period)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer transition-all ${
                      timeFilter === period
                        ? 'bg-[#FFE27A] text-[#1A1A1A] font-bold'
                        : 'text-gray-600 hover:text-[#1A1A1A]'
                    }`}
                  >
                    {period}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatTile
              label="Total sales"
              value={`₱${totalSales.toLocaleString()}`}
              sub={`${filteredByTime.length} transactions`}
              isHighlight={true}
            />
            <StatTile
              label="Paid"
              value={`₱${paidSales.toLocaleString()}`}
              sub={`${paidItems.length} transactions`}
            />
            <StatTile
              label="Pending"
              value={`₱${pendingSales.toLocaleString()}`}
              sub={`${pendingItems.length} transactions`}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-7 bg-white rounded-2xl p-6 border border-gray-200/90 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-sm font-bold text-[#1A1A1A]">Sales by outlet</h2>
                <div className="flex items-center gap-3 text-[11px] text-gray-500">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#FFE27A]" />
                    Paid
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#FF5252]" />
                    Pending
                  </span>
                </div>
              </div>

              <div className="h-56 flex items-end justify-between gap-2 pt-4 border-b border-gray-100 pb-2">
                {outletBars.map((bar) => {
                  const paidPct = Math.round((bar.paid / maxOutletVal) * 100);
                  const pendingPct = Math.round((bar.pending / maxOutletVal) * 100);
                  return (
                    <div
                      key={bar.slug}
                      className="flex-1 flex flex-col items-center justify-end h-full group"
                      title={`${bar.fullName}: ₱${bar.total.toLocaleString()}`}
                    >
                      <div className="w-full max-w-[32px] flex flex-col justify-end h-full gap-0.5">
                        {bar.pending > 0 && (
                          <div
                            className="w-full bg-[#FF5252] rounded-t-sm transition-all duration-200"
                            style={{ height: `${Math.max(4, pendingPct)}%` }}
                          />
                        )}
                        {bar.paid > 0 && (
                          <div
                            className="w-full bg-[#FFE27A] rounded-t-sm transition-all duration-200"
                            style={{ height: `${Math.max(4, paidPct)}%` }}
                          />
                        )}
                        {bar.total === 0 && <div className="w-full bg-gray-100 rounded-t-sm h-1" />}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2">
                {outletBars.map((bar) => (
                  <div
                    key={bar.slug}
                    className="flex-1 text-center text-[10px] font-semibold text-gray-500 truncate"
                  >
                    {bar.shortName}
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white rounded-2xl p-6 border border-gray-200/90">
              <h2 className="text-sm font-bold text-[#1A1A1A] mb-4">Listed summary</h2>
              <div className="divide-y divide-gray-100 text-xs">
                {outletBars.map((bar) => (
                  <div key={bar.slug} className="py-2 flex items-center justify-between">
                    <span className="font-medium text-gray-700">{bar.fullName}</span>
                    <span className="font-bold text-[#1A1A1A] tabular-nums">
                      ₱{bar.total.toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Master Ledger Section (Directly in Accountant Dashboard) */}
          <div className="bg-white rounded-2xl border border-gray-200/90 overflow-hidden">
            <div className="p-4 sm:px-6 border-b border-gray-100 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-[#1A1A1A]">
                  Master Ledger ({ledgerRows.length})
                </div>
                <div className="text-[11px] text-gray-500">
                  Read-only central ledger across all outlets · Borrowed cash rows support one-click Reimburse
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search ID, customer, outlet, handler..."
                    className="pl-8 pr-3 py-1.5 rounded-xl border border-gray-200 text-xs text-[#1A1A1A] outline-none focus:border-[#1A1A1A] w-52 sm:w-60"
                  />
                </div>

                <div className="relative">
                  <select
                    value={outletFilter}
                    onChange={(e) => setOutletFilter(e.target.value)}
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
                  {(['all', 'Cash', 'QRPh'] as const).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setChannelFilter(ch)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                        channelFilter === ch
                          ? 'bg-[#FFE27A] text-[#1A1A1A] font-bold shadow-2xs'
                          : 'text-gray-500 hover:text-[#1A1A1A]'
                      }`}
                    >
                      {ch === 'all' ? 'All modes' : ch === 'QRPh' ? 'QR Ph' : 'Cash'}
                    </button>
                  ))}
                </div>

                <div className="inline-flex p-1 bg-gray-100 rounded-xl gap-0.5">
                  {(['all', 'paid', 'pending', 'void'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                        statusFilter === st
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
                    <th className="py-3 px-4">Channel</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4">Date &amp; Time</th>
                    <th className="py-3 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-xs">
                  {ledgerRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-gray-400">
                        No transactions match your filters.
                      </td>
                    </tr>
                  ) : (
                    ledgerRows.map((tx) => {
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
                              <span
                                className={`ml-2 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  tx.isReimbursed
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-red-100 text-red-800'
                                }`}
                              >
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
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded-md bg-gray-100 text-[#1A1A1A] font-semibold text-[11px]">
                              {tx.paymentChannel === 'QRPh' ? 'QR Ph' : tx.paymentChannel}
                            </span>
                          </td>
                          <td
                            className={`py-3.5 px-4 text-right font-bold tabular-nums whitespace-nowrap ${
                              isBorrow || tx.totalAmount < 0 ? 'text-[#DC2626]' : 'text-[#1A1A1A]'
                            }`}
                          >
                            {formatSignedPhp(tx.totalAmount)}
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <StatusChip status={tx.transactionStatus} size="sm" />
                          </td>
                          <td className="py-3.5 px-4 text-gray-500 whitespace-nowrap tabular-nums">
                            {formatDateTimeManila(tx.transactionDateTime)}
                          </td>
                          <td className="py-3.5 px-6 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {isBorrow && !tx.isReimbursed && (
                                <button
                                  type="button"
                                  onClick={() => handleReimburse(tx.borrowId || tx.transactionID)}
                                  className="px-2.5 py-1 rounded-lg bg-[#FFE27A] hover:bg-[#ffd646] text-[#1A1A1A] font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                  title="Reimburse borrowed cash back to outlet"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  Reimburse
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setDetailTx(tx)}
                                className="p-1.5 rounded-lg text-gray-500 hover:text-[#1A1A1A] hover:bg-gray-100 cursor-pointer"
                                title="View transaction details"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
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

          <CentralizedCalendar currentUser={user} />
        </div>
      )}

      {/* TAB 2: CASH CONFIRM */}
      {activeTab === 'cash' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[#1A1A1A]">
                Cash Payment Confirmation
              </h1>
              <p className="text-xs text-gray-500 mt-0.5">
                Audit staff cash receipts, manage live cash on hand, and mark deposited bank batches ({pendingCashItems.length} pending audit)
              </p>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={cashSearch}
                onChange={(e) => setCashSearch(e.target.value)}
                placeholder="Search ID, customer, outlet, receiver..."
                className="pl-8 pr-3 py-2 rounded-xl border border-gray-200 bg-white text-xs text-[#1A1A1A] outline-none focus:border-[#1A1A1A] w-full sm:w-64"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatTile
              label="Cafe Lupe Cash on Hand"
              value={`₱${store.getCashOnHand().toLocaleString('en-PH', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}`}
              sub="Confirmed cash minus active borrows (excludes Deposited)"
              isHighlight={true}
            />
            <StatTile
              label="Pending Cash Audit"
              value={pendingCashItems.length}
              sub={`₱${pendingCashItems
                .reduce((s, c) => s + c.amount, 0)
                .toLocaleString('en-PH', { minimumFractionDigits: 2 })} awaiting confirmation`}
            />
            <StatTile
              label="Deposited to Bank"
              value={`₱${cashConfirmations
                .filter((c) => c.status === 'deposited')
                .reduce((s, c) => s + c.amount, 0)
                .toLocaleString('en-PH', { minimumFractionDigits: 2 })}`}
              sub={`${
                cashConfirmations.filter((c) => c.status === 'deposited').length
              } entries permanently removed from cash on hand`}
            />
          </div>

          <div className="bg-white rounded-2xl border border-gray-200/90 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <span className="text-sm font-bold text-[#1A1A1A]">
                Cash confirmation queue ({filteredCashConfirmations.length})
              </span>
              <span className="text-xs font-bold text-gray-500">
                {pendingCashItems.length} pending audit
              </span>
            </div>
            {filteredCashConfirmations.length === 0 ? (
              <div className="py-10 text-center text-xs text-gray-400">
                No cash confirmations match your filter.
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {filteredCashConfirmations.map((c) => (
                  <div
                    key={c.id}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 flex-1 items-center">
                      <span className="font-bold font-mono text-[#1A1A1A]">
                        {c.transactionId} · {c.customerName}
                      </span>
                      <span className="text-gray-600">
                        {c.outletName}
                        {c.cashReceivedBy ? ` · Rx by ${c.cashReceivedBy}` : ''}
                      </span>
                      <span className="font-bold text-[#1A1A1A] tabular-nums">
                        ₱{c.amount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => inspectTransactionById(c.transactionId)}
                        className="p-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-[#1A1A1A] cursor-pointer"
                        title="View transaction details"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      {c.status === 'pending_audit' ? (
                        <button
                          type="button"
                          onClick={() => {
                            store.approveCashConfirmation(c.id, user.name);
                            showNotice(
                              'info',
                              `Cash payment for ${c.transactionId} confirmed and added to cash on hand.`
                            );
                          }}
                          className="px-4 py-2 rounded-xl bg-[#FF5252] hover:bg-[#ff3b3b] text-[#1A1A1A] font-bold cursor-pointer"
                        >
                          Confirm cash
                        </button>
                      ) : c.status === 'confirmed' ? (
                        <>
                          <span className="px-3 py-1 rounded-full bg-[#FFE27A] text-[#1A1A1A] font-bold text-[11px]">
                            Confirmed
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const res = store.depositCashConfirmation(c.id, user.name);
                              if (res.success) {
                                showNotice(
                                  'info',
                                  `${c.transactionId} marked Deposited and deducted from cash on hand.`
                                );
                              } else {
                                showNotice('warn', res.error || 'Unable to mark as Deposited.');
                              }
                            }}
                            className="px-3.5 py-2 rounded-xl bg-[#1A1A1A] hover:bg-black text-white font-bold cursor-pointer"
                          >
                            Deposit
                          </button>
                        </>
                      ) : (
                        <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                          Deposited
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: APPROVALS (Account Approval + Delete + Void Request Approval; NO Edit Requests) */}
      {activeTab === 'approvals' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#1A1A1A]">
              Approvals &amp; Access Control
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Approve or delete staff accounts and decide pending void requests (paid transactions are immutable)
            </p>
          </div>

          {/* 1. Account Approval */}
          <div className="bg-white rounded-2xl border border-gray-200/90 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 text-sm font-bold text-[#1A1A1A]">
              Account Approval — Pending registrations ({pendingUsers.length})
            </div>

            {pendingUsers.length === 0 ? (
              <div className="py-8 text-center text-xs text-gray-400">
                No pending staff registrations.
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {pendingUsers.map((u) => (
                  <div
                    key={u.id}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-6 flex-1">
                      <span className="font-bold text-[#1A1A1A]">{u.name}</span>
                      <span className="text-gray-500 font-mono truncate">{u.email}</span>
                      <span className="text-gray-700 font-medium">{u.outletName || u.role}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          store.updateUserApproval(u.id, 'rejected');
                          showNotice('info', `Rejected registration for ${u.name}.`);
                        }}
                        className="px-4 py-2 rounded-xl bg-white border border-gray-300 text-[#1A1A1A] font-semibold text-xs hover:bg-gray-50 cursor-pointer"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          store.updateUserApproval(u.id, 'approved');
                          showNotice('info', `Approved account for ${u.name}.`);
                        }}
                        className="px-4 py-2 rounded-xl bg-[#FF5252] hover:bg-[#ff3b3b] text-[#1A1A1A] font-bold text-xs cursor-pointer"
                      >
                        Approve
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Staff Directory with Delete */}
          <div className="bg-white rounded-2xl border border-gray-200/90 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 text-sm font-bold text-[#1A1A1A]">
              Staff accounts directory ({users.length})
            </div>
            <div className="divide-y divide-gray-100">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <span className="font-bold text-[#1A1A1A]">{u.name}</span>
                    <span className="text-gray-400 ml-2 font-mono">{u.email}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-gray-500">{u.outletName || u.role}</span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                        u.approvalStatus === 'approved'
                          ? 'bg-[#FFE27A] text-[#1A1A1A]'
                          : u.approvalStatus === 'pending'
                          ? 'bg-gray-200 text-gray-800'
                          : 'bg-[#FF5252] text-[#1A1A1A]'
                      }`}
                    >
                      {u.approvalStatus}
                    </span>
                    {u.id !== user.id && (
                      <button
                        type="button"
                        onClick={() => handleDeleteAccount(u)}
                        className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                        title={`Delete account ${u.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 2. Void Request Approval */}
          <div className="bg-white rounded-2xl border border-gray-200/90 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <span className="text-sm font-bold text-[#1A1A1A]">Void Request Approval</span>
              <span className="text-xs font-bold text-gray-500">{pendingVoids.length} pending</span>
            </div>
            {voidRequests.length === 0 ? (
              <div className="py-8 text-center text-xs text-gray-400">No void requests.</div>
            ) : (
              <div className="divide-y divide-gray-100">
                {voidRequests.map((v) => (
                  <div
                    key={v.id}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 flex-1 items-center">
                      <span className="font-bold font-mono text-[#1A1A1A]">{v.transactionId}</span>
                      <span className="text-gray-600">{v.requestedByName}</span>
                      <span className="text-gray-600 truncate">{v.reason}</span>
                      <span className="font-bold text-[#1A1A1A] tabular-nums">
                        ₱{v.amount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => inspectTransactionById(v.transactionId)}
                        className="p-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-[#1A1A1A] cursor-pointer"
                        title="View transaction details"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      {v.status === 'pending' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleDecideVoid(v.id, 'rejected')}
                            className="px-4 py-2 rounded-xl bg-white border border-gray-300 text-[#1A1A1A] font-semibold cursor-pointer"
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDecideVoid(v.id, 'approved')}
                            className="px-4 py-2 rounded-xl bg-[#FF5252] hover:bg-[#ff3b3b] text-[#1A1A1A] font-bold cursor-pointer"
                          >
                            Approve void
                          </button>
                        </>
                      ) : (
                        <span className="text-xs font-bold capitalize text-gray-500">
                          {v.status} · {v.decidedBy}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: OUTLETS & SERVICES */}
      {activeTab === 'outlets' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[#1A1A1A]">
                Outlets &amp; Services
              </h1>
              <p className="text-xs text-gray-500 mt-0.5">
                Manage Cafe Lupe outlets and configure default service presets
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddOutlet(true)}
              className="px-4 py-2.5 rounded-xl bg-[#FF5252] hover:bg-[#ff3b3b] text-[#1A1A1A] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" />
              Add Outlet
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {outlets.map((o) => {
              const outletServices = store.getServices(o.id);
              const outletTxCount = transactions.filter(
                (t) => t.outletSlug === o.slug && !t.isBorrowEntry
              ).length;
              return (
                <div
                  key={o.id}
                  className="bg-white rounded-2xl p-5 border border-gray-200/90 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-extrabold text-[#1A1A1A]">{o.name}</h3>
                        <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-[#FFE27A] text-[#1A1A1A] text-[10px] font-bold uppercase">
                          {o.category}
                        </span>
                      </div>
                      <span className="text-[11px] font-bold text-gray-400 tabular-nums">
                        {outletTxCount} tx
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 mt-2.5 leading-relaxed">{o.description}</p>
                  </div>

                  <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-gray-500">
                      {outletServices.length} active presets
                    </span>
                    <button
                      type="button"
                      onClick={() => setServiceModalOutlet(o)}
                      className="px-3 py-1.5 rounded-xl bg-[#F7F7F7] hover:bg-[#FFE27A] text-[#1A1A1A] font-bold text-xs cursor-pointer transition-colors"
                    >
                      Manage Services
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 5: BORROW MONEY */}
      {activeTab === 'borrow' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[#1A1A1A]">
                Borrow Money &amp; Cash Reimbursements
              </h1>
              <p className="text-xs text-gray-500 mt-0.5">
                Borrowing draws strictly from each outlet&apos;s available cash on hand and syncs immediately to Master Ledger
              </p>
            </div>
            <div className="px-4 py-2.5 rounded-2xl bg-[#FFE27A] border border-[#1A1A1A]/15 text-xs shrink-0">
              <span className="text-[#1A1A1A]/75 font-semibold mr-2">Cafe Lupe Cash on Hand:</span>
              <span className="font-extrabold text-[#1A1A1A] tabular-nums">
                ₱{store.getCashOnHand().toLocaleString('en-PH', { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          {/* Per-Outlet Cash Breakdown (All Time Confirmed Cash minus Active Borrows) */}
          <div className="bg-white rounded-2xl p-4 border border-gray-200/90 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-gray-500">
                Per-Outlet Cash Breakdown (cash_on_hand)
              </span>
              <span className="text-[11px] text-gray-500">
                Confirmed cash minus active un-reimbursed borrows (click an outlet to select)
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {store.getPerOutletCashOnHandBreakdown().map((item) => {
                const isSelected = borrowOutletSlug === item.outlet.slug;
                return (
                  <button
                    key={item.outlet.id}
                    type="button"
                    onClick={() => setBorrowOutletSlug(item.outlet.slug)}
                    className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#FFE27A] border-[#1A1A1A] shadow-2xs'
                        : 'bg-[#F7F7F7]/70 border-gray-200/80 hover:border-gray-300'
                    }`}
                  >
                    <div className="text-[11px] font-bold text-[#1A1A1A] truncate">
                      {item.outlet.name}
                    </div>
                    <div className="text-sm font-extrabold text-[#1A1A1A] tabular-nums mt-0.5">
                      ₱{item.cashOnHand.toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                    </div>
                    <div className="text-[10px] text-gray-600 tabular-nums mt-0.5">
                      {item.confirmedCount} confirmed
                      {item.activeBorrowed > 0 ? (
                        <span className="text-[#DC2626] font-bold">
                          {' '}
                          (-₱{item.activeBorrowed.toLocaleString('en-PH', {
                            minimumFractionDigits: 2,
                          })}{' '}
                          borrowed)
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Borrow Form */}
            <form
              onSubmit={handleBorrowSubmit}
              className="lg:col-span-5 bg-white rounded-2xl p-6 border border-gray-200/90 space-y-4 self-start"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-bold text-[#1A1A1A]">Record Cash Borrow</div>
                <div className="text-[11px] font-bold text-gray-600 tabular-nums">
                  Available: ₱
                  {store
                    .getCashOnHand(borrowOutletSlug)
                    .toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Outlet</label>
                <div className="relative">
                  <select
                    value={borrowOutletSlug}
                    onChange={(e) => setBorrowOutletSlug(e.target.value as OutletSlug)}
                    className="w-full p-2.5 pr-8 rounded-xl border border-gray-300 bg-white text-xs font-bold text-[#1A1A1A] appearance-none cursor-pointer outline-none"
                  >
                    {outlets.map((o) => (
                      <option key={o.id} value={o.slug}>
                        {o.name} (₱
                        {store
                          .getCashOnHand(o.slug)
                          .toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                        )
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-gray-500 absolute right-2.5 top-2.5 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  Amount (₱)
                </label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={borrowAmount}
                  onChange={(e) => setBorrowAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full p-2.5 rounded-xl border border-gray-300 text-sm font-extrabold text-[#1A1A1A] tabular-nums outline-none focus:border-[#1A1A1A]"
                  required
                />
                {Number(borrowAmount) > store.getCashOnHand(borrowOutletSlug) && (
                  <p className="mt-1 text-[11px] font-bold text-[#DC2626]">
                    Exceeds available outlet cash_on_hand (₱
                    {store
                      .getCashOnHand(borrowOutletSlug)
                      .toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                    ).
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  Required Note / Purpose
                </label>
                <textarea
                  value={borrowNote}
                  onChange={(e) => setBorrowNote(e.target.value)}
                  rows={3}
                  placeholder="e.g., Petty cash advance for supplier ice & kitchen delivery..."
                  className="w-full p-2.5 rounded-xl border border-gray-300 text-xs text-[#1A1A1A] outline-none focus:border-[#1A1A1A]"
                  required
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 px-4 rounded-xl bg-[#FF5252] hover:bg-[#ff3b3b] text-[#1A1A1A] font-bold text-xs cursor-pointer min-h-[42px]"
              >
                Confirm Cash Borrow
              </button>
            </form>

            {/* Borrow Records History */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-gray-200/90 overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
                <span className="text-sm font-bold text-[#1A1A1A]">
                  Borrow Records ({borrowRecords.length})
                </span>
                <span className="text-xs font-bold text-red-700 tabular-nums">
                  Active: ₱
                  {activeBorrows
                    .reduce((sum, b) => sum + b.amount, 0)
                    .toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                </span>
              </div>

              {borrowRecords.length === 0 ? (
                <div className="py-10 text-center text-xs text-gray-400">
                  No cash borrow entries recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {borrowRecords.map((b) => (
                    <div
                      key={b.borrowID}
                      className={`px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                        b.status === 'active' ? 'bg-red-50/50' : ''
                      }`}
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-[#1A1A1A]">
                            {b.masterTransactionId}
                          </span>
                          <span className="font-bold text-[#1A1A1A]">· {b.outletName}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              b.status === 'active'
                                ? 'bg-[#FF5252] text-[#1A1A1A]'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {b.status}
                          </span>
                        </div>
                        <div className="text-gray-600">{b.note}</div>
                        <div className="text-[11px] text-gray-400">
                          Borrowed by {b.borrowedBy} · {formatDateTimeManila(b.borrowedAt)}
                          {b.reimbursedBy
                            ? ` · Reimbursed by ${b.reimbursedBy} (${formatDateTimeManila(
                                b.reimbursedAt
                              )})`
                            : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="font-extrabold text-[#DC2626] tabular-nums">
                          -₱{b.amount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                        </span>
                        <button
                          type="button"
                          onClick={() => inspectTransactionById(b.masterTransactionId)}
                          className="p-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-[#1A1A1A] cursor-pointer"
                          title="Inspect ledger transaction"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {b.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => handleReimburse(b.borrowID)}
                            className="px-3 py-1.5 rounded-xl bg-[#FFE27A] hover:bg-[#ffd646] text-[#1A1A1A] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Reimburse
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* AI SUITE TABS */}
      {activeTab === 'deposit' && (
        <CashDepositValidationView
          user={user}
          transactions={transactions}
          borrowRecords={borrowRecords}
          depositSlips={depositSlips}
          onInspectTx={(tx) => setDetailTx(tx)}
        />
      )}

      {activeTab === 'analysis' && (
        <FinancialAnalysisView user={user} transactions={transactions} />
      )}

      {activeTab === 'forecasting' && (
        <ForecastingView
          user={user}
          transactions={transactions}
          forecast={latestForecast}
          onForecastUpdated={(next) => setLatestForecast(next)}
        />
      )}

      {activeTab === 'advisor' && (
        <DecisionAdvisorView transactions={transactions} latestForecast={latestForecast} />
      )}

      {/* Add Outlet Modal */}
      {showAddOutlet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-gray-200 shadow-2xl space-y-4">
            <h3 className="text-base font-extrabold text-[#1A1A1A]">Add New Outlet</h3>
            <form onSubmit={handleCreateOutlet} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-gray-600 mb-1">Outlet Name</label>
                <input
                  type="text"
                  value={newOutletName}
                  onChange={(e) => setNewOutletName(e.target.value)}
                  placeholder="e.g., Rooftop Lounge"
                  className="w-full p-2.5 rounded-xl border border-gray-300"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold text-gray-600 mb-1">Description</label>
                <input
                  type="text"
                  value={newOutletDesc}
                  onChange={(e) => setNewOutletDesc(e.target.value)}
                  placeholder="Short outlet overview"
                  className="w-full p-2.5 rounded-xl border border-gray-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-600 mb-1">Category</label>
                  <select
                    value={newOutletCategory}
                    onChange={(e) => setNewOutletCategory(e.target.value as Outlet['category'])}
                    className="w-full p-2.5 rounded-xl border border-gray-300 bg-white"
                  >
                    <option value="sports">Sports</option>
                    <option value="hospitality">Hospitality</option>
                    <option value="entertainment">Entertainment</option>
                    <option value="dining">Dining</option>
                    <option value="general">General</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-gray-600 mb-1">Template</label>
                  <select
                    value={newOutletTemplate}
                    onChange={(e) => setNewOutletTemplate(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-gray-300 bg-white"
                  >
                    <option value="generic">Generic Form</option>
                    <option value="pickleball">Court / Timed</option>
                    <option value="events">Events Package</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddOutlet(false)}
                  className="py-2.5 rounded-xl bg-white border border-gray-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2.5 rounded-xl bg-[#FF5252] text-[#1A1A1A] font-bold cursor-pointer"
                >
                  Create Outlet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Outlet Services Modal */}
      {serviceModalOutlet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 border border-gray-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#1A1A1A]">
                {serviceModalOutlet.name} · Services
              </h3>
              <button
                type="button"
                onClick={() => setServiceModalOutlet(null)}
                className="text-xs font-bold text-gray-500 hover:text-[#1A1A1A] cursor-pointer"
              >
                Close ✕
              </button>
            </div>

            <div className="max-h-56 overflow-y-auto divide-y divide-gray-100 border border-gray-200 rounded-2xl">
              {store.getServices(serviceModalOutlet.id).map((srv) => (
                <div
                  key={srv.id}
                  className="px-4 py-2.5 flex items-center justify-between text-xs"
                >
                  <span className="font-semibold text-[#1A1A1A]">{srv.name}</span>
                  <span className="font-bold text-[#1A1A1A] tabular-nums">
                    ₱{srv.defaultPrice.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>

            <form onSubmit={handleAddServiceToOutlet} className="flex flex-col sm:flex-row gap-2 text-xs">
              <input
                type="text"
                value={newServiceName}
                onChange={(e) => setNewServiceName(e.target.value)}
                placeholder="New service preset name"
                className="flex-1 p-2.5 rounded-xl border border-gray-300"
                required
              />
              <input
                type="number"
                min="0"
                step="any"
                value={newServicePrice}
                onChange={(e) => setNewServicePrice(Number(e.target.value))}
                className="w-28 p-2.5 rounded-xl border border-gray-300 font-bold tabular-nums"
                required
              />
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl bg-[#FF5252] text-[#1A1A1A] font-bold cursor-pointer"
              >
                Add
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Transaction Details Modal (Eye icon) */}
      {detailTx && (
        <TransactionDetailsModal transaction={detailTx} onClose={() => setDetailTx(null)} />
      )}
    </SidebarShell>
  );
};
