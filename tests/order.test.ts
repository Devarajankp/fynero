import { describe, expect, it } from 'vitest';
import { duePhase, phaseOf, clockColor, remaining, duePhaseOnDate, stmtPhaseOnDate } from '../src/lib/billstate';
import { sortCards } from '../src/lib/order';
import type { Account } from '../src/data/types';
import type { CardState, StatementRow } from '../src/lib/cycle';

const st = (o: Partial<CardState>): CardState => ({
  outstanding: 0, available: 0, utilization: 0, lastStmt: '2026-11-01', lastKey: '2026-11-01', lastDue: '2026-11-21', nextStmt: '2026-12-01', nextKey: '2026-12-01', nextDue: '2026-12-21',
  daysToNextStmt: 5, daysSinceStmt: 25, cycleProgress: 0.8, billedTotal: 0, billedPaid: 0, billedDue: 0, unbilled: 0, overpaid: 0, lastEdited: false,
  dueDate: null, daysToDue: null, status: 'clear', sortDate: '2026-12-21', ...o
});
const acc = (id: string, sortOrder: number, name = id, billingDay = 1): Account => ({ id, kind: 'credit', bank: 'B', name, last4: '0000', network: 'visa', holder: '', limit: 1000, billingDay, dueDays: 20, openingBalance: 0, theme: '#000', pattern: 'normal', helpline: '', archived: false, sortOrder, createdAt: '' });

describe('duePhase', () => {
  it('maps days to the heat scale', () => {
    expect(duePhase(-1)).toBe('overdue');
    expect(duePhase(0)).toBe('today');
    expect(duePhase(1)).toBe('d1');
    expect(duePhase(2)).toBe('d3');
    expect(duePhase(3)).toBe('d3');
    expect(duePhase(4)).toBe('d7');
    expect(duePhase(7)).toBe('d7');
    expect(duePhase(8)).toBe('billed');
  });
});

describe('phaseOf', () => {
  it('unpaid bill wins over unbilled spends', () => {
    expect(phaseOf(st({ billedDue: 500, daysToDue: 2, unbilled: 300 }))).toBe('d3');
  });
  it('unbilled, paid, unused', () => {
    expect(phaseOf(st({ unbilled: 100 }))).toBe('unbilled');
    expect(phaseOf(st({ billedTotal: 400 }))).toBe('paid');
    expect(phaseOf(st({}))).toBe('unused');
  });
});

describe('clock', () => {
  it('remaining is clamped 0..1', () => {
    expect(remaining(10, 20)).toBe(0.5);
    expect(remaining(-3, 20)).toBe(0);
    expect(remaining(40, 20)).toBe(1);
  });
  it('colour goes hotter as time runs out', () => {
    expect(clockColor(0.9)).toBe('var(--p-paid)');
    expect(clockColor(0.5)).toBe('var(--p-d7)');
    expect(clockColor(0.2)).toBe('var(--p-d3)');
    expect(clockColor(0.05)).toBe('var(--p-today)');
    expect(clockColor(0, true)).toBe('var(--p-overdue)');
  });
});

describe('calendar markers', () => {
  const row = (status: StatementRow['status']) => ({ status } as StatementRow);
  it('a statement that is not generated yet has no bill: its due date is only scheduled', () => {
    expect(duePhaseOnDate('2026-12-25', '2026-11-29', undefined, '2026-12-05')).toBe('scheduled');
    expect(duePhaseOnDate('2026-12-02', '2026-11-29', undefined, '2026-11-30')).toBe('scheduled');
    expect(duePhaseOnDate('2027-03-25', '2026-11-29', undefined, '2027-03-05')).toBe('scheduled');
  });
  it('generated statements: heat by days for unpaid, paid, or unused', () => {
    expect(duePhaseOnDate('2026-12-02', '2026-11-29', row('due'), '2026-11-12')).toBe('d3');
    expect(duePhaseOnDate('2026-11-20', '2026-11-29', row('overdue'), '2026-11-01')).toBe('overdue');
    expect(duePhaseOnDate('2026-12-20', '2026-11-29', row('due'), '2026-11-15')).toBe('billed');
    expect(duePhaseOnDate('2026-12-02', '2026-11-29', row('paid'), '2026-11-12')).toBe('paid');
    expect(duePhaseOnDate('2026-11-21', '2026-11-29', undefined, '2026-11-01')).toBe('unused');
  });
  it('statement markers: only the open statement with spends is unbilled; later ones are scheduled', () => {
    expect(stmtPhaseOnDate('2026-12-05', '2026-11-29', undefined, true)).toBe('unbilled');
    expect(stmtPhaseOnDate('2026-12-05', '2026-11-29', undefined, false)).toBe('scheduled'); // open statement but no spends
    expect(stmtPhaseOnDate('2027-02-05', '2026-11-29', undefined, false)).toBe('scheduled');
    expect(stmtPhaseOnDate('2027-03-05', '2026-11-29', undefined, false)).toBe('scheduled');
  });
  it('statement markers for generated statements follow their status', () => {
    expect(stmtPhaseOnDate('2026-11-05', '2026-11-29', row('due'))).toBe('billed');
    expect(stmtPhaseOnDate('2026-11-05', '2026-11-29', row('partial'))).toBe('billed');
    expect(stmtPhaseOnDate('2026-11-05', '2026-11-29', row('paid'))).toBe('paid');
    expect(stmtPhaseOnDate('2026-11-05', '2026-11-29', row('clear'))).toBe('unused');
    expect(stmtPhaseOnDate('2026-11-05', '2026-11-29', undefined)).toBe('unused');
  });
});

describe('sortCards', () => {
  const list = [acc('a', 2, 'a', 3), acc('b', 0, 'b', 20), acc('c', 1, 'c', 10)];
  const states = new Map<string, CardState>([
    ['a', st({ nextStmt: '2026-12-03' })],
    ['b', st({ nextStmt: '2026-12-20' })],
    ['c', st({ nextStmt: '2026-12-10', billedDue: 100, dueDate: '2026-12-15', daysToDue: 16 })]
  ]);
  it('stmt: by the statement day of the month (3rd, 10th, 20th), billed or not', () => expect(sortCards(list, states, 'stmt').map((x) => x.id)).toEqual(['a', 'c', 'b']));
  it('stmt: same statement day falls back to your own order', () => {
    const same = [acc('x', 1, 'x', 5), acc('y', 0, 'y', 5), acc('z', 2, 'z', 2)];
    expect(sortCards(same, new Map(), 'stmt').map((q) => q.id)).toEqual(['z', 'y', 'x']);
  });
  it('due: unpaid first, then by statement date', () => expect(sortCards(list, states, 'due').map((x) => x.id)).toEqual(['c', 'a', 'b']));
  it('manual: sortOrder', () => expect(sortCards(list, states, 'manual').map((x) => x.id)).toEqual(['b', 'c', 'a']));
  it('name: A-Z', () => expect(sortCards(list, states, 'name').map((x) => x.id)).toEqual(['a', 'b', 'c']));
});
