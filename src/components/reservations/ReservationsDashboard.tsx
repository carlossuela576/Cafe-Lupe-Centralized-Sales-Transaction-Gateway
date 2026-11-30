import React, { useState, useEffect } from 'react';
import {
  User,
  Outlet,
  MasterTransaction,
  CalendarEventRecord,
  PaymentChannel,
  PaymentArrangement,
} from '../../types';
import { store, isUpfrontTimedOutlet } from '../../db/store';
import { SidebarShell, SidebarNavItem } from '../common/SidebarShell';
import { StatTile } from '../common/StatTile';
import { StatusChip } from '../common/StatusChip';
import { CentralizedCalendar } from '../common/CentralizedCalendar';
import { SpaceAvailabilityBoard } from '../common/SpaceAvailabilityBoard';
import { TransactionDetailsModal } from '../common/TransactionDetailsModal';
import { OutletTransactionForm } from '../outlets/OutletTransactionForm';
import { QrPhModal } from '../common/QrPhModal';
import { InitialDownPaymentCashModal, PayBalanceModal } from '../common/PaymentWorkflowModals';
import {
  Calendar as CalendarIcon,
  ClipboardList,
  PlusCircle,
  Eye,
  Banknote,
  QrCode,
  Ban,
  RotateCcw,
  XCircle,
  Search,
  ChevronDown,
  Clock,
} from 'lucide-react';
import {
  formatDateTimeManila,
  getManilaDateKeyFromIso,
  getManilaTimeHHmmFromIso,
  getManilaTodayDateString,
} from '../../utils/timeFormat';

interface ReservationsDashboardProps {
  user: User;
  onOpenProfile: () => void;
  onLogout: () => void;
}

type ReservationsTab = 'calendar' | 'list' | 'create';

interface UpcomingReservationRow {
  key: string;
  calendarID?: string;
  transactionId?: string;
  title: string;
  customerName: string;
  outletSlug: string;
  outletName: string;
  startIso: string;
  startMs: number;
  dateKey: string;
  notes?: string;
  tx?: MasterTransaction;
  calEv?: CalendarEventRecord;
}

export const ReservationsDashboard: React.FC<ReservationsDashboardProps> = ({
  user,
  onOpenProfile,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<ReservationsTab>('calendar');
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventRecord[]>([]);
  const [transactions, setTransactions] = useState<MasterTransaction[]>([]);
  const [selectedOutlet, setSelectedOutlet] = useState<Outlet | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Upcoming Reservations filters
  const [resSearch, setResSearch] = useState('');
  const [resDateFilter, setResDateFilter] = useState('');
  const [resOutletFilter, setResOutletFilter] = useState<'all' | string>('all');

  const [detailTx, setDetailTx] = useState<MasterTransaction | null>(null);
  const [detailCalendarEv, setDetailCalendarEv] = useState<CalendarEventRecord | null>(null);
  const [cancelTarget, setCancelTarget] = useState<UpcomingReservationRow | null>(null);
  const [rebookTarget, setRebookTarget] = useState<UpcomingReservationRow | null>(null);
  const [rebookDate, setRebookDate] = useState<string>(() => getManilaTodayDateString());
  const [rebookTime, setRebookTime] = useState<string>('14:00');
  const [rebookError, setRebookError] = useState<string | null>(null);

  const [qrModalTx, setQrModalTx] = useState<MasterTransaction | null>(null);
  const [initialCashDownTx, setInitialCashDownTx] = useState<MasterTransaction | null>(null);
  const [payBalanceTx, setPayBalanceTx] = useState<MasterTransaction | null>(null);

  const [voidingTx, setVoidingTx] = useState<MasterTransaction | null>(null);
  const [voidReason, setVoidReason] = useState('Customer cancelled');
  const [voidNote, setVoidNote] = useState('');
  const [bannerNotice, setBannerNotice] = useState<{ type: 'info' | 'warn'; text: string } | null>(
    null
  );

  const loadData = () => {
    const allOutlets = store.getOutlets();
    setOutlets(allOutlets);
    setCalendarEvents(store.getCalendarEvents());
    setTransactions(store.getTransactions());
  };

  useEffect(() => {
    loadData();
    const unsub = store.subscribe(() => loadData());
    const ticker = window.setInterval(() => setNowMs(Date.now()), 15000);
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

  const bookableOutlets = outlets.filter((o) => o.slug !== 'fnb');

  // Merge active upcoming CalendarEventRecords and future reservation transactions (strictly startMs > nowMs)
  const upcomingReservations: UpcomingReservationRow[] = (() => {
    const rows: UpcomingReservationRow[] = [];
    const coveredTxIds = new Set<string>();

    calendarEvents.forEach((ev) => {
      if (ev.status !== 'scheduled') return;
      const linkedTx = ev.linkedTransactionId
        ? transactions.find((t) => t.transactionID === ev.linkedTransactionId)
        : undefined;
      if (linkedTx && linkedTx.transactionStatus === 'void') return;
      if (linkedTx) coveredTxIds.add(linkedTx.transactionID);

      const hasExplicitOffset = /(Z|[+-]\d{2}:\d{2})$/.test(ev.start);
      const isoStart = ev.start.includes('T')
        ? hasExplicitOffset
          ? ev.start
          : `${ev.start}+08:00`
        : `${ev.start}T09:00:00+08:00`;
      const startMs = new Date(isoStart).getTime();
      if (Number.isNaN(startMs) || startMs <= nowMs) return;

      rows.push({
        key: ev.calendarID,
        calendarID: ev.calendarID,
        transactionId: linkedTx?.transactionID || ev.linkedTransactionId || undefined,
        title: ev.title,
        customerName: ev.customerName,
        outletSlug: ev.outletSlug,
        outletName: ev.outletName,
        startIso: isoStart,
        startMs,
        dateKey: getManilaDateKeyFromIso(isoStart) || ev.start.slice(0, 10),
        notes: ev.notes,
        tx: linkedTx,
        calEv: ev,
      });
    });

    transactions.forEach((tx) => {
      if (tx.isBorrowEntry || tx.transactionStatus === 'void') return;
      if (coveredTxIds.has(tx.transactionID)) return;
      if (!tx.isReservation && !tx.scheduledAt) return;
      const startIso = tx.scheduledAt || tx.transactionDateTime;
      const startMs = new Date(startIso).getTime();
      if (Number.isNaN(startMs) || startMs <= nowMs) return;

      rows.push({
        key: tx.transactionID,
        transactionId: tx.transactionID,
        title: tx.outletService,
        customerName: tx.customerName,
        outletSlug: tx.outletSlug,
        outletName: tx.outletName,
        startIso,
        startMs,
        dateKey: getManilaDateKeyFromIso(startIso),
        notes: `${tx.paymentArrangement} · ${tx.paymentChannel}`,
        tx,
      });
    });

    return rows.sort((a, b) => a.startMs - b.startMs);
  })();

  const filteredUpcomingReservations = upcomingReservations.filter((item) => {
    const matchesOutlet = resOutletFilter === 'all' || item.outletSlug === resOutletFilter;
    const matchesDate = !resDateFilter || item.dateKey === resDateFilter;
    const q = resSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      item.customerName.toLowerCase().includes(q) ||
      (item.transactionId || '').toLowerCase().includes(q) ||
      item.title.toLowerCase().includes(q) ||
      item.outletName.toLowerCase().includes(q);
    return matchesOutlet && matchesDate && matchesSearch;
  });

  const reservationTransactions = transactions.filter(
    (t) =>
      !t.isBorrowEntry &&
      (t.paymentArrangement === 'Pay Later' ||
        t.outletSlug === 'events' ||
        t.outletSlug === 'hostel' ||
        t.employeeId === user.id ||
        t.transactionStatus === 'pending')
  );

  const handleTransactionCreated = (
    newTxId: string,
    channel: PaymentChannel,
    arrangement: PaymentArrangement
  ) => {
    setSelectedOutlet(null);
    setActiveTab('list');
    loadData();

    const created = store.getTransactionById(newTxId);
    if (!created) return;

    if (arrangement === 'Pay Later' || created.outletSlug === 'events') {
      showNotice(
        'info',
        `${created.transactionID} saved as Pending (${created.outletSlug === 'events' ? 'Event Contract' : 'Pay Later'}).`
      );
      return;
    }

    if (channel === 'QRPh' && created.transactionStatus === 'pending') {
      setQrModalTx(created);
    } else if (
      channel === 'Cash' &&
      created.transactionStatus === 'pending' &&
      created.amountPaid === 0 &&
      (arrangement === 'Down Payment' || isUpfrontTimedOutlet(created.outletSlug))
    ) {
      setInitialCashDownTx(created);
    } else {
      showNotice('info', `${created.transactionID} saved successfully.`);
    }
  };

  const handleSubmitVoid = (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidingTx) return;
    const res = store.createVoidRequest(
      voidingTx.transactionID,
      user.id,
      user.name,
      user.role,
      voidReason,
      voidNote
    );
    setVoidingTx(null);
    if (res.success) {
      showNotice('info', `Void request for ${voidingTx.transactionID} sent for approval.`);
    } else {
      showNotice('warn', res.error || 'Paid transactions cannot be voided.');
    }
  };

  const handleConfirmCancelReservation = () => {
    if (!cancelTarget) return;
    const res = store.cancelUpcomingReservation({
      calendarID: cancelTarget.calendarID,
      transactionId: cancelTarget.transactionId,
      actorName: user.name,
    });
    const label = cancelTarget.transactionId || cancelTarget.title;
    setCancelTarget(null);
    setDetailCalendarEv(null);
    if (res.success) {
      showNotice('info', `Booking ${label} cancelled and cleared from the calendar.`);
    } else {
      showNotice('warn', res.error || 'Unable to cancel booking.');
    }
  };

  const handleOpenRebook = (item: UpcomingReservationRow) => {
    setRebookTarget(item);
    setRebookDate(item.dateKey || getManilaTodayDateString());
    setRebookTime(getManilaTimeHHmmFromIso(item.startIso) || '14:00');
    setRebookError(null);
  };

  const handleSubmitRebook = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rebookTarget) return;
    const res = store.rebookReservation({
      calendarID: rebookTarget.calendarID,
      transactionId: rebookTarget.transactionId,
      newDate: rebookDate,
      newStartTime: rebookTime,
      actorName: user.name,
    });
    if (!res.success) {
      setRebookError(res.error || 'Selected time slot is unavailable.');
      return;
    }
    const label = rebookTarget.transactionId || rebookTarget.title;
    setRebookTarget(null);
    setRebookError(null);
    setDetailCalendarEv(null);
    showNotice('info', `Booking ${label} rescheduled to ${rebookDate} ${rebookTime} PHT.`);
  };

  const navItems: SidebarNavItem[] = [
    { id: 'calendar', label: 'Calendar', icon: CalendarIcon },
    {
      id: 'list',
      label: 'Reservations List',
      icon: ClipboardList,
      badge: upcomingReservations.length,
    },
    { id: 'create', label: 'Create Transaction', icon: PlusCircle },
  ];

  return (
    <SidebarShell
      brandSubLabel="Reservations"
      navItems={navItems}
      activeNavId={activeTab}
      onSelectNav={(id) => {
        setActiveTab(id as ReservationsTab);
        if (id !== 'create') setSelectedOutlet(null);
      }}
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

      {/* TAB 1: CALENDAR */}
      {activeTab === 'calendar' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[#1A1A1A]">
                Reservations &amp; availability
              </h1>
              <p className="text-xs text-gray-500 mt-0.5">
                Schedule, cancel, or re-book across Cafe Lupe outlets and function spaces
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('create')}
              className="px-4 py-2.5 rounded-xl bg-[#FF5252] hover:bg-[#ff3b3b] text-[#1A1A1A] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
            >
              <PlusCircle className="w-4 h-4" />
              New Pay-Later / Booking
            </button>
          </div>

          <SpaceAvailabilityBoard compact={true} />

          <CentralizedCalendar currentUser={user} readOnly={false} />
        </div>
      )}

      {/* TAB 2: RESERVATIONS LIST */}
      {activeTab === 'list' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#1A1A1A]">
              Reservations list
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Upcoming calendar schedules &amp; Pay-Later / pending reservation transactions
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatTile
              label="Upcoming scheduled"
              value={upcomingReservations.length}
              sub="Future reservations (PHT)"
              isHighlight={true}
            />
            <StatTile
              label="Cancelled bookings"
              value={calendarEvents.filter((c) => c.status === 'cancelled').length}
              sub="Removed from calendar"
            />
            <StatTile
              label="Pending Pay-Later"
              value={
                reservationTransactions.filter(
                  (t) => t.transactionStatus === 'pending' && t.paymentArrangement === 'Pay Later'
                ).length
              }
              sub="Awaiting checkout settlement"
            />
          </div>

          {/* Upcoming Calendar Reservations Card */}
          <div className="bg-white rounded-2xl border border-gray-200/90 overflow-hidden">
            <div className="p-4 sm:px-6 border-b border-gray-100 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-[#1A1A1A]">
                  Calendar reservations ({filteredUpcomingReservations.length})
                </div>
                <div className="text-[11px] text-gray-500">
                  Strictly upcoming reservations · Click any reservation to inspect transaction details
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    type="text"
                    value={resSearch}
                    onChange={(e) => setResSearch(e.target.value)}
                    placeholder="Search customer, ID, outlet..."
                    className="pl-8 pr-3 py-1.5 rounded-xl border border-gray-200 text-xs text-[#1A1A1A] outline-none focus:border-[#1A1A1A] w-52"
                  />
                </div>

                <input
                  type="date"
                  value={resDateFilter}
                  onChange={(e) => setResDateFilter(e.target.value)}
                  aria-label="Filter upcoming reservations by date"
                  className="px-3 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-[#1A1A1A] outline-none"
                />
                {resDateFilter && (
                  <button
                    type="button"
                    onClick={() => setResDateFilter('')}
                    className="px-2.5 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-[11px] font-bold text-[#1A1A1A] cursor-pointer"
                  >
                    Clear date
                  </button>
                )}

                <div className="relative">
                  <select
                    value={resOutletFilter}
                    onChange={(e) => setResOutletFilter(e.target.value)}
                    aria-label="Filter upcoming reservations by outlet"
                    className="pl-3 pr-7 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-[#1A1A1A] appearance-none cursor-pointer outline-none"
                  >
                    <option value="all">All outlets</option>
                    {bookableOutlets.map((o) => (
                      <option key={o.id} value={o.slug}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-gray-500 absolute right-2 top-2 pointer-events-none" />
                </div>
              </div>
            </div>

            <div className="divide-y divide-gray-100 text-xs">
              {filteredUpcomingReservations.length === 0 ? (
                <div className="py-10 text-center text-gray-400">
                  No upcoming reservations match your filters.
                </div>
              ) : (
                filteredUpcomingReservations.map((item) => (
                  <div
                    key={item.key}
                    onClick={() => {
                      if (item.tx) {
                        setDetailTx(item.tx);
                      } else if (item.calEv) {
                        setDetailCalendarEv(item.calEv);
                      }
                    }}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-gray-50/70 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-[#1A1A1A] text-sm">{item.title}</span>
                        {item.transactionId && (
                          <span className="font-mono text-[11px] font-semibold text-gray-500">
                            {item.transactionId}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#FFE27A] text-[#1A1A1A]">
                          Scheduled
                        </span>
                      </div>
                      <div className="text-gray-600 mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[#1A1A1A]">{item.outletName}</span>
                        <span>·</span>
                        <span>{item.customerName}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#1A1A1A] tabular-nums">
                          <Clock className="w-3 h-3 text-gray-400" />
                          {formatDateTimeManila(item.startIso)}
                        </span>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenRebook(item)}
                        className="px-3.5 py-2 rounded-xl bg-[#FFE27A] hover:bg-[#fed650] text-[#1A1A1A] font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap min-h-[38px]"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Re-book
                      </button>
                      <button
                        type="button"
                        onClick={() => setCancelTarget(item)}
                        className="px-3.5 py-2 rounded-xl bg-white border border-red-200 hover:bg-red-50 text-[#DC2626] font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap min-h-[38px]"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Cancel
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Synced Reservation & Pay-Later Transactions */}
          <div className="bg-white rounded-2xl border border-gray-200/90 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 text-sm font-bold text-[#1A1A1A]">
              Synced reservation transactions ({reservationTransactions.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-100 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    <th className="py-3 px-6">ID</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Outlet / Service</th>
                    <th className="py-3 px-4">Arrangement</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-xs">
                  {reservationTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-gray-400">
                        No reservation transactions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    reservationTransactions.map((tx) => {
                      const canPay =
                        tx.transactionStatus === 'pending' &&
                        !(tx.outletSlug === 'events' && tx.totalAmount === 0);
                      return (
                        <tr key={tx.transactionID} className="hover:bg-gray-50/70">
                          <td className="py-3.5 px-6 font-mono text-gray-500 whitespace-nowrap">
                            {tx.transactionID}
                          </td>
                          <td className="py-3.5 px-4 font-bold text-[#1A1A1A]">
                            {tx.customerName}
                          </td>
                          <td className="py-3.5 px-4 text-gray-600 max-w-xs truncate">
                            <span className="font-semibold text-[#1A1A1A]">
                              {tx.outletName.split(' ')[0]}
                            </span>{' '}
                            · {tx.outletService}
                          </td>
                          <td className="py-3.5 px-4">
                            <span className="px-2 py-0.5 rounded bg-gray-100 text-[#1A1A1A] font-semibold text-[11px]">
                              {tx.paymentArrangement}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right font-bold tabular-nums">
                            ₱{tx.totalAmount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <StatusChip status={tx.transactionStatus} size="sm" />
                          </td>
                          <td className="py-3.5 px-6 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setDetailTx(tx)}
                                className="p-1.5 rounded-lg text-gray-500 hover:text-[#1A1A1A] hover:bg-gray-100 cursor-pointer"
                                title="View transaction details"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              {canPay && (
                                <button
                                  type="button"
                                  onClick={() => setPayBalanceTx(tx)}
                                  className="px-2.5 py-1 rounded-lg bg-[#FFE27A] hover:bg-[#fed650] text-[#1A1A1A] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  {tx.paymentChannel === 'QRPh' ? (
                                    <QrCode className="w-3 h-3" />
                                  ) : (
                                    <Banknote className="w-3 h-3" />
                                  )}
                                  Settle
                                </button>
                              )}
                              {tx.transactionStatus === 'pending' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setVoidingTx(tx);
                                    setVoidReason('Customer cancelled');
                                    setVoidNote('');
                                  }}
                                  className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                                  title="Request void"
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

      {/* TAB 3: CREATE TRANSACTION (With exclusive Pay-Later access) */}
      {activeTab === 'create' && (
        <div className="space-y-6">
          {!selectedOutlet ? (
            <>
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-[#1A1A1A]">
                  Create reservation transaction
                </h1>
                <p className="text-xs text-gray-500 mt-0.5">
                  Select an outlet to create a Full Payment, Down Payment, or Pay Later booking
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {bookableOutlets.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setSelectedOutlet(o)}
                    className="text-left p-5 rounded-2xl bg-white border border-gray-200 hover:border-[#1A1A1A] hover:bg-[#FFE27A]/20 transition-all cursor-pointer space-y-1.5"
                  >
                    <div className="text-sm font-extrabold text-[#1A1A1A]">{o.name}</div>
                    <div className="text-xs text-gray-500">{o.description}</div>
                    <div className="pt-2 text-[11px] font-bold text-[#1A1A1A]">
                      {isUpfrontTimedOutlet(o.slug)
                        ? 'Upfront Full Payment · Timed'
                        : o.slug === 'events'
                        ? 'Contract Booking + PDF'
                        : 'Supports Pay Later & Down Payment →'}
                    </div>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <OutletTransactionForm
              outlet={selectedOutlet}
              user={user}
              onSuccess={handleTransactionCreated}
              onCancel={() => setSelectedOutlet(null)}
            />
          )}
        </div>
      )}

      {detailTx && (
        <TransactionDetailsModal transaction={detailTx} onClose={() => setDetailTx(null)} />
      )}

      {initialCashDownTx && (
        <InitialDownPaymentCashModal
          transaction={initialCashDownTx}
          defaultReceiver={user.name.split(' (')[0]}
          onConfirmed={(settled) => {
            setInitialCashDownTx(null);
            showNotice(
              'info',
              `Cash payment of ₱${settled.toLocaleString('en-PH', {
                minimumFractionDigits: 2,
              })} confirmed.`
            );
          }}
          onCancelledAndVoided={(txId) => {
            setInitialCashDownTx(null);
            showNotice('warn', `Transaction ${txId} voided on cancellation.`);
          }}
        />
      )}

      {payBalanceTx && (
        <PayBalanceModal
          transaction={payBalanceTx}
          defaultReceiver={user.name.split(' (')[0]}
          onClose={() => setPayBalanceTx(null)}
          onCashPaid={() => {
            loadData();
            showNotice('info', `Payment recorded for ${payBalanceTx.transactionID}.`);
          }}
          onLaunchQrPh={(updatedTx) => setQrModalTx(updatedTx)}
        />
      )}

      {qrModalTx && (
        <QrPhModal
          transaction={qrModalTx}
          onClose={() => setQrModalTx(null)}
          onSuccess={(msg) => {
            loadData();
            if (msg) showNotice('info', msg);
          }}
          onVoidCancelledInitial={(txId) => {
            loadData();
            showNotice('warn', `Transaction ${txId} voided on QR Ph cancellation.`);
          }}
        />
      )}

      {voidingTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-gray-200 shadow-2xl">
            <h3 className="text-base font-extrabold text-[#1A1A1A]">Request void</h3>
            <div className="mt-3 p-3.5 rounded-xl bg-[#FFE27A] text-[#1A1A1A] text-xs font-mono font-bold">
              {voidingTx.transactionID} · {voidingTx.customerName}
            </div>
            <form onSubmit={handleSubmitVoid} className="mt-4 space-y-3 text-xs">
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
                <label className="block font-semibold text-gray-600 mb-1">Notes</label>
                <textarea
                  value={voidNote}
                  onChange={(e) => setVoidNote(e.target.value)}
                  rows={2}
                  className="w-full p-2.5 rounded-xl border border-gray-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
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

      {/* CANCEL UPCOMING RESERVATION CONFIRMATION MODAL */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-booking-heading"
        >
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-gray-200 shadow-2xl space-y-4">
            <div className="space-y-1.5">
              <h3 id="cancel-booking-heading" className="text-base font-extrabold text-[#1A1A1A]">
                Are you sure to cancel this booking?
              </h3>
              <p className="text-xs text-gray-500">
                This will remove the reservation from the Centralized Calendar and void its linked pending transaction.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#FAF8F2] border border-gray-200 text-xs space-y-1">
              <div className="font-extrabold text-[#1A1A1A]">{cancelTarget.title}</div>
              <div className="text-gray-600">
                {cancelTarget.outletName} · {cancelTarget.customerName}
              </div>
              <div className="font-mono text-[11px] font-semibold text-[#1A1A1A] tabular-nums">
                {cancelTarget.transactionId ? `${cancelTarget.transactionId} · ` : ''}
                {formatDateTimeManila(cancelTarget.startIso)}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="py-2.5 px-4 rounded-xl bg-white border border-gray-300 hover:bg-gray-50 text-[#1A1A1A] text-xs font-bold cursor-pointer min-h-[42px]"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleConfirmCancelReservation}
                className="py-2.5 px-4 rounded-xl bg-[#DC2626] hover:bg-[#b91c1c] text-white text-xs font-bold cursor-pointer min-h-[42px]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RE-BOOK UPCOMING RESERVATION MODAL (WITH SPACE AVAILABILITY CHECK) */}
      {rebookTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-gray-200 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-[#1A1A1A]">Re-book reservation</h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Select a new Philippine Time (PHT) schedule. Availability is checked automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRebookTarget(null);
                  setRebookError(null);
                }}
                className="text-gray-400 hover:text-[#1A1A1A] text-sm px-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#FFE27A] text-[#1A1A1A] text-xs space-y-0.5">
              <div className="font-extrabold">{rebookTarget.title}</div>
              <div className="text-[#1A1A1A]/80">
                {rebookTarget.outletName} · {rebookTarget.customerName}
              </div>
            </div>

            <form onSubmit={handleSubmitRebook} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-600 mb-1">New Date (PHT)</label>
                  <input
                    type="date"
                    min={getManilaTodayDateString()}
                    value={rebookDate}
                    onChange={(e) => {
                      setRebookDate(e.target.value);
                      setRebookError(null);
                    }}
                    className="w-full p-2.5 rounded-xl border border-gray-300 bg-white font-semibold"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-600 mb-1">New Start Time (PHT)</label>
                  <input
                    type="time"
                    value={rebookTime}
                    onChange={(e) => {
                      setRebookTime(e.target.value);
                      setRebookError(null);
                    }}
                    className="w-full p-2.5 rounded-xl border border-gray-300 bg-white font-semibold"
                    required
                  />
                </div>
              </div>

              {rebookError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 font-semibold">
                  {rebookError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setRebookTarget(null);
                    setRebookError(null);
                  }}
                  className="py-2.5 rounded-xl bg-white border border-gray-300 text-[#1A1A1A] font-semibold cursor-pointer min-h-[42px]"
                >
                  Back
                </button>
                <button
                  type="submit"
                  className="py-2.5 rounded-xl bg-[#FFE27A] hover:bg-[#fed650] text-[#1A1A1A] font-bold cursor-pointer min-h-[42px]"
                >
                  Confirm Re-book
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FALLBACK CALENDAR BOOKING DETAIL MODAL (WHEN UNLINKED SEED EVENT) */}
      {detailCalendarEv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-gray-200 shadow-2xl space-y-4 text-xs">
            <div className="flex items-start justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#1A1A1A]">{detailCalendarEv.title}</h3>
                <p className="text-[11px] text-gray-500 font-mono mt-0.5">
                  {detailCalendarEv.calendarID} · {detailCalendarEv.outletName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailCalendarEv(null)}
                className="text-gray-400 hover:text-[#1A1A1A] text-sm px-1 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-4 rounded-2xl bg-[#F7F7F7] space-y-1.5">
              <div className="flex justify-between">
                <span className="text-gray-500">Customer</span>
                <span className="font-bold text-[#1A1A1A]">{detailCalendarEv.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Scheduled Start</span>
                <span className="font-mono font-bold text-[#1A1A1A]">
                  {formatDateTimeManila(detailCalendarEv.start)}
                </span>
              </div>
              {detailCalendarEv.notes && (
                <div className="pt-1 text-gray-600">{detailCalendarEv.notes}</div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setDetailCalendarEv(null)}
              className="w-full py-2.5 rounded-xl bg-[#1A1A1A] text-white font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </SidebarShell>
  );
};
