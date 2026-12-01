import React, { useEffect, useMemo, useState } from 'react';
import FullCalendar, {
  DateSelectInfo,
  EventClickInfo,
  EventInput,
} from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/react/daygrid';
import timeGridPlugin from '@fullcalendar/react/timegrid';
import interactionPlugin from '@fullcalendar/react/interaction';
import listPlugin from '@fullcalendar/react/list';
import breezyThemePlugin from '@fullcalendar/react/themes/breezy';
import '@fullcalendar/react/skeleton.css';
import '@fullcalendar/react/themes/breezy/theme.css';
import '@fullcalendar/react/themes/breezy/palettes/amber.css';
import {
  CalendarEventRecord,
  MasterTransaction,
  Outlet,
  OutletSlug,
  PaymentArrangement,
  PaymentChannel,
  User,
} from '../../types';
import { isUpfrontTimedOutlet, store } from '../../db/store';
import { TransactionDetailsModal } from './TransactionDetailsModal';
import { OutletTransactionForm } from '../outlets/OutletTransactionForm';
import { QrPhModal } from './QrPhModal';
import { InitialDownPaymentCashModal } from './PaymentWorkflowModals';
import {
  formatDateTimeManila,
  getManilaDateKeyFromIso,
  getManilaNowTimeString,
  getManilaTimeHHmmFromIso,
  getManilaTodayDateString,
} from '../../utils/timeFormat';
import {
  ArrowRight,
  Ban,
  Building2,
  Calendar as CalendarIcon,
  ChevronDown,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';

interface CentralizedCalendarProps {
  currentUser: User;
  currentOutlet?: Outlet | null;
  title?: string;
  readOnly?: boolean;
}

const OUTLET_EVENT_PALETTE: Record<string, { bg: string; border: string; text: string }> = {
  pickleball: { bg: '#FEF3C7', border: '#D97706', text: '#78350F' },
  hostel: { bg: '#DBEAFE', border: '#2563EB', text: '#1E3A8A' },
  gym: { bg: '#DCFCE7', border: '#16A34A', text: '#14532D' },
  pool: { bg: '#E0F2FE', border: '#0284C7', text: '#0C4A6E' },
  ktv: { bg: '#FCE7F3', border: '#DB2777', text: '#831843' },
  fnb: { bg: '#FFEDD5', border: '#EA580C', text: '#7C2D12' },
  billiards: { bg: '#F3E8FF', border: '#9333EA', text: '#581C87' },
  tabletennis: { bg: '#CCFBF1', border: '#0D9488', text: '#134E4A' },
  parking: { bg: '#F3F4F6', border: '#4B5563', text: '#1F2937' },
  events: { bg: '#FFE4E6', border: '#E11D48', text: '#881337' },
  custom: { bg: '#FEF9C3', border: '#CA8A04', text: '#713F12' },
};

function getOutletPalette(slug: string) {
  return OUTLET_EVENT_PALETTE[slug] || OUTLET_EVENT_PALETTE.custom;
}

function getShortOutletTag(outletName: string, slug: string): string {
  if (slug === 'fnb') return 'F&B';
  if (slug === 'tabletennis') return 'Table Tennis';
  if (slug === 'events') return 'Events';
  return outletName.split(' ')[0] || slug;
}

export const CentralizedCalendar: React.FC<CentralizedCalendarProps> = ({
  currentUser,
  currentOutlet = null,
  title = 'Centralized outlet calendar',
  readOnly = false,
}) => {
  const [outletFilter, setOutletFilter] = useState<'all' | OutletSlug>('all');
  const [transactions, setTransactions] = useState<MasterTransaction[]>(() => store.getTransactions());
  const [customEvents, setCustomEvents] = useState<CalendarEventRecord[]>(() =>
    store.getCalendarEvents()
  );
  const [outlets, setOutlets] = useState<Outlet[]>(() => store.getOutlets());

  // Notice banner inside calendar card
  const [calendarNotice, setCalendarNotice] = useState<{
    type: 'info' | 'warn';
    text: string;
  } | null>(null);

  // Inspection & Action modals
  const [selectedTx, setSelectedTx] = useState<MasterTransaction | null>(null);
  const [selectedBooking, setSelectedBooking] = useState<CalendarEventRecord | null>(null);
  const [cancelConfirmBooking, setCancelConfirmBooking] = useState<CalendarEventRecord | null>(null);
  const [rebookTarget, setRebookTarget] = useState<CalendarEventRecord | null>(null);
  const [rebookDate, setRebookDate] = useState<string>(getManilaTodayDateString());
  const [rebookTime, setRebookTime] = useState<string>('14:00');
  const [rebookError, setRebookError] = useState<string | null>(null);

  // Step 1: Outlet Picker -> Step 2: Create Transaction Form + Settlement Modals
  const [showOutletPicker, setShowOutletPicker] = useState(false);
  const [pickedDate, setPickedDate] = useState<string>(() => getManilaTodayDateString());
  const [pickedTime, setPickedTime] = useState<string>(() => getManilaNowTimeString());
  const [bookingOutlet, setBookingOutlet] = useState<Outlet | null>(null);
  const [qrModalTx, setQrModalTx] = useState<MasterTransaction | null>(null);
  const [initialCashDownTx, setInitialCashDownTx] = useState<MasterTransaction | null>(null);

  const showNotice = (type: 'info' | 'warn', text: string) => {
    setCalendarNotice({ type, text });
    window.setTimeout(() => {
      setCalendarNotice((prev) => (prev?.text === text ? null : prev));
    }, 5500);
  };

  useEffect(() => {
    const refresh = () => {
      setTransactions(store.getTransactions());
      setCustomEvents(store.getCalendarEvents());
      setOutlets(store.getOutlets());
    };
    refresh();
    const unsub = store.subscribe(refresh);
    return () => unsub();
  }, []);

  // Filter outlets for Calendar view dropdown
  const filterableOutlets = useMemo(
    () => outlets.filter((o) => (o.slug as string) !== 'reservations'),
    [outlets]
  );

  // Scope permitted outlets for Calendar Booking based on role & active outlet workspace
  const permittedBookableOutlets = useMemo(
    () => (readOnly ? [] : store.getPermittedBookableOutlets(currentUser, currentOutlet)),
    [readOnly, currentUser, currentOutlet, outlets]
  );
  const canCreateOnCalendar = !readOnly && permittedBookableOutlets.length > 0;
  const isLockedSingleOutlet = Boolean(currentOutlet) || permittedBookableOutlets.length <= 1;

  const calendarEvents: EventInput[] = useMemo(() => {
    const items: EventInput[] = [];
    const linkedTxIds = new Set(
      customEvents.filter((ce) => ce.linkedTransactionId).map((ce) => ce.linkedTransactionId!)
    );

    // 1. Sync non-void, non-borrow outlet transactions without an active linked calendar record
    for (const tx of transactions) {
      if (tx.transactionStatus === 'void' || tx.isBorrowEntry) continue;
      if (linkedTxIds.has(tx.transactionID)) continue;
      if (outletFilter !== 'all' && tx.outletSlug !== outletFilter) continue;

      const palette = getOutletPalette(tx.outletSlug);
      const child = store.getOutletChildData(tx.outletRefTable, tx.outletRefId);
      const tag = getShortOutletTag(tx.outletName, tx.outletSlug);
      const nowMs = Date.now();
      const timerStartMs = tx.timerStartedAt ? new Date(tx.timerStartedAt).getTime() : 0;
      const isOngoingTimer =
        Boolean(tx.timerEndsAt) &&
        !tx.timerStoppedAt &&
        timerStartMs <= nowMs &&
        new Date(tx.timerEndsAt!).getTime() > nowMs;
      const statusBadge = isOngoingTimer
        ? 'Live'
        : tx.transactionStatus === 'pending'
        ? 'Pending'
        : 'Paid';

      let start = tx.scheduledAt || tx.transactionDateTime;
      let end: string | undefined;
      let allDay = false;

      if (tx.outletSlug === 'hostel' && child?.checkIn) {
        start = `${child.checkIn}T${child.checkInTime || '14:00'}:00+08:00`;
        end = child.checkOut ? `${child.checkOut}T${child.checkOutTime || '12:00'}:00+08:00` : undefined;
        allDay = false;
      } else if (tx.outletSlug === 'events' && child?.eventDate) {
        start = child.eventDate;
        allDay = true;
      } else if (tx.outletSlug === 'gym' && child?.membershipStart) {
        start = child.membershipStart;
        allDay = true;
      } else if (tx.timerStartedAt && tx.timerEndsAt) {
        start = tx.timerStartedAt;
        end = tx.timerEndsAt;
        allDay = false;
      }

      items.push({
        id: `tx:${tx.transactionID}`,
        title: `[${tag}] ${tx.customerName} · ${statusBadge}`,
        start,
        end,
        allDay,
        backgroundColor: palette.bg,
        borderColor: palette.border,
        textColor: palette.text,
        extendedProps: {
          kind: 'transaction',
          transaction: tx,
        },
      });
    }

    // 2. Sync custom & reservation-linked calendar events
    for (const ev of customEvents) {
      if (ev.status === 'cancelled') continue;
      if (outletFilter !== 'all' && ev.outletSlug !== outletFilter) continue;

      const linkedTx = ev.linkedTransactionId
        ? transactions.find((t) => t.transactionID === ev.linkedTransactionId)
        : undefined;
      if (linkedTx && linkedTx.transactionStatus === 'void') continue;

      const palette = getOutletPalette(ev.outletSlug);
      const tag = getShortOutletTag(ev.outletName, ev.outletSlug);

      items.push({
        id: `cal:${ev.calendarID}`,
        title: `[${tag}] ${ev.title} (${ev.customerName})`,
        start: ev.start,
        end: ev.end || undefined,
        allDay: ev.allDay,
        backgroundColor: palette.bg,
        borderColor: palette.border,
        textColor: palette.text,
        extendedProps: {
          kind: linkedTx ? 'transaction' : 'booking',
          transaction: linkedTx,
          booking: ev,
        },
      });
    }

    return items;
  }, [transactions, customEvents, outletFilter]);

  const openOutletPickerForSlot = (dateStr: string, timeStr: string) => {
    if (!canCreateOnCalendar) return;
    setPickedDate(dateStr || getManilaTodayDateString());
    setPickedTime(timeStr || getManilaNowTimeString());

    // Inside a specific outlet workspace: bypass cross-outlet picker and open current outlet directly
    if (currentOutlet && permittedBookableOutlets.some((o) => o.slug === currentOutlet.slug)) {
      setShowOutletPicker(false);
      setBookingOutlet(currentOutlet);
      return;
    }

    setBookingOutlet(null);
    setShowOutletPicker(true);
  };

  const handleDateSelect = (selectInfo: DateSelectInfo) => {
    if (!canCreateOnCalendar) {
      selectInfo.view.calendar.unselect();
      return;
    }
    const startDatePart = selectInfo.startStr.slice(0, 10);
    const timePart =
      !selectInfo.allDay && selectInfo.startStr.includes('T')
        ? selectInfo.startStr.slice(11, 16)
        : getManilaNowTimeString();
    openOutletPickerForSlot(startDatePart, timePart);
    selectInfo.view.calendar.unselect();
  };

  const handleEventClick = (clickInfo: EventClickInfo) => {
    const props = clickInfo.event.extendedProps as {
      kind?: 'transaction' | 'booking';
      transaction?: MasterTransaction;
      booking?: CalendarEventRecord;
    };
    if (props?.kind === 'transaction' && props.transaction) {
      setSelectedTx(props.transaction);
    } else if (props?.booking) {
      setSelectedBooking(props.booking);
    }
  };

  const handleTransactionCreatedFromCalendar = (
    newTxId: string,
    channel: PaymentChannel,
    arrangement: PaymentArrangement
  ) => {
    const chosenOutlet = bookingOutlet;
    setBookingOutlet(null);
    const created = store.getTransactionById(newTxId);
    if (!created) return;

    if (
      arrangement === 'Pay Later' ||
      arrangement === 'Reservation' ||
      chosenOutlet?.slug === 'events'
    ) {
      showNotice(
        'info',
        `${created.transactionID} (${created.outletName}) booked & synced to calendar (${
          arrangement === 'Reservation' ? 'Reservation · Pending full amount' : 'Pending'
        }).`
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
      showNotice(
        'info',
        `${created.transactionID} (${created.outletName}) recorded & synced to calendar.`
      );
    }
  };

  const handleConfirmCancelBooking = () => {
    if (!cancelConfirmBooking) return;
    const res = store.cancelUpcomingReservation({
      calendarID: cancelConfirmBooking.calendarID,
      transactionId: cancelConfirmBooking.linkedTransactionId || undefined,
      actorName: currentUser.name,
      actorId: currentUser.id,
      actorRole: currentUser.role,
      actorOutletId: currentUser.outletId,
      activeContextOutletSlug: currentOutlet?.slug ?? null,
    });
    if (res.success) {
      showNotice('info', `Booking "${cancelConfirmBooking.title}" cancelled and removed from calendar.`);
    } else {
      showNotice('warn', res.error || 'Unable to cancel booking.');
    }
    setCancelConfirmBooking(null);
    setSelectedBooking(null);
  };

  const handleOpenRebook = (booking: CalendarEventRecord) => {
    if (!store.canUserManageCalendarEvent(currentUser, booking.outletSlug, currentOutlet)) {
      showNotice(
        'warn',
        `Access denied: Only ${booking.outletName}, Reservations, or Admin can re-book this event.`
      );
      return;
    }
    setRebookDate(getManilaDateKeyFromIso(booking.start) || booking.start.slice(0, 10));
    setRebookTime(
      booking.allDay ? '14:00' : getManilaTimeHHmmFromIso(booking.start) || '14:00'
    );
    setRebookError(null);
    setSelectedBooking(null);
    setRebookTarget(booking);
  };

  const handleSubmitRebook = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rebookTarget) return;
    setRebookError(null);
    const res = store.rebookReservation({
      calendarID: rebookTarget.calendarID,
      transactionId: rebookTarget.linkedTransactionId || undefined,
      newDate: rebookDate,
      newStartTime: rebookTime,
      actorName: currentUser.name,
      actorId: currentUser.id,
      actorRole: currentUser.role,
      actorOutletId: currentUser.outletId,
      activeContextOutletSlug: currentOutlet?.slug ?? null,
    });
    if (!res.success) {
      setRebookError(res.error || 'Selected time slot is unavailable.');
      return;
    }
    showNotice('info', `Booking "${rebookTarget.title}" re-booked cleanly.`);
    setRebookTarget(null);
  };

  const canManageSelectedBooking =
    !readOnly &&
    Boolean(selectedBooking) &&
    store.canUserManageCalendarEvent(
      currentUser,
      selectedBooking!.outletSlug,
      currentOutlet
    );

  return (
    <section className="bg-white rounded-2xl border border-gray-200/90 overflow-hidden">
      {/* Calendar Header & Outlet Filter Controls */}
      <div className="p-4 sm:px-6 border-b border-gray-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#FFE27A] flex items-center justify-center shrink-0 text-[#1A1A1A]">
            <CalendarIcon className="w-4 h-4" />
          </div>
          <h2 className="text-sm font-extrabold text-[#1A1A1A]">{title}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOutletFilter('all')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              outletFilter === 'all'
                ? 'bg-[#FFE27A] text-[#1A1A1A] border border-[#1A1A1A]/15'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            General
          </button>

          {currentOutlet && (
            <button
              type="button"
              onClick={() => setOutletFilter(currentOutlet.slug)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                outletFilter === currentOutlet.slug
                  ? 'bg-[#1A1A1A] text-white'
                  : 'bg-white border border-gray-300 text-[#1A1A1A] hover:bg-gray-50'
              }`}
            >
              {getShortOutletTag(currentOutlet.name, currentOutlet.slug)} only
            </button>
          )}

          <div className="relative">
            <select
              value={outletFilter}
              onChange={(e) => setOutletFilter(e.target.value as 'all' | OutletSlug)}
              aria-label="Filter calendar by outlet"
              className="pl-3 pr-8 py-2 rounded-xl border border-gray-300 bg-white text-xs font-semibold text-[#1A1A1A] appearance-none cursor-pointer outline-none focus:border-[#1A1A1A]"
            >
              <option value="all">General (All Outlets)</option>
              {filterableOutlets.map((o) => (
                <option key={o.id} value={o.slug}>
                  {o.name}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-gray-500 absolute right-2.5 top-2.5 pointer-events-none" />
          </div>

          {canCreateOnCalendar && (
            <button
              type="button"
              onClick={() =>
                openOutletPickerForSlot(getManilaTodayDateString(), getManilaNowTimeString())
              }
              className="px-3.5 py-2 rounded-xl bg-[#FF5252] hover:bg-[#ff3b3b] text-[#1A1A1A] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              {currentOutlet ? `Book ${getShortOutletTag(currentOutlet.name, currentOutlet.slug)}` : 'Add reservation'}
            </button>
          )}
        </div>
      </div>

      {calendarNotice && (
        <div
          className={`mx-4 sm:mx-6 mt-4 p-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            calendarNotice.type === 'warn'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-[#FFE27A] border-[#1A1A1A]/15 text-[#1A1A1A]'
          }`}
        >
          <span>{calendarNotice.text}</span>
          <button
            type="button"
            onClick={() => setCalendarNotice(null)}
            className="text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* FullCalendar Container */}
      <div className="p-4 sm:p-6 cafelupe-fc overflow-x-auto">
        <div className="min-w-[600px]">
          <FullCalendar
            plugins={[
              dayGridPlugin,
              timeGridPlugin,
              interactionPlugin,
              listPlugin,
              breezyThemePlugin,
            ]}
            initialView="dayGridMonth"
            headerToolbar={{
              left: 'prev,next today',
              center: 'title',
              right: 'dayGridMonth,timeGridWeek,timeGridDay,listWeek',
            }}
            events={calendarEvents}
            selectable={canCreateOnCalendar}
            selectMirror={canCreateOnCalendar}
            selectLongPressDelay={150}
            dayMaxEvents={3}
            weekends={true}
            height={640}
            select={handleDateSelect}
            eventClick={handleEventClick}
          />
        </div>
      </div>

      {/* Transaction Details Modal */}
      {selectedTx && (
        <TransactionDetailsModal
          transaction={selectedTx}
          onClose={() => setSelectedTx(null)}
        />
      )}

      {/* Unlinked Custom Booking Detail Modal */}
      {selectedBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-gray-200 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-gray-100">
              <div>
                <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                  {selectedBooking.outletName} · {selectedBooking.category}
                </div>
                <h3 className="text-base font-extrabold text-[#1A1A1A] mt-0.5">
                  {selectedBooking.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                className="text-gray-400 hover:text-[#1A1A1A] cursor-pointer"
                aria-label="Close booking details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-gray-500">Customer / Group</span>
                <span className="font-bold text-[#1A1A1A]">{selectedBooking.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Schedule</span>
                <span className="font-mono font-semibold text-[#1A1A1A] tabular-nums">
                  {selectedBooking.allDay
                    ? selectedBooking.start.slice(0, 10)
                    : formatDateTimeManila(selectedBooking.start)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Status</span>
                <span className="font-bold capitalize text-[#1A1A1A]">
                  {selectedBooking.status}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Logged by</span>
                <span className="font-medium text-gray-700">{selectedBooking.createdBy}</span>
              </div>
              {selectedBooking.notes && (
                <div className="p-3 rounded-xl bg-[#F7F7F7] border border-gray-200 text-gray-700 mt-2">
                  {selectedBooking.notes}
                </div>
              )}
            </div>

            {canManageSelectedBooking ? (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpenRebook(selectedBooking)}
                    className="px-3 py-2 rounded-xl bg-[#FFE27A] hover:bg-[#fed650] text-[#1A1A1A] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Re-book
                  </button>
                  <button
                    type="button"
                    onClick={() => setCancelConfirmBooking(selectedBooking)}
                    className="px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    Cancel booking
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedBooking(null)}
                  className="px-4 py-2 rounded-xl bg-white border border-gray-300 text-[#1A1A1A] font-semibold text-xs cursor-pointer"
                >
                  Close
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100">
                <span className="px-2.5 py-1 rounded-lg bg-gray-100 text-gray-600 text-[11px] font-semibold">
                  View only · Managed by {selectedBooking.outletName}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedBooking(null)}
                  className="px-4 py-2 rounded-xl bg-[#1A1A1A] text-white font-bold text-xs cursor-pointer"
                >
                  Close
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Cancel Booking Confirmation Prompt */}
      {cancelConfirmBooking && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/75">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 border border-gray-200 shadow-2xl space-y-4">
            <h3 className="text-base font-extrabold text-[#1A1A1A]">
              Are you sure to cancel this booking?
            </h3>
            <p className="text-xs text-gray-600">
              <span className="font-bold text-[#1A1A1A]">{cancelConfirmBooking.title}</span> (
              {cancelConfirmBooking.customerName}) will be removed from the Centralized Calendar.
            </p>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setCancelConfirmBooking(null)}
                className="py-2.5 rounded-xl bg-white border border-gray-300 text-[#1A1A1A] font-semibold text-xs cursor-pointer min-h-[42px]"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleConfirmCancelBooking}
                className="py-2.5 rounded-xl bg-[#DC2626] hover:bg-red-700 text-white font-bold text-xs cursor-pointer min-h-[42px]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Re-book Modal (Checks Outlet Space Availability) */}
      {rebookTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/75">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-gray-200 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-[#1A1A1A]">Re-book reservation</h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  {rebookTarget.outletName} · {rebookTarget.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRebookTarget(null)}
                className="text-gray-400 hover:text-[#1A1A1A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {rebookError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
                {rebookError}
              </div>
            )}

            <form onSubmit={handleSubmitRebook} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-600 mb-1">New date *</label>
                  <input
                    type="date"
                    value={rebookDate}
                    onChange={(e) => setRebookDate(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-gray-300 font-bold text-[#1A1A1A]"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-600 mb-1">New start time *</label>
                  <input
                    type="time"
                    value={rebookTime}
                    onChange={(e) => setRebookTime(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-gray-300 font-bold text-[#1A1A1A]"
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setRebookTarget(null)}
                  className="py-2.5 rounded-xl bg-white border border-gray-300 font-semibold cursor-pointer min-h-[42px]"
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

      {/* STEP 1: Outlet Picker Modal (Scoped by Role & Access Control) */}
      {showOutletPicker && canCreateOnCalendar && !currentOutlet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 border border-gray-200 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-gray-100">
              <div>
                <h3 className="text-base font-extrabold text-[#1A1A1A]">
                  Select outlet for booking
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Target date &amp; time:{' '}
                  <span className="font-mono font-bold text-[#1A1A1A]">
                    {pickedDate} · {pickedTime} PHT
                  </span>{' '}
                  ·{' '}
                  {currentUser.role === 'frontdesk'
                    ? 'Front-Desk merged outlets only'
                    : 'Syncs directly to the transaction ledger'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowOutletPicker(false)}
                className="text-gray-400 hover:text-[#1A1A1A] cursor-pointer"
                aria-label="Close outlet picker"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {permittedBookableOutlets.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => {
                    setShowOutletPicker(false);
                    setBookingOutlet(o);
                  }}
                  className="text-left p-4 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 group bg-[#F7F7F7]/80 border-gray-200 hover:bg-[#FFE27A]/35 hover:border-[#1A1A1A]/30"
                >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Building2 className="w-3.5 h-3.5 text-[#1A1A1A] shrink-0" />
                        <span className="font-extrabold text-xs text-[#1A1A1A] truncate">
                          {o.name}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-500 mt-1 line-clamp-1">{o.description}</p>
                    </div>
                  <ArrowRight className="w-4 h-4 text-gray-400 group-hover:text-[#1A1A1A] shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: Real Outlet Create Transaction Form Modal Pre-filled from Calendar */}
      {bookingOutlet && canCreateOnCalendar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 animate-in fade-in duration-150">
          <div className="bg-[#F7F7F7] rounded-3xl max-w-5xl w-full max-h-[92vh] overflow-y-auto p-5 sm:p-7 border border-gray-200 shadow-2xl">
            <div className="mb-4 pb-3 border-b border-gray-200 flex items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-full bg-[#FFE27A] text-[#1A1A1A] text-[11px] font-extrabold">
                  {bookingOutlet.name}
                </span>
                <span className="text-xs font-semibold text-gray-600">
                  Calendar Booking · {pickedDate} {pickedTime} PHT
                </span>
              </div>
              {!isLockedSingleOutlet && (
                <button
                  type="button"
                  onClick={() => {
                    setBookingOutlet(null);
                    setShowOutletPicker(true);
                  }}
                  className="text-xs font-bold text-gray-600 hover:text-[#1A1A1A] underline cursor-pointer"
                >
                  Change outlet
                </button>
              )}
            </div>
            <OutletTransactionForm
              outlet={bookingOutlet}
              user={currentUser}
              initialDate={pickedDate}
              initialTime={pickedTime}
              scopedOutletSlug={currentOutlet?.slug ?? null}
              onSuccess={handleTransactionCreatedFromCalendar}
              onCancel={() => setBookingOutlet(null)}
            />
          </div>
        </div>
      )}

      {/* Settlement Workflows when creating from Calendar */}
      {qrModalTx && (
        <QrPhModal
          transaction={qrModalTx}
          onClose={() => setQrModalTx(null)}
          onSuccess={(msg) => {
            if (msg) showNotice('info', msg);
          }}
          onVoidCancelledInitial={(txId) => {
            showNotice(
              'warn',
              `Booking ${txId} was voided and removed because initial QR Ph payment was cancelled.`
            );
          }}
        />
      )}

      {initialCashDownTx && (
        <InitialDownPaymentCashModal
          transaction={initialCashDownTx}
          defaultReceiver={currentUser.name}
          actorId={currentUser.id}
          onConfirmed={(settled) => {
            setInitialCashDownTx(null);
            showNotice(
              'info',
              `Cash payment of ₱${settled.toLocaleString('en-PH', {
                minimumFractionDigits: 2,
              })} confirmed and synced to calendar.`
            );
          }}
          onCancelledAndVoided={(txId) => {
            setInitialCashDownTx(null);
            showNotice(
              'warn',
              `Booking ${txId} was voided and removed because initial payment was cancelled.`
            );
          }}
        />
      )}
    </section>
  );
};

