// Statement and bill-due dates of every credit card for one month, each with its status (the same rules the Bills calendar uses).
// Used by the Calendar tab on Analytics. The billing rules themselves live in cycle.ts and billstate.ts and are not changed here.
import type { Account, ISO, Statement, Txn } from '../data/types';
import { dueDateOf, statementHistory, type CardState } from './cycle';
import { duePhaseOnDate, phaseInfo, stmtPhaseOnDate, type Phase } from './billstate';
import { addMonths, clampedDate, diffDays } from './dates';

export interface CalEvent { date: ISO; kind: 'stmt' | 'due'; acc: Account; phase: Phase; label: string; amount?: number }

/** How loudly a due date should be drawn: overdue, hot (3 days or less), warm (up to 10 days), cool (later) or paid. */
export type DueTone = 'late' | 'hot' | 'warm' | 'cool' | 'paid';

export function dueTone(e: CalEvent, today: ISO): DueTone {
  if (e.phase === 'overdue') return 'late';
  if (e.phase === 'paid') return 'paid';
  if (e.phase === 'today' || e.phase === 'd1' || e.phase === 'd3') return 'hot';
  if (e.phase === 'd7' || e.phase === 'billed') return diffDays(e.date, today) <= 10 ? 'warm' : 'cool';
  return 'cool';
}

export function calendarEvents(cards: Account[], states: Map<string, CardState>, txns: Txn[], today: ISO, month: string, statements: Statement[]): CalEvent[] {
  const [y, m] = month.split('-').map(Number);
  const out: CalEvent[] = [];
  for (const a of cards) {
    const s = states.get(a.id);
    if (!s) continue;
    const hist = statementHistory(a, txns, today, 36, statements);
    const label = `${a.bank} ${a.name}`.trim();
    for (let k = -1; k <= 1; k++) {
      const p = addMonths(y, m, k);
      const key = clampedDate(p.y, p.m, a.billingDay);
      const row = hist.find((r) => r.key === key);
      let stmt = row?.stmtDate ?? key;
      let due = row?.dueDate ?? dueDateOf(key, a.dueDays);
      if (key === s.nextKey) { stmt = s.nextStmt; due = s.nextDue; }
      if (key === s.lastKey) { stmt = s.lastStmt; due = s.lastDue; }
      // what is still to pay on the latest statement, so "Coming up" shows the real amount
      const toPay = key === s.lastKey && s.billedDue > 0.005 ? s.billedDue : row?.closing;
      if (stmt.startsWith(month)) out.push({ date: stmt, kind: 'stmt', acc: a, phase: stmtPhaseOnDate(stmt, today, row, key === s.nextKey && s.unbilled > 0.005), label, amount: row?.closing });
      if (due.startsWith(month)) out.push({ date: due, kind: 'due', acc: a, phase: duePhaseOnDate(due, today, row, stmt), label, amount: toPay });
    }
  }
  return out.sort((x, z) => (x.date < z.date ? -1 : x.date > z.date ? 1 : phaseInfo(x.phase).rank - phaseInfo(z.phase).rank));
}
