// Savings account statements: pick a month or a date range, then narrow it by credit / debit and by category.
// The opening and closing balance always belong to the WHOLE account (like a bank statement), even when a filter hides some rows;
// every row shows the account balance right after it.
import type { Account, ISO, Txn } from '../data/types';
import { savingsDelta } from './cycle';
import { addDays, addMonths, clampedDate, daysInMonth, parts } from './dates';

export type Flow = 'all' | 'credit' | 'debit';
export type Period = { kind: 'month'; month: string } | { kind: 'range'; from: ISO; to: ISO };

export interface StmtFilter { period: Period; flow: Flow; categories: string[] }

export interface StmtLine { txn: Txn; credit: number; debit: number; balance: number }
export interface CatTotal { name: string; count: number; credit: number; debit: number }

export interface SavingsStatement {
  from: ISO; to: ISO;
  /** account balance at the start of the period (before the first day) */
  opening: number;
  /** account balance at the end of the period (up to today at most) */
  closing: number;
  /** totals of the rows that are listed (so they follow the filters) */
  credits: number; debits: number; count: number;
  lines: StmtLine[];
  categories: CatTotal[];
  filtered: boolean;
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const chrono = (a: Txn, b: Txn) => (a.date === b.date ? (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0) : a.date < b.date ? -1 : 1);

/** First and last day of a period. A range typed the wrong way round is swapped. */
export function periodBounds(p: Period): { from: ISO; to: ISO } {
  if (p.kind === 'month') {
    const { y, m } = parts(`${p.month}-01`);
    return { from: `${p.month}-01`, to: clampedDate(y, m, daysInMonth(y, m)) };
  }
  return p.from <= p.to ? { from: p.from, to: p.to } : { from: p.to, to: p.from };
}

/** Handy ranges: last 30 days, last 3 months, the Indian financial year (April to March). */
export function presetRange(id: '30d' | '3m' | 'fy' | 'lfy', today: ISO): { from: ISO; to: ISO } {
  if (id === '30d') return { from: addDays(today, -29), to: today };
  if (id === '3m') {
    const { y, m, d } = parts(today);
    const s = addMonths(y, m, -3);
    return { from: addDays(clampedDate(s.y, s.m, d), 1), to: today };
  }
  const { y, m } = parts(today);
  const fyStart = m >= 4 ? y : y - 1;
  const start = id === 'fy' ? fyStart : fyStart - 1;
  return { from: `${start}-04-01`, to: id === 'fy' ? today : `${start + 1}-03-31` };
}

/** Month list helper: "2026-11" moved by k months. */
export function shiftMonth(month: string, k: number): string {
  const { y, m } = parts(`${month}-01`);
  const n = addMonths(y, m, k);
  return `${n.y}-${String(n.m).padStart(2, '0')}`;
}

export function buildSavingsStatement(acc: Account, all: Txn[], f: StmtFilter, today: ISO): SavingsStatement {
  const { from, to: wanted } = periodBounds(f.period);
  const to = wanted > today ? today : wanted; // nothing after today has happened yet
  const mine = all.filter((t) => t.accountId === acc.id && t.date <= today).sort(chrono);

  let bal = acc.openingBalance, opening = acc.openingBalance, closing = acc.openingBalance;
  const lines: StmtLine[] = [];
  const catSet = new Set(f.categories);
  for (const t of mine) {
    const d = savingsDelta(t);
    if (t.date < from) opening = round2(opening + d);
    bal = round2(bal + d);
    if (t.date <= to) closing = bal;
    if (t.date < from || t.date > to) continue;
    const isCr = d >= 0;
    if (f.flow === 'credit' && !isCr) continue;
    if (f.flow === 'debit' && isCr) continue;
    if (catSet.size && !catSet.has(t.category)) continue;
    lines.push({ txn: t, credit: isCr ? t.amount : 0, debit: isCr ? 0 : t.amount, balance: bal });
  }
  // nothing after the period should count towards the closing balance
  if (to < from) closing = opening;

  const cats = new Map<string, CatTotal>();
  let credits = 0, debits = 0;
  for (const l of lines) {
    credits += l.credit; debits += l.debit;
    const c = cats.get(l.txn.category) ?? { name: l.txn.category, count: 0, credit: 0, debit: 0 };
    c.count++; c.credit += l.credit; c.debit += l.debit;
    cats.set(l.txn.category, c);
  }
  return {
    from, to, opening: round2(opening), closing: round2(closing), credits: round2(credits), debits: round2(debits), count: lines.length,
    lines, categories: [...cats.values()].sort((a, b) => b.credit + b.debit - (a.credit + a.debit)), filtered: f.flow !== 'all' || f.categories.length > 0
  };
}

/** Categories to offer as filter chips: what actually happened in this period (after the credit/debit choice), with counts. */
export function categoriesIn(acc: Account, all: Txn[], period: Period, flow: Flow, today: ISO): { name: string; count: number }[] {
  const s = buildSavingsStatement(acc, all, { period, flow, categories: [] }, today);
  return s.categories.map((c) => ({ name: c.name, count: c.count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** One line that says what the filters are, for the PDF and the screen. */
export function filterSummary(f: StmtFilter): string {
  const bits: string[] = [];
  if (f.flow !== 'all') bits.push(f.flow === 'credit' ? 'Credits only' : 'Debits only');
  if (f.categories.length) bits.push(`Category: ${f.categories.join(', ')}`);
  return bits.length ? bits.join('  |  ') : 'No filters: every entry in the period';
}

/** A file name that tells you what is inside: HDFC-4040-statement-2026-11 or HDFC-4040-statement-2026-04-01_to_2026-11-30 */
export function statementFileName(acc: Account, s: SavingsStatement, f: StmtFilter): string {
  const when = f.period.kind === 'month' ? f.period.month : `${s.from}_to_${s.to}`;
  const tail = [f.flow !== 'all' ? f.flow : '', f.categories.length ? 'filtered' : ''].filter(Boolean).join('-');
  return `${acc.bank}-${acc.last4}-statement-${when}${tail ? '-' + tail : ''}`.replace(/[^\w.-]+/g, '_');
}
