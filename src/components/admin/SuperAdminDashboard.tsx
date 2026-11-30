import React, { useState, useEffect } from 'react';
import {
  User,
  Outlet,
  MasterTransaction,
  OutletSlug,
  TransactionStatus,
  VoidRequest,
  DepositSlipRecord,
} from '../../types';
import { store, calculateDiscountBreakdown } from '../../db/store';
import { SidebarShell, SidebarNavItem } from '../common/SidebarShell';
import { StatTile } from '../common/StatTile';
import { StatusChip } from '../common/StatusChip';
import { TransactionDetailsModal } from '../common/TransactionDetailsModal';
import { CentralizedCalendar } from '../common/CentralizedCalendar';
import { SpaceAvailabilityBoard } from '../common/SpaceAvailabilityBoard';
import { FrontDeskTimerBoard, FrontDeskKpiGrid } from './FrontDeskKpiSection';
import { formatDateTimeManila } from '../../utils/timeFormat';
import {
  LayoutGrid,
  BookOpen,
  UserCheck,
  Building2,
  FileCheck2,
  XCircle,
  Plus,
  ChevronDown,
  Eye,
  Trash2,
} from 'lucide-react';

interface SuperAdminDashboardProps {
  adminUser: User;
  onSelectOutlet: (outletSlug: OutletSlug) => void;
  onOpenProfile: () => void;
  onLogout: () => void;
}

type SuperAdminTab = 'dashboard' | 'ledger' | 'approvals' | 'outlets' | 'slips';

function formatSignedPhp(amount: number): string {
  const abs = Math.abs(amount).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-₱${abs}` : `₱${abs}`;
}

export const SuperAdminDashboard: React.FC<SuperAdminDashboardProps> = ({
  adminUser,
  onSelectOutlet,
  onOpenProfile,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<SuperAdminTab>('dashboard');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [transactions, setTransactions] = useState<MasterTransaction[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [voidRequests, setVoidRequests] = useState<VoidRequest[]>([]);
  const [depositSlips, setDepositSlips] = useState<DepositSlipRecord[]>([]);
  const [bannerNotice, setBannerNotice] = useState<{ type: 'info' | 'warn'; text: string } | null>(
    null
  );

  // Master Ledger filters
  const [txStatusFilter, setTxStatusFilter] = useState<'all' | TransactionStatus>('all');
  const [txOutletFilter, setTxOutletFilter] = useState<'all' | string>('all');
  const [txSearch, setTxSearch] = useState('');

  // Modals
  const [detailTx, setDetailTx] = useState<MasterTransaction | null>(null);
  const [extendTx, setExtendTx] = useState<MasterTransaction | null>(null);
  const [extendHours, setExtendHours] = useState<number>(1);
  const [previewSlip, setPreviewSlip] = useState<DepositSlipRecord | null>(null);

  // Add Outlet & Service Modals
  const [showAddOutlet, setShowAddOutlet] = useState(false);
  const [newOutletName, setNewOutletName] = useState('');
  const [newOutletDesc, setNewOutletDesc] = useState('');
  const [newOutletCategory, setNewOutletCategory] = useState<Outlet['category']>('sports');
  const [newOutletTemplate, setNewOutletTemplate] = useState('generic');

  const [serviceModalOutlet, setServiceModalOutlet] = useState<Outlet | null>(null);
  const [newServiceName, setNewServiceName] = useState('');
  const [newServicePrice, setNewServicePrice] = useState<number>(300);

  const loadData = () => {
    setTransactions(store.getTransactions());
    setUsers(store.getUsers());
    setOutlets(store.getOutlets());
    setVoidRequests(store.getVoidRequests());
    setDepositSlips(store.getDepositSlipRecords());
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

  const pendingUsers = users.filter((u) => u.approvalStatus === 'pending');
  const pendingVoids = voidRequests.filter((v) => v.status === 'pending');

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
      t.outletService.toLowerCase().includes(q) ||
      t.employeeHandler.toLowerCase().includes(q);
    return matchesStatus && matchesOutlet && matchesSearch;
  });

  const navItems: SidebarNavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
    { id: 'ledger', label: 'Master Ledger', icon: BookOpen },
    {
      id: 'approvals',
      label: 'Approvals',
      icon: UserCheck,
      badge: pendingUsers.length + pendingVoids.length,
    },
    { id: 'outlets', label: 'Outlets & Services', icon: Building2 },
    {
      id: 'slips',
      label: 'Deposit Slips',
      icon: FileCheck2,
      badge: depositSlips.length,
    },
  ];

  const handleConfirmExtend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!extendTx || extendHours <= 0) return;
    store.extendTimedTransaction(extendTx.transactionID, extendHours);
    showNotice('info', `Extended ${extendTx.customerName} by +${extendHours} hr.`);
    setExtendTx(null);
  };

  const handleDirectVoidPending = (tx: MasterTransaction) => {
    const res = store.voidPendingTransaction(tx.transactionID, adminUser.name);
    if (res.success) {
      showNotice('info', `Pending transaction ${tx.transactionID} voided.`);
    } else {
      showNotice('warn', res.error || 'Cannot void paid transactions.');
    }
  };

  const handleDeleteAccount = (targetUser: User) => {
    if (targetUser.id === adminUser.id) {
      showNotice('warn', 'Cannot delete the currently signed-in Super-Admin account.');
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
    const res = store.decideVoidRequest(id, decision, adminUser.name);
    if (!res.success) {
      showNotice('warn', res.error || 'Action blocked.');
    } else {
      showNotice('info', `Void request ${decision}.`);
    }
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
  };

  const sidebarOutletSelector = (
    <div className="px-1 pt-0.5 space-y-1.5">
      <div className="px-2.5 text-[10px] font-extrabold uppercase tracking-wider text-[#1A1A1A]/60">
        All-Outlet Switcher
      </div>
      <div className="relative">
        <select
          value=""
          onChange={(e) => {
            if (e.target.value) onSelectOutlet(e.target.value as OutletSlug);
          }}
          aria-label="Admin All-Outlet Switcher"
          className="w-full px-3.5 py-2.5 pr-8 rounded-xl bg-white/85 hover:bg-white text-[#1A1A1A] font-bold text-xs appearance-none cursor-pointer outline-none border border-[#1A1A1A]/10 shadow-2xs"
        >
          <option value="" disabled>
            Enter any outlet...
          </option>
          {outlets.map((o) => (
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
      brandSubLabel="Super-Admin"
      navItems={navItems}
      activeNavId={activeTab}
      onSelectNav={(id) => setActiveTab(id as SuperAdminTab)}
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

      {/* TAB 1: SUPER-ADMIN DASHBOARD */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#1A1A1A]">
              Cafe Lupe Super-Admin
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Executive overview across all {outlets.length} outlets · {todayFormatted}
            </p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatTile
              label="Total collected sales"
              value={formatSignedPhp(totalGrossSales)}
              sub={`${transactions.length} ledger records`}
              isHighlight={true}
            />
            <StatTile
              label="Pending balances"
              value={`₱${pendingBalancesTotal.toLocaleString()}`}
              sub={`${transactions.filter((t) => t.transactionStatus === 'pending').length} open tickets`}
            />
            <StatTile
              label="Pending approvals"
              value={pendingUsers.length + pendingVoids.length}
              sub={`${pendingUsers.length} accounts · ${pendingVoids.length} voids`}
            />
            <StatTile
              label="Deposit slips"
              value={depositSlips.length}
              sub="Uploaded by Accounting"
            />
          </div>

          <FrontDeskTimerBoard
            transactions={transactions}
            nowMs={nowMs}
            isPrivacyHidden={false}
            onExtendTimer={(tx) => {
              setExtendHours(1);
              setExtendTx(tx);
            }}
          />

          <SpaceAvailabilityBoard />

          <CentralizedCalendar currentUser={adminUser} />
        </div>
      )}

      {/* TAB 2: MASTER LEDGER (Immutable transactions, void pending only) */}
      {activeTab === 'ledger' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#1A1A1A]">
              Master Ledger
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              All outlets including Parking-Lot &amp; F&amp;B POS · Paid records are immutable
            </p>
          </div>

          <FrontDeskKpiGrid transactions={transactions} outlets={outlets} isPrivacyHidden={false} />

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
                  placeholder="Search ID, customer, handler..."
                  className="px-3 py-1.5 rounded-xl border border-gray-200 text-xs text-[#1A1A1A] outline-none w-52"
                />
                <div className="relative">
                  <select
                    value={txOutletFilter}
                    onChange={(e) => setTxOutletFilter(e.target.value)}
                    aria-label="Filter Super-Admin Master Ledger by outlet"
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
                    <th className="py-3 px-4">Handler</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4 text-center">Status</th>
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
                          <td className="py-3.5 px-4 text-gray-600 whitespace-nowrap">
                            {tx.employeeHandler}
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
                                  onClick={() => handleDirectVoidPending(tx)}
                                  className="px-2 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                  title="Void pending transaction immediately"
                                >
                                  <XCircle className="w-3 h-3" />
                                  Void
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

      {/* TAB 3: APPROVALS (Staff Accounts w/ Delete + Pending Void Requests) */}
      {activeTab === 'approvals' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#1A1A1A]">
              Approvals &amp; access control
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Approve or delete staff accounts and decide pending void requests
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-gray-200/90 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 text-sm font-bold text-[#1A1A1A]">
              Pending staff registrations ({pendingUsers.length})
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
                        onClick={() => store.updateUserApproval(u.id, 'rejected')}
                        className="px-4 py-2 rounded-xl bg-white border border-gray-300 text-[#1A1A1A] font-semibold text-xs hover:bg-gray-50 cursor-pointer"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => store.updateUserApproval(u.id, 'approved')}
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
                    {u.id !== adminUser.id && (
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

          <div className="bg-white rounded-2xl border border-gray-200/90 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <span className="text-sm font-bold text-[#1A1A1A]">Void requests approval</span>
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
                        onClick={() => {
                          const found = store.getTransactionById(v.transactionId);
                          if (found) setDetailTx(found);
                        }}
                        className="p-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-[#1A1A1A] cursor-pointer"
                        title="View transaction"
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
              onClick={() => {
                setNewOutletTemplate('generic');
                setShowAddOutlet(true);
              }}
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

      {/* TAB 5: PERSISTED CASH DEPOSIT SLIPS AUDIT VIEWER */}
      {activeTab === 'slips' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#1A1A1A]">
              Cash deposit slips audit
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Bank deposit slip images &amp; comparison records uploaded from Accounting
            </p>
          </div>

          {depositSlips.length === 0 ? (
            <div className="bg-white rounded-2xl border border-gray-200/90 py-14 text-center text-xs text-gray-400">
              No deposit slips have been uploaded by Accounting yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {depositSlips.map((slip) => (
                <div
                  key={slip.slipID}
                  className="bg-white rounded-2xl border border-gray-200/90 overflow-hidden flex flex-col justify-between"
                >
                  <button
                    type="button"
                    onClick={() => setPreviewSlip(slip)}
                    className="block w-full h-44 bg-[#F7F7F7] border-b border-gray-100 overflow-hidden cursor-pointer"
                    title="View full deposit slip image"
                  >
                    <img
                      src={slip.imagePreviewUrl}
                      alt={slip.filename}
                      className="w-full h-full object-contain"
                    />
                  </button>
                  <div className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-extrabold text-[#1A1A1A]">{slip.outletName}</div>
                        <div className="text-[11px] text-gray-500">
                          Deposit date: {slip.targetDate}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          slip.status === 'balanced'
                            ? 'bg-[#FFE27A] text-[#1A1A1A]'
                            : 'bg-[#FF5252] text-[#1A1A1A]'
                        }`}
                      >
                        {slip.status === 'balanced'
                          ? 'Balanced'
                          : slip.discrepancy >= 0
                          ? `+ ₱${slip.discrepancy.toFixed(2)}`
                          : `- ₱${Math.abs(slip.discrepancy).toFixed(2)}`}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-gray-100 text-[11px]">
                      <div>
                        <span className="text-gray-500 block">Fixed sales total</span>
                        <span className="font-bold text-[#1A1A1A] tabular-nums">
                          ₱{slip.fixedTotal.toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-gray-500 block">Slip / Reconciled</span>
                        <span className="font-bold text-[#1A1A1A] tabular-nums">
                          ₱
                          {slip.reconciledInputTotal.toLocaleString('en-PH', {
                            minimumFractionDigits: 2,
                          })}
                        </span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-gray-100 text-[11px] text-gray-500 flex items-center justify-between gap-2">
                      <span className="truncate">By {slip.uploadedBy}</span>
                      <span className="shrink-0 tabular-nums">
                        {formatDateTimeManila(slip.uploadedAt)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Full Slip Image Preview Modal */}
      {previewSlip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 border border-gray-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-[#1A1A1A]">
                  {previewSlip.outletName} · {previewSlip.filename}
                </h3>
                <p className="text-xs text-gray-500">
                  Uploaded {formatDateTimeManila(previewSlip.uploadedAt)} by {previewSlip.uploadedBy}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewSlip(null)}
                className="text-gray-400 hover:text-[#1A1A1A] cursor-pointer"
              >
                ✕
              </button>
            </div>
            <img
              src={previewSlip.imagePreviewUrl}
              alt={previewSlip.filename}
              className="w-full max-h-[65vh] object-contain rounded-2xl border border-gray-200 bg-[#F7F7F7]"
            />
          </div>
        </div>
      )}

      {/* Add Outlet Modal */}
      {showAddOutlet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-gray-200 shadow-2xl">
            <h3 className="text-base font-extrabold text-[#1A1A1A] mb-4">Add outlet</h3>
            <form onSubmit={handleCreateOutlet} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-gray-600 mb-1">Outlet name</label>
                <input
                  type="text"
                  value={newOutletName}
                  onChange={(e) => setNewOutletName(e.target.value)}
                  placeholder="e.g. Badminton Court"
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
                  placeholder="Hourly court rentals"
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
                    <option value="generic">Generic</option>
                    <option value="pickleball">Hourly court</option>
                    <option value="fnb">F&amp;B POS</option>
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
                  Create outlet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Services Modal */}
      {serviceModalOutlet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-gray-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#1A1A1A]">
                  {serviceModalOutlet.name} services
                </h3>
                <p className="text-[11px] text-gray-500">Preset dropdown items (FR88)</p>
              </div>
              <button
                type="button"
                onClick={() => setServiceModalOutlet(null)}
                className="text-gray-400 hover:text-[#1A1A1A] cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="max-h-44 overflow-y-auto divide-y divide-gray-100 text-xs">
              {store.getServices(serviceModalOutlet.id).map((s) => (
                <div key={s.id} className="py-2 flex justify-between">
                  <span className="font-medium text-[#1A1A1A]">{s.name}</span>
                  <span className="font-bold tabular-nums">₱{s.defaultPrice.toLocaleString()}</span>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleAddServiceToOutlet}
              className="pt-3 border-t border-gray-100 space-y-2.5 text-xs"
            >
              <div className="font-bold text-[#1A1A1A]">Add new service preset</div>
              <input
                type="text"
                value={newServiceName}
                onChange={(e) => setNewServiceName(e.target.value)}
                placeholder="Service name"
                className="w-full p-2.5 rounded-xl border border-gray-300"
                required
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  min="0"
                  value={newServicePrice}
                  onChange={(e) => setNewServicePrice(Number(e.target.value))}
                  placeholder="Price (₱)"
                  className="w-32 p-2.5 rounded-xl border border-gray-300 font-bold tabular-nums"
                  required
                />
                <button
                  type="submit"
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#FF5252] text-[#1A1A1A] font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add service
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
