import type { ISO } from '../data/types';
import { diffDays } from './dates';
import type { CardState, StatementRow } from './cycle';

/**
 * One colour language for the whole app (Bills tiles, calendar, Home clock).
 * The scale reads like a heat map: the closer the due date, the hotter the colour.
 */
export type Phase = 'overdue' | 'today' | 'd1' | 'd3' | 'd7' | 'billed' | 'unbilled' | 'paid' | 'unused' | 'scheduled';

export interface PhaseInfo {
  phase: Phase;
  /** lower = needs attention sooner (used to sort) */
  rank: number;
  label: string;
  /** CSS variable holding the colour (defined in app.css, light + dark) */
  color: string;
}

const INFO: Record<Phase, Omit<PhaseInfo, 'phase'>> = {
  overdue: { rank: 0, label: 'Overdue', color: 'var(--p-overdue)' },
  today: { rank: 1, label: 'Due today', color: 'var(--p-today)' },
  d1: { rank: 2, label: 'Due tomorrow', color: 'var(--p-d1)' },
  d3: { rank: 3, label: 'Due in ≤ 3 days', color: 'var(--p-d3)' },
  d7: { rank: 4, label: 'Due in ≤ 7 days', color: 'var(--p-d7)' },
  billed: { rank: 5, label: 'Billed', color: 'var(--p-billed)' },
  unbilled: { rank: 6, label: 'Unbilled', color: 'var(--p-unbilled)' },
  paid: { rank: 7, label: 'Paid', color: 'var(--p-paid)' },
  unused: { rank: 8, label: 'Unused', color: 'var(--p-unused)' },
  // calendar only: a date that is simply on the calendar. Nothing has been billed, nothing is being collected yet.
  scheduled: { rank: 9, label: 'Scheduled', color: 'var(--p-scheduled)' }
};

export const PHASES: Phase[] = ['overdue', 'today', 'd1', 'd3', 'd7', 'billed', 'unbilled', 'paid', 'unused', 'scheduled'];

export const phaseInfo = (p: Phase): PhaseInfo => ({ phase: p, ...INFO[p] });

/** Phase of a bill that is still unpaid, from the number of days until it is due. */
export function duePhase(daysToDue: number): Phase {
  if (daysToDue < 0) return 'overdue';
  if (daysToDue === 0) return 'today';
  if (daysToDue === 1) return 'd1';
  if (daysToDue <= 3) return 'd3';
  if (daysToDue <= 7) return 'd7';
  return 'billed';
}

/**
 * Where a card stands right now:
 *  - an unpaid statement wins (by how close the due date is),
 *  - otherwise spends since the last statement make it "unbilled",
 *  - otherwise a paid bill is "paid",
 *  - otherwise the card has not been used.
 */
export function phaseOf(s: CardState): Phase {
  if (s.billedDue > 0.005 && s.daysToDue != null) return duePhase(s.daysToDue);
  if (s.unbilled > 0.005) return 'unbilled';
  if (s.billedTotal > 0.005) return 'paid';
  return 'unused';
}

export const cardPhase = (s: CardState): PhaseInfo => phaseInfo(phaseOf(s));

/** Short countdown text for a tile: "3d left", "Today", "2d late". */
export function countdown(s: CardState): string {
  if (s.billedDue > 0.005 && s.daysToDue != null) {
    if (s.daysToDue < 0) return `${Math.abs(s.daysToDue)}d late`;
    if (s.daysToDue === 0) return 'Today';
    return `${s.daysToDue}d left`;
  }
  return '';
}

/**
 * Phase of the "bill due" marker on the calendar for one statement.
 * A statement that has not been generated yet has no bill, so its due date is only "scheduled" (never coloured as billed).
 */
export function duePhaseOnDate(due: ISO, today: ISO, row: StatementRow | undefined, statementDate: ISO): Phase {
  if (statementDate > today) return 'scheduled';
  if (!row || row.status === 'clear') return 'unused'; // nothing was billed that month
  if (row.status === 'paid' || row.status === 'carried') return 'paid';
  return duePhase(diffDays(due, today));
}

/**
 * Phase of the "statement made" marker on the calendar.
 *  - already generated: billed (unpaid), paid, or unused (nothing on it)
 *  - the next statement, while spends are collecting for it: unbilled
 *  - any other future statement: scheduled
 */
export function stmtPhaseOnDate(stmt: ISO, today: ISO, row: StatementRow | undefined, collecting = false): Phase {
  if (stmt > today) return collecting ? 'unbilled' : 'scheduled';
  if (!row || row.status === 'clear') return 'unused';
  if (row.status === 'paid' || row.status === 'carried') return 'paid';
  return 'billed';
}

/** Sort cards: most urgent first, then by next statement date. */
export function byUrgency<T extends { s: CardState }>(a: T, b: T): number {
  const pa = INFO[phaseOf(a.s)].rank, pb = INFO[phaseOf(b.s)].rank;
  if (pa !== pb) return pa - pb;
  const da = a.s.billedDue > 0.005 ? a.s.dueDate ?? a.s.nextStmt : a.s.nextStmt;
  const db = b.s.billedDue > 0.005 ? b.s.dueDate ?? b.s.nextStmt : b.s.nextStmt;
  return da.localeCompare(db);
}

/**
 * Bill-clock helper: how much of the time is LEFT, as 1 → 0.
 * Next statement: days to the statement over the cycle length.
 * Due date: days left over the grace period (due days).
 */
export function remaining(daysLeft: number, total: number): number {
  return Math.max(0, Math.min(1, daysLeft / Math.max(1, total)));
}

/** Colour ramp for a depleting bar: calm green → amber → orange → red as it empties. */
export function clockColor(left: number, late = false): string {
  if (late) return 'var(--p-overdue)';
  if (left > 0.6) return 'var(--p-paid)';
  if (left > 0.35) return 'var(--p-d7)';
  if (left > 0.15) return 'var(--p-d3)';
  return 'var(--p-today)';
}

/** One line for badges and pills: "Due in 3 days", "Unbilled", "Paid". */
export function phaseText(s: CardState): string {
  const p = phaseOf(s);
  const d = s.daysToDue ?? 0;
  switch (p) {
    case 'overdue': return `Overdue by ${Math.abs(d)} day${Math.abs(d) === 1 ? '' : 's'}`;
    case 'today': return 'Due today';
    case 'd1': return 'Due tomorrow';
    case 'd3': case 'd7': case 'billed': return `Due in ${d} days`;
    default: return INFO[p].label;
  }
}
