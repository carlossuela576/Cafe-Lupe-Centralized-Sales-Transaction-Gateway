/**
 * Cafe Lupe Relational Store & Data Engine (Revision 004)
 * Manages Master Transactions, 10 Outlet Child Tables, Live Session Timers,
 * Space Availability Engine, Upfront Payment Locks, Borrow Money, Deposit Slips,
 * Immutable Transactions, and PHP/MySQL Code Generation.
 */

import {
  User,
  UserRole,
  Outlet,
  ServicePreset,
  MasterTransaction,
  PickleballTransaction,
  HostelTransaction,
  GymTransaction,
  PoolTransaction,
  KtvTransaction,
  FnbTransaction,
  BilliardsTransaction,
  TableTennisTransaction,
  ParkingTransaction,
  EventsTransaction,
  GenericTransaction,
  CashConfirmation,
  VoidRequest,
  PaymentInstallment,
  AiAuditLog,
  BorrowRecord,
  DepositSlipRecord,
  SpaceUnitStatus,
  CalendarEventRecord,
  CalendarEventCategory,
  TransactionStatus,
  PaymentArrangement,
  PaymentChannel,
  OutletSlug,
  OutletCashOnHandSummary,
} from '../types';
import { getManilaDateKeyFromIso, manilaDateTimeToIso } from '../utils/timeFormat';

import {
  INITIAL_USERS,
  INITIAL_OUTLETS,
  INITIAL_SERVICES,
  INITIAL_TRANSACTIONS,
  INITIAL_PICKLEBALL_ROWS,
  INITIAL_HOSTEL_ROWS,
  INITIAL_GYM_ROWS,
  INITIAL_POOL_ROWS,
  INITIAL_KTV_ROWS,
  INITIAL_FNB_ROWS,
  INITIAL_BILLIARDS_ROWS,
  INITIAL_TABLETENNIS_ROWS,
  INITIAL_PARKING_ROWS,
  INITIAL_EVENTS_ROWS,
  INITIAL_CASH_CONFIRMATIONS,
  INITIAL_VOID_REQUESTS,
  INITIAL_INSTALLMENTS,
  INITIAL_CALENDAR_EVENTS,
} from './initialData';

const STORAGE_PREFIX = 'cafelupe_v4_rev004_';

export const TIMED_OUTLET_SLUGS: OutletSlug[] = ['billiards', 'pickleball', 'tabletennis', 'ktv'];
export const UPFRONT_TIMED_OUTLETS: OutletSlug[] = ['pickleball', 'billiards', 'tabletennis'];
export const SPACE_MANAGED_OUTLETS: OutletSlug[] = [
  'pickleball',
  'billiards',
  'tabletennis',
  'ktv',
  'hostel',
];

export const OUTLET_SPACE_UNITS: Record<string, string[]> = {
  pickleball: ['Al Fresco (Ground Floor)', 'Indoor (2nd Floor)'],
  billiards: ['Without Aircon (₱200/hr)', 'With Aircon (₱400/hr)'],
  tabletennis: ['Table 1', 'Table 2', 'Table 3'],
  ktv: ['Room 1', 'Room 2', 'Room 3', 'Room 4'],
  hostel: ['2 Single Bed', 'Queen Size Bed', 'King Size Bed', 'Suite Room - Overlooking'],
};

export function isUpfrontTimedOutlet(slug: OutletSlug | string): boolean {
  return UPFRONT_TIMED_OUTLETS.includes(slug as OutletSlug);
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateDiscountBreakdown(
  sellingPrice: number,
  discountApplied: boolean
): { discount: number; totalAmount: number } {
  const cleanSelling = Math.max(0, round2(sellingPrice));
  if (!discountApplied) {
    return { discount: 0, totalAmount: cleanSelling };
  }
  const finalPrice = round2((cleanSelling / 1.12) * 0.8);
  const discount = round2(Math.max(0, cleanSelling - finalPrice));
  return { discount, totalAmount: finalPrice };
}

export function calculateFnbScPwdDiscount(
  totalBill: number,
  discountApplied: boolean,
  totalPax: number,
  validIdCount: number
): { discount: number; totalAmount: number; clampedPax: number; clampedIds: number } {
  const cleanBill = Math.max(0, round2(totalBill));
  const clampedPax = Math.max(1, Math.floor(Number(totalPax) || 1));
  const clampedIds = Math.min(clampedPax, Math.max(0, Math.floor(Number(validIdCount) || 0)));
  if (!discountApplied || clampedIds === 0 || cleanBill === 0) {
    return { discount: 0, totalAmount: cleanBill, clampedPax, clampedIds };
  }
  const discount = round2(((cleanBill / 1.12) / clampedPax) * clampedIds * 0.2);
  const totalAmount = round2(Math.max(0, cleanBill - discount));
  return { discount, totalAmount, clampedPax, clampedIds };
}

function loadFromStorage<T>(key: string, defaultValue: T): T {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return defaultValue;
    return JSON.parse(raw) as T;
  } catch {
    return defaultValue;
  }
}

function saveToStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

function parseDateTimeMs(dateStr: string, timeStr: string, fallbackTime: string): number {
  const cleanDate = (dateStr || '').trim();
  const cleanTime = (timeStr || fallbackTime || '00:00').trim();
  if (!cleanDate) return NaN;
  const normalizedTime = cleanTime.length === 5 ? `${cleanTime}:00` : cleanTime;
  const hasTz = /[zZ]|[+-]\d{2}:\d{2}$/.test(normalizedTime);
  const parsed = new Date(`${cleanDate}T${normalizedTime}${hasTz ? '' : '+08:00'}`).getTime();
  return parsed;
}

function intervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export class CafeLupeStore {
  private users: User[] = loadFromStorage('users', INITIAL_USERS);
  private outlets: Outlet[] = loadFromStorage('outlets', INITIAL_OUTLETS);
  private services: ServicePreset[] = loadFromStorage('services', INITIAL_SERVICES);
  private transactions: MasterTransaction[] = loadFromStorage('transactions', INITIAL_TRANSACTIONS);
  private installments: PaymentInstallment[] = loadFromStorage('installments', INITIAL_INSTALLMENTS);

  // 10 Child Tables
  private pickleballRows: PickleballTransaction[] = loadFromStorage('pickleball', INITIAL_PICKLEBALL_ROWS);
  private hostelRows: HostelTransaction[] = loadFromStorage('hostel', INITIAL_HOSTEL_ROWS);
  private gymRows: GymTransaction[] = loadFromStorage('gym', INITIAL_GYM_ROWS);
  private poolRows: PoolTransaction[] = loadFromStorage('pool', INITIAL_POOL_ROWS);
  private ktvRows: KtvTransaction[] = loadFromStorage('ktv', INITIAL_KTV_ROWS);
  private fnbRows: FnbTransaction[] = loadFromStorage('fnb', INITIAL_FNB_ROWS);
  private billiardsRows: BilliardsTransaction[] = loadFromStorage('billiards', INITIAL_BILLIARDS_ROWS);
  private tableTennisRows: TableTennisTransaction[] = loadFromStorage('tabletennis', INITIAL_TABLETENNIS_ROWS);
  private parkingRows: ParkingTransaction[] = loadFromStorage('parking', INITIAL_PARKING_ROWS);
  private eventsRows: EventsTransaction[] = loadFromStorage('events', INITIAL_EVENTS_ROWS);
  private genericRows: GenericTransaction[] = loadFromStorage('generic', []);

  // Governance Workflows, Borrow Money, Deposit Slips, Calendar & AI Logs
  private cashConfirmations: CashConfirmation[] = loadFromStorage('cash_confirmations', INITIAL_CASH_CONFIRMATIONS);
  private voidRequests: VoidRequest[] = loadFromStorage('void_requests', INITIAL_VOID_REQUESTS);
  private aiAuditLogs: AiAuditLog[] = loadFromStorage('ai_audit_logs', []);
  private borrowRecords: BorrowRecord[] = loadFromStorage('borrow_records', []);
  private depositSlipRecords: DepositSlipRecord[] = loadFromStorage('deposit_slip_records', []);
  private calendarEvents: CalendarEventRecord[] = loadFromStorage('calendar_events', INITIAL_CALENDAR_EVENTS);

  private listeners: Set<() => void> = new Set();

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (event) => {
        if (!event.key || !event.key.startsWith(STORAGE_PREFIX)) return;
        this.reloadAllFromStorage();
        this.listeners.forEach((l) => l());
      });
    }
  }

  private reloadAllFromStorage(): void {
    this.users = loadFromStorage('users', INITIAL_USERS);
    this.outlets = loadFromStorage('outlets', INITIAL_OUTLETS);
    this.services = loadFromStorage('services', INITIAL_SERVICES);
    this.transactions = loadFromStorage('transactions', INITIAL_TRANSACTIONS);
    this.installments = loadFromStorage('installments', INITIAL_INSTALLMENTS);
    this.pickleballRows = loadFromStorage('pickleball', INITIAL_PICKLEBALL_ROWS);
    this.hostelRows = loadFromStorage('hostel', INITIAL_HOSTEL_ROWS);
    this.gymRows = loadFromStorage('gym', INITIAL_GYM_ROWS);
    this.poolRows = loadFromStorage('pool', INITIAL_POOL_ROWS);
    this.ktvRows = loadFromStorage('ktv', INITIAL_KTV_ROWS);
    this.fnbRows = loadFromStorage('fnb', INITIAL_FNB_ROWS);
    this.billiardsRows = loadFromStorage('billiards', INITIAL_BILLIARDS_ROWS);
    this.tableTennisRows = loadFromStorage('tabletennis', INITIAL_TABLETENNIS_ROWS);
    this.parkingRows = loadFromStorage('parking', INITIAL_PARKING_ROWS);
    this.eventsRows = loadFromStorage('events', INITIAL_EVENTS_ROWS);
    this.genericRows = loadFromStorage('generic', []);
    this.cashConfirmations = loadFromStorage('cash_confirmations', INITIAL_CASH_CONFIRMATIONS);
    this.voidRequests = loadFromStorage('void_requests', INITIAL_VOID_REQUESTS);
    this.aiAuditLogs = loadFromStorage('ai_audit_logs', []);
    this.borrowRecords = loadFromStorage('borrow_records', []);
    this.depositSlipRecords = loadFromStorage('deposit_slip_records', []);
    this.calendarEvents = loadFromStorage('calendar_events', INITIAL_CALENDAR_EVENTS);
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    saveToStorage('users', this.users);
    saveToStorage('outlets', this.outlets);
    saveToStorage('services', this.services);
    saveToStorage('transactions', this.transactions);
    saveToStorage('installments', this.installments);
    saveToStorage('pickleball', this.pickleballRows);
    saveToStorage('hostel', this.hostelRows);
    saveToStorage('gym', this.gymRows);
    saveToStorage('pool', this.poolRows);
    saveToStorage('ktv', this.ktvRows);
    saveToStorage('fnb', this.fnbRows);
    saveToStorage('billiards', this.billiardsRows);
    saveToStorage('tabletennis', this.tableTennisRows);
    saveToStorage('parking', this.parkingRows);
    saveToStorage('events', this.eventsRows);
    saveToStorage('generic', this.genericRows);
    saveToStorage('cash_confirmations', this.cashConfirmations);
    saveToStorage('void_requests', this.voidRequests);
    saveToStorage('ai_audit_logs', this.aiAuditLogs);
    saveToStorage('borrow_records', this.borrowRecords);
    saveToStorage('deposit_slip_records', this.depositSlipRecords);
    saveToStorage('calendar_events', this.calendarEvents);

    this.listeners.forEach((l) => l());
  }

  // --- Users & Auth (Revision 004 Roles + Forgot Password + Delete User) ---
  private syncUsersFromStorage(): void {
    const latestUsers = loadFromStorage<User[]>('users', this.users);
    if (latestUsers && Array.isArray(latestUsers)) {
      this.users = latestUsers;
    }
  }

  public getUsers(): User[] {
    return [...this.users];
  }

  public findUserByEmail(email: string): User | null {
    this.syncUsersFromStorage();
    const normalized = email.trim().toLowerCase();
    if (!normalized) return null;
    return this.users.find((u) => u.email.trim().toLowerCase() === normalized) || null;
  }

  public authenticate(email: string, pass: string): { user: User | null; error?: string } {
    this.syncUsersFromStorage();
    const user = this.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!user) {
      return { user: null, error: 'User with this email not found.' };
    }
    if (user.password && user.password !== pass) {
      return { user: null, error: 'Invalid password. Please check your credentials.' };
    }
    return { user };
  }

  public verifyOverviewCredentials(email: string, pass: string): { user: User | null; error?: string } {
    const res = this.authenticate(email, pass);
    if (!res.user) return res;
    if (res.user.approvalStatus !== 'approved') {
      return { user: null, error: 'This staff account is not approved yet.' };
    }
    return { user: res.user };
  }

  public registerUser(
    name: string,
    email: string,
    pass: string,
    roleChoice: 'frontdesk' | 'reservations' | 'parking' | 'fnb' | 'accountant' | 'admin'
  ): User {
    this.syncUsersFromStorage();

    let role: User['role'] = 'frontdesk';
    let outletId: string | null = null;
    let outletName = 'Front-Desk (Merged Outlets)';

    if (roleChoice === 'admin') {
      role = 'admin';
      outletId = null;
      outletName = 'Cafe Lupe Super-Admin (All Outlets)';
    } else if (roleChoice === 'frontdesk') {
      role = 'frontdesk';
      outletId = null;
      outletName = 'Front-Desk (Merged Outlets)';
    } else if (roleChoice === 'reservations') {
      role = 'reservations';
      outletId = null;
      outletName = 'Reservations Desk';
    } else if (roleChoice === 'accountant') {
      role = 'accountant';
      outletId = null;
      outletName = 'Accounting';
    } else if (roleChoice === 'parking') {
      role = 'staff';
      outletId = 'out-parking';
      outletName = 'Parking Lot';
    } else if (roleChoice === 'fnb') {
      role = 'staff';
      outletId = 'out-fnb';
      outletName = 'Restaurant / Food & Beverage';
    }

    const newUser: User = {
      id: `usr-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: name.trim(),
      email: email.trim(),
      password: pass,
      role,
      outletId,
      outletName,
      approvalStatus: 'pending',
      createdAt: new Date().toISOString(),
    };
    this.users.unshift(newUser);
    this.notify();
    return newUser;
  }

  public updateUserApproval(userId: string, status: 'approved' | 'rejected'): void {
    this.syncUsersFromStorage();
    this.users = this.users.map((u) => (u.id === userId ? { ...u, approvalStatus: status } : u));
    this.notify();
  }

  public deleteUser(userId: string): { success: boolean; error?: string } {
    this.syncUsersFromStorage();
    const target = this.users.find((u) => u.id === userId);
    if (!target) return { success: false, error: 'Account not found.' };
    this.users = this.users.filter((u) => u.id !== userId);
    this.notify();
    return { success: true };
  }

  public updateUserPassword(email: string, newPassword: string): { success: boolean; error?: string } {
    this.syncUsersFromStorage();
    const normalized = email.trim().toLowerCase();
    const target = this.users.find((u) => u.email.trim().toLowerCase() === normalized);
    if (!target) return { success: false, error: "This email doesn't exist" };
    if (!newPassword || newPassword.length < 4) {
      return { success: false, error: 'Password must be at least 4 characters.' };
    }
    this.users = this.users.map((u) =>
      u.email.trim().toLowerCase() === normalized ? { ...u, password: newPassword } : u
    );
    this.notify();
    return { success: true };
  }

  // --- Outlets & Services ---
  public getOutlets(): Outlet[] {
    return [...this.outlets];
  }

  /**
   * Revision 004: Front-Desk absorbs Gym and separates Parking-Lot (standalone alongside F&B POS)
   */
  public getFrontDeskOutlets(): Outlet[] {
    return this.outlets.filter((o) => o.slug !== 'parking' && o.slug !== 'fnb');
  }

  public getOutletBySlug(slug: string): Outlet | undefined {
    return this.outlets.find((o) => o.slug === slug);
  }

  /**
   * Role-based & outlet-scoped write authorization (enforced at UI and store layers).
   * - Only Admin & Reservations can create/manage transactions across any bookable outlet.
   * - Front-Desk (top-level) is scoped strictly to merged Front-Desk outlets (incl. Gym, excl. Parking & F&B).
   * - Any user inside a specific outlet workspace (activeContextOutletSlug) is locked strictly to that outlet.
   * - Standalone Staff are locked strictly to their assigned outlet.
   * - Accountant has read-only access for outlet transactions & calendar bookings.
   */
  public verifyOutletWriteAccess(params: {
    actorId?: string;
    actorRole?: UserRole;
    actorOutletId?: string | null;
    targetOutletSlug: OutletSlug;
    activeContextOutletSlug?: OutletSlug | null;
  }): { allowed: boolean; error?: string } {
    this.syncUsersFromStorage();
    const actor = params.actorId ? this.users.find((u) => u.id === params.actorId) : undefined;
    const role = actor?.role ?? params.actorRole;
    const outletId = actor ? actor.outletId : params.actorOutletId;

    if (!role) {
      return { allowed: false, error: 'Access denied: A verified staff session is required.' };
    }

    if (role === 'accountant') {
      return {
        allowed: false,
        error: 'Access denied: Accountant accounts are read-only for outlet transactions and calendar bookings.',
      };
    }

    if (params.activeContextOutletSlug && params.targetOutletSlug !== params.activeContextOutletSlug) {
      const ctxOutlet = this.getOutletBySlug(params.activeContextOutletSlug);
      return {
        allowed: false,
        error: `Access denied: This workspace is locked to ${ctxOutlet?.name || params.activeContextOutletSlug} and cannot modify other outlets.`,
      };
    }

    if (role === 'admin' || role === 'reservations') {
      return { allowed: true };
    }

    if (role === 'frontdesk') {
      const isMergedFrontDeskOutlet = this.getFrontDeskOutlets().some(
        (o) => o.slug === params.targetOutletSlug
      );
      if (!isMergedFrontDeskOutlet) {
        return {
          allowed: false,
          error:
            'Access denied: Front-Desk can only create or manage transactions for merged Front-Desk outlets (excluding Parking Lot and F&B POS).',
        };
      }
      return { allowed: true };
    }

    // Standalone 'staff' role
    const assignedOutlet = outletId ? this.outlets.find((o) => o.id === outletId) : undefined;
    if (!assignedOutlet || assignedOutlet.slug !== params.targetOutletSlug) {
      return {
        allowed: false,
        error: `Access denied: Your account can only create or manage transactions for ${
          assignedOutlet?.name || 'your assigned outlet'
        }.`,
      };
    }

    return { allowed: true };
  }

  public getPermittedBookableOutlets(user: User, currentOutlet?: Outlet | null): Outlet[] {
    if (user.role === 'accountant') return [];

    if (currentOutlet) {
      if (currentOutlet.slug === 'fnb') return [];
      const check = this.verifyOutletWriteAccess({
        actorId: user.id,
        actorRole: user.role,
        actorOutletId: user.outletId,
        targetOutletSlug: currentOutlet.slug,
        activeContextOutletSlug: currentOutlet.slug,
      });
      return check.allowed && currentOutlet.isActive ? [currentOutlet] : [];
    }

    const bookablePool = this.outlets.filter(
      (o) => o.isActive && o.slug !== 'fnb' && (o.slug as string) !== 'reservations'
    );

    if (user.role === 'admin' || user.role === 'reservations') {
      return bookablePool;
    }

    if (user.role === 'frontdesk') {
      const mergedSlugs = new Set(this.getFrontDeskOutlets().map((o) => o.slug));
      return bookablePool.filter((o) => mergedSlugs.has(o.slug));
    }

    return bookablePool.filter((o) => o.id === user.outletId);
  }

  public canUserManageCalendarEvent(
    user: User,
    eventOutletSlug: OutletSlug,
    currentOutlet?: Outlet | null
  ): boolean {
    return this.verifyOutletWriteAccess({
      actorId: user.id,
      actorRole: user.role,
      actorOutletId: user.outletId,
      targetOutletSlug: eventOutletSlug,
      activeContextOutletSlug: currentOutlet?.slug ?? null,
    }).allowed;
  }

  public getServices(outletId?: string): ServicePreset[] {
    if (!outletId) return [...this.services];
    return this.services.filter((s) => s.outletId === outletId && s.isActive);
  }

  public addOutlet(name: string, description: string, category: Outlet['category'], template?: string): Outlet {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-') as OutletSlug;
    const newOutlet: Outlet = {
      id: `out-${Date.now()}`,
      slug,
      name,
      description,
      template: template || null,
      isActive: true,
      category,
    };
    this.outlets.push(newOutlet);
    this.notify();
    return newOutlet;
  }

  public addService(outletId: string, name: string, price: number, presetFields: Record<string, any> = {}): ServicePreset {
    const newService: ServicePreset = {
      id: `srv-${Date.now()}`,
      outletId,
      name,
      defaultPrice: price,
      presetFields,
      isActive: true,
    };
    this.services.push(newService);
    this.notify();
    return newService;
  }

  private resolveOutletSlug(outletName: string): OutletSlug {
    const found = this.outlets.find(
      (o) => o.name.toLowerCase() === (outletName || '').trim().toLowerCase()
    );
    return found?.slug || 'custom';
  }

  private getUnitNameFromTx(slug: OutletSlug, tx: MasterTransaction): string | null {
    if (slug === 'pickleball') {
      return this.pickleballRows.find((r) => r.pickleballID === tx.outletRefId)?.court || null;
    }
    if (slug === 'billiards') {
      return this.billiardsRows.find((r) => r.billiardsID === tx.outletRefId)?.place || null;
    }
    if (slug === 'tabletennis') {
      return this.tableTennisRows.find((r) => r.tabletennisID === tx.outletRefId)?.tableNo || null;
    }
    if (slug === 'ktv') {
      return this.ktvRows.find((r) => r.ktvID === tx.outletRefId)?.room || null;
    }
    if (slug === 'hostel') {
      return this.hostelRows.find((r) => r.hostelID === tx.outletRefId)?.roomType || null;
    }
    return null;
  }

  private inferUnitFromCalendarEvent(slug: OutletSlug, ev: CalendarEventRecord): string | null {
    const units = OUTLET_SPACE_UNITS[slug] || [];
    const haystack = `${ev.title} ${ev.notes || ''}`.toLowerCase();
    for (const unit of units) {
      if (haystack.includes(unit.toLowerCase())) return unit;
      if (slug === 'pickleball') {
        if (unit.startsWith('Al Fresco') && haystack.includes('al fresco')) return unit;
        if (unit.startsWith('Indoor') && haystack.includes('indoor')) return unit;
      }
      if (slug === 'ktv') {
        const roomNum = unit.replace('Room ', '').trim();
        if (
          haystack.includes(`room ${roomNum}`) ||
          haystack.includes(`ktv ${roomNum}`) ||
          haystack.includes(`suite ${roomNum}`) ||
          haystack.includes(`ktv${roomNum}`)
        ) {
          return unit;
        }
      }
    }
    return null;
  }

  private parseCalendarEventWindow(ev: CalendarEventRecord): { startMs: number; endMs: number } | null {
    const parseIsoOrManila = (raw: string, defaultTime: string): number => {
      if (!raw) return NaN;
      if (raw.includes('T')) {
        const hasTz = /[zZ]|[+-]\d{2}:\d{2}$/.test(raw);
        return new Date(hasTz ? raw : `${raw}+08:00`).getTime();
      }
      return parseDateTimeMs(raw.slice(0, 10), defaultTime, defaultTime);
    };
    const startMs = parseIsoOrManila(ev.start, ev.allDay ? '00:00' : '09:00');
    if (Number.isNaN(startMs)) return null;
    let endMs = ev.end ? parseIsoOrManila(ev.end, ev.allDay ? '23:59' : '10:00') : NaN;
    if (Number.isNaN(endMs) || endMs <= startMs) {
      endMs = startMs + (ev.allDay ? 24 * 60 * 60_000 : 60 * 60_000);
    }
    return { startMs, endMs };
  }

  // --- Space / Room / Table Occupancy Engine (Revision 004 + Rev 005 Time-Window Support) ---
  public getSpaceOccupancy(outletSlug?: OutletSlug): SpaceUnitStatus[] {
    const nowMs = Date.now();
    const targetOutlets = outletSlug
      ? SPACE_MANAGED_OUTLETS.filter((s) => s === outletSlug)
      : SPACE_MANAGED_OUTLETS;

    const results: SpaceUnitStatus[] = [];

    for (const slug of targetOutlets) {
      const units = OUTLET_SPACE_UNITS[slug] || [];
      const outletObj = this.getOutletBySlug(slug);
      const outletName = outletObj?.name || slug;

      const activeTxs = this.transactions.filter(
        (tx) => tx.outletSlug === slug && tx.transactionStatus !== 'void' && !tx.isBorrowEntry
      );

      for (const unitName of units) {
        let matchedTx: MasterTransaction | undefined;
        let endsAt: string | null = null;

        if (slug === 'hostel') {
          matchedTx = activeTxs.find((tx) => {
            const child = this.hostelRows.find((r) => r.hostelID === tx.outletRefId);
            if (!child || child.roomType !== unitName) return false;
            const startMs = parseDateTimeMs(child.checkIn, child.checkInTime || '14:00', '14:00');
            const endMs = parseDateTimeMs(child.checkOut, child.checkOutTime || '12:00', '12:00');
            if (Number.isNaN(startMs) || Number.isNaN(endMs)) return false;
            return nowMs >= startMs && nowMs < endMs;
          });
          if (matchedTx) {
            const child = this.hostelRows.find((r) => r.hostelID === matchedTx!.outletRefId);
            if (child) {
              endsAt = `${child.checkOut}T${child.checkOutTime || '12:00'}:00+08:00`;
            }
          }
        } else {
          matchedTx = activeTxs.find((tx) => {
            if (tx.timerStoppedAt || !tx.timerEndsAt) return false;
            const startMs = tx.timerStartedAt
              ? new Date(tx.timerStartedAt).getTime()
              : new Date(tx.transactionDateTime).getTime();
            const endMs = new Date(tx.timerEndsAt).getTime();
            if (Number.isNaN(endMs) || nowMs >= endMs || nowMs < startMs) return false;
            return this.getUnitNameFromTx(slug, tx) === unitName;
          });
          if (matchedTx) {
            endsAt = matchedTx.timerEndsAt || null;
          }
        }

        results.push({
          outletSlug: slug,
          outletName,
          unitName,
          status: matchedTx ? 'occupied' : 'available',
          occupiedBy: matchedTx?.customerName || null,
          transactionId: matchedTx?.transactionID || null,
          endsAt,
        });
      }
    }

    return results;
  }

  public getSpaceOccupancyForWindow(
    outletSlug: OutletSlug | undefined,
    windowStartMs: number,
    windowEndMs: number,
    excludeTransactionId?: string
  ): SpaceUnitStatus[] {
    const targetOutlets = outletSlug
      ? SPACE_MANAGED_OUTLETS.filter((s) => s === outletSlug)
      : SPACE_MANAGED_OUTLETS;

    const results: SpaceUnitStatus[] = [];

    for (const slug of targetOutlets) {
      const units = OUTLET_SPACE_UNITS[slug] || [];
      const outletObj = this.getOutletBySlug(slug);
      const outletName = outletObj?.name || slug;

      const activeTxs = this.transactions.filter(
        (tx) =>
          tx.outletSlug === slug &&
          tx.transactionStatus !== 'void' &&
          !tx.isBorrowEntry &&
          tx.transactionID !== excludeTransactionId
      );

      const activeEvents = this.calendarEvents.filter(
        (ev) =>
          ev.outletSlug === slug &&
          ev.status !== 'cancelled' &&
          (!excludeTransactionId || ev.linkedTransactionId !== excludeTransactionId)
      );

      for (const unitName of units) {
        let matchedTx: MasterTransaction | undefined;
        let matchedEvent: CalendarEventRecord | undefined;
        let endsAt: string | null = null;

        if (slug === 'hostel') {
          matchedTx = activeTxs.find((tx) => {
            const child = this.hostelRows.find((r) => r.hostelID === tx.outletRefId);
            if (!child || child.roomType !== unitName) return false;
            const startMs = parseDateTimeMs(child.checkIn, child.checkInTime || '14:00', '14:00');
            const endMs = parseDateTimeMs(child.checkOut, child.checkOutTime || '12:00', '12:00');
            if (Number.isNaN(startMs) || Number.isNaN(endMs)) return false;
            return intervalsOverlap(startMs, endMs, windowStartMs, windowEndMs);
          });
          if (matchedTx) {
            const child = this.hostelRows.find((r) => r.hostelID === matchedTx!.outletRefId);
            if (child) {
              endsAt = `${child.checkOut}T${child.checkOutTime || '12:00'}:00+08:00`;
            }
          }
        } else {
          matchedTx = activeTxs.find((tx) => {
            if (tx.timerStoppedAt) return false;
            if (this.getUnitNameFromTx(slug, tx) !== unitName) return false;
            const txStartMs = tx.timerStartedAt
              ? new Date(tx.timerStartedAt).getTime()
              : tx.scheduledAt
              ? new Date(tx.scheduledAt).getTime()
              : new Date(tx.transactionDateTime).getTime();
            const txEndMs = tx.timerEndsAt
              ? new Date(tx.timerEndsAt).getTime()
              : txStartMs + (tx.timerDurationMinutes || 60) * 60_000;
            if (Number.isNaN(txStartMs) || Number.isNaN(txEndMs)) return false;
            return intervalsOverlap(txStartMs, txEndMs, windowStartMs, windowEndMs);
          });
          if (matchedTx) {
            endsAt = matchedTx.timerEndsAt || null;
          }
        }

        if (!matchedTx) {
          matchedEvent = activeEvents.find((ev) => {
            if (ev.linkedTransactionId && activeTxs.some((t) => t.transactionID === ev.linkedTransactionId)) {
              return false;
            }
            const inferred = this.inferUnitFromCalendarEvent(slug, ev);
            if (inferred !== unitName) return false;
            const win = this.parseCalendarEventWindow(ev);
            if (!win) return false;
            return intervalsOverlap(win.startMs, win.endMs, windowStartMs, windowEndMs);
          });
          if (matchedEvent) {
            endsAt = matchedEvent.end || matchedEvent.start;
          }
        }

        results.push({
          outletSlug: slug,
          outletName,
          unitName,
          status: matchedTx || matchedEvent ? 'occupied' : 'available',
          occupiedBy: matchedTx?.customerName || matchedEvent?.customerName || null,
          transactionId: matchedTx?.transactionID || matchedEvent?.linkedTransactionId || null,
          endsAt,
        });
      }
    }

    return results;
  }

  public getAvailableUnits(outletSlug: OutletSlug): string[] {
    return this.getSpaceOccupancy(outletSlug)
      .filter((u) => u.status === 'available')
      .map((u) => u.unitName);
  }

  public getAvailableUnitsForWindow(
    outletSlug: OutletSlug,
    windowStartMs: number,
    windowEndMs: number,
    excludeTransactionId?: string
  ): string[] {
    return this.getSpaceOccupancyForWindow(outletSlug, windowStartMs, windowEndMs, excludeTransactionId)
      .filter((u) => u.status === 'available')
      .map((u) => u.unitName);
  }

  // --- Transactions (Master & Relational) ---
  public getTransactions(outletSlug?: OutletSlug): MasterTransaction[] {
    const sorted = [...this.transactions].sort(
      (a, b) => new Date(b.transactionDateTime).getTime() - new Date(a.transactionDateTime).getTime()
    );
    if (!outletSlug) return sorted;
    return sorted.filter((t) => t.outletSlug === outletSlug);
  }

  public getTransactionById(id: string): MasterTransaction | undefined {
    return this.transactions.find((t) => t.transactionID === id);
  }

  public getOutletChildData(table: string, childId: string): any {
    switch (table) {
      case 'pickleball_transactions':
        return this.pickleballRows.find((r) => r.pickleballID === childId);
      case 'hostel_transactions':
        return this.hostelRows.find((r) => r.hostelID === childId);
      case 'gym_transactions':
        return this.gymRows.find((r) => r.gymID === childId);
      case 'pool_transactions':
        return this.poolRows.find((r) => r.poolID === childId);
      case 'ktv_transactions':
        return this.ktvRows.find((r) => r.ktvID === childId);
      case 'fnb_transactions':
        return this.fnbRows.find((r) => r.fnbID === childId);
      case 'billiards_transactions':
        return this.billiardsRows.find((r) => r.billiardsID === childId);
      case 'tabletennis_transactions':
        return this.tableTennisRows.find((r) => r.tabletennisID === childId);
      case 'parking_transactions':
        return this.parkingRows.find((r) => r.parkingID === childId);
      case 'events_transactions':
        return this.eventsRows.find((r) => r.eventsID === childId);
      case 'borrow_records':
        return this.borrowRecords.find((r) => r.borrowID === childId);
      case 'generic_transactions':
        return this.genericRows.find((r) => r.genericID === childId);
      default:
        return null;
    }
  }

  public getInstallments(transactionId?: string): PaymentInstallment[] {
    if (!transactionId) return [...this.installments];
    return this.installments.filter((i) => i.transactionId === transactionId);
  }

  public getPendingInstallment(transactionId: string): PaymentInstallment | undefined {
    return this.installments.find(
      (i) => i.transactionId === transactionId && i.status === 'pending'
    );
  }

  /**
   * Create Master Transaction + dedicated child table record + initial installment (Revision 004 + Rev 005 Schedule Sync)
   */
  public createTransaction(params: {
    outletSlug: OutletSlug;
    outletName: string;
    outletService: string;
    customerName: string;
    employeeHandler: string;
    employeeId: string;
    cashReceivedBy?: string | null;
    transactionAmount: number;
    discountApplied?: boolean;
    paymentArrangement: PaymentArrangement;
    paymentChannel: PaymentChannel;
    downPaymentAmount?: number;
    deferCashSettlement?: boolean;
    hourlyRate?: number | null;
    timerDurationMinutes?: number | null;
    scheduledAt?: string | null;
    activeContextOutletSlug?: OutletSlug | null;
    childTableData: Record<string, any>;
  }): MasterTransaction {
    const accessCheck = this.verifyOutletWriteAccess({
      actorId: params.employeeId,
      targetOutletSlug: params.outletSlug,
      activeContextOutletSlug: params.activeContextOutletSlug ?? null,
    });
    if (!accessCheck.allowed) {
      throw new Error(accessCheck.error || 'Access denied for target outlet.');
    }

    const count = this.transactions.length + 1;
    const year = new Date().getFullYear();
    const transactionID = `TRX-${year}-${String(count).padStart(4, '0')}`;
    const discountApplied = Boolean(params.discountApplied);

    const { discount, totalAmount } =
      params.outletSlug === 'fnb'
        ? calculateFnbScPwdDiscount(
            params.transactionAmount,
            discountApplied,
            Number(params.childTableData?.totalPax || 1),
            Number(params.childTableData?.validIdCount || 0)
          )
        : calculateDiscountBreakdown(params.transactionAmount, discountApplied);

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const isPayLater = params.paymentArrangement === 'Pay Later';
    const isDeferredReservation = params.paymentArrangement === 'Reservation';
    const isDeferredSettlement = isPayLater || isDeferredReservation;
    const isDownPaymentFlow =
      params.paymentArrangement === 'Down Payment' &&
      totalAmount > 0 &&
      !isUpfrontTimedOutlet(params.outletSlug);
    const isEventsBooking = params.outletSlug === 'events' && totalAmount === 0;

    // Resolve Manila schedule timestamp (> submitNow + 5 mins = future reservation)
    let schedMs = params.scheduledAt ? new Date(params.scheduledAt).getTime() : NaN;
    if (Number.isNaN(schedMs) && params.outletSlug === 'hostel' && params.childTableData?.checkIn) {
      schedMs = parseDateTimeMs(
        params.childTableData.checkIn,
        params.childTableData.checkInTime || '14:00',
        '14:00'
      );
    } else if (
      Number.isNaN(schedMs) &&
      params.outletSlug === 'events' &&
      params.childTableData?.eventDate
    ) {
      schedMs = parseDateTimeMs(
        params.childTableData.eventDate,
        params.childTableData.specificTimeStart || params.childTableData.timeRangeStart || '10:00',
        '10:00'
      );
    }
    const isFutureReservation = !Number.isNaN(schedMs) && schedMs > nowMs + 5 * 60_000;
    const effectiveScheduledAt = !Number.isNaN(schedMs) ? new Date(schedMs).toISOString() : nowIso;

    const plannedDownAmount = isDownPaymentFlow
      ? round2(Math.min(totalAmount, Math.max(0, Number(params.downPaymentAmount) || 0)))
      : totalAmount;

    const isPaidNow =
      !isDeferredSettlement &&
      !isEventsBooking &&
      !isDownPaymentFlow &&
      (totalAmount === 0 || (params.paymentChannel === 'Cash' && !params.deferCashSettlement));

    const amountPaid = isPaidNow ? totalAmount : 0;
    const balanceDue = round2(Math.max(0, totalAmount - amountPaid));
    const initialStatus: TransactionStatus = isPaidNow ? 'paid' : 'pending';
    const paidAt = isPaidNow ? nowIso : null;
    const qrToken =
      params.paymentChannel === 'QRPh' && !isPaidNow && !isDeferredSettlement
        ? `QRPH-${year}-${params.outletSlug.toUpperCase()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`
        : null;

    // Timer setup for timed outlets (anchored to future scheduled start if >5 mins ahead)
    const isTimed = TIMED_OUTLET_SLUGS.includes(params.outletSlug);
    const timerMins = isTimed ? Math.max(1, Number(params.timerDurationMinutes) || 60) : null;
    const timerAnchorMs = isFutureReservation ? schedMs : nowMs;
    const timerStartedAt = timerMins ? new Date(timerAnchorMs).toISOString() : null;
    const timerEndsAt = timerMins ? new Date(timerAnchorMs + timerMins * 60_000).toISOString() : null;

    const childId = `cld-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    let childTable = `${params.outletSlug}_transactions`;

    switch (params.outletSlug) {
      case 'pickleball':
        childTable = 'pickleball_transactions';
        this.pickleballRows.unshift({
          pickleballID: childId,
          transactionId: transactionID,
          court: params.childTableData.court || 'Al Fresco (Ground Floor)',
          pax: Number(params.childTableData.pax) || 2,
          hours: Number(params.childTableData.hours) || 1,
          paddleRent: Number(params.childTableData.paddleRent) || 0,
          ballRent: Number(params.childTableData.ballRent) || 0,
        });
        break;

      case 'hostel':
        childTable = 'hostel_transactions';
        this.hostelRows.unshift({
          hostelID: childId,
          transactionId: transactionID,
          roomType: params.childTableData.roomType || '2 Single Bed',
          roomRatePerNight: Number(params.childTableData.roomRatePerNight) || 1680,
          bookingSource: params.childTableData.bookingSource || 'Walk-in',
          checkIn: params.childTableData.checkIn || new Date().toISOString().split('T')[0],
          checkInTime: params.childTableData.checkInTime || '14:00',
          checkOut: params.childTableData.checkOut || new Date(Date.now() + 86400000).toISOString().split('T')[0],
          checkOutTime: params.childTableData.checkOutTime || '12:00',
          numberOfNights: Number(params.childTableData.numberOfNights) || 1,
          amenities: params.childTableData.amenities || 'Swimming pool',
          vatIncluded: true,
        });
        break;

      case 'gym':
        childTable = 'gym_transactions';
        this.gymRows.unshift({
          gymID: childId,
          transactionId: transactionID,
          age: Number(params.childTableData.age) || 24,
          membershipStart: params.childTableData.membershipStart || new Date().toISOString().split('T')[0],
          serviceCategory: params.childTableData.serviceCategory || 'Per-Session Training',
          membershipType: params.childTableData.membershipType || 'Member',
          plan: params.childTableData.plan || 'Boxing Session',
          clientStatus: params.childTableData.clientStatus || 'Member',
          trainerProgram: params.childTableData.trainerProgram || 'Boxing',
          inclusions: params.childTableData.inclusions || [],
        });
        break;

      case 'pool':
        childTable = 'pool_transactions';
        this.poolRows.unshift({
          poolID: childId,
          transactionId: transactionID,
          guestType: params.childTableData.guestType || 'Walk-in',
          adults: Number(params.childTableData.adults) || 0,
          children: Number(params.childTableData.children) || 0,
          isHostelGuest: params.childTableData.guestType === 'Hotel Guest',
          visitDay: params.childTableData.visitDay || 'Weekday',
        });
        break;

      case 'ktv':
        childTable = 'ktv_transactions';
        this.ktvRows.unshift({
          ktvID: childId,
          transactionId: transactionID,
          room: params.childTableData.room || 'Room 1',
          packageType: params.childTableData.packageType || 'Custom Hourly',
          packageConsumable: Number(params.childTableData.packageConsumable) || 0,
          pax: Number(params.childTableData.pax) || 6,
          hours: Number(params.childTableData.hours) || 1,
          hourlyRate: Number(params.childTableData.hourlyRate) || 1000,
          package: params.childTableData.package || 'Custom Hourly (₱1,000/hr)',
        });
        break;

      case 'fnb':
        childTable = 'fnb_transactions';
        this.fnbRows.unshift({
          fnbID: childId,
          transactionId: transactionID,
          auditedTo: params.childTableData.auditedTo || 'Walk-in Client',
          orderItems: params.childTableData.orderItems || [],
          receiptPrintedAt: params.childTableData.receiptPrintedAt || new Date().toISOString(),
          tableOrRoomNo: params.childTableData.tableOrRoomNo || 'Table 1',
          totalPax: Number(params.childTableData.totalPax || 1),
          validIdCount: Number(params.childTableData.validIdCount || 0),
        });
        break;

      case 'billiards':
        childTable = 'billiards_transactions';
        this.billiardsRows.unshift({
          billiardsID: childId,
          transactionId: transactionID,
          place: params.childTableData.place || 'Without Aircon (₱200/hr)',
          hourlyRate: Number(params.childTableData.hourlyRate) || 200,
          hours: Number(params.childTableData.hours) || 1,
        });
        break;

      case 'tabletennis':
        childTable = 'tabletennis_transactions';
        this.tableTennisRows.unshift({
          tabletennisID: childId,
          transactionId: transactionID,
          tableNo: params.childTableData.tableNo || 'Table 1',
          hourlyRate: 250,
          hours: Number(params.childTableData.hours) || 1,
        });
        break;

      case 'parking':
        childTable = 'parking_transactions';
        this.parkingRows.unshift({
          parkingID: childId,
          transactionId: transactionID,
          plateNumber: (params.childTableData.plateNumber || 'ABC-0000').toUpperCase(),
          vehicleType: params.childTableData.vehicleType || 'Car',
          customVehicleName: params.childTableData.customVehicleName || undefined,
          wheelCount: Number(params.childTableData.wheelCount) === 2 ? 2 : 4,
          parkingType: params.childTableData.parkingType || 'Day',
          isCheckedInGuest: Boolean(params.childTableData.isCheckedInGuest),
        });
        break;

      case 'events': {
        childTable = 'events_transactions';
        const eventRow: EventsTransaction = {
          eventsID: childId,
          transactionId: transactionID,
          contactPerson: params.childTableData.contactPerson || params.customerName,
          pax: Number(params.childTableData.pax) || 1,
          mobileNumber: params.childTableData.mobileNumber || '',
          emailAddress: params.childTableData.emailAddress || '',
          eventTitle: params.childTableData.eventTitle || params.outletService,
          timeRangeStart: params.childTableData.timeRangeStart || '18:00',
          timeRangeEnd: params.childTableData.timeRangeEnd || '22:00',
          specificTimeStart: params.childTableData.specificTimeStart || '18:00',
          eventDate: params.childTableData.eventDate || new Date().toISOString().split('T')[0],
          venue: params.childTableData.venue || 'Dine-in Area',
          category: params.childTableData.category || 'Private Function',
          fnbItems: Array.isArray(params.childTableData.fnbItems) ? params.childTableData.fnbItems : [],
          fnbItemsRaw: params.childTableData.fnbItemsRaw || '',
        };
        this.eventsRows.unshift(eventRow);

        // Auto-sync Event booking onto CentralizedCalendar
        this.calendarEvents.unshift({
          calendarID: `cal-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          outletSlug: 'events',
          outletName: params.outletName,
          title: `${eventRow.venue}: ${eventRow.eventTitle}`,
          customerName: eventRow.contactPerson,
          category: 'Function',
          start: `${eventRow.eventDate}T${eventRow.specificTimeStart || eventRow.timeRangeStart || '10:00'}:00`,
          end: `${eventRow.eventDate}T${eventRow.timeRangeEnd || '22:00'}:00`,
          allDay: false,
          notes: `Pax: ${eventRow.pax} | Category: ${eventRow.category} | F&B: ${eventRow.fnbItems.join(', ') || 'None'}`,
          status: 'scheduled',
          linkedTransactionId: transactionID,
          createdBy: params.employeeHandler,
          createdAt: nowIso,
        });
        break;
      }

      default:
        childTable = 'generic_transactions';
        this.genericRows.unshift({
          genericID: childId,
          transactionId: transactionID,
          notes: params.childTableData.notes || '',
          customDetails: params.childTableData,
        });
        break;
    }

    // Immutable cash receiver locked to authenticated logged-in user's full name
    const actorUser = this.users.find((u) => u.id === params.employeeId);
    const immutableHandlerName = actorUser?.name || params.employeeHandler;
    const resolvedReceiver =
      params.paymentChannel === 'Cash' && !isDeferredSettlement && !isEventsBooking
        ? immutableHandlerName
        : null;

    const newTx: MasterTransaction = {
      transactionID,
      outletName: params.outletName,
      outletSlug: params.outletSlug,
      outletService: params.outletService,
      customerName: params.customerName,
      employeeHandler: immutableHandlerName,
      employeeId: params.employeeId,
      cashReceivedBy: resolvedReceiver,
      transactionAmount: round2(params.transactionAmount),
      discountApplied,
      discount,
      totalAmount,
      amountPaid,
      balanceDue,
      transactionStatus: initialStatus,
      transactionDateTime: nowIso,
      scheduledAt: effectiveScheduledAt,
      isReservation: isFutureReservation || isEventsBooking || isDeferredReservation,
      paymentArrangement: params.paymentArrangement,
      paymentChannel: params.paymentChannel,
      initialPaymentMode: params.paymentChannel,
      balancePaymentMode: null,
      outletRefTable: childTable,
      outletRefId: childId,
      qrToken,
      paidAt,
      hourlyRate: params.hourlyRate ?? null,
      timerDurationMinutes: timerMins,
      timerStartedAt,
      timerEndsAt,
      timerStoppedAt: null,
      timerAcknowledged: false,
      version: 1,
    };

    this.transactions.unshift(newTx);

    // Auto-create linked CalendarEventRecord for future or deferred Reservation bookings (events already inserted above)
    if ((isFutureReservation || isDeferredReservation) && params.outletSlug !== 'events') {
      let calStart = effectiveScheduledAt;
      let calEnd: string | null = timerEndsAt
        ? timerEndsAt
        : new Date((schedMs || nowMs) + 60 * 60_000).toISOString();
      if (params.outletSlug === 'hostel' && params.childTableData?.checkIn) {
        calStart = manilaDateTimeToIso(
          params.childTableData.checkIn,
          params.childTableData.checkInTime || '14:00'
        );
        calEnd = manilaDateTimeToIso(
          params.childTableData.checkOut || params.childTableData.checkIn,
          params.childTableData.checkOutTime || '12:00'
        );
      }
      this.calendarEvents.unshift({
        calendarID: `cal-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        outletSlug: params.outletSlug,
        outletName: params.outletName,
        title: params.outletService,
        customerName: newTx.customerName,
        category: 'Reservation',
        start: calStart,
        end: calEnd,
        allDay: false,
        notes: isDeferredReservation
          ? `Reservation · Full Amount Due Later · ${transactionID}`
          : `${params.paymentArrangement} · ${params.paymentChannel} · ${transactionID}`,
        status: 'scheduled',
        linkedTransactionId: transactionID,
        createdBy: immutableHandlerName,
        createdAt: nowIso,
      });
    }

    const initialInstallmentId = `inst-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    if (totalAmount > 0 && !isDeferredSettlement) {
      this.installments.unshift({
        installmentID: initialInstallmentId,
        transactionId: transactionID,
        phase: 'initial',
        paymentChannel: params.paymentChannel,
        amount: isDownPaymentFlow ? plannedDownAmount : totalAmount,
        status: isPaidNow ? 'confirmed' : 'pending',
        cashReceivedBy: resolvedReceiver,
        qrToken,
        paidAt: isPaidNow ? nowIso : null,
        createdAt: nowIso,
      });
    }

    if (params.paymentChannel === 'Cash' && isPaidNow && amountPaid > 0) {
      this.cashConfirmations.unshift({
        id: `csh-${Date.now()}`,
        transactionId: transactionID,
        installmentId: initialInstallmentId,
        outletSlug: params.outletSlug,
        outletName: params.outletName,
        customerName: params.customerName,
        amount: amountPaid,
        cashReceivedBy: newTx.cashReceivedBy,
        status: 'pending_audit',
        createdAt: nowIso,
      });
    }

    this.notify();
    return newTx;
  }

  /**
   * Confirm Initial Down Payment OR Deferred Upfront Cash Payment (Revision 002 / 004)
   */
  public confirmInitialDownPayment(
    transactionId: string,
    cashReceivedBy?: string,
    actorId?: string
  ): { success: boolean; transaction?: MasterTransaction; settledAmount: number } {
    const tx = this.getTransactionById(transactionId);
    if (!tx) return { success: false, settledAmount: 0 };

    const pendingInit = this.installments.find(
      (i) => i.transactionId === transactionId && i.phase === 'initial' && i.status === 'pending'
    );
    if (!pendingInit) return { success: false, settledAmount: 0 };

    const nowIso = new Date().toISOString();
    this.syncUsersFromStorage();
    const actorUser = actorId ? this.users.find((u) => u.id === actorId) : undefined;
    const receiver =
      pendingInit.paymentChannel === 'Cash'
        ? actorUser?.name || cashReceivedBy?.trim() || pendingInit.cashReceivedBy || tx.cashReceivedBy || tx.employeeHandler
        : tx.cashReceivedBy;

    this.installments = this.installments.map((inst) =>
      inst.installmentID === pendingInit.installmentID
        ? { ...inst, status: 'confirmed', cashReceivedBy: receiver, paidAt: nowIso }
        : inst
    );

    const newPaid = round2(Math.min(tx.totalAmount, tx.amountPaid + pendingInit.amount));
    const newBalance = round2(Math.max(0, tx.totalAmount - newPaid));
    const isNowFullyPaid = newBalance <= 0;

    const updated: MasterTransaction = {
      ...tx,
      initialPaymentMode: pendingInit.paymentChannel,
      paymentChannel: pendingInit.paymentChannel,
      cashReceivedBy: receiver || tx.cashReceivedBy,
      amountPaid: newPaid,
      balanceDue: newBalance,
      transactionStatus: isNowFullyPaid ? 'paid' : 'pending',
      paidAt: isNowFullyPaid ? nowIso : null,
      version: tx.version + 1,
    };

    this.transactions = this.transactions.map((t) =>
      t.transactionID === transactionId ? updated : t
    );

    if (pendingInit.paymentChannel === 'Cash' && pendingInit.amount > 0) {
      this.cashConfirmations.unshift({
        id: `csh-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
        transactionId: tx.transactionID,
        installmentId: pendingInit.installmentID,
        outletSlug: tx.outletSlug,
        outletName: tx.outletName,
        customerName: tx.customerName,
        amount: pendingInit.amount,
        cashReceivedBy: receiver || tx.employeeHandler,
        status: 'pending_audit',
        createdAt: nowIso,
      });
    }

    this.notify();
    return { success: true, transaction: updated, settledAmount: pendingInit.amount };
  }

  /**
   * Instant void when initial Cash or QRPh payment is cancelled (Revision 002 & Upfront Locks in Rev 004)
   */
  public voidCancelledInitialPayment(transactionId: string): void {
    const tx = this.getTransactionById(transactionId);
    if (!tx || tx.transactionStatus === 'paid') return;

    this.installments = this.installments.map((inst) =>
      inst.transactionId === transactionId && inst.status === 'pending'
        ? { ...inst, status: 'voided' }
        : inst
    );

    const nowIso = new Date().toISOString();
    this.transactions = this.transactions.map((t) =>
      t.transactionID === transactionId
        ? {
            ...t,
            transactionStatus: 'void',
            amountPaid: 0,
            balanceDue: 0,
            timerStoppedAt: t.timerStartedAt ? nowIso : t.timerStoppedAt,
            timerEndsAt: null,
            timerAcknowledged: true,
            version: t.version + 1,
          }
        : t
    );

    // Sync calendar removal if linked
    this.calendarEvents = this.calendarEvents.map((ev) =>
      ev.linkedTransactionId === transactionId ? { ...ev, status: 'cancelled' } : ev
    );

    this.notify();
  }

  /**
   * Pay remaining balance via Cash or QRPh (Revision 002 + Pay Later in Rev 004)
   */
  public payBalance(
    transactionId: string,
    channel: PaymentChannel,
    cashReceivedBy?: string,
    actorId?: string
  ): { success: boolean; transaction?: MasterTransaction; installment?: PaymentInstallment } {
    const tx = this.getTransactionById(transactionId);
    if (!tx) return { success: false };

    const nowIso = new Date().toISOString();
    const year = new Date().getFullYear();

    const pendingInit = this.installments.find(
      (i) => i.transactionId === transactionId && i.phase === 'initial' && i.status === 'pending'
    );
    const isUnconfirmedInitialDown =
      Boolean(pendingInit) && tx.paymentArrangement === 'Down Payment' && tx.amountPaid === 0;

    const targetPhase: 'initial' | 'balance' = pendingInit ? pendingInit.phase : 'balance';
    const targetAmount = isUnconfirmedInitialDown
      ? pendingInit!.amount
      : tx.balanceDue > 0
      ? tx.balanceDue
      : tx.totalAmount;

    if (channel === 'Cash') {
      this.syncUsersFromStorage();
      const actorUser = actorId ? this.users.find((u) => u.id === actorId) : undefined;
      const receiver = actorUser?.name || cashReceivedBy?.trim() || tx.cashReceivedBy || tx.employeeHandler;

      if (isUnconfirmedInitialDown && pendingInit) {
        this.installments = this.installments.map((i) =>
          i.installmentID === pendingInit.installmentID
            ? { ...i, paymentChannel: 'Cash', cashReceivedBy: receiver }
            : i
        );
        const res = this.confirmInitialDownPayment(transactionId, receiver, actorId);
        return { success: res.success, transaction: res.transaction };
      }

      let targetInstId = pendingInit?.installmentID;
      if (pendingInit) {
        this.installments = this.installments.map((i) =>
          i.installmentID === pendingInit.installmentID
            ? {
                ...i,
                paymentChannel: 'Cash',
                amount: targetAmount,
                status: 'confirmed',
                cashReceivedBy: receiver,
                paidAt: nowIso,
              }
            : i
        );
      } else {
        targetInstId = `inst-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
        this.installments.unshift({
          installmentID: targetInstId,
          transactionId: tx.transactionID,
          phase: 'balance',
          paymentChannel: 'Cash',
          amount: targetAmount,
          status: 'confirmed',
          cashReceivedBy: receiver,
          paidAt: nowIso,
          createdAt: nowIso,
        });
      }

      const updated: MasterTransaction = {
        ...tx,
        paymentChannel: 'Cash',
        initialPaymentMode: tx.initialPaymentMode || tx.paymentChannel,
        balancePaymentMode: targetPhase === 'balance' ? 'Cash' : tx.balancePaymentMode || null,
        cashReceivedBy: receiver,
        amountPaid: tx.totalAmount,
        balanceDue: 0,
        transactionStatus: 'paid',
        paidAt: nowIso,
        version: tx.version + 1,
      };
      this.transactions = this.transactions.map((t) =>
        t.transactionID === transactionId ? updated : t
      );

      if (targetAmount > 0) {
        this.cashConfirmations.unshift({
          id: `csh-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
          transactionId: tx.transactionID,
          installmentId: targetInstId,
          outletSlug: tx.outletSlug,
          outletName: tx.outletName,
          customerName: tx.customerName,
          amount: targetAmount,
          cashReceivedBy: receiver,
          status: 'pending_audit',
          createdAt: nowIso,
        });
      }

      this.notify();
      return { success: true, transaction: updated };
    }

    const nextQrToken =
      tx.qrToken ||
      `QRPH-${year}-${tx.outletSlug.toUpperCase()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

    const existingPendingBal = this.installments.find(
      (i) => i.transactionId === transactionId && i.status === 'pending'
    );

    let activeInstallment: PaymentInstallment;
    if (existingPendingBal) {
      activeInstallment = {
        ...existingPendingBal,
        paymentChannel: 'QRPh',
        amount: targetAmount,
        qrToken: nextQrToken,
      };
      this.installments = this.installments.map((i) =>
        i.installmentID === existingPendingBal.installmentID ? activeInstallment : i
      );
    } else {
      activeInstallment = {
        installmentID: `inst-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        transactionId: tx.transactionID,
        phase: targetPhase,
        paymentChannel: 'QRPh',
        amount: targetAmount,
        status: 'pending',
        qrToken: nextQrToken,
        createdAt: nowIso,
      };
      this.installments.unshift(activeInstallment);
    }

    const updated: MasterTransaction = {
      ...tx,
      paymentChannel: 'QRPh',
      initialPaymentMode: tx.initialPaymentMode || tx.paymentChannel,
      qrToken: nextQrToken,
      version: tx.version + 1,
    };
    this.transactions = this.transactions.map((t) =>
      t.transactionID === transactionId ? updated : t
    );
    this.notify();
    return { success: true, transaction: updated, installment: activeInstallment };
  }

  /**
   * Extend Timed Session & Recalculate Payable Balance (Revision 001)
   */
  public extendTimedTransaction(
    transactionId: string,
    additionalHours: number
  ): { success: boolean; transaction?: MasterTransaction; error?: string } {
    const tx = this.getTransactionById(transactionId);
    if (!tx) return { success: false, error: 'Transaction not found.' };
    if (additionalHours <= 0) return { success: false, error: 'Extension hours must be greater than zero.' };

    const rate = tx.hourlyRate || 0;
    const addedSelling = round2(rate * additionalHours);
    const newSelling = round2(tx.transactionAmount + addedSelling);
    const { discount, totalAmount } = calculateDiscountBreakdown(newSelling, tx.discountApplied);
    const newBalance = round2(Math.max(0, totalAmount - tx.amountPaid));
    const addedMins = Math.round(additionalHours * 60);

    const currentEndsMs = tx.timerEndsAt ? new Date(tx.timerEndsAt).getTime() : Date.now();
    const baseMs = Math.max(Date.now(), currentEndsMs);
    const nextEndsAt = new Date(baseMs + addedMins * 60_000).toISOString();

    const updated: MasterTransaction = {
      ...tx,
      transactionAmount: newSelling,
      discount,
      totalAmount,
      balanceDue: newBalance,
      transactionStatus: newBalance > 0 ? 'pending' : tx.transactionStatus,
      timerDurationMinutes: (tx.timerDurationMinutes || 0) + addedMins,
      timerStartedAt: tx.timerStartedAt || new Date().toISOString(),
      timerEndsAt: nextEndsAt,
      timerStoppedAt: null,
      timerAcknowledged: false,
      version: tx.version + 1,
    };

    switch (tx.outletRefTable) {
      case 'billiards_transactions':
        this.billiardsRows = this.billiardsRows.map((r) =>
          r.billiardsID === tx.outletRefId ? { ...r, hours: r.hours + additionalHours } : r
        );
        break;
      case 'pickleball_transactions':
        this.pickleballRows = this.pickleballRows.map((r) =>
          r.pickleballID === tx.outletRefId ? { ...r, hours: r.hours + additionalHours } : r
        );
        break;
      case 'tabletennis_transactions':
        this.tableTennisRows = this.tableTennisRows.map((r) =>
          r.tabletennisID === tx.outletRefId ? { ...r, hours: r.hours + additionalHours } : r
        );
        break;
      case 'ktv_transactions':
        this.ktvRows = this.ktvRows.map((r) =>
          r.ktvID === tx.outletRefId ? { ...r, hours: r.hours + additionalHours } : r
        );
        break;
    }

    this.transactions = this.transactions.map((t) =>
      t.transactionID === transactionId ? updated : t
    );
    this.notify();
    return { success: true, transaction: updated };
  }

  public acknowledgeTimer(transactionId: string): void {
    this.transactions = this.transactions.map((t) =>
      t.transactionID === transactionId ? { ...t, timerAcknowledged: true } : t
    );
    this.notify();
  }

  public stopTimer(transactionId: string): void {
    const nowIso = new Date().toISOString();
    this.transactions = this.transactions.map((t) =>
      t.transactionID === transactionId
        ? {
            ...t,
            timerStoppedAt: nowIso,
            timerEndsAt: nowIso,
            timerAcknowledged: true,
            version: t.version + 1,
          }
        : t
    );
    this.notify();
  }

  /**
   * QrPh Prototype Validation (NFR2 + Revision 002 Two-Step Down Payment Fix)
   */
  public validateQrPayment(transactionId: string): { success: boolean; message: string } {
    const tx = this.getTransactionById(transactionId);
    if (!tx) return { success: false, message: 'Transaction not found.' };

    const pendingInst = this.getPendingInstallment(transactionId);

    if (
      pendingInst &&
      pendingInst.phase === 'initial' &&
      tx.paymentArrangement === 'Down Payment' &&
      tx.amountPaid === 0
    ) {
      const res = this.confirmInitialDownPayment(transactionId);
      const remaining = res.transaction?.balanceDue ?? 0;
      return {
        success: true,
        message: `Initial QR Ph down payment of ₱${res.settledAmount.toLocaleString('en-PH', {
          minimumFractionDigits: 2,
        })} verified! Remaining balance: ₱${remaining.toLocaleString('en-PH', {
          minimumFractionDigits: 2,
        })}.`,
      };
    }

    const settledAmount = pendingInst
      ? pendingInst.amount
      : tx.balanceDue > 0
      ? tx.balanceDue
      : tx.totalAmount;
    const nowIso = new Date().toISOString();

    if (pendingInst) {
      this.installments = this.installments.map((i) =>
        i.installmentID === pendingInst.installmentID
          ? { ...i, status: 'confirmed', paidAt: nowIso }
          : i
      );
    } else if (settledAmount > 0) {
      this.installments.unshift({
        installmentID: `inst-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        transactionId,
        phase: tx.paymentArrangement === 'Down Payment' ? 'balance' : 'initial',
        paymentChannel: 'QRPh',
        amount: settledAmount,
        status: 'confirmed',
        qrToken: tx.qrToken,
        paidAt: nowIso,
        createdAt: nowIso,
      });
    }

    this.transactions = this.transactions.map((t) =>
      t.transactionID === transactionId
        ? {
            ...t,
            paymentChannel: 'QRPh',
            balancePaymentMode:
              t.paymentArrangement === 'Down Payment' && t.amountPaid > 0
                ? 'QRPh'
                : t.balancePaymentMode || null,
            amountPaid: t.totalAmount,
            balanceDue: 0,
            transactionStatus: 'paid',
            paidAt: nowIso,
            version: t.version + 1,
          }
        : t
    );
    this.notify();
    return {
      success: true,
      message: `QR Ph payment of ₱${settledAmount.toLocaleString('en-PH', { minimumFractionDigits: 2 })} verified successfully!`,
    };
  }

  // --- Workflows: Cash Confirmation & cash_on_hand Lifecycle (FR83 + Revision 005) ---
  public getCashConfirmations(): CashConfirmation[] {
    return [...this.cashConfirmations];
  }

  public approveCashConfirmation(id: string, adminName: string): void {
    this.cashConfirmations = this.cashConfirmations.map((c) =>
      c.id === id && c.status === 'pending_audit'
        ? { ...c, status: 'confirmed', approvedBy: adminName, approvedAt: new Date().toISOString() }
        : c
    );
    this.notify();
  }

  public depositCashConfirmation(
    id: string,
    actorName: string
  ): { success: boolean; error?: string } {
    const target = this.cashConfirmations.find((c) => c.id === id);
    if (!target) return { success: false, error: 'Cash confirmation record not found.' };
    if (target.status === 'deposited') {
      return { success: false, error: 'This cash entry has already been deposited.' };
    }
    if (target.status !== 'confirmed') {
      return { success: false, error: 'Only confirmed cash entries can be marked as Deposited.' };
    }

    this.cashConfirmations = this.cashConfirmations.map((c) =>
      c.id === id
        ? {
            ...c,
            status: 'deposited',
            depositedBy: actorName,
            depositedAt: new Date().toISOString(),
          }
        : c
    );
    this.notify();
    return { success: true };
  }

  public getCashOnHand(outletSlug?: OutletSlug | 'all'): number {
    const confirmedSum = this.cashConfirmations
      .filter((c) => {
        if (c.status !== 'confirmed') return false;
        if (!outletSlug || outletSlug === 'all') return true;
        const resolvedSlug = c.outletSlug || this.resolveOutletSlug(c.outletName);
        return resolvedSlug === outletSlug;
      })
      .reduce((acc, c) => acc + c.amount, 0);

    const activeBorrowed = this.getActiveBorrowedTotal(outletSlug);
    return round2(Math.max(0, confirmedSum - activeBorrowed));
  }

  public getPerOutletCashOnHandBreakdown(): OutletCashOnHandSummary[] {
    return this.outlets.map((outlet) => {
      const confirmedItems = this.cashConfirmations.filter((c) => {
        if (c.status !== 'confirmed') return false;
        const resolvedSlug = c.outletSlug || this.resolveOutletSlug(c.outletName);
        return resolvedSlug === outlet.slug;
      });
      const confirmedGross = round2(confirmedItems.reduce((acc, c) => acc + c.amount, 0));
      const activeBorrowed = this.getActiveBorrowedTotal(outlet.slug);
      return {
        outlet,
        confirmedGross,
        activeBorrowed,
        cashOnHand: round2(Math.max(0, confirmedGross - activeBorrowed)),
        confirmedCount: confirmedItems.length,
      };
    });
  }

  // --- Workflows: Void Requests (Revision 004: Paid transactions CANNOT be voided) ---
  public getVoidRequests(): VoidRequest[] {
    return [...this.voidRequests];
  }

  public createVoidRequest(
    transactionId: string,
    requestedBy: string,
    requestedByName: string,
    role: string,
    reason: string,
    note?: string
  ): { success: boolean; request?: VoidRequest; error?: string } {
    const tx = this.getTransactionById(transactionId);
    if (!tx) return { success: false, error: 'Transaction not found.' };
    if (tx.transactionStatus === 'paid') {
      return { success: false, error: 'Paid transactions are immutable and cannot be voided.' };
    }
    if (tx.transactionStatus === 'void') {
      return { success: false, error: 'Transaction is already voided.' };
    }

    const newReq: VoidRequest = {
      id: `void-${Date.now()}`,
      transactionId,
      requestedBy,
      requestedByName,
      requestedByRole: role,
      outletName: tx.outletName,
      amount: tx.totalAmount,
      reason,
      note,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    this.voidRequests.unshift(newReq);
    this.notify();
    return { success: true, request: newReq };
  }

  public decideVoidRequest(
    id: string,
    decision: 'approved' | 'rejected',
    approverName: string
  ): { success: boolean; error?: string } {
    const req = this.voidRequests.find((r) => r.id === id);
    if (!req) return { success: false, error: 'Void request not found.' };

    const tx = this.getTransactionById(req.transactionId);
    if (decision === 'approved' && tx?.transactionStatus === 'paid') {
      return { success: false, error: 'Paid transactions cannot be voided under Revision 004 immutability.' };
    }

    this.voidRequests = this.voidRequests.map((r) =>
      r.id === id ? { ...r, status: decision, decidedBy: approverName, decidedAt: new Date().toISOString() } : r
    );

    if (decision === 'approved') {
      const nowIso = new Date().toISOString();
      this.transactions = this.transactions.map((t) =>
        t.transactionID === req.transactionId && t.transactionStatus !== 'paid'
          ? {
              ...t,
              transactionStatus: 'void',
              timerStoppedAt: t.timerStartedAt ? nowIso : t.timerStoppedAt,
              timerEndsAt: null,
              timerAcknowledged: true,
              version: t.version + 1,
            }
          : t
      );
      this.calendarEvents = this.calendarEvents.map((ev) =>
        ev.linkedTransactionId === req.transactionId ? { ...ev, status: 'cancelled' } : ev
      );
    }
    this.notify();
    return { success: true };
  }

  public voidPendingTransaction(
    transactionId: string,
    _actorName: string
  ): { success: boolean; error?: string } {
    const tx = this.getTransactionById(transactionId);
    if (!tx) return { success: false, error: 'Transaction not found.' };
    if (tx.transactionStatus === 'paid') {
      return { success: false, error: 'Paid transactions are immutable and cannot be voided.' };
    }
    if (tx.transactionStatus === 'void') {
      return { success: false, error: 'Transaction is already void.' };
    }

    const nowIso = new Date().toISOString();
    this.transactions = this.transactions.map((t) =>
      t.transactionID === transactionId
        ? {
            ...t,
            transactionStatus: 'void',
            timerStoppedAt: t.timerStartedAt ? nowIso : t.timerStoppedAt,
            timerEndsAt: null,
            timerAcknowledged: true,
            version: t.version + 1,
          }
        : t
    );
    this.calendarEvents = this.calendarEvents.map((ev) =>
      ev.linkedTransactionId === transactionId ? { ...ev, status: 'cancelled' } : ev
    );
    this.notify();
    return { success: true };
  }

  // --- Accountant Money Borrowing & Reimbursement (Revision 004) ---
  public getBorrowRecords(): BorrowRecord[] {
    return [...this.borrowRecords];
  }

  public getActiveBorrowedTotal(outletSlug?: OutletSlug | 'all', targetDate?: string): number {
    return round2(
      this.borrowRecords
        .filter((b) => {
          if (b.status !== 'active') return false;
          if (outletSlug && outletSlug !== 'all' && b.outletSlug !== outletSlug) return false;
          if (targetDate && b.borrowedAt.slice(0, 10) !== targetDate) return false;
          return true;
        })
        .reduce((acc, b) => acc + b.amount, 0)
    );
  }

  public borrowFromOutlet(params: {
    outletSlug: OutletSlug;
    amount: number;
    note: string;
    borrowedBy: string;
    borrowedById: string;
  }): { success: boolean; borrowRecord?: BorrowRecord; transaction?: MasterTransaction; error?: string } {
    const cleanAmount = round2(Number(params.amount) || 0);
    if (cleanAmount <= 0) {
      return { success: false, error: 'Borrow amount must be greater than zero.' };
    }
    if (!params.note.trim()) {
      return { success: false, error: 'Please provide a reason/note for borrowing.' };
    }
    const outlet = this.getOutletBySlug(params.outletSlug);
    if (!outlet) {
      return { success: false, error: 'Selected outlet not found.' };
    }

    const outletCashAvailable = this.getCashOnHand(params.outletSlug);
    if (cleanAmount > outletCashAvailable) {
      return {
        success: false,
        error: `Insufficient cash_on_hand in ${outlet.name}. Available cash_on_hand: ₱${outletCashAvailable.toLocaleString(
          'en-PH',
          { minimumFractionDigits: 2 }
        )}.`,
      };
    }

    const nowIso = new Date().toISOString();
    const borrowID = `brw-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`;
    const transactionID = `BRW-${new Date().getFullYear()}-${String(this.transactions.length + 1).padStart(4, '0')}`;

    const record: BorrowRecord = {
      borrowID,
      outletSlug: outlet.slug,
      outletName: outlet.name,
      amount: cleanAmount,
      note: params.note.trim(),
      masterTransactionId: transactionID,
      status: 'active',
      borrowedBy: params.borrowedBy,
      borrowedAt: nowIso,
    };

    const ledgerTx: MasterTransaction = {
      transactionID,
      outletName: outlet.name,
      outletSlug: outlet.slug,
      outletService: `Borrowed Cash: ${params.note.trim()}`,
      customerName: 'Accountant Cash Borrow',
      employeeHandler: params.borrowedBy,
      employeeId: params.borrowedById,
      cashReceivedBy: params.borrowedBy,
      transactionAmount: -cleanAmount,
      discountApplied: false,
      discount: 0,
      totalAmount: -cleanAmount,
      amountPaid: -cleanAmount,
      balanceDue: 0,
      transactionStatus: 'paid',
      transactionDateTime: nowIso,
      paymentArrangement: 'Full Payment',
      paymentChannel: 'Cash',
      initialPaymentMode: 'Cash',
      outletRefTable: 'borrow_records',
      outletRefId: borrowID,
      paidAt: nowIso,
      isBorrowEntry: true,
      borrowId: borrowID,
      borrowNote: params.note.trim(),
      isReimbursed: false,
      version: 1,
    };

    this.borrowRecords.unshift(record);
    this.transactions.unshift(ledgerTx);
    this.notify();
    return { success: true, borrowRecord: record, transaction: ledgerTx };
  }

  public reimburseBorrow(
    borrowIdOrTxId: string,
    reimbursedBy: string
  ): { success: boolean; error?: string } {
    const record = this.borrowRecords.find(
      (b) => b.borrowID === borrowIdOrTxId || b.masterTransactionId === borrowIdOrTxId
    );
    if (!record) return { success: false, error: 'Borrow record not found.' };
    if (record.status === 'reimbursed') {
      return { success: false, error: 'This borrowed amount has already been reimbursed.' };
    }

    const nowIso = new Date().toISOString();
    this.borrowRecords = this.borrowRecords.map((b) =>
      b.borrowID === record.borrowID
        ? { ...b, status: 'reimbursed', reimbursedBy, reimbursedAt: nowIso }
        : b
    );

    this.transactions = this.transactions.map((t) =>
      t.transactionID === record.masterTransactionId || t.borrowId === record.borrowID
        ? {
            ...t,
            isReimbursed: true,
            reimbursedBy,
            reimbursedAt: nowIso,
            outletService: `Reimbursed Cash Borrow: ${record.note}`,
            version: t.version + 1,
          }
        : t
    );

    this.notify();
    return { success: true };
  }

  // --- Persisted Cash Deposit Slips (Revision 004) ---
  public getDepositSlipRecords(): DepositSlipRecord[] {
    return [...this.depositSlipRecords];
  }

  public addDepositSlipRecord(
    slip: Omit<DepositSlipRecord, 'slipID' | 'uploadedAt'>
  ): DepositSlipRecord {
    const entry: DepositSlipRecord = {
      ...slip,
      slipID: `SLP-${Date.now()}-${Math.random().toString(36).substring(2, 5).toUpperCase()}`,
      uploadedAt: new Date().toISOString(),
    };
    this.depositSlipRecords.unshift(entry);
    this.notify();
    return entry;
  }

  // --- AI Audit Logs ---
  public getAiAuditLogs(): AiAuditLog[] {
    return [...this.aiAuditLogs];
  }

  public addAiAuditLog(log: Omit<AiAuditLog, 'auditID' | 'createdAt'>): AiAuditLog {
    const entry: AiAuditLog = {
      ...log,
      auditID: `AUD-${Date.now()}-${Math.random().toString(36).substring(2, 5).toUpperCase()}`,
      createdAt: new Date().toISOString(),
    };
    this.aiAuditLogs.unshift(entry);
    this.notify();
    return entry;
  }

  // --- Centralized Sync Calendar Events (Revision 003-004) ---
  public getCalendarEvents(outletSlug?: OutletSlug | 'all'): CalendarEventRecord[] {
    if (!outletSlug || outletSlug === 'all') return [...this.calendarEvents];
    return this.calendarEvents.filter((c) => c.outletSlug === outletSlug);
  }

  public addCalendarEvent(input: {
    outletSlug: OutletSlug;
    outletName: string;
    title: string;
    customerName: string;
    category: CalendarEventCategory;
    start: string;
    end?: string | null;
    allDay: boolean;
    notes?: string;
    linkedTransactionId?: string | null;
    createdBy: string;
    actorId?: string;
    actorRole?: UserRole;
    actorOutletId?: string | null;
    activeContextOutletSlug?: OutletSlug | null;
  }): CalendarEventRecord {
    if (input.actorId || input.actorRole) {
      const accessCheck = this.verifyOutletWriteAccess({
        actorId: input.actorId,
        actorRole: input.actorRole,
        actorOutletId: input.actorOutletId,
        targetOutletSlug: input.outletSlug,
        activeContextOutletSlug: input.activeContextOutletSlug ?? null,
      });
      if (!accessCheck.allowed) {
        throw new Error(accessCheck.error || 'Access denied for target outlet calendar.');
      }
    }

    const entry: CalendarEventRecord = {
      calendarID: `cal-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      outletSlug: input.outletSlug,
      outletName: input.outletName,
      title: input.title.trim(),
      customerName: input.customerName.trim(),
      category: input.category,
      start: input.start,
      end: input.end || null,
      allDay: input.allDay,
      notes: input.notes?.trim() || '',
      status: 'scheduled',
      linkedTransactionId: input.linkedTransactionId || null,
      createdBy: input.createdBy,
      createdAt: new Date().toISOString(),
    };
    this.calendarEvents.unshift(entry);
    this.notify();
    return entry;
  }

  public updateCalendarEventStatus(
    calendarID: string,
    status: CalendarEventRecord['status']
  ): void {
    this.calendarEvents = this.calendarEvents.map((ev) =>
      ev.calendarID === calendarID ? { ...ev, status } : ev
    );
    this.notify();
  }

  public deleteCalendarEvent(calendarID: string): void {
    this.calendarEvents = this.calendarEvents.filter((ev) => ev.calendarID !== calendarID);
    this.notify();
  }

  // --- Reservation Cancellation & Re-Booking (Revision 005) ---
  public cancelUpcomingReservation(params: {
    calendarID?: string;
    transactionId?: string;
    actorName: string;
    actorId?: string;
    actorRole?: UserRole;
    actorOutletId?: string | null;
    activeContextOutletSlug?: OutletSlug | null;
  }): { success: boolean; error?: string } {
    const calEv = params.calendarID
      ? this.calendarEvents.find((ev) => ev.calendarID === params.calendarID)
      : params.transactionId
      ? this.calendarEvents.find((ev) => ev.linkedTransactionId === params.transactionId)
      : undefined;

    const linkedTxId = params.transactionId || calEv?.linkedTransactionId || undefined;
    const txForAuth = linkedTxId ? this.getTransactionById(linkedTxId) : undefined;
    const targetOutletSlug = (txForAuth?.outletSlug || calEv?.outletSlug) as OutletSlug | undefined;

    if (targetOutletSlug && (params.actorId || params.actorRole)) {
      const accessCheck = this.verifyOutletWriteAccess({
        actorId: params.actorId,
        actorRole: params.actorRole,
        actorOutletId: params.actorOutletId,
        targetOutletSlug,
        activeContextOutletSlug: params.activeContextOutletSlug ?? null,
      });
      if (!accessCheck.allowed) {
        return { success: false, error: accessCheck.error };
      }
    }

    if (linkedTxId) {
      const tx = this.getTransactionById(linkedTxId);
      if (tx) {
        if (tx.transactionStatus === 'paid') {
          return {
            success: false,
            error: 'Settled (Paid) transactions are immutable and cannot be voided via booking cancel.',
          };
        }
        if (tx.transactionStatus === 'pending') {
          const voidRes = this.voidPendingTransaction(linkedTxId, params.actorName);
          if (!voidRes.success) return voidRes;
        }
      }
    }

    if (params.calendarID || linkedTxId) {
      this.calendarEvents = this.calendarEvents.map((ev) =>
        (params.calendarID && ev.calendarID === params.calendarID) ||
        (linkedTxId && ev.linkedTransactionId === linkedTxId)
          ? { ...ev, status: 'cancelled' }
          : ev
      );
    }

    this.notify();
    return { success: true };
  }

  public rebookReservation(params: {
    calendarID?: string;
    transactionId?: string;
    newDate: string;
    newStartTime: string;
    actorName: string;
    actorId?: string;
    actorRole?: UserRole;
    actorOutletId?: string | null;
    activeContextOutletSlug?: OutletSlug | null;
  }): { success: boolean; error?: string } {
    const calEv = params.calendarID
      ? this.calendarEvents.find((ev) => ev.calendarID === params.calendarID)
      : params.transactionId
      ? this.calendarEvents.find((ev) => ev.linkedTransactionId === params.transactionId)
      : undefined;

    const linkedTxId = params.transactionId || calEv?.linkedTransactionId || undefined;
    const tx = linkedTxId ? this.getTransactionById(linkedTxId) : undefined;
    if (!calEv && !tx) {
      return { success: false, error: 'Reservation record not found.' };
    }

    const outletSlug = (tx?.outletSlug || calEv?.outletSlug || 'custom') as OutletSlug;
    if (params.actorId || params.actorRole) {
      const accessCheck = this.verifyOutletWriteAccess({
        actorId: params.actorId,
        actorRole: params.actorRole,
        actorOutletId: params.actorOutletId,
        targetOutletSlug: outletSlug,
        activeContextOutletSlug: params.activeContextOutletSlug ?? null,
      });
      if (!accessCheck.allowed) {
        return { success: false, error: accessCheck.error };
      }
    }

    const newStartIso = manilaDateTimeToIso(params.newDate, params.newStartTime);
    const newStartMs = new Date(newStartIso).getTime();
    if (Number.isNaN(newStartMs)) {
      return { success: false, error: 'Please select a valid target date and time.' };
    }

    // Preserve duration
    let durationMs = 60 * 60_000;
    if (tx?.timerDurationMinutes && tx.timerDurationMinutes > 0) {
      durationMs = tx.timerDurationMinutes * 60_000;
    } else if (tx?.outletSlug === 'hostel') {
      const hRow = this.hostelRows.find((r) => r.hostelID === tx.outletRefId);
      durationMs = Math.max(1, hRow?.numberOfNights || 1) * 24 * 60 * 60_000 - 2 * 60 * 60_000;
    } else if (calEv) {
      const existingWin = this.parseCalendarEventWindow(calEv);
      if (existingWin && !calEv.allDay && existingWin.endMs > existingWin.startMs) {
        durationMs = existingWin.endMs - existingWin.startMs;
      } else if (outletSlug === 'events') {
        durationMs = 4 * 60 * 60_000;
      }
    }
    const newEndMs = newStartMs + Math.max(30 * 60_000, durationMs);
    const newEndIso = new Date(newEndMs).toISOString();

    // Validate outlet space availability overlap
    if (SPACE_MANAGED_OUTLETS.includes(outletSlug)) {
      const unitName = tx
        ? this.getUnitNameFromTx(outletSlug, tx)
        : calEv
        ? this.inferUnitFromCalendarEvent(outletSlug, calEv)
        : null;

      if (unitName) {
        const occupancy = this.getSpaceOccupancyForWindow(
          outletSlug,
          newStartMs,
          newEndMs,
          tx?.transactionID
        );
        const targetUnit = occupancy.find((u) => u.unitName === unitName);
        if (targetUnit && targetUnit.status === 'occupied') {
          return {
            success: false,
            error: `${unitName} is already reserved during that schedule (${
              targetUnit.occupiedBy || 'another booking'
            }). Pick an available time slot.`,
          };
        }
      }
    }

    const nowMs = Date.now();
    const isFutureReservation = newStartMs > nowMs + 5 * 60_000;

    if (tx) {
      const isTimed = TIMED_OUTLET_SLUGS.includes(tx.outletSlug);
      this.transactions = this.transactions.map((item) =>
        item.transactionID === tx.transactionID
          ? {
              ...item,
              scheduledAt: newStartIso,
              isReservation: isFutureReservation || item.outletSlug === 'events',
              timerStartedAt: isTimed ? newStartIso : item.timerStartedAt,
              timerEndsAt: isTimed ? newEndIso : item.timerEndsAt,
              timerStoppedAt: isTimed ? null : item.timerStoppedAt,
              timerAcknowledged: false,
              version: item.version + 1,
            }
          : item
      );

      if (tx.outletSlug === 'hostel') {
        const endDateManila = getManilaDateKeyFromIso(newEndIso) || params.newDate;
        this.hostelRows = this.hostelRows.map((r) =>
          r.hostelID === tx.outletRefId
            ? {
                ...r,
                checkIn: params.newDate,
                checkInTime: params.newStartTime,
                checkOut: endDateManila,
              }
            : r
        );
      } else if (tx.outletSlug === 'events') {
        const endHHmm = new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Manila',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(new Date(newEndMs));
        this.eventsRows = this.eventsRows.map((r) =>
          r.eventsID === tx.outletRefId
            ? {
                ...r,
                eventDate: params.newDate,
                specificTimeStart: params.newStartTime,
                timeRangeStart: params.newStartTime,
                timeRangeEnd: endHHmm,
              }
            : r
        );
      }
    }

    if (calEv) {
      this.calendarEvents = this.calendarEvents.map((ev) =>
        ev.calendarID === calEv.calendarID
          ? {
              ...ev,
              start: newStartIso,
              end: newEndIso,
              allDay: false,
              status: 'scheduled',
            }
          : ev
      );
    } else if (tx) {
      this.calendarEvents.unshift({
        calendarID: `cal-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        outletSlug: tx.outletSlug,
        outletName: tx.outletName,
        title: tx.outletService,
        customerName: tx.customerName,
        category: 'Reservation',
        start: newStartIso,
        end: newEndIso,
        allDay: false,
        notes: `Re-booked by ${params.actorName} · ${tx.transactionID}`,
        status: 'scheduled',
        linkedTransactionId: tx.transactionID,
        createdBy: params.actorName,
        createdAt: new Date().toISOString(),
      });
    }

    this.notify();
    return { success: true };
  }

  public resetToFactory(): void {
    localStorage.clear();
    this.users = [...INITIAL_USERS];
    this.outlets = [...INITIAL_OUTLETS];
    this.services = [...INITIAL_SERVICES];
    this.transactions = [...INITIAL_TRANSACTIONS];
    this.installments = [...INITIAL_INSTALLMENTS];
    this.pickleballRows = [...INITIAL_PICKLEBALL_ROWS];
    this.hostelRows = [...INITIAL_HOSTEL_ROWS];
    this.gymRows = [...INITIAL_GYM_ROWS];
    this.poolRows = [...INITIAL_POOL_ROWS];
    this.ktvRows = [...INITIAL_KTV_ROWS];
    this.fnbRows = [...INITIAL_FNB_ROWS];
    this.billiardsRows = [...INITIAL_BILLIARDS_ROWS];
    this.tableTennisRows = [...INITIAL_TABLETENNIS_ROWS];
    this.parkingRows = [...INITIAL_PARKING_ROWS];
    this.eventsRows = [...INITIAL_EVENTS_ROWS];
    this.genericRows = [];
    this.cashConfirmations = [...INITIAL_CASH_CONFIRMATIONS];
    this.voidRequests = [...INITIAL_VOID_REQUESTS];
    this.aiAuditLogs = [];
    this.borrowRecords = [];
    this.depositSlipRecords = [];
    this.calendarEvents = [...INITIAL_CALENDAR_EVENTS];
    this.notify();
  }

  // --- Code Generators (Revision 004 MySQL Schema & PHP Service) ---
  public generateMySQLSchema(): string {
    return `-- =====================================================================
-- CAFE LUPE CENTRALIZED SALES REPORT AND TRANSACTION GATEWAY (REV 004)
-- Complete Production MySQL / MariaDB Schema
-- =====================================================================

CREATE DATABASE IF NOT EXISTS \`cafelupe_gateway\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE \`cafelupe_gateway\`;

-- 1. Role/Outlet Users (Admin, Front-Desk, Reservations, Accountant, Parking, F&B POS)
CREATE TABLE IF NOT EXISTS \`users\` (
  \`id\` VARCHAR(50) PRIMARY KEY,
  \`name\` VARCHAR(100) NOT NULL,
  \`email\` VARCHAR(150) NOT NULL UNIQUE,
  \`password\` VARCHAR(255) NOT NULL,
  \`role\` ENUM('staff', 'admin', 'frontdesk', 'reservations', 'accountant') NOT NULL DEFAULT 'staff',
  \`outlet_id\` VARCHAR(50) NULL,
  \`approval_status\` ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. Outlets Table
CREATE TABLE IF NOT EXISTS \`outlets\` (
  \`id\` VARCHAR(50) PRIMARY KEY,
  \`name\` VARCHAR(100) NOT NULL,
  \`slug\` VARCHAR(50) NOT NULL UNIQUE,
  \`template\` VARCHAR(50) NULL,
  \`is_active\` TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;

-- 3. Immutable Master Transactions Ledger (Revision 004 / Rev 005)
CREATE TABLE IF NOT EXISTS \`transactions\` (
  \`transactionID\` VARCHAR(50) PRIMARY KEY,
  \`outletName\` VARCHAR(100) NOT NULL,
  \`outletService\` VARCHAR(200) NOT NULL,
  \`customerName\` VARCHAR(150) NOT NULL,
  \`employeeHandler\` VARCHAR(100) NOT NULL,
  \`cashReceivedBy\` VARCHAR(100) NULL,
  \`transactionAmount\` DECIMAL(10, 2) NOT NULL,
  \`discountApplied\` TINYINT(1) NOT NULL DEFAULT 0,
  \`discount\` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  \`totalAmount\` DECIMAL(10, 2) NOT NULL,
  \`amountPaid\` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  \`balanceDue\` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  \`transactionStatus\` ENUM('pending', 'paid', 'void') NOT NULL DEFAULT 'pending',
  \`transactionDateTime\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  \`scheduled_at\` DATETIME NULL,
  \`is_reservation\` TINYINT(1) NOT NULL DEFAULT 0,
  \`paymentArrangement\` ENUM('Full Payment', 'Down Payment', 'Pay Later', 'Reservation') NOT NULL,
  \`paymentChannel\` ENUM('Cash', 'QRPh') NOT NULL,
  \`initial_payment_mode\` ENUM('Cash', 'QRPh') NULL,
  \`balance_payment_mode\` ENUM('Cash', 'QRPh') NULL,
  \`outlet_ref_table\` VARCHAR(50) NOT NULL,
  \`outlet_ref_id\` VARCHAR(50) NOT NULL,
  \`qr_token\` VARCHAR(100) NULL,
  \`paid_at\` DATETIME NULL,
  \`hourlyRate\` DECIMAL(10, 2) NULL,
  \`timerDurationMinutes\` INT NULL,
  \`timerStartedAt\` DATETIME NULL,
  \`timerEndsAt\` DATETIME NULL,
  \`timer_stopped_at\` DATETIME NULL,
  \`timerAcknowledged\` TINYINT(1) NOT NULL DEFAULT 0,
  \`is_borrow_entry\` TINYINT(1) NOT NULL DEFAULT 0,
  \`borrow_id\` VARCHAR(50) NULL,
  \`is_reimbursed\` TINYINT(1) NOT NULL DEFAULT 0,
  \`version\` INT UNSIGNED NOT NULL DEFAULT 1,
  INDEX \`idx_tx_datetime\` (\`transactionDateTime\`),
  INDEX \`idx_tx_status\` (\`transactionStatus\`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS \`cash_confirmations\` (
  \`id\` VARCHAR(50) PRIMARY KEY,
  \`transaction_id\` VARCHAR(50) NOT NULL,
  \`outlet_slug\` VARCHAR(50) NOT NULL,
  \`outlet_name\` VARCHAR(100) NOT NULL,
  \`customer_name\` VARCHAR(150) NOT NULL,
  \`amount\` DECIMAL(10, 2) NOT NULL,
  \`cash_received_by\` VARCHAR(100) NULL,
  \`status\` ENUM('pending_audit', 'confirmed', 'deposited') NOT NULL DEFAULT 'pending_audit',
  \`approved_by\` VARCHAR(100) NULL,
  \`approved_at\` DATETIME NULL,
  \`deposited_by\` VARCHAR(100) NULL,
  \`deposited_at\` DATETIME NULL,
  \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 3B. Borrow Money & Cash Deposit Slips (Revision 004)
CREATE TABLE IF NOT EXISTS \`borrow_records\` (
  \`borrowID\` VARCHAR(50) PRIMARY KEY,
  \`outlet_slug\` VARCHAR(50) NOT NULL,
  \`outlet_name\` VARCHAR(100) NOT NULL,
  \`amount\` DECIMAL(10, 2) NOT NULL,
  \`note\` TEXT NOT NULL,
  \`master_transaction_id\` VARCHAR(50) NOT NULL,
  \`status\` ENUM('active', 'reimbursed') NOT NULL DEFAULT 'active',
  \`borrowed_by\` VARCHAR(100) NOT NULL,
  \`borrowed_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  \`reimbursed_by\` VARCHAR(100) NULL,
  \`reimbursed_at\` DATETIME NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS \`deposit_slip_records\` (
  \`slipID\` VARCHAR(50) PRIMARY KEY,
  \`target_date\` DATE NOT NULL,
  \`outlet_slug\` VARCHAR(50) NOT NULL,
  \`outlet_name\` VARCHAR(100) NOT NULL,
  \`filename\` VARCHAR(255) NOT NULL,
  \`image_preview_url\` MEDIUMTEXT NOT NULL,
  \`extracted_total\` DECIMAL(12, 2) NOT NULL,
  \`reconciled_input_total\` DECIMAL(12, 2) NOT NULL,
  \`fixed_total\` DECIMAL(12, 2) NOT NULL,
  \`borrowed_deduction\` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  \`discrepancy\` DECIMAL(12, 2) NOT NULL,
  \`status\` ENUM('balanced', 'surplus', 'deficit') NOT NULL,
  \`uploaded_by\` VARCHAR(100) NOT NULL,
  \`uploaded_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 4. Hostel & Events Revised Child Tables (Revision 004)
CREATE TABLE IF NOT EXISTS \`hostel_transactions\` (
  \`hostelID\` VARCHAR(50) PRIMARY KEY,
  \`transaction_id\` VARCHAR(50) NOT NULL,
  \`room_type\` ENUM('2 Single Bed', 'King Size Bed', 'Queen Size Bed', 'Suite Room - Overlooking') NOT NULL,
  \`room_rate_per_night\` DECIMAL(10, 2) NOT NULL,
  \`booking_source\` ENUM('Walk-in', 'Agoda', 'Traveloka') NOT NULL DEFAULT 'Walk-in',
  \`check_in\` DATE NOT NULL,
  \`check_in_time\` TIME NOT NULL DEFAULT '14:00:00',
  \`check_out\` DATE NOT NULL,
  \`check_out_time\` TIME NOT NULL DEFAULT '12:00:00',
  \`number_of_nights\` INT NOT NULL DEFAULT 1,
  \`amenities\` VARCHAR(100) NULL,
  \`vat_included\` TINYINT(1) NOT NULL DEFAULT 1,
  FOREIGN KEY (\`transaction_id\`) REFERENCES \`transactions\`(\`transactionID\`) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS \`events_transactions\` (
  \`eventsID\` VARCHAR(50) PRIMARY KEY,
  \`transaction_id\` VARCHAR(50) NOT NULL,
  \`contact_person\` VARCHAR(120) NOT NULL,
  \`pax\` INT NOT NULL,
  \`mobile_number\` VARCHAR(30) NOT NULL,
  \`email_address\` VARCHAR(150) NOT NULL,
  \`event_title\` VARCHAR(150) NOT NULL,
  \`time_range_start\` TIME NOT NULL,
  \`time_range_end\` TIME NOT NULL,
  \`specific_time_start\` TIME NOT NULL,
  \`event_date\` DATE NOT NULL,
  \`venue\` ENUM('KTV1', 'KTV2', 'KTV4', 'Billiards', 'Spin Room', 'Dine-in Area') NOT NULL,
  \`category\` VARCHAR(150) NOT NULL,
  \`fnb_items\` JSON NOT NULL,
  FOREIGN KEY (\`transaction_id\`) REFERENCES \`transactions\`(\`transactionID\`) ON DELETE CASCADE
) ENGINE=InnoDB;
`;
  }

  public generatePHPService(): string {
    return `<?php
/**
 * Cafe Lupe Centralized Sales Report and Transaction Gateway System (Revision 004)
 * Production PHP 8 Backend Service with Transaction Immutability Enforcement
 */

declare(strict_types=1);

namespace CafeLupe\\Services;

use PDO;
use Exception;

class TransactionService {
    public function __construct(private readonly PDO $db) {}

    public function voidPendingTransaction(string $transactionID): array {
        $stmt = $this->db->prepare("SELECT transactionStatus FROM transactions WHERE transactionID = :id LIMIT 1");
        $stmt->execute([':id' => $transactionID]);
        $tx = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$tx) {
            throw new Exception('Transaction not found.');
        }
        if ($tx['transactionStatus'] === 'paid') {
            throw new Exception('Paid transactions are immutable and cannot be voided.');
        }

        $upd = $this->db->prepare(
            "UPDATE transactions SET transactionStatus = 'void', timerEndsAt = NULL, version = version + 1 WHERE transactionID = :id"
        );
        $upd->execute([':id' => $transactionID]);
        return ['status' => 'void'];
    }
}
`;
  }
}

export const store = new CafeLupeStore();
