import type { Account, SortKey } from '../data/types';
import type { CardState } from './cycle';

export type { SortKey };

export const SORT_LABEL: Record<SortKey, string> = {
  due: 'Due date',
  stmt: 'Statement day',
  name: 'Name A–Z',
  manual: 'My order'
};

/** One line under the sort chips that says what each order does. */
export const SORT_HINT: Record<SortKey, string> = {
  stmt: 'Fixed order by the day of the month the statement is made: 2, 3, 10, 12 … It never changes with billed or unbilled.',
  due: 'Cards with a bill to pay first, the closest due date on top.',
  name: 'Alphabetical by bank and card name.',
  manual: 'Your own order. Use the ↑ ↓ buttons on a card to move it.'
};

const nameOf = (a: Account) => `${a.bank} ${a.name}`.trim().toLowerCase();

export function sortCards(list: Account[], states: Map<string, CardState>, key: SortKey): Account[] {
  const by = (cmp: (a: Account, b: Account) => number) => [...list].sort((a, b) => cmp(a, b) || nameOf(a).localeCompare(nameOf(b)));
  const stmt = (a: Account) => states.get(a.id)?.nextStmt ?? '9999-12-31';
  switch (key) {
    case 'manual': return by((a, b) => a.sortOrder - b.sortOrder);
    case 'name': return by(() => 0);
    // the calendar day of the statement (2, 3, 10 …), the same every month; cards on the same day keep your own order
    case 'stmt': return by((a, b) => (a.billingDay || 1) - (b.billingDay || 1) || a.sortOrder - b.sortOrder);
    case 'due':
    default:
      return by((a, b) => {
        const sa = states.get(a.id), sb = states.get(b.id);
        const ua = sa && sa.billedDue > 0.005 ? 0 : 1, ub = sb && sb.billedDue > 0.005 ? 0 : 1;
        if (ua !== ub) return ua - ub;
        if (ua === 0) return (sa!.dueDate ?? '9').localeCompare(sb!.dueDate ?? '9') || stmt(a).localeCompare(stmt(b));
        return stmt(a).localeCompare(stmt(b));
      });
  }
}
