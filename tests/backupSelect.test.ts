import { describe, expect, it } from 'vitest';
import type { Account, Settlement, Statement, Tag, Txn } from '../src/data/types';
import { DEFAULT_SETTINGS } from '../src/data/types';
import { everything, isComplete, missingParents, periodStart, pickBackup, scopeOf, selectionWarnings, type Source } from '../src/lib/backupSelect';
import { parseBackup } from '../src/lib/io';

const acc = (id: string, kind: 'credit' | 'savings' = 'credit'): Account => ({ id, kind, bank: 'Bank ' + id, name: '', last4: '1234', network: 'visa', holder: '', limit: 1000, billingDay: 5, dueDays: 20, openingBalance: 0, theme: '#123456', pattern: 'normal', helpline: '', archived: false, sortOrder: 0, createdAt: '' });
const txn = (id: string, accountId: string, date: string, tagId: string | null = null): Txn => ({ id, accountId, date, amount: 100, type: 'expense', category: 'Food', description: id, tagId, tagAmount: null, groupId: null, note: '', createdAt: '' });
const tag = (id: string): Tag => ({ id, name: id, emoji: '', color: '#000000', phone: '', note: '', archived: false, createdAt: '' });
const pay = (id: string, tagId: string, accountId: string | null): Settlement => ({ id, tagId, accountId, amount: 50, date: '2026-12-01', note: '', createdAt: '' });
const stmt = (id: string, accountId: string, cycle: string): Statement => ({ id, accountId, cycle, stmtDate: null, dueDate: null, billed: null, note: '', createdAt: '' });

const src: Source = {
  accounts: [acc('a'), acc('b'), acc('s', 'savings')],
  tags: [tag('ravi'), tag('maya')],
  txns: [txn('t1', 'a', '2026-01-10'), txn('t2', 'a', '2026-11-20', 'ravi'), txn('t3', 'b', '2026-12-02', 'maya'), txn('t4', 's', '2026-12-03')],
  settlements: [pay('p1', 'ravi', 'a'), pay('p2', 'maya', 'b'), pay('p3', 'ravi', null)],
  statements: [stmt('m1', 'a', '2026-01-05'), stmt('m2', 'b', '2026-12-05')],
  settings: { ...DEFAULT_SETTINGS }
};

describe('choosing what to back up', () => {
  it('everything keeps every part', () => {
    const b = pickBackup(src, everything());
    expect(b.accounts).toHaveLength(3); expect(b.txns).toHaveLength(4); expect(b.tags).toHaveLength(2);
    expect(b.settlements).toHaveLength(3); expect(b.statements).toHaveLength(2); expect(b.settings).toBeTruthy();
    expect(isComplete(scopeOf(everything(), src))).toBe(true);
  });
  it('leaves out unticked parts entirely', () => {
    const sel = everything(); sel.parts.txns = false; sel.parts.settings = false;
    const b = pickBackup(src, sel);
    expect(b.txns).toBeUndefined(); expect(b.settings).toBeUndefined();
    expect(b.accounts).toHaveLength(3);
    expect(isComplete(scopeOf(sel, src))).toBe(false);
  });
  it('keeps only the chosen cards and what belongs to them', () => {
    const sel = { ...everything(), cardIds: ['a'] };
    const b = pickBackup(src, sel);
    expect(b.accounts!.map((x) => x.id)).toEqual(['a']);
    expect(b.txns!.map((x) => x.id)).toEqual(['t1', 't2']);
    expect(b.statements!.map((x) => x.id)).toEqual(['m1']);
    // payments for card b are dropped, payments for card a and "oldest first" stay; every person stays
    expect(b.settlements!.map((x) => x.id).sort()).toEqual(['p1', 'p3']);
    expect(b.tags).toHaveLength(2);
    expect(scopeOf(sel, src).cards).toBe(1);
  });
  it('keeps only transactions and edited dates from a date on', () => {
    const b = pickBackup(src, { ...everything(), from: '2026-11-01' });
    expect(b.txns!.map((x) => x.id)).toEqual(['t2', 't3', 't4']);
    expect(b.statements!.map((x) => x.id)).toEqual(['m2']);
  });
  it('works out the start of a period', () => {
    expect(periodStart('all', '2026-12-11')).toBeNull();
    expect(periodStart('3m', '2026-12-11')).toBe('2026-09-11');
    expect(periodStart('12m', '2026-12-11')).toBe('2025-12-11');
    expect(periodStart('3m', '2026-05-31')).toBe('2026-02-28');
    expect(periodStart('fy', '2026-12-11')).toBe('2026-04-01');
    expect(periodStart('fy', '2026-02-11')).toBe('2025-04-01');
    expect(periodStart('date', '2026-12-11', '2026-06-15')).toBe('2026-06-15');
    expect(periodStart('date', '2026-12-11', 'nonsense')).toBeNull();
  });
  it('warns about transactions without cards, and an empty choice', () => {
    const sel = everything(); sel.parts.accounts = false;
    expect(selectionWarnings(sel).join(' ')).toMatch(/belong to cards/);
    const none = everything(); (Object.keys(none.parts) as (keyof typeof none.parts)[]).forEach((k) => { none.parts[k] = false; });
    expect(selectionWarnings(none)).toContain('Nothing is ticked yet.');
  });
});

describe('restoring a chosen-parts backup', () => {
  it('finds transactions whose card is nowhere', () => {
    const only = pickBackup(src, { ...everything(), parts: { accounts: false, txns: true, people: true, statements: false, settings: false } });
    expect(missingParents(only, { accountIds: [], tagIds: [] }).join(' ')).toMatch(/belong to cards/);
    expect(missingParents(only, { accountIds: ['a', 'b', 's'], tagIds: [] })).toEqual([]);
  });
  it('flags people who are missing', () => {
    const b = pickBackup(src, { ...everything(), parts: { accounts: true, txns: true, people: false, statements: false, settings: false } });
    expect(missingParents(b, { accountIds: [], tagIds: [] }).join(' ')).toMatch(/people who are not/);
  });
  it('is quiet for a complete backup', () => {
    expect(missingParents(pickBackup(src, everything()), { accountIds: [], tagIds: [] })).toEqual([]);
  });
  it('reads a file with only some parts, with its scope and settings', () => {
    const sel = everything(); sel.parts.accounts = false; sel.parts.txns = false; sel.parts.statements = false;
    const b = pickBackup(src, sel);
    const text = JSON.stringify({ app: 'neocard', version: 3, scope: scopeOf(sel, src), ...b });
    const p = parseBackup(text);
    expect(p.scope?.parts).toEqual(['people', 'settings']);
    expect(p.tags).toHaveLength(2); expect(p.accounts).toEqual([]); expect(p.settings).toBeTruthy();
    expect(isComplete(p.scope)).toBe(false);
  });
  it('still refuses an old-style file without cards and transactions, and rubbish', () => {
    expect(() => parseBackup(JSON.stringify({ app: 'neocard', tags: [] }))).toThrow(/does not look like/);
    expect(() => parseBackup('not json')).toThrow(/not valid JSON/);
    expect(() => parseBackup(JSON.stringify({ app: 'neocard', version: 3, scope: { parts: [], cards: 'all', from: null } }))).toThrow(/does not look like/);
  });
  it('treats a file with no scope as complete', () => {
    const p = parseBackup(JSON.stringify({ app: 'neocard', version: 2, accounts: [acc('a')], txns: [] }));
    expect(isComplete(p.scope)).toBe(true);
  });
  it('still refuses full card numbers', () => {
    expect(() => parseBackup(JSON.stringify({ accounts: [{ ...acc('a'), cardNumber: '4111111111111111' }], txns: [] }))).toThrow(/full card numbers/);
  });
});
