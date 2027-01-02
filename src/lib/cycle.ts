/**
 * Fynero billing engine.
 *
 * Everything about a credit card is DERIVED from:
 *   - the card's billing day + due days
 *   - the list of transactions
 *   - today's date
 *   - (optional) small per-statement edits: a different statement date / due date / bank amount
 * so there is no big "statement" table to keep in sync and nothing can drift.
 *
 * Rules (same as how Indian banks behave):
 *   - Spends dated on or before the statement date belong to that statement ("billed").
 *     (A spend can be pinned to another statement with `billedOn`, e.g. when the bank posts it late.)
 *   - Spends after the latest statement date are "unbilled" (they land on the next bill).
 *   - A bill payment made after a statement date reduces that statement's amount due.
 *   - Due date = statement date + dueDays, unless you typed the exact due date for that month.
 */
import type { Account, ISO, LimitGroup, PayMethod, Settlement, Statement, Tag, Txn } from '../data/types';
import { NON_SPEND_CATEGORIES } from '../data/types';
import { addDays, addMonths, clampedDate, diffDays, parts } from './dates';
import { isTaggedTo, owedBy, owedTotal } from './shares';
import { methodOf } from './payMethod';

const EPS = 0.005;
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// ---------- statement dates ----------

export function lastStatementDate(billingDay: number, today: ISO): ISO {
  const { y, m } = parts(today);
  const thisMonth = clampedDate(y, m, billingDay);
  if (thisMonth <= today) return thisMonth;
  const p = addMonths(y, m, -1);
  return clampedDate(p.y, p.m, billingDay);
}

/** Next statement date strictly AFTER the given statement/today date. */
export function nextStatementAfter(billingDay: number, ref: ISO): ISO {
  const last = lastStatementDate(billingDay, ref);
  const { y, m } = parts(last);
  const n = addMonths(y, m, 1);
  return clampedDate(n.y, n.m, billingDay);
}

export function prevStatementBefore(billingDay: number, stmt: ISO): ISO {
  const { y, m } = parts(stmt);
  const p = addMonths(y, m, -1);
  return clampedDate(p.y, p.m, billingDay);
}

/** The statement a transaction dated `d` is billed on (earliest statement date >= d). */
export function statementDateFor(billingDay: number, d: ISO): ISO {
  const last = lastStatementDate(billingDay, d);
  return last === d ? last : nextStatementAfter(billingDay, d);
}

export const dueDateOf = (stmt: ISO, dueDays: number): ISO => addDays(stmt, dueDays);

// ---------- signed amounts ----------

/** Effect of a txn on money OWED on a credit card. */
export function creditDelta(t: Txn): number {
  return t.type === 'expense' ? t.amount : -t.amount;
}
/** Effect of a txn on a savings balance. */
export function savingsDelta(t: Txn): number {
  return t.type === 'income' || t.type === 'refund' ? t.amount : -t.amount;
}

// ---------- statement cycles (with optional per-month edits) ----------

/** One billing cycle of a card. `key` is the normal billing-day date and never changes; `stmt` can. */
export interface Cycle {
  key: ISO;
  stmt: ISO; // the actual statement date
  due: ISO;
  start: ISO; // first day covered
  billed: number | null; // amount printed by the bank, if you entered it
  note: string;
  edited: boolean; // dates or amount were changed by hand
  ovId?: string;
}

const MAX_LOOKBACK_DAYS = 3650;

/** Cycles from just before `lo` up to (at least) `hi`, with any per-statement edits applied. */
export function buildCycles(acc: Account, statements: Statement[], lo: ISO, hi: ISO): Cycle[] {
  const bd = acc.billingDay || 1;
  const ov = new Map<string, Statement>();
  for (const s of statements) if (s.accountId === acc.id) ov.set(s.cycle, s);
  const floor = addDays(hi, -MAX_LOOKBACK_DAYS);
  let key = prevStatementBefore(bd, statementDateFor(bd, lo < floor ? floor : lo));
  let prev = prevStatementBefore(bd, key);
  const out: Cycle[] = [];
  for (let guard = 0; guard < 700; guard++) {
    const o = ov.get(key);
    let stmt = o?.stmtDate || key;
    if (stmt <= prev) stmt = addDays(prev, 1); // never let two statements overlap
    out.push({
      key, stmt, due: o?.dueDate || dueDateOf(stmt, acc.dueDays), start: addDays(prev, 1),
      billed: o?.billed ?? null, note: o?.note ?? '', edited: !!(o && (o.stmtDate || o.dueDate || o.billed != null)), ovId: o?.id
    });
    prev = stmt;
    if (stmt >= hi && key >= hi) break;
    key = nextStatementAfter(bd, key);
  }
  return out;
}

/**
 * If `date` is the day a statement is generated, a spend may have made that bill or missed it (banks differ,
 * it depends on the time of day). Returns both choices, or null on any other day.
 */
export function statementDaySplit(acc: Account, statements: Statement[], date: ISO): { thisStmt: ISO; nextKey: ISO; nextStmt: ISO } | null {
  const cycles = buildCycles(acc, statements, date, addDays(date, 62));
  const i = cycles.findIndex((c) => c.stmt === date);
  const next = cycles[i + 1];
  return i >= 0 && next ? { thisStmt: cycles[i].stmt, nextKey: next.key, nextStmt: next.stmt } : null;
}

/** Which cycle a transaction is billed on. Payments always go by date; others honour `billedOn`. */
export function cycleIndexOf(t: Pick<Txn, 'date' | 'type' | 'billedOn'>, cycles: Cycle[]): number {
  if (t.billedOn && t.type !== 'payment') {
    const i = cycles.findIndex((c) => c.key === t.billedOn || c.stmt === t.billedOn);
    if (i >= 0) return i;
  }
  let lo = 0, hi = cycles.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cycles[mid].stmt >= t.date) hi = mid; else lo = mid + 1;
  }
  return lo;
}

function cyclesFor(acc: Account, statements: Statement[], txns: Txn[], today: ISO): Cycle[] {
  let lo = today;
  for (const t of txns) { if (t.date < lo) lo = t.date; if (t.billedOn && t.billedOn < lo) lo = t.billedOn; }
  return buildCycles(acc, statements, lo, addDays(today, 62));
}

// ---------- credit card state ----------

export type BillStatus = 'clear' | 'paid' | 'upcoming' | 'soon' | 'urgent' | 'overdue';

export interface CardState {
  outstanding: number;
  available: number;
  utilization: number; // 0..n (1 = 100%)
  lastStmt: ISO;
  lastKey: ISO; // cycle key of the last statement (used when editing it)
  lastDue: ISO;
  nextStmt: ISO;
  nextKey: ISO;
  nextDue: ISO;
  daysToNextStmt: number;
  daysSinceStmt: number;
  cycleProgress: number; // 0..1 through the current cycle
  billedTotal: number; // closing balance on the last statement (or the bank's printed amount)
  billedPaid: number; // payments made since that statement
  billedDue: number; // still to pay on that statement
  unbilled: number; // spends since the last statement
  overpaid: number;
  lastEdited: boolean;
  dueDate: ISO | null; // due date of the unpaid statement (if any)
  daysToDue: number | null;
  status: BillStatus;
  /** date used to sort bills: due date if something is due, else the next due date */
  sortDate: ISO;
}

export function statusFor(daysToDue: number): BillStatus {
  if (daysToDue < 0) return 'overdue';
  if (daysToDue <= 3) return 'urgent';
  if (daysToDue <= 7) return 'soon';
  return 'upcoming';
}

export function cardState(acc: Account, all: Txn[], today: ISO, statements: Statement[] = []): CardState {
  const txns = all.filter((t) => t.accountId === acc.id && t.date <= today);
  const cycles = cyclesFor(acc, statements, txns, today);
  let li = 0;
  for (let i = 0; i < cycles.length; i++) if (cycles[i].stmt <= today) li = i;
  const lastC = cycles[li];
  const nextC = cycles[li + 1] ?? cycles[li];

  let outstanding = acc.openingBalance;
  let atStmt = acc.openingBalance;
  let paymentsAfter = 0;
  for (const t of txns) {
    const d = creditDelta(t);
    outstanding += d;
    if (t.type === 'payment') {
      if (t.date <= lastC.stmt) atStmt += d; else paymentsAfter += t.amount;
    } else if (cycleIndexOf(t, cycles) <= li) atStmt += d;
  }
  outstanding = round2(outstanding);
  const computed = round2(Math.max(0, atStmt));
  const billedTotal = lastC.billed != null ? round2(lastC.billed) : computed;
  const billedPaidRaw = Math.min(paymentsAfter, billedTotal);
  const billedDue = round2(Math.max(0, billedTotal - paymentsAfter));
  const overpaid = round2(Math.max(0, paymentsAfter - billedTotal));
  const unbilled = round2(outstanding - billedDue);

  let status: BillStatus;
  let dueDate: ISO | null = null;
  let daysToDue: number | null = null;
  if (billedDue > EPS) {
    dueDate = lastC.due;
    daysToDue = diffDays(lastC.due, today);
    status = statusFor(daysToDue);
  } else {
    status = billedTotal > EPS ? 'paid' : 'clear';
  }

  const cycleLen = Math.max(1, diffDays(nextC.stmt, lastC.stmt));
  const since = diffDays(today, lastC.stmt);

  return {
    outstanding,
    available: round2(acc.limit - outstanding),
    utilization: acc.limit > 0 ? Math.max(0, outstanding) / acc.limit : 0,
    lastStmt: lastC.stmt,
    lastKey: lastC.key,
    lastDue: lastC.due,
    nextStmt: nextC.stmt,
    nextKey: nextC.key,
    nextDue: nextC.due,
    daysToNextStmt: diffDays(nextC.stmt, today),
    daysSinceStmt: since,
    cycleProgress: Math.min(1, since / cycleLen),
    billedTotal,
    billedPaid: round2(billedPaidRaw),
    billedDue,
    unbilled,
    overpaid,
    lastEdited: lastC.edited,
    dueDate,
    daysToDue,
    status,
    sortDate: dueDate ?? nextC.due
  };
}

// ---------- shared credit limits ----------

/** One shared limit, worked out: what every linked card has used together, and what is left. */
export interface GroupState {
  id: string;
  name: string;
  limit: number;
  used: number; // sum of what each member owes (a card in credit never reduces another's usage)
  available: number;
  utilization: number; // 0..n (1 = 100%)
  members: { id: string; used: number }[];
}

/** Keeps only groups that still have two or more live credit cards; a card belongs to at most one group. */
export function validGroups(groups: LimitGroup[] | undefined, accounts: Account[]): LimitGroup[] {
  const live = new Map(accounts.filter((a) => a.kind === 'credit' && !a.archived).map((a) => [a.id, a]));
  const taken = new Set<string>();
  const out: LimitGroup[] = [];
  for (const g of groups ?? []) {
    const ids = g.cardIds.filter((id) => live.has(id) && !taken.has(id));
    if (ids.length < 2) continue;
    ids.forEach((id) => taken.add(id));
    const limit = g.limit > 0 ? g.limit : Math.max(...ids.map((id) => live.get(id)!.limit));
    out.push({ ...g, limit, cardIds: ids });
  }
  return out;
}

/** Shared-limit numbers for every linked card (each member id points at the same group). Unlinked cards are not in the map. */
export function limitGroupStates(groups: LimitGroup[] | undefined, accounts: Account[], states: Map<string, CardState>): Map<string, GroupState> {
  const out = new Map<string, GroupState>();
  for (const g of validGroups(groups, accounts)) {
    const members = g.cardIds.map((id) => ({ id, used: round2(Math.max(0, states.get(id)?.outstanding ?? 0)) }));
    const used = round2(members.reduce((n, m) => n + m.used, 0));
    const gs: GroupState = { id: g.id, name: g.name, limit: g.limit, used, available: round2(g.limit - used), utilization: g.limit > 0 ? used / g.limit : 0, members };
    for (const id of g.cardIds) out.set(id, gs);
  }
  return out;
}

/** The limit numbers to show for a card: its own, or the shared limit when it is linked. */
export interface Usage { limit: number; used: number; available: number; utilization: number; shared: GroupState | null }
export function usageOf(acc: Account, s: CardState, g?: GroupState | null): Usage {
  if (g) return { limit: g.limit, used: g.used, available: g.available, utilization: g.utilization, shared: g };
  return { limit: acc.limit, used: Math.max(0, s.outstanding), available: s.available, utilization: s.utilization, shared: null };
}

// ---------- statement history ----------

export type StmtStatus = 'clear' | 'paid' | 'partial' | 'due' | 'overdue' | 'carried';

export interface StatementRow {
  key: ISO; // cycle key (stable id)
  stmtDate: ISO;
  dueDate: ISO;
  periodStart: ISO;
  periodEnd: ISO;
  spends: number;
  credits: number;
  closing: number; // amount of the statement (total due) – the bank's amount if you entered it
  tracked: number; // what Fynero adds up from your transactions
  bankAmount: number | null;
  paid: number;
  status: StmtStatus;
  isLatest: boolean;
  edited: boolean;
  note: string;
}

export function statementHistory(acc: Account, all: Txn[], today: ISO, max = 18, statements: Statement[] = []): StatementRow[] {
  const txns = all.filter((t) => t.accountId === acc.id && t.date <= today);
  if (!txns.length) return [];
  const cycles = cyclesFor(acc, statements, txns, today);
  const n = cycles.length;
  let li = 0;
  for (let i = 0; i < n; i++) if (cycles[i].stmt <= today) li = i;

  const spends = new Array<number>(n + 1).fill(0);
  const credits = new Array<number>(n + 1).fill(0);
  const delta = new Array<number>(n + 1).fill(0);
  const paid = new Array<number>(n + 1).fill(0);
  let first = li;
  for (const t of txns) {
    const i = Math.min(cycleIndexOf(t, cycles), n);
    if (i < first) first = i;
    delta[i] += creditDelta(t);
    if (t.type === 'expense') spends[i] += t.amount; else credits[i] += t.amount;
    if (t.type === 'payment' && i > 0) paid[i - 1] += t.amount; // paid the statement before the cycle it falls in
  }
  const closing: number[] = [];
  let run = acc.openingBalance;
  for (let i = 0; i <= li; i++) { run += delta[i]; closing[i] = round2(run); }

  const rows: StatementRow[] = [];
  for (let i = li, k = 0; i >= Math.max(0, first) && k < max; i--, k++) {
    const c = cycles[i];
    const tracked = closing[i];
    const amount = c.billed != null ? round2(c.billed) : tracked;
    const p = round2(paid[i]);
    let status: StmtStatus;
    if (amount <= EPS) status = 'clear';
    else if (p >= amount - EPS) status = 'paid';
    else if (i === li) status = diffDays(c.due, today) < 0 ? 'overdue' : p > EPS ? 'partial' : 'due';
    else status = 'carried';
    rows.push({
      key: c.key, stmtDate: c.stmt, dueDate: c.due, periodStart: c.start, periodEnd: c.stmt,
      spends: round2(spends[i]), credits: round2(credits[i]), closing: amount, tracked, bankAmount: c.billed != null ? round2(c.billed) : null,
      paid: p, status, isLatest: i === li, edited: c.edited, note: c.note
    });
  }
  return rows;
}

/** What belongs on one statement: the entries billed on it, and the payments made towards it afterwards. */
export function txnsInStatement(acc: Account, all: Txn[], today: ISO, statements: Statement[], key: ISO): { inBill: Txn[]; paidAfter: Txn[] } {
  const txns = all.filter((t) => t.accountId === acc.id && t.date <= today);
  const cycles = cyclesFor(acc, statements, txns, today);
  const i = cycles.findIndex((c) => c.key === key || c.stmt === key);
  const newest = (a: Txn, b: Txn) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt.localeCompare(a.createdAt));
  if (i < 0) return { inBill: [], paidAfter: [] };
  const inBill: Txn[] = [], paidAfter: Txn[] = [];
  for (const t of txns) {
    const j = cycleIndexOf(t, cycles);
    if (j === i) inBill.push(t);
    else if (t.type === 'payment' && j === i + 1) paidAfter.push(t);
  }
  return { inBill: inBill.sort(newest), paidAfter: paidAfter.sort(newest) };
}

/** Statements to pick from when pinning a spend to one (latest first). */
export function statementChoices(acc: Account, statements: Statement[], txns: Txn[], today: ISO, around: ISO, count = 7): Cycle[] {
  const cycles = cyclesFor(acc, statements, txns.filter((t) => t.accountId === acc.id), today);
  let i = cycles.findIndex((c) => c.stmt >= around);
  if (i < 0) i = cycles.length - 1;
  return cycles.slice(Math.max(1, i - Math.floor(count / 2)), Math.max(1, i - Math.floor(count / 2)) + count);
}

// ---------- savings accounts ----------

export interface SavingsState {
  /** Money in the account today (everything up to today, all months). */
  balance: number;
  /** This calendar month only: everything credited / debited by the bank. */
  monthIn: number;
  monthOut: number;
  /** This month, what YOU spent: debits minus the part paid for other people, and minus moves between your own accounts (transfers, card bill payments). */
  monthOwn: number;
  /** This month, the part of your debits that was paid for other people (they owe it back, it is not your spending). */
  monthLent: number;
  /** This month, money moved between your own accounts or paid to your own card (not spending). */
  monthMoved: number;
}

export function savingsState(acc: Account, all: Txn[], today: ISO): SavingsState {
  const mk = today.slice(0, 7);
  let balance = acc.openingBalance, monthIn = 0, monthOut = 0, monthOwn = 0, monthLent = 0, monthMoved = 0;
  for (const t of all) {
    if (t.accountId !== acc.id || t.date > today) continue;
    const d = savingsDelta(t);
    balance += d;
    if (!t.date.startsWith(mk)) continue;
    if (d >= 0) { monthIn += d; continue; }
    monthOut -= d;
    if (t.groupId) { monthMoved -= d; continue; }
    const lent = Math.min(owedTotal(t), -d);
    monthLent += lent;
    monthOwn += -d - lent;
  }
  return { balance: round2(balance), monthIn: round2(monthIn), monthOut: round2(monthOut), monthOwn: round2(monthOwn), monthLent: round2(monthLent), monthMoved: round2(monthMoved) };
}

// ---------- money lent to other people (tags) ----------

/** One payment (or the part of one) that went towards a spend. */
export interface ItemPay { id: string; amount: number; date: ISO; method: PayMethod | null }

export type ItemStatus = 'overdue' | 'billed' | 'unbilled' | 'paid';

/** A spend that is overdue, or billed and due within this many days, is "urgent". */
export const URGENT_DAYS = 3;

export interface LedgerItem {
  txn: Txn;
  owed: number; // original amount for this person
  remaining: number;
  stmtDate: ISO | null;
  dueDate: ISO | null;
  billed: boolean;
  overdue: boolean;
  status: ItemStatus;
  daysToDue: number | null; // only for what is still open and has a due date
  urgent: boolean;
  payments: ItemPay[]; // what has been paid towards this spend, oldest first
  paidOn: ISO | null; // the day the last part was paid, once nothing is left
}

export interface PersonLedger {
  tag: Tag;
  totalLent: number;
  settled: number;
  outstanding: number;
  billedOutstanding: number;
  unbilledOutstanding: number;
  extraPaid: number; // they paid more than they owed
  nextDue: ISO | null;
  overdue: boolean;
  urgent: boolean; // something is overdue or due within URGENT_DAYS
  urgentAmount: number;
  items: LedgerItem[]; // everything, oldest first (settled items have remaining 0)
}

/** What everyone tagged on this spend owes together (one person: the same as before). An untagged spend counts as the whole amount. */
export const owedAmount = (t: Txn) => (t.tagId ? owedTotal(t) : t.tagAmount != null ? Math.min(t.tagAmount, t.amount) : t.amount);

export function personLedger(
  tag: Tag,
  txns: Txn[],
  settlements: Settlement[],
  accounts: Map<string, Account>,
  today: ISO,
  statements: Statement[] = []
): PersonLedger {
  const mine = txns
    .filter((t) => t.type === 'expense' && isTaggedTo(t, tag.id))
    .sort((a, b) => (a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date < b.date ? -1 : 1));
  const paidList = settlements.filter((s) => s.tagId === tag.id);
  const settled = round2(paidList.reduce((s, x) => s + x.amount, 0));

  const cache = new Map<string, Cycle[]>();
  const cyclesOf = (acc: Account) => {
    let c = cache.get(acc.id);
    if (!c) { c = cyclesFor(acc, statements, mine.filter((t) => t.accountId === acc.id), today); cache.set(acc.id, c); }
    return c;
  };
  // when each spend gets billed / is due (savings accounts have no bill: always "billed")
  const meta = new Map<string, { stmtDate: ISO | null; dueDate: ISO | null; billed: boolean }>();
  for (const t of mine) {
    const acc = accounts.get(t.accountId);
    let stmtDate: ISO | null = null, dueDate: ISO | null = null, billed = true;
    if (acc && acc.kind === 'credit') {
      const cs = cyclesOf(acc);
      const c = cs[Math.min(cycleIndexOf(t, cs), cs.length - 1)];
      stmtDate = c.stmt;
      billed = stmtDate <= today;
      dueDate = c.due;
    }
    meta.set(t.id, { stmtDate, dueDate, billed });
  }

  // ---- who paid what towards which spend ----
  type Pool = { s: Settlement; left: number };
  const used = new Map<string, number>(); // txn id -> amount already paid back
  const paysOf = new Map<string, ItemPay[]>();
  const room = (t: Txn) => owedBy(t, tag.id) - (used.get(t.id) ?? 0);
  const pay = (t: Txn, s: Settlement, u: number) => {
    used.set(t.id, (used.get(t.id) ?? 0) + u);
    const list = paysOf.get(t.id) ?? [];
    list.push({ id: s.id, amount: round2(u), date: s.date, method: methodOf(s) });
    paysOf.set(t.id, list);
  };
  /** pays the oldest open spends that pass `ok`; returns what was not needed */
  const spread = (s: Settlement, amount: number, ok: (t: Txn) => boolean): number => {
    let left = amount;
    for (const t of mine) {
      if (left <= EPS) break;
      if (!ok(t)) continue;
      const r = room(t);
      if (r <= EPS) continue;
      const u = Math.min(left, r);
      left -= u;
      pay(t, s, u);
    }
    return left > EPS ? left : 0;
  };
  const made = [...paidList].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const isParted = (s: Settlement) => !!s.accountId && accounts.has(s.accountId) && (s.part === 'billed' || s.part === 'unbilled');
  const cardPools: Pool[] = [];
  const generalPools: Pool[] = [];
  const toPool = (s: Settlement, left: number) => {
    if (left <= EPS) return;
    (s.accountId && accounts.has(s.accountId) ? cardPools : generalPools).push({ s, left });
  };

  // 0) a payment for chosen spends: those spends first; what is left over follows the normal rules
  const targeted = new Set<string>();
  for (const s of made) {
    if (!s.txnIds?.length || isParted(s)) continue;
    targeted.add(s.id);
    const want = new Set(s.txnIds);
    toPool(s, spread(s, s.amount, (t) => want.has(t.id)));
  }
  // 1) "billed only" / "unbilled only" payments: only the spends that were billed (or not) on the day it was paid
  for (const s of made.filter(isParted)) {
    const left = spread(s, s.amount, (t) => {
      if (t.accountId !== s.accountId) return false;
      const m = meta.get(t.id)!;
      const wasBilled = m.stmtDate == null || m.stmtDate <= s.date;
      return (s.part === 'billed') === wasBilled;
    });
    if (left > EPS) generalPools.push({ s, left }); // paid more than that part needed → counts for the others
  }
  // 2) a payment for one card ("Paid off" on that card): that card's oldest spends
  for (const s of made) if (!isParted(s) && !targeted.has(s.id)) toPool(s, s.amount);
  for (const c of cardPools.sort((a, b) => a.s.createdAt.localeCompare(b.s.createdAt))) {
    const left = spread(c.s, c.left, (t) => t.accountId === c.s.accountId);
    if (left > EPS) generalPools.push({ s: c.s, left }); // paid more than that card needed → counts for the others
  }
  // 3) a general payment: the oldest spends of any card
  let pool = 0;
  for (const g of generalPools.sort((a, b) => a.s.createdAt.localeCompare(b.s.createdAt))) pool += spread(g.s, g.left, () => true);

  const items: LedgerItem[] = mine.map((t) => {
    const owed = owedBy(t, tag.id);
    const { stmtDate, dueDate, billed } = meta.get(t.id)!;
    const remaining = round2(owed - (used.get(t.id) ?? 0));
    const done = remaining <= EPS;
    const overdue = !done && !!dueDate && dueDate < today;
    const daysToDue = !done && dueDate ? diffDays(dueDate, today) : null;
    const payments = (paysOf.get(t.id) ?? []).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const status: ItemStatus = done ? 'paid' : overdue ? 'overdue' : billed ? 'billed' : 'unbilled';
    const urgent = overdue || (!done && billed && daysToDue != null && daysToDue <= URGENT_DAYS);
    return { txn: t, owed, remaining, stmtDate, dueDate, billed, overdue, status, daysToDue, urgent, payments, paidOn: done && payments.length ? payments[payments.length - 1].date : null };
  });
  const open = items.filter((i) => i.remaining > EPS);
  const totalLent = round2(items.reduce((s, i) => s + i.owed, 0));
  const dues = open.map((i) => i.dueDate).filter(Boolean) as ISO[];
  return {
    tag,
    totalLent,
    settled,
    outstanding: round2(open.reduce((s, i) => s + i.remaining, 0)),
    billedOutstanding: round2(open.filter((i) => i.billed).reduce((s, i) => s + i.remaining, 0)),
    unbilledOutstanding: round2(open.filter((i) => !i.billed).reduce((s, i) => s + i.remaining, 0)),
    extraPaid: round2(Math.max(0, pool)),
    nextDue: dues.length ? dues.reduce((a, b) => (a < b ? a : b)) : null,
    overdue: open.some((i) => i.overdue),
    urgent: open.some((i) => i.urgent),
    urgentAmount: round2(open.filter((i) => i.urgent).reduce((x, i) => x + i.remaining, 0)),
    items
  };
}

/** One card or account inside a person's ledger: everything they owe on it, with its own status. */
export interface LedgerGroup {
  account: Account;
  items: LedgerItem[]; // newest first
  count: number;
  owed: number; // total this person ever owed on this card/account
  paid: number; // already paid back
  remaining: number;
  billedRemaining: number; // on statements that are already generated
  unbilledRemaining: number; // not billed yet
  nextDue: ISO | null; // earliest due date among what is still open
  nextStmt: ISO | null; // when the not-yet-billed part gets billed
  overdue: boolean;
  state: 'overdue' | 'billed' | 'unbilled' | 'paid';
}

const GROUP_RANK = { overdue: 0, billed: 1, unbilled: 2, paid: 3 } as const;

/** One card or account's group from the spends that belong to it. */
export function makeGroup(account: Account, list: LedgerItem[]): LedgerGroup {
  const open = list.filter((i) => i.remaining > EPS);
  const owed = round2(list.reduce((s, i) => s + i.owed, 0));
  const remaining = round2(open.reduce((s, i) => s + i.remaining, 0));
  const billedRemaining = round2(open.filter((i) => i.billed).reduce((s, i) => s + i.remaining, 0));
  const unbilledRemaining = round2(open.filter((i) => !i.billed).reduce((s, i) => s + i.remaining, 0));
  const dues = open.map((i) => i.dueDate).filter(Boolean) as ISO[];
  const stmts = open.filter((i) => !i.billed).map((i) => i.stmtDate).filter(Boolean) as ISO[];
  const overdue = open.some((i) => i.overdue);
  const state: LedgerGroup['state'] = remaining <= EPS ? 'paid' : overdue ? 'overdue' : billedRemaining > EPS ? 'billed' : 'unbilled';
  return {
    account, items: [...list].sort((a, b) => (a.txn.date < b.txn.date ? 1 : a.txn.date > b.txn.date ? -1 : b.txn.createdAt.localeCompare(a.txn.createdAt))),
    count: list.length, owed, paid: round2(owed - remaining), remaining, billedRemaining, unbilledRemaining,
    nextDue: dues.length ? dues.reduce((a, b) => (a < b ? a : b)) : null,
    nextStmt: stmts.length ? stmts.reduce((a, b) => (a < b ? a : b)) : null,
    overdue, state
  };
}

/** Overdue, billed (earliest due first), unbilled, paid off. */
export function sortGroups(groups: LedgerGroup[]): LedgerGroup[] {
  return [...groups].sort((a, b) =>
    GROUP_RANK[a.state] - GROUP_RANK[b.state] ||
    (a.nextDue ?? '9999').localeCompare(b.nextDue ?? '9999') ||
    (a.nextStmt ?? '9999').localeCompare(b.nextStmt ?? '9999') ||
    b.remaining - a.remaining);
}

/** Splits a person's ledger by card / savings account. Order: overdue, billed (earliest due first), unbilled, paid off. */
export function ledgerGroups(ledger: PersonLedger, accounts: Map<string, Account>): LedgerGroup[] {
  const by = new Map<string, LedgerItem[]>();
  for (const i of ledger.items) by.set(i.txn.accountId, [...(by.get(i.txn.accountId) ?? []), i]);
  const out: LedgerGroup[] = [];
  for (const [id, list] of by) {
    const account = accounts.get(id);
    if (account) out.push(makeGroup(account, list));
  }
  return sortGroups(out);
}

// ---------- spending helpers used by analytics ----------

export const isSpendCategory = (c: string) => !NON_SPEND_CATEGORIES.includes(c);

/** How much this txn counts as spending (refunds reduce it; payments/income are not spending). */
export function spendAmount(t: Txn): number {
  if (!isSpendCategory(t.category)) return 0;
  if (t.type === 'expense') return t.amount;
  if (t.type === 'refund') return -t.amount;
  return 0;
}

export function incomeAmount(t: Txn, acc?: Account): number {
  if (!isSpendCategory(t.category)) return 0;
  if (t.type === 'income' && acc?.kind === 'savings') return t.amount;
  return 0;
}

// ---------- colours for usage ----------

export function usageColor(u: number): string {
  if (u < 0.3) return 'var(--good)';
  if (u < 0.6) return 'var(--warn)';
  if (u < 0.8) return 'var(--serious)';
  return 'var(--bad)';
}

export function usageLabel(u: number): string {
  if (u < 0.3) return 'Healthy';
  if (u < 0.6) return 'Moderate';
  if (u < 0.8) return 'High';
  return 'Very high';
}

export function statusColor(s: BillStatus | StmtStatus): string {
  switch (s) {
    case 'overdue': return 'var(--bad)';
    case 'urgent': return 'var(--serious)';
    case 'soon': case 'partial': case 'due': return 'var(--warn)';
    case 'upcoming': return 'var(--info)';
    case 'paid': case 'clear': return 'var(--good)';
    default: return 'var(--muted)';
  }
}

export function statusText(s: CardState): string {
  switch (s.status) {
    case 'overdue': return `Overdue by ${Math.abs(s.daysToDue!)} day${Math.abs(s.daysToDue!) === 1 ? '' : 's'}`;
    case 'urgent': case 'soon': case 'upcoming':
      return s.daysToDue === 0 ? 'Due today' : s.daysToDue === 1 ? 'Due tomorrow' : `Due in ${s.daysToDue} days`;
    case 'paid': return 'Paid';
    default: return 'No bill due';
  }
}
