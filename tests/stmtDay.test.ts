import { describe, expect, it } from 'vitest';
import { cardState, statementDaySplit } from '../src/lib/cycle';
import type { Account, Txn } from '../src/data/types';

const card: Account = { id: 'c', kind: 'credit', bank: 'Test', name: 'Card', last4: '0000', network: 'visa', holder: '', limit: 100000, billingDay: 22, dueDays: 20, openingBalance: 0, theme: '#000', pattern: 'normal', helpline: '', archived: false, sortOrder: 0, createdAt: '2026-01-01' };
const spend = (date: string, billedOn: string | null = null): Txn => ({ id: 't', accountId: 'c', date, amount: 286.2, type: 'expense', category: 'General', description: '', tagId: null, tagAmount: null, groupId: null, note: '', billedOn, createdAt: date });

describe('a spend on the day the statement is generated', () => {
  it('offers this bill or the next one, only on that day', () => {
    expect(statementDaySplit(card, [], '2026-12-22')).toEqual({ thisStmt: '2026-12-22', nextKey: '2027-01-22', nextStmt: '2027-01-22' });
    expect(statementDaySplit(card, [], '2026-12-21')).toBeNull();
    expect(statementDaySplit(card, [], '2026-12-23')).toBeNull();
  });
  it('follows a statement date you moved for one month', () => {
    const moved = [{ id: 's', accountId: 'c', cycle: '2026-12-22', stmtDate: '2026-12-23', dueDate: null, billed: null, note: '', createdAt: '' }];
    expect(statementDaySplit(card, moved, '2026-12-23')?.thisStmt).toBe('2026-12-23');
    expect(statementDaySplit(card, moved, '2026-12-22')).toBeNull();
  });
  it('is billed when left alone and unbilled when moved to the next bill', () => {
    const now = cardState(card, [spend('2026-12-22')], '2026-12-22');
    expect([now.billedDue, now.unbilled]).toEqual([286.2, 0]);
    const next = cardState(card, [spend('2026-12-22', '2027-01-22')], '2026-12-22');
    expect([next.billedDue, next.unbilled]).toEqual([0, 286.2]);
  });
});
