/**
 * Savings statement (Arc 2): a full screen with the month, opening / closing / credits / debits, the PDF, and every entry.
 * Month steps like the mock; a date range, credit / debit and category filters sit one tap away and drive the PDF too.
 */
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Download, Eye, FileText, Share2, SlidersHorizontal } from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { fmtDate } from '../lib/dates';
import { exportSavingsStatementPdf } from '../lib/pdf';
import { buildSavingsStatement, categoriesIn, filterSummary, presetRange, shiftMonth, statementFileName, type Flow, type Period, type StmtFilter } from '../lib/savingsStatement';
import { CatIcon, Chip, Empty, Money, cx } from './ui';
import { NATIVE } from '../lib/native';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthName = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const PRESETS: { id: '30d' | '3m' | 'fy' | 'lfy'; label: string }[] = [
  { id: '30d', label: 'Last 30 days' }, { id: '3m', label: 'Last 3 months' }, { id: 'fy', label: 'This financial year' }, { id: 'lfy', label: 'Last financial year' }
];

export function SavingsStatementPage({ accountId }: { accountId: string }) {
  const close = useUI((s) => s.close);
  const open = useUI((s) => s.open);
  const acc = useStore((s) => s.accounts.find((a) => a.id === accountId));
  const { txns, tags, today, toast, settings } = useStore();
  const thisMonth = today.slice(0, 7);

  const [mode, setMode] = useState<'month' | 'range'>('month');
  const [month, setMonth] = useState(thisMonth);
  const [range, setRange] = useState(() => presetRange('30d', today));
  const [flow, setFlow] = useState<Flow>('all');
  const [picked, setPicked] = useState<string[]>([]);
  const [filters, setFilters] = useState(false);
  const [busy, setBusy] = useState<'view' | 'download' | null>(null);

  const period: Period = mode === 'month' ? { kind: 'month', month } : { kind: 'range', from: range.from, to: range.to };
  const oldest = useMemo(() => (acc ? txns.filter((t) => t.accountId === acc.id).reduce((m, t) => (t.date < m ? t.date : m), today).slice(0, 7) : thisMonth), [txns, acc, today, thisMonth]);

  const cats = useMemo(() => (acc ? categoriesIn(acc, txns, period, flow, today) : []), [acc, txns, mode, month, range.from, range.to, flow, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = useMemo(() => picked.filter((p) => cats.some((c) => c.name === p)), [picked, cats]);
  const filter: StmtFilter = { period, flow, categories: chosen };
  const s = useMemo(() => (acc ? buildSavingsStatement(acc, txns, filter, today) : null), [acc, txns, mode, month, range.from, range.to, flow, chosen, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const tagMap = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);
  if (!acc || !s) return null;

  const toggle = (name: string) => setPicked(chosen.includes(name) ? chosen.filter((c) => c !== name) : [...chosen, name]);
  const fileName = statementFileName(acc, s, filter);
  const heading = mode === 'month' ? monthName(month) : `${fmtDate(s.from, true)} to ${fmtDate(s.to, true)}`;
  const stepper = mode === 'month' ? `${month.slice(5, 7)}/${month.slice(2, 4)}` : 'Range';

  const make = async (how: 'view' | 'download') => {
    // the tab has to be opened right on the click, or pop-up blockers stop it
    const w = how === 'view' && !NATIVE ? window.open('', '_blank') : null;
    setBusy(how);
    try {
      await exportSavingsStatementPdf({ account: acc, statement: s, filters: filterSummary(filter), fileName, tags, owner: settings.displayName, today }, how, w);
      if (how === 'download') toast('PDF downloaded');
    } catch (e) {
      w?.close();
      toast('Could not create the PDF: ' + (e as Error).message, 'err');
    } finally { setBusy(null); }
  };

  return createPortal(
    <motion.div className="sp-screen" role="dialog" aria-modal="true" aria-label="Savings statement"
      initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', damping: 34, stiffness: 320 }}>
      <div className="sp-in">
        <div className="band sp-band">
          <div className="band-top">
            <button className="band-back" aria-label="Back" onClick={close}><ChevronLeft size={20} /></button>
            <div className="band-title"><h1>Statement</h1></div>
            <div className="band-right">
              <button className="band-pill icon" aria-label="Filters" aria-pressed={filters} onClick={() => setFilters(!filters)}><SlidersHorizontal size={18} /></button>
              <button className="band-pill icon" aria-label="Share as PDF" disabled={busy !== null} onClick={() => make('download')}><Share2 size={18} /></button>
            </div>
          </div>
          <div className="sp-who">{acc.bank}, {acc.last4}</div>
          <div className="sp-month-row">
            <h2>{heading}</h2>
            <div className="sp-step">
              <button aria-label="Previous month" disabled={mode !== 'month' || month <= oldest} onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft size={17} /></button>
              <span>{stepper}</span>
              <button aria-label="Next month" disabled={mode !== 'month' || month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight size={17} /></button>
            </div>
          </div>
        </div>

        <div className="sp-tiles" aria-label={`Statement summary for ${heading}`}>
          <div><span>Opening</span><b><Money v={s.opening} decimals={2} /></b></div>
          <div><span>Closing</span><b><Money v={s.closing} decimals={2} /></b></div>
          <div><span>Credits</span><b className="in">+<Money v={s.credits} decimals={2} /></b></div>
          <div><span>Debits</span><b className="out">−<Money v={s.debits} decimals={2} /></b></div>
        </div>
        {s.filtered && <div className="sp-note">Credits and debits count only the entries listed. Opening and closing are for the whole account.</div>}

        <div className="sp-pdf">
          <span className="sp-doc" aria-hidden><i /><i /><i /><i /></span>
          <div className="sp-pdf-t"><b className="ell">{fileName}.pdf</b><span className="ell">PDF · {s.count} {s.count === 1 ? 'entry' : 'entries'}</span></div>
          <button className="sp-eye" aria-label="View PDF" disabled={busy !== null} onClick={() => make('view')}><Eye size={18} /></button>
          <button className="sp-dl" disabled={busy !== null} onClick={() => make('download')}><Download size={16} /> PDF</button>
        </div>

        {filters && (
          <div className="sp-filters">
            <div className="sp-fl-row">
              {(['all', 'credit', 'debit'] as Flow[]).map((f) => <Chip key={f} on={flow === f} onClick={() => setFlow(f)}>{f === 'all' ? 'All' : f === 'credit' ? 'Credits' : 'Debits'}</Chip>)}
              <Chip on={mode === 'range'} onClick={() => setMode(mode === 'range' ? 'month' : 'range')}>Date range</Chip>
            </div>
            {mode === 'range' && (
              <>
                <div className="stmt-dates">
                  <label className="field"><span className="tiny muted">From</span><input className="input" type="date" max={today} value={range.from} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} /></label>
                  <label className="field"><span className="tiny muted">To</span><input className="input" type="date" max={today} value={range.to} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} /></label>
                </div>
                <div className="sp-fl-row" role="group" aria-label="Quick ranges">{PRESETS.map((p) => <Chip key={p.id} onClick={() => setRange(presetRange(p.id, today))}>{p.label}</Chip>)}</div>
              </>
            )}
            {cats.length > 0 && (
              <div className="sp-fl-row" role="group" aria-label="Categories">
                <Chip on={chosen.length === 0} onClick={() => setPicked([])}>All categories</Chip>
                {cats.map((c) => <Chip key={c.name} on={chosen.includes(c.name)} onClick={() => toggle(c.name)}>{c.name} <span className="tiny" style={{ opacity: .65 }}>{c.count}</span></Chip>)}
              </div>
            )}
          </div>
        )}

        <div className="sp-eh"><b>Entries</b><span>{s.count} {mode === 'month' ? 'this month' : 'in range'}</span></div>
        <div className="sp-list" aria-label="Statement entries">
          {[...s.lines].reverse().map((l) => {
            const t = l.txn;
            const tag = t.tagId ? tagMap.get(t.tagId) : undefined;
            return (
              <button key={t.id} className="sp-line" onClick={() => open({ type: 'txn', id: t.id })}>
                <CatIcon category={t.category} size={42} />
                <span className="sp-main">
                  <b className="ell">{t.description || t.category}</b>
                  <span className="ell">{fmtDate(t.date)} <i>•</i> {t.category}{tag && <em style={{ ['--pc' as string]: tag.color }}>{tag.name}</em>}</span>
                </span>
                <span className="sp-end">
                  <b className={cx(l.credit ? 'in' : 'out')}>{l.credit ? '+' : '−'}<Money v={l.credit || l.debit} decimals={2} /></b>
                  <span>Bal <Money v={l.balance} /></span>
                </span>
              </button>
            );
          })}
          {s.lines.length === 0 && (
            <Empty icon={<FileText size={22} />} title="Nothing in this statement">
              {s.filtered ? 'No entries match these filters. Try All or clear the category.' : 'No entries in this period. Pick another month or range.'}
            </Empty>
          )}
        </div>
      </div>
    </motion.div>,
    document.body
  );
}
