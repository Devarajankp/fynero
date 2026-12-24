import { describe, expect, it } from 'vitest';
import { cardState } from '../src/lib/cycle';
import type { Account, Txn } from '../src/data/types';

const acc = (openingBalance: number): Account => ({
  id: 'a', kind: 'credit', bank: 'Northwind Bank', name: 'Everyday', last4: '3030', network: 'visa', holder: 'X', limit: 150000,
  billingDay: 20, dueDays: 15, openingBalance, theme: '#9b1c31', pattern: 'normal', helpline: '', archived: false, sortOrder: 0, createdAt: ''
});
const t = (date: string, amount: number, type: 'expense' | 'payment'): Txn =>
  ({ id: date + amount, accountId: 'a', date, amount, type, category: 'x', description: 'x', tagId: null, tagAmount: null, groupId: null, note: '', createdAt: date } as unknown as Txn);
const txns = [
  t('2026-10-21', 400, 'expense'), t('2026-11-02', 50000, 'payment'), t('2026-11-02', 35000, 'payment'), t('2026-11-03', 5000, 'payment'),
  t('2026-11-21', 400, 'payment'), t('2026-11-21', 500, 'expense'), t('2026-11-22', 800, 'expense'), t('2026-11-24', 250, 'expense'),
  t('2026-12-06', 150, 'expense'), t('2026-12-10', 400, 'expense'), t('2026-12-12', 180, 'expense'), t('2026-12-13', 700, 'expense')
];

describe('a card with an earlier balance', () => {
  it('shows the bill that the statement should show', () => {
    const s = cardState(acc(90000), txns, '2026-12-21');
    expect(s.billedDue).toBeCloseTo(2980, 2);
    expect(s.dueDate).toBe('2027-01-04');
  });
  it('without the earlier balance the same card shows no bill at all (what the old bug caused)', () => {
    expect(cardState(acc(0), txns, '2026-12-21').billedDue).toBe(0);
  });
});
