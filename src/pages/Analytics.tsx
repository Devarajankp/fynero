import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { BarChart3, CalendarDays, Calculator, ChevronDown, CreditCard, Landmark, PieChart, Sprout, TrendingDown, TrendingUp, Users, Zap, ArrowUp, ArrowDown, type LucideIcon } from 'lucide-react';
import { useStore } from '../data/store';
import { useDerived } from '../data/derived';
import { buildInsights, byAccount, byCategory, byDay, byMonth, forOthers, incomeTotal, ownShare, periodLabel, periodOf, savingsRows, shiftPeriod, spendRows, sum, topMerchants, type Period, type PeriodKind } from '../lib/analytics';
import { daysInMonth, fmtMonthYear, monthName } from '../lib/dates';
import { catOf } from '../lib/categories';
import { accentOf } from '../lib/cardLooks';
import { fmtPct, currencySymbol } from '../lib/format';
import { Bars } from '../components/charts';
import { AnalyticsCalendar, useNextBill } from '../components/AnalyticsCalendar';
import { Empty, Money, PageBand, Seg, vars } from '../components/ui';

const ICONS: Record<string, LucideIcon> = { sprout: Sprout, up: TrendingUp, down: TrendingDown, pie: PieChart, zap: Zap, calc: Calculator, calendar: CalendarDays, users: Users };
const TONE = { good: 'var(--good)', warn: 'var(--warn)', bad: 'var(--bad)', info: 'var(--info)' } as const;
type Tab = 'spend' | 'cal';
type Src = 'credit' | 'savings';

/** Short form for chart labels only (62.4k). Every other amount in the app is shown in full. */
const kfmt = (n: number, hide: boolean) => (hide ? '•••' : n <= 0 ? '–' : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n)));

/** Month / year picker: a pill on the band with a native list on top, so it works well on phones. */
export function PeriodPill({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: { v: string; label: string }[] }) {
  const cur = options.find((o) => o.v === value);
  return (
    <label className="band-pill period-pill">
      <span>{cur?.label ?? value}</span><ChevronDown size={16} />
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Choose month">
        {options.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
      </select>
    </label>
  );
}

export function Analytics() {
  const { txns, today, settings } = useStore();
  const d = useDerived();
  const [tab, setTab] = useState<Tab>('spend');
  const [src, setSrc] = useState<Src>('credit');
  const [p, setP] = useState<Period>(periodOf('month', today));
  const [calMonth, setCalMonth] = useState(today.slice(0, 7));
  const next = useNextBill();
  const kind: PeriodKind = p.kind;
  const isNow = p.key === periodOf(kind, today).key;

  // first month with any entry, so the picker never offers empty history
  const firstMonth = useMemo(() => txns.reduce((m, t) => (t.date < m ? t.date : m), today).slice(0, 7), [txns, today]);
  const monthOptions = useMemo(() => {
    const out: { v: string; label: string }[] = [];
    let [y, m] = today.slice(0, 7).split('-').map(Number);
    for (let i = 0; i < 60; i++) {
      const key = `${y}-${String(m).padStart(2, '0')}`;
      out.push({ v: key, label: `${monthName(m)} ${y}` });
      if (key <= firstMonth) break;
      m--; if (m === 0) { m = 12; y--; }
    }
    const years = [...new Set(out.map((o) => o.v.slice(0, 4)))].map((y) => ({ v: y, label: `Whole of ${y}` }));
    return [...out, ...years];
  }, [today, firstMonth]);
  const calOptions = useMemo(() => {
    const out: { v: string; label: string }[] = [];
    let [y, m] = today.slice(0, 7).split('-').map(Number);
    m -= 6; while (m < 1) { m += 12; y--; }
    for (let i = 0; i < 19; i++) { out.push({ v: `${y}-${String(m).padStart(2, '0')}`, label: `${monthName(m)} ${y}` }); m++; if (m > 12) { m = 1; y++; } }
    return out;
  }, [today]);

  const m = useMemo(() => {
    const rows = spendRows(txns, d.accMap, p);
    const prevRows = spendRows(txns, d.accMap, shiftPeriod(p, -1));
    const total = sum(rows), prev = sum(prevRows);
    const cats = byCategory(rows);
    const top = cats.slice(0, 6);
    const rest = cats.slice(6).reduce((s, c) => s + c.amount, 0);
    const slices = top.map((c, i) => ({ label: c.category, value: c.amount, color: `var(--ac-${i + 1})` }));
    if (rest > 0) slices.push({ label: 'Everything else', value: rest, color: 'var(--ac-0)' });
    const trend = [4, 3, 2, 1, 0].map((k) => { const q = shiftPeriod(p, -k); return { key: q.key, value: sum(spendRows(txns, d.accMap, q)) }; });
    const days = kind === 'month' ? byDay(rows, p.key) : [];
    const months = kind === 'year' ? byMonth(rows) : [];
    const elapsed = kind === 'month' ? (isNow ? Number(today.slice(8, 10)) : daysInMonth(Number(p.key.slice(0, 4)), Number(p.key.slice(5, 7)))) : (isNow ? Number(today.slice(5, 7)) : 12);
    return {
      rows, total, prev, cats, slices, trend, days, months, others: forOthers(rows), income: incomeTotal(txns, d.accMap, p),
      avg: total / Math.max(1, elapsed), accounts: byAccount(rows), merchants: topMerchants(rows), count: rows.filter((r) => r.amount > 0).length,
      insights: buildInsights({ p, today, rows, prevRows, accounts: d.accMap })
    };
  }, [txns, d.accMap, p, today, kind, isNow]);

  const hasSavings = settings.features.savings && d.accMap.size > 0 && [...d.accMap.values()].some((a) => a.kind === 'savings' && !a.archived);
  const sv = useMemo(() => {
    if (src !== 'savings') return null;
    const out = savingsRows(txns, d.accMap, p, 'out'), inn = savingsRows(txns, d.accMap, p, 'in');
    const total = sum(out), came = sum(inn);
    const own = ownShare(out), others = forOthers(out), mineTotal = sum(own);
    const cats = byCategory(own);
    const top = cats.slice(0, 6);
    const rest = cats.slice(6).reduce((s, c) => s + c.amount, 0);
    const slices = top.map((c, i) => ({ label: c.category, value: c.amount, color: `var(--ac-${i + 1})` }));
    if (rest > 0) slices.push({ label: 'Everything else', value: rest, color: 'var(--ac-0)' });
    const series = (dir: 'out' | 'in') => [4, 3, 2, 1, 0].map((k) => { const q = shiftPeriod(p, -k); return { key: q.key, value: sum(savingsRows(txns, d.accMap, q, dir)) }; });
    const prev = sum(savingsRows(txns, d.accMap, shiftPeriod(p, -1), 'out'));
    return {
      out, total, came, prev, slices, others, mineTotal, trendOut: series('out'), trendIn: series('in'),
      days: kind === 'month' ? byDay(out, p.key) : [], months: kind === 'year' ? byMonth(out) : [],
      accounts: byAccount(out), merchants: topMerchants(out), count: out.length
    };
  }, [src, txns, d.accMap, p, kind]);

  const delta = m.prev > 0 ? (m.total - m.prev) / m.prev : null;
  const mine = m.total - m.others;
  const prevName = kind === 'month' ? monthName(Number(shiftPeriod(p, -1).key.slice(5, 7))) : shiftPeriod(p, -1).key;
  const label = kind === 'month' ? fmtMonthYear(p.key).split(' ')[0] : p.key;

  const band = tab === 'spend' && src === 'savings' && sv
    ? { label: `Money out in ${label}`, amount: <Money v={sv.total} />, aside: <span className="band-chip"><ArrowDown size={14} /> In <Money v={sv.came} /></span>,
      pill: <PeriodPill value={p.key} onChange={(v) => setP(v.length === 4 ? { kind: 'year', key: v } : { kind: 'month', key: v })} options={monthOptions} /> }
    : tab === 'spend'
    ? { label: `Spent in ${label}`, amount: <Money v={m.total} />, aside: delta != null ? <span className="band-chip">{delta >= 0 ? <ArrowUp size={14} /> : <ArrowDown size={14} />} {fmtPct(Math.abs(delta), 1)} vs {prevName}</span> : null,
      pill: <PeriodPill value={p.key} onChange={(v) => setP(v.length === 4 ? { kind: 'year', key: v } : { kind: 'month', key: v })} options={monthOptions} /> }
    : { label: next ? `Next bill due, ${next.name}` : 'No bill due right now', amount: <Money v={next?.amount ?? 0} />, aside: next ? <span className="band-chip"><CalendarDays size={14} /> {next.when}</span> : null,
      pill: <PeriodPill value={calMonth} onChange={setCalMonth} options={calOptions} /> };

  return (
    <div className="page insights">
      <PageBand title="Analytics" label={band.label} amount={band.amount} aside={band.aside} right={band.pill}>
        <Seg<Tab> value={tab} onChange={setTab} options={[{ v: 'spend', label: <><BarChart3 size={16} /> Spending</> }, { v: 'cal', label: <><CalendarDays size={16} /> Calendar</> }]} />
      </PageBand>

      {tab === 'spend' && hasSavings && (
        <div className="an-src"><Seg<Src> value={src} onChange={setSrc} options={[{ v: 'credit', label: <><CreditCard size={16} /> Credit cards</> }, { v: 'savings', label: <><Landmark size={16} /> Savings accounts</> }]} /></div>
      )}

      {tab === 'cal' && <AnalyticsCalendar month={calMonth} setMonth={setCalMonth} />}

      {tab === 'spend' && src === 'savings' && sv && (sv.out.length === 0 && sv.came <= 0 ? (
        <div className="panel"><Empty icon={<Landmark size={22} />} title="Nothing in your savings accounts">Pick another month or add a credit or debit.</Empty></div>
      ) : (
        <div className="an-grid">
          {sv.out.length > 0 && <CategoryCard slices={sv.slices} total={sv.mineTotal} />}
          {sv.out.length > 0 && (
            <div className="an-card">
              <div className="an-h"><b>Your spend and other people’s</b></div>
              <div className="an-facts three">
                <div><span>Your spend</span><b><Money v={sv.mineTotal} /></b></div>
                <div><span>For others</span><b style={{ color: sv.others > 0 ? 'var(--warn)' : undefined }}><Money v={sv.others} /></b></div>
                <div><span>Went out</span><b><Money v={sv.total} /></b></div>
              </div>
              <p className="an-note">The chart above shows only what you spent yourself. Money paid for other people, and moves between your own accounts, are not counted in it.</p>
            </div>
          )}
          <div className="an-card">
            <div className="an-h"><b>In and out</b></div>
            <div className="an-facts three">
              <div><span>Came in</span><b className="pos"><Money v={sv.came} /></b></div>
              <div><span>Went out</span><b><Money v={sv.total} /></b></div>
              <div><span>Net</span><b style={{ color: sv.came - sv.total >= 0 ? 'var(--good)' : 'var(--bad)' }}><Money v={sv.came - sv.total} /></b></div>
            </div>
            <p className="an-note">{sv.came - sv.total >= 0 ? 'More came in than went out in this period.' : 'More went out than came in in this period.'}{sv.prev > 0 ? ` Last ${kind} you spent ` : ''}{sv.prev > 0 && <Money v={sv.prev} />}{sv.prev > 0 ? '.' : ''}</p>
          </div>
          <TrendCard trend={sv.trendOut} kind={kind} title="Money out" />
          <TrendCard trend={sv.trendIn} kind={kind} title="Money in" />
          <CardsCard accounts={sv.accounts} title="By account" />
          {sv.out.length > 0 && (
            <div className="an-card">
              <div className="an-h"><b>{kind === 'month' ? 'Day by day' : 'Month by month'}</b><span>touch a bar</span></div>
              {kind === 'month'
                ? <Bars values={sv.days} labels={sv.days.map((_, i) => String(i + 1))} unit={(i) => `${i + 1} ${monthName(Number(p.key.slice(5, 7)))}`} />
                : <Bars values={sv.months} labels={sv.months.map((_, i) => monthName(i + 1))} highlight={sv.months.indexOf(Math.max(...sv.months))} unit={(i) => `${monthName(i + 1)} ${p.key}`} />}
            </div>
          )}
          {sv.merchants.length > 0 && (
            <div className="an-card flush">
              <div className="an-h pad"><b>Biggest payments</b></div>
              {sv.merchants.map((x, i) => (
                <div key={x.name} className="an-ins">
                  <span className="an-ins-i num" style={vars({ '--c': 'var(--ink2)' })}>{i + 1}</span>
                  <div><b>{x.name}</b><span>{x.count} time{x.count > 1 ? 's' : ''}</span></div>
                  <b className="an-end"><Money v={x.amount} /></b>
                </div>
              ))}
            </div>
          )}
          <p className="an-foot">Moves between your own accounts are not counted.</p>
        </div>
      ))}

      {tab === 'spend' && src === 'credit' && (m.total <= 0 && m.rows.length === 0 ? (
        <div className="panel"><Empty icon={<BarChart3 size={22} />} title="No spending in this period">Pick another month or add a transaction.</Empty></div>
      ) : (
        <div className="an-grid">
          <CategoryCard slices={m.slices} total={m.total} />
          <TrendCard trend={m.trend} kind={kind} />
          {m.others > 0 && <WhoseCard mine={mine} others={m.others} total={m.total} />}
          <CardsCard accounts={m.accounts} />

          <div className="an-card">
            <div className="an-h"><b>{kind === 'month' ? 'Day by day' : 'Month by month'}</b><span>touch a bar</span></div>
            {kind === 'month'
              ? <Bars values={m.days} labels={m.days.map((_, i) => String(i + 1))} unit={(i) => `${i + 1} ${monthName(Number(p.key.slice(5, 7)))}`} />
              : <Bars values={m.months} labels={m.months.map((_, i) => monthName(i + 1))} highlight={m.months.indexOf(Math.max(...m.months))} unit={(i) => `${monthName(i + 1)} ${p.key}`} />}
            <div className="an-facts">
              <div><span>{kind === 'month' ? 'Per day' : 'Per month'}</span><b><Money v={m.avg} /></b></div>
              <div><span>Purchases</span><b>{m.count}</b></div>
              <div><span>Biggest</span><b><Money v={Math.max(0, ...m.rows.map((r) => r.amount))} /></b></div>
            </div>
          </div>

          {settings.features.savings && m.income > 0 && (
            <div className="an-card">
              <div className="an-h"><b>Income and spending</b></div>
              <div className="an-facts three">
                <div><span>Came in</span><b className="pos"><Money v={m.income} /></b></div>
                <div><span>Spent</span><b><Money v={m.total} /></b></div>
                <div><span>Left over</span><b style={{ color: m.income - m.total >= 0 ? 'var(--good)' : 'var(--bad)' }}><Money v={m.income - m.total} /></b></div>
              </div>
              <p className="an-note">{m.income - m.total >= 0 ? `You kept about ${fmtPct((m.income - m.total) / m.income)} of what came in.` : 'You spent more than came into your savings accounts in this period.'}</p>
            </div>
          )}

          <div className="an-card flush">
            <div className="an-h pad"><b>What stands out</b></div>
            {m.insights.map((i, k) => {
              const Icon = ICONS[i.icon] ?? PieChart;
              return (
                <div key={k} className="an-ins">
                  <span className="an-ins-i" style={vars({ '--c': TONE[i.tone] })}><Icon size={18} /></span>
                  <div><b>{i.title}</b><span>{i.text}</span></div>
                </div>
              );
            })}
          </div>

          {m.merchants.length > 0 && (
            <div className="an-card flush">
              <div className="an-h pad"><b>Top places</b></div>
              {m.merchants.map((x, i) => (
                <div key={x.name} className="an-ins">
                  <span className="an-ins-i num" style={vars({ '--c': 'var(--ink2)' })}>{i + 1}</span>
                  <div><b>{x.name}</b><span>{x.count} time{x.count > 1 ? 's' : ''}</span></div>
                  <b className="an-end"><Money v={x.amount} /></b>
                </div>
              ))}
            </div>
          )}
          <p className="an-foot">Bill payments and transfers between your own accounts are not counted as spending.</p>
        </div>
      ))}
    </div>
  );
}

/* ---- By category: donut + legend ---- */
function CategoryCard({ slices, total }: { slices: { label: string; value: number; color: string }[]; total: number }) {
  const hide = useStore((s) => s.settings.hideAmounts);
  const [sel, setSel] = useState<number | null>(null);
  const size = 98, stroke = 17, r = (size - stroke) / 2, c = 2 * Math.PI * r;
  let acc = 0;
  const active = sel != null ? slices[sel] : null;
  return (
    <div className="an-card">
      <div className="an-h"><b>By category</b><span>{slices.length} categor{slices.length === 1 ? 'y' : 'ies'}</span></div>
      <div className="an-cat">
        <div className="an-donut" style={{ width: size, height: size }}>
          <svg width={size} height={size} role="img" aria-label="Spending by category" viewBox={`0 0 ${size} ${size}`}>
            <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
              {slices.map((s, i) => {
                const len = (s.value / (total || 1)) * c, gap = slices.length > 1 ? 2.5 : 0, off = acc;
                acc += len;
                return <motion.circle key={s.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={s.color} strokeWidth={sel === i ? stroke + 4 : stroke}
                  strokeDasharray={`${Math.max(0, len - gap)} ${c}`} strokeDashoffset={-off} initial={{ opacity: 0 }} animate={{ opacity: sel == null || sel === i ? 1 : 0.35 }} transition={{ delay: i * 0.05, duration: 0.5 }}
                  style={{ cursor: 'pointer', transition: 'stroke-width .2s' }} onClick={() => setSel(sel === i ? null : i)} />;
              })}
            </g>
          </svg>
          <div className="an-donut-c"><b>{hide ? `${currencySymbol()}•••` : `${currencySymbol()}${kfmt(active ? active.value : total, false)}`}</b><span>{active ? active.label : 'spent'}</span></div>
        </div>
        <div className="an-legend">
          {slices.map((s, i) => (
            <button key={s.label} className="an-leg" style={{ opacity: sel == null || sel === i ? 1 : 0.45 }} onClick={() => setSel(sel === i ? null : i)} aria-pressed={sel === i}>
              <i style={{ background: s.color }} /><span className="ell">{s.label}</span><b><Money v={s.value} decimals={2} /></b><em>{fmtPct(s.value / (total || 1))}</em>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---- Last 5 months ---- */
function TrendCard({ trend, kind, title }: { trend: { key: string; value: number }[]; kind: PeriodKind; title?: string }) {
  const hide = useStore((s) => s.settings.hideAmounts);
  const max = Math.max(1, ...trend.map((t) => t.value));
  return (
    <div className="an-card">
      <div className="an-h"><b>{title ? `${title}, last 5 ${kind === 'month' ? 'months' : 'years'}` : `Last 5 ${kind === 'month' ? 'months' : 'years'}`}</b><span>{currencySymbol()} thousands</span></div>
      <div className="an-trend" role="img" aria-label={`Spending over the last 5 ${kind === 'month' ? 'months' : 'years'}`}>
        {trend.map((t, i) => {
          const last = i === trend.length - 1;
          return (
            <div key={t.key} className={last ? 'on' : ''}>
              <span className="v">{kfmt(t.value, hide)}</span>
              <div className="col"><motion.i initial={{ height: 0 }} animate={{ height: `${Math.max(4, (t.value / max) * 100)}%` }} transition={{ delay: 0.1 + i * 0.06, duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }} /></div>
              <span className="l">{kind === 'month' ? monthName(Number(t.key.slice(5, 7))) : t.key}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---- Whose spends ---- */
function WhoseCard({ mine, others, total }: { mine: number; others: number; total: number }) {
  return (
    <div className="an-card">
      <div className="an-h"><b>Whose spends</b></div>
      <div className="an-split"><i className="a" style={{ width: `${(mine / total) * 100}%` }} /><i className="b" /></div>
      <div className="an-split-l">
        <div><span><i className="a" />Your own, {fmtPct(mine / total)}</span><b><Money v={mine} decimals={2} /></b></div>
        <div className="r"><span><i className="b" />For others, {fmtPct(others / total)}</span><b><Money v={others} decimals={2} /></b></div>
      </div>
    </div>
  );
}

/* ---- By card ---- */
function CardsCard({ accounts, title = 'By card' }: { accounts: ReturnType<typeof byAccount>; title?: string }) {
  const settings = useStore((s) => s.settings);
  const [all, setAll] = useState(false);
  const shown = all ? accounts : accounts.slice(0, 4);
  const max = accounts[0]?.amount || 1;
  if (!accounts.length) return null;
  return (
    <div className="an-card">
      <div className="an-h"><b>{title}</b>{accounts.length > 4 && <button onClick={() => setAll(!all)}>{all ? 'Show less' : `+ ${accounts.length - 4} more`}</button>}</div>
      <div className="an-cards">
        {shown.map((a) => (
          <div key={a.account.id} className="an-cr">
            <span className="n ell">{a.account.name || a.account.bank}</span>
            <span className="bar"><motion.i style={vars({ '--c': accentOf(a.account, settings) })} initial={{ width: 0 }} animate={{ width: `${Math.max(3, (a.amount / max) * 100)}%` }} transition={{ duration: 0.7, ease: [0.2, 0.8, 0.2, 1] }} /></span>
            <b><Money v={a.amount} decimals={2} /></b>
          </div>
        ))}
      </div>
    </div>
  );
}
