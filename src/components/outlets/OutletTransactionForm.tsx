import React, { useState, useMemo, useEffect } from 'react';
import {
  Outlet,
  OutletSlug,
  PaymentArrangement,
  PaymentChannel,
  User,
  HostelRoomType,
  BilliardsPlace,
  KtvRoomChoice,
  KtvPackageType,
  ParkingVehicleType,
  GymServiceCategory,
  GymClientStatus,
  EventsVenueChoice,
  SpaceUnitStatus,
} from '../../types';
import {
  store,
  calculateDiscountBreakdown,
  TIMED_OUTLET_SLUGS,
  SPACE_MANAGED_OUTLETS,
  isUpfrontTimedOutlet,
} from '../../db/store';
import { isValidEmail } from '../../utils/OTPAlgo';
import { downloadEventContractPdf } from '../../utils/pdfReport';
import {
  formatDateTimeManila,
  formatTimerEndManila,
  getManilaNowTimeString,
  getManilaTodayDateString,
  manilaDateTimeToIso,
} from '../../utils/timeFormat';
import { AlertTriangle, Calendar, Clock, Check, FileDown, Lock } from 'lucide-react';

interface OutletTransactionFormProps {
  outlet: Outlet;
  user: User;
  initialDate?: string;
  initialTime?: string;
  scopedOutletSlug?: OutletSlug | null;
  onSuccess: (newTxId: string, channel: PaymentChannel, arrangement: PaymentArrangement) => void;
  onCancel: () => void;
}

const SCHEDULE_PICKER_OUTLETS = new Set([
  'pickleball',
  'pool',
  'ktv',
  'billiards',
  'tabletennis',
  'parking',
]);

const HOSTEL_ROOM_RATES: Record<HostelRoomType, number> = {
  '2 Single Bed': 1680,
  'Queen Size Bed': 2800,
  'King Size Bed': 3136,
  'Suite Room - Overlooking': 4480,
};

const HOSTEL_AMENITIES = [
  'Swimming pool',
  'Billiards',
  'Table tennis',
  'Jacuzzi',
  'Sauna',
];

const KTV_PACKAGE_LABELS: Record<KtvPackageType, string> = {
  'Custom Hourly': 'Custom Hourly (₱1,000/hr)',
  'KTV 1 & 2 Package': 'KTV 1 & 2 - 3 hours (₱1,000/hr) + ₱5,000 consumable (10-15 pax)',
  'KTV Suite 4 Package': 'KTV Suite 4 - 3 hours (₱1,000/hr) + ₱15,000 consumable (20-25 pax)',
};

const EVENTS_VENUES: EventsVenueChoice[] = [
  'KTV1',
  'KTV2',
  'KTV4',
  'Billiards',
  'Spin Room',
  'Dine-in Area',
];

const EVENTS_CATEGORIES = [
  'Private Function',
  'Corporate Event',
  'Pre-Christmas Party',
  'Concert',
  'TV Show Location',
  'Indie Film Shoot',
  'Commercial Shoot',
];

const GYM_ANNUAL_INCLUSIONS = [
  '1 Year Membership',
  'Free use of locker',
  'Can avail the monthly sessions',
  'Access of Swimming Pool',
];

const GYM_SESSION_INCLUSIONS = [
  'Coach/Trainer (1 hour)',
  'Circuit (Program by Coach)',
  'Free Use of Gym Equipment (After Training)',
  'Free use of Shower room',
  'Free Use of Locker',
];

type GymMonthlyOption = 'Monthly Unlimited' | '12 Sessions Boxing' | '12 Sessions Muay Thai';
type GymSessionProgram = 'Boxing' | 'Muay Thai';

function computeGymPricing(params: {
  category: GymServiceCategory;
  monthlyOption: GymMonthlyOption;
  sessionProgram: GymSessionProgram;
  clientStatus: GymClientStatus;
}): {
  price: number;
  planLabel: string;
  trainerProgram: string;
  inclusions: string[];
  serviceSummary: string;
} {
  const { category, monthlyOption, sessionProgram, clientStatus } = params;

  if (category === 'Annual Membership') {
    return {
      price: 1600,
      planLabel: 'Annual Membership',
      trainerProgram: 'Full Facility Access',
      inclusions: GYM_ANNUAL_INCLUSIONS,
      serviceSummary: 'Annual Membership (1 Year)',
    };
  }

  if (category === 'Monthly Package') {
    if (monthlyOption === 'Monthly Unlimited') {
      return {
        price: 3500,
        planLabel: 'Monthly Unlimited',
        trainerProgram: 'General Fitness Unlimited',
        inclusions: ['1 Month Unlimited Gym Access', 'Free use of locker'],
        serviceSummary: 'Monthly Package · Monthly Unlimited',
      };
    }
    if (monthlyOption === '12 Sessions Boxing') {
      return {
        price: 2000,
        planLabel: '12 Sessions Boxing (1 Month)',
        trainerProgram: 'Boxing',
        inclusions: GYM_SESSION_INCLUSIONS,
        serviceSummary: 'Monthly Package · 12 Sessions Boxing (1 Month)',
      };
    }
    return {
      price: 5000,
      planLabel: '12 Sessions Muay Thai (1 Month)',
      trainerProgram: 'Muay Thai',
      inclusions: GYM_SESSION_INCLUSIONS,
      serviceSummary: 'Monthly Package · 12 Sessions Muay Thai (1 Month)',
    };
  }

  if (category === 'Per-Session Training') {
    const isBoxing = sessionProgram === 'Boxing';
    const rateMap: Record<GymClientStatus, number> = isBoxing
      ? { Member: 200, 'Non-Member': 250, 'Student (Member)': 150, 'Student (Non-Member)': 200 }
      : { Member: 300, 'Non-Member': 400, 'Student (Member)': 300, 'Student (Non-Member)': 350 };
    return {
      price: rateMap[clientStatus],
      planLabel: `${sessionProgram} Session (${clientStatus})`,
      trainerProgram: sessionProgram,
      inclusions: GYM_SESSION_INCLUSIONS,
      serviceSummary: `Per-Session · ${sessionProgram} (${clientStatus})`,
    };
  }

  const selfRateMap: Record<GymClientStatus, number> = {
    Member: 100,
    'Non-Member': 150,
    'Student (Member)': 100,
    'Student (Non-Member)': 100,
  };
  return {
    price: selfRateMap[clientStatus],
    planLabel: `Self Train Session (${clientStatus})`,
    trainerProgram: 'Self Training',
    inclusions: ['Gym Floor Equipment Access', 'Free use of locker'],
    serviceSummary: `Self Train Session (${clientStatus})`,
  };
}

export const OutletTransactionForm: React.FC<OutletTransactionFormProps> = ({
  outlet,
  user,
  initialDate,
  initialTime,
  scopedOutletSlug = null,
  onSuccess,
  onCancel,
}) => {
  const isTimedOutlet = TIMED_OUTLET_SLUGS.includes(outlet.slug);
  const isUpfrontLocked = isUpfrontTimedOutlet(outlet.slug);
  const isSpaceManaged = SPACE_MANAGED_OUTLETS.includes(outlet.slug);
  const hasSchedulePicker = SCHEDULE_PICKER_OUTLETS.has(outlet.slug);
  const canPayLater = user.role === 'reservations' && !isUpfrontLocked && outlet.slug !== 'events';

  const todayManila = getManilaTodayDateString();
  const [scheduleDate, setScheduleDate] = useState<string>(() => initialDate || todayManila);
  const [scheduleTime, setScheduleTime] = useState<string>(
    () => initialTime || getManilaNowTimeString()
  );
  const [timerMinutes, setTimerMinutes] = useState<number>(outlet.slug === 'ktv' ? 180 : 60);

  const [customerName, setCustomerName] = useState('');
  const [discountApplied, setDiscountApplied] = useState<boolean>(false);
  const [paymentArrangement, setPaymentArrangement] = useState<PaymentArrangement>('Full Payment');
  const [downPaymentAmount, setDownPaymentAmount] = useState<number>(0);
  const [paymentChannel, setPaymentChannel] = useState<PaymentChannel>('QRPh');
  const lockedCashReceiver = user.name;
  const [formError, setFormError] = useState<string | null>(null);

  // 1. Billiards
  const [billiardsPlace, setBilliardsPlace] = useState<BilliardsPlace>(
    () => (store.getAvailableUnits('billiards')[0] as BilliardsPlace) || 'Without Aircon (₱200/hr)'
  );
  const [billiardsHours, setBilliardsHours] = useState<number>(1);

  // 2. Pickleball
  const [court, setCourt] = useState<'Al Fresco (Ground Floor)' | 'Indoor (2nd Floor)'>(
    () =>
      (store.getAvailableUnits('pickleball')[0] as
        | 'Al Fresco (Ground Floor)'
        | 'Indoor (2nd Floor)') || 'Al Fresco (Ground Floor)'
  );
  const [pax, setPax] = useState<number>(2);
  const [pickleHours, setPickleHours] = useState<number>(1);
  const [paddleRent, setPaddleRent] = useState<number>(2);
  const [ballRent, setBallRent] = useState<number>(1);

  // 3. Table Tennis
  const [ttTable, setTtTable] = useState<'Table 1' | 'Table 2' | 'Table 3'>(
    () =>
      (store.getAvailableUnits('tabletennis')[0] as 'Table 1' | 'Table 2' | 'Table 3') ||
      'Table 1'
  );
  const [ttHours, setTtHours] = useState<number>(1);

  // 4. Parking
  const [plateNumber, setPlateNumber] = useState<string>('');
  const [vehicleType, setVehicleType] = useState<ParkingVehicleType>('Car');
  const [customVehicleName, setCustomVehicleName] = useState<string>('');
  const [customWheels, setCustomWheels] = useState<2 | 4>(4);
  const [parkingType, setParkingType] = useState<'Day' | 'Night' | 'Overnight'>('Day');
  const [isCheckedInGuest, setIsCheckedInGuest] = useState<boolean>(false);

  // 5. KTV
  const [ktvRoom, setKtvRoom] = useState<KtvRoomChoice>(
    () => (store.getAvailableUnits('ktv')[0] as KtvRoomChoice) || 'Room 1'
  );
  const [ktvPackageType, setKtvPackageType] = useState<KtvPackageType>('KTV 1 & 2 Package');
  const [ktvPax, setKtvPax] = useState<number>(12);
  const [ktvHours, setKtvHours] = useState<number>(3);

  // 6. Swimming Pool
  const [poolGuestType, setPoolGuestType] = useState<'Walk-in' | 'Hotel Guest'>('Walk-in');
  const [adults, setAdults] = useState<number>(2);
  const [children, setChildren] = useState<number>(1);
  const [visitDay, setVisitDay] = useState<string>('Wednesday');

  // 7. Hostel (with checkInTime / checkOutTime)
  const defaultHostelCheckIn = initialDate || todayManila;
  const defaultHostelCheckOut = useMemo(() => {
    const baseMs = new Date(`${defaultHostelCheckIn}T12:00:00+08:00`).getTime();
    return Number.isNaN(baseMs)
      ? new Date(Date.now() + 86400_000).toISOString().split('T')[0]
      : getManilaTodayDateString(new Date(baseMs + 86400_000));
  }, [defaultHostelCheckIn]);

  const [roomType, setRoomType] = useState<HostelRoomType>(
    () => (store.getAvailableUnits('hostel')[0] as HostelRoomType) || '2 Single Bed'
  );
  const [bookingSource, setBookingSource] = useState<'Walk-in' | 'Agoda' | 'Traveloka'>('Walk-in');
  const [checkIn, setCheckIn] = useState<string>(defaultHostelCheckIn);
  const [checkInTime, setCheckInTime] = useState<string>(() => initialTime || '14:00');
  const [checkOut, setCheckOut] = useState<string>(defaultHostelCheckOut);
  const [checkOutTime, setCheckOutTime] = useState<string>('12:00');
  const [amenities, setAmenities] = useState<string>('Swimming pool');

  // 8. Events & Location Rentals (Revision 004 Rework — 11 inputs + PDF Contract + ₱0.00 record)
  const [contactPerson, setContactPerson] = useState<string>('');
  const [eventPax, setEventPax] = useState<number>(40);
  const [mobileNumber, setMobileNumber] = useState<string>('');
  const [emailAddress, setEmailAddress] = useState<string>('');
  const [eventTitle, setEventTitle] = useState<string>('');
  const [timeRangeStart, setTimeRangeStart] = useState<string>(() => initialTime || '18:00');
  const [timeRangeEnd, setTimeRangeEnd] = useState<string>('22:00');
  const [specificTimeStart, setSpecificTimeStart] = useState<string>(() => initialTime || '18:00');
  const [eventDate, setEventDate] = useState<string>(() => initialDate || todayManila);
  const [eventVenue, setEventVenue] = useState<EventsVenueChoice>('Dine-in Area');
  const [eventCategory, setEventCategory] = useState<string>('Private Function');
  const [fnbItemsRaw, setFnbItemsRaw] = useState<string>(
    'Barkada Platter, Crispy Pata, Pitchers of Iced Tea'
  );

  // 9. Gym
  const [age, setAge] = useState<number>(24);
  const [membershipStart, setMembershipStart] = useState<string>(() => initialDate || todayManila);
  const [gymCategory, setGymCategory] = useState<GymServiceCategory>('Per-Session Training');
  const [gymMonthlyOption, setGymMonthlyOption] = useState<GymMonthlyOption>('Monthly Unlimited');
  const [gymSessionProgram, setGymSessionProgram] = useState<GymSessionProgram>('Boxing');
  const [gymClientStatus, setGymClientStatus] = useState<GymClientStatus>('Member');

  // Custom generic outlet amount
  const [customAmount, setCustomAmount] = useState<number>(500);

  // Schedule calculation (> submitNow + 5 minutes = future scheduled reservation)
  const scheduledIso = useMemo(() => {
    if (outlet.slug === 'hostel') {
      return manilaDateTimeToIso(checkIn, checkInTime || '14:00');
    }
    if (outlet.slug === 'events') {
      return manilaDateTimeToIso(eventDate, specificTimeStart || timeRangeStart || '10:00');
    }
    return manilaDateTimeToIso(scheduleDate, scheduleTime);
  }, [outlet.slug, checkIn, checkInTime, eventDate, specificTimeStart, timeRangeStart, scheduleDate, scheduleTime]);

  const isFutureSchedule = useMemo(
    () => new Date(scheduledIso).getTime() > Date.now() + 5 * 60_000,
    [scheduledIso]
  );

  // Time-window space occupancy evaluation
  const [spaceOccupancy, setSpaceOccupancy] = useState<SpaceUnitStatus[]>(() =>
    store.getSpaceOccupancy(outlet.slug)
  );

  useEffect(() => {
    const refresh = () => {
      if (!isSpaceManaged) {
        setSpaceOccupancy([]);
        return;
      }
      if (outlet.slug === 'hostel') {
        const wStart = new Date(manilaDateTimeToIso(checkIn, checkInTime || '14:00')).getTime();
        const rawEnd = new Date(manilaDateTimeToIso(checkOut, checkOutTime || '12:00')).getTime();
        const wEnd = rawEnd > wStart ? rawEnd : wStart + 22 * 60 * 60_000;
        setSpaceOccupancy(store.getSpaceOccupancyForWindow('hostel', wStart, wEnd));
        return;
      }
      const wStart = new Date(scheduledIso).getTime();
      const durationMs = (isTimedOutlet ? Math.max(1, timerMinutes) : 60) * 60_000;
      if (wStart > Date.now() + 5 * 60_000) {
        setSpaceOccupancy(
          store.getSpaceOccupancyForWindow(outlet.slug, wStart, wStart + durationMs)
        );
      } else {
        setSpaceOccupancy(store.getSpaceOccupancy(outlet.slug));
      }
    };
    refresh();
    const unsub = store.subscribe(refresh);
    const interval = window.setInterval(refresh, 5000);
    return () => {
      unsub();
      window.clearInterval(interval);
    };
  }, [
    outlet.slug,
    isSpaceManaged,
    isTimedOutlet,
    scheduledIso,
    timerMinutes,
    checkIn,
    checkInTime,
    checkOut,
    checkOutTime,
  ]);

  const availableUnits = useMemo(
    () => spaceOccupancy.filter((u) => u.status === 'available').map((u) => u.unitName),
    [spaceOccupancy]
  );
  const occupiedUnits = useMemo(
    () => spaceOccupancy.filter((u) => u.status === 'occupied'),
    [spaceOccupancy]
  );
  const allUnitsOccupied = isSpaceManaged && availableUnits.length === 0;

  // Sync selected space unit if live availability changes
  useEffect(() => {
    if (availableUnits.length === 0) return;
    if (outlet.slug === 'pickleball' && !availableUnits.includes(court)) {
      setCourt(availableUnits[0] as 'Al Fresco (Ground Floor)' | 'Indoor (2nd Floor)');
    }
    if (outlet.slug === 'billiards' && !availableUnits.includes(billiardsPlace)) {
      setBilliardsPlace(availableUnits[0] as BilliardsPlace);
    }
    if (outlet.slug === 'tabletennis' && !availableUnits.includes(ttTable)) {
      setTtTable(availableUnits[0] as 'Table 1' | 'Table 2' | 'Table 3');
    }
    if (outlet.slug === 'ktv' && !availableUnits.includes(ktvRoom)) {
      setKtvRoom(availableUnits[0] as KtvRoomChoice);
    }
    if (outlet.slug === 'hostel' && !availableUnits.includes(roomType)) {
      setRoomType(availableUnits[0] as HostelRoomType);
    }
  }, [outlet.slug, availableUnits, court, billiardsPlace, ttTable, ktvRoom, roomType]);

  // Enforce Full Payment or Reservation on upfront timed outlets
  useEffect(() => {
    if (
      isUpfrontLocked &&
      paymentArrangement !== 'Full Payment' &&
      paymentArrangement !== 'Reservation'
    ) {
      setPaymentArrangement('Full Payment');
    }
  }, [isUpfrontLocked, paymentArrangement]);

  const autoDateTime = new Date().toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

  const numberOfNights = useMemo(() => {
    const start = new Date(checkIn).getTime();
    const end = new Date(checkOut).getTime();
    if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 1;
    return Math.max(1, Math.round((end - start) / 86400_000));
  }, [checkIn, checkOut]);

  const gymPricing = useMemo(
    () =>
      computeGymPricing({
        category: gymCategory,
        monthlyOption: gymMonthlyOption,
        sessionProgram: gymSessionProgram,
        clientStatus: gymClientStatus,
      }),
    [gymCategory, gymMonthlyOption, gymSessionProgram, gymClientStatus]
  );

  const parsedFnbItems = useMemo(
    () =>
      fnbItemsRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    [fnbItemsRaw]
  );

  const computed = useMemo(() => {
    switch (outlet.slug) {
      case 'billiards': {
        const hourlyRate = billiardsPlace.includes('400') ? 400 : 200;
        const hrs = Math.max(1, billiardsHours);
        return {
          sellingPrice: hourlyRate * hrs,
          hourlyRate,
          serviceLabel: `${billiardsPlace} · ${hrs} ${hrs === 1 ? 'Hour' : 'Hours'}`,
        };
      }
      case 'pickleball': {
        const p = Math.max(1, pax);
        const h = Math.max(1, pickleHours);
        const hourlyRate = 150 * p;
        const sellingPrice =
          hourlyRate * h + Math.max(0, paddleRent) * 100 + Math.max(0, ballRent) * 50;
        return {
          sellingPrice,
          hourlyRate,
          serviceLabel: `${court} · ${p} Pax · ${h}h (${paddleRent} Paddles, ${ballRent} Balls)`,
        };
      }
      case 'tabletennis': {
        const hourlyRate = 250;
        const hrs = Math.max(1, ttHours);
        return {
          sellingPrice: hourlyRate * hrs,
          hourlyRate,
          serviceLabel: `${ttTable} · ${hrs} ${hrs === 1 ? 'Hour' : 'Hours'} (₱250/hr)`,
        };
      }
      case 'parking': {
        const wheels: 2 | 4 =
          vehicleType === 'Others'
            ? customWheels
            : vehicleType === 'Motorcycle' || vehicleType === 'Tricycle'
            ? 2
            : 4;
        const fee = isCheckedInGuest ? 0 : wheels === 4 ? 50 : 30;
        const vehicleDisplay =
          vehicleType === 'Others' ? customVehicleName.trim() || 'Other Vehicle' : vehicleType;
        return {
          sellingPrice: fee,
          hourlyRate: null,
          wheels,
          serviceLabel: isCheckedInGuest
            ? `${vehicleDisplay} (${wheels} wheels) · Checked-in Guest (Free)`
            : `${vehicleDisplay} (${wheels} wheels) · ${parkingType} Parking`,
        };
      }
      case 'ktv': {
        const hrs = Math.max(1, ktvHours);
        const hourlyRate = 1000;
        const consumable =
          ktvPackageType === 'KTV 1 & 2 Package'
            ? 5000
            : ktvPackageType === 'KTV Suite 4 Package'
            ? 15000
            : 0;
        const sellingPrice = consumable + hourlyRate * hrs;
        return {
          sellingPrice,
          hourlyRate,
          consumable,
          serviceLabel: `${ktvRoom} · ${ktvPackageType} (${hrs}h · ${ktvPax} pax)`,
        };
      }
      case 'pool': {
        const sellingPrice =
          poolGuestType === 'Hotel Guest'
            ? 0
            : Math.max(0, adults) * 300 + Math.max(0, children) * 150;
        return {
          sellingPrice,
          hourlyRate: null,
          serviceLabel:
            poolGuestType === 'Hotel Guest'
              ? 'Hotel Guest Pool Access (Complimentary)'
              : `Walk-in Pool (${adults} Adults, ${children} Children)`,
        };
      }
      case 'hostel': {
        const rate = HOSTEL_ROOM_RATES[roomType];
        const sellingPrice = rate * numberOfNights;
        return {
          sellingPrice,
          hourlyRate: null,
          rate,
          serviceLabel: `${roomType} · ${numberOfNights} ${numberOfNights === 1 ? 'Night' : 'Nights'} (${bookingSource})`,
        };
      }
      case 'gym': {
        return {
          sellingPrice: gymPricing.price,
          hourlyRate: null,
          serviceLabel: gymPricing.serviceSummary,
        };
      }
      case 'events': {
        return {
          sellingPrice: 0,
          hourlyRate: null,
          serviceLabel: `${eventVenue} · ${eventTitle.trim() || 'Event Contract'} (${eventPax} pax)`,
        };
      }
      default: {
        return {
          sellingPrice: Math.max(0, customAmount),
          hourlyRate: null,
          serviceLabel: `${outlet.name} Service`,
        };
      }
    }
  }, [
    outlet.slug,
    outlet.name,
    billiardsPlace,
    billiardsHours,
    court,
    pax,
    pickleHours,
    paddleRent,
    ballRent,
    ttTable,
    ttHours,
    vehicleType,
    customVehicleName,
    customWheels,
    parkingType,
    isCheckedInGuest,
    ktvRoom,
    ktvPackageType,
    ktvPax,
    ktvHours,
    poolGuestType,
    adults,
    children,
    roomType,
    numberOfNights,
    bookingSource,
    gymPricing,
    eventVenue,
    eventTitle,
    eventPax,
    customAmount,
  ]);

  const { discount, totalAmount } = calculateDiscountBreakdown(
    computed.sellingPrice,
    outlet.slug === 'events' ? false : discountApplied
  );

  const isDeferredArrangement =
    paymentArrangement === 'Pay Later' || paymentArrangement === 'Reservation';

  const clampedDownPayment =
    paymentArrangement === 'Down Payment'
      ? Math.min(totalAmount, Math.max(0, downPaymentAmount))
      : isDeferredArrangement
      ? 0
      : paymentChannel === 'Cash'
      ? totalAmount
      : 0;

  const balanceDue = Math.max(0, Math.round((totalAmount - clampedDownPayment) * 100) / 100);
  const willBePaidImmediately =
    outlet.slug !== 'events' &&
    !isDeferredArrangement &&
    (totalAmount === 0 ||
      (paymentChannel === 'Cash' && paymentArrangement === 'Full Payment' && !isUpfrontLocked));

  const handleDownloadEventContract = () => {
    setFormError(null);
    if (!contactPerson.trim() || !eventTitle.trim()) {
      setFormError('Please enter Contact Person and Event Title before downloading the contract.');
      return;
    }
    if (emailAddress.trim() && !isValidEmail(emailAddress)) {
      setFormError('Please enter a valid Email Address.');
      return;
    }
    downloadEventContractPdf({
      contactPerson: contactPerson.trim(),
      pax: Math.max(1, eventPax),
      mobileNumber: mobileNumber.trim() || '—',
      emailAddress: emailAddress.trim() || '—',
      eventTitle: eventTitle.trim(),
      timeRangeStart,
      timeRangeEnd,
      specificTimeStart,
      eventDate,
      venue: eventVenue,
      category: eventCategory,
      fnbItems: parsedFnbItems,
      handledBy: user.name,
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (allUnitsOccupied) {
      setFormError('All units/rooms for this outlet are currently occupied.');
      return;
    }

    const accessCheck = store.verifyOutletWriteAccess({
      actorId: user.id,
      actorRole: user.role,
      actorOutletId: user.outletId,
      targetOutletSlug: outlet.slug,
      activeContextOutletSlug: scopedOutletSlug,
    });
    if (!accessCheck.allowed) {
      setFormError(accessCheck.error || 'Access denied for this outlet.');
      return;
    }

    if (outlet.slug === 'events') {
      if (!contactPerson.trim() || !eventTitle.trim() || !mobileNumber.trim()) {
        setFormError('Contact Person, Event Title, and Mobile Number are required.');
        return;
      }
      if (!isValidEmail(emailAddress)) {
        setFormError('Please enter a valid email address for the event contract.');
        return;
      }

      try {
        const createdEventTx = store.createTransaction({
          outletSlug: 'events',
          outletName: outlet.name,
          outletService: computed.serviceLabel,
          customerName: contactPerson.trim(),
          employeeHandler: user.name,
          employeeId: user.id,
          cashReceivedBy: null,
          transactionAmount: 0,
          discountApplied: false,
          paymentArrangement: 'Pay Later',
          paymentChannel: 'Cash',
          activeContextOutletSlug: scopedOutletSlug,
          childTableData: {
            contactPerson: contactPerson.trim(),
            pax: Math.max(1, eventPax),
            mobileNumber: mobileNumber.trim(),
            emailAddress: emailAddress.trim(),
            eventTitle: eventTitle.trim(),
            timeRangeStart,
            timeRangeEnd,
            specificTimeStart,
            eventDate,
            venue: eventVenue,
            category: eventCategory,
            fnbItems: parsedFnbItems,
            fnbItemsRaw,
          },
        });
        onSuccess(createdEventTx.transactionID, 'Cash', 'Pay Later');
      } catch (err: any) {
        setFormError(err?.message || 'Unable to create event booking.');
      }
      return;
    }

    let childData: Record<string, any> = {};
    switch (outlet.slug) {
      case 'billiards':
        childData = {
          place: billiardsPlace,
          hourlyRate: computed.hourlyRate,
          hours: Math.max(1, billiardsHours),
        };
        break;
      case 'pickleball':
        childData = {
          court,
          pax: Math.max(1, pax),
          hours: Math.max(1, pickleHours),
          paddleRent: Math.max(0, paddleRent),
          ballRent: Math.max(0, ballRent),
        };
        break;
      case 'tabletennis':
        childData = {
          tableNo: ttTable,
          hourlyRate: 250,
          hours: Math.max(1, ttHours),
        };
        break;
      case 'parking':
        childData = {
          plateNumber: plateNumber.trim().toUpperCase() || 'UNREGISTERED',
          vehicleType,
          customVehicleName: vehicleType === 'Others' ? customVehicleName.trim() : undefined,
          wheelCount: (computed as any).wheels || 4,
          parkingType,
          isCheckedInGuest,
        };
        break;
      case 'ktv':
        childData = {
          room: ktvRoom,
          packageType: ktvPackageType,
          packageConsumable: (computed as any).consumable || 0,
          pax: Math.max(1, ktvPax),
          hours: Math.max(1, ktvHours),
          hourlyRate: 1000,
          package: KTV_PACKAGE_LABELS[ktvPackageType],
        };
        break;
      case 'pool':
        childData = {
          guestType: poolGuestType,
          adults: Math.max(0, adults),
          children: Math.max(0, children),
          isHostelGuest: poolGuestType === 'Hotel Guest',
          visitDay,
        };
        break;
      case 'hostel':
        childData = {
          roomType,
          roomRatePerNight: (computed as any).rate || 1680,
          bookingSource,
          checkIn,
          checkInTime,
          checkOut,
          checkOutTime,
          numberOfNights,
          amenities,
          vatIncluded: true,
        };
        break;
      case 'gym':
        childData = {
          age,
          membershipStart,
          serviceCategory: gymCategory,
          membershipType: gymClientStatus,
          plan: gymPricing.planLabel,
          clientStatus: gymClientStatus,
          trainerProgram: gymPricing.trainerProgram,
          inclusions: gymPricing.inclusions,
        };
        break;
      default:
        childData = { notes: `${outlet.name} entry` };
        break;
    }

    const effectiveArrangement: PaymentArrangement = isUpfrontLocked
      ? paymentArrangement === 'Reservation'
        ? 'Reservation'
        : 'Full Payment'
      : paymentArrangement;
    const isDeferredEffective =
      effectiveArrangement === 'Pay Later' || effectiveArrangement === 'Reservation';
    const deferCashSettlement =
      isUpfrontLocked && effectiveArrangement === 'Full Payment' && paymentChannel === 'Cash';

    try {
      const createdTx = store.createTransaction({
        outletSlug: outlet.slug,
        outletName: outlet.name,
        outletService: computed.serviceLabel,
        customerName:
          outlet.slug === 'parking'
            ? plateNumber.trim().toUpperCase() || 'Walk-in Vehicle'
            : customerName.trim() || 'Walk-in Guest',
        employeeHandler: user.name,
        employeeId: user.id,
        cashReceivedBy: isDeferredEffective
          ? null
          : paymentChannel === 'Cash'
          ? lockedCashReceiver
          : null,
        transactionAmount: computed.sellingPrice,
        discountApplied,
        paymentArrangement: effectiveArrangement,
        paymentChannel,
        downPaymentAmount:
          effectiveArrangement === 'Down Payment' ? clampedDownPayment : undefined,
        deferCashSettlement,
        hourlyRate: computed.hourlyRate,
        timerDurationMinutes: isTimedOutlet ? Math.max(1, timerMinutes) : null,
        scheduledAt: hasSchedulePicker
          ? scheduledIso
          : outlet.slug === 'gym'
          ? manilaDateTimeToIso(membershipStart, initialTime || getManilaNowTimeString())
          : undefined,
        activeContextOutletSlug: scopedOutletSlug,
        childTableData: childData,
      });

      onSuccess(createdTx.transactionID, paymentChannel, effectiveArrangement);
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save transaction.');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Top Page Title Row */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#1A1A1A]">
            {outlet.slug === 'events' ? 'Book event & location contract' : 'Create transaction'}
          </h1>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-xl bg-white border border-gray-300 text-xs font-semibold text-[#1A1A1A] hover:bg-gray-50 transition-colors cursor-pointer min-h-[40px]"
        >
          Cancel
        </button>
      </div>

      {allUnitsOccupied && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-900 text-xs font-semibold flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
          <div>
            {isFutureSchedule
              ? `All ${outlet.name} units are already reserved during this selected schedule window. Pick another date or start time.`
              : `All ${outlet.name} units are currently occupied. Finish an active timer/stay or choose a future date & time slot.`}
          </div>
        </div>
      )}

      {isSpaceManaged && occupiedUnits.length > 0 && !allUnitsOccupied && (
        <div className="p-3.5 rounded-xl bg-[#FFE27A]/45 border border-[#1A1A1A]/15 text-xs text-[#1A1A1A] flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-bold">
            {isFutureSchedule
              ? 'Reserved during selected slot (filtered from selector):'
              : 'Currently occupied (filtered from selector):'}
          </span>
          {occupiedUnits.map((u) => (
            <span key={u.unitName} className="font-mono text-[11px] text-[#1A1A1A]/85">
              {u.unitName} ({u.occupiedBy || 'Guest'}
              {u.endsAt ? ` · ${formatTimerEndManila(u.endsAt)}` : ''})
            </span>
          ))}
        </div>
      )}

      {formError && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
          {formError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Card */}
        <div className="lg:col-span-8 bg-white rounded-2xl p-6 border border-gray-200/90 space-y-5">
          <h2 className="text-sm font-bold text-[#1A1A1A]">
            {outlet.slug === 'events' ? 'Event contract details (11 required specs)' : 'Transaction details'}
          </h2>

          {/* EVENTS REWORKED FORM (Revision 004) */}
          {outlet.slug === 'events' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                    1. Contact person *
                  </label>
                  <input
                    type="text"
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    placeholder="Full name of client"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs text-[#1A1A1A] outline-none focus:border-[#1A1A1A]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                    2. Number of pax *
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="1000"
                    value={eventPax}
                    onChange={(e) => setEventPax(Math.max(1, Number(e.target.value)))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-bold tabular-nums outline-none focus:border-[#1A1A1A]"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                    3. Mobile number *
                  </label>
                  <input
                    type="tel"
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="0917-000-0000"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-mono text-[#1A1A1A] outline-none focus:border-[#1A1A1A]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                    4. Email address *
                  </label>
                  <input
                    type="email"
                    value={emailAddress}
                    onChange={(e) => setEmailAddress(e.target.value)}
                    placeholder="client@company.com"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs text-[#1A1A1A] outline-none focus:border-[#1A1A1A]"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                    5. Event title *
                  </label>
                  <input
                    type="text"
                    value={eventTitle}
                    onChange={(e) => setEventTitle(e.target.value)}
                    placeholder="e.g. Antipolo Tech Year-End Dinner"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs text-[#1A1A1A] outline-none focus:border-[#1A1A1A]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                    8. Event date *
                  </label>
                  <input
                    type="date"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs outline-none focus:border-[#1A1A1A]"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                    6a. Time range start *
                  </label>
                  <input
                    type="time"
                    value={timeRangeStart}
                    onChange={(e) => setTimeRangeStart(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-300 text-xs tabular-nums"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                    6b. Time range end *
                  </label>
                  <input
                    type="time"
                    value={timeRangeEnd}
                    onChange={(e) => setTimeRangeEnd(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-300 text-xs tabular-nums"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                    7. Specific call time start *
                  </label>
                  <input
                    type="time"
                    value={specificTimeStart}
                    onChange={(e) => setSpecificTimeStart(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-300 text-xs tabular-nums"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                    9. Venue / space *
                  </label>
                  <select
                    value={eventVenue}
                    onChange={(e) => setEventVenue(e.target.value as EventsVenueChoice)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs bg-white text-[#1A1A1A]"
                  >
                    {EVENTS_VENUES.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                    10. Event category *
                  </label>
                  <select
                    value={eventCategory}
                    onChange={(e) => setEventCategory(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs bg-white text-[#1A1A1A]"
                  >
                    {EVENTS_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                  11. F&amp;B items &amp; contract notes (comma-separated)
                </label>
                <textarea
                  rows={2}
                  value={fnbItemsRaw}
                  onChange={(e) => setFnbItemsRaw(e.target.value)}
                  placeholder="e.g. Barkada Platter, Crispy Pata, Pitchers of Iced Tea"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs text-[#1A1A1A] outline-none focus:border-[#1A1A1A]"
                />
              </div>

              <div className="pt-2 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
                <div className="text-[11px] text-gray-500">
                  Recorded date &amp; time: <span className="font-semibold text-[#1A1A1A]">{autoDateTime}</span>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadEventContract}
                  className="px-4 py-2 rounded-xl bg-white border border-gray-300 hover:bg-gray-50 text-xs font-bold text-[#1A1A1A] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  Download PDF Contract
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Revision 005: Date & Time Schedule Picker for Pickleball, Pool, KTV, Billiards, Table Tennis, Parking */}
              {hasSchedulePicker && (
                <div className="p-4 rounded-xl bg-[#FAF8F2] border border-gray-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#1A1A1A]">
                      <Calendar className="w-3.5 h-3.5 text-[#1A1A1A]" />
                      <span>Schedule Date &amp; Time (Philippine Time)</span>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        isFutureSchedule
                          ? 'bg-[#FFE27A] text-[#1A1A1A]'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {isFutureSchedule
                        ? 'Future Reservation · Syncs to Calendar'
                        : 'Today / Immediate · Starts Now'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                        Booking date *
                      </label>
                      <input
                        type="date"
                        value={scheduleDate}
                        onChange={(e) => setScheduleDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-gray-300 bg-white text-xs font-bold text-[#1A1A1A] outline-none focus:border-[#1A1A1A]"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                        Start time (PHT) *
                      </label>
                      <input
                        type="time"
                        value={scheduleTime}
                        onChange={(e) => setScheduleTime(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-gray-300 bg-white text-xs font-bold text-[#1A1A1A] outline-none focus:border-[#1A1A1A]"
                        required
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Row 1: Customer Name or Plate Number + Primary Space/Option Field */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {outlet.slug === 'parking' ? (
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                      Vehicle plate number *
                    </label>
                    <input
                      type="text"
                      value={plateNumber}
                      onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
                      placeholder="ABC-1234"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-mono text-[#1A1A1A] uppercase outline-none focus:border-[#1A1A1A]"
                      required
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                      Customer name *
                    </label>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Maria Santos"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs text-[#1A1A1A] outline-none focus:border-[#1A1A1A]"
                      required
                    />
                  </div>
                )}

                {outlet.slug === 'billiards' && (
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                      Available table ({availableUnits.length} free)
                    </label>
                    <select
                      value={availableUnits.includes(billiardsPlace) ? billiardsPlace : ''}
                      onChange={(e) => setBilliardsPlace(e.target.value as BilliardsPlace)}
                      disabled={allUnitsOccupied}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs text-[#1A1A1A] bg-white outline-none disabled:bg-gray-100"
                    >
                      {allUnitsOccupied ? (
                        <option value="">All billiard tables occupied</option>
                      ) : (
                        availableUnits.map((unit) => (
                          <option key={unit} value={unit}>
                            {unit}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                )}

                {outlet.slug === 'pickleball' && (
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                      Available court ({availableUnits.length} free)
                    </label>
                    <select
                      value={availableUnits.includes(court) ? court : ''}
                      onChange={(e) => setCourt(e.target.value as any)}
                      disabled={allUnitsOccupied}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs text-[#1A1A1A] bg-white outline-none disabled:bg-gray-100"
                    >
                      {allUnitsOccupied ? (
                        <option value="">All pickleball courts occupied</option>
                      ) : (
                        availableUnits.map((unit) => (
                          <option key={unit} value={unit}>
                            {unit}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                )}

                {outlet.slug === 'tabletennis' && (
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                      Available table ({availableUnits.length} free)
                    </label>
                    <select
                      value={availableUnits.includes(ttTable) ? ttTable : ''}
                      onChange={(e) => setTtTable(e.target.value as any)}
                      disabled={allUnitsOccupied}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs text-[#1A1A1A] bg-white outline-none disabled:bg-gray-100"
                    >
                      {allUnitsOccupied ? (
                        <option value="">All ping-pong tables occupied</option>
                      ) : (
                        availableUnits.map((unit) => (
                          <option key={unit} value={unit}>
                            {unit} (₱250/hr)
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                )}

                {outlet.slug === 'parking' && (
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                      Vehicle type
                    </label>
                    <select
                      value={vehicleType}
                      onChange={(e) => setVehicleType(e.target.value as ParkingVehicleType)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs text-[#1A1A1A] bg-white outline-none"
                    >
                      <option value="Car">Car (4 wheels · ₱50)</option>
                      <option value="Van">Van (4 wheels · ₱50)</option>
                      <option value="Truck">Truck (4 wheels · ₱50)</option>
                      <option value="Tricycle">Tricycle (2 wheels · ₱30)</option>
                      <option value="Motorcycle">Motorcycle (2 wheels · ₱30)</option>
                      <option value="Others">Others</option>
                    </select>
                  </div>
                )}

                {outlet.slug === 'ktv' && (
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                      Available KTV room ({availableUnits.length} free)
                    </label>
                    <select
                      value={availableUnits.includes(ktvRoom) ? ktvRoom : ''}
                      onChange={(e) => setKtvRoom(e.target.value as KtvRoomChoice)}
                      disabled={allUnitsOccupied}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs text-[#1A1A1A] bg-white outline-none disabled:bg-gray-100"
                    >
                      {allUnitsOccupied ? (
                        <option value="">All KTV rooms occupied</option>
                      ) : (
                        availableUnits.map((unit) => (
                          <option key={unit} value={unit}>
                            {unit}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                )}

                {outlet.slug === 'pool' && (
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                      Guest type
                    </label>
                    <div className="flex p-1 bg-gray-100 rounded-xl gap-1">
                      {(['Walk-in', 'Hotel Guest'] as const).map((gt) => (
                        <button
                          key={gt}
                          type="button"
                          onClick={() => setPoolGuestType(gt)}
                          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                            poolGuestType === gt
                              ? 'bg-white text-[#1A1A1A] shadow-2xs'
                              : 'text-gray-600'
                          }`}
                        >
                          {gt === 'Hotel Guest' ? 'Hotel guest (free)' : 'Walk-in'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {outlet.slug === 'hostel' && (
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                      Available room type ({availableUnits.length} free)
                    </label>
                    <select
                      value={availableUnits.includes(roomType) ? roomType : ''}
                      onChange={(e) => setRoomType(e.target.value as HostelRoomType)}
                      disabled={allUnitsOccupied}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs text-[#1A1A1A] bg-white outline-none disabled:bg-gray-100"
                    >
                      {allUnitsOccupied ? (
                        <option value="">All hostel rooms occupied</option>
                      ) : (
                        availableUnits.map((unit) => (
                          <option key={unit} value={unit}>
                            {unit} (₱{HOSTEL_ROOM_RATES[unit as HostelRoomType]?.toLocaleString()}{' '}
                            / night)
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                )}

                {outlet.slug === 'gym' && (
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Age</label>
                    <input
                      type="number"
                      min="10"
                      max="95"
                      value={age}
                      onChange={(e) => setAge(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs text-[#1A1A1A] tabular-nums outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Outlet-Specific Rows */}
              {outlet.slug === 'billiards' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Hours</label>
                    <input
                      type="number"
                      min="1"
                      max="24"
                      value={billiardsHours}
                      onChange={(e) => {
                        const h = Math.max(1, Number(e.target.value));
                        setBilliardsHours(h);
                        setTimerMinutes(h * 60);
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-bold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-gray-400" />
                      Countdown timer (minutes)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="1440"
                      value={timerMinutes}
                      onChange={(e) => setTimerMinutes(Math.max(1, Number(e.target.value)))}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-mono font-bold tabular-nums"
                    />
                  </div>
                </div>
              )}

              {outlet.slug === 'pickleball' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">
                        Pax (₱150/hr)
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="16"
                        value={pax}
                        onChange={(e) => setPax(Math.max(1, Number(e.target.value)))}
                        className="w-full px-3 py-2 rounded-xl border border-gray-300 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">Hours</label>
                      <input
                        type="number"
                        min="1"
                        max="12"
                        value={pickleHours}
                        onChange={(e) => {
                          const h = Math.max(1, Number(e.target.value));
                          setPickleHours(h);
                          setTimerMinutes(h * 60);
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-gray-300 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">
                        Paddle rent (₱100)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={paddleRent}
                        onChange={(e) => setPaddleRent(Math.max(0, Number(e.target.value)))}
                        className="w-full px-3 py-2 rounded-xl border border-gray-300 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">
                        Ball rent (₱50)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={ballRent}
                        onChange={(e) => setBallRent(Math.max(0, Number(e.target.value)))}
                        className="w-full px-3 py-2 rounded-xl border border-gray-300 text-xs tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="sm:w-1/2">
                    <label className="block text-xs font-semibold text-gray-600 mb-1 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-gray-400" />
                      Countdown timer (minutes)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="1440"
                      value={timerMinutes}
                      onChange={(e) => setTimerMinutes(Math.max(1, Number(e.target.value)))}
                      className="w-full px-3.5 py-2 rounded-xl border border-gray-300 text-xs font-mono font-bold tabular-nums"
                    />
                  </div>
                </div>
              )}

              {outlet.slug === 'tabletennis' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Hours (₱250/hr)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="12"
                      value={ttHours}
                      onChange={(e) => {
                        const h = Math.max(1, Number(e.target.value));
                        setTtHours(h);
                        setTimerMinutes(h * 60);
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-bold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-gray-400" />
                      Countdown timer (minutes)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="1440"
                      value={timerMinutes}
                      onChange={(e) => setTimerMinutes(Math.max(1, Number(e.target.value)))}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-mono font-bold tabular-nums"
                    />
                  </div>
                </div>
              )}

              {outlet.slug === 'parking' && (
                <div className="space-y-4">
                  {vehicleType === 'Others' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#F7F7F7] border border-gray-200">
                      <div>
                        <label className="block text-xs font-semibold text-gray-600 mb-1">
                          Vehicle name *
                        </label>
                        <input
                          type="text"
                          value={customVehicleName}
                          onChange={(e) => setCustomVehicleName(e.target.value)}
                          placeholder="e.g. Electric Trike / ATV"
                          className="w-full px-3 py-2 rounded-xl border border-gray-300 bg-white text-xs text-[#1A1A1A] outline-none"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-gray-600 mb-1">
                          Number of wheels
                        </label>
                        <select
                          value={customWheels}
                          onChange={(e) => setCustomWheels(Number(e.target.value) === 2 ? 2 : 4)}
                          className="w-full px-3 py-2 rounded-xl border border-gray-300 bg-white text-xs text-[#1A1A1A] outline-none"
                        >
                          <option value={2}>2 Wheels (₱30)</option>
                          <option value={4}>4 Wheels (₱50)</option>
                        </select>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">
                        Parking type
                      </label>
                      <div className="flex p-1 bg-gray-100 rounded-xl gap-1">
                        {(['Day', 'Night', 'Overnight'] as const).map((pt) => (
                          <button
                            key={pt}
                            type="button"
                            onClick={() => setParkingType(pt)}
                            className={`flex-1 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                              parkingType === pt
                                ? 'bg-white text-[#1A1A1A] shadow-2xs'
                                : 'text-gray-600'
                            }`}
                          >
                            {pt}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">
                        Client status
                      </label>
                      <div className="flex p-1 bg-gray-100 rounded-xl gap-1">
                        <button
                          type="button"
                          onClick={() => setIsCheckedInGuest(false)}
                          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                            !isCheckedInGuest
                              ? 'bg-white text-[#1A1A1A] shadow-2xs'
                              : 'text-gray-600'
                          }`}
                        >
                          Outsider
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsCheckedInGuest(true)}
                          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                            isCheckedInGuest
                              ? 'bg-white text-[#1A1A1A] shadow-2xs'
                              : 'text-gray-600'
                          }`}
                        >
                          Checked in (₱0.00)
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {outlet.slug === 'ktv' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Package</label>
                    <select
                      value={ktvPackageType}
                      onChange={(e) => {
                        const pkg = e.target.value as KtvPackageType;
                        setKtvPackageType(pkg);
                        if (pkg === 'KTV 1 & 2 Package') {
                          setKtvHours(3);
                          setKtvPax(12);
                          setTimerMinutes(180);
                        } else if (pkg === 'KTV Suite 4 Package') {
                          setKtvHours(3);
                          setKtvPax(22);
                          setTimerMinutes(180);
                        } else {
                          setKtvHours(1);
                          setTimerMinutes(60);
                        }
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs text-[#1A1A1A] bg-white outline-none"
                    >
                      <option value="KTV 1 & 2 Package">
                        KTV 1 &amp; 2 - 3 hours (₱1,000/hr) + ₱5,000 consumable 10-15 pax
                      </option>
                      <option value="KTV Suite 4 Package">
                        KTV Suite 4 - 3 hours (₱1,000/hr) + ₱15,000 consumable 20-25 pax
                      </option>
                      <option value="Custom Hourly">Custom hourly reservation (₱1,000/hr)</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">Pax</label>
                      <input
                        type="number"
                        min="1"
                        max="40"
                        value={ktvPax}
                        onChange={(e) => setKtvPax(Math.max(1, Number(e.target.value)))}
                        className="w-full px-3 py-2 rounded-xl border border-gray-300 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">
                        Hours (₱1,000/hr)
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="24"
                        value={ktvHours}
                        onChange={(e) => {
                          const h = Math.max(1, Number(e.target.value));
                          setKtvHours(h);
                          setTimerMinutes(h * 60);
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-gray-300 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-gray-400" />
                        Timer (minutes)
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="1440"
                        value={timerMinutes}
                        onChange={(e) => setTimerMinutes(Math.max(1, Number(e.target.value)))}
                        className="w-full px-3 py-2 rounded-xl border border-gray-300 text-xs font-mono font-bold tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              )}

              {outlet.slug === 'pool' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Adults (₱300/head)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={adults}
                      onChange={(e) => setAdults(Math.max(0, Number(e.target.value)))}
                      className="w-full px-3 py-2 rounded-xl border border-gray-300 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Children (₱150/head)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={children}
                      onChange={(e) => setChildren(Math.max(0, Number(e.target.value)))}
                      className="w-full px-3 py-2 rounded-xl border border-gray-300 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Visit day</label>
                    <select
                      value={visitDay}
                      onChange={(e) => setVisitDay(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-gray-300 text-xs bg-white"
                    >
                      <option value="Monday">Monday</option>
                      <option value="Tuesday">Tuesday</option>
                      <option value="Wednesday">Wednesday</option>
                      <option value="Thursday">Thursday</option>
                      <option value="Weekend (Hotel Guest)">Weekend (Hotel Guest)</option>
                    </select>
                  </div>
                </div>
              )}

              {outlet.slug === 'hostel' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">
                        Booking source
                      </label>
                      <select
                        value={bookingSource}
                        onChange={(e) => setBookingSource(e.target.value as any)}
                        className="w-full px-3 py-2 rounded-xl border border-gray-300 text-xs bg-white"
                      >
                        <option value="Walk-in">Walk in</option>
                        <option value="Agoda">Agoda</option>
                        <option value="Traveloka">Traveloka</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">
                        Check-in date &amp; time
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="date"
                          value={checkIn}
                          onChange={(e) => setCheckIn(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-xl border border-gray-300 text-xs"
                        />
                        <input
                          type="time"
                          value={checkInTime}
                          onChange={(e) => setCheckInTime(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-xl border border-gray-300 text-xs tabular-nums"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">
                        Check-out date &amp; time
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="date"
                          value={checkOut}
                          min={checkIn}
                          onChange={(e) => setCheckOut(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-xl border border-gray-300 text-xs"
                        />
                        <input
                          type="time"
                          value={checkOutTime}
                          onChange={(e) => setCheckOutTime(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-xl border border-gray-300 text-xs tabular-nums"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">
                        Amenities (customer record only, ₱0 impact)
                      </label>
                      <select
                        value={amenities}
                        onChange={(e) => setAmenities(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-gray-300 text-xs bg-white"
                      >
                        {HOSTEL_AMENITIES.map((am) => (
                          <option key={am} value={am}>
                            {am}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="px-3.5 py-2 rounded-xl bg-[#F7F7F7] border border-gray-200 text-[11px] text-gray-600 flex items-center justify-between">
                      <span>
                        {numberOfNights} {numberOfNights === 1 ? 'night' : 'nights'} · Inclusive of
                        12% VAT
                      </span>
                      <span className="font-bold text-[#1A1A1A]">No service charge</span>
                    </div>
                  </div>
                </div>
              )}

              {outlet.slug === 'gym' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">
                        Service category
                      </label>
                      <select
                        value={gymCategory}
                        onChange={(e) => setGymCategory(e.target.value as GymServiceCategory)}
                        className="w-full px-3 py-2 rounded-xl border border-gray-300 text-xs bg-white font-semibold"
                      >
                        <option value="Annual Membership">Annual Membership (₱1,600)</option>
                        <option value="Monthly Package">Monthly Packages</option>
                        <option value="Per-Session Training">Per-Session Training</option>
                        <option value="Self-Train Session">Self Train Session</option>
                      </select>
                    </div>

                    {gymCategory === 'Monthly Package' && (
                      <div>
                        <label className="block text-xs font-semibold text-gray-600 mb-1">
                          Monthly package
                        </label>
                        <select
                          value={gymMonthlyOption}
                          onChange={(e) => setGymMonthlyOption(e.target.value as GymMonthlyOption)}
                          className="w-full px-3 py-2 rounded-xl border border-gray-300 text-xs bg-white"
                        >
                          <option value="Monthly Unlimited">Monthly Unlimited (₱3,500)</option>
                          <option value="12 Sessions Boxing">12 Sessions Boxing (₱2,000)</option>
                          <option value="12 Sessions Muay Thai">
                            12 Sessions Muay Thai (₱5,000)
                          </option>
                        </select>
                      </div>
                    )}

                    {gymCategory === 'Per-Session Training' && (
                      <div>
                        <label className="block text-xs font-semibold text-gray-600 mb-1">
                          Combat program
                        </label>
                        <select
                          value={gymSessionProgram}
                          onChange={(e) => setGymSessionProgram(e.target.value as GymSessionProgram)}
                          className="w-full px-3 py-2 rounded-xl border border-gray-300 text-xs bg-white"
                        >
                          <option value="Boxing">Boxing Session</option>
                          <option value="Muay Thai">Muay Thai Session</option>
                        </select>
                      </div>
                    )}

                    {(gymCategory === 'Per-Session Training' ||
                      gymCategory === 'Self-Train Session') && (
                      <div>
                        <label className="block text-xs font-semibold text-gray-600 mb-1">
                          Client status
                        </label>
                        <select
                          value={gymClientStatus}
                          onChange={(e) => setGymClientStatus(e.target.value as GymClientStatus)}
                          className="w-full px-3 py-2 rounded-xl border border-gray-300 text-xs bg-white"
                        >
                          <option value="Member">Member</option>
                          <option value="Non-Member">Non-Member</option>
                          <option value="Student (Member)">Student (Member)</option>
                          {gymCategory === 'Per-Session Training' && (
                            <option value="Student (Non-Member)">Student (Non-Member)</option>
                          )}
                        </select>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">
                        Membership start
                      </label>
                      <input
                        type="date"
                        value={membershipStart}
                        onChange={(e) => setMembershipStart(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-gray-300 text-xs"
                      />
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#F7F7F7] border border-gray-200/80">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                      Included in {gymPricing.planLabel}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      {gymPricing.inclusions.map((inc) => (
                        <span
                          key={inc}
                          className="inline-flex items-center gap-1 text-xs text-[#1A1A1A] font-medium"
                        >
                          <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                          {inc}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Discount + Payment Arrangement */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1 border-t border-gray-100">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                    Discount (20% SC/PWD · ÷ 1.12 × 0.80)
                  </label>
                  <div className="inline-flex p-1 bg-gray-100 rounded-xl gap-1 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => setDiscountApplied(false)}
                      className={`flex-1 sm:flex-initial px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        !discountApplied ? 'bg-white text-[#1A1A1A] shadow-2xs' : 'text-gray-600'
                      }`}
                    >
                      No
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountApplied(true)}
                      className={`flex-1 sm:flex-initial px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        discountApplied
                          ? 'bg-[#FFE27A] text-[#1A1A1A] font-bold shadow-2xs'
                          : 'text-gray-600'
                      }`}
                    >
                      Yes
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                    Payment arrangement
                  </label>
                  {isUpfrontLocked ? (
                    <div className="space-y-1.5">
                      <div className="inline-flex flex-wrap p-1 bg-gray-100 rounded-xl gap-1 w-full sm:w-auto">
                        {(['Full Payment', 'Reservation'] as PaymentArrangement[]).map((arr) => (
                          <button
                            key={arr}
                            type="button"
                            onClick={() => setPaymentArrangement(arr)}
                            className={`flex-1 sm:flex-initial px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                              paymentArrangement === arr
                                ? 'bg-white text-[#1A1A1A] shadow-2xs'
                                : 'text-gray-600'
                            }`}
                          >
                            {arr}
                          </button>
                        ))}
                      </div>
                      <p className="text-[11px] text-gray-500">
                        {paymentArrangement === 'Reservation'
                          ? 'Saves as Pending for the full amount; settle via Pay Balance on the scheduled date.'
                          : 'Settles full amount immediately via QR Ph or Cash.'}
                      </p>
                    </div>
                  ) : (
                    <div className="inline-flex flex-wrap p-1 bg-gray-100 rounded-xl gap-1 w-full sm:w-auto">
                      {(
                        (canPayLater
                          ? ['Full Payment', 'Down Payment', 'Pay Later']
                          : ['Full Payment', 'Down Payment']) as PaymentArrangement[]
                      ).map((arr) => (
                        <button
                          key={arr}
                          type="button"
                          onClick={() => {
                            setPaymentArrangement(arr);
                            if (arr === 'Down Payment' && downPaymentAmount === 0 && totalAmount > 0) {
                              setDownPaymentAmount(Math.round(totalAmount * 0.5));
                            }
                          }}
                          className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            paymentArrangement === arr
                              ? 'bg-white text-[#1A1A1A] shadow-2xs'
                              : 'text-gray-600'
                          }`}
                        >
                          {arr}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Down Payment Custom Amount Input */}
              {paymentArrangement === 'Down Payment' && !isUpfrontLocked && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-[#F7F7F7] border border-gray-200">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Down payment amount (₱) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      max={totalAmount}
                      step="any"
                      value={downPaymentAmount}
                      onChange={(e) => setDownPaymentAmount(Math.max(0, Number(e.target.value)))}
                      className="w-full px-3.5 py-2 rounded-xl border border-gray-300 bg-white text-xs font-bold text-[#1A1A1A] tabular-nums outline-none"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Remaining balance due
                    </label>
                    <div className="px-3.5 py-2 rounded-xl border border-gray-200 bg-white text-xs font-extrabold text-[#1A1A1A] tabular-nums">
                      ₱{balanceDue.toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                </div>
              )}

              {/* Payment Channel & Cash Received By */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {!isDeferredArrangement ? (
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                      Payment channel
                    </label>
                    <div className="inline-flex p-1 bg-gray-100 rounded-xl gap-1 w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={() => setPaymentChannel('QRPh')}
                        className={`flex-1 sm:flex-initial px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                          paymentChannel === 'QRPh'
                            ? 'bg-white text-[#1A1A1A] shadow-2xs'
                            : 'text-gray-600'
                        }`}
                      >
                        QR Ph
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentChannel('Cash')}
                        className={`flex-1 sm:flex-initial px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                          paymentChannel === 'Cash'
                            ? 'bg-white text-[#1A1A1A] shadow-2xs'
                            : 'text-gray-600'
                        }`}
                      >
                        Cash
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="px-3.5 py-2.5 rounded-xl bg-[#FFE27A]/35 border border-[#1A1A1A]/15 text-xs text-[#1A1A1A] flex flex-col justify-center">
                    <div className="font-bold">Deferred Full-Amount Settlement</div>
                    <div className="text-[11px] text-gray-600 mt-0.5">
                      Payment channel (QR Ph or Cash) is chosen later during Pay Balance settlement.
                    </div>
                  </div>
                )}

                {paymentChannel === 'Cash' && !isDeferredArrangement ? (
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="block text-xs font-semibold text-gray-600">
                        Payment cash received by *
                      </label>
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-gray-500">
                        <Lock className="w-3 h-3" />
                        Locked to logged-in staff
                      </span>
                    </div>
                    <input
                      type="text"
                      value={lockedCashReceiver}
                      readOnly
                      aria-readonly="true"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-100 text-xs font-semibold text-[#1A1A1A] outline-none cursor-not-allowed"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                      Date &amp; time (auto)
                    </label>
                    <input
                      type="text"
                      value={autoDateTime}
                      readOnly
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-600 cursor-default"
                    />
                  </div>
                )}
              </div>

              {/* Date/Time & Selling Price Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                {paymentChannel === 'Cash' && !isDeferredArrangement && (
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                      Date &amp; time (auto)
                    </label>
                    <input
                      type="text"
                      value={autoDateTime}
                      readOnly
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-600 cursor-default"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                    {outlet.slug === 'custom'
                      ? 'Selling price (₱)'
                      : 'Calculated selling price (₱)'}
                  </label>
                  {outlet.slug === 'custom' ? (
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={customAmount}
                      onChange={(e) => setCustomAmount(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-bold text-[#1A1A1A] tabular-nums outline-none focus:border-[#1A1A1A]"
                      required
                    />
                  ) : (
                    <input
                      type="text"
                      value={`₱${computed.sellingPrice.toLocaleString('en-PH', {
                        minimumFractionDigits: 2,
                      })}`}
                      readOnly
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-xs font-bold text-[#1A1A1A] tabular-nums cursor-default"
                    />
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Right Card: Real-time Summary */}
        <div className="lg:col-span-4 bg-white rounded-2xl p-6 border border-gray-200/90 space-y-4">
          <h2 className="text-sm font-bold text-[#1A1A1A]">Summary</h2>

          <div className="space-y-2.5 text-xs pt-1 border-b border-gray-100 pb-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-gray-600 leading-snug">{computed.serviceLabel}</span>
              <span className="font-semibold text-[#1A1A1A] tabular-nums shrink-0">
                ₱{computed.sellingPrice.toLocaleString('en-PH', { minimumFractionDigits: 2 })}
              </span>
            </div>

            {outlet.slug !== 'events' && (
              <div className="flex items-center justify-between">
                <span className="text-gray-600">
                  Discount ({discountApplied ? 'Yes · VAT-exempt 20%' : 'No'})
                </span>
                <span className="font-semibold text-[#1A1A1A] tabular-nums">
                  -₱{discount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                </span>
              </div>
            )}

            {outlet.slug !== 'events' && paymentArrangement === 'Down Payment' && (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-gray-600">Down payment</span>
                  <span className="font-semibold text-[#1A1A1A] tabular-nums">
                    ₱{clampedDownPayment.toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-gray-600">Balance due</span>
                  <span className="font-bold text-[#FF5252] tabular-nums">
                    ₱{balanceDue.toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </>
            )}

            <div className="flex items-center justify-between">
              <span className="text-gray-600">Employee handler</span>
              <span className="font-medium text-gray-800 truncate max-w-[160px]">{user.name}</span>
            </div>

            {outlet.slug !== 'events' &&
              paymentChannel === 'Cash' &&
              !isDeferredArrangement && (
                <div className="flex items-center justify-between">
                  <span className="text-gray-600">Cash received by</span>
                  <span className="font-medium text-gray-800 truncate max-w-[160px]">
                    {lockedCashReceiver}
                  </span>
                </div>
              )}

            {isTimedOutlet && (
              <div className="flex items-center justify-between">
                <span className="text-gray-600">Session timer</span>
                <span className="font-mono font-bold text-[#1A1A1A] tabular-nums">
                  {timerMinutes} mins {isFutureSchedule ? '(scheduled)' : '(live)'}
                </span>
              </div>
            )}

            {(hasSchedulePicker || outlet.slug === 'hostel' || outlet.slug === 'events') && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-gray-600">Scheduled start</span>
                <span className="font-mono text-[11px] font-bold text-[#1A1A1A] text-right tabular-nums">
                  {formatDateTimeManila(scheduledIso)}
                </span>
              </div>
            )}
          </div>

          <div className="rounded-2xl p-4 bg-[#FFE27A] text-[#1A1A1A]">
            <div className="text-xs font-semibold text-[#1A1A1A]/75">
              {outlet.slug === 'events' ? 'Contract reservation fee' : 'Total payable'}
            </div>
            <div className="text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums mt-0.5">
              ₱{totalAmount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-[11px] font-semibold text-[#1A1A1A]/75 mt-1">
              {outlet.slug === 'events'
                ? 'Zero-amount contract · syncs to Centralized Calendar'
                : paymentArrangement === 'Reservation'
                ? 'Reservation · Pending (Full amount due on settlement)'
                : paymentArrangement === 'Pay Later'
                ? 'Pay Later · Marked Pending (₱0.00 upfront)'
                : isUpfrontLocked
                ? paymentChannel === 'Cash'
                  ? 'Upfront Cash prompt opens on save'
                  : 'Upfront QR Ph prompt opens on save'
                : willBePaidImmediately
                ? 'Marked Paid on save'
                : paymentArrangement === 'Down Payment'
                ? 'Initial down payment prompt opens on save'
                : 'Marked Pending until scanned'}
            </div>
          </div>

          <button
            type="submit"
            disabled={allUnitsOccupied}
            className="w-full py-3 px-4 rounded-xl bg-[#FF5252] hover:bg-[#ff3b3b] text-[#1A1A1A] font-bold text-xs transition-colors cursor-pointer disabled:opacity-45 min-h-[44px]"
          >
            {outlet.slug === 'events' ? 'Save event contract' : 'Save transaction'}
          </button>

          <p className="text-[11px] text-gray-500 leading-relaxed text-center">
            {outlet.slug === 'events'
              ? 'Contract details persist in events_transactions and appear on the Centralized Calendar.'
              : isTimedOutlet
              ? isFutureSchedule
                ? 'Scheduled on Centralized Calendar; session timer activates at booking start time.'
                : 'Session countdown timer starts immediately and syncs to Centralized Calendar.'
              : 'Syncs to transaction ledger and Centralized Calendar; QR Ph generates a scannable slip.'}
          </p>
        </div>
      </form>
    </div>
  );
};
