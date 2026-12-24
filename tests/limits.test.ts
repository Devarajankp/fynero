import { describe, expect, it } from 'vitest';
import { cardState, limitGroupStates, usageOf, validGroups } from '../src/lib/cycle';
import { relink } from '../src/lib/limits';
import type { Account, LimitGroup, Txn } from '../src/data/types';

const acc = (id: string, over: Partial<Account> = {}): Account => ({
  id, kind: 'credit', bank: 'Axis Bank', name: id, last4: '0001', network: 'visa', holder: 'X', limit: 100000, billingDay: 5, dueDays: 20,
  openingBalance: 0, theme: '#000', pattern: 'normal', helpline: '', archived: false, sortOrder: 0, createdAt: '', ...over
});
let n = 0;
const tx = (accountId: string, date: string, amount: number, type: Txn['type'] = 'expense'): Txn => ({
  id: 't' + ++n, accountId, date, amount, type, category: 'General', description: 'x', tagId: null, tagAmount: null, groupId: null, note: '', createdAt: String(1000 + n)
});

describe('shared limits: numbers', () => {
  const cards = [acc('a'), acc('b'), acc('c', { bank: 'HDFC', limit: 50000 })];
  const txns = [tx('a', '2026-11-10', 30000), tx('b', '2026-11-11', 15000), tx('c', '2026-11-12', 10000)];
  const states = new Map(cards.map((c) => [c.id, cardState(c, txns, '2026-11-20', [])]));
  const groups: LimitGroup[] = [{ id: 'g', name: 'Axis Bank', limit: 100000, cardIds: ['a', 'b'] }];

  it('adds usage across the linked cards against ONE limit', () => {
    const g = limitGroupStates(groups, cards, states);
    expect(g.get('a')).toBe(g.get('b'));
    expect(g.get('a')!.used).toBe(45000);
    expect(g.get('a')!.available).toBe(55000);
    expect(g.get('a')!.utilization).toBeCloseTo(0.45);
    expect(g.has('c')).toBe(false);
  });
  it('usageOf: linked card uses the group, a lone card its own limit', () => {
    const g = limitGroupStates(groups, cards, states);
    expect(usageOf(cards[0], states.get('a')!, g.get('a')).used).toBe(45000);
    const own = usageOf(cards[2], states.get('c')!, g.get('c'));
    expect(own).toMatchObject({ limit: 50000, used: 10000, available: 40000, shared: null });
  });
  it('a card in credit never lowers the others', () => {
    const t2 = [...txns, tx('b', '2026-11-13', 20000, 'payment')]; // b is now −5,000
    const st = new Map(cards.map((c) => [c.id, cardState(c, t2, '2026-11-20', [])]));
    expect(limitGroupStates(groups, cards, st).get('a')!.used).toBe(30000);
  });
  it('drops groups that no longer have two live cards', () => {
    expect(validGroups(groups, [cards[0], { ...cards[1], archived: true }])).toEqual([]);
    expect(validGroups(groups, [cards[0]])).toEqual([]);
    expect(validGroups(undefined, cards)).toEqual([]);
  });
  it('a card is only in one group (first wins)', () => {
    const two: LimitGroup[] = [{ id: 'g1', name: 'x', limit: 1, cardIds: ['a', 'b'] }, { id: 'g2', name: 'y', limit: 1, cardIds: ['b', 'c'] }];
    const v = validGroups(two, cards);
    expect(v.map((g) => g.cardIds)).toEqual([['a', 'b']]); // g2 would be left with only c → dropped
  });
});

describe('shared limits: linking', () => {
  const opt = (w: string[] | null, limit = 100000) => ({ with: w, limit, name: 'Axis', newId: 'new' });
  it('links two cards', () => {
    expect(relink([], 'a', opt(['b']))).toEqual([{ id: 'new', name: 'Axis', limit: 100000, cardIds: ['a', 'b'] }]);
  });
  it('adds a third card to the same group, keeping its id', () => {
    const g: LimitGroup[] = [{ id: 'g', name: 'Axis', limit: 1, cardIds: ['a', 'b'] }];
    const r = relink(g, 'a', opt(['b', 'c'], 5));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id: 'g', limit: 5, cardIds: ['a', 'b', 'c'] });
  });
  it('moves a card out of its old group; the old group disappears if only one is left', () => {
    const g: LimitGroup[] = [{ id: 'g', name: 'Old', limit: 1, cardIds: ['b', 'c'] }];
    const r = relink(g, 'a', opt(['b']));
    expect(r).toEqual([{ id: 'new', name: 'Axis', limit: 100000, cardIds: ['a', 'b'] }]);
  });
  it('unlinking one card of three keeps the other two together', () => {
    const g: LimitGroup[] = [{ id: 'g', name: 'Axis', limit: 1, cardIds: ['a', 'b', 'c'] }];
    expect(relink(g, 'a', opt(null))).toEqual([{ id: 'g', name: 'Axis', limit: 1, cardIds: ['b', 'c'] }]);
  });
  it('unlinking one card of two removes the group', () => {
    expect(relink([{ id: 'g', name: 'Axis', limit: 1, cardIds: ['a', 'b'] }], 'a', opt(null))).toEqual([]);
  });
  it('choosing nobody leaves the card alone', () => {
    expect(relink([], 'a', opt([]))).toEqual([]);
  });
});
