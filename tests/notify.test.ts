// The Supabase "notify" function keeps its own copy of the billing rules (it cannot import the app).
// This file runs that exact text next to the app's engine, so a reminder can never disagree with what the app shows.
import { transformWithOxc } from 'vite';
import notifySource from '../supabase/functions/notify/index.ts?raw';
import { beforeAll, describe, expect, it } from 'vitest';
import { cardState, limitGroupStates } from '../src/lib/cycle';
import { buildAlerts } from '../src/lib/alerts';
import { addDays } from '../src/lib/dates';
import { DEFAULT_SETTINGS, type Account, type LimitGroup, type Statement, type Txn } from '../src/data/types';

// ---- load the function's pure block -------------------------------------------------------
interface Fn {
  cardFacts: (a: unknown, t: unknown[], today: string, s: unknown[]) => Record<string, unknown> & { billedDue: number; dueDate: string | null; daysToDue: number | null; outstanding: number };
  buildMessages: (a: unknown[], t: unknown[], s: unknown[], settings: unknown, today: string) => { key: string; title: string; body: string }[];
  unpaidBills: (a: unknown[], t: unknown[], s: unknown[], today: string) => number;
  reminderMinutes: (t: unknown) => number;
  reminderTimeReached: (t: unknown, nowMinutes: number) => boolean;
}
let fn: Fn;
beforeAll(async () => {
  const src: string = notifySource;
  const a = src.indexOf('// ===== PURE LOGIC: START');
  const b = src.indexOf('// ===== PURE LOGIC: END');
  expect(a).toBeGreaterThan(0);
  expect(b).toBeGreaterThan(a);
  const js = (await transformWithOxc(src.slice(a, b), 'notify-pure.ts', { lang: 'ts' })).code.replace(/^export /gm, '');
  fn = new Function(`${js}\nreturn { cardFacts, buildMessages, unpaidBills, reminderMinutes, reminderTimeReached };`)() as Fn;
});

// ---- builders ---------------------------------------------------------------------------
const acc = (over: Partial<Account> = {}): Account => ({
  id: 'c1', kind: 'credit', bank: 'Northwind Bank', name: 'Everyday', last4: '0001', network: 'visa', holder: 'X',
  limit: 40000, billingDay: 15, dueDays: 20, openingBalance: 0, theme: '#4d9aff', pattern: 'waves',
  helpline: '', archived: false, sortOrder: 0, createdAt: '', ...over
});
let n = 0;
const tx = (date: string, amount: number, type: Txn['type'] = 'expense', over: Partial<Txn> = {}): Txn => ({
  id: 't' + ++n, accountId: 'c1', date, amount, type, category: 'General', description: 'x', tagId: null,
  tagAmount: null, groupId: null, note: '', createdAt: String(1000 + n).padStart(6, '0'), ...over
});
const stmt = (over: Partial<Statement>): Statement => ({ id: 's' + ++n, accountId: 'c1', cycle: '2026-11-15', stmtDate: null, dueDate: null, billed: null, note: '', createdAt: '', ...over });
const settings = (over: Record<string, unknown> = {}) => ({ ...DEFAULT_SETTINGS, notify: { ...DEFAULT_SETTINGS.notify, enabled: true, ...(over.notify as object) }, limitGroups: (over.limitGroups as LimitGroup[]) ?? [] });

describe('notify: a spend pinned to a later statement', () => {
  // ₹15,000 billed on 15 Oct and paid on 2 Nov; then ₹1,100 spent on 15 Nov and pinned to the 15 Dec statement.
  const txns = [tx('2026-10-10', 15000), tx('2026-11-02', 15000, 'payment'), tx('2026-11-15', 1100, 'expense', { billedOn: '2026-12-15' })];
  const a = acc();

  it('the app says: nothing billed, 1,100 unbilled', () => {
    const s = cardState(a, txns, '2026-11-30', []);
    expect(s.billedDue).toBe(0);
    expect(s.unbilled).toBe(1100);
  });
  it('the server must say the same and send NO "bill due" reminder', () => {
    const f = fn.cardFacts(a, txns, '2026-11-30', []);
    expect(f.billedDue).toBe(0);
    expect(f.dueDate).toBeNull();
    const msgs = fn.buildMessages([a], txns, [], settings(), '2026-11-30');
    expect(msgs.filter((m) => /due|overdue/i.test(m.title))).toEqual([]);
    expect(fn.unpaidBills([a], txns, [], '2026-11-30')).toBe(0);
  });
  it('once that spend really is billed (15 Dec) the reminder goes out with the right amount and date', () => {
    const msgs = fn.buildMessages([a], txns, [], settings({ notify: { dueDays: [5] } }), '2026-12-30');
    // 15 Dec statement + 20 days = 4 Jan, so 30 Dec is 5 days before
    expect(msgs).toHaveLength(1);
    expect(msgs[0].title).toContain('bill due in 5 days');
    expect(msgs[0].body).toContain('₹1,100');
    expect(msgs[0].body).toContain('15 Dec statement');
    expect(msgs[0].body).toContain('4 Jan');
  });
});

describe('notify: reminders only for generated, unpaid bills', () => {
  const a = acc({ billingDay: 5, dueDays: 18 });
  it('due soon → one reminder with statement amount', () => {
    const txns = [tx('2026-11-01', 5000), tx('2026-11-04', 2500), tx('2026-11-10', 999)]; // 999 is unbilled
    const msgs = fn.buildMessages([a], txns, [], settings({ notify: { dueDays: [3] } }), '2026-11-20'); // stmt 5 Nov, due 23 Nov
    expect(msgs).toHaveLength(1);
    expect(msgs[0].body).toContain('₹7,500');
    expect(msgs[0].body).not.toContain('999');
  });
  it('partly paid → only the remainder', () => {
    const txns = [tx('2026-11-01', 5000), tx('2026-11-10', 2000, 'payment')];
    const msgs = fn.buildMessages([a], txns, [], settings({ notify: { dueDays: [3] } }), '2026-11-20');
    expect(msgs[0].body).toContain('₹3,000');
  });
  it('fully paid → silence', () => {
    const txns = [tx('2026-11-01', 5000), tx('2026-11-10', 5000, 'payment')];
    expect(fn.buildMessages([a], txns, [], settings({ notify: { dueDays: [3] } }), '2026-11-20')).toEqual([]);
  });
  it('only unbilled spends → silence', () => {
    expect(fn.buildMessages([a], [tx('2026-11-10', 5000)], [], settings({ notify: { dueDays: [3] } }), '2026-11-20')).toEqual([]);
  });
  it('overdue → a daily overdue message', () => {
    const msgs = fn.buildMessages([a], [tx('2026-11-01', 5000)], [], settings(), '2026-11-28'); // due 23 Nov
    expect(msgs).toHaveLength(1);
    expect(msgs[0].title).toContain('overdue');
    expect(msgs[0].key.endsWith(':2026-11-28')).toBe(true);
  });
  it('honours an edited due date and a bank-printed amount', () => {
    const txns = [tx('2026-11-01', 5000)];
    const st = [stmt({ accountId: 'c1', cycle: '2026-11-05', dueDate: '2026-11-30', billed: 5120.5 })];
    const msgs = fn.buildMessages([a], txns, st, settings({ notify: { dueDays: [2] } }), '2026-11-28');
    expect(msgs).toHaveLength(1);
    expect(msgs[0].body).toContain('₹5,120.50');
    expect(msgs[0].body).toContain('30 Nov');
  });
  it('statement-generated message on the statement day', () => {
    const msgs = fn.buildMessages([a], [tx('2026-11-01', 5000)], [], settings({ notify: { dueDays: [] } }), '2026-11-05');
    expect(msgs.map((m) => m.title)).toEqual(['🧾 Northwind Bank Everyday statement generated']);
  });
  it('respects the switches', () => {
    const off = settings({ notify: { enabled: false } });
    expect(fn.buildMessages([a], [tx('2026-11-01', 5000)], [], off, '2026-11-28')).toEqual([]);
    expect(fn.buildMessages([a], [tx('2026-11-01', 5000)], [], settings({ notify: { overdue: false } }), '2026-11-28')).toEqual([]);
  });
  it('archived and savings accounts are ignored', () => {
    expect(fn.buildMessages([acc({ archived: true }), acc({ id: 's', kind: 'savings' })], [tx('2026-11-01', 5000)], [], settings(), '2026-11-28')).toEqual([]);
  });
});

describe('notify: shared limits', () => {
  const a1 = acc({ id: 'a', billingDay: 5, limit: 100000 }), a2 = acc({ id: 'b', name: 'Other', billingDay: 9, limit: 100000 });
  const t = [tx('2026-11-20', 50000, 'expense', { accountId: 'a' }), tx('2026-11-21', 40000, 'expense', { accountId: 'b' })];
  const g: LimitGroup[] = [{ id: 'g1', name: 'Northwind Bank', limit: 100000, cardIds: ['a', 'b'] }];
  it('one alert for the group (90%), none per card', () => {
    const msgs = fn.buildMessages([a1, a2], t, [], settings({ notify: { dueDays: [] }, limitGroups: g }), '2026-11-25').filter((m) => m.title.includes('📊'));
    expect(msgs).toHaveLength(1);
    expect(msgs[0].title).toContain('Northwind Bank shared limit is 90% used');
    expect(msgs[0].body).toContain('₹10,000');
  });
  it('without the link each card is only 50% / 40% → no alert', () => {
    expect(fn.buildMessages([a1, a2], t, [], settings({ notify: { dueDays: [] } }), '2026-11-25').filter((m) => m.title.includes('📊'))).toEqual([]);
  });
});

// ---- parity: the server's numbers == the app's numbers, on lots of random data ---------------
function rng(seed: number) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32); }

describe('notify: parity with the app engine (random data)', () => {
  it('cardFacts == cardState for 400 random cards and days', () => {
    const r = rng(20261130);
    const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
    for (let i = 0; i < 400; i++) {
      const bd = int(1, 31), dueDays = int(10, 25);
      const a = acc({ billingDay: bd, dueDays, openingBalance: r() < 0.3 ? int(0, 5000) : 0, limit: int(20, 300) * 1000 });
      const today = addDays('2026-06-01', int(0, 300));
      const keys: string[] = [];
      for (let m = -2; m <= 14; m++) { const d = addDays('2026-01-01', m * 30); keys.push(d); }
      const txns: Txn[] = [];
      for (let k = 0; k < int(0, 40); k++) {
        const date = addDays('2026-02-01', int(0, 330));
        const type = (['expense', 'expense', 'expense', 'payment', 'refund'] as const)[int(0, 4)];
        const pinned = type !== 'payment' && r() < 0.2;
        const pinDate = pinned ? addDays(date, int(10, 60)) : null;
        txns.push(tx(date, int(1, 20000) + (r() < 0.5 ? 0.37 : 0), type, { billedOn: pinDate }));
      }
      const sts: Statement[] = [];
      if (r() < 0.5) {
        for (let k = 0; k < int(1, 3); k++) {
          const cycle = addDays(today, -int(0, 120)); // not an exact cycle key on purpose; harmless if unused
          sts.push(stmt({ cycle: cycle.slice(0, 8) + String(bd).padStart(2, '0'), stmtDate: r() < 0.6 ? addDays(cycle, int(-3, 3)) : null, dueDate: r() < 0.5 ? addDays(cycle, int(10, 30)) : null, billed: r() < 0.3 ? int(100, 9000) : null }));
        }
      }
      const want = cardState(a, txns, today, sts);
      const got = fn.cardFacts(a, txns, today, sts);
      const ctx = JSON.stringify({ bd, dueDays, today, i });
      expect({ ctx, o: got.outstanding }).toEqual({ ctx, o: want.outstanding });
      expect({ ctx, d: got.billedDue, t: got.billedTotal, u: got.unbilled }).toEqual({ ctx, d: want.billedDue, t: want.billedTotal, u: want.unbilled });
      expect({ ctx, s: got.lastStmt, k: got.lastKey, due: got.lastDue, since: got.daysSinceStmt }).toEqual({ ctx, s: want.lastStmt, k: want.lastKey, due: want.lastDue, since: want.daysSinceStmt });
      expect({ ctx, dd: got.dueDate, dtd: got.daysToDue }).toEqual({ ctx, dd: want.dueDate, dtd: want.daysToDue });
    }
  });

  it('"due" and "overdue" reminders exist exactly when the app shows them (all reminder days on)', () => {
    const r = rng(7);
    const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
    for (let i = 0; i < 150; i++) {
      const a = acc({ billingDay: int(1, 31), dueDays: int(10, 25) });
      const today = addDays('2026-08-01', int(0, 200));
      const txns: Txn[] = [];
      for (let k = 0; k < int(1, 25); k++) txns.push(tx(addDays('2026-03-01', int(0, 250)), int(100, 9000), (['expense', 'expense', 'payment'] as const)[int(0, 2)], { billedOn: r() < 0.2 ? addDays('2026-03-01', int(0, 280)) : null }));
      const st = settings({ notify: { dueDays: [7, 6, 5, 4, 3, 2, 1, 0], statement: false, utilization: 0 } });
      const server = fn.buildMessages([a], txns, [], st, today).filter((m) => /due|overdue/i.test(m.title)).map((m) => (m.key.startsWith('overdue') ? 'overdue' : 'due'));
      const app = buildAlerts([a], txns, [], [], { ...st, features: { ...st.features, people: false } }, today, []).filter((x) => /^(due|overdue):/.test(x.id)).map((x) => (x.id.startsWith('overdue') ? 'overdue' : 'due'));
      expect({ i, today, server }).toEqual({ i, today, server: app });
    }
  });

  it('server group usage == app group usage', () => {
    const cards = [acc({ id: 'a', limit: 80000 }), acc({ id: 'b', limit: 80000, billingDay: 9 }), acc({ id: 'c', limit: 50000, billingDay: 20 })];
    const txns = [tx('2026-11-03', 30000, 'expense', { accountId: 'a' }), tx('2026-11-04', 20000, 'expense', { accountId: 'b' }), tx('2026-11-05', 9000, 'expense', { accountId: 'c' })];
    const groups: LimitGroup[] = [{ id: 'g', name: 'Axis', limit: 80000, cardIds: ['a', 'b'] }];
    const states = new Map(cards.map((c) => [c.id, cardState(c, txns, '2026-11-10', [])]));
    const g = limitGroupStates(groups, cards, states).get('a')!;
    expect(g.used).toBe(50000);
    expect(g.available).toBe(30000);
    expect(Math.round(g.utilization * 100)).toBe(63);
    const alertsApp = buildAlerts(cards, txns, [], [], { ...settings({ notify: { utilization: 60 }, limitGroups: groups }), features: { ...DEFAULT_SETTINGS.features, people: false } }, '2026-11-10', []).filter((x) => x.id.startsWith('util'));
    const alertsSrv = fn.buildMessages(cards, txns, [], settings({ notify: { utilization: 60, dueDays: [], statement: false, overdue: false }, limitGroups: groups }), '2026-11-10').filter((m) => m.key.startsWith('util'));
    expect(alertsApp.map((x) => x.id)).toEqual(alertsSrv.map((m) => m.key).sort((p, q) => alertsApp.findIndex((x) => x.id === p) - alertsApp.findIndex((x) => x.id === q)));
  });
});


describe('reminder time (each person picks when reminders arrive)', () => {
  it('reads HH:MM and falls back to 09:00', () => {
    expect(fn.reminderMinutes('09:00')).toBe(540);
    expect(fn.reminderMinutes('18:45')).toBe(1125);
    expect(fn.reminderMinutes('7:05')).toBe(425);
    expect(fn.reminderMinutes(undefined)).toBe(540);
    expect(fn.reminderMinutes('25:00')).toBe(540);
    expect(fn.reminderMinutes('nine')).toBe(540);
  });
  it('waits for the chosen time, then keeps being true for the rest of the day', () => {
    expect(fn.reminderTimeReached('18:30', 18 * 60 + 29)).toBe(false);
    expect(fn.reminderTimeReached('18:30', 18 * 60 + 30)).toBe(true);
    expect(fn.reminderTimeReached('18:30', 23 * 60 + 59)).toBe(true);
    expect(fn.reminderTimeReached(undefined, 8 * 60 + 59)).toBe(false);
    expect(fn.reminderTimeReached(undefined, 9 * 60)).toBe(true);
  });
});
