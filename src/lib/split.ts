import type { Tag, Txn } from '../data/types';
import { isTaggedTo, sharesOf } from './shares';

export interface PersonShare { id: string; name: string; color: string; amount: number; count: number }

/** Who is on a set of spends and for how much. People first (biggest first), then "Self" (what is left of every spend). */
export function splitByPerson(rows: Txn[], tags: Map<string, Pick<Tag, 'name' | 'color'>>): { people: PersonShare[]; self: number; total: number; count: number } {
  const by = new Map<string, { amount: number; count: number }>();
  let self = 0, total = 0, count = 0;
  for (const t of rows) {
    if (t.type !== 'expense') continue;
    count++; total += t.amount;
    let given = 0;
    for (const x of sharesOf(t)) {
      const cur = by.get(x.tagId) ?? { amount: 0, count: 0 };
      by.set(x.tagId, { amount: cur.amount + x.amount, count: cur.count + 1 });
      given += x.amount;
    }
    self += Math.max(0, t.amount - given);
  }
  const people = [...by].map(([id, v]) => ({ id, name: tags.get(id)?.name ?? 'Someone', color: tags.get(id)?.color ?? 'var(--muted)', amount: Math.round(v.amount * 100) / 100, count: v.count })).sort((a, b) => b.amount - a.amount);
  return { people, self: Math.round(self * 100) / 100, total: Math.round(total * 100) / 100, count };
}

export const spendsOf = (rows: Txn[], personId: string) => rows.filter((t) => t.type === 'expense' && isTaggedTo(t, personId));
