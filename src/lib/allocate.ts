import { round2, type LedgerGroup } from './cycle';

export type Applies = 'billed' | 'oldest' | string; // or a card id

/** How a payment is spread over the cards. Billed parts of every card first, then what is not billed yet. */
export function allocate(groups: LedgerGroup[], amount: number, how: Applies): { rows: { g: LedgerGroup; take: number }[]; extra: number; general: boolean } {
  if (how === 'oldest') return { rows: [], extra: 0, general: true };
  let left = round2(amount);
  const take = new Map<string, number>();
  const give = (g: LedgerGroup, cap: number) => { const t = Math.min(left, cap); if (t > 0.004) { take.set(g.account.id, round2((take.get(g.account.id) ?? 0) + t)); left = round2(left - t); } };
  if (how === 'billed') {
    for (const g of groups) give(g, g.billedRemaining);
    for (const g of groups) give(g, g.unbilledRemaining);
  } else {
    const g = groups.find((x) => x.account.id === how);
    if (g) give(g, g.remaining);
  }
  return { rows: groups.filter((g) => take.has(g.account.id)).map((g) => ({ g, take: take.get(g.account.id)! })), extra: left, general: false };
}
