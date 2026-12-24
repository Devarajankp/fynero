import type { Network, Pattern } from '../data/types';

/**
 * Colour presets for Indian banks and popular cards.
 *
 * Why not download the real card picture? Banks don't publish card art through any free, legal
 * interface, and pictures of cards are copyrighted designs. So Fynero recognises the bank
 * (and the card name when it knows it) and paints the card in that brand's colours instead.
 * Everything stays editable in the card form.
 */
export interface ThemePreset { hex: string; pattern: Pattern; network?: Network }

interface Row { match: RegExp; preset: ThemePreset; label: string }

// most specific first: a variant ("amazon pay") wins over its bank ("icici")
const VARIANTS: Row[] = [
  { match: /amazon/i, label: 'Amazon Pay', preset: { hex: '#2a2a36', pattern: 'grid' } },
  { match: /scapia/i, label: 'Scapia', preset: { hex: '#ff600a', pattern: 'diamond', network: 'visa' } },
  { match: /jupiter|edge/i, label: 'Jupiter Edge', preset: { hex: '#6d4aff', pattern: 'waves' } },
  { match: /magnus|reserve|burgundy|vistara|atlas/i, label: 'Premium', preset: { hex: '#5b1a2e', pattern: 'diamond' } },
  { match: /my\s*zone|myzone/i, label: 'Axis My Zone', preset: { hex: '#8a2b8f', pattern: 'dots' } },
  { match: /cash\s*back|cashback/i, label: 'Cashback', preset: { hex: '#1b4fa8', pattern: 'waves', network: 'visa' } },
  { match: /millennia|millenia/i, label: 'Millennia', preset: { hex: '#8e1f33', pattern: 'hex' } },
  { match: /flipkart/i, label: 'Flipkart', preset: { hex: '#2874f0', pattern: 'dots' } },
  { match: /swiggy/i, label: 'Swiggy', preset: { hex: '#fc8019', pattern: 'dots' } },
  { match: /one\s*card|onecard/i, label: 'OneCard', preset: { hex: '#1a1a1a', pattern: 'normal' } },
  { match: /regalia|infinia|diners\s*black/i, label: 'Premium', preset: { hex: '#1f2937', pattern: 'diamond' } },
  { match: /bajaj/i, label: 'Bajaj Finserv', preset: { hex: '#0a64b4', pattern: 'hex' } },
  { match: /tata\s*neu|neu/i, label: 'Tata Neu', preset: { hex: '#5b21b6', pattern: 'dots' } }
];

const BANKS: Row[] = [
  { match: /hdfc/i, label: 'HDFC Bank', preset: { hex: '#0e4a8e', pattern: 'grid' } },
  { match: /icici/i, label: 'ICICI Bank', preset: { hex: '#c2461b', pattern: 'normal' } },
  { match: /\bsbi\b|state bank/i, label: 'SBI Card', preset: { hex: '#1d8cf8', pattern: 'waves' } },
  { match: /axis/i, label: 'Axis Bank', preset: { hex: '#97144d', pattern: 'diamond' } },
  { match: /federal|\bfed\b/i, label: 'Federal Bank', preset: { hex: '#0b5fa5', pattern: 'diamond' } },
  { match: /\brbl\b/i, label: 'RBL Bank', preset: { hex: '#1c3f94', pattern: 'hex' } },
  { match: /\bcsb\b|catholic/i, label: 'CSB Bank', preset: { hex: '#5b3cc4', pattern: 'waves' } },
  { match: /\bbob\b|baroda/i, label: 'Bank of Baroda', preset: { hex: '#f26a21', pattern: 'normal' } },
  { match: /idfc/i, label: 'IDFC FIRST', preset: { hex: '#9c1c2e', pattern: 'hex' } },
  { match: /kotak/i, label: 'Kotak', preset: { hex: '#d71920', pattern: 'normal' } },
  { match: /yes\s*bank/i, label: 'YES Bank', preset: { hex: '#1e5aa8', pattern: 'grid' } },
  { match: /indusind/i, label: 'IndusInd', preset: { hex: '#8b1d2c', pattern: 'diamond' } },
  { match: /\bau\b|au small/i, label: 'AU Small Finance', preset: { hex: '#f06d1f', pattern: 'dots' } },
  { match: /\bpnb\b|punjab national/i, label: 'PNB', preset: { hex: '#a31f34', pattern: 'normal' } },
  { match: /canara/i, label: 'Canara Bank', preset: { hex: '#1c75bc', pattern: 'grid' } },
  { match: /union bank/i, label: 'Union Bank', preset: { hex: '#d4282e', pattern: 'normal' } },
  { match: /idbi/i, label: 'IDBI', preset: { hex: '#00734a', pattern: 'hex' } },
  { match: /hsbc/i, label: 'HSBC', preset: { hex: '#c8101e', pattern: 'normal' } },
  { match: /standard chartered|\bsc\b/i, label: 'Standard Chartered', preset: { hex: '#0072aa', pattern: 'waves' } },
  { match: /citi/i, label: 'Citi', preset: { hex: '#056dae', pattern: 'waves' } },
  { match: /american express|amex/i, label: 'American Express', preset: { hex: '#2e77bb', pattern: 'grid', network: 'amex' } },
  { match: /bajaj/i, label: 'Bajaj Finserv', preset: { hex: '#0a64b4', pattern: 'hex' } }
];

export interface ThemeSuggestion extends ThemePreset { label: string; confident: boolean }

/** Best guess for a card from its bank and card name; null when nothing is recognised. */
export function suggestTheme(bank: string, name = ''): ThemeSuggestion | null {
  const text = `${bank} ${name}`;
  const bankHit = BANKS.find((b) => b.match.test(bank));
  const varHit = VARIANTS.find((v) => v.match.test(text));
  if (varHit && bankHit) return { ...bankHit.preset, ...varHit.preset, label: `${bankHit.label} · ${varHit.label}`, confident: true };
  if (varHit) return { ...varHit.preset, label: varHit.label, confident: true };
  if (bankHit) return { ...bankHit.preset, label: bankHit.label, confident: true };
  return null;
}
