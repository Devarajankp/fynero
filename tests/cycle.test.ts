import { describe, expect, it } from 'vitest';
import {
  cardState, ledgerGroups, lastStatementDate, nextStatementAfter, personLedger, savingsState,
  statementDateFor, statementHistory, txnsInStatement
} from '../src/lib/cycle';
import { addDays, clampedDate, diffDays } from '../src/lib/dates';
import type { Account, Settlement, Statement, Tag, Txn } from '../src/data/types';

const acc = (over: Partial<Account> = {}): Account => ({
  id: 'c1', kind: 'credit', bank: 'SBI', name: 'Cashback', last4: '1010', network: 'visa', holder: 'X',
  limit: 100000, billingDay: 3, dueDays: 20, openingBalance: 0, theme: '#4d9aff', pattern: 'waves',
  helpline: '', archived: false, sortOrder: 0, createdAt: '', ...over
});
let n = 0;
const tx = (date: string, amount: number, type: Txn['type'] = 'expense', over: Partial<Txn> = {}): Txn => ({
  id: 't' + ++n, accountId: 'c1', date, amount, type, category: 'General', description: 'x', tagId: null,
  tagAmount: null, groupId: null, note: '', createdAt: String(1000 + n).padStart(6, '0'), ...over
});

describe('dates', () => {
  it('clamps billing day to short months', () => {
    expect(clampedDate(2026, 2, 31)).toBe('2026-02-28');
    expect(clampedDate(2028, 2, 31)).toBe('2028-02-29');
    expect(clampedDate(2026, 4, 31)).toBe('2026-04-30');
  });
  it('diffDays works across months and years', () => {
    expect(diffDays('2027-01-02', '2026-12-31')).toBe(2);
    expect(addDays('2026-12-30', 5)).toBe('2027-01-04');
  });
});

describe('statement dates', () => {
  it('last / next statement', () => {
    expect(lastStatementDate(3, '2026-11-24')).toBe('2026-11-03');
    expect(nextStatementAfter(3, '2026-11-24')).toBe('2026-12-03');
    expect(lastStatementDate(24, '2026-11-24')).toBe('2026-11-24'); // generated today
    expect(nextStatementAfter(24, '2026-11-24')).toBe('2026-12-24');
    expect(lastStatementDate(24, '2026-11-23')).toBe('2026-10-24');
  });
  it('wraps the year', () => {
    expect(lastStatementDate(16, '2027-01-05')).toBe('2026-12-16');
    expect(nextStatementAfter(16, '2026-12-20')).toBe('2027-01-16');
  });
  it('day 31 follows short months', () => {
    expect(lastStatementDate(31, '2026-03-15')).toBe('2026-02-28');
    expect(nextStatementAfter(31, '2026-02-28')).toBe('2026-03-31');
  });
  it('statementDateFor puts a spend on the right bill', () => {
    expect(statementDateFor(3, '2026-11-03')).toBe('2026-11-03'); // on the statement date = that bill
    expect(statementDateFor(3, '2026-11-04')).toBe('2026-12-03');
    expect(statementDateFor(3, '2026-10-20')).toBe('2026-11-03');
  });
});

describe('cardState', () => {
  it('splits billed and unbilled', () => {
    const t = [tx('2026-10-20', 1000), tx('2026-11-02', 500), tx('2026-11-10', 300)];
    const s = cardState(acc(), t, '2026-11-24');
    expect(s.billedTotal).toBe(1500);
    expect(s.unbilled).toBe(300);
    expect(s.outstanding).toBe(1800);
    expect(s.lastDue).toBe('2026-11-23'); // 3 Nov + 20 days
    expect(s.status).toBe('overdue');
    expect(s.daysToDue).toBe(-1);
    expect(s.daysToNextStmt).toBe(9);
  });
  it('payment after statement reduces the bill, not unbilled', () => {
    const t = [tx('2026-10-20', 1000), tx('2026-11-10', 300), tx('2026-11-12', 400, 'payment')];
    const s = cardState(acc(), t, '2026-11-14');
    expect(s.billedTotal).toBe(1000);
    expect(s.billedDue).toBe(600);
    expect(s.unbilled).toBe(300);
    expect(s.outstanding).toBe(900);
    expect(s.status).toBe('upcoming'); // due 23 Nov, 9 days away
  });
  it('fully paid bill', () => {
    const t = [tx('2026-10-20', 1000), tx('2026-11-05', 1000, 'payment')];
    const s = cardState(acc(), t, '2026-11-06');
    expect(s.billedDue).toBe(0);
    expect(s.status).toBe('paid');
    expect(s.outstanding).toBe(0);
  });
  it('overpayment becomes a credit and lowers unbilled', () => {
    const t = [tx('2026-10-20', 1000), tx('2026-11-05', 1200, 'payment'), tx('2026-11-06', 100)];
    const s = cardState(acc(), t, '2026-11-06');
    expect(s.overpaid).toBe(200);
    expect(s.unbilled).toBe(-100);
    expect(s.outstanding).toBe(-100);
  });
  it('refund after the statement reduces unbilled, not the bill', () => {
    const t = [tx('2026-10-20', 1000), tx('2026-11-05', 200, 'refund')];
    const s = cardState(acc(), t, '2026-11-06');
    expect(s.billedTotal).toBe(1000);
    expect(s.billedDue).toBe(1000);
    expect(s.unbilled).toBe(-200);
  });
  it('opening balance is treated as billed', () => {
    const s = cardState(acc({ openingBalance: 5000 }), [], '2026-11-06');
    expect(s.billedTotal).toBe(5000);
    expect(s.outstanding).toBe(5000);
  });
  it('colour bands: urgent within 3 days, soon within 7', () => {
    const t = [tx('2026-10-20', 1000)];
    expect(cardState(acc(), t, '2026-11-20').status).toBe('urgent'); // due 23rd
    expect(cardState(acc(), t, '2026-11-16').status).toBe('soon');
    expect(cardState(acc(), t, '2026-11-05').status).toBe('upcoming');
  });
  it('ignores future-dated transactions', () => {
    const s = cardState(acc(), [tx('2026-12-01', 999)], '2026-11-24');
    expect(s.outstanding).toBe(0);
  });
});

describe('statementHistory', () => {
  it('builds cycles with statuses', () => {
    const t = [
      tx('2026-09-10', 1000), tx('2026-10-10', 2000), tx('2026-10-20', 2000, 'payment'),
      tx('2026-11-10', 500)
    ];
    const h = statementHistory(acc(), t, '2026-11-24');
    // first spend is 10 Sep → belongs to the 3 Oct statement, so no earlier rows
    expect(h.map((r) => r.stmtDate)).toEqual(['2026-11-03', '2026-10-03']);
    const oct = h.find((r) => r.stmtDate === '2026-10-03')!;
    expect(oct.closing).toBe(1000);
    expect(oct.status).toBe('paid'); // the 20 Oct payment of 2000 covered it
    const nov = h.find((r) => r.stmtDate === '2026-11-03')!;
    expect(nov.spends).toBe(2000);
    expect(nov.credits).toBe(2000);
    expect(nov.closing).toBe(1000); // 1000 + 2000 − 2000
    expect(nov.paid).toBe(0);
    expect(nov.status).toBe('overdue'); // due 23 Nov, today is 24 Nov
    expect(nov.isLatest).toBe(true);
  });
});

describe('savings', () => {
  it('computes balance and month flow', () => {
    const a = acc({ kind: 'savings', openingBalance: 1000 });
    const t = [tx('2026-11-02', 5000, 'income'), tx('2026-11-03', 700, 'expense'), tx('2026-10-30', 100, 'expense')];
    const s = savingsState(a, t, '2026-11-24');
    expect(s.balance).toBe(5200);
    expect(s.monthIn).toBe(5000);
    expect(s.monthOut).toBe(700);
  });
});

describe('personLedger', () => {
  const tag: Tag = { id: 'p1', name: 'Leo', emoji: '🙂', color: '#f0a', phone: '', note: '', archived: false, createdAt: '' };
  const map = new Map([['c1', acc()]]);
  it('allocates settlements oldest-first and separates billed / upcoming', () => {
    const t = [
      tx('2026-10-20', 1000, 'expense', { tagId: 'p1' }),
      tx('2026-11-10', 400, 'expense', { tagId: 'p1', tagAmount: 250 }),
      tx('2026-11-12', 999, 'expense') // not theirs
    ];
    const s: Settlement[] = [{ id: 's', tagId: 'p1', amount: 600, date: '2026-11-15', note: '', createdAt: '' }];
    const l = personLedger(tag, t, s, map, '2026-11-24');
    expect(l.totalLent).toBe(1250);
    expect(l.outstanding).toBe(650);
    expect(l.items[0].remaining).toBe(400); // 1000 − 600
    expect(l.items[0].billed).toBe(true);
    expect(l.items[0].dueDate).toBe('2026-11-23');
    expect(l.items[1].remaining).toBe(250);
    expect(l.items[1].billed).toBe(false);
    expect(l.billedOutstanding).toBe(400);
    expect(l.unbilledOutstanding).toBe(250);
    expect(l.overdue).toBe(true);
  });
  it('overpayment is tracked as extra', () => {
    const t = [tx('2026-10-20', 100, 'expense', { tagId: 'p1' })];
    const s: Settlement[] = [{ id: 's', tagId: 'p1', amount: 150, date: '2026-11-15', note: '', createdAt: '' }];
    const l = personLedger(tag, t, s, map, '2026-11-24');
    expect(l.outstanding).toBe(0);
    expect(l.extraPaid).toBe(50);
  });
});

describe('ledgerGroups (per card / account)', () => {
  const tag: Tag = { id: 'p1', name: 'Leo', emoji: '', color: '#f0a', phone: '', note: '', archived: false, createdAt: '' };
  const cardA = acc({ id: 'c1', bank: 'SBI', last4: '1010' });
  const cardB = acc({ id: 'c2', bank: 'HDFC', last4: '1111', billingDay: 20, dueDays: 18 });
  const sav = acc({ id: 's1', kind: 'savings', bank: 'Federal', last4: '2020', billingDay: 1, dueDays: 0 });
  const map = new Map([[cardA.id, cardA], [cardB.id, cardB], [sav.id, sav]]);
  const today = '2026-11-24';
  const t = [
    tx('2026-10-20', 1000, 'expense', { tagId: 'p1', accountId: 'c1' }),   // SBI: billed 3 Nov, due 23 Nov -> overdue
    tx('2026-11-10', 500, 'expense', { tagId: 'p1', accountId: 'c1' }),    // SBI: next statement, unbilled
    tx('2026-11-05', 700, 'expense', { tagId: 'p1', accountId: 'c2' }),    // HDFC: billed 20 Oct? no, not yet billed (stmt 20 Nov)
    tx('2026-11-20', 300, 'expense', { tagId: 'p1', accountId: 's1' })     // savings: money already left the account
  ];

  it('splits the ledger by account and orders overdue, billed, unbilled, paid', () => {
    const l = personLedger(tag, t, [], map, today);
    const g = ledgerGroups(l, map);
    expect(g.map((x) => x.account.id)[0]).toBe('c1');          // overdue first
    expect(g.find((x) => x.account.id === 'c1')!.state).toBe('overdue');
    expect(g.find((x) => x.account.id === 'c1')!.count).toBe(2);
    expect(g.find((x) => x.account.id === 'c1')!.remaining).toBe(1500);
    const order = g.map((x) => x.state);
    const rank = { overdue: 0, billed: 1, unbilled: 2, paid: 3 } as const;
    expect(order.map((s) => rank[s])).toEqual([...order.map((s) => rank[s])].sort((a, b) => a - b));
  });

  it('a settlement pinned to one card clears only that card', () => {
    const s: Settlement[] = [{ id: 's1', tagId: 'p1', accountId: 'c1', amount: 1500, date: '2026-11-22', note: '', createdAt: '' }];
    const g = ledgerGroups(personLedger(tag, t, s, map, today), map);
    const c1 = g.find((x) => x.account.id === 'c1')!;
    const c2 = g.find((x) => x.account.id === 'c2')!;
    expect(c1.remaining).toBe(0);
    expect(c1.state).toBe('paid');
    expect(c2.remaining).toBe(700);
    expect(c2.state).not.toBe('paid');
    expect(g[g.length - 1].account.id).toBe('c1');             // paid off sinks to the bottom
  });

  it('an unpinned settlement is shared out oldest first and never over-pays a card', () => {
    const s: Settlement[] = [{ id: 's2', tagId: 'p1', amount: 1200, date: '2026-11-22', note: '', createdAt: '' }];
    const l = personLedger(tag, t, s, map, today);
    const sum = ledgerGroups(l, map).reduce((a, x) => a + x.remaining, 0);
    expect(Math.round(sum * 100) / 100).toBe(Math.round((l.outstanding) * 100) / 100);
    expect(l.outstanding).toBe(2500 - 1200);
  });
});

const ov = (over: Partial<Statement> = {}): Statement => ({
  id: 'o' + ++n, accountId: 'c1', cycle: '2026-11-03', stmtDate: null, dueDate: null, billed: null, note: '', createdAt: '', ...over
});

describe('per-statement edits', () => {
  // card billing day 3, due +20. Today is 2026-11-24 -> last statement 3 Nov, due 23 Nov
  const base = [tx('2026-10-20', 1000), tx('2026-11-03', 200), tx('2026-11-10', 500)];

  it('a different due date changes days-to-due and the status', () => {
    const plain = cardState(acc(), base, '2026-11-24');
    expect(plain.dueDate).toBe('2026-11-23');
    const edited = cardState(acc(), base, '2026-11-24', [ov({ dueDate: '2026-12-01' })]);
    expect(edited.dueDate).toBe('2026-12-01');
    expect(edited.daysToDue).toBe(7);
    expect(edited.status).toBe('soon');
    expect(edited.lastEdited).toBe(true);
  });

  it('a different statement date moves spends between statements', () => {
    // the bank generated this statement on the 12th instead of the 3rd -> the 10 Nov spend is now on it
    const s = cardState(acc(), base, '2026-11-24', [ov({ stmtDate: '2026-11-12' })]);
    expect(s.lastStmt).toBe('2026-11-12');
    expect(s.billedTotal).toBe(1700);
    expect(s.dueDate).toBe('2026-12-02'); // 12 Nov + 20 days
    expect(s.unbilled).toBe(0);
  });

  it('the exact bank amount replaces the tracked total and payments are measured against it', () => {
    const s = cardState(acc(), [...base, tx('2026-11-08', 1000, 'payment')], '2026-11-24', [ov({ billed: 1500 })]);
    expect(s.billedTotal).toBe(1500);
    expect(s.billedDue).toBe(500);
    const rows = statementHistory(acc(), [...base, tx('2026-11-08', 1000, 'payment')], '2026-11-24', 6, [ov({ billed: 1500 })]);
    expect(rows[0].bankAmount).toBe(1500);
    expect(rows[0].tracked).toBe(1200);
    expect(rows[0].edited).toBe(true);
  });

  it('billedOn pins a spend to a later statement even though its date is earlier', () => {
    // 3 Nov spend posted late: belongs on the December statement
    const t = [tx('2026-10-20', 1000), tx('2026-11-03', 200, 'expense', { billedOn: '2026-12-03' })];
    const s = cardState(acc(), t, '2026-11-24');
    expect(s.billedTotal).toBe(1000);
    expect(s.unbilled).toBe(200);
    const unpinned = cardState(acc(), [tx('2026-10-20', 1000), tx('2026-11-03', 200)], '2026-11-24');
    expect(unpinned.billedTotal).toBe(1200);
  });

  it('txnsInStatement lists what is on the bill and what paid it', () => {
    const pay = tx('2026-11-15', 1200, 'payment');
    const t = [...base.slice(0, 2), pay];
    const r = txnsInStatement(acc(), t, '2026-11-24', [], '2026-11-03');
    expect(r.inBill.map((x) => x.amount).sort((a, b) => a - b)).toEqual([200, 1000]);
    expect(r.paidAfter).toEqual([pay]);
  });

  it('a statement paid in full is marked paid and one with nothing paid is due', () => {
    const t = [tx('2026-10-20', 1000), tx('2026-11-05', 400, 'payment')];
    const rows = statementHistory(acc(), t, '2026-11-20', 6);
    // 3 Nov statement is 1000, paid 400 after it -> part paid
    expect(rows[0].status).toBe('partial');
    const full = statementHistory(acc(), [tx('2026-10-20', 1000), tx('2026-11-05', 1000, 'payment')], '2026-11-20', 6);
    expect(full[0].status).toBe('paid');
  });

  it('a person ledger honours billedOn', () => {
    const tag: Tag = { id: 'p1', name: 'A', emoji: '', color: '', phone: '', note: '', archived: false, createdAt: '' };
    const map = new Map([['c1', acc()]]);
    const t = [tx('2026-11-03', 300, 'expense', { tagId: 'p1', billedOn: '2026-12-03' })];
    const l = personLedger(tag, t, [], map, '2026-11-24', []);
    expect(l.items[0].billed).toBe(false);
    expect(l.items[0].stmtDate).toBe('2026-12-03');
  });
});

describe('savings month summary (your own spend)', () => {
  it('counts only this month, and leaves out money paid for others and moves between your own accounts', () => {
    const sv = acc({ id: 's1', kind: 'savings', openingBalance: 10000 });
    const mk = (date: string, amount: number, type: Txn['type'], over: Partial<Txn> = {}) => tx(date, amount, type, { accountId: 's1', ...over });
    const list = [
      mk('2026-11-20', 500, 'expense'), // last month: moves the balance, not the month
      mk('2026-12-02', 3000, 'income'),
      mk('2026-12-03', 1000, 'expense'), // yours
      mk('2026-12-04', 800, 'expense', { tagId: 'p1', tagAmount: 300 }), // 300 is for someone else, 500 is yours
      mk('2026-12-05', 2000, 'expense', { tagId: 'p1' }), // all for someone else
      mk('2026-12-06', 4000, 'expense', { groupId: 'g1', category: 'Transfer' }) // moved to your own account
    ];
    const s = savingsState(sv, list, '2026-12-18');
    expect(s.balance).toBe(10000 - 500 + 3000 - 1000 - 800 - 2000 - 4000);
    expect(s.monthIn).toBe(3000);
    expect(s.monthOut).toBe(7800);
    expect(s.monthOwn).toBe(1500);
    expect(s.monthLent).toBe(2300);
    expect(s.monthMoved).toBe(4000);
  });
});
