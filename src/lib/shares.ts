// Several people on one spend. The first person stays in tagId / tagAmount (so older data and older databases keep working),
// everyone after them lives in extraTags with an explicit amount. With two or more people every amount is explicit.
import type { Tag, Txn } from '../data/types';

export interface Share { tagId: string; amount: number }
type Tagged = Pick<Txn, 'amount' | 'tagId' | 'tagAmount' | 'extraTags'>;

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Who owes what on this spend, first person first. Nothing is ever counted twice or beyond the amount spent. */
export function sharesOf(t: Tagged): Share[] {
  if (!t.tagId) return [];
  const seen = new Set<string>([t.tagId]);
  const more: Share[] = [];
  for (const e of t.extraTags ?? []) {
    if (!e || !e.tagId || seen.has(e.tagId) || !(e.amount > 0)) continue;
    seen.add(e.tagId);
    more.push({ tagId: e.tagId, amount: e.amount });
  }
  const rest = more.reduce((s, e) => s + e.amount, 0);
  const first = t.tagAmount != null ? Math.min(t.tagAmount, t.amount) : more.length ? Math.max(0, t.amount - rest) : t.amount;
  const out: Share[] = [{ tagId: t.tagId, amount: round2(first) }];
  let left = t.amount - first;
  for (const e of more) {
    const a = Math.max(0, Math.min(e.amount, left));
    left -= a;
    if (a > 0) out.push({ tagId: e.tagId, amount: round2(a) });
  }
  return out;
}

/** What one person owes on this spend (0 when they are not on it). */
export const owedBy = (t: Tagged, personId: string): number => round2(sharesOf(t).filter((s) => s.tagId === personId).reduce((a, s) => a + s.amount, 0));

/** What everyone else owes together on this spend. */
export const owedTotal = (t: Tagged): number => round2(sharesOf(t).reduce((a, s) => a + s.amount, 0));

export const isTaggedTo = (t: Tagged, personId: string): boolean => sharesOf(t).some((s) => s.tagId === personId);
export const personCount = (t: Tagged): number => sharesOf(t).length;

/** "Anu, Ravi" for a table cell, using a name lookup. Empty when nobody is tagged. */
export const forLabel = (t: Tagged, names: Map<string, string>): string => sharesOf(t).map((s) => names.get(s.tagId) ?? '').filter(Boolean).join(', ');

/** "Anu", "Anu and Ravi", "Anu, Ravi and Meera" */
export function joinNames(names: string[]): string {
  const n = names.filter(Boolean);
  return n.length <= 1 ? n[0] ?? '' : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}
export function namesOf(t: Tagged, tags: Map<string, Tag> | Tag[]): string[] {
  const get = (id: string) => (Array.isArray(tags) ? tags.find((x) => x.id === id) : tags.get(id));
  return sharesOf(t).map((s) => get(s.tagId)?.name ?? '').filter(Boolean);
}

/** Split an amount between people in whole paise. With "include me" there is one more equal part that stays with you. */
export function equalSplit(amount: number, people: number, includeMe: boolean): number[] {
  if (people <= 0) return [];
  const parts = people + (includeMe ? 1 : 0);
  const cents = Math.round(amount * 100);
  const base = Math.floor(cents / parts);
  const extra = cents - base * parts; // leftover paise go to the first parts, so nothing is lost
  return Array.from({ length: people }, (_, i) => (base + (i < extra ? 1 : 0)) / 100);
}

/** The tag fields to save for a list of people and what each of them owes. One person keeps the old meaning: no amount = the whole spend. */
export function tagFieldsFor(rows: { id: string; share: number }[], total: number): Pick<Txn, 'tagId' | 'tagAmount' | 'extraTags'> {
  const seen = new Set<string>();
  const list = rows.filter((r) => r.id && !seen.has(r.id) && seen.add(r.id));
  if (!list.length) return { tagId: null, tagAmount: null, extraTags: null };
  if (list.length === 1) {
    const s = list[0].share;
    return { tagId: list[0].id, tagAmount: s > 0 && s < total ? round2(s) : null, extraTags: null };
  }
  return {
    tagId: list[0].id,
    tagAmount: round2(list[0].share),
    extraTags: list.slice(1).map((r) => ({ tagId: r.id, amount: round2(r.share) }))
  };
}

/** The same spend with one person taken off it (when that person is deleted). The next person becomes the first. */
export function withoutPerson(t: Txn, personId: string): Txn {
  if (!isTaggedTo(t, personId)) return t;
  const rest = sharesOf(t).filter((s) => s.tagId !== personId);
  if (!rest.length) return { ...t, tagId: null, tagAmount: null, extraTags: null };
  const f = tagFieldsFor(rest.map((s) => ({ id: s.tagId, share: s.amount })), t.amount);
  return { ...t, ...f };
}
