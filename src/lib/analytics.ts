import type { Account, ISO, Txn } from '../data/types';
import { incomeAmount, owedAmount, round2, spendAmount } from './cycle';
import { addMonths, daysInMonth, diffDays, fmtMonthYear, parts } from './dates';
import { fmtMoney, fmtPct } from './format';
import { catOf } from './categories';

export type PeriodKind = 'month' | 'year';
export interface Period { kind: PeriodKind; key: string } // 'YYYY-MM' | 'YYYY'

export const periodOf = (kind: PeriodKind, today: ISO): Period => ({ kind, key: kind === 'month' ? today.slice(0, 7) : today.slice(0, 4) });

export function shiftPeriod(p: Period, delta: number): Period {
  if (p.kind === 'year') return { kind: 'year', key: String(Number(p.key) + delta) };
  const [y, m] = p.key.split('-').map(Number);
  const n = addMonths(y, m, delta);
  return { kind: 'month', key: `${n.y}-${String(n.m).padStart(2, '0')}` };
}

export const periodLabel = (p: Period) => (p.kind === 'year' ? p.key : fmtMonthYear(p.key));
export const inPeriod = (d: ISO, p: Period) => d.startsWith(p.key);

export interface SpendRow { txn: Txn; amount: number; account?: Account }

export function spendRows(txns: Txn[], accounts: Map<string, Account>, p: Period): SpendRow[] {
  const out: SpendRow[] = [];
  for (const t of txns) {
    if (!inPeriod(t.date, p)) continue;
    const a = spendAmount(t);
    if (a !== 0) out.push({ txn: t, amount: a, account: accounts.get(t.accountId) });
  }
  return out;
}

/** Savings account entries in the period: money going out (debits) or coming in (credits). Moves between your own accounts are left out. */
export function savingsRows(txns: Txn[], accounts: Map<string, Account>, p: Period, dir: 'out' | 'in'): SpendRow[] {
  const out: SpendRow[] = [];
  for (const t of txns) {
    if (!inPeriod(t.date, p) || t.groupId) continue;
    const a = accounts.get(t.accountId);
    if (a?.kind !== 'savings' || a.archived) continue;
    if ((t.type === 'expense') !== (dir === 'out')) continue;
    if (t.amount > 0) out.push({ txn: t, amount: t.amount, account: a });
  }
  return out;
}

export const sum = (rows: SpendRow[]) => round2(rows.reduce((s, r) => s + r.amount, 0));

export function byCategory(rows: SpendRow[]) {
  const m = new Map<string, { category: string; amount: number; count: number }>();
  for (const r of rows) {
    const c = m.get(r.txn.category) ?? { category: r.txn.category, amount: 0, count: 0 };
    c.amount += r.amount; c.count++;
    m.set(r.txn.category, c);
  }
  return [...m.values()].filter((c) => c.amount > 0).sort((a, b) => b.amount - a.amount).map((c) => ({ ...c, amount: round2(c.amount) }));
}

export function byDay(rows: SpendRow[], monthKey: string): number[] {
  const [y, m] = monthKey.split('-').map(Number);
  const out = new Array(daysInMonth(y, m)).fill(0);
  for (const r of rows) out[Number(r.txn.date.slice(8, 10)) - 1] += r.amount;
  return out.map(round2);
}

export function byMonth(rows: SpendRow[]): number[] {
  const out = new Array(12).fill(0);
  for (const r of rows) out[Number(r.txn.date.slice(5, 7)) - 1] += r.amount;
  return out.map(round2);
}

export function byAccount(rows: SpendRow[]) {
  const m = new Map<string, { account: Account; amount: number; count: number }>();
  for (const r of rows) {
    if (!r.account) continue;
    const c = m.get(r.account.id) ?? { account: r.account, amount: 0, count: 0 };
    c.amount += r.amount; c.count++;
    m.set(r.account.id, c);
  }
  return [...m.values()].filter((c) => c.amount > 0).sort((a, b) => b.amount - a.amount).map((c) => ({ ...c, amount: round2(c.amount) }));
}

export function topMerchants(rows: SpendRow[], n = 6) {
  const m = new Map<string, { name: string; amount: number; count: number }>();
  for (const r of rows) {
    if (r.amount <= 0) continue;
    const name = r.txn.description.replace(/\[.*?\]/g, '').replace(/^UPI[-\s]*/i, '').trim().slice(0, 28) || 'Unknown';
    const k = name.toLowerCase();
    const c = m.get(k) ?? { name, amount: 0, count: 0 };
    c.amount += r.amount; c.count++;
    m.set(k, c);
  }
  return [...m.values()].sort((a, b) => b.amount - a.amount).slice(0, n).map((c) => ({ ...c, amount: round2(c.amount) }));
}

/** The same rows with the part paid for other people taken out, so only YOUR share of each debit is left. */
export function ownShare(rows: SpendRow[]): SpendRow[] {
  return rows
    .map((r) => (r.txn.tagId && r.txn.type === 'expense' ? { ...r, amount: round2(r.amount - owedAmount(r.txn)) } : r))
    .filter((r) => r.amount > 0.004);
}

/** Money spent on behalf of other people inside the rows. */
export function forOthers(rows: SpendRow[]): number {
  return round2(rows.reduce((s, r) => (r.txn.tagId && r.txn.type === 'expense' ? s + owedAmount(r.txn) : s), 0));
}

export function incomeTotal(txns: Txn[], accounts: Map<string, Account>, p: Period): number {
  return round2(txns.reduce((s, t) => (inPeriod(t.date, p) ? s + incomeAmount(t, accounts.get(t.accountId)) : s), 0));
}

export interface Insight { icon: string; tone: 'good' | 'warn' | 'info' | 'bad'; title: string; text: string }

export function buildInsights(opts: {
  p: Period; today: ISO; rows: SpendRow[]; prevRows: SpendRow[]; accounts: Map<string, Account>;
}): Insight[] {
  const { p, today, rows, prevRows } = opts;
  const out: Insight[] = [];
  const total = sum(rows);
  const prev = sum(prevRows);
  const unit = p.kind === 'month' ? 'month' : 'year';
  if (total <= 0) return [{ icon: 'sprout', tone: 'info', title: 'Nothing spent yet', text: `No spending recorded for this ${unit}. Add a transaction and the story builds itself.` }];

  if (prev > 0) {
    const ch = (total - prev) / prev;
    const up = ch > 0;
    out.push({
      icon: up ? 'up' : 'down', tone: Math.abs(ch) < 0.05 ? 'info' : up ? 'warn' : 'good',
      title: up ? `Up ${fmtPct(Math.abs(ch))} on last ${unit}` : `Down ${fmtPct(Math.abs(ch))} on last ${unit}`,
      text: `You spent ${fmtMoney(total)} vs ${fmtMoney(prev)} in the ${unit} before. ${up ? 'Check the biggest category below to see where it went.' : 'Nice — that is money you kept.'}`
    });
  }

  const cats = byCategory(rows);
  if (cats.length) {
    const c = cats[0];
    out.push({
      icon: 'pie', tone: 'info', title: `${c.category} leads at ${fmtPct(c.amount / total)}`,
      text: `${fmtMoney(c.amount)} across ${c.count} purchase${c.count === 1 ? '' : 's'}. If one category is over a third of your spending, it is the easiest place to trim.`
    });
  }

  const biggest = [...rows].sort((a, b) => b.amount - a.amount)[0];
  if (biggest) {
    out.push({
      icon: 'zap', tone: 'info', title: `Biggest single spend: ${fmtMoney(biggest.amount)}`,
      text: `${biggest.txn.description || biggest.txn.category} on ${biggest.txn.date.slice(8, 10)}/${biggest.txn.date.slice(5, 7)}.`
    });
  }

  if (p.kind === 'month' && p.key === today.slice(0, 7)) {
    const { y, m, d } = parts(today);
    const dim = daysInMonth(y, m);
    const avg = total / Math.max(1, d);
    out.push({
      icon: 'calc', tone: 'info', title: `About ${fmtMoney(avg)} a day`,
      text: `If you keep this pace, the month will finish near ${fmtMoney(avg * dim)}.`
    });
  } else if (p.kind === 'year') {
    const months = byMonth(rows);
    const nonZero = months.filter((x) => x > 0);
    if (nonZero.length > 1) {
      const maxI = months.indexOf(Math.max(...months));
      out.push({
        icon: 'calendar', tone: 'info', title: `Busiest month: ${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][maxI]}`,
        text: `${fmtMoney(months[maxI])} — about ${fmtMoney(total / nonZero.length)} in an average month.`
      });
    }
  }

  const others = forOthers(rows);
  if (others > 0) {
    out.push({
      icon: 'users', tone: 'warn', title: `${fmtMoney(others)} was for other people`,
      text: `That is ${fmtPct(others / total)} of your card and account spending. It should come back to you — check the People tab.`
    });
  }
  return out;
}

export { diffDays };
