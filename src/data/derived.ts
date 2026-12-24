import { useMemo } from 'react';
import { useStore } from './store';
import { cardState, limitGroupStates, personLedger, savingsState, type CardState, type GroupState, type PersonLedger, type SavingsState } from '../lib/cycle';

/** Everything calculated from accounts + transactions, memoised in one place. */
export function useDerived() {
  const accounts = useStore((s) => s.accounts);
  const txns = useStore((s) => s.txns);
  const tags = useStore((s) => s.tags);
  const settlements = useStore((s) => s.settlements);
  const statements = useStore((s) => s.statements);
  const today = useStore((s) => s.today);
  const limitGroups = useStore((s) => s.settings.limitGroups);
  return useMemo(() => {
    const accMap = new Map(accounts.map((a) => [a.id, a]));
    const tagMap = new Map(tags.map((t) => [t.id, t]));
    const states = new Map<string, CardState>();
    const savings = new Map<string, SavingsState>();
    for (const a of accounts) {
      if (a.archived) continue;
      if (a.kind === 'credit') states.set(a.id, cardState(a, txns, today, statements));
      else savings.set(a.id, savingsState(a, txns, today));
    }
    const ledgers: PersonLedger[] = tags.filter((t) => !t.archived).map((t) => personLedger(t, txns, settlements, accMap, today, statements));
    const groups: Map<string, GroupState> = limitGroupStates(limitGroups, accounts, states);
    return { accMap, tagMap, states, savings, ledgers, groups };
  }, [accounts, txns, tags, settlements, statements, today, limitGroups]);
}
