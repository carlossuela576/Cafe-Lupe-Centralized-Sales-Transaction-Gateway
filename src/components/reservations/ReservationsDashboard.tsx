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
} from 'lucide-react';

interface ReservationsDashboardProps {
  user: User;
  onOpenProfile: () => void;
  onLogout: () => void;
}

type ReservationsTab = 'calendar' | 'list' | 'create';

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

  const [detailTx, setDetailTx] = useState<MasterTransaction | null>(null);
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
    return () => unsub();
  }, []);

  const showNotice = (type: 'info' | 'warn', text: string) => {
    setBannerNotice({ type, text });
    window.setTimeout(() => {
      setBannerNotice((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  const bookableOutlets = outlets.filter((o) => o.slug !== 'fnb');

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

  const navItems: SidebarNavItem[] = [
    { id: 'calendar', label: 'Calendar', icon: CalendarIcon },
    {
      id: 'list',
      label: 'Reservations List',
      icon: ClipboardList,
      badge: calendarEvents.filter((c) => c.status === 'scheduled').length,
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
              Calendar schedules &amp; Pay-Later / pending reservation transactions
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatTile
              label="Scheduled calendar items"
              value={calendarEvents.filter((c) => c.status === 'scheduled').length}
              sub="Active reservations"
              isHighlight={true}
            />
            <StatTile
              label="Cancelled bookings"
              value={calendarEvents.filter((c) => c.status === 'cancelled').length}
              sub="Ready for re-book"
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

          {/* Calendar Bookings Table */}
          <div className="bg-white rounded-2xl border border-gray-200/90 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 text-sm font-bold text-[#1A1A1A]">
              Calendar reservations ({calendarEvents.length})
            </div>
            <div className="divide-y divide-gray-100 text-xs">
              {calendarEvents.length === 0 ? (
                <div className="py-10 text-center text-gray-400">No calendar reservations yet.</div>
              ) : (
                calendarEvents.map((ev) => (
                  <div
                    key={ev.calendarID}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-[#1A1A1A] text-sm">{ev.title}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            ev.status === 'cancelled'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-[#FFE27A] text-[#1A1A1A]'
                          }`}
                        >
                          {ev.status}
                        </span>
                      </div>
                      <div className="text-gray-600 mt-0.5">
                        {ev.outletName} · {ev.customerName} · {ev.start.replace('T', ' ')}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {ev.status === 'cancelled' ? (
                        <button
                          type="button"
                          onClick={() => store.updateCalendarEventStatus(ev.calendarID, 'scheduled')}
                          className="px-3 py-1.5 rounded-xl bg-[#FFE27A] hover:bg-[#fed650] text-[#1A1A1A] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Re-book
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => store.updateCalendarEventStatus(ev.calendarID, 'cancelled')}
                          className="px-3 py-1.5 rounded-xl bg-white border border-gray-300 hover:bg-gray-50 text-red-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Cancel
                        </button>
                      )}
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
    </SidebarShell>
  );
};
