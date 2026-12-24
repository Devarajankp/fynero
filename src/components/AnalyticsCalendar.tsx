/** Calendar tab of Analytics: statement days (dots) and due dates (rings in their urgency colour), plus what is coming up. */
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { useDerived } from '../data/derived';
import { calendarEvents, dueTone, type CalEvent, type DueTone } from '../lib/calendarEvents';
import { addMonths, daysInMonth, diffDays, fmtDate, monthName, parts } from '../lib/dates';
import { Money, cx, vars } from './ui';

const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const TONE_COLOR: Record<DueTone, string> = { late: 'var(--bad)', hot: 'var(--bad)', warm: '#E8922A', cool: '#8A93B2', paid: 'var(--good)' };
const TONE_RANK: Record<DueTone, number> = { late: 0, hot: 1, warm: 2, cool: 3, paid: 4 };

const whenText = (n: number) => (n < 0 ? `${-n} day${n === -1 ? '' : 's'} late` : n === 0 ? 'today' : `in ${n} day${n === 1 ? '' : 's'}`);

/** The card whose bill is due first, for the band. */
export function useNextBill() {
  const { accounts, today } = useStore();
  const d = useDerived();
  return useMemo(() => {
    let best: { name: string; amount: number; due: string } | null = null;
    for (const a of accounts) {
      if (a.kind !== 'credit' || a.archived) continue;
      const s = d.states.get(a.id);
      if (!s || s.billedDue <= 0.005 || !s.dueDate) continue;
      if (!best || s.dueDate < best.due) best = { name: a.name || a.bank, amount: s.billedDue, due: s.dueDate };
    }
    return best ? { name: best.name, amount: best.amount, when: `${fmtDate(best.due)}, ${whenText(diffDays(best.due, today))}` } : null;
  }, [accounts, d.states, today]);
}

export function AnalyticsCalendar({ month, setMonth, onPicked }: { month: string; setMonth: (m: string) => void; /** called after a bill row sent you to its card (the Home pop-up uses it to close itself) */ onPicked?: () => void }) {
  const { accounts, txns, today, statements } = useStore();
  const d = useDerived();
  const go = useUI((s) => s.go);
  const [sel, setSel] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const cards = useMemo(() => accounts.filter((a) => a.kind === 'credit' && !a.archived), [accounts]);
  const [y, m] = month.split('-').map(Number);
  const nextKey = (() => { const n = addMonths(y, m, 1); return `${n.y}-${String(n.m).padStart(2, '0')}`; })();
  const isNow = month === today.slice(0, 7);

  const events = useMemo(() => calendarEvents(cards, d.states, txns, today, month, statements), [cards, d.states, txns, today, month, statements]);
  const nextEvents = useMemo(() => (isNow ? calendarEvents(cards, d.states, txns, today, nextKey, statements) : []), [isNow, cards, d.states, txns, today, nextKey, statements]);

  // one cell per day: statement dot and the loudest due ring
  const byDate = useMemo(() => {
    const mp = new Map<string, { stmt: boolean; tone: DueTone | null; n: number }>();
    for (const e of events) {
      const c = mp.get(e.date) ?? { stmt: false, tone: null, n: 0 };
      c.n++;
      if (e.kind === 'stmt') c.stmt = true;
      else { const t = dueTone(e, today); if (c.tone == null || TONE_RANK[t] < TONE_RANK[c.tone]) c.tone = t; }
      mp.set(e.date, c);
    }
    return mp;
  }, [events, today]);

  const first = new Date(y, m - 1, 1).getDay();
  const dim = daysInMonth(y, m);
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: dim }, (_, i) => i + 1)];
  const iso = (n: number) => `${month}-${String(n).padStart(2, '0')}`;
  const move = (k: number) => { const n = addMonths(y, m, k); setMonth(`${n.y}-${String(n.m).padStart(2, '0')}`); setSel(null); };

  // what is listed under the calendar: the picked day, or what is still ahead
  const list: CalEvent[] = useMemo(() => {
    if (sel) return events.filter((e) => e.date === sel);
    const pool = isNow ? [...events, ...nextEvents] : events;
    return pool.filter((e) => (isNow ? e.date >= today && !(e.kind === 'due' && e.phase === 'paid') : true));
  }, [sel, events, nextEvents, isNow, today]);
  const shown = all || sel ? list : list.slice(0, 3);
  const dayOf = (e: CalEvent) => parts(e.date);

  const hasPaid = events.some((e) => e.kind === 'due' && dueTone(e, today) === 'paid');

  return (
    <>
      <div className="acal">
        <div className="acal-head">
          <b>{monthName(m, true)} {y}</b>
          <span>
            <button aria-label="Previous month" onClick={() => move(-1)}><ChevronLeft size={18} /></button>
            <button aria-label="Next month" onClick={() => move(1)}><ChevronRight size={18} /></button>
          </span>
        </div>
        <div className="acal-grid" role="grid" aria-label={`${monthName(m, true)} ${y}`}>
          {WEEK.map((w, i) => <span key={i} className="acd-w" role="columnheader">{w}</span>)}
          {cells.map((n, i) => {
            if (n == null) return <span key={i} />;
            const date = iso(n), c = byDate.get(date);
            return (
              <button key={i} role="gridcell" className={cx('acd', date === today && 'is-today', date === sel && 'is-sel', c?.tone && 'has-ring', c?.stmt && 'has-dot', date < today && 'is-past')} style={c?.tone ? vars({ '--rc': TONE_COLOR[c.tone] }) : undefined}
                onClick={() => setSel(date === sel ? null : date)} aria-label={`${fmtDate(date)}${c ? `, ${c.n} ${c.n === 1 ? 'event' : 'events'}` : ''}`}>
                <span>{n}</span>
              </button>
            );
          })}
        </div>
        <div className="acal-key">
          <span><i className="dotk" />Statement</span>
          <span><i className="ringk" style={vars({ '--rc': 'var(--bad)' })} />Due, 3 days</span>
          <span><i className="ringk" style={vars({ '--rc': '#E8922A' })} />10 days</span>
          <span><i className="ringk" style={vars({ '--rc': '#8A93B2' })} />Later</span>
          {hasPaid && <span><i className="ringk" style={vars({ '--rc': 'var(--good)' })} />Paid</span>}
        </div>
      </div>

      <div className="acal-up-h">
        <b>{sel ? fmtDate(sel, true) : 'Coming up'}</b>
        {sel ? <button onClick={() => setSel(null)}>Clear</button> : list.length > 3 && <button onClick={() => setAll(!all)}>{all ? 'Fewer' : 'All dates'}</button>}
      </div>
      <div className="acal-up">
        {shown.map((e, i) => {
          const tone = e.kind === 'due' ? dueTone(e, today) : null;
          const n = diffDays(e.date, today);
          const dp = dayOf(e);
          const col = tone ? TONE_COLOR[tone] : 'var(--a)';
          return (
            <button key={e.kind + e.acc.id + e.date + i} className={cx('up-row', !tone && 'st')} style={vars({ '--rc': col })} onClick={() => { useStore.getState().setSelected(e.acc.id); go('home'); onPicked?.(); }}>
              <span className="up-date"><b>{dp.d}</b><em>{monthName(dp.m)}</em></span>
              <span className="up-t"><b className="ell">{(e.acc.name || e.acc.bank)} {e.kind === 'due' ? 'bill due' : 'statement'}</b><span className="ell">{e.acc.bank}, {e.acc.last4}</span></span>
              <span className="up-r">
                {e.kind === 'due' ? (e.amount != null && e.amount > 0.005 ? <b className="num"><Money v={e.amount} /></b> : <b className="num muted">–</b>) : <span className="up-sd">Statement day</span>}
                <span className={cx('up-pill', tone === 'paid' && 'paid')}>{tone === 'paid' ? 'Paid' : n === 0 ? 'Today' : n < 0 ? `${-n} days ago` : `In ${n} day${n === 1 ? '' : 's'}`}</span>
              </span>
            </button>
          );
        })}
        {shown.length === 0 && <div className="up-empty">{sel ? 'Nothing on this day.' : 'No statement or due dates ahead in this month.'}</div>}
      </div>
    </>
  );
}
