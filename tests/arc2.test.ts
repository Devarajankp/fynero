import { describe, expect, it } from 'vitest';
import { ledgerGroups, personLedger } from '../src/lib/cycle';
import { allocate } from '../src/lib/allocate';
import { splitByPerson } from '../src/lib/split';
import type { Account, Tag, Txn } from '../src/data/types';

const acc = (id: string, name: string): Account => ({
  id, kind: 'credit', bank: 'Federal Bank', name, last4: '5050', network: 'visa', holder: 'X',
  limit: 100000, billingDay: 3, dueDays: 20, openingBalance: 0, theme: '#4d9aff', pattern: 'waves',
  helpline: '', archived: false, sortOrder: 0, createdAt: ''
});
const person = (id: string, name: string): Tag => ({ id, name, emoji: '', color: '#888', phone: '', note: '', archived: false, createdAt: '' });
const J = person('j', 'Sam');
let n = 0;
const tx = (accountId: string, date: string, amount: number, over: Partial<Txn> = {}): Txn => ({
  id: 't' + ++n, accountId, date, amount, type: 'expense', category: 'Shopping', description: 'spend', tagId: 'j',
  tagAmount: null, groupId: null, note: '', createdAt: String(1000 + n), ...over
});

describe('People: billed and unbilled stay apart (decision 9)', () => {
  const fed = acc('fed', 'Federal');
  const map = new Map([[fed.id, fed]]);
  // statement on the 3rd: 10 Nov is billed on 3 Dec, 5 Dec belongs to the next statement (3 Jan)
  const rows = [tx('fed', '2026-11-10', 1000), tx('fed', '2026-12-05', 500)];

  it('the billed amount of a card does not include unbilled spends', () => {
    const ledger = personLedger(J, rows, [], map, '2026-12-10', []);
    const g = ledgerGroups(ledger, map).find((x) => x.account.id === 'fed')!;
    expect(g.billedRemaining).toBe(1000);
    expect(g.unbilledRemaining).toBe(500);
    expect(g.remaining).toBe(1500);
  });

  it('a payment of the billed part leaves the unbilled spends untouched', () => {
    const ledger = personLedger(J, rows, [], map, '2026-12-10', []);
    const g = ledgerGroups(ledger, map);
    const a = allocate(g, 1000, 'billed');
    expect(a.rows).toHaveLength(1);
    expect(a.rows[0].take).toBe(1000);
    expect(a.extra).toBe(0);
  });
});

describe('Receive payment: how the money is spread', () => {
  const mk = (id: string, billed: number, unbilled: number) => ({ account: acc(id, id), billedRemaining: billed, unbilledRemaining: unbilled, remaining: billed + unbilled }) as never;
  const groups = [mk('a', 3000, 1000), mk('b', 2000, 500)];

  it('billed parts of every card come first, then the unbilled', () => {
    const r = allocate(groups, 6000, 'billed');
    expect(r.rows.map((x) => [x.g.account.id, x.take])).toEqual([['a', 4000], ['b', 2000]]);
    expect(r.extra).toBe(0);
  });
  it('keeps what is left over as extra', () => {
    expect(allocate(groups, 7000, 'billed').extra).toBe(500);
  });
  it('one chosen card only', () => {
    const r = allocate(groups, 2500, 'b');
    expect(r.rows.map((x) => [x.g.account.id, x.take])).toEqual([['b', 2500]]);
  });
  it('"oldest first" is left to the ledger', () => {
    expect(allocate(groups, 100, 'oldest').general).toBe(true);
  });
});

describe('Analytics: whose spends', () => {
  it('splits a spend between people and self', () => {
    const t = tx('fed', '2026-12-01', 1250, { tagId: null, tagAmount: null });
    const r = splitByPerson([t], new Map());
    expect(r.total).toBe(1250);
    expect(r.self).toBe(1250);
    expect(r.people).toHaveLength(0);
  });
});
