import { parseAmount } from './format';

/**
 * The "earlier balance" of a card (credit: what you already owed before you started tracking it, savings: the starting balance).
 * It feeds straight into the bills, so editing a card must never change it by accident:
 * the Edit card screen only sends a new value when the person really edited that field to a different number.
 */
export function parseOpening(text: string): number {
  const v = parseAmount(text);
  return text.trim().startsWith('-') ? -v : v;
}

const cents = (n: number) => Math.round(n * 100);

/** `value` is only set when the stored balance should really change; otherwise the card keeps what it has. */
export function openingPatch(stored: number | null, text: string, touched: boolean): { openingBalance?: number } {
  if (stored == null) return { openingBalance: parseOpening(text) }; // a new card
  if (!touched) return {};
  const next = parseOpening(text);
  return cents(next) === cents(stored) ? {} : { openingBalance: next };
}
