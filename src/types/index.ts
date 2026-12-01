/**
 * Cafe Lupe Centralized Sales Report and Transaction Gateway System
 * Data Models & Schemas (Revision 004)
 */

export type UserRole = 'staff' | 'admin' | 'frontdesk' | 'reservations' | 'accountant';
export type UserApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface User {
  id: string;
  name: string;
  email: string;
  password?: string;
  role: UserRole;
  outletId: string | null; // null for Admin, Front-Desk, Reservations, & Accountant
  outletName?: string;
  approvalStatus: UserApprovalStatus;
  createdAt: string;
}

export type TransactionStatus = 'pending' | 'paid' | 'void';
export type PaymentArrangement = 'Full Payment' | 'Down Payment' | 'Pay Later' | 'Reservation';
export type PaymentChannel = 'Cash' | 'QRPh';

export type OutletSlug =
  | 'pickleball'
  | 'hostel'
  | 'gym'
  | 'pool'
  | 'ktv'
  | 'fnb'
  | 'billiards'
  | 'tabletennis'
  | 'parking'
  | 'events'
  | 'custom';

export interface Outlet {
  id: string;
  slug: OutletSlug;
  name: string;
  description: string;
  template?: string | null;
  isActive: boolean;
  category: 'sports' | 'hospitality' | 'entertainment' | 'dining' | 'general';
}

export interface ServicePreset {
  id: string;
  outletId: string;
  name: string;
  defaultPrice: number;
  category?: string;
  presetFields: Record<string, any>;
  isActive: boolean;
}

// Master Unified Transaction Record (R1, NFR7-NFR9, Rev 001-004)
export interface MasterTransaction {
  transactionID: string;
  outletName: string;
  outletSlug: OutletSlug;
  outletService: string;
  customerName: string;
  employeeHandler: string;
  employeeId: string;
  cashReceivedBy?: string | null;

  transactionAmount: number; // Selling price before discount (negative if borrow entry)
  discountApplied: boolean;
  discount: number;
  totalAmount: number; // Final amount payable (negative if borrow entry)
  amountPaid: number;
  balanceDue: number;

  transactionStatus: TransactionStatus;
  transactionDateTime: string;
  scheduledAt?: string | null;
  isReservation?: boolean;
  paymentArrangement: PaymentArrangement;
  paymentChannel: PaymentChannel;
  initialPaymentMode?: PaymentChannel | null;
  balancePaymentMode?: PaymentChannel | null;

  // Relational pointers
  outletRefTable: string;
  outletRefId: string;

  // QR Ph & Payment validation
  qrToken?: string | null;
  paidAt?: string | null;

  // Live Countdown Timer & Hourly Rate Extension (Rev 001 + Rev 002)
  hourlyRate?: number | null;
  timerDurationMinutes?: number | null;
  timerStartedAt?: string | null;
  timerEndsAt?: string | null;
  timerStoppedAt?: string | null;
  timerAcknowledged?: boolean;

  // Borrow Money Metadata (Revision 004)
  isBorrowEntry?: boolean;
  borrowId?: string | null;
  borrowNote?: string | null;
  isReimbursed?: boolean;
  reimbursedAt?: string | null;
  reimbursedBy?: string | null;

  // Concurrency & Version (NFR4-NFR6)
  lockedBy?: string | null;
  lockedByName?: string | null;
  lockedAt?: string | null;
  version: number;
}

// 1. Pickleball
export interface PickleballTransaction {
  pickleballID: string;
  transactionId: string;
  court: 'Al Fresco (Ground Floor)' | 'Indoor (2nd Floor)';
  pax: number;
  hours: number;
  paddleRent: number;
  ballRent: number;
}

// 2. Hostel
export type HostelRoomType =
  | '2 Single Bed'
  | 'King Size Bed'
  | 'Queen Size Bed'
  | 'Suite Room - Overlooking';

export interface HostelTransaction {
  hostelID: string;
  transactionId: string;
  roomType: HostelRoomType;
  roomRatePerNight: number;
  bookingSource: 'Walk-in' | 'Agoda' | 'Traveloka';
  checkIn: string;
  checkInTime: string;
  checkOut: string;
  checkOutTime: string;
  numberOfNights: number;
  amenities: string;
  vatIncluded: boolean;
}

// 3. Gym
export type GymServiceCategory =
  | 'Annual Membership'
  | 'Monthly Package'
  | 'Per-Session Training'
  | 'Self-Train Session';

export type GymClientStatus =
  | 'Member'
  | 'Non-Member'
  | 'Student (Member)'
  | 'Student (Non-Member)';

export interface GymTransaction {
  gymID: string;
  transactionId: string;
  age: number;
  membershipStart: string;
  serviceCategory: GymServiceCategory;
  membershipType: string;
  plan: string;
  clientStatus: GymClientStatus;
  trainerProgram: string;
  inclusions: string[];
}

// 4. Swimming Pool
export interface PoolTransaction {
  poolID: string;
  transactionId: string;
  guestType: 'Walk-in' | 'Hotel Guest';
  adults: number;
  children: number;
  isHostelGuest: boolean;
  visitDay: string;
}

// 5. KTV Video Rooms
export type KtvRoomChoice = 'Room 1' | 'Room 2' | 'Room 3' | 'Room 4';
export type KtvPackageType = 'Custom Hourly' | 'KTV 1 & 2 Package' | 'KTV Suite 4 Package';

export interface KtvTransaction {
  ktvID: string;
  transactionId: string;
  room: KtvRoomChoice;
  packageType: KtvPackageType;
  packageConsumable: number;
  pax: number;
  hours: number;
  hourlyRate: number;
  package: string;
}

// 6. Food & Beverage / POS
export interface PosMenuVariant {
  label: string;
  price: number;
}

export interface PosMenuItem {
  id: string;
  name: string;
  price: number;
  category: string;
  section: 'Food' | 'Drinks';
  variants?: PosMenuVariant[];
}

export interface PosOrderItem {
  itemId: string;
  name: string;
  variant?: string;
  price: number;
  quantity: number;
  subtotal: number;
}

export interface FnbTransaction {
  fnbID: string;
  transactionId: string;
  auditedTo: 'Walk-in Client' | 'Function Guest' | 'KTV Room User';
  orderItems: PosOrderItem[];
  receiptPrintedAt?: string | null;
  tableOrRoomNo?: string;
  totalPax?: number;
  validIdCount?: number;
}

// 7. Billiards
export type BilliardsPlace = 'Without Aircon (₱200/hr)' | 'With Aircon (₱400/hr)';

export interface BilliardsTransaction {
  billiardsID: string;
  transactionId: string;
  place: BilliardsPlace;
  hourlyRate: number;
  hours: number;
}

// 8. Table Tennis
export interface TableTennisTransaction {
  tabletennisID: string;
  transactionId: string;
  tableNo: 'Table 1' | 'Table 2' | 'Table 3';
  hourlyRate: number;
  hours: number;
}

// 9. Parking Lot
export type ParkingVehicleType =
  | 'Car'
  | 'Van'
  | 'Truck'
  | 'Tricycle'
  | 'Motorcycle'
  | 'Others';

export interface ParkingTransaction {
  parkingID: string;
  transactionId: string;
  plateNumber: string;
  vehicleType: ParkingVehicleType;
  customVehicleName?: string;
  wheelCount: 2 | 4;
  parkingType: 'Day' | 'Night' | 'Overnight';
  isCheckedInGuest: boolean;
}

// 10. Events & Location Rentals (Revision 004 Rework)
export type EventsVenueChoice =
  | 'KTV1'
  | 'KTV2'
  | 'KTV4'
  | 'Billiards'
  | 'Spin Room'
  | 'Dine-in Area';

export interface EventsTransaction {
  eventsID: string;
  transactionId: string;
  contactPerson: string;
  pax: number;
  mobileNumber: string;
  emailAddress: string;
  eventTitle: string;
  timeRangeStart: string;
  timeRangeEnd: string;
  specificTimeStart: string;
  eventDate: string;
  venue: EventsVenueChoice | string;
  category: string;
  fnbItems: string[];
  fnbItemsRaw: string;
}

// Generic Template for Dynamic Outlets (FR88)
export interface GenericTransaction {
  genericID: string;
  transactionId: string;
  notes: string;
  customDetails: Record<string, any>;
}

// Workflows & Audit
export interface VoidRequest {
  id: string;
  transactionId: string;
  requestedBy: string;
  requestedByName: string;
  requestedByRole: string;
  outletName: string;
  amount: number;
  reason: string;
  note?: string;
  status: 'pending' | 'approved' | 'rejected';
  decidedBy?: string | null;
  decidedAt?: string | null;
  createdAt: string;
}

export interface CashConfirmation {
  id: string;
  transactionId: string;
  installmentId?: string | null;
  outletSlug?: OutletSlug;
  outletName: string;
  customerName: string;
  amount: number;
  cashReceivedBy?: string | null;
  status: 'pending_audit' | 'confirmed' | 'deposited';
  approvedBy?: string | null;
  approvedAt?: string | null;
  depositedBy?: string | null;
  depositedAt?: string | null;
  createdAt: string;
}

export interface OutletCashOnHandSummary {
  outlet: Outlet;
  confirmedGross: number;
  activeBorrowed: number;
  cashOnHand: number;
  confirmedCount: number;
}

// Normalized Split Payment Installments (Revision 002)
export interface PaymentInstallment {
  installmentID: string;
  transactionId: string;
  phase: 'initial' | 'balance';
  paymentChannel: PaymentChannel;
  amount: number;
  status: 'pending' | 'confirmed' | 'voided';
  cashReceivedBy?: string | null;
  qrToken?: string | null;
  paidAt?: string | null;
  createdAt: string;
}

// AI Audit Persistence (Revision 002-004)
export interface AiAuditLog {
  auditID: string;
  auditType: 'deposit_validation' | 'financial_summary' | 'forecast_plan' | 'advisor_query';
  targetDate?: string | null;
  systemTotal: number;
  extractedTotal: number;
  discrepancyAmount: number;
  matchStatus: 'matched' | 'conflict' | 'info';
  extractedJson: Record<string, any>;
  summaryText: string;
  createdBy: string;
  createdAt: string;
}

// Accountant Money Borrowing (Revision 004)
export interface BorrowRecord {
  borrowID: string;
  outletSlug: OutletSlug;
  outletName: string;
  amount: number;
  note: string;
  masterTransactionId: string;
  status: 'active' | 'reimbursed';
  borrowedBy: string;
  borrowedAt: string;
  reimbursedBy?: string | null;
  reimbursedAt?: string | null;
}

// Persisted Cash Deposit Slips (Revision 004 - Admin Audit Viewer)
export interface DepositSlipRecord {
  slipID: string;
  targetDate: string;
  outletSlug: OutletSlug | 'all';
  outletName: string;
  filename: string;
  imagePreviewUrl: string;
  extractedTotal: number;
  reconciledInputTotal: number;
  fixedTotal: number;
  borrowedDeduction: number;
  discrepancy: number;
  status: 'balanced' | 'surplus' | 'deficit';
  uploadedBy: string;
  uploadedAt: string;
}

// Space / Room / Table Real-time Availability (Revision 004)
export interface SpaceUnitStatus {
  outletSlug: OutletSlug;
  outletName: string;
  unitName: string;
  status: 'available' | 'occupied';
  occupiedBy?: string | null;
  transactionId?: string | null;
  endsAt?: string | null;
}

// Centralized Sync Calendar Events (Revision 003-004)
export type CalendarEventCategory =
  | 'Booking'
  | 'Reservation'
  | 'Tournament'
  | 'Maintenance'
  | 'Function';

export interface CalendarEventRecord {
  calendarID: string;
  outletSlug: OutletSlug;
  outletName: string;
  title: string;
  customerName: string;
  category: CalendarEventCategory;
  start: string;
  end?: string | null;
  allDay: boolean;
  notes?: string;
  status: 'scheduled' | 'ongoing' | 'completed' | 'cancelled';
  linkedTransactionId?: string | null;
  createdBy: string;
  createdAt: string;
}
