import type { Network, Pattern } from '../data/types';

export const CARD_COLORS: { name: string; hex: string }[] = [
  { name: 'Aurora', hex: '#7c5cff' },
  { name: 'Ocean', hex: '#1d8cf8' },
  { name: 'Lagoon', hex: '#06b6d4' },
  { name: 'Emerald', hex: '#10b981' },
  { name: 'Sunset', hex: '#ff600a' },
  { name: 'Ruby', hex: '#d1264b' },
  { name: 'Rose', hex: '#ec4899' },
  { name: 'Gold', hex: '#e0a21b' },
  { name: 'Indigo', hex: '#4f46e5' },
  { name: 'Teal', hex: '#0f766e' },
  { name: 'Mocha', hex: '#92400e' },
  { name: 'Graphite', hex: '#4f4f4f' },
  { name: 'Midnight', hex: '#1e293b' },
  { name: 'Platinum', hex: '#94a3b8' }
];

export const PATTERNS: Pattern[] = [
  'normal', 'rings', 'aurora', 'sheen', 'flow', 'topo', 'orbit', 'stars', 'lowpoly', 'sunburst',
  'diamond', 'hex', 'waves', 'grid', 'dots', 'stripes', 'chevron', 'scales', 'bubbles', 'plus', 'carbon', 'triangles', 'zigzag'
];
export const NETWORKS: Network[] = ['visa', 'mastercard', 'rupay', 'amex', 'diners', 'other'];

export function normalizeNetwork(s: string): Network {
  const x = (s || '').toLowerCase();
  if (x.includes('visa')) return 'visa';
  if (x.includes('master')) return 'mastercard';
  if (x.includes('rupay')) return 'rupay';
  if (x.includes('amex') || x.includes('american')) return 'amex';
  if (x.includes('diner')) return 'diners';
  return 'other';
}

type RGB = [number, number, number];
function hexToRgb(hex: string): RGB {
  let h = hex.trim().replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) h = '7c5cff';
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s * 100, l * 100];
}
const hsl = (h: number, s: number, l: number) =>
  `hsl(${((h % 360) + 360) % 360} ${Math.max(0, Math.min(100, s))}% ${Math.max(0, Math.min(100, l))}%)`;

export function cardGradient(hex: string): string {
  const [h, s, l] = rgbToHsl(hexToRgb(hex));
  const base = Math.min(Math.max(l, 28), 58);
  return `linear-gradient(135deg, ${hsl(h - 10, s + 6, base + 16)} 0%, ${hsl(h, s, base)} 48%, ${hsl(h + 14, s + 4, base - 20)} 100%)`;
}

/** Soft glow colour used under a card. */
export function cardGlow(hex: string, a = 0.45): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

export function isValidHex(s: string) {
  return /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(s.trim());
}
export const normHex = (s: string) => (s.trim().startsWith('#') ? s.trim() : '#' + s.trim());

export function bankInitial(bank: string): string {
  return (bank.trim()[0] || 'B').toUpperCase();
}
