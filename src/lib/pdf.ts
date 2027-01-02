// Statement-style PDFs (A4) in the same look as the app: a coloured header band, a white summary panel, tinted table headers.
// jsPDF is loaded on demand so the app itself stays light. The fonts (Instrument Sans with a ₹ sign) are a separate lazy chunk;
// if that chunk cannot load, the PDF falls back to Helvetica and amounts are written as "INR 1,234.00".
import { forLabel } from './shares';
import type { Account, Settlement, Tag, Txn } from '../data/types';
import type { LedgerGroup, StatementRow } from './cycle';
import { shareView, type PersonShare } from './share';
import { describeView, filterGroups, isPendingView, methodApplies, summarize } from './personView';
import { methodLabel, methodMatches, methodOf } from './payMethod';
import type { SavingsStatement } from './savingsStatement';
import { catOf } from './categories';
import { daysLabel, diffDays, fmtDate, weekday } from './dates';
import { arcRgb, type RGB } from './arcTheme';
import { accentOf } from './cardLooks';
import { useStore } from '../data/store';
import { NATIVE, nativeSave } from './native';

const INK: RGB = [15, 22, 51];
const INK2: RGB = [57, 66, 102];
const MUTED: RGB = [104, 114, 154];
const HAIR: RGB = [227, 231, 243];
const ZEBRA: RGB = [246, 248, 253];
const WHITE: RGB = [255, 255, 255];
const GOOD: RGB = [18, 140, 92];
const WARN: RGB = [176, 98, 8];
const BAD: RGB = [208, 38, 66];
const INFO: RGB = [47, 75, 242];

// set per document by newDoc()
let FONT = 'helvetica';
let CUR = 'INR ';
let BAND: RGB = [29, 47, 180]; // header band colour
let ACC: RGB = [32, 55, 214]; // accent for bars and buttons
let INKA: RGB = [32, 55, 214]; // accent as text
let TINT: RGB = [228, 232, 252]; // table header fill

const nf = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (n: number) => nf.format(Math.abs(n));
const inr = (n: number) => `${n < -0.004 ? '-' : ''}${CUR}${num(n)}`;
const unit = () => (CUR === '₹' ? '₹' : 'INR');
const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as RGB;
/** jsPDF's own download does nothing inside the Android app. */
const savePdf = (d: { save(n: string): unknown; output(t: 'blob'): Blob }, name: string) => { if (NATIVE) void nativeSave(name, d.output('blob')); else d.save(name); };

/** Keeps only characters the PDF font can draw (a name in another script is dropped rather than printed as boxes). */
const clean = (s: string) => {
  let t = s.replace(/₹\s?/g, CUR);
  if (FONT === 'helvetica') return t.replace(/−/g, '-').replace(/[•]/g, '-').replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '');
  return t.replace(/[^\x20-\x7E\u00A0-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u2212\u20B9]/g, '');
};

const accLabel = (a: Account) => `${a.bank}${a.name ? ' ' + a.name : ''}`.trim();
const masked = (a: Account) => (FONT === 'helvetica' ? `XXXX XXXX XXXX ${a.last4}` : `\u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022 ${a.last4}`);
const NET: Record<string, string> = { visa: 'Visa', mastercard: 'Mastercard', rupay: 'RuPay', amex: 'American Express', diners: 'Diners Club', other: '' };

async function lib() {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  return { jsPDF, autoTable };
}
type Doc = InstanceType<Awaited<ReturnType<typeof lib>>['jsPDF']>;
type AT = Awaited<ReturnType<typeof lib>>['autoTable'];

/** A new A4 document with the fonts loaded and the colours set from one card (or person) colour. */
async function newDoc(color: string | undefined): Promise<{ d: Doc; autoTable: AT }> {
  const { jsPDF, autoTable } = await lib();
  const d = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
  try {
    const f = await import('./pdfFonts');
    d.addFileToVFS('InstrumentSans-Medium.ttf', f.REGULAR); d.addFont('InstrumentSans-Medium.ttf', 'InstrumentSans', 'normal');
    d.addFileToVFS('InstrumentSans-Bold.ttf', f.BOLD); d.addFont('InstrumentSans-Bold.ttf', 'InstrumentSans', 'bold');
    FONT = 'InstrumentSans'; CUR = '\u20B9';
  } catch { FONT = 'helvetica'; CUR = 'INR '; }
  const c = arcRgb(color);
  BAND = c.band; ACC = c.accent; INKA = c.ink; TINT = c.tint;
  return { d, autoTable };
}

const M = 40; // page margin
const safeName = (s: string) => s.replace(/[^\w.-]+/g, '_');

function rgb(d: Doc, kind: 'text' | 'fill' | 'draw', c: RGB) {
  if (kind === 'text') d.setTextColor(c[0], c[1], c[2]);
  else if (kind === 'fill') d.setFillColor(c[0], c[1], c[2]);
  else d.setDrawColor(c[0], c[1], c[2]);
}

type G = { saveGraphicsState(): void; restoreGraphicsState(): void; clip(): void; discardPath(): void; setGState(g: unknown): void; GState: new (o: Record<string, number>) => unknown };

function text(d: Doc, s: string, x: number, y: number, o: { style?: 'normal' | 'bold'; size?: number; color?: RGB; align?: 'left' | 'right' | 'center'; spacing?: number; maxW?: number } = {}) {
  d.setFont(FONT, o.style ?? 'normal');
  d.setFontSize(o.size ?? 9);
  rgb(d, 'text', o.color ?? INK);
  const t = clean(s);
  if (o.spacing) (d as unknown as { setCharSpace: (n: number) => void }).setCharSpace(o.spacing);
  if (o.maxW) d.text(d.splitTextToSize(t, o.maxW) as string[], x, y, { align: o.align ?? 'left' });
  else d.text(t, x, y, { align: o.align ?? 'left' });
  if (o.spacing) (d as unknown as { setCharSpace: (n: number) => void }).setCharSpace(0);
}

/** Small label: tiny, tracked, muted. */
const label = (d: Doc, s: string, x: number, y: number, align: 'left' | 'right' = 'left', color: RGB = MUTED) =>
  text(d, s.toUpperCase(), x, y, { size: 6.8, color, style: 'bold', spacing: 0.7, align });

/** The coloured header band with soft rings (the same decoration as the app's header). Returns its height. */
function bandHeader(d: Doc, title: string, sub: string, meta: { k: string; v: string; x: number; y: number }[], line?: string): number {
  const W = d.internal.pageSize.getWidth(), H = 128;
  const g = d as unknown as G;
  rgb(d, 'fill', BAND); d.roundedRect(-30, -30, W + 60, H + 30, 30, 30, 'F');
  g.saveGraphicsState();
  d.roundedRect(-30, -30, W + 60, H + 30, 30, 30, null as unknown as string);
  g.clip(); g.discardPath();
  rgb(d, 'draw', WHITE); d.setLineWidth(0.9);
  g.setGState(new g.GState({ opacity: 0.1, 'stroke-opacity': 0.13 }));
  for (const r of [62, 108, 154, 200, 246]) d.circle(W - 44, -16, r, 'S');
  rgb(d, 'fill', WHITE); g.setGState(new g.GState({ opacity: 0.1 })); d.circle(W - 44, -16, 56, 'F');
  g.restoreGraphicsState();
  text(d, title, M, 56, { style: 'bold', size: 25, color: WHITE });
  text(d, sub, M, 74, { size: 10, color: mix(BAND, WHITE, 0.82) });
  if (line) text(d, line, M, 98, { size: 9, color: mix(BAND, WHITE, 0.74), spacing: 0.5 });
  for (const m of meta) {
    label(d, m.k, m.x, m.y, 'left', mix(BAND, WHITE, 0.72));
    text(d, m.v, m.x, m.y + 14, { style: 'bold', size: 11, color: WHITE });
  }
  return H;
}

/** White rounded panel with a soft shadow, resting on the band's lower edge. */
function panel(d: Doc, y: number, h: number) {
  const W = d.internal.pageSize.getWidth();
  const g = d as unknown as G;
  g.saveGraphicsState();
  g.setGState(new g.GState({ opacity: 0.1 }));
  rgb(d, 'fill', [25, 35, 110]); d.roundedRect(M + 3, y + 6, W - 2 * M - 6, h, 16, 16, 'F');
  g.restoreGraphicsState();
  rgb(d, 'fill', WHITE); rgb(d, 'draw', HAIR); d.setLineWidth(0.7); d.roundedRect(M, y, W - 2 * M, h, 16, 16, 'FD');
}

function footer(d: Doc, owner: string | undefined, note: string) {
  const n = d.getNumberOfPages();
  const W = d.internal.pageSize.getWidth(), H = d.internal.pageSize.getHeight();
  for (let i = 1; i <= n; i++) {
    d.setPage(i);
    rgb(d, 'draw', HAIR); d.setLineWidth(0.6); d.line(M, H - 40, W - M, H - 40);
    text(d, note, M, H - 27, { size: 7, color: MUTED });
    text(d, `${owner ? owner + '   ' : ''}Page ${i} of ${n}`, W - M, H - 27, { size: 7, color: MUTED, align: 'right' });
  }
}
const NOTE = () => `Personal record made with Fynero. Not an official bank document. Amounts are in Indian Rupees (${unit()}).`;

const lastY = (d: Doc, fallback: number) => ((d as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? fallback);

function sectionTitle(d: Doc, s: string, y: number, right?: string): number {
  const W = d.internal.pageSize.getWidth();
  rgb(d, 'fill', ACC); d.roundedRect(M, y - 10, 3.4, 13, 1.7, 1.7, 'F');
  text(d, s, M + 11, y, { style: 'bold', size: 12.5, color: INK });
  if (right) text(d, right, W - M, y, { size: 8, color: MUTED, align: 'right' });
  rgb(d, 'draw', HAIR); d.setLineWidth(0.7); d.line(M, y + 7, W - M, y + 7);
  return y + 16;
}

// table styling shared by every table
const baseStyles = (fontSize = 8.4, pad: number | { top: number; bottom: number; left: number; right: number } = 5) =>
  ({ font: FONT, fontSize, cellPadding: pad, textColor: INK, lineColor: HAIR, lineWidth: { bottom: 0.5 } as unknown as number, overflow: 'linebreak' as const, valign: 'top' as const });
const headStyles = (fontSize = 7.6) => ({ fillColor: TINT, textColor: INKA, fontStyle: 'bold' as const, fontSize, valign: 'middle' as const, lineWidth: 0 });
const footStyles = () => ({ fillColor: TINT, textColor: INK, fontStyle: 'bold' as const });

// ============================================================ 1) one credit-card / savings statement
export interface StatementPdf {
  account: Account; row: StatementRow; inBill: Txn[]; paidAfter: Txn[]; tags: Tag[]; today: string; owner?: string;
}

const byDate = (a: Txn, b: Txn) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt.localeCompare(b.createdAt));

export async function exportStatementPdf(o: StatementPdf) {
  const { account: a, row: r } = o;
  const { d, autoTable } = await newDoc(accentOf(a, useStore.getState().settings));
  const W = d.internal.pageSize.getWidth();
  const tagName = new Map(o.tags.map((t) => [t.id, t.name]));

  bandHeader(d, a.bank, `${a.name ? a.name + '  ' : ''}Credit Card Statement`, [
    { k: 'Statement date', v: fmtDate(r.stmtDate, true), x: W - M - 250, y: 40 },
    { k: 'Payment due date', v: fmtDate(r.dueDate, true), x: W - M - 118, y: 40 },
    { k: 'Billing period', v: `${fmtDate(r.periodStart, true)} to ${fmtDate(r.periodEnd, true)}`, x: W - M - 250, y: 74 }
  ], `${masked(a)}   ${NET[a.network] ?? ''}`.trim());

  // summary panel resting on the band
  let y = 106;
  const ph = 98;
  panel(d, y, ph);
  const left = Math.max(0, r.closing - r.paid);
  label(d, 'Total amount due', M + 20, y + 24);
  text(d, inr(left > 0.005 ? left : r.closing), M + 20, y + 56, { style: 'bold', size: 27, color: r.status === 'overdue' ? BAD : INK });
  const stat = r.status === 'paid' ? 'Paid in full' : r.status === 'clear' ? 'No dues' : r.status === 'partial' ? `Part paid: ${inr(r.paid)} received` : r.status === 'overdue' ? 'Overdue' : r.status === 'carried' ? 'Carried into a later bill' : `Pay by ${fmtDate(r.dueDate, true)}`;
  text(d, stat, M + 20, y + 74, { size: 9, style: 'bold', color: r.status === 'paid' || r.status === 'clear' ? GOOD : r.status === 'overdue' ? BAD : WARN });
  if (left > 0.005 && r.closing !== left) text(d, `Statement amount ${inr(r.closing)}`, M + 20, y + 87, { size: 8, color: MUTED });
  rgb(d, 'draw', HAIR); d.setLineWidth(0.7); d.line(W - M - 276, y + 18, W - M - 276, y + ph - 18);
  label(d, 'Card holder', W - M - 252, y + 28);
  text(d, a.holder || o.owner || '-', W - M - 252, y + 42, { style: 'bold', size: 10, maxW: 120 });
  label(d, a.kind === 'credit' ? 'Credit limit' : 'Account', W - M - 120, y + 28);
  text(d, a.kind === 'credit' ? inr(a.limit) : masked(a), W - M - 120, y + 42, { style: 'bold', size: 10 });
  label(d, 'Card', W - M - 252, y + 66);
  text(d, `${masked(a)}`, W - M - 252, y + 80, { style: 'bold', size: 10 });
  y += ph + 32;

  // account summary
  const opening = Math.round((r.tracked - r.spends + r.credits) * 100) / 100;
  const adj = Math.round((r.closing - r.tracked) * 100) / 100;
  y = sectionTitle(d, 'Account summary', y);
  const sum: [string, string, boolean?][] = [
    ['Previous balance', inr(opening)],
    ['Purchases and charges (+)', inr(r.spends)],
    ['Payments and refunds (-)', inr(-r.credits)]
  ];
  if (Math.abs(adj) >= 0.01) sum.push(['Bank adjustment (fees / interest)', inr(adj)]);
  sum.push(['Total amount due', inr(r.closing), true]);
  if (r.paid > 0) sum.push(['Paid towards this bill', inr(-r.paid)], ['Balance still due', inr(Math.max(0, r.closing - r.paid)), true]);
  autoTable(d, {
    startY: y, margin: { left: M, right: M }, theme: 'plain', body: sum.map(([k, v]) => [k, v]),
    styles: { ...baseStyles(9, { top: 4.5, bottom: 4.5, left: 2, right: 2 }), textColor: INK2 },
    columnStyles: { 0: { cellWidth: 'auto' }, 1: { halign: 'right', cellWidth: 130 } },
    didParseCell: (h) => { if (h.section === 'body' && sum[h.row.index][2]) { h.cell.styles.fontStyle = 'bold'; h.cell.styles.textColor = INK; } }
  });
  y = lastY(d, y) + 24;

  // transactions
  const rows = [...o.inBill].sort(byDate);
  y = sectionTitle(d, 'Transactions', y, `${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}`);
  const debit = (t: Txn) => (t.type === 'expense' ? num(t.amount) : '');
  const credit = (t: Txn) => (t.type !== 'expense' ? num(t.amount) : '');
  const body = rows.map((t) => [
    fmtDate(t.date, true),
    clean(t.description || t.category) + (t.note ? `\n${clean(t.note)}` : ''),
    catOf(t.category).name,
    forLabel(t, tagName),
    debit(t), credit(t)
  ]);
  const totalDr = rows.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const totalCr = rows.filter((t) => t.type !== 'expense').reduce((s, t) => s + t.amount, 0);
  autoTable(d, {
    startY: y, margin: { left: M, right: M, bottom: 54 }, theme: 'plain',
    head: [['Date', 'Transaction details', 'Category', 'For', `Debit (${unit()})`, `Credit (${unit()})`]],
    body: body.length ? body : [[{ content: 'No transactions on this statement.', colSpan: 6, styles: { halign: 'center', textColor: MUTED, cellPadding: 14 } }]],
    foot: body.length ? [['', 'Total', '', '', num(totalDr), num(totalCr)]] : undefined,
    showFoot: 'lastPage',
    styles: baseStyles(8.4, { top: 5, bottom: 5, left: 5, right: 5 }),
    headStyles: headStyles(), footStyles: footStyles(),
    alternateRowStyles: { fillColor: ZEBRA },
    columnStyles: { 0: { cellWidth: 62 }, 2: { cellWidth: 72, textColor: INK2 }, 3: { cellWidth: 52, textColor: INK2 }, 4: { halign: 'right', cellWidth: 62 }, 5: { halign: 'right', cellWidth: 62, textColor: GOOD } },
    didParseCell: (h) => { if ((h.section === 'head' || h.section === 'foot') && h.column.index >= 4) h.cell.styles.halign = 'right'; }
  });
  y = lastY(d, y) + 24;

  // payments made towards it
  if (o.paidAfter.length) {
    if (y > 690) { d.addPage(); y = 56; }
    y = sectionTitle(d, 'Payments received towards this bill', y);
    autoTable(d, {
      startY: y, margin: { left: M, right: M, bottom: 54 }, theme: 'plain',
      head: [['Date', 'Details', `Amount (${unit()})`]],
      body: [...o.paidAfter].sort(byDate).map((t) => [fmtDate(t.date, true), clean(t.description || 'Bill payment'), num(t.amount)]),
      styles: baseStyles(8.4), headStyles: headStyles(),
      alternateRowStyles: { fillColor: ZEBRA },
      columnStyles: { 0: { cellWidth: 70 }, 2: { halign: 'right', cellWidth: 90, textColor: GOOD } },
      didParseCell: (h) => { if (h.section === 'head' && h.column.index === 2) h.cell.styles.halign = 'right'; }
    });
    y = lastY(d, y) + 24;
  }

  // spend by category
  const cats = new Map<string, { n: number; v: number }>();
  for (const t of rows) if (t.type === 'expense') { const c = cats.get(t.category) ?? { n: 0, v: 0 }; c.n++; c.v += t.amount; cats.set(t.category, c); }
  if (cats.size > 1) {
    if (y > 640) { d.addPage(); y = 56; }
    y = sectionTitle(d, 'Where the money went', y);
    const list = [...cats.entries()].sort((p, q) => q[1].v - p[1].v);
    autoTable(d, {
      startY: y, margin: { left: M, right: M, bottom: 54 }, theme: 'plain',
      head: [['Category', 'Entries', `Amount (${unit()})`, 'Share']],
      body: list.map(([c, x]) => [c, String(x.n), num(x.v), `${Math.round((x.v / Math.max(1, totalDr)) * 100)}%`]),
      styles: baseStyles(8.4, 4.5), headStyles: headStyles(),
      alternateRowStyles: { fillColor: ZEBRA },
      columnStyles: { 1: { halign: 'right', cellWidth: 50 }, 2: { halign: 'right', cellWidth: 90 }, 3: { halign: 'right', cellWidth: 50 } },
      didParseCell: (h) => { if (h.section === 'head' && h.column.index >= 1) h.cell.styles.halign = 'right'; }
    });
  }

  footer(d, o.owner, NOTE());
  d.setProperties({ title: `${a.bank} statement ${r.stmtDate}`, subject: 'Credit card statement', creator: 'Fynero' });
  savePdf(d, `${safeName(`${a.bank}-${a.last4}-statement-${r.stmtDate}`)}.pdf`);
}

// ============================================================ 2) generic activity list (any view of an account)
export interface PdfOpts {
  title: string; subtitle: string; account: Account; txns: Txn[]; tags: Tag[]; summary: [string, string][]; filename: string; owner?: string;
}

export async function exportPdf(o: PdfOpts) {
  const a = o.account;
  const { d, autoTable } = await newDoc(accentOf(a, useStore.getState().settings));
  const W = d.internal.pageSize.getWidth();
  bandHeader(d, a.bank, o.title, [
    { k: a.kind === 'credit' ? 'Card' : 'Account', v: masked(a), x: W - M - 200, y: 40 },
    { k: 'Details', v: o.subtitle, x: W - M - 200, y: 74 }
  ]);

  const ph = 62;
  panel(d, 106, ph);
  const cw = (W - 2 * M - 40) / Math.max(1, o.summary.length);
  o.summary.forEach(([k, v], i) => { label(d, k, M + 20 + i * cw, 106 + 24); text(d, v, M + 20 + i * cw, 106 + 46, { style: 'bold', size: 14 }); });

  const credit = a.kind === 'credit';
  const tagName = new Map(o.tags.map((t) => [t.id, t.name]));
  const rows = [...o.txns].sort(byDate);
  autoTable(d, {
    startY: 106 + ph + 26, margin: { left: M, right: M, bottom: 54 }, theme: 'plain',
    head: [['Date', 'Transaction details', 'Category', 'For', credit ? `Debit (${unit()})` : `Out (${unit()})`, credit ? `Credit (${unit()})` : `In (${unit()})`]],
    body: rows.map((t) => [fmtDate(t.date, true), clean(t.description || t.category), catOf(t.category).name, forLabel(t, tagName), t.type === 'expense' ? num(t.amount) : '', t.type !== 'expense' ? num(t.amount) : '']),
    styles: baseStyles(8.4), headStyles: headStyles(),
    alternateRowStyles: { fillColor: ZEBRA },
    columnStyles: { 0: { cellWidth: 62 }, 2: { cellWidth: 72, textColor: INK2 }, 3: { cellWidth: 52, textColor: INK2 }, 4: { halign: 'right', cellWidth: 62 }, 5: { halign: 'right', cellWidth: 62, textColor: GOOD } },
    didParseCell: (h) => { if (h.section === 'head' && h.column.index >= 4) h.cell.styles.halign = 'right'; }
  });
  footer(d, o.owner, NOTE());
  d.setProperties({ title: o.title, creator: 'Fynero' });
  savePdf(d, safeName(o.filename) + '.pdf');
}

// ============================================================ 2b) savings account statement (month or range, filtered)
export interface SavingsStatementPdf {
  account: Account; statement: SavingsStatement; filters: string; fileName: string; tags: Tag[]; owner?: string; today: string;
}

/** Builds the statement. "download" saves the file; "view" opens it in a new tab (pass the window you opened on the click, so pop-up blockers stay quiet). */
export async function exportSavingsStatementPdf(o: SavingsStatementPdf, mode: 'download' | 'view', target?: Window | null) {
  const a = o.account, st = o.statement;
  const { d, autoTable } = await newDoc(accentOf(a, useStore.getState().settings));
  const W = d.internal.pageSize.getWidth();
  const tagName = new Map(o.tags.map((t) => [t.id, t.name]));

  bandHeader(d, a.bank, `${a.name ? a.name + '  ' : ''}Savings Account Statement`, [
    { k: 'Statement period', v: `${fmtDate(st.from, true)} to ${fmtDate(st.to, true)}`, x: W - M - 250, y: 40 },
    { k: 'Generated on', v: fmtDate(o.today, true), x: W - M - 250, y: 74 }
  ], `${a.holder || o.owner || ''}   ${masked(a).replace(/(•••• ){3}|XXXX XXXX XXXX /, '•••• ')}`.trim());

  // balances: the account's own balance at the start and end; credits / debits follow the filters
  let y = 106;
  const ph = 66;
  panel(d, y, ph);
  const cw = (W - 2 * M - 40) / 4;
  const cells: [string, string, RGB][] = [
    ['Opening balance', inr(st.opening), INK],
    [st.filtered ? 'Credits (listed)' : 'Total credits', inr(st.credits), GOOD],
    [st.filtered ? 'Debits (listed)' : 'Total debits', inr(-st.debits), BAD],
    ['Closing balance', inr(st.closing), INK]
  ];
  cells.forEach(([k, v, c], i) => { label(d, k, M + 20 + i * cw, y + 26); text(d, v, M + 20 + i * cw, y + 47, { style: 'bold', size: 13, color: c }); });
  y += ph + 20;
  if (st.filtered) {
    label(d, 'Filters', M, y + 2);
    text(d, o.filters, M + 44, y + 2, { size: 8.4, color: INK2, maxW: W - 2 * M - 44 });
    y += 16;
    text(d, 'Credits and debits above cover only the entries listed below. Opening and closing balance, and the Balance column, are for the whole account.', M, y + 2, { size: 7.8, color: MUTED, maxW: W - 2 * M });
    y += 24;
  } else if (o.filters) {
    label(d, 'Filters', M, y + 2);
    text(d, o.filters, M + 44, y + 2, { size: 8.4, color: MUTED, maxW: W - 2 * M - 44 });
    y += 24;
  } else y += 6;

  y = sectionTitle(d, 'Transactions', y + 4, `${st.count} ${st.count === 1 ? 'entry' : 'entries'}`);
  const body = st.lines.map((l) => [
    fmtDate(l.txn.date, true),
    clean(l.txn.description || l.txn.category) + (l.txn.note ? `\n${clean(l.txn.note)}` : '') + (forLabel(l.txn, tagName) ? `\nFor ${clean(forLabel(l.txn, tagName))}` : ''),
    catOf(l.txn.category).name,
    l.debit ? num(l.debit) : '', l.credit ? num(l.credit) : '', num(l.balance)
  ]);
  autoTable(d, {
    startY: y, margin: { left: M, right: M, bottom: 54 }, theme: 'plain',
    head: [['Date', 'Transaction details', 'Category', `Debit (${unit()})`, `Credit (${unit()})`, `Balance (${unit()})`]],
    body: body.length ? body : [[{ content: 'No entries match these filters in this period.', colSpan: 6, styles: { halign: 'center', textColor: MUTED, cellPadding: 14 } }]],
    foot: body.length ? [['', 'Total', '', num(st.debits), num(st.credits), '']] : undefined,
    showFoot: 'lastPage',
    styles: baseStyles(8.2, { top: 5, bottom: 5, left: 5, right: 5 }),
    headStyles: headStyles(7.4), footStyles: footStyles(),
    alternateRowStyles: { fillColor: ZEBRA },
    columnStyles: { 0: { cellWidth: 60 }, 2: { cellWidth: 70, textColor: INK2 }, 3: { halign: 'right', cellWidth: 60, textColor: BAD }, 4: { halign: 'right', cellWidth: 60, textColor: GOOD }, 5: { halign: 'right', cellWidth: 68 } },
    didParseCell: (h) => { if ((h.section === 'head' || h.section === 'foot') && h.column.index >= 3) h.cell.styles.halign = 'right'; }
  });
  y = lastY(d, y) + 24;

  if (st.categories.length > 1) {
    if (y > 650) { d.addPage(); y = 56; }
    y = sectionTitle(d, 'By category', y);
    autoTable(d, {
      startY: y, margin: { left: M, right: M, bottom: 54 }, theme: 'plain',
      head: [['Category', 'Entries', `Debit (${unit()})`, `Credit (${unit()})`]],
      body: st.categories.map((c) => [c.name, String(c.count), c.debit ? num(c.debit) : '', c.credit ? num(c.credit) : '']),
      styles: baseStyles(8.4, 4.5), headStyles: headStyles(7.4),
      alternateRowStyles: { fillColor: ZEBRA },
      columnStyles: { 1: { halign: 'right', cellWidth: 50 }, 2: { halign: 'right', cellWidth: 90, textColor: BAD }, 3: { halign: 'right', cellWidth: 90, textColor: GOOD } },
      didParseCell: (h) => { if (h.section === 'head' && h.column.index >= 1) h.cell.styles.halign = 'right'; }
    });
  }

  footer(d, o.owner, NOTE());
  d.setProperties({ title: `${a.bank} statement ${st.from} to ${st.to}`, subject: 'Savings account statement', creator: 'Fynero' });

  const file = safeName(o.fileName) + '.pdf';
  if (mode === 'download' || NATIVE) { savePdf(d, file); return; }
  // "view": open the PDF in its own tab. If the browser refuses a new tab, fall back to saving it.
  const url = URL.createObjectURL(d.output('blob'));
  if (target && !target.closed) { target.location.href = url; setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000); }
  else { URL.revokeObjectURL(url); savePdf(d, file); }
}

// ============================================================ 3) what a person owes you
const groupStatus = (g: LedgerGroup, today: string): { text: string; color: RGB } => {
  const savings = g.account.kind === 'savings';
  if (g.state === 'paid') return { text: 'Paid off', color: GOOD };
  if (savings) return { text: 'Pending', color: INFO };
  if (g.state === 'overdue') return { text: `Overdue since ${fmtDate(g.nextDue ?? today, true)}`, color: BAD };
  if (g.state === 'billed') return { text: `Due ${fmtDate(g.nextDue ?? today, true)} (${daysLabel(diffDays(g.nextDue ?? today, today))})`, color: WARN };
  return { text: `Not billed yet. Bills on ${fmtDate(g.nextStmt ?? today, true)}`, color: INFO };
};

/** 'download' saves the PDF; 'blob' hands it back so it can go through the share sheet (WhatsApp and friends). */
export async function exportPersonPdf(p: PersonShare, mode: 'download' | 'blob' = 'download'): Promise<{ blob: Blob; filename: string } | void> {
  const { tag, ledger: l, today } = p;
  const view = shareView(p);
  const pend = isPendingView(view); // only what is still pending: no paid-off spends, no paid-back totals
  const groups = filterGroups(p.groups, view);
  const sum = summarize(groups.flatMap((g) => g.items));
  const viewText = describeView(view, new Map(p.groups.map((g) => [g.account.id, g.account])));
  const { d, autoTable } = await newDoc(tag.color);
  const W = d.internal.pageSize.getWidth();

  bandHeader(d, 'Statement of dues', `Prepared for ${tag.name}${viewText ? '  -  ' + clean(viewText) : ''}`, [
    { k: 'As of', v: `${weekday(today)}, ${fmtDate(today, true)}`, x: W - M - 200, y: 40 },
    ...(p.owner ? [{ k: 'From', v: p.owner, x: W - M - 200, y: 74 }] : [])
  ]);

  let y = 106;
  const bh = 92;
  panel(d, y, bh);
  label(d, 'Total pending', M + 20, y + 24);
  text(d, inr(sum.outstanding), M + 20, y + 56, { style: 'bold', size: 28, color: sum.outstanding > 0.005 ? (sum.overdue ? BAD : INK) : GOOD });
  text(d, sum.outstanding > 0.005 ? (sum.overdue ? 'Includes overdue bills' : sum.nextDue ? `Earliest due ${fmtDate(sum.nextDue, true)}` : 'Not billed yet') : 'Nothing pending', M + 20, y + 76, { size: 8.5, color: sum.overdue && sum.outstanding > 0.005 ? BAD : MUTED, style: sum.overdue ? 'bold' : 'normal' });
  rgb(d, 'draw', HAIR); d.setLineWidth(0.7); d.line(W - M - 292, y + 18, W - M - 292, y + bh - 18);
  const cols: [string, string][] = pend
    ? [['Billed', inr(sum.billedOutstanding)], ['Not billed yet', inr(sum.unbilledOutstanding)], ['Pending', inr(sum.outstanding)]]
    : [['Spent for you', inr(sum.totalLent)], ['Received so far', inr(sum.received)], ['Pending', inr(sum.outstanding)]];
  cols.forEach(([k, v], i) => { label(d, k, W - M - 272 + i * 94, y + 34); text(d, v, W - M - 272 + i * 94, y + 50, { style: 'bold', size: 9.5 }); });
  y += bh + 24;
  if (l.extraPaid > 0.005 && !view.accountId && (view.status === 'open' || view.status === 'all')) { text(d, `Paid in advance: ${inr(l.extraPaid)}`, M, y - 6, { size: 8.5, color: GOOD, style: 'bold' }); y += 10; }

  y = sectionTitle(d, 'By card and account', y, `${groups.length} ${groups.length === 1 ? 'account' : 'accounts'}`);
  for (const g of groups) {
    const a = g.account;
    const st = groupStatus(g, today);
    const gc = arcRgb(accentOf(a, useStore.getState().settings)).band;
    const items = [...g.items].sort((x, z) => (x.txn.date < z.txn.date ? -1 : x.txn.date > z.txn.date ? 1 : 0));
    const paidText = (i: (typeof items)[number]) => {
      const ms = [...new Set(i.payments.map((q) => q.method).filter(Boolean))].map((q) => methodLabel(q).toLowerCase());
      return `Paid ${i.paidOn ? fmtDate(i.paidOn, true) : ''}${ms.length ? ', ' + ms.join(' + ') : ''}`.trim();
    };
    const when = (i: (typeof items)[number]) => (i.remaining <= 0.005 && i.payments.length ? paidText(i) : a.kind === 'savings' ? '' : i.stmtDate ? (i.billed ? `Billed ${fmtDate(i.stmtDate)}, due ${fmtDate(i.dueDate ?? i.stmtDate)}` : `Bills ${fmtDate(i.stmtDate)}`) : '');
    autoTable(d, {
      startY: y, margin: { left: M, right: M, bottom: 54 }, theme: 'plain', pageBreak: 'auto',
      head: [
        [{ content: `${accLabel(a)}  -  ${a.kind === 'credit' ? 'card' : 'account'} ending ${a.last4}`, colSpan: 3, styles: { halign: 'left', fontSize: 9.5, fillColor: gc, textColor: WHITE } },
         { content: g.state === 'paid' ? 'Paid off' : `Pending ${inr(g.remaining)}`, colSpan: 2, styles: { halign: 'right', fontSize: 9.5, fillColor: gc, textColor: WHITE } }],
        [{ content: st.text, colSpan: 5, styles: { halign: 'left', fontSize: 8, fontStyle: 'bold', fillColor: ZEBRA, textColor: st.color } }],
        pend ? ['Date', 'Spent on', 'Bill', '', `Pending (${unit()})`] : ['Date', 'Spent on', 'Bill', `Your share (${unit()})`, `Pending (${unit()})`]
      ],
      body: items.map((i) => [fmtDate(i.txn.date, true), clean(i.txn.description || i.txn.category), when(i), pend ? '' : num(i.owed), i.remaining > 0.005 ? num(i.remaining) : 'Paid']),
      foot: [[{ content: `${items.length} ${items.length === 1 ? 'entry' : 'entries'}`, colSpan: 3, styles: { halign: 'left' } }, pend ? '' : num(g.owed), num(g.remaining)]],
      showFoot: 'lastPage',
      styles: baseStyles(8.2, 4.5), headStyles: headStyles(), footStyles: footStyles(),
      alternateRowStyles: { fillColor: [252, 252, 254] },
      columnStyles: { 0: { cellWidth: 62 }, 2: { cellWidth: 112, textColor: MUTED, fontSize: 7.2 }, 3: { halign: 'right', cellWidth: 70 }, 4: { halign: 'right', cellWidth: 70 } },
      didParseCell: (h) => {
        if (h.section === 'head' && h.row.index === 2) { h.cell.styles.fillColor = TINT; h.cell.styles.textColor = INKA; }
        if ((h.section === 'head' && h.row.index === 2 && h.column.index >= 3) || (h.section === 'foot' && h.column.index >= 3)) h.cell.styles.halign = 'right';
        if (h.section === 'body' && h.column.index === 4 && h.cell.raw === 'Paid') h.cell.styles.textColor = GOOD;
        if (h.section === 'body' && h.column.index === 4 && h.cell.raw !== 'Paid') h.cell.styles.fontStyle = 'bold';
      }
    });
    y = lastY(d, y) + 18;
    if (y > 740) { d.addPage(); y = 56; }
  }

  const pays = pend ? [] : [...p.settlements].filter((s: Settlement) =>
    s.tagId === tag.id && (!view.accountId || !s.accountId || s.accountId === view.accountId) &&
    (!methodApplies(view) || view.method === 'any' || methodMatches(methodOf(s), view.method))).sort((x, z) => (x.date < z.date ? -1 : 1));
  if (pays.length) {
    if (y > 650) { d.addPage(); y = 56; }
    y = sectionTitle(d, 'Payments received', y, inr(pays.reduce((s, x) => s + x.amount, 0)));
    const accName = new Map(p.groups.map((g) => [g.account.id, `${g.account.bank} ${g.account.last4}`]));
    autoTable(d, {
      startY: y, margin: { left: M, right: M, bottom: 54 }, theme: 'plain',
      head: [['Date', 'Towards', 'How', 'Note', `Amount (${unit()})`]],
      body: pays.map((s) => [fmtDate(s.date, true), s.txnIds?.length ? `${s.txnIds.length} chosen ${s.txnIds.length === 1 ? 'spend' : 'spends'}` : s.accountId ? accName.get(s.accountId) ?? 'One account' : 'Oldest dues first', methodLabel(methodOf(s)), clean(s.note || ''), num(s.amount)]),
      styles: baseStyles(8.4, 4.5), headStyles: headStyles(),
      alternateRowStyles: { fillColor: ZEBRA },
      columnStyles: { 0: { cellWidth: 70 }, 2: { cellWidth: 64 }, 4: { halign: 'right', cellWidth: 90, textColor: GOOD } },
      didParseCell: (h) => { if (h.section === 'head' && h.column.index === 4) h.cell.styles.halign = 'right'; }
    });
  }

  footer(d, p.owner, NOTE());
  d.setProperties({ title: `Statement of dues - ${tag.name}`, creator: 'Fynero' });
  const filename = `${safeName(`dues-${tag.name}-${today}`)}.pdf`;
  if (mode === 'blob') return { blob: d.output('blob'), filename };
  savePdf(d, filename);
}
