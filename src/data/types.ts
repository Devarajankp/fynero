export type ISO = string; // 'YYYY-MM-DD'

export type AccountKind = 'credit' | 'savings';
export type Network = 'visa' | 'mastercard' | 'rupay' | 'amex' | 'diners' | 'other';
export type Pattern =
  | 'normal' | 'diamond' | 'hex' | 'waves' | 'grid' | 'dots'
  | 'stripes' | 'chevron' | 'scales' | 'bubbles' | 'plus' | 'carbon' | 'triangles' | 'zigzag'
  | 'rings' | 'aurora' | 'topo' | 'flow' | 'sheen' | 'stars' | 'orbit' | 'lowpoly' | 'sunburst';
/** How cards are ordered: unpaid-by-due-date first, by statement date, A–Z, or your own order. */
export type SortKey = 'due' | 'stmt' | 'name' | 'manual';
export type TxType = 'expense' | 'income' | 'payment' | 'refund';

export interface Account {
  id: string;
  kind: AccountKind;
  bank: string;
  name: string; // variant, e.g. "Amazon Pay"
  last4: string;
  network: Network;
  holder: string;
  limit: number; // credit limit (credit only)
  billingDay: number; // statement is generated on this day of the month (credit only)
  dueDays: number; // days after statement date until due date (credit only)
  openingBalance: number; // credit: already owed before tracking | savings: starting balance
  theme: string; // base hex colour
  pattern: Pattern;
  helpline: string;
  archived: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface Txn {
  id: string;
  accountId: string;
  date: ISO;
  amount: number; // always positive
  type: TxType;
  category: string;
  description: string;
  tagId: string | null; // person this spend was for
  tagAmount: number | null; // part of the amount that belongs to that person (null = all)
  /** More people on the same spend (the second, third...). Each has an explicit amount. Empty or missing = just the person above. */
  extraTags?: { tagId: string; amount: number }[] | null;
  groupId: string | null; // links the two halves of a transfer / bill payment
  note: string;
  /** Pin this spend to a particular statement (the statement's cycle key). null/undefined = automatic, by date. */
  billedOn?: ISO | null;
  createdAt: string;
}

/**
 * Per-statement edits. A statement itself is never stored (it is worked out from the billing day),
 * but you can tweak one month: the bank generated it on another day, printed another due date,
 * or you want to record the exact amount from the bank's PDF.
 */
export interface Statement {
  id: string;
  accountId: string;
  cycle: ISO; // the normal (billing-day) date of the statement this edit belongs to
  stmtDate: ISO | null; // actual statement date, if the bank used a different day
  dueDate: ISO | null; // actual due date, if different from statement date + due days
  billed: number | null; // total amount printed by the bank (null = use the tracked total)
  note: string;
  createdAt: string;
}

export interface Tag {
  id: string;
  name: string;
  emoji: string;
  color: string;
  phone: string;
  note: string;
  archived: boolean;
  createdAt: string;
}

export type PayMethod = 'cash' | 'bank' | 'split';

export interface Settlement {
  id: string;
  tagId: string;
  /** set when the payment was for one particular card / account; empty = matched to the oldest spends */
  accountId?: string | null;
  /** with accountId: the payment is only for what was billed ('billed') or not yet billed ('unbilled') on that card on `date`; empty = the whole card */
  part?: 'billed' | 'unbilled' | null;
  /** how it was paid: cash in hand, received at the bank, or both. Rides in the note column like `part`. */
  method?: PayMethod | null;
  /** the payment is for these particular spends (oldest first); anything left over goes by the normal rules. Rides in the note column. */
  txnIds?: string[] | null;
  amount: number;
  date: ISO;
  note: string;
  createdAt: string;
}

/** A category you made yourself. `icon` is a key of ICON_CHOICES in lib/categories.ts. */
export interface CustomCategory { name: string; icon: string; kind: 'spend' | 'credit' }

export interface Settings {
  displayName: string;
  /** your profile picture: a small photo, or an icon on a colour. null = your initials */
  profilePic: ProfilePic | null;
  avatar: string;
  currency: string;
  timezone: string;
  theme: 'dark' | 'light' | 'auto';
  themeSet: boolean; // true once the user picked a theme on purpose (so the default can follow the device)
  density: 'cozy' | 'compact';
  deckSort: SortKey;
  autoTag: boolean; // when a description contains a known person's name, tag the spend to them
  reduceMotion: boolean;
  /** extra effects: the opening animation and the shine on a popped card */
  fx: boolean;
  tilt3d: boolean;
  haptics: boolean;
  hideAmounts: boolean;
  /** Arc look: the header band and buttons take the colour of the card you are looking at */
  arcColor: boolean;
  /** the bottom bar slides away while you scroll down and comes back when you scroll up */
  navHide: boolean;
  /** Menu bar: always there ('shown'), tucks away with the tab on the left edge ('slide'), or starts tucked away ('hidden') */
  navMode: 'shown' | 'slide' | 'hidden';
  /** show the small tab on the left edge that tucks the menu bar away */
  navHandle: boolean;
  /** show the round + button next to the menu bar */
  navFab: boolean;
  /** card look chosen for each card (account id → look id, see src/lib/cardLooks.ts). Cards without one use the classic colour + pattern. */
  cardLooks: Record<string, string>;
  /** cards (account id → true) where you last said a statement-day spend goes on the NEXT bill */
  stmtDayNext: Record<string, boolean>;
  /** look used by cards that have none of their own (null = classic colour + pattern) */
  defaultLook: string | null;
  /** accent colour of the app while "colour follows the card" is off */
  accentOff: string;
  features: { people: boolean; analytics: boolean; savings: boolean; bills: boolean };
  notify: {
    enabled: boolean;
    dueDays: number[]; // remind N days before due
    statement: boolean; // when a statement is generated
    overdue: boolean;
    utilization: number; // alert when usage crosses this % (0 = off)
    time: string; // 'HH:MM' (24 h, your time zone): when the daily reminders are sent
  };
  lock: { enabled: boolean; minutes: number };
  /** cards that share one limit (see LimitGroup) */
  limitGroups: LimitGroup[];
  /** categories you added yourself (name + icon) */
  customCategories: CustomCategory[];
}

/**
 * Cards that share ONE credit limit (common for cards from the same bank).
 * Spending on any member eats into the same limit. Stored inside the settings, so no database change is needed.
 */
export interface LimitGroup {
  id: string;
  name: string; // shown as "Shared limit · <name>", e.g. "Axis Bank"
  limit: number; // the one limit all member cards share
  cardIds: string[];
}

export interface Snapshot {
  accounts: Account[];
  tags: Tag[];
  txns: Txn[];
  settlements: Settlement[];
  statements: Statement[];
  settings: Settings | null;
}

export type TableName = 'accounts' | 'tags' | 'txns' | 'settlements' | 'statements';

export const DEFAULT_SETTINGS: Settings = {
  displayName: '',
  profilePic: null,
  avatar: '😎',
  currency: 'INR',
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
  theme: 'auto',
  themeSet: false,
  density: 'compact',
  deckSort: 'due',
  autoTag: true,
  reduceMotion: false,
  fx: true,
  tilt3d: true,
  haptics: true,
  hideAmounts: false,
  arcColor: true,
  navHide: true,
  navMode: 'slide',
  navHandle: true,
  navFab: true,
  cardLooks: {},
  stmtDayNext: {},
  defaultLook: null,
  accentOff: '#2F4BF2',
  features: { people: true, analytics: true, savings: true, bills: true },
  notify: { enabled: false, dueDays: [5, 2, 0], statement: true, overdue: true, utilization: 80, time: '09:00' },
  lock: { enabled: false, minutes: 1 },
  limitGroups: [],
  customCategories: []
};

export const NON_SPEND_CATEGORIES = ['Bill Payment', 'Transfer'];

export type ProfilePic = { kind: 'photo'; src: string } | { kind: 'icon'; id: string; color: string };
