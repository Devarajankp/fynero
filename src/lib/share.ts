// Premium share images (canvas → PNG): one transaction, or what a person still owes you.
// Pure browser code. Same look as the app (Arc 2): a coloured header band in the card's or person's colour, white sheet, Instrument Sans.
// Fonts come from the app ('Instrument Sans' + 'Noto Sans' for the rupee sign).
import type { Account, Settlement, Tag, Txn } from '../data/types';
import type { LedgerGroup, PersonLedger } from './cycle';
import { ALL_VIEW, OPEN_VIEW, describeView, filterGroups, isPendingView, summarize, type PersonView } from './personView';
import { methodLabel } from './payMethod';
import { currencySymbol, fmtMoney } from './format';
import { daysLabel, diffDays, fmtDate, weekday } from './dates';
import { arcRgb } from './arcTheme';
import { accentOf } from './cardLooks';
import { useStore } from '../data/store';
import { NATIVE, nativeSave } from './native';

export interface TxnShare {
  txn: Txn; account: Account; tag?: Tag;
  /** everyone the spend was for, when it is more than one person */
  people?: { tag: Tag; amount: number }[];
  statement?: { stmtDate: string; dueDate: string; kind: 'billed' | 'paid' } | null; // which statement it is on / paid towards
  today: string; owner?: string; // owner = display name shown as "Shared by …"
}

export interface PersonShare {
  tag: Tag; ledger: PersonLedger; groups: LedgerGroup[]; settlements: Settlement[]; today: string; owner?: string;
  /** Default true: only what is still pending. Paid-off spends, paid-off accounts and the paid-back totals are left out. */
  pendingOnly?: boolean;
  /** Which part of the ledger to show (status, one card, how it was paid). Wins over `pendingOnly`. */
  view?: PersonView;
}

/** The view a share describes: an explicit one, else pending-only (the default) or everything. */
export const shareView = (d: Pick<PersonShare, 'view' | 'pendingOnly'>): PersonView => d.view ?? (d.pendingOnly === false ? ALL_VIEW : OPEN_VIEW);

// ---------- look ----------
interface Pal {
  bg: string; sheet: string; sheet2: string; hair: string; ink: string; ink2: string; muted: string;
  brass: string; brassText: string; good: string; warn: string; serious: string; bad: string; info: string;
}
const LIGHT: Pal = { bg: '#EEF1F8', sheet: '#FFFFFF', sheet2: '#F5F7FC', hair: '#E3E7F3', ink: '#0F1633', ink2: '#394266', muted: '#68729A', brass: '#2037D6', brassText: '#2037D6', good: '#128C5C', warn: '#B0620A', serious: '#C2410C', bad: '#D02642', info: '#2F4BF2' };
const DARK: Pal = { bg: '#090C18', sheet: '#11152A', sheet2: '#171C35', hair: '#232A47', ink: '#EEF1FF', ink2: '#B9C0DD', muted: '#8890B2', brass: '#8FA3FF', brassText: '#A3B2FF', good: '#3FCB8E', warn: '#F2B544', serious: '#FF8A4C', bad: '#FF6B80', info: '#8FA3FF' };

const SANS = '"Instrument Sans", "Noto Sans", system-ui, -apple-system, "Segoe UI", sans-serif';
const SERIF = SANS; // amounts used to be serif; Arc 2 sets them in the same bold sans

const W = 1080; // canvas width
const OUT = 56; // margin around the sheet
const PAD = 64; // padding inside the sheet
const IX = OUT + PAD; // inner left edge (120)
const IW = W - 2 * IX; // inner width (840)
const IR = IX + IW; // inner right edge (960)

type Ctx = CanvasRenderingContext2D;

// ---------- small canvas helpers ----------
const font = (c: Ctx, weight: number | string, size: number, fam = SANS, italic = false) => { c.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${fam}`; };
const spacing = (c: Ctx, px: number) => { (c as unknown as { letterSpacing: string }).letterSpacing = `${px}px`; };

function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + k, y);
  c.arcTo(x + w, y, x + w, y + h, k);
  c.arcTo(x + w, y + h, x, y + h, k);
  c.arcTo(x, y + h, x, y, k);
  c.arcTo(x, y, x + w, y, k);
  c.closePath();
}

function rgba(hex: string, a: number) {
  const h = hex.replace('#', '');
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
}

/** Cut the text so it fits `maxW`, adding "…". Assumes the font is already set. */
function ell(c: Ctx, text: string, maxW: number): string {
  if (c.measureText(text).width <= maxW) return text;
  let lo = 0, hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (c.measureText(text.slice(0, mid).trimEnd() + '…').width <= maxW) lo = mid; else hi = mid - 1;
  }
  return text.slice(0, lo).trimEnd() + '…';
}

/** Word-wrap into at most `maxLines` lines; the last line gets an ellipsis if there is more. */
function wrap(c: Ctx, text: string, maxW: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let cur = '';
  for (let i = 0; i < words.length; i++) {
    const t = cur ? cur + ' ' + words[i] : words[i];
    if (c.measureText(t).width <= maxW || !cur) { cur = t; continue; }
    lines.push(cur);
    cur = words[i];
    if (lines.length === maxLines - 1) { cur = words.slice(i).join(' '); break; }
  }
  if (cur) lines.push(cur);
  const out = lines.slice(0, maxLines);
  const last = out.length - 1;
  if (last >= 0) out[last] = ell(c, out[last], maxW);
  return out.length ? out : [''];
}

/** Largest font size (≤ start) at which the text fits in maxW. Leaves the font set. */
function fit(c: Ctx, text: string, maxW: number, start: number, min: number, weight: number | string, fam = SANS): number {
  let s = start;
  for (; s > min; s -= 2) { font(c, weight, s, fam); if (c.measureText(text).width <= maxW) return s; }
  font(c, weight, min, fam);
  return min;
}

const money = (n: number, dec: 0 | 2 | 'auto' = 'auto') => fmtMoney(n, { decimals: dec });

// ---------- card art ----------
type RGB = [number, number, number];
function hexToRgb(hex: string): RGB {
  let h = hex.trim().replace('#', '');
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) h = '4f4f4f';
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

/** The same three colours the app's cardGradient() uses (light → base → deep). */
export function cardStops(hex: string): [string, string, string] {
  const [h, s, l] = rgbToHsl(hexToRgb(hex));
  const base = Math.min(Math.max(l, 28), 58);
  return [hsl(h - 10, s + 6, base + 16), hsl(h, s, base), hsl(h + 14, s + 4, base - 20)];
}

function cardFill(c: Ctx, hex: string, x: number, y: number, w: number, h: number): CanvasGradient {
  // CSS "135deg" gradient line for a w×h box
  const L = 0.7071 * (w + h);
  const cx = x + w / 2, cy = y + h / 2, d = 0.7071;
  const g = c.createLinearGradient(cx - d * L / 2, cy - d * L / 2, cx + d * L / 2, cy + d * L / 2);
  const [a, b, z] = cardStops(hex);
  g.addColorStop(0, a); g.addColorStop(0.48, b); g.addColorStop(1, z);
  return g;
}

function cardSwatch(c: Ctx, hex: string, x: number, y: number, w: number, h: number, r: number) {
  c.save();
  rr(c, x, y, w, h, r);
  c.fillStyle = cardFill(c, hex, x, y, w, h);
  c.fill();
  c.clip();
  // soft light from the top-left, like a matte metal card
  const hi = c.createLinearGradient(x, y, x + w * 0.7, y + h * 0.9);
  hi.addColorStop(0, 'rgba(255,255,255,.20)'); hi.addColorStop(0.5, 'rgba(255,255,255,.04)'); hi.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = hi;
  c.fillRect(x, y, w, h);
  c.restore();
  rr(c, x + 0.75, y + 0.75, w - 1.5, h - 1.5, r);
  c.strokeStyle = 'rgba(255,255,255,.24)';
  c.lineWidth = 1.5;
  c.stroke();
}

function chip(c: Ctx, x: number, y: number, w: number, h: number) {
  rr(c, x, y, w, h, 8);
  const g = c.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#F3DFA2'); g.addColorStop(0.55, '#D2AC5A'); g.addColorStop(1, '#A47E38');
  c.fillStyle = g; c.fill();
  c.strokeStyle = 'rgba(0,0,0,.28)'; c.lineWidth = 1.2; c.stroke();
  c.beginPath();
  c.moveTo(x, y + h * 0.36); c.lineTo(x + w * 0.34, y + h * 0.36); c.moveTo(x, y + h * 0.66); c.lineTo(x + w * 0.34, y + h * 0.66);
  c.moveTo(x + w, y + h * 0.36); c.lineTo(x + w * 0.66, y + h * 0.36); c.moveTo(x + w, y + h * 0.66); c.lineTo(x + w * 0.66, y + h * 0.66);
  c.moveTo(x + w * 0.34, y); c.lineTo(x + w * 0.34, y + h); c.moveTo(x + w * 0.66, y); c.lineTo(x + w * 0.66, y + h);
  c.strokeStyle = 'rgba(0,0,0,.26)'; c.lineWidth = 1.2; c.stroke();
}

function networkMark(c: Ctx, n: Account['network'], right: number, base: number) {
  c.save();
  c.fillStyle = '#FFFFFF';
  c.textAlign = 'right';
  if (n === 'mastercard') {
    const r = 22;
    c.globalAlpha = 0.95;
    c.fillStyle = '#EB001B'; c.beginPath(); c.arc(right - r * 1.7, base - r * 0.7, r, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#F79E1B'; c.globalCompositeOperation = 'hard-light'; c.beginPath(); c.arc(right - r * 0.7, base - r * 0.7, r, 0, Math.PI * 2); c.fill();
  } else {
    const t = ({ visa: 'VISA', rupay: 'RuPay', amex: 'AMEX', diners: 'Diners' } as Record<string, string>)[n];
    if (t) { font(c, 700, 40, SANS); spacing(c, -0.5); c.fillText(t, right, base); }
  }
  c.restore();
}

function cardArt(c: Ctx, a: Account, x: number, y: number, w: number, h: number) {
  cardSwatch(c, accentOf(a, useStore.getState().settings), x, y, w, h, 30);
  c.save();
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#FFFFFF';
  font(c, 600, 40, SERIF);
  c.fillText(ell(c, a.bank, w * 0.6), x + 38, y + 66);
  font(c, 500, 21);
  c.fillStyle = 'rgba(255,255,255,.80)';
  c.fillText(ell(c, a.kind === 'savings' ? `${a.name || 'Savings'} account` : a.name || 'Credit card', w * 0.55), x + 38, y + 97);
  chip(c, x + 38, y + 112, 58, 42);
  c.fillStyle = '#FFFFFF';
  font(c, 600, 27);
  spacing(c, 3);
  c.fillText(`${a.kind === 'savings' ? 'A/C ' : ''}•••• •••• •••• ${a.last4}`.replace('A/C •••• •••• ••••', 'A/C ••••'), x + 38 + 78, y + 148);
  spacing(c, 0);
  if (a.kind === 'credit') networkMark(c, a.network, x + w - 38, y + 66);
  if (a.holder) {
    font(c, 600, 18);
    spacing(c, 1.6);
    c.fillStyle = 'rgba(255,255,255,.82)';
    c.textAlign = 'right';
    c.fillText(ell(c, a.holder.toUpperCase(), w * 0.4), x + w - 38, y + h - 26);
  }
  c.restore();
}

// ---------- shared frame ----------
let fontsReady: Promise<unknown> | null = null;
function loadFonts() {
  if (!fontsReady) {
    const ds = typeof document !== 'undefined' ? document.fonts : undefined;
    fontsReady = ds
      ? Promise.all([
        ds.load('400 24px "Instrument Sans"'), ds.load('500 24px "Instrument Sans"'), ds.load('600 24px "Instrument Sans"'), ds.load('700 24px "Instrument Sans"'),
        ds.load('500 24px "Noto Sans"', '\u20B9'), ds.load('600 24px "Noto Sans"', '\u20B9') // the rupee sign
      ]).catch(() => undefined)
      : Promise.resolve();
  }
  return fontsReady;
}

function frame(c: Ctx, p: Pal, dark: boolean, H: number) {
  c.fillStyle = p.bg;
  c.fillRect(0, 0, W, H);
  c.save();
  if (!dark) { c.shadowColor = 'rgba(13,17,23,.10)'; c.shadowBlur = 44; c.shadowOffsetY = 14; }
  rr(c, OUT, OUT, W - 2 * OUT, H - 2 * OUT, 40);
  c.fillStyle = p.sheet;
  c.fill();
  c.restore();
  rr(c, OUT + 0.5, OUT + 0.5, W - 2 * OUT - 1, H - 2 * OUT - 1, 40);
  c.strokeStyle = p.hair; c.lineWidth = 1.5; c.stroke();
}

/** Colour of the header band for the image being drawn: the card's colour, or the person's. */
let ACC_HEX: string | undefined;
const css = (c: RGB, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const darker = (c: RGB, k: number): RGB => [Math.round(c[0] * (1 - k)), Math.round(c[1] * (1 - k)), Math.round(c[2] * (1 - k))];

/** Header band (the same blue-gradient-with-rings as the app's header) with the Fynero lockup. Returns the y just below it. */
function masthead(c: Ctx, p: Pal, rightText: string): number {
  const x = OUT, y0 = OUT, w = W - 2 * OUT, h = 176, col = arcRgb(ACC_HEX);
  c.save();
  // rounded at the top like the sheet, with a softer curve at the bottom
  const rt = 40, rb = 44;
  c.beginPath();
  c.moveTo(x + rt, y0); c.arcTo(x + w, y0, x + w, y0 + h, rt); c.arcTo(x + w, y0 + h, x, y0 + h, rb); c.arcTo(x, y0 + h, x, y0, rb); c.arcTo(x, y0, x + w, y0, rt); c.closePath();
  const g = c.createLinearGradient(x, y0, x + w * 0.7, y0 + h * 2);
  g.addColorStop(0, css(col.band)); g.addColorStop(0.62, css(col.deep)); g.addColorStop(1, css(darker(col.deep, 0.35)));
  c.fillStyle = g; c.fill(); c.clip();
  c.strokeStyle = 'rgba(255,255,255,.10)'; c.lineWidth = 2;
  for (const r of [120, 200, 280, 360, 440]) { c.beginPath(); c.arc(x + w - 70, y0 - 40, r, 0, Math.PI * 2); c.stroke(); }
  c.fillStyle = 'rgba(255,255,255,.10)'; c.beginPath(); c.arc(x + w - 70, y0 - 40, 112, 0, Math.PI * 2); c.fill();
  c.restore();

  // lockup: a small card on a soft tile, then the name
  c.save();
  rr(c, IX, y0 + 50, 76, 76, 22); c.fillStyle = 'rgba(255,255,255,.16)'; c.fill();
  c.translate(IX + 38, y0 + 88); c.rotate(-0.14);
  rr(c, -25, -17, 50, 34, 7); c.fillStyle = '#FFFFFF'; c.fill();
  rr(c, -18, -10, 12, 9, 2); c.fillStyle = '#E0B85C'; c.fill();
  rr(c, -18, 4, 22, 4.5, 2.2); c.fillStyle = css(col.accent); c.fill();
  c.restore();
  c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  c.fillStyle = '#FFFFFF';
  font(c, 700, 50, SANS); spacing(c, -1);
  c.fillText('Fynero', IX + 96, y0 + 104);
  spacing(c, 0);
  c.textAlign = 'right'; c.fillStyle = 'rgba(255,255,255,.82)';
  font(c, 500, 23);
  c.fillText(rightText, IR, y0 + 100);
  c.textAlign = 'left';
  void p;
  return y0 + h + 40;
}

/** Dashed "tear" line with ticket notches, and the footer text. */
function footer(c: Ctx, p: Pal, H: number, owner: string | undefined, today: string, extra?: string) {
  const tearY = H - OUT - 142;
  c.save();
  c.setLineDash([3, 11]);
  c.strokeStyle = p.hair; c.lineWidth = 2;
  c.beginPath(); c.moveTo(IX - 24, tearY); c.lineTo(IR + 24, tearY); c.stroke();
  c.restore();
  for (const [cx, a0, a1] of [[OUT, -Math.PI / 2, Math.PI / 2], [W - OUT, Math.PI / 2, Math.PI * 1.5]] as [number, number, number][]) {
    c.beginPath(); c.arc(cx, tearY, 22, 0, Math.PI * 2); c.fillStyle = p.bg; c.fill();
    c.beginPath(); c.arc(cx, tearY, 22, a0, a1); c.strokeStyle = p.hair; c.lineWidth = 1.5; c.stroke();
  }
  c.textAlign = 'center';
  let y = tearY + 56;
  if (extra) { c.fillStyle = p.ink2; font(c, 600, 24); c.fillText(extra, W / 2, y); y += 38; }
  if (owner) { c.fillStyle = p.ink2; font(c, 600, 24); c.fillText(`Shared by ${owner}`, W / 2, y); y += 38; }
  c.fillStyle = p.muted; font(c, 500, 21);
  c.fillText(`Generated with Fynero · ${fmtDate(today, true)}`, W / 2, y);
  c.textAlign = 'left';
}

function toBlob(cv: HTMLCanvasElement): Promise<Blob> {
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('Could not create the image'))), 'image/png'));
}

function render(paint: (c: Ctx, H: number) => number, minH: number, footerH: number): Promise<Blob> {
  // pass 1 measures the content height on a tall scratch canvas, pass 2 draws on the exact size
  const scratch = document.createElement('canvas');
  scratch.width = W; scratch.height = 4200;
  const end = paint(scratch.getContext('2d')!, 4200);
  const H = Math.max(minH, Math.ceil(end + footerH + OUT));
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  paint(cv.getContext('2d')!, H);
  return toBlob(cv);
}

// ---------- 1) one transaction ----------
function typeInfo(t: Txn, a: Account, p: Pal): { label: string; color: string } {
  const transfer = t.category === 'Transfer';
  if (t.type === 'payment') return { label: 'Bill payment', color: p.good };
  if (t.type === 'refund') return { label: 'Refund', color: p.good };
  if (t.type === 'income') return { label: transfer ? 'Transfer in' : 'Money in', color: p.good };
  if (transfer) return { label: 'Transfer out', color: p.info };
  return { label: a.kind === 'savings' ? 'Money out' : 'Spend', color: p.bad };
}

export async function renderTxnImage(d: TxnShare, dark = true): Promise<Blob> {
  await loadFonts();
  ACC_HEX = accentOf(d.account, useStore.getState().settings);
  const p = dark ? DARK : LIGHT;
  const { txn: t, account: a, tag, statement, people } = d;
  const plus = t.type !== 'expense';
  const ti = typeInfo(t, a, p);

  const rows: [string, string][] = [
    ['Date', `${weekday(t.date)}, ${fmtDate(t.date, true)}`],
    ['Category', t.category],
    ['Account', `${a.bank}${a.name ? ' ' + a.name : ''} ••${a.last4}`]
  ];
  if (statement) {
    rows.push([statement.kind === 'paid' ? 'Paid towards' : 'On statement', fmtDate(statement.stmtDate, true)]);
    rows.push(['Due date', fmtDate(statement.dueDate, true)]);
  }
  if (people && people.length > 1 && t.type === 'expense') {
    people.forEach((p, i) => rows.push([i === 0 ? 'Spent for' : '', `${p.tag.name} · ${money(p.amount, 2)}`]));
  } else if (tag && t.type === 'expense') {
    const owed = t.tagAmount != null ? Math.min(t.tagAmount, t.amount) : t.amount;
    rows.push(['Spent for', `${tag.name} · ${money(owed, 2)}${owed < t.amount ? ' (their share)' : ''}`]);
  }
  if (t.note) rows.push(['Note', t.note]);
  rows.push(['Reference', t.id.replace(/-/g, '').slice(0, 8).toUpperCase()]);

  const paint = (c: Ctx, H: number): number => {
    frame(c, p, dark, H);
    let y = masthead(c, p, 'Transaction receipt');

    // card art
    y += 38;
    cardArt(c, a, IX, y, IW, 190);
    y += 190;

    // type chip
    y += 44;
    font(c, 700, 22);
    const cw = c.measureText(ti.label).width + 52;
    rr(c, W / 2 - cw / 2, y, cw, 46, 23);
    c.fillStyle = rgba(ti.color, dark ? 0.16 : 0.10); c.fill();
    c.strokeStyle = rgba(ti.color, 0.45); c.lineWidth = 1.5; c.stroke();
    c.fillStyle = ti.color; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    c.fillText(ti.label, W / 2, y + 31);
    y += 46;

    // description (max 2 lines)
    y += 22;
    font(c, 600, 36);
    c.fillStyle = p.ink;
    const lines = wrap(c, t.description || t.category, 800, 2);
    for (const ln of lines) { y += 46; c.fillText(ln, W / 2, y); }

    // amount: small sign + symbol, big digits
    const sym = currencySymbol();
    const digits = money(t.amount, 2).replace(sym, '').replace(/^[−+-]/, '');
    const sign = plus ? '+' : '−';
    let size = 176;
    const measure = (s: number) => {
      font(c, 600, s, SERIF);
      const dw = c.measureText(digits).width;
      font(c, 500, s * 0.46, SERIF);
      return dw + c.measureText(sign + sym).width + 8;
    };
    while (size > 70 && measure(size) > IW - 24) size -= 4;
    const total = measure(size);
    y += 28 + size * 0.78;
    const x0 = W / 2 - total / 2;
    c.textAlign = 'left';
    font(c, 500, size * 0.46, SERIF);
    c.fillStyle = plus ? p.good : p.bad;
    c.fillText(sign + sym, x0, y - size * 0.34);
    const sw = c.measureText(sign + sym).width + 8;
    font(c, 600, size, SERIF);
    c.fillStyle = plus ? p.good : p.bad;
    c.fillText(digits, x0 + sw, y);
    y += 30;

    // details table
    y += 40;
    c.fillStyle = p.hair; c.fillRect(IX, y, IW, 1.5);
    const RH = 64;
    rows.forEach(([k, v], i) => {
      const top = y + i * RH;
      c.textAlign = 'left';
      c.fillStyle = p.muted; font(c, 500, 24);
      c.fillText(k, IX, top + 40);
      c.textAlign = 'right';
      c.fillStyle = p.ink; font(c, 600, 26);
      if (k === 'Reference') { spacing(c, 3); c.fillText(v, IR, top + 40); spacing(c, 0); }
      else if (k === 'Note') {
        const ls = wrap(c, v, 560, 2);
        ls.forEach((ln, j) => c.fillText(ln, IR, top + 40 + j * 32 - (ls.length - 1) * 12));
      } else c.fillText(ell(c, v, 600), IR, top + 40);
      c.fillStyle = p.hair; c.fillRect(IX, top + RH, IW, 1.5);
    });
    c.textAlign = 'left';
    const end = y + rows.length * RH;
    footer(c, p, H, d.owner, d.today);
    return end;
  };
  return render(paint, 1350, 142 + 50);
}

// ---------- 2) what a person owes ----------
function groupStatus(g: LedgerGroup, today: string, p: Pal): { text: string; color: string } {
  const savings = g.account.kind === 'savings';
  if (g.state === 'paid') return { text: 'Paid off', color: p.good };
  if (savings) return { text: 'Pending', color: p.info };
  if (g.state === 'overdue') return { text: `Overdue since ${fmtDate(g.nextDue ?? today, true)}`, color: p.bad };
  if (g.state === 'billed') return { text: `Due ${fmtDate(g.nextDue ?? today)} · ${daysLabel(diffDays(g.nextDue ?? today, today))}`, color: p.warn };
  return { text: `Not billed yet — bills ${fmtDate(g.nextStmt ?? today)}`, color: p.info };
}

export async function renderPersonImage(d: PersonShare, dark = true): Promise<Blob> {
  await loadFonts();
  ACC_HEX = d.tag.color;
  const p = dark ? DARK : LIGHT;
  const { tag, today } = d;
  const view = shareView(d);
  const pend = isPendingView(view);
  const groups = filterGroups(d.groups, view);
  const sum = summarize(groups.flatMap((g) => g.items));
  const viewText = describeView(view, new Map(d.groups.map((g) => [g.account.id, g.account])));
  const paidView = view.status === 'paid';
  const shown = groups.slice(0, 8);
  const hidden = groups.slice(8);

  const paint = (c: Ctx, H: number): number => {
    frame(c, p, dark, H);
    let y = masthead(c, p, pend ? 'Pending payment summary' : paidView ? 'Payments received' : 'Statement of dues');
    c.textBaseline = 'alphabetic';

    // who + as-of
    y += 88;
    c.textAlign = 'left';
    const ns = fit(c, tag.name, IW, 72, 40, 600, SERIF);
    c.fillStyle = p.ink; font(c, 600, ns, SERIF);
    c.fillText(tag.name, IX, y);
    y += 40;
    c.fillStyle = p.muted; font(c, 500, 24);
    c.fillText(ell(c, `as of ${fmtDate(today, true)}${viewText ? ' · ' + viewText : ''}`, IW), IX, y);

    // hero
    y += 66;
    const settled = !paidView && sum.outstanding <= 0.005;
    const heroValue = paidView ? sum.received : sum.outstanding;
    c.fillStyle = p.muted; font(c, 500, 24);
    c.fillText(settled ? 'Status' : paidView ? 'Received' : 'Total pending', IX, y);
    if (settled) {
      y += 100;
      c.fillStyle = p.good; font(c, 600, 96, SERIF);
      c.fillText('All settled', IX, y);
    } else {
      const sym = currencySymbol();
      const digits = money(heroValue, 2).replace(sym, '');
      let size = 128;
      const meas = (s: number) => { font(c, 600, s, SERIF); const a = c.measureText(digits).width; font(c, 500, s * 0.46, SERIF); return a + c.measureText(sym).width + 8; };
      while (size > 64 && meas(size) > IW) size -= 4;
      y += 14 + size * 0.8;
      font(c, 500, size * 0.46, SERIF); c.fillStyle = p.muted;
      c.fillText(sym, IX, y - size * 0.34);
      const sw = c.measureText(sym).width + 8;
      font(c, 600, size, SERIF); c.fillStyle = paidView ? p.good : sum.overdue ? p.bad : p.ink;
      c.fillText(digits, IX + sw, y);
    }

    // billed / upcoming (not for the paid-only picture, where both are always nil)
    if (!paidView) {
      y += 40;
      const bw = (IW - 20) / 2;
      ([['Billed', 'already on card statements', sum.billedOutstanding, p.warn], ['Upcoming', 'not billed yet', sum.unbilledOutstanding, p.info]] as [string, string, number, string][]).forEach(([l, s, v, col], i) => {
        const x = IX + i * (bw + 20);
        rr(c, x, y, bw, 124, 24);
        c.fillStyle = p.sheet2; c.fill();
        c.strokeStyle = p.hair; c.lineWidth = 1.5; c.stroke();
        c.fillStyle = col; c.beginPath(); c.arc(x + 32, y + 36, 7, 0, Math.PI * 2); c.fill();
        c.fillStyle = p.ink; font(c, 700, 24); c.fillText(l, x + 50, y + 44);
        c.fillStyle = p.muted; font(c, 500, 20); c.fillText(ell(c, s, bw - 56), x + 32, y + 72);
        c.fillStyle = p.ink; font(c, 600, 40, SERIF); c.fillText(money(v, 'auto'), x + 32, y + 108);
      });
      y += 124;
    }

    // by card
    y += 56;
    c.fillStyle = p.ink; font(c, 700, 26); c.fillText('By card & account', IX, y);
    c.textAlign = 'right'; c.fillStyle = p.muted; font(c, 500, 22);
    c.fillText(`${groups.length} ${groups.length === 1 ? 'account' : 'accounts'}`, IR, y);
    c.textAlign = 'left';
    y += 24;

    for (const g of shown) {
      const showItems = g.items.slice(0, 4); // the view has already left out what should not be shown
      const more = Math.max(0, g.items.length - showItems.length);
      const hgt = 28 + 60 + 26 + 40 + (showItems.length ? 22 + showItems.length * 44 + (more ? 34 : 0) : 0) + 26;
      const x = IX, w = IW;
      rr(c, x, y, w, hgt, 26);
      c.fillStyle = p.sheet2; c.fill();
      c.strokeStyle = p.hair; c.lineWidth = 1.5; c.stroke();

      // header
      cardSwatch(c, accentOf(g.account, useStore.getState().settings), x + 28, y + 28, 96, 60, 12);
      const st = groupStatus(g, today, p);
      const amt = g.state === 'paid' ? g.owed : g.remaining;
      c.textAlign = 'right';
      font(c, 600, 44, SERIF);
      const aw = c.measureText(money(amt, 'auto')).width;
      c.fillStyle = g.state === 'paid' ? p.muted : g.state === 'overdue' ? p.bad : p.ink;
      c.fillText(money(amt, 'auto'), x + w - 28, y + 52);
      c.fillStyle = p.muted; font(c, 500, 20);
      c.fillText(g.state === 'paid' ? 'paid back' : g.paid > 0.005 ? `of ${money(g.owed, 'auto')}` : `${g.count} ${g.count === 1 ? 'spend' : 'spends'}`, x + w - 28, y + 80);
      c.textAlign = 'left';
      const nameW = w - 28 - 96 - 22 - 28 - Math.max(aw, 120) - 16;
      c.fillStyle = p.ink; font(c, 700, 28);
      c.fillText(ell(c, `${g.account.bank}${g.account.name ? ' ' + g.account.name : ''}`, nameW), x + 28 + 96 + 22, y + 52);
      c.fillStyle = p.muted; font(c, 500, 22);
      c.fillText(`${g.account.kind === 'savings' ? 'Savings account' : 'Credit card'} ••${g.account.last4}`, x + 28 + 96 + 22, y + 82);

      // status pill + counts
      const py = y + 28 + 60 + 26;
      font(c, 700, 21);
      const pw = Math.min(c.measureText(st.text).width + 40, w - 56 - 230);
      rr(c, x + 28, py, pw, 40, 20);
      c.fillStyle = rgba(st.color, dark ? 0.16 : 0.10); c.fill();
      c.strokeStyle = rgba(st.color, 0.45); c.lineWidth = 1.5; c.stroke();
      c.fillStyle = st.color; c.textAlign = 'center';
      c.fillText(ell(c, st.text, pw - 32), x + 28 + pw / 2, py + 27);
      c.textAlign = 'right'; c.fillStyle = p.muted; font(c, 500, 21);
      c.fillText(`${g.count} ${g.count === 1 ? 'spend' : 'spends'} · total ${money(g.owed, 'auto')}`, x + w - 28, py + 27);
      c.textAlign = 'left';

      // open spends
      if (showItems.length) {
        let iy = py + 40 + 22;
        c.fillStyle = p.hair; c.fillRect(x + 28, iy - 2, w - 56, 1.5);
        for (const it of showItems) {
          const base = iy + 30;
          c.fillStyle = p.muted; font(c, 500, 22); c.fillText(fmtDate(it.txn.date), x + 28, base);
          const isPaid = it.remaining <= 0.005;
          c.textAlign = 'right'; c.fillStyle = isPaid ? p.good : p.ink; font(c, 600, 24);
          const ms = [...new Set(it.payments.map((q) => q.method).filter(Boolean))].map((q) => methodLabel(q));
          const m = isPaid ? `Paid${ms.length ? ' · ' + ms.join(' + ') : ''}` : money(it.remaining, 'auto');
          c.fillText(m, x + w - 28, base);
          const mw = c.measureText(m).width;
          c.textAlign = 'left'; c.fillStyle = p.ink2; font(c, 500, 24);
          c.fillText(ell(c, it.txn.description || it.txn.category, w - 56 - 110 - mw - 24), x + 28 + 110, base);
          iy += 44;
        }
        if (more) { c.fillStyle = p.muted; font(c, 500, 21); c.fillText(`+ ${more} more ${more === 1 ? 'spend' : 'spends'}`, x + 28 + 110, iy + 24); }
      }
      y += hgt + 20;
    }
    if (hidden.length) {
      c.fillStyle = p.muted; font(c, 600, 24);
      const rest = hidden.reduce((s, g) => s + g.remaining, 0);
      c.fillText(`+ ${hidden.length} more ${hidden.length === 1 ? 'account' : 'accounts'}${rest > 0.005 ? ` · ${money(rest, 'auto')} pending` : ''}`, IX, y + 26);
      y += 50;
    }

    // paid back so far
    let end = y + 10;
    if (!pend && !paidView && sum.received > 0.005) {
      c.fillStyle = p.muted; font(c, 500, 24); c.fillText('Paid back so far', IX, end + 30);
      c.textAlign = 'right'; c.fillStyle = p.good; font(c, 600, 30, SERIF);
      c.fillText(money(sum.received, 'auto'), IR, end + 32);
      c.textAlign = 'left';
      end += 56;
    }
    footer(c, p, H, d.owner, d.today);
    return end;
  };
  return render(paint, 1350, 142 + 40);
}

// ---------- sharing ----------
export async function shareBlob(blob: Blob, filename: string, title: string, text?: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (NATIVE) return nativeSave(filename, blob, title);
  try {
    const file = new File([blob], filename, { type: blob.type || 'image/png' });
    if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] }) && navigator.share) {
      await navigator.share({ files: [file], title, text });
      return 'shared';
    }
  } catch (e) {
    if ((e as DOMException)?.name === 'AbortError') return 'cancelled';
    // anything else (not allowed, unsupported): fall back to a download
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
