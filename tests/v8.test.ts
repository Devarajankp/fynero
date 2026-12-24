import { describe, expect, it } from 'vitest';
import { ledgerGroups, personLedger } from '../src/lib/cycle';
import { fromDb, toDb } from '../src/data/repo';
import { encodePersonPic, personPic, waNumber } from '../src/lib/avatar';
import type { Account, Settlement, Tag, Txn } from '../src/data/types';

const acc = (id: string): Account => ({
  id, kind: 'credit', bank: 'Federal Bank', name: id, last4: '5050', network: 'visa', holder: 'X',
  limit: 100000, billingDay: 3, dueDays: 20, openingBalance: 0, theme: '#4d9aff', pattern: 'waves',
  helpline: '', archived: false, sortOrder: 0, createdAt: ''
});
const J: Tag = { id: 'j', name: 'Sam', emoji: '🙂', color: '#888', phone: '', note: '', archived: false, createdAt: '' };
let n = 0;
const tx = (accountId: string, date: string, amount: number): Txn => ({
  id: 't' + ++n, accountId, date, amount, type: 'expense', category: 'Shopping', description: 'spend', tagId: 'j',
  tagAmount: null, groupId: null, note: '', createdAt: String(1000 + n)
});
const pay = (amount: number, date: string, over: Partial<Settlement> = {}): Settlement => ({
  id: 's' + ++n, tagId: 'j', accountId: 'fed', amount, date, note: '', createdAt: String(2000 + n), ...over
});

// statement on the 3rd: 10 Nov is billed on 3 Dec, 5 Dec belongs to the next statement (3 Jan)
const fed = acc('fed');
const map = new Map([[fed.id, fed]]);
const rows = [tx('fed', '2026-11-10', 1000), tx('fed', '2026-12-05', 500)];
const group = (settlements: Settlement[], today = '2026-12-10') =>
  ledgerGroups(personLedger(J, rows, settlements, map, today, []), map).find((g) => g.account.id === 'fed')!;

describe('v8: Paid off per card and per part', () => {
  it('billed only clears the billed spends and leaves the not-billed ones', () => {
    const g = group([pay(1000, '2026-12-10', { part: 'billed' })]);
    expect(g.billedRemaining).toBe(0);
    expect(g.unbilledRemaining).toBe(500);
  });

  it('not billed only clears the later spends and leaves the billed ones (even though they are older)', () => {
    const g = group([pay(500, '2026-12-10', { part: 'unbilled' })]);
    expect(g.billedRemaining).toBe(1000);
    expect(g.unbilledRemaining).toBe(0);
  });

  it('both (the whole card) clears everything', () => {
    const g = group([pay(1500, '2026-12-10')]);
    expect(g.remaining).toBe(0);
    expect(g.state).toBe('paid');
  });

  it('a "not billed only" payment stays valid after that statement is generated', () => {
    // paid on 10 Dec while 5 Dec was still unbilled; on 5 Jan that spend is billed, but it is still paid
    const g = group([pay(500, '2026-12-10', { part: 'unbilled' })], '2027-01-05');
    expect(g.remaining).toBe(1000);
    expect(g.billedRemaining).toBe(1000);
  });

  it('paying more than one part needed counts for the rest', () => {
    const g = group([pay(1200, '2026-12-10', { part: 'billed' })]);
    expect(g.billedRemaining).toBe(0);
    expect(g.unbilledRemaining).toBe(300);
  });

  it('undo (removing the payment) puts everything back', () => {
    const g = group([]);
    expect(g.remaining).toBe(1500);
  });
});

describe('v8: storage and helpers', () => {
  it('the part rides in the note column and comes back out', () => {
    const row = toDb('settlements', { id: 'x', tagId: 'j', accountId: 'fed', amount: 10, date: '2026-12-10', note: 'GPay', part: 'billed', createdAt: '' });
    expect(row.note).toBe('{billed} GPay');
    const back = fromDb('settlements', row);
    expect(back.part).toBe('billed');
    expect(back.note).toBe('GPay');
  });
  it('a plain payment is unchanged', () => {
    const row = toDb('settlements', { id: 'x', tagId: 'j', amount: 10, date: '2026-12-10', note: 'cash', createdAt: '' });
    expect(row.note).toBe('cash');
    expect(fromDb('settlements', row).part).toBeUndefined();
  });
  it('person pictures round-trip through the emoji column', () => {
    expect(personPic('🙂', '#123')).toBeNull();
    const photo = encodePersonPic({ kind: 'photo', src: 'data:image/jpeg;base64,AAA' });
    expect(personPic(photo, '#123')).toEqual({ kind: 'photo', src: 'data:image/jpeg;base64,AAA' });
    const icon = encodePersonPic({ kind: 'icon', id: 'star', color: '#fff' });
    expect(personPic(icon, '#123')).toEqual({ kind: 'icon', id: 'star', color: '#123' });
  });
  it('WhatsApp numbers: 10 digits get 91, longer ones are kept', () => {
    expect(waNumber('98765 43210')).toBe('919876543210');
    expect(waNumber('+91 98765-43210')).toBe('919876543210');
    expect(waNumber('09876543210')).toBe('919876543210');
    expect(waNumber('+1 415 555 0100')).toBe('14155550100');
    expect(waNumber('')).toBe('');
  });
});
