const cache = new Map<string, Intl.NumberFormat>();

function nf(currency: string, dec: number) {
  const k = currency + dec;
  let f = cache.get(k);
  if (!f) {
    f = new Intl.NumberFormat('en-IN', { style: 'currency', currency, minimumFractionDigits: dec, maximumFractionDigits: dec });
    cache.set(k, f);
  }
  return f;
}

export interface MoneyOpts {
  currency?: string;
  sign?: boolean; // force + / − prefix
  decimals?: 'auto' | 0 | 2;
}

let defaultCurrency = 'INR';
export const setDefaultCurrency = (c: string) => { defaultCurrency = c || 'INR'; };

export function currencySymbol(currency = defaultCurrency): string {
  return (nf(currency, 0).formatToParts(0).find((p) => p.type === 'currency')?.value) ?? currency;
}

export function fmtMoney(n: number, o: MoneyOpts = {}): string {
  const currency = o.currency ?? defaultCurrency;
  const abs = Math.abs(n);
  const sym = currencySymbol(currency);
  // always the full amount (₹2,66,451.50): short forms like "2.66L" hid digits
  const dec = o.decimals === 0 ? 0 : o.decimals === 2 ? 2 : Math.abs(abs - Math.round(abs)) < 0.005 ? 0 : 2;
  const body = nf(currency, dec).format(abs);
  const neg = n < -0.004;
  return (neg ? '−' : o.sign && n > 0.004 ? '+' : '') + body;
}

export const fmtPct = (x: number, d = 0) => `${(x * 100).toFixed(d)}%`;

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
}

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 3) | 8).toString(16);
      });

/** Parse "1,23,456.50" style input into a number. */
export function parseAmount(s: string): number {
  const n = parseFloat(String(s).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

/** Live-format an amount input with Indian digit grouping while typing. */
export function groupInput(s: string): string {
  const clean = s.replace(/[^0-9.]/g, '');
  const [int, ...rest] = clean.split('.');
  const dec = rest.join('').slice(0, 2);
  const grouped = new Intl.NumberFormat('en-IN').format(Number(int || '0'));
  const shownInt = int === '' ? '' : grouped;
  return clean.includes('.') ? `${shownInt || '0'}.${dec}` : shownInt;
}
