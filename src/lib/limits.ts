import type { LimitGroup } from '../data/types';

/**
 * Link / unlink one card in the list of shared limits.
 *  - `with` = the OTHER cards that share the limit with `cardId` (null or empty = this card has its own limit).
 *  - A card is in at most one group, so cards named in `with` leave any group they were in.
 *  - A group left with fewer than two cards disappears.
 */
export function relink(groups: LimitGroup[] | undefined, cardId: string, o: { with: string[] | null; limit: number; name: string; newId: string }): LimitGroup[] {
  const mine = (groups ?? []).find((g) => g.cardIds.includes(cardId));
  const members = o.with && o.with.length ? [cardId, ...o.with.filter((id) => id !== cardId)] : [];
  const moving = new Set(members);
  const next: LimitGroup[] = (groups ?? [])
    .filter((g) => g.id !== mine?.id)
    .map((g) => ({ ...g, cardIds: g.cardIds.filter((id) => !moving.has(id)) }));
  if (members.length >= 2) next.push({ id: mine?.id ?? o.newId, name: o.name.trim() || 'Shared limit', limit: o.limit, cardIds: members });
  else if (mine) {
    // unlinked: the group keeps its other cards (if that is still two or more)
    const rest = mine.cardIds.filter((id) => id !== cardId);
    if (rest.length >= 2) next.push({ ...mine, cardIds: rest });
  }
  return next.filter((g) => g.cardIds.length >= 2);
}
