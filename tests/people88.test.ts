import { describe, expect, it } from 'vitest';
import { personLedger } from '../src/lib/cycle';
import { methodMatches, methodOf } from '../src/lib/payMethod';
import { fromDb, toDb } from '../src/data/repo';
import type { Account, Settlement, Tag, Txn } from '../src/data/types';

const acc = (over: Partial<Account> = {}): Account => ({
  id: 'c1', kind: 'credit', bank: 'SBI', name: 'Cashback', last4: '1010', network: 'visa', holder: 'X',
  limit: 100000, billingDay: 3, dueDays: 20, openingBalance: 0, theme: '#4d9aff', pattern: 'waves',
  helpline: '', archived: false, sortOrder: 0, createdAt: '', ...over
});
let n = 0;
const tx = (id: string, date: string, amount: number, over: Partial<Txn> = {}): Txn => ({
  id, accountId: 'c1', date, amount, type: 'expense', category: 'General', description: id, tagId: 'p1',
  tagAmount: null, groupId: null, note: '', createdAt: String(1000 + ++n).padStart(6, '0'), ...over
});
const pay = (over: Partial<Settlement>): Settlement => ({ id: 's' + ++n, tagId: 'p1', amount: 0, date: '2026-11-15', note: '', createdAt: String(2000 + n), ...over });
const tag: Tag = { id: 'p1', name: 'Leo', emoji: '', color: '#f0a', phone: '', note: '', archived: false, createdAt: '' };
const map = new Map([['c1', acc()]]);
const today = '2026-11-24';

describe('payments for chosen spends', () => {
  const t = [tx('a', '2026-10-10', 1000), tx('b', '2026-10-12', 500), tx('c', '2026-10-14', 300)];

  it('pays the picked spend, not the oldest', () => {
    const l = personLedger(tag, t, [pay({ amount: 300, txnIds: ['c'] })], map, today);
    expect(l.items.map((i) => i.remaining)).toEqual([1000, 500, 0]);
    expect(l.items[2].status).toBe('paid');
    expect(l.items[2].paidOn).toBe('2026-11-15');
    expect(l.outstanding).toBe(1500);
  });

  it('a part payment on a picked spend leaves the rest of it open', () => {
    const l = personLedger(tag, t, [pay({ amount: 200, txnIds: ['b'] })], map, today);
    expect(l.items[1].remaining).toBe(300);
    expect(l.items[1].payments).toHaveLength(1);
    expect(l.items[1].status).not.toBe('paid');
  });

  it('what the picked spends do not need goes to the oldest spends', () => {
    const l = personLedger(tag, t, [pay({ amount: 500, txnIds: ['c'] })], map, today);
    expect(l.items.map((i) => i.remaining)).toEqual([800, 500, 0]); // 300 to c, 200 over → oldest (a)
    expect(l.extraPaid).toBe(0);
  });

  it('several picked spends are paid oldest first', () => {
    const l = personLedger(tag, t, [pay({ amount: 600, txnIds: ['c', 'b'] })], map, today);
    expect(l.items.map((i) => i.remaining)).toEqual([1000, 0, 200]);
  });

  it('an unknown spend id is ignored and the money falls through', () => {
    const l = personLedger(tag, t, [pay({ amount: 100, txnIds: ['nope'] })], map, today);
    expect(l.items[0].remaining).toBe(900);
  });
});

describe('how and when each spend was paid', () => {
  const t = [tx('a', '2026-10-10', 1000), tx('b', '2026-10-12', 500)];

  it('keeps the method and date of every payment on the spend', () => {
    const s = [
      pay({ amount: 700, method: 'cash', date: '2026-11-01' }),
      pay({ amount: 300, method: 'bank', date: '2026-11-05' })
    ];
    const l = personLedger(tag, t, s, map, today);
    expect(l.items[0].payments.map((p) => [p.amount, p.method, p.date])).toEqual([[700, 'cash', '2026-11-01'], [300, 'bank', '2026-11-05']]);
    expect(l.items[0].paidOn).toBe('2026-11-05');
    expect(l.items[1].payments).toEqual([]);
    expect(l.items[1].paidOn).toBeNull();
  });

  it('reads the method of old payments from their note', () => {
    expect(methodOf({ note: 'Cash · GPay' })).toBe('cash');
    expect(methodOf({ note: 'Received at bank' })).toBe('bank');
    expect(methodOf({ note: 'Bank ₹500 + cash ₹300' })).toBe('split');
    expect(methodOf({ note: 'Marked paid off' })).toBeNull();
    expect(methodOf({ method: 'bank', note: 'Cash' })).toBe('bank');
  });

  it('a split payment counts for both cash and bank filters', () => {
    expect(methodMatches('split', 'cash')).toBe(true);
    expect(methodMatches('split', 'bank')).toBe(true);
    expect(methodMatches('cash', 'bank')).toBe(false);
    expect(methodMatches(null, 'any')).toBe(true);
    expect(methodMatches(null, 'cash')).toBe(false);
  });
});

describe('urgent', () => {
  it('overdue and due within 3 days are urgent; later and unbilled are not', () => {
    // billing day 3, due 20 days later: the 3 Nov statement is due 23 Nov
    const t = [tx('a', '2026-10-10', 1000), tx('b', '2026-11-10', 400)];
    const late = personLedger(tag, t, [], map, '2026-11-24');
    expect(late.items[0].status).toBe('overdue');
    expect(late.items[0].urgent).toBe(true);
    expect(late.items[1].status).toBe('unbilled');
    expect(late.items[1].urgent).toBe(false);
    expect(late.urgent).toBe(true);
    expect(late.urgentAmount).toBe(1000);

    const soon = personLedger(tag, [tx('a', '2026-10-10', 1000)], [], map, '2026-11-21'); // due in 2 days
    expect(soon.items[0].status).toBe('billed');
    expect(soon.items[0].daysToDue).toBe(2);
    expect(soon.items[0].urgent).toBe(true);

    const calm = personLedger(tag, [tx('a', '2026-10-10', 1000)], [], map, '2026-11-10'); // due in 13 days
    expect(calm.items[0].urgent).toBe(false);
    expect(calm.urgent).toBe(false);
  });
  it('a paid spend is never urgent', () => {
    const l = personLedger(tag, [tx('a', '2026-10-10', 1000)], [pay({ amount: 1000 })], map, '2026-11-24');
    expect(l.items[0].urgent).toBe(false);
    expect(l.urgent).toBe(false);
  });
});

describe('payment facts in the note column', () => {
  const cols = (o: Partial<Settlement>) => toDb('settlements', { id: 'x', tagId: 'p1', amount: 5, date: '2026-11-01', note: 'GPay', createdAt: '', ...o });
  const back = (note: string) => fromDb('settlements', { id: 'x', tag_id: 'p1', amount: '5', date: '2026-11-01', note, created_at: '' });

  it('round-trips method and chosen spends', () => {
    const r = cols({ method: 'split', txnIds: ['a-1', 'b-2'] });
    expect(r.note).toBe('{split}{tx:a-1,b-2} GPay');
    const o = back(String(r.note));
    expect(o.method).toBe('split');
    expect(o.txnIds).toEqual(['a-1', 'b-2']);
    expect(o.note).toBe('GPay');
  });
  it('keeps the old part-payment form working', () => {
    expect(cols({ part: 'billed' }).note).toBe('{billed} GPay');
    const o = back('{unbilled} half');
    expect(o.part).toBe('unbilled');
    expect(o.note).toBe('half');
  });
  it('part + method together', () => {
    const r = cols({ part: 'billed', method: 'cash', note: '' });
    expect(r.note).toBe('{billed}{cash}');
    const o = back('{billed}{cash}');
    expect([o.part, o.method, o.note]).toEqual(['billed', 'cash', '']);
  });
  it('a plain note is untouched and a note that only looks like a token stays as text', () => {
    expect(cols({}).note).toBe('GPay');
    const o = back('{hello} there');
    expect(o.note).toBe('{hello} there');
    expect(o.method).toBeUndefined();
  });
  it('ids with odd characters are dropped rather than breaking the note', () => {
    expect(cols({ txnIds: ['ok', 'bad}id', 'sp ace'] }).note).toBe('{tx:ok} GPay');
  });
});

import { ledgerGroups } from '../src/lib/cycle';
import { ALL_VIEW, OPEN_VIEW, describeView, filterGroups, matchItem, summarize } from '../src/lib/personView';

describe('person view filters', () => {
  const c2 = acc({ id: 'c2', bank: 'HDFC', name: 'Regalia', last4: '1111', billingDay: 20, dueDays: 18 });
  const both = new Map([['c1', acc()], ['c2', c2]]);
  const t = [
    tx('a', '2026-10-10', 1000),                          // c1, billed 3 Nov, overdue on 24 Nov
    tx('b', '2026-11-10', 400),                           // c1, not billed yet
    tx('c', '2026-11-05', 700, { accountId: 'c2' }),      // c2, not billed yet (bills 20 Nov? billed, due 8 Dec)
    tx('d', '2026-10-02', 250)                            // c1, will be paid in cash
  ];
  const s = [pay({ amount: 250, method: 'cash', txnIds: ['d'], date: '2026-11-02' })];
  const l = personLedger(tag, t, s, both, today);
  const groups = ledgerGroups(l, both);
  const items = (v: Parameters<typeof filterGroups>[1]) => filterGroups(groups, v).flatMap((g) => g.items.map((i) => i.txn.id)).sort();

  it('pending view leaves out paid spends', () => {
    expect(items(OPEN_VIEW)).toEqual(['a', 'b', 'c']);
  });
  it('all view keeps everything', () => {
    expect(items(ALL_VIEW)).toEqual(['a', 'b', 'c', 'd']);
  });
  it('paid view, and the cash filter only keeps spends paid that way', () => {
    expect(items({ status: 'paid', accountId: null, method: 'any' })).toEqual(['d']);
    expect(items({ status: 'paid', accountId: null, method: 'cash' })).toEqual(['d']);
    expect(items({ status: 'paid', accountId: null, method: 'bank' })).toEqual([]);
  });
  it('overdue and not-billed views', () => {
    expect(items({ status: 'overdue', accountId: null, method: 'any' })).toEqual(['a']);
    expect(items({ status: 'unbilled', accountId: null, method: 'any' })).toEqual(['b']);
    expect(items({ status: 'billed', accountId: null, method: 'any' })).toContain('a');
  });
  it('one card only, and totals are worked out again from what is shown', () => {
    const only = filterGroups(groups, { status: 'open', accountId: 'c2', method: 'any' });
    expect(only).toHaveLength(1);
    expect(only[0].account.id).toBe('c2');
    expect(only[0].remaining).toBe(700);
    const sum = summarize(only.flatMap((g) => g.items));
    expect([sum.count, sum.totalLent, sum.outstanding, sum.received]).toEqual([1, 700, 700, 0]);
  });
  it('summary of everything adds up', () => {
    const sum = summarize(l.items);
    expect(sum.totalLent).toBe(2350);
    expect(sum.received).toBe(250);
    expect(sum.outstanding).toBe(2100);
    expect(sum.billedOutstanding + sum.unbilledOutstanding).toBe(2100);
  });
  it('matchItem ignores the method filter for open spends views', () => {
    const a = l.items.find((i) => i.txn.id === 'a')!;
    expect(matchItem(a, { status: 'open', accountId: null, method: 'cash' })).toBe(true);
  });
  it('describes a view in words', () => {
    expect(describeView(OPEN_VIEW, both)).toBe('');
    expect(describeView({ status: 'paid', accountId: 'c2', method: 'bank' }, both)).toBe('Paid · HDFC Regalia ••1111 · Bank');
    expect(describeView({ status: 'billed', accountId: null, method: 'cash' }, both)).toBe('Billed');
  });
});
