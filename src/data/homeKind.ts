import { useStore } from './store';
import { useUI, type HomeKind } from './ui';

/** Credit cards or savings accounts: what Home shows. Falls back to the side that has accounts. */
export function useHomeKind(): { kind: HomeKind; set: (k: HomeKind) => void; credit: number; savings: number; enabled: boolean } {
  const accounts = useStore((s) => s.accounts);
  const enabled = useStore((s) => s.settings.features.savings);
  const wanted = useUI((s) => s.homeKind);
  const set = useUI((s) => s.setHomeKind);
  const live = accounts.filter((a) => !a.archived);
  const credit = live.filter((a) => a.kind === 'credit').length;
  const savings = enabled ? live.filter((a) => a.kind === 'savings').length : 0;
  const kind: HomeKind = !enabled ? 'credit' : wanted === 'savings' ? 'savings' : credit === 0 && savings > 0 ? 'savings' : 'credit';
  return { kind, set, credit, savings, enabled };
}
