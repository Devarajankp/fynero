/**
 * Choose what goes into a backup.
 *
 * A backup is made of "parts" (cards, transactions, people and their payments, edited statement dates, app settings).
 * You can leave parts out, keep only some cards, and keep only transactions from a date onward.
 * Everything here is plain functions, so it is easy to test.
 */
import type { Account, ISO, Settings, Settlement, Statement, Tag, Txn } from '../data/types';
import { addMonths, clampedDate, parts as dateParts } from './dates';
import { sharesOf } from './shares';

export type PartKey = 'accounts' | 'txns' | 'people' | 'statements' | 'settings';
export const PART_KEYS: PartKey[] = ['accounts', 'txns', 'people', 'statements', 'settings'];

export interface Selection {
  parts: Record<PartKey, boolean>;
  /** card / account ids to keep; null = all of them */
  cardIds: string[] | null;
  /** keep transactions (and edited statements) from this date onward; null = all time */
  from: ISO | null;
}

export interface Source {
  accounts: Account[]; tags: Tag[]; txns: Txn[]; settlements: Settlement[]; statements: Statement[]; settings: Settings | null;
}

export interface BackupParts {
  accounts?: Account[]; txns?: Txn[]; tags?: Tag[]; settlements?: Settlement[]; statements?: Statement[]; settings?: Settings | null;
}

/** What a backup file says about itself (version 3 and newer). Older files have no such note and are complete. */
export interface BackupScope { parts: PartKey[]; cards: 'all' | number; from: ISO | null }

export const everything = (): Selection => ({
  parts: { accounts: true, txns: true, people: true, statements: true, settings: true }, cardIds: null, from: null
});

export const PART_LABEL: Record<PartKey, string> = {
  accounts: 'Cards and accounts',
  txns: 'Transactions',
  people: 'People and payments received',
  statements: 'Edited statement dates',
  settings: 'App settings'
};

/** Cards a backup of this selection would hold. */
export function chosenAccounts(src: Pick<Source, 'accounts'>, sel: Selection): Account[] {
  if (!sel.cardIds) return src.accounts;
  const keep = new Set(sel.cardIds);
  return src.accounts.filter((a) => keep.has(a.id));
}

/** Pure: the data a backup of this selection would contain. */
export function pickBackup(src: Source, sel: Selection): BackupParts {
  const out: BackupParts = {};
  const accs = chosenAccounts(src, sel);
  const ids = new Set(accs.map((a) => a.id));
  const allCards = !sel.cardIds;
  if (sel.parts.accounts) out.accounts = accs;

  let txns: Txn[] = [];
  if (sel.parts.txns) {
    txns = src.txns.filter((t) => (allCards || ids.has(t.accountId)) && (!sel.from || t.date >= sel.from));
    out.txns = txns;
  }
  if (sel.parts.people) {
    // people are shared by all cards, so every person comes along (nothing then points at a missing person)
    out.tags = src.tags;
    // payments received: for one card -> only if that card is kept; "oldest dues first" -> always
    out.settlements = src.settlements.filter((s) => !s.accountId || allCards || ids.has(s.accountId));
  }
  if (sel.parts.statements) {
    out.statements = src.statements.filter((s) => (allCards || ids.has(s.accountId)) && (!sel.from || s.cycle >= sel.from));
  }
  if (sel.parts.settings) out.settings = src.settings;
  return out;
}

/** Short counts for the summary line under the buttons. */
export function describeBackup(b: BackupParts) {
  const credit = (b.accounts ?? []).filter((a) => a.kind === 'credit').length;
  const savings = (b.accounts ?? []).filter((a) => a.kind === 'savings').length;
  return {
    credit, savings,
    accounts: b.accounts?.length ?? 0,
    txns: b.txns?.length ?? 0,
    tags: b.tags?.length ?? 0,
    settlements: b.settlements?.length ?? 0,
    statements: b.statements?.length ?? 0,
    settings: !!b.settings
  };
}

/** Things the user should know before saving (e.g. transactions without their cards). */
export function selectionWarnings(sel: Selection): string[] {
  const w: string[] = [];
  const any = PART_KEYS.some((k) => sel.parts[k]);
  if (!any) w.push('Nothing is ticked yet.');
  if (sel.parts.txns && !sel.parts.accounts) w.push('Transactions belong to cards. To restore them on a fresh install you also need the cards. They are fine to restore into an app that already has those cards.');
  if (sel.parts.statements && !sel.parts.accounts) w.push('Edited statement dates belong to cards too.');
  if (sel.parts.people && sel.cardIds && !sel.parts.txns) w.push('People are saved by name only, with no spends, because transactions are not ticked.');
  if (sel.cardIds && sel.cardIds.length === 0 && (sel.parts.accounts || sel.parts.txns)) w.push('No card is picked, so no cards or transactions will be saved.');
  return w;
}

/** The note written into the file. */
export function scopeOf(sel: Selection, src: Pick<Source, 'accounts'>): BackupScope {
  return {
    parts: PART_KEYS.filter((k) => sel.parts[k]),
    cards: sel.cardIds ? chosenAccounts(src, sel).length : 'all',
    from: sel.from
  };
}

/** True when a file holds every part (older backups, and "Everything"). A partial file must never replace everything. */
export function isComplete(scope: BackupScope | undefined): boolean {
  if (!scope) return true;
  return PART_KEYS.every((k) => scope.parts.includes(k)) && scope.cards === 'all' && !scope.from;
}

/**
 * Looks for things in a backup that point at something that is nowhere to be found
 * (for example transactions for a card that is neither in the file nor in the app).
 * Returns readable messages; an empty list means all good.
 */
export function missingParents(snap: BackupParts, have: { accountIds: Iterable<string>; tagIds: Iterable<string> }): string[] {
  const acc = new Set<string>([...have.accountIds, ...(snap.accounts ?? []).map((a) => a.id)]);
  const tag = new Set<string>([...have.tagIds, ...(snap.tags ?? []).map((t) => t.id)]);
  const msgs: string[] = [];
  const noCard = (snap.txns ?? []).filter((t) => !acc.has(t.accountId)).length;
  if (noCard) msgs.push(`${noCard} transaction${noCard === 1 ? '' : 's'} belong to cards that are not in this file or in your app. Restore a backup that has the cards first.`);
  const noPerson = (snap.txns ?? []).filter((t) => sharesOf(t).some((s) => !tag.has(s.tagId))).length;
  if (noPerson) msgs.push(`${noPerson} transaction${noPerson === 1 ? '' : 's'} are for people who are not in this file or in your app.`);
  const noCard2 = (snap.statements ?? []).filter((s) => !acc.has(s.accountId)).length;
  if (noCard2) msgs.push(`${noCard2} edited statement date${noCard2 === 1 ? '' : 's'} belong to cards that are missing.`);
  const noCard3 = (snap.settlements ?? []).filter((s) => (s.accountId && !acc.has(s.accountId)) || !tag.has(s.tagId)).length;
  if (noCard3) msgs.push(`${noCard3} payment${noCard3 === 1 ? '' : 's'} received point at a card or person that is missing.`);
  return msgs;
}

export type Period = 'all' | '3m' | '12m' | 'fy' | 'date';
export const PERIOD_LABEL: Record<Period, string> = { all: 'All time', '3m': 'Last 3 months', '12m': 'Last 12 months', fy: 'This financial year', date: 'From a date' };

/** First day to keep for a period (null = no limit). The financial year runs April to March. */
export function periodStart(p: Period, today: ISO, custom = ''): ISO | null {
  const { y, m, d } = dateParts(today);
  if (p === 'all') return null;
  if (p === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(custom) ? custom : null;
  if (p === 'fy') return `${m >= 4 ? y : y - 1}-04-01`;
  const t = addMonths(y, m, p === '3m' ? -3 : -12);
  return clampedDate(t.y, t.m, d);
}
