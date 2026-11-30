# Cafe Lupe Centralized Sales Report & Transaction Gateway

A full-stack responsive web application for **Cafe Lupe** that centralizes transaction entry, real-time space/room/table availability, session countdown tracking in Philippine Time (PHT), **QR Ph** payment validation, two-step **Down Payment** settlements, exclusive **Reservations Pay-Later** workflows, **immutable** transaction governance, **Borrow Money** cash tracking & reimbursement, **Accountant Cash Deposit Validation** with **server-side Gemini AI** auditing/forecasting, and a **Centralized Multi-Outlet Sync Calendar** — backed by a normalized relational store and Express API server.

---

## Key Features (Revision 005)

- **Role Separation & Access Control**
  - **Admin (`admin@cafelupe.com`):** Super-role across all outlets (`SuperAdminDashboard.tsx`) with `Dashboard`, `Master Ledger` (direct pending-only voiding), `Approvals` (staff registration approval + staff account deletion + void requests), unified 3-column `Outlets & Services` cards, `Deposit Slips` image audit viewer, and the **All-Outlet Switcher**.
  - **Front-Desk (`frontdesk@cafelupe.com`):** Non-admin operations portal (`AdminDashboard.tsx`) absorbing **Gym & Combat Training** while separating **Parking Lot** and **F&B POS** into standalone portals. Includes `Dashboard` (rolling timers, space availability, sync calendar) and `Master Ledger` (with global `Hide values` privacy eye toggle, KPI grid, and pending-only void requests).
  - **Reservations (`reservations@cafelupe.com`):** Dedicated `ReservationsDashboard.tsx` featuring `Calendar`, `Reservations List` (strictly upcoming scheduled reservations with search/date/outlet filters, clickable Transaction Details, overlap-checked `Re-book`, and two-step `Cancel` confirmation voiding linked pending transactions), and `Create Transaction` (the **only** role enabled to use the `Pay Later` arrangement).
  - **Parking Lot (`parking@cafelupe.com`) & F&B POS (`fnb@cafelupe.com`):** Standalone staff portals.
  - **Accountant (`accountant@cafelupe.com`):** Consolidated `Dashboard` (period KPIs + outlet chart + Master Ledger with one-click `Reimburse` + Centralized Calendar), `Cash Confirm` (live `Cafe Lupe Cash on Hand` summary + `Deposit` terminal transition), `Approvals`, `Outlets & Services`, `Borrow Money` (per-outlet `cash_on_hand` breakdown strip with `-₱ borrowed` deductions and liquidity enforcement), and the AI Suite (`Cash Deposit Validation`, `Revenue Analysis` + PDF export, `Forecasting`, `Decision Advisor`).
- **Scheduled vs. Immediate Transactions & Calendar-First Booking**
  - **5-Minute Schedule Threshold (`Asia/Manila`):** `Pickleball`, `Pool`, `KTV`, `Billiards`, `Table Tennis`, and `Parking Lot` forms include a Philippine Time Schedule Date & Time picker (`> 5 mins ahead` = future calendar reservation with deferred timer start; `<= 5 mins` = immediate session).
  - **Calendar-First Outlet Picker:** Clicking any calendar date or `Add reservation` opens an Outlet Picker modal first (all bookable outlets excluding F&B POS), then pre-fills `OutletTransactionForm` so calendar bookings always generate synchronized `MasterTransaction` rows.
- **Authentication Security & General Overview Mode**
  - **Forgot Password + 8-Digit OTP (`OTPAlgo.ts`):** Verifies existing staff email, renders an 8-digit numeric OTP confirmation card (`OTPConfirmationView.tsx`) with a 2-second red error shake & reset on mismatch, and updates the user's password in `store.ts`.
  - **General View Log-in (`ReadOnlyDashboard.tsx`):** Credential-verified read-only operations monitor displaying **only** live Pending Rolling Timers (excluding future scheduled bookings & borrow rows, with Philippine Time `Ends ... PHT`), real-time Space/Room/Table Availability across outlets, and the read-only Centralized Calendar.
- **Immutability, Upfront Payment Locks & Space Availability**
  - **Zero Transaction Editing:** All transaction edit buttons, edit modals, edit requests, and edit locks are removed across every interface; **Paid transactions are strictly immutable and cannot be voided** (voiding is restricted to `pending` transactions).
  - **Upfront Timed Outlets (`Pickleball`, `Billiards`, `Table Tennis`):** Locked to `Full Payment`; cancelling initial Cash or QR Ph payment immediately voids the transaction (`voidCancelledInitialPayment`). Borrow entries render `—` in Timer columns with zero timer/action controls.
  - **Time-Window Occupancy Engine:** Evaluates both live `nowMs` occupancy and `[startMs, endMs)` reservation slot overlap for Pickleball courts, Billiards tables, Table Tennis tables, KTV rooms, and Hostel rooms (`SpaceAvailabilityBoard.tsx` + `OutletTransactionForm.tsx`).
- **Reworked Events & Location Rentals Contract System**
  - Captures 11 structured contract fields (`Contact Person`, `Pax`, `Mobile Number`, regex-validated `Email Address`, `Event Title`, `Time Range`, `Specific Time Start`, `Event Date`, `Venue`, `Category`, and `F&B Items` text box), generates a downloadable **Event Contract PDF** (`jsPDF`), and saves a `₱0.00` booking record synced to `events_transactions`, Master Ledger, and Centralized Calendar.
- **Treasury Cash Lifecycle (`Cash Confirm` -> `cash_on_hand` -> `Deposit` -> `Borrow Money`)**
  - `cash_on_hand` aggregates only `confirmed` cash entries minus active un-reimbursed borrows; marking cash as `Deposited` permanently excludes it from `cash_on_hand`. Borrowing above an outlet's available `cash_on_hand` is blocked with inline validation.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, `@fullcalendar/react` v7, Lucide React, `jsPDF`
- **Backend Proxy:** Node.js, Express 5 (`tsx server.ts`), `@google/genai` (`GEMINI_API_KEY` kept strictly server-side)
- **Persistence:** Normalized local relational store (`localStorage` key prefix `cafelupe_v4_rev004_` + cross-tab `storage` sync) paired with MySQL DDL & PHP PDO artifacts in `src/db/store.ts`

---

## Default Login Credentials

| Portal / Role | Email | Password |
| :--- | :--- | :--- |
| **Admin (Super-Role — All Outlets)** | `admin@cafelupe.com` | `password123` |
| **Front-Desk (Merged Outlets incl. Gym)** | `frontdesk@cafelupe.com` | `password123` |
| **Reservations Desk (Pay Later Enabled)** | `reservations@cafelupe.com` | `password123` |
| **Accountant (Governance + Borrow + AI Suite)** | `accountant@cafelupe.com` | `password123` |
| **Parking Lot (Standalone)** | `parking@cafelupe.com` | `password123` |
| **Restaurant / F&B POS (Standalone)** | `fnb@cafelupe.com` | `password123` |

*Sample pending staff registration: `trainee@cafelupe.com` / `password123`*

---

## Getting Started

### Prerequisites
- Node.js 20+
- npm
- `GEMINI_API_KEY` configured in your environment or `.env` (for Accountant AI features)

### Local Development

```bash
# 1. Install dependencies
npm install

# 2. Start the full-stack Express + Vite dev server (http://localhost:3000)
npm run dev
```

### Build & Type Check

```bash
# Type-check with TypeScript
npm run lint

# Build production bundle into dist/
npm run build

# Run production server
npm start
```

---

## Deploying to Vercel

This project pins `esbuild@0.28.0` in `devDependencies` for Vercel build compatibility (`npm run build`, output directory `dist`). When deploying full-stack `/api/ai/*` routes, configure `GEMINI_API_KEY` as a server environment variable.

---

## Project Structure

```text
server.ts                                  # Express server (port 3000) + Vite middleware + /api/ai/* Gemini proxy
src/
├── App.tsx                                # Role router, Overview mode, & Admin/Front-Desk Outlet Switcher
├── index.css                              # Tailwind CSS v4 setup, design tokens, & OTP shake animation
├── utils/
│   ├── OTPAlgo.ts                         # 8-digit numeric OTP generation/validation & email regex
│   ├── timeFormat.ts                      # Asia/Manila (PHT) date, clock, & TimerEndDisplay helpers
│   └── pdfReport.ts                       # jsPDF Financial Analysis & Events Contract PDF generators
├── types/
│   └── index.ts                           # Master, 10 outlet child tables, Borrow, DepositSlip, & Calendar types
├── db/
│   ├── initialData.ts                     # Seed users, outlets, F&B menu catalog, and sample records
│   └── store.ts                           # Relational store, occupancy engine, upfront locks, borrow/reimburse, MySQL/PHP DDL
└── components/
    ├── auth/
    │   ├── LoginView.tsx                  # Unified sign-in, registration, Forgot Password, & Overview Log-in
    │   ├── ForgotPasswordView.tsx         # Email verification step for password recovery
    │   ├── OTPConfirmationView.tsx        # 8-digit OTP entry w/ 2s shake error & password reset form
    │   └── PendingApprovalView.tsx        # Pending account status screen
    ├── overview/
    │   └── ReadOnlyDashboard.tsx          # General View read-only Rolling Timers, Space Availability, & Calendar
    ├── reservations/
    │   └── ReservationsDashboard.tsx      # Calendar, Reservations List (Cancel/Re-book), & Pay-Later creation
    ├── admin/
    │   ├── SuperAdminDashboard.tsx        # Super-Admin console (All outlets, Approvals/Delete, Deposit Slips)
    │   ├── AdminDashboard.tsx             # Front-Desk Staff Portal (Dashboard + Master Ledger w/ Privacy Eye)
    │   └── FrontDeskKpiSection.tsx        # Rolling timer & alert cards (PHT) + KPI metrics & SVG visualizations
    ├── accountant/
    │   ├── AccountantDashboard.tsx        # Dashboard + Master Ledger, Cash Confirm, Approvals, Outlets, Borrow Money
    │   └── AccountantAiViews.tsx          # Cash Deposit Validation, Financial Analysis, Forecasting, Decision Advisor
    ├── outlets/
    │   ├── OutletWorkspace.tsx            # Outlet dashboard, Space Availability, CentralizedCalendar, Pay Balance
    │   ├── OutletTransactionForm.tsx      # Outlet-specific forms, availability filtering, & Events 11-field contract
    │   └── PosTerminal.tsx                # F&B POS terminal (Full Payment, SC/PWD Pax & Valid ID formula)
    └── common/
        ├── SpaceAvailabilityBoard.tsx     # Live Available/Occupied board across managed spaces
        ├── CentralizedCalendar.tsx        # FullCalendar v7 multi-outlet sync calendar (excludes Reservations & borrows)
        ├── GlobalTimerAlertOverlay.tsx    # Global Admin/Front-Desk expired timer blocking alert overlay
        ├── SidebarShell.tsx               # Responsive desktop rail + mobile drawer with dividers
        ├── TransactionDetailsModal.tsx    # Universal Eye modal (PHT time, split payments, Events PDF export)
        ├── PaymentWorkflowModals.tsx      # Initial Cash notice/void & Pay Balance mode switcher
        ├── StatTile.tsx                   # KPI stat card
        ├── StatusChip.tsx                 # Paid / Pending / Void status badge
        ├── QrPhModal.tsx                  # Interactive QR Ph modal supporting two-step down payments & void
        ├── ReceiptModal.tsx               # Printable kitchen & order ticket modal
        └── ProfileModal.tsx               # Active user profile details
```
