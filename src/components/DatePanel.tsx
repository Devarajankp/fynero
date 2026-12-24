import { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, fmtDate } from '../lib/dates';
import { haptic } from '../lib/device';
import { cx } from './ui';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * A date picker that lives inside the app (no native picker, so it behaves the same on every phone):
 * quick chips for today / yesterday / 2 days ago, then a month grid you can page back through.
 */
export function DatePanel({ value, today, max: maxIn, onPick }: { value: string; today: string; max?: string; onPick: (iso: string) => void }) {
  const max = maxIn ?? addDays(today, 365); // any date is allowed: yesterday, last month, or next week
  const start = value || today;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, []); // bring the calendar into view on short screens
  const [y, setY] = useState(Number(start.slice(0, 4)));
  const [m, setM] = useState(Number(start.slice(5, 7)) - 1);
  const maxY = Number(max.slice(0, 4)), maxM = Number(max.slice(5, 7)) - 1;
  const atEnd = y > maxY || (y === maxY && m >= maxM);
  const shift = (d: number) => {
    haptic(5);
    const t = new Date(y, m + d, 1);
    setY(t.getFullYear()); setM(t.getMonth());
  };
  const lead = (new Date(y, m, 1).getDay() + 6) % 7; // Monday first
  const days = new Date(y, m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const quick = [
    { l: 'Today', v: today },
    { l: 'Yesterday', v: addDays(today, -1) },
    { l: '2 days ago', v: addDays(today, -2) },
    { l: 'Last week', v: addDays(today, -7) }
  ];
  const monthName = new Date(y, m, 1).toLocaleString('en-IN', { month: 'long' });
  return (
    <div className="dp" ref={box} role="dialog" aria-label="Choose the date">
      <div className="dp-chips">
        {quick.map((q) => <button key={q.l} type="button" className={cx('dp-chip', value === q.v && 'on')} onClick={() => { haptic(8); onPick(q.v); }}>{q.l}</button>)}
      </div>
      <div className="dp-head">
        <button type="button" className="dp-nav" aria-label="Previous month" onClick={() => shift(-1)}><ChevronLeft size={20} /></button>
        <b>{monthName} {y}</b>
        <button type="button" className="dp-nav" aria-label="Next month" disabled={atEnd} onClick={() => shift(1)}><ChevronRight size={20} /></button>
      </div>
      <div className="dp-grid">
        {WEEK.map((w) => <i key={w} className="dp-w">{w}</i>)}
        {cells.map((d, i) => {
          if (d == null) return <span key={'e' + i} />;
          const v = iso(y, m, d);
          const off = v > max;
          return (
            <button key={v} type="button" disabled={off} aria-pressed={v === value} aria-label={v}
              className={cx('dp-d', v === value && 'on', v === today && 'today')} onClick={() => { haptic(8); onPick(v); }}>{d}</button>
          );
        })}
      </div>
      <label className="dp-type">
        <span>Or type or pick any date</span>
        <input type="date" className="input" value={value} max={max} onChange={(e) => e.target.value && onPick(e.target.value)} aria-label="Type a date" />
      </label>
    </div>
  );
}

/** A visible date row that opens the DatePanel right under it. Works the same on every phone and desktop. */
export function DateField({ label = 'Date', value, today, onChange }: { label?: string; value: string; today: string; onChange: (iso: string) => void }) {
  const [open, setOpen] = useState(false);
  const text = value === today ? 'Today' : value === addDays(today, -1) ? 'Yesterday' : fmtDate(value, true);
  return (
    <div className="df">
      <button type="button" className={cx('df-b', open && 'open')} aria-expanded={open} onClick={() => { haptic(6); setOpen(!open); }}>
        <span className="df-i"><Calendar size={18} /></span>
        <span className="df-t"><em>{label}</em><b>{text}{value !== today && value !== addDays(today, -1) ? '' : `, ${fmtDate(value, true)}`}</b></span>
        <ChevronDown size={18} className={cx('qa-chev', open && 'up')} />
      </button>
      {open && <DatePanel value={value} today={today} onPick={(v) => { onChange(v); setOpen(false); }} />}
    </div>
  );
}
