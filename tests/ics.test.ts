import { describe, it, expect } from 'vitest';
import { dueDatesICS } from '../src/lib/ics';
import type { Account } from '../src/data/types';

const card = { id: 'c1', kind: 'credit', bank: 'Demo, Bank', name: '', last4: '1234', billingDay: 22, dueDays: 18, archived: false } as unknown as Account;

describe('calendar file of due dates', () => {
  it('lists a year of due dates for credit cards only', () => {
    const r = dueDatesICS([card, { ...card, id: 's1', kind: 'savings' } as Account], [], '2027-01-02');
    expect(r.count).toBeGreaterThanOrEqual(11);
    expect(r.count).toBeLessThanOrEqual(13);
    expect(r.text).toContain('SUMMARY:Demo\\, Bank ••1234 card bill due');
    expect(r.text).toContain('TRIGGER:-P2D');
  });
  it('is empty without cards', () => {
    expect(dueDatesICS([], [], '2027-01-02').count).toBe(0);
  });
});
