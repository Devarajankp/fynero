import { describe, expect, it } from 'vitest';
import { equalSplit, forLabel, isTaggedTo, joinNames, namesOf, owedBy, owedTotal, sharesOf, tagFieldsFor, withoutPerson } from '../src/lib/shares';
import { owedAmount, personLedger } from '../src/lib/cycle';
import { fromDb, toDb } from '../src/data/repo';
const cloudRepoMap = { toDb, fromDb };
import type { Account, Settlement, Tag, Txn } from '../src/data/types';

const acc: Account = {
  id: 'c1', kind: 'credit', bank: 'SBI', name: 'Cashback', last4: '1010', network: 'visa', holder: 'X',
  limit: 100000, billingDay: 3, dueDays: 20, openingBalance: 0, theme: '#4d9aff', pattern: 'waves',
  helpline: '', archived: false, sortOrder: 0, createdAt: ''
};
const person = (id: string, name: string): Tag => ({ id, name, emoji: '', color: '#888', phone: '', note: '', archived: false, createdAt: '' });
const A = person('a', 'Anu'), R = person('r', 'Ravi'), M = person('m', 'Meera');
let n = 0;
const tx = (amount: number, over: Partial<Txn> = {}): Txn => ({
  id: 't' + ++n, accountId: 'c1', date: '2026-11-10', amount, type: 'expense', category: 'Food', description: 'dinner', tagId: null,
  tagAmount: null, groupId: null, note: '', createdAt: String(1000 + n), ...over
});

describe('shares: one person keeps the old meaning', () => {
  it('no amount = they owe all of it', () => {
    const t = tx(900, { tagId: 'a' });
    expect(sharesOf(t)).toEqual([{ tagId: 'a', amount: 900 }]);
    expect(owedBy(t, 'a')).toBe(900);
    expect(owedAmount(t)).toBe(900);
  });
  it('a part is a part, never more than the spend', () => {
    expect(owedBy(tx(900, { tagId: 'a', tagAmount: 300 }), 'a')).toBe(300);
    expect(owedBy(tx(900, { tagId: 'a', tagAmount: 5000 }), 'a')).toBe(900);
  });
  it('an untagged spend has no shares', () => {
    expect(sharesOf(tx(500))).toEqual([]);
    expect(owedBy(tx(500), 'a')).toBe(0);
    expect(isTaggedTo(tx(500), 'a')).toBe(false);
  });
});

describe('shares: several people', () => {
  const t = tx(1200, { tagId: 'a', tagAmount: 400, extraTags: [{ tagId: 'r', amount: 400 }, { tagId: 'm', amount: 200 }] });
  it('lists everyone, first person first', () => {
    expect(sharesOf(t)).toEqual([{ tagId: 'a', amount: 400 }, { tagId: 'r', amount: 400 }, { tagId: 'm', amount: 200 }]);
    expect(owedBy(t, 'r')).toBe(400);
    expect(owedBy(t, 'zzz')).toBe(0);
    expect(owedTotal(t)).toBe(1000);
    expect(owedAmount(t)).toBe(1000);
    expect(isTaggedTo(t, 'm')).toBe(true);
  });
  it('never counts a person twice or beyond the amount spent', () => {
    const dup = tx(1000, { tagId: 'a', tagAmount: 600, extraTags: [{ tagId: 'a', amount: 600 }, { tagId: 'r', amount: 700 }] });
    expect(sharesOf(dup)).toEqual([{ tagId: 'a', amount: 600 }, { tagId: 'r', amount: 400 }]);
    expect(owedTotal(dup)).toBe(1000);
  });
  it('ignores empty or broken extra rows', () => {
    const odd = tx(500, { tagId: 'a', tagAmount: 100, extraTags: [{ tagId: '', amount: 50 }, { tagId: 'r', amount: 0 }, null as never] });
    expect(sharesOf(odd)).toEqual([{ tagId: 'a', amount: 100 }]);
  });
  it('first person with no amount gets what the others do not', () => {
    expect(sharesOf(tx(1000, { tagId: 'a', extraTags: [{ tagId: 'r', amount: 250 }] }))).toEqual([{ tagId: 'a', amount: 750 }, { tagId: 'r', amount: 250 }]);
  });
  it('names for a table cell and a sentence', () => {
    const names = new Map([['a', 'Anu'], ['r', 'Ravi'], ['m', 'Meera']]);
    expect(forLabel(t, names)).toBe('Anu, Ravi, Meera');
    expect(namesOf(t, [A, R, M])).toEqual(['Anu', 'Ravi', 'Meera']);
    expect(joinNames(['Anu'])).toBe('Anu');
    expect(joinNames(['Anu', 'Ravi'])).toBe('Anu and Ravi');
    expect(joinNames(['Anu', 'Ravi', 'Meera'])).toBe('Anu, Ravi and Meera');
    expect(joinNames([])).toBe('');
  });
});

describe('shares: splitting an amount', () => {
  it('equal split in whole paise, nothing lost', () => {
    expect(equalSplit(900, 3, false)).toEqual([300, 300, 300]);
    const odd = equalSplit(100, 3, false);
    expect(odd).toEqual([33.34, 33.33, 33.33]);
    expect(Math.round(odd.reduce((a, b) => a + b, 0) * 100)).toBe(10000);
  });
  it('including me leaves one equal part with you', () => {
    expect(equalSplit(900, 2, true)).toEqual([300, 300]);
    expect(equalSplit(100, 2, true)).toEqual([33.34, 33.33]); // you keep 33.33
  });
  it('edge cases', () => {
    expect(equalSplit(500, 0, false)).toEqual([]);
    expect(equalSplit(500, 1, false)).toEqual([500]);
  });
  it('what to save: one person keeps tagAmount empty when they owe it all', () => {
    expect(tagFieldsFor([{ id: 'a', share: 900 }], 900)).toEqual({ tagId: 'a', tagAmount: null, extraTags: null });
    expect(tagFieldsFor([{ id: 'a', share: 300 }], 900)).toEqual({ tagId: 'a', tagAmount: 300, extraTags: null });
    expect(tagFieldsFor([], 900)).toEqual({ tagId: null, tagAmount: null, extraTags: null });
  });
  it('what to save: several people all get explicit amounts, repeats are dropped', () => {
    expect(tagFieldsFor([{ id: 'a', share: 400 }, { id: 'r', share: 500 }, { id: 'a', share: 1 }], 900)).toEqual({ tagId: 'a', tagAmount: 400, extraTags: [{ tagId: 'r', amount: 500 }] });
    // two entries that are really one person end up as one person
    expect(tagFieldsFor([{ id: 'a', share: 900 }, { id: 'a', share: 900 }], 900)).toEqual({ tagId: 'a', tagAmount: null, extraTags: null });
  });
});

describe('shares: taking a person off', () => {
  const t = tx(1200, { tagId: 'a', tagAmount: 400, extraTags: [{ tagId: 'r', amount: 400 }, { tagId: 'm', amount: 400 }] });
  it('removing the first person promotes the next', () => {
    const w = withoutPerson(t, 'a');
    expect(w.tagId).toBe('r');
    expect(sharesOf(w)).toEqual([{ tagId: 'r', amount: 400 }, { tagId: 'm', amount: 400 }]);
  });
  it('removing an extra person leaves the rest alone', () => {
    const w = withoutPerson(t, 'm');
    expect(sharesOf(w)).toEqual([{ tagId: 'a', amount: 400 }, { tagId: 'r', amount: 400 }]);
  });
  it('the last person off leaves an untagged spend; someone else not on it changes nothing', () => {
    const one = tx(500, { tagId: 'a' });
    expect(withoutPerson(one, 'a')).toMatchObject({ tagId: null, tagAmount: null, extraTags: null });
    expect(withoutPerson(one, 'zzz')).toBe(one);
  });
  it('two left becomes one: they keep their own amount', () => {
    const two = tx(1000, { tagId: 'a', tagAmount: 400, extraTags: [{ tagId: 'r', amount: 600 }] });
    expect(withoutPerson(two, 'a')).toMatchObject({ tagId: 'r', tagAmount: 600, extraTags: null });
  });
});

describe('shares: each person has their own ledger', () => {
  const accounts = new Map([[acc.id, acc]]);
  const dinner = tx(1200, { tagId: 'a', tagAmount: 400, extraTags: [{ tagId: 'r', amount: 800 }] });
  const solo = tx(500, { tagId: 'r' });
  const all = [dinner, solo, tx(77)];
  it('Anu owes only her part', () => {
    const l = personLedger(A, all, [], accounts, '2026-11-24');
    expect(l.totalLent).toBe(400);
    expect(l.outstanding).toBe(400);
    expect(l.items).toHaveLength(1);
  });
  it('Ravi owes his part of the dinner plus his own spend', () => {
    const l = personLedger(R, all, [], accounts, '2026-11-24');
    expect(l.totalLent).toBe(1300);
    expect(l.outstanding).toBe(1300);
    expect(l.items.map((i) => i.owed).sort()).toEqual([500, 800]);
  });
  it('a payment settles one person without touching the other', () => {
    const paid: Settlement = { id: 's1', tagId: 'r', accountId: null, amount: 800, date: '2026-11-20', note: '', createdAt: '1' };
    expect(personLedger(R, all, [paid], accounts, '2026-11-24').outstanding).toBe(500);
    expect(personLedger(A, all, [paid], accounts, '2026-11-24').outstanding).toBe(400);
  });
});

describe('shares: saving to the database', () => {
  it('extra people go into tag_extra; nothing is sent when there are none (older databases have no such column)', () => {
    const withExtra = cloudRepoMap.toDb('txns', { id: 'x', amount: 10, tagId: 'a', extraTags: [{ tagId: 'r', amount: 5 }] });
    expect(withExtra.tag_extra).toEqual([{ tagId: 'r', amount: 5 }]);
    expect('tag_extra' in cloudRepoMap.toDb('txns', { id: 'x', amount: 10, tagId: 'a', extraTags: null })).toBe(false);
    expect('tag_extra' in cloudRepoMap.toDb('txns', { id: 'x', amount: 10, tagId: 'a' })).toBe(false);
  });
  it('reading: a database without the column gives no extra people; with it, the list', () => {
    expect(cloudRepoMap.fromDb('txns', { id: 'x', amount: '10' }).extraTags).toBeNull();
    expect(cloudRepoMap.fromDb('txns', { id: 'x', amount: '10', tag_extra: [{ tagId: 'r', amount: 5 }] }).extraTags).toEqual([{ tagId: 'r', amount: 5 }]);
  });
  it('once the column has been seen, removing everyone clears it', () => {
    cloudRepoMap.fromDb('txns', { id: 'x', amount: '10', tag_extra: null }); // the column exists
    expect(cloudRepoMap.toDb('txns', { id: 'x', amount: 10, tagId: 'a', extraTags: null }).tag_extra).toBeNull();
  });
});
