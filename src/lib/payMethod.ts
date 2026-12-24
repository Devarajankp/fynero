import type { PayMethod, Settlement } from '../data/types';

/**
 * How a payment was made. New payments carry a `method`; older ones only have words in the note
 * ("Cash", "Received at bank", "Bank ₹500 + cash ₹300"), which are recognised here.
 */
export function methodOf(s: Pick<Settlement, 'method' | 'note'>): PayMethod | null {
  if (s.method) return s.method;
  const n = (s.note ?? '').trim();
  if (/^bank\b.*\+\s*cash/i.test(n)) return 'split';
  if (/^received at bank/i.test(n)) return 'bank';
  if (/^cash\b/i.test(n)) return 'cash';
  return null;
}

export const METHOD_LABEL: Record<PayMethod, string> = { cash: 'Cash', bank: 'Bank', split: 'Bank + cash' };
export const methodLabel = (m: PayMethod | null | undefined) => (m ? METHOD_LABEL[m] : '');

/** Does a payment made this way count as "cash" or "bank" for a filter? A split payment is both. */
export const methodMatches = (m: PayMethod | null | undefined, want: 'any' | 'cash' | 'bank'): boolean =>
  want === 'any' || (!!m && (m === want || m === 'split'));
