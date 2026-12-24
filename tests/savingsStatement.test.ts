import { describe, expect, it } from 'vitest';
import { buildSavingsStatement, categoriesIn, filterSummary, periodBounds, presetRange, shiftMonth, statementFileName } from '../src/lib/savingsStatement';
import { isUrgentReminder } from '../src/lib/pushTag';
import type { Account, Txn } from '../src/data/types';

const acc: Account = {
  id: 's1', kind: 'savings', bank: 'State Bank of India', name: 'Savings', last4: '4040', network: 'rupay', holder: 'X', limit: 0, billingDay: 1, dueDays: 0,
  openingBalance: 1000, theme: '#06c', pattern: 'normal', helpline: '', archived: false, sortOrder: 0, createdAt: ''
};
let n = 0;
const tx = (date: string, amount: number, type: Txn['type'], category = 'General', accountId = 's1'): Txn => ({
  id: 't' + ++n, accountId, date, amount, type, category, description: `${type} ${amount}`, tagId: null, tagAmount: null, groupId: null, note: '', createdAt: String(1000 + n)
});
const all: Txn[] = [
  tx('2026-10-28', 5000, 'income', 'Salary'),                    // before November
  tx('2026-10-30', 200, 'expense', 'Food & Dining'),
  tx('2026-11-02', 300, 'expense', 'Fuel & Transport'),
  tx('2026-11-02', 50, 'income', 'Cashback'),
  tx('2026-11-15', 1200, 'expense', 'Food & Dining'),
  tx('2026-11-20', 4000, 'income', 'Salary'),
  tx('2026-12-01', 99, 'expense', 'General'),                    // after November
  tx('2026-11-10', 777, 'expense', 'General', 'other-account'),  // someone else's account
  tx('2026-12-20', 5, 'expense', 'General')                      // in the future: has not happened yet
];
const TODAY = '2026-12-02';
const f = (m: string, flow: 'all' | 'credit' | 'debit' = 'all', categories: string[] = []) => ({ period: { kind: 'month' as const, month: m }, flow, categories });

describe('savings statement: balances', () => {
  const s = buildSavingsStatement(acc, all, f('2026-11'), TODAY);
  it('opening = everything before the period, closing = balance at the end of it', () => {
    expect(s.opening).toBe(5800);                        // 1000 + 5000 - 200
    expect(s.closing).toBe(8350);                        // 5800 - 300 + 50 - 1200 + 4000
    expect(s.from).toBe('2026-11-01');
    expect(s.to).toBe('2026-11-30');
  });
  it('lists only this account and this period; the totals add up to the closing balance', () => {
    expect(s.count).toBe(4);
    expect(s.credits).toBe(4050);
    expect(s.debits).toBe(1500);
    expect(s.opening + s.credits - s.debits).toBe(s.closing);
  });
  it('every row carries the balance right after it', () => {
    expect(s.lines.map((l) => l.balance)).toEqual([5500, 5550, 4350, 8350]);
  });
  it('the current month stops at today and ignores future-dated entries', () => {
    const d = buildSavingsStatement(acc, all, f('2026-12'), TODAY);
    expect(d.to).toBe(TODAY);
    expect(d.count).toBe(1);
    expect(d.closing).toBe(8350 - 99);
  });
});

describe('savings statement: filters keep the real balances', () => {
  it('debits only', () => {
    const s = buildSavingsStatement(acc, all, f('2026-11', 'debit'), TODAY);
    expect(s.filtered).toBe(true);
    expect(s.lines.map((l) => l.debit)).toEqual([300, 1200]);
    expect(s.credits).toBe(0);
    expect(s.debits).toBe(1500);
    // opening / closing still describe the whole account
    expect(s.opening).toBe(5800);
    expect(s.closing).toBe(8350);
    // the balance column is the account balance after that entry, not a running total of the filtered rows
    expect(s.lines.map((l) => l.balance)).toEqual([5500, 4350]);
  });
  it('credits only', () => {
    const s = buildSavingsStatement(acc, all, f('2026-11', 'credit'), TODAY);
    expect(s.lines.map((l) => l.credit)).toEqual([50, 4000]);
    expect(s.debits).toBe(0);
  });
  it('category filter (one or several)', () => {
    expect(buildSavingsStatement(acc, all, f('2026-11', 'all', ['Food & Dining']), TODAY).debits).toBe(1200);
    const two = buildSavingsStatement(acc, all, f('2026-11', 'all', ['Food & Dining', 'Salary']), TODAY);
    expect(two.count).toBe(2);
    expect(two.credits).toBe(4000);
  });
  it('credit + category that does not exist = nothing, balances unchanged', () => {
    const s = buildSavingsStatement(acc, all, f('2026-11', 'credit', ['Food & Dining']), TODAY);
    expect(s.count).toBe(0);
    expect(s.opening).toBe(5800);
  });
  it('filters never change what the account balance is', () => {
    const base = buildSavingsStatement(acc, all, f('2026-11'), TODAY);
    for (const flow of ['credit', 'debit'] as const) {
      const s = buildSavingsStatement(acc, all, f('2026-11', flow), TODAY);
      expect([s.opening, s.closing]).toEqual([base.opening, base.closing]);
    }
  });
});

describe('savings statement: date ranges and presets', () => {
  it('a custom range', () => {
    const s = buildSavingsStatement(acc, all, { period: { kind: 'range', from: '2026-11-02', to: '2026-11-15' }, flow: 'all', categories: [] }, TODAY);
    expect(s.count).toBe(3);
    expect(s.opening).toBe(5800);
    expect(s.closing).toBe(4350);
  });
  it('a range typed backwards is swapped', () => {
    expect(periodBounds({ kind: 'range', from: '2026-11-20', to: '2026-11-02' })).toEqual({ from: '2026-11-02', to: '2026-11-20' });
  });
  it('month bounds, including February in a leap year', () => {
    expect(periodBounds({ kind: 'month', month: '2028-02' })).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(periodBounds({ kind: 'month', month: '2026-02' })).toEqual({ from: '2026-02-01', to: '2026-02-28' });
  });
  it('shiftMonth crosses years', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });
  it('presets: 30 days, 3 months, financial year (April to March)', () => {
    expect(presetRange('30d', '2026-12-02')).toEqual({ from: '2026-11-03', to: '2026-12-02' });
    expect(presetRange('3m', '2026-12-02')).toEqual({ from: '2026-09-03', to: '2026-12-02' });
    expect(presetRange('fy', '2026-12-02')).toEqual({ from: '2026-04-01', to: '2026-12-02' });
    expect(presetRange('fy', '2026-02-10')).toEqual({ from: '2025-04-01', to: '2026-02-10' });
    expect(presetRange('lfy', '2026-12-02')).toEqual({ from: '2025-04-01', to: '2026-03-31' });
  });
});

describe('savings statement: filter chips, labels, file name', () => {
  it('categories on offer follow the period and the credit/debit choice', () => {
    expect(categoriesIn(acc, all, { kind: 'month', month: '2026-11' }, 'debit', TODAY)).toEqual([{ name: 'Food & Dining', count: 1 }, { name: 'Fuel & Transport', count: 1 }]);
    expect(categoriesIn(acc, all, { kind: 'month', month: '2026-11' }, 'credit', TODAY).map((c) => c.name).sort()).toEqual(['Cashback', 'Salary']);
  });
  it('says what the filters are', () => {
    expect(filterSummary(f('2026-11'))).toMatch(/No filters/);
    expect(filterSummary(f('2026-11', 'debit', ['Food & Dining']))).toBe('Debits only  |  Category: Food & Dining');
  });
  it('file names say what is inside', () => {
    const s = buildSavingsStatement(acc, all, f('2026-11'), TODAY);
    expect(statementFileName(acc, s, f('2026-11'))).toBe('State_Bank_of_India-4040-statement-2026-11');
    const g = f('2026-11', 'debit', ['Food & Dining']);
    expect(statementFileName(acc, buildSavingsStatement(acc, all, g, TODAY), g)).toBe('State_Bank_of_India-4040-statement-2026-11-debit-filtered');
  });
});

describe('reminders that stay on screen', () => {
  it('overdue and due within 2 days are urgent; earlier ones and other messages are not', () => {
    expect(isUrgentReminder('overdue:abc:2026-11-15:2026-12-06')).toBe(true);
    expect(isUrgentReminder('due:abc:2026-11-15:0')).toBe(true);
    expect(isUrgentReminder('due:abc:2026-11-15:2')).toBe(true);
    expect(isUrgentReminder('due:abc:2026-11-15:3')).toBe(false);
    expect(isUrgentReminder('due:abc:2026-11-15:5')).toBe(false);
    expect(isUrgentReminder('stmt:abc:2026-11-15')).toBe(false);
    expect(isUrgentReminder('neocard-test')).toBe(false);
    expect(isUrgentReminder(undefined)).toBe(false);
  });
});
