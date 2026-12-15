export type ServiceType = "tenthouse" | "decoration" | "both" | "";

export type OrderStatus = "pending" | "confirmed" | "completed";

export type CompletionStatus = "pending" | "completed";

export type CustomerType = "new" | "older";

export type Role = "owner" | "staff" | "driver";

export interface GeoLocation {
  lat: number;
  lng: number;
}

export interface CustomerInfo {
  name: string;
  phone: string;
  type: CustomerType;
  address: string;
  /** Village / Town / Landmark location */
  locationName?: string;
  location: GeoLocation | null;
  /** Who referred this customer (free text, optional). */
  referredBy?: string;
  /** Referral phone number (optional). */
  referredPhone?: string;
}

export interface ProgramInfo {
  type: string;
  name: string;
  images: string[];
}


/** Maps an option label (e.g. "4x8", "50kg") to a free-text quantity. */
export type QtyMap = Record<string, string>;

export interface BowlsInfo {
  Baghoni: QtyMap;
  Anda: QtyMap;
  Lagan: QtyMap;
  kanchudu: QtyMap;
}
export interface TenthouseInfo {
  tents: QtyMap;
  bowls: BowlsInfo;
  tablesBig: string;
  tablesSmall: string;
  chairs: string;
  riceDishes: string;
  riceSpoons: string;
  curryBuckets: string;
  currySpoons: string;
  curryDonga: string;
  kabgir: string;
  jallithati: string;
  jalligante: string;
  jugs: string;
  kanchudu: string;
  stoveType: string;
  stands: string;
  drums: string;
  ledLights: string;
  djBoxes: string;
  woodenTables: string;
  wireboxes: string;
  /** Extra items typed in on the "Tables, chairs & utensils" step, beyond the fixed fields above. */
  utensilsExtra: QtyMap;
  /** Extra items typed in on the "Stoves, stands & lighting" step, beyond the fixed fields above. */
  extrasExtra: QtyMap;
}

export interface FlowerBillItem {
  name: string;
  qty: string;
  amount: string;
}

export interface DecorationInfo {
  frames: QtyMap;
  woodenTables: string;
  mats: string;
  stageClothType: string;
  stageClothColor: string;
  stageClothQty: string;
  djBoxes: string;
  ledLights: string;
  /** Poles, god idols, peacocks, kaman, haldhi chairs, gangalam, kujjalu, decoration sofa, etc. */
  fiberItems: QtyMap;
  ceiling: QtyMap;
  sidewalls: string;
  ceilingPoles: QtyMap;
  flowers: QtyMap;
  /** Extra items typed in on the "Frames, stage & lighting" step, beyond the fixed fields above. */
  framesExtra: QtyMap;
  /** Scanned or entered flower line items with amounts from bill / slip */
  flowerItems?: FlowerBillItem[];
  /** Total flower bill amount in rupees */
  flowerTotalAmount?: string;
  /** Scanned flower receipt / slip image data URL */
  flowerReceiptImage?: string;
}

/** Has the owner fully settled what a staff member is owed for one job? ("paid" = fully settled) */
export type StaffPaymentStatus = "due" | "paid";

/** One advance the owner handed to a staff member before the final settlement. */
export interface StaffPayment {
  id: string;
  /** Rupees, as a string (like every other amount in the app). */
  amount: string;
  /** YYYY-MM-DD */
  date: string;
  /** "UPI" | "Cash" | "Other" */
  mode: string;
  note: string;
  createdAt?: string;
}

export type StaffBorrowStatus = "due" | "paid" | "settled";

/**
 * Money a staff member borrowed from the owner. Unlike a `StaffPayment` (an advance
 * against ONE order), a borrow belongs to the staff member: it is deducted from the
 * total of ALL their assigned orders.  remaining = total of orders - borrowed
 */
export interface StaffBorrow {
  id: string;
  /** Rupees, as a string (like every other amount in the app). */
  amount: string;
  /** YYYY-MM-DD — the day the money was handed over. */
  date: string;
  /** Why they borrowed it. */
  reason: string;
  /**
   * Has this borrow been repaid or settled?
   * "due" (default, missing = due) still counts against the staff member's remaining balance;
   * "paid" is repaid in cash; "settled" is settled in a settlement batch. Owner-only to manage.
   */
  paymentStatus?: StaffBorrowStatus;
  settlementNumber?: number;
  settledAt?: string;
  createdAt?: string;
}

export interface StaffAssignment {
  staffId: string;
  name: string;
  amount: string;
  /** Managed by the server. Missing on older orders -> treated as "due". */
  paymentStatus?: StaffPaymentStatus;
  /** Advances given. Managed by the server (record/delete via the Staff > assignments page). */
  payments?: StaffPayment[];
  settlementNumber?: number;
  settledAt?: string;
}

export interface PaymentRecord {
  id: string;
  amount: string;
  date: string;
  method?: string;
  note?: string;
}

export interface InvoiceInvestmentItem {
  id: string;
  itemName: string;
  amount: string;
  date: string;
}

export interface InvoiceInfo {
  totalAmount: string;
  advancePaid: string;
  dueAmount?: string;
  paymentType: string;
  /** Owner-only. What was spent on the order (flowers, drinks, food, etc.), for profit tracking. */
  investment?: string;
  /** Itemized order investments (item name, amount, date) that sum into `investment`. */
  investmentItems?: InvoiceInvestmentItem[];
  /** Payments/installments made on specific dates that subtract from the total amount */
  payments?: PaymentRecord[];
}

export interface LegacyItem {
  label: string;
  qty: string;
  note?: string;
}

export interface Order {
  id: string; // e.g. "ADVKM-0007"
  customer: CustomerInfo;
  serviceType: ServiceType;
  program: ProgramInfo;
  eventDate: string | null;
  /** Optional event time, e.g. "10:30" */
  eventTime?: string | null;
  status: OrderStatus;
  /** Has the physical order (tent/decoration work) been completed? */
  orderCompletionStatus?: CompletionStatus;
  /** Has the invoice been paid in full? Owner-managed only. */
  paymentCompletionStatus?: CompletionStatus;
  createdAt: string;
  tenthouse: TenthouseInfo | null;
  decoration: DecorationInfo | null;
  staffAssigned: StaffAssignment[];
  invoice: InvoiceInfo;
  legacyItems?: LegacyItem[];
  notes?: string;
  /** Items returned to the shop after the event (final check). Keyed by item string or index::string */
  returnedItems?: Record<string, boolean>;
  /** Exact returned quantity per item line or index::line. e.g. { "Jugs: 2": 1 } */
  returnedItemQtys?: Record<string, number>;
  /** Note for item return check: missing items, damages, or items left behind to bring again */
  itemReturnNotes?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  type: CustomerType;
  address?: string;
  locationName?: string;
  location?: GeoLocation | null;
  referredBy?: string;
  referredPhone?: string;
}

export interface StaffAssignmentRecord {
  orderId: string;
  program: string;
  customerName: string;
  amount: string;
  date?: string;
  paymentStatus?: StaffPaymentStatus;
  payments?: StaffPayment[];
  settlementNumber?: number;
  settledAt?: string;
}

/** What an investment (business spend) was made toward. */
export type InvestmentCategory = "decoration" | "tenthouse" | "lighting" | "dj" | "food" | "flowers" | "others";

export const INVESTMENT_CATEGORIES: InvestmentCategory[] = [
  "decoration",
  "tenthouse",
  "lighting",
  "dj",
  "food",
  "flowers",
  "others",
];

export interface Investment {
  id: string;
  /** Free-text description of what was invested in, e.g. "New DJ speakers". */
  name: string;
  category: InvestmentCategory;
  /** Rupees, as a string (like every other amount in the app). */
  amount: string;
  /** YYYY-MM-DD — the day the money was spent. */
  date: string;
  createdAt?: string;
}

export type BusinessBorrowStatus = "due" | "paid" | "completed";

export interface BusinessBorrow {
  id: string;
  /** Borrow item name, e.g. "LED lights" or "Cash". */
  itemName: string;
  /** Name of the person involved in the borrow. */
  personName: string;
  /** Mobile number of the person involved (optional). */
  personPhone?: string;
  category: InvestmentCategory;
  /** Rupees, as a string (optional). */
  amount?: string;
  /** YYYY-MM-DD — the day the borrow occurred. */
  date: string;
  /** Whether the borrow is due, paid, or completed. */
  status?: BusinessBorrowStatus;
  createdAt?: string;
}

export interface StaffMember {
  id: string;
  name: string;
  phone: string;
  /** 4-digit login PIN. Never returned by the API — write-only from the client. */
  pin?: string;
  /** Last settlement batch number. Managed by the server. */
  lastSettlement?: number;
  /** Borrow ledger. Managed by the server; missing on older staff records. Staff logins only receive their own. */
  borrows?: StaffBorrow[];
  assignments: StaffAssignmentRecord[];
}

export type AutoRideStatus = "completed" | "scheduled" | "cancelled";
export type AutoRidePaymentStatus = "paid" | "due";

export interface AutoRide {
  id: string;
  customerName: string;
  customerPhone: string;
  driverAssigned: string;
  date: string;
  pickupLocation?: string;
  dropLocation?: string;
  totalAmount: string;
  advancePaid: string;
  dueAmount?: string;
  driverPay?: string;
  status: AutoRideStatus;
  paymentStatus: AutoRidePaymentStatus;
  /** Number of rides/trips done in this booking (default 1) */
  rideCount?: number;
  /** Purpose of ride: e.g. Marriage, Hospital, Goods, Function, etc. */
  reason?: string;
  /** Linked diesel batch ID */
  dieselId?: string;
  notes?: string;
  createdAt?: string;
}

/** Helper to extract the actual ride count, falling back to parsed notes if rideCount field was not stored in DB */
export function getRideCount(ride?: Partial<AutoRide> | null): number {
  if (!ride) return 1;
  const num = Number(ride.rideCount);
  if (!isNaN(num) && num > 0) return num;
  if (ride.notes) {
    const matches = Array.from(
      ride.notes.matchAll(/\[(?:Ride\s+)?(\d+)(?:st|nd|rd|th)?(?:\s+Ride)?(?:\s+on)?/gi)
    );
    if (matches.length > 0) {
      const nums = matches.map((m) => parseInt(m[1], 10)).filter((n) => !isNaN(n) && n > 0);
      if (nums.length > 0) {
        const highest = Math.max(...nums);
        if (highest > 1) return highest;
      }
    }
  }
  return 1;
}

export type AutoDieselType = "diesel" | "repair";

export interface AutoDieselEntry {
  id: string;
  date: string;
  type?: AutoDieselType;
  totalAmount: string;
  litres?: string;
  filledByDriver?: string;
  stationOrVehicle?: string;
  repairItem?: string;
  /** Reason for repair or service */
  reason?: string;
  /** Ride IDs done on this diesel fill */
  rideIds?: string[];
  notes?: string;
  createdAt?: string;
}

export interface AutoDriverPayout {
  id: string;
  driverName: string;
  amount: string;
  date: string;
  mode?: string;
  note?: string;
  createdAt?: string;
}

export interface AutoDriverBorrow {
  id: string;
  driverName: string;
  amount: string;
  date: string;
  reason: string;
  paymentStatus: StaffPaymentStatus;
  createdAt?: string;
}

export interface AutoDriver {
  id: string;
  name: string;
  phone: string;
  pin?: string;
  createdAt?: string;
}
