/**
 * What part of a person's ledger is on screen (and goes into their PDF / picture):
 * pending only, one kind of status, one card, and (for paid spends) how it was paid.
 */
import type { Account } from '../data/types';
import { makeGroup, round2, sortGroups, type LedgerGroup, type LedgerItem } from './cycle';
import { methodMatches } from './payMethod';

const EPS = 0.005;

export type ViewStatus = 'open' | 'billed' | 'unbilled' | 'overdue' | 'paid' | 'all';
export type ViewMethod = 'any' | 'cash' | 'bank';
export interface PersonView { status: ViewStatus; accountId: string | null; method: ViewMethod }

/** What people see first: everything still pending, every card. */
export const OPEN_VIEW: PersonView = { status: 'open', accountId: null, method: 'any' };
/** Every spend and every payment. */
export const ALL_VIEW: PersonView = { status: 'all', accountId: null, method: 'any' };

export const isOpenView = (v: PersonView) => v.status === 'open' && !v.accountId && v.method === 'any';
/** Views that list only what is still owed: their pictures and PDFs leave out paid spends and the payments table. */
export const isPendingView = (v: PersonView) => v.status === 'open' || v.status === 'billed' || v.status === 'unbilled' || v.status === 'overdue';
/** The method filter only means something for spends that have been paid. */
export const methodApplies = (v: PersonView) => v.status === 'paid' || v.status === 'all';

export const STATUS_LABEL: Record<ViewStatus, string> = {
  open: 'Pending', billed: 'Billed', unbilled: 'Not billed yet', overdue: 'Overdue', paid: 'Paid', all: 'Everything'
};

export function matchItem(it: LedgerItem, v: PersonView): boolean {
  if (v.accountId && it.txn.accountId !== v.accountId) return false;
  const open = it.remaining > EPS;
  switch (v.status) {
    case 'open': if (!open) return false; break;
    case 'billed': if (!open || !it.billed) return false; break; // billed includes overdue
    case 'unbilled': if (!open || it.billed) return false; break;
    case 'overdue': if (!open || !it.overdue) return false; break;
    case 'paid': if (open) return false; break;
    case 'all': break;
  }
  if (methodApplies(v) && v.method !== 'any') return it.payments.some((p) => methodMatches(p.method, v.method));
  return true;
}

/** The cards with only the spends that pass the view, totals worked out again from what is left. Empty cards are dropped. */
export function filterGroups(groups: LedgerGroup[], v: PersonView): LedgerGroup[] {
  const out: LedgerGroup[] = [];
  for (const g of groups) {
    const list = g.items.filter((i) => matchItem(i, v));
    if (list.length) out.push(makeGroup(g.account, list));
  }
  return sortGroups(out);
}

export interface ViewSummary {
  count: number; totalLent: number; received: number; outstanding: number;
  billedOutstanding: number; unbilledOutstanding: number; overdue: boolean; nextDue: string | null;
}
export function summarize(items: LedgerItem[]): ViewSummary {
  const open = items.filter((i) => i.remaining > EPS);
  const dues = open.map((i) => i.dueDate).filter(Boolean) as string[];
  const totalLent = round2(items.reduce((s, i) => s + i.owed, 0));
  const outstanding = round2(open.reduce((s, i) => s + i.remaining, 0));
  return {
    count: items.length, totalLent, outstanding, received: round2(totalLent - outstanding),
    billedOutstanding: round2(open.filter((i) => i.billed).reduce((s, i) => s + i.remaining, 0)),
    unbilledOutstanding: round2(open.filter((i) => !i.billed).reduce((s, i) => s + i.remaining, 0)),
    overdue: open.some((i) => i.overdue),
    nextDue: dues.length ? dues.reduce((a, b) => (a < b ? a : b)) : null
  };
}

/** "Billed · SBI ••1010 · Cash", or '' for the default view. */
export function describeView(v: PersonView, accounts: Map<string, Account>): string {
  if (isOpenView(v)) return '';
  const parts: string[] = [STATUS_LABEL[v.status]];
  const a = v.accountId ? accounts.get(v.accountId) : undefined;
  if (a) parts.push(`${a.bank}${a.name ? ' ' + a.name : ''} ••${a.last4}`);
  if (methodApplies(v) && v.method !== 'any') parts.push(v.method === 'cash' ? 'Cash' : 'Bank');
  return parts.join(' · ');
}
