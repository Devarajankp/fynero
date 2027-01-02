import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CreditCard as CardIcon, Download, FileText, Landmark, Link2, Minus, Pencil, Plus, Receipt, Search, SearchX, Settings2, WalletCards
} from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { useHomeKind } from '../data/homeKind';
import { useDerived } from '../data/derived';
import type { Account, SortKey, Txn } from '../data/types';
import { statementHistory, txnsInStatement, usageColor, usageLabel, usageOf, type CardState, type GroupState, type SavingsState } from '../lib/cycle';
import { cardPhase, clockColor, countdown, phaseInfo, phaseOf, phaseText, remaining } from '../lib/billstate';
import { sortCards } from '../lib/order';
import { diffDays, fmtDate } from '../lib/dates';
import { fmtMoney } from '../lib/format';
import { exportPdf, exportStatementPdf } from '../lib/pdf';
import { Deck } from '../components/Deck';
import { CardPopout } from '../components/CardPopout';
import { AllCards } from '../components/AllCards';
import { CardSwitch } from '../components/CardSwitch';
import { HomeBand } from '../components/HomeBand';
import { DeskBand } from '../components/DeskBand';
import { MiniCard } from '../components/CreditCard';
import { useDesktopShell } from '../lib/useShell';
import { TxnRow, isCredit } from '../components/TxnRow';
import { STMT_LABEL } from '../components/StatementSheet';
import { InstallBanner } from '../components/NativeBits';
import { forLabel } from '../lib/shares';
import { splitByPerson } from '../lib/split';
import { CountUp, Empty, Money, Pill, Seg, SharedBar, UsageBar, cx, vars } from '../components/ui';

type Kind = 'credit' | 'savings';
type View = 'unbilled' | 'billed' | 'all' | 'payments' | 'credits' | 'debits';
const defaultView = (k: Kind): View => (k === 'credit' ? 'unbilled' : 'all');

function badge(a: Account, st?: CardState) {
  if (a.kind === 'savings') return <span className="pill" style={{ background: 'rgba(0,0,0,.38)', color: '#fff' }}>Savings</span>;
  if (!st) return null;
  return (
    <span className="pill" style={{ background: 'rgba(0,0,0,.42)', color: '#fff' }}>
      <span className="dot" style={vars({ '--c': cardPhase(st).color })} />{phaseText(st)}
    </span>
  );
}

export function Home() {
  const { accounts, selectedId, setSelected, settings, updateSettings } = useStore();
  const open = useUI((s) => s.open);
  const d = useDerived();
  const [savSort, setSavSort] = useState<SortKey>('manual');
  const pop = useUI((s) => s.pop?.id ?? null);
  const setPop = useUI((s) => s.setPop);
  const sheetOpen = useUI((s) => !!s.sheet);
  const [all, setAll] = useState(false);

  const live = useMemo(() => accounts.filter((a) => !a.archived), [accounts]);
  // credit cards: unpaid bills by due date first, then by the day the next statement is generated (change it from the card picker)
  const credit = useMemo(() => sortCards(live.filter((a) => a.kind === 'credit'), d.states, settings.deckSort), [live, settings.deckSort, d.states]);
  const savingsList = useMemo(() => (settings.features.savings ? sortCards(live.filter((a) => a.kind === 'savings'), d.states, savSort === 'name' ? 'name' : 'manual') : []), [live, settings.features.savings, savSort, d.states]);

  const { kind, set: setKind } = useHomeKind();
  const list = kind === 'credit' ? credit : savingsList;
  const idx = Math.max(0, list.findIndex((a) => a.id === selectedId));
  const acc = list[idx];
  const [view, setView] = useState<View>(defaultView(kind));

  // keep the selected account in step with the switch (so "+" adds to what you are looking at)
  useEffect(() => { if (acc && acc.id !== selectedId) setSelected(acc.id); }, [acc, selectedId, setSelected]);
  // every card starts on the view that tracks what you are spending now
  useEffect(() => { setView(defaultView(kind)); }, [acc?.id, kind]);

  // Computer layout (wide window): three columns, a coloured band and left / right arrow keys to change card. Phones never take this path.
  const desk = useDesktopShell();
  const nCards = list.length;
  const [keyNote, setKeyNote] = useState('');
  useEffect(() => {
    if (!desk || nCards < 2) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (pop || all || useUI.getState().sheet || useStore.getState().locked) return;
      const el = e.target as HTMLElement | null;
      // leave the arrow keys alone where they already mean something (typing, tabs, sliders, lists); the card deck handles its own
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.closest('.deck, [role="tablist"], [role="slider"], [role="radiogroup"], [role="listbox"], [role="dialog"]'))) return;
      e.preventDefault();
      const to = Math.max(0, Math.min(nCards - 1, idx + (e.key === 'ArrowRight' ? 1 : -1)));
      if (to === idx) { setKeyNote(e.key === 'ArrowRight' ? 'This is the last card' : 'This is the first card'); return; }
      setSelected(list[to].id);
      const a = list[to];
      setKeyNote(`${a.bank} ${a.name}, card ${to + 1} of ${nCards}`);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [desk, nCards, idx, list, pop, all, setSelected]);

  const switchKind = (k: Kind) => setKind(k);

  const st = acc && acc.kind === 'credit' ? d.states.get(acc.id) : undefined;
  const sv = acc && acc.kind === 'savings' ? d.savings.get(acc.id) : undefined;

  const backFor = (a: Account) => {
    const s = d.states.get(a.id);
    const v = d.savings.get(a.id);
    if (a.kind === 'credit' && s) {
      const u = usageOf(a, s, d.groups.get(a.id));
      return { rows: [
        { label: u.shared ? 'Shared limit' : 'Limit', value: fmtMoney(u.limit) }, { label: u.shared ? 'Used (all)' : 'Used', value: fmtMoney(u.used) },
        { label: 'Available', value: fmtMoney(Math.max(0, u.available)) }, { label: 'Usage', value: `${Math.round(u.utilization * 100)}%` },
        { label: 'Statement', value: fmtDate(s.nextStmt) }, { label: 'Pay by', value: fmtDate(s.dueDate ?? s.nextDue) }
      ] };
    }
    return { rows: [{ label: 'Balance', value: fmtMoney(v?.balance ?? 0) }, { label: 'This month in', value: fmtMoney(v?.monthIn ?? 0) }, { label: 'This month out', value: fmtMoney(v?.monthOut ?? 0) }, { label: 'Account', value: `•••• ${a.last4}` }] };
  };

  if (!live.length) {
    return (
      <div className="page">
        <div className="panel"><Empty icon={<CardIcon size={22} />} title="Add your first card or account" action={
          <div className="stack" style={{ alignItems: 'center' }}>
            <div className="row wrap" style={{ justifyContent: 'center' }}>
              <button className="btn primary" onClick={() => open({ type: 'card', kind: 'credit' })}><Plus size={18} /> Credit card</button>
              <button className="btn" onClick={() => open({ type: 'card', kind: 'savings' })}><Plus size={18} /> Savings account</button>
            </div>
            <button className="btn ghost sm" onClick={() => open({ type: 'import' })}>or import a Fynero backup</button>
          </div>}>
          We only keep the last 4 digits. Never the full number, CVV or PIN.</Empty></div>
      </div>
    );
  }

  const sort: SortKey = kind === 'credit' ? settings.deckSort : savSort;
  const onSort = (k: SortKey) => { if (kind === 'credit') updateSettings({ deckSort: k }); else setSavSort(k); };
  const jumpToList = () => { try { if (!matchMedia('(min-width: 980px)').matches) document.getElementById('activity')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch { /* ignore */ } };

  const kindSwitch = settings.features.savings && (
    <Seg<Kind> className="big kind-sw" value={kind} onChange={switchKind} options={[
      { v: 'credit', label: <><CardIcon size={16} /> Credit cards <span className="tiny muted">{credit.length}</span></> },
      { v: 'savings', label: <><Landmark size={16} /> Savings <span className="tiny muted">{savingsList.length}</span></> }
    ]} />
  );

  const picker = list.length ? { list, index: idx, onPick: (i: number) => setSelected(list[i].id), states: d.states, savings: d.savings, groups: d.groups, sort, onSort } : null;
  const availableNow = acc ? (st ? Math.max(0, usageOf(acc, st, d.groups.get(acc.id)).available) : sv?.balance) : undefined;

  const leftCol = (part: 'all' | 'usage' | 'rest') => (acc && st
    ? <motion.div key={acc.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}>
        <CreditConsole part={part} acc={acc} st={st} group={d.groups.get(acc.id)} names={d.accMap} view={view} onView={(v) => { setView(v); jumpToList(); }} />
      </motion.div>
    : acc && sv
      ? <motion.div key={acc.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}>
          <SavingsConsole part={part} acc={acc} sv={sv} />
        </motion.div>
      : null);
  const deck = (
    <Deck accounts={list} index={idx} onIndex={(i) => setSelected(list[i].id)} badgeFor={(a) => badge(a, d.states.get(a.id))} backFor={backFor} onOpen={(a) => setPop(a.id)} onHold={() => setAll(true)} />
  );
  const switcher = <CardSwitch list={list} index={idx} onPick={(i) => setSelected(list[i].id)} states={d.states} savings={d.savings} groups={d.groups} sort={sort} onSort={onSort} />;

  return (
    <div className={cx('page fit home', desk && 'dh')}>
      <HomeBand picker={picker} available={availableNow} />
      {desk && list.length > 0 && <DeskBand picker={picker} available={availableNow} badge={acc ? badge(acc, st) : null} />}
      <InstallBanner />

      {list.length === 0 ? (
        <>
          {kindSwitch}
          <div className="panel">
            <Empty icon={<Landmark size={22} />} title="No savings account yet" action={<button className="btn primary" onClick={() => open({ type: 'card', kind: 'savings' })}><Plus size={18} /> Add savings account</button>}>
              Add one to see its balance, what came in and what went out. You can also pay credit-card bills from it.</Empty>
          </div>
        </>
      ) : desk ? (
        /* computer: card + usage | bills + actions + coming up | transactions. Narrower windows stack the first two in one scrolling column. */
        <div className="cols fit dh-cols">
          <div className="dh-left pane hid">
            <div className="dh-c1 stack">
              {deck}
              {switcher}
              {leftCol('usage')}
            </div>
            <div className="dh-c2 stack">
              {leftCol('rest')}
              <ComingUp accounts={credit} states={d.states} selectedId={acc?.id} onPick={(id) => { setKind('credit'); setSelected(id); }} />
            </div>
          </div>
          <div className="dh-c3 pane pane-r">
            {acc && <div id="activity" className="fill"><Activity key={acc.id} acc={acc} st={st} view={view} onView={setView} /></div>}
          </div>
          <div className="sr-only" aria-live="polite" role="status">{keyNote}</div>
        </div>
      ) : (
        <div className="cols two fit">
          {/* left: the card, the usage, the buttons, billed / unbilled and the bill clock. On a computer this side stays put. */}
          <div className="stack sticky tall pane hid" style={{ gap: 10 }}>
            {kindSwitch}
            {deck}
            <div className="only-d">{switcher}</div>
            {leftCol('all')}
          </div>

          {/* right: transactions and statements. Only the list inside scrolls. */}
          <div className="pane pane-r">
            {acc && <div id="activity" className="fill" style={{ scrollMarginTop: 72 }}><Activity key={acc.id} acc={acc} st={st} view={view} onView={setView} /></div>}
          </div>
        </div>
      )}
      <AnimatePresence>{pop && !sheetOpen && <CardPopout key={pop} id={pop} onClose={() => setPop(null)} />}</AnimatePresence>
      <AnimatePresence>{all && <AllCards accounts={list} index={idx} onPick={(i) => setSelected(list[i].id)} onClose={() => setAll(false)} />}</AnimatePresence>
    </div>
  );
}

/** "Coming up": every unpaid bill, soonest due date first. Click one to jump to that card. */
function ComingUp({ accounts, states, selectedId, onPick }: { accounts: Account[]; states: Map<string, CardState>; selectedId?: string; onPick: (id: string) => void }) {
  const rows = useMemo(() => accounts
    .map((a) => ({ a, s: states.get(a.id) }))
    .filter((r): r is { a: Account; s: CardState } => !!r.s && r.s.billedDue > 0.005 && r.s.dueDate != null)
    .sort((x, y) => (x.s.dueDate! < y.s.dueDate! ? -1 : x.s.dueDate! > y.s.dueDate! ? 1 : 0))
    .slice(0, 7), [accounts, states]);
  const total = rows.reduce((n, r) => n + r.s.billedDue, 0);
  return (
    <section className="coming" aria-label="Coming up">
      <div className="coming-h"><h2>Coming up</h2>{rows.length > 0 && <span>{rows.length} to pay · <Money v={total} /></span>}</div>
      {rows.length === 0 ? (
        <div className="coming-none"><Check size={16} strokeWidth={2.6} /> No bills waiting. You are all paid up.</div>
      ) : rows.map(({ a, s }) => {
        const i = phaseInfo(phaseOf(s));
        return (
          <button key={a.id} className={cx('coming-r', a.id === selectedId && 'on')} aria-label={`${a.bank} ${a.name}, due ${fmtDate(s.dueDate!)}`} onClick={() => onPick(a.id)}>
            <MiniCard acc={a} />
            <span className="coming-t"><b className="ell">{a.bank} {a.name}</b><small>Due {fmtDate(s.dueDate!)}</small></span>
            <span className="coming-v"><b className="num"><Money v={s.billedDue} /></b><em style={vars({ '--c': i.color })}>{countdown(s) || i.label}</em></span>
          </button>
        );
      })}
    </section>
  );
}

/* ---------------------------------------------------------------- credit card console */

function CreditConsole({ part = 'all', acc, st, group, names, view, onView }: { part?: 'all' | 'usage' | 'rest'; acc: Account; st: CardState; group?: GroupState; names: Map<string, Account>; view: View; onView: (v: View) => void }) {
  const open = useUI((s) => s.open);
  const u = usageOf(acc, st, group);
  const others = group ? group.members.filter((m) => m.id !== acc.id) : [];
  const othersUsed = others.reduce((n, m) => n + m.used, 0);
  const mine = group ? group.members.find((m) => m.id === acc.id)?.used ?? 0 : 0;
  const pct = (n: number) => (u.limit > 0 ? Math.max(0, Math.min(100, Math.round((n / u.limit) * 100))) : 0);
  const billedAmt = Math.max(0, st.billedDue);
  const unbilledAmt = Math.max(0, st.unbilled);
  const billedPct = pct(billedAmt), unbilledPct = pct(unbilledAmt);
  const usedPct = Math.round(u.utilization * 100);
  const freePct = Math.max(0, 100 - usedPct);

  // Billed ring: days left to pay. Green when paid, red inside 3 days or overdue, amber inside 10, otherwise calm slate.
  const owing = st.billedDue > 0.005 && st.dueDate != null && st.daysToDue != null;
  const paidUp = st.billedTotal > 0.005 && st.billedDue <= 0.005;
  const dueDays = owing ? st.daysToDue! : 0;
  const billedColor = paidUp ? 'var(--p-paid)' : !owing ? 'var(--p-unused)' : dueDays <= 3 ? 'var(--p-today)' : dueDays <= 10 ? 'var(--p-d3)' : 'var(--p-scheduled)';
  const billedLeft = owing ? remaining(Math.max(0, dueDays), acc.dueDays) : paidUp ? 1 : 0;
  const stmtLeft = remaining(st.daysToNextStmt, st.daysToNextStmt + st.daysSinceStmt);

  return (
    <section className="console2" aria-label={`${acc.bank} ${acc.last4} summary`}>
      {part !== 'rest' && <div className="usage2">
        <div className="u2-top">
          <div>
            <div className="u2-l">{group ? 'Shared limit left' : 'Available'}</div>
            <div className="num u2-amt"><CountUp v={Math.max(0, u.available)} /></div>
          </div>
          <div className="u2-r">
            <div className="u2-l">{usedPct}% used</div>
            <div className="u2-lim">Limit <Money v={u.limit} /></div>
          </div>
        </div>
        {group ? (
          <div className="u2-bar"><SharedBar mine={mine} others={othersUsed} limit={u.limit} /></div>
        ) : (
          <div className="u2-bar" role="progressbar" aria-valuenow={usedPct} aria-valuemin={0} aria-valuemax={100} aria-label="Credit used">
            <motion.i className="b" initial={{ width: 0 }} animate={{ width: `${billedPct}%` }} transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }} />
            <motion.i className="u" initial={{ width: 0 }} animate={{ width: `${unbilledPct}%` }} transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1], delay: 0.08 }} />
          </div>
        )}
        <div className="u2-key">
          <span><i className="b" />Billed <b>{billedPct}%</b></span>
          <span><i className="u" />Unbilled <b>{unbilledPct}%</b></span>
          <span><i className="f" />Free <b>{freePct}%</b></span>
        </div>
        {group && (
          <div className="cu-share" title={`Shared limit · ${group.name}`}>
            <Link2 size={13} /><b className="cu-share-n">{group.name}</b>
            <span><i className="me" />This card <b><Money v={mine} /></b></span>
            {others.map((m) => <span key={m.id}><i className="oth" />{names.get(m.id)?.name || names.get(m.id)?.bank} <b><Money v={m.used} /></b></span>)}
          </div>
        )}
      </div>}

      {part !== 'usage' && <div className="tiles2">
        <div className={cx('tile2', view === 'billed' && 'on')} style={vars({ '--c': billedColor })}>
          <button className="t2-main" onClick={() => onView('billed')} aria-pressed={view === 'billed'}>
            <span className="t2-l">Billed</span>
            <Ring pct={billedLeft} color={billedColor}>{paidUp ? <Check size={14} strokeWidth={3} /> : owing ? (dueDays < 0 ? '!' : `${dueDays}d`) : '–'}</Ring>
            <span className="t2-v"><Money v={st.billedDue} /></span>
            <BilledDue st={st} />
          </button>
          <button className="t2-edit" aria-label="Change due date" onClick={() => open({ type: 'stmtEdit', accountId: acc.id, cycle: st.lastKey })}><Pencil size={12} /></button>
        </div>
        <div className={cx('tile2', view === 'unbilled' && 'on')} style={vars({ '--c': 'var(--a)' })}>
          <button className="t2-main" onClick={() => onView('unbilled')} aria-pressed={view === 'unbilled'}>
            <span className="t2-l">Unbilled</span>
            <Ring pct={stmtLeft} color="var(--a)">{`${st.daysToNextStmt}d`}</Ring>
            <span className="t2-v"><Money v={st.unbilled} /></span>
            <span className="t2-s">Next stmt <b>{fmtDate(st.nextStmt)}</b></span>
          </button>
          <button className="t2-edit" aria-label="Change statement date" onClick={() => open({ type: 'stmtEdit', accountId: acc.id, cycle: st.nextKey })}><Pencil size={12} /></button>
        </div>
      </div>}

      {part !== 'usage' && <div className="acts2">
        <button className="a2 primary" onClick={() => open({ type: 'add', accountId: acc.id })}><span><Plus /></span>Add spend</button>
        <button className="a2" onClick={() => open({ type: 'payBill', accountId: acc.id, cycle: st.lastKey })}><span><Check /></span>Mark paid</button>
        <button className="a2" onClick={() => open({ type: 'statements', accountId: acc.id })}><span><Receipt /></span>Statement</button>
        <button className="a2" onClick={() => open({ type: 'card', id: acc.id })}><span><Settings2 /></span>Card</button>
      </div>}
    </section>
  );
}

/** A small countdown ring: the arc is how much of the time is still left; the centre says how many days. */
function Ring({ pct, color, children }: { pct: number; color: string; children: React.ReactNode }) {
  const r = 15, c = 2 * Math.PI * r;
  return (
    <span className="ring" style={vars({ '--c': color })}>
      <svg viewBox="0 0 38 38" aria-hidden>
        <circle cx="19" cy="19" r={r} className="ring-bg" />
        <motion.circle cx="19" cy="19" r={r} className="ring-fg" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - Math.max(0, Math.min(1, pct))) }} transition={{ duration: 1, ease: [0.2, 0.8, 0.2, 1] }} />
      </svg>
      <b>{children}</b>
    </span>
  );
}

/** Due date line inside the Billed tile. Stays visible after the due date has passed, as "overdue". */
function BilledDue({ st }: { st: CardState }) {
  if (!(st.billedDue > 0.005) || st.dueDate == null || st.daysToDue == null) return <span className="t2-s">{st.billedTotal > 0.005 ? 'All paid' : 'No bill yet'}</span>;
  const d = st.daysToDue;
  const hot = d < 0 ? `Overdue ${Math.abs(d)}d` : d === 0 ? 'Due today' : `Due ${fmtDate(st.dueDate)}`;
  return <span className="t2-s"><b className={cx('due2', d <= 3 && 'hot')}>{hot}</b></span>;
}

/* ---------------------------------------------------------------- savings console */

function SavingsConsole({ part = 'all', acc, sv }: { part?: 'all' | 'usage' | 'rest'; acc: Account; sv: SavingsState }) {
  const [more, setMore] = useState(false);
  const open = useUI((s) => s.open);
  const today = useStore((s) => s.today);
  // Everything below is THIS month only. Opening = what the account held on the 1st.
  const opening = sv.balance - (sv.monthIn - sv.monthOut);
  const mon = MONTH_SHORT[Number(today.slice(5, 7)) - 1];
  return (
    <section className="console2" aria-label={`${acc.bank} ${acc.last4} summary`}>
      {part !== 'rest' && <div className="usage2 sv2">
        <div className="u2-top">
          <div>
            <div className="u2-l">Balance</div>
            <div className="num u2-amt"><CountUp v={sv.balance} /></div>
          </div>
          <span className="net-pill neg" title="What you spent this month from this account. Money paid for other people and transfers between your own accounts are not counted.">
            You spent <Money v={sv.monthOwn} /> in {mon}
          </span>
        </div>
        <div className="sv-row">
          <div><span>Opening 1 {mon}</span><b className="num"><Money v={opening} /></b></div>
          <div><span>Credits in {mon}</span><b className="num amt-pos">+<Money v={sv.monthIn} /></b></div>
          <div><span>Debits in {mon}</span><b className="num amt-neg">−<Money v={sv.monthOut} /></b></div>
        </div>
        {(sv.monthLent > 0.005 || sv.monthMoved > 0.005) && (
          <div className="sv-more">
            <button type="button" className="sv-tog" aria-expanded={more} onClick={() => setMore(!more)}>
              {more ? 'Hide details' : 'Spend details'} <ChevronDown size={14} className={cx('sv-chev', more && 'up')} />
            </button>
            {more && (
              <div className="sv-note">
                {sv.monthLent > 0.005 && <span>Paid for others <b className="num"><Money v={sv.monthLent} /></b></span>}
                {sv.monthMoved > 0.005 && <span>Moved between your accounts <b className="num"><Money v={sv.monthMoved} /></b></span>}
                <i>Not counted in your spend. <button type="button" className="sv-link" onClick={() => useUI.getState().go('analytics')}>See Analytics</button></i>
              </div>
            )}
          </div>
        )}
      </div>}

      {part !== 'usage' && <div className="acts2">
        <button className="a2 primary" onClick={() => open({ type: 'add', accountId: acc.id, kind: 'income' })}><span><Plus /></span>Credit</button>
        <button className="a2 debit" onClick={() => open({ type: 'add', accountId: acc.id, kind: 'expense' })}><span><Minus /></span>Debit</button>
        <button className="a2" onClick={() => open({ type: 'savStatement', accountId: acc.id })}><span><FileText /></span>Statement</button>
        <button className="a2" onClick={() => open({ type: 'card', id: acc.id })}><span><Landmark /></span>Account</button>
      </div>}
    </section>
  );
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* ---------------------------------------------------------------- transactions */

function Activity({ acc, st, view, onView }: { acc: Account; st?: CardState; view: View; onView: (v: View) => void }) {
  const open = useUI((s) => s.open);
  const { txns, tags, statements, today, toast } = useStore();
  const d = useDerived();
  const [q, setQ] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [cyc, setCyc] = useState(0);
  const [limit, setLimit] = useState(5);
  const desk = useDesktopShell();
  const isCreditCard = acc.kind === 'credit';

  const history = useMemo(() => (isCreditCard ? statementHistory(acc, txns, today, 36, statements) : []), [acc, txns, today, isCreditCard, statements]);
  const mine = useMemo(() => txns.filter((t) => t.accountId === acc.id && t.date <= today), [txns, acc.id, today]);
  const row = view === 'billed' ? history[Math.min(cyc, history.length - 1)] : undefined;

  const rows: Txn[] = useMemo(() => {
    let r = mine;
    if (isCreditCard && st) {
      if (view === 'unbilled') r = txnsInStatement(acc, txns, today, statements, st.nextKey).inBill;
      else if (view === 'billed') r = row ? txnsInStatement(acc, txns, today, statements, row.key).inBill : [];
    }
    if (view === 'payments' || view === 'credits') r = mine.filter((t) => t.type !== 'expense');
    if (view === 'debits') r = mine.filter((t) => t.type === 'expense');
    if (q.trim()) {
      const k = q.trim().toLowerCase();
      const nameMap = new Map([...d.tagMap].map(([id, g]) => [id, g.name] as [string, string]));
      r = r.filter((t) => `${t.description} ${t.category} ${t.note} ${forLabel(t, nameMap)}`.toLowerCase().includes(k));
    }
    return [...r].sort((a, b) => (a.date === b.date ? (a.createdAt < b.createdAt ? 1 : -1) : a.date < b.date ? 1 : -1));
  }, [mine, view, q, st, row, acc, txns, isCreditCard, d.tagMap, statements, today]);

  const out = rows.filter((t) => !isCredit(t)).reduce((s, t) => s + t.amount, 0);
  const inn = rows.filter(isCredit).reduce((s, t) => s + t.amount, 0);
  const shown = rows.slice(0, limit);
  const longList = limit > 5 && rows.length > 5; // the list is opened and there is something more than the first five to show
  const people = useMemo(() => {
    if (!(view === 'billed' && row)) return [];
    const sp = splitByPerson(rows, d.tagMap);
    return [...sp.people.map((p) => ({ id: p.id, name: p.name, color: p.color, amount: p.amount })), ...(sp.self > 0.005 ? [{ id: 'self', name: 'Self', color: 'var(--muted)', amount: sp.self }] : [])];
  }, [view, row, rows, d.tagMap]);
  const peopleTotal = people.reduce((n, p) => n + p.amount, 0);

  const pdf = async () => {
    try {
      if (view === 'billed' && row) {
        const parts = txnsInStatement(acc, txns, today, statements, row.key);
        await exportStatementPdf({ account: acc, row, inBill: parts.inBill, paidAfter: parts.paidAfter, tags, today, owner: useStore.getState().settings.displayName });
      } else {
        const sum: [string, string][] = [['Entries', String(rows.length)], [isCreditCard ? 'Spent' : 'Debits', fmtMoney(out, { decimals: 2 })], [isCreditCard ? 'Received / paid' : 'Credits', fmtMoney(inn, { decimals: 2 })]];
        await exportPdf({ title: view === 'unbilled' ? 'Unbilled transactions' : 'Account activity', subtitle: `Generated ${fmtDate(today, true)}`, account: acc, txns: rows, tags, summary: sum, filename: `${acc.bank}-${acc.last4}-${view}-${today}`, owner: useStore.getState().settings.displayName });
      }
      toast('PDF downloaded');
    } catch (e) { toast('Could not create the PDF: ' + (e as Error).message, 'err'); }
  };

  const views: { v: View; label: string }[] = isCreditCard
    ? [{ v: 'unbilled', label: 'Unbilled' }, { v: 'billed', label: 'Billed' }, { v: 'all', label: 'All' }, { v: 'payments', label: 'Payments' }]
    : [{ v: 'all', label: 'All' }, { v: 'credits', label: 'Credits' }, { v: 'debits', label: 'Debits' }];
  const viewWord = views.find((x) => x.v === view)?.label.toLowerCase() ?? '';
  const dueIn = row ? diffDays(row.dueDate, today) : 0;
  const dueTxt = row && row.status !== 'paid' && row.status !== 'clear' ? (dueIn < 0 ? `Overdue ${-dueIn}d` : dueIn === 0 ? 'Due today' : `Due in ${dueIn} day${dueIn === 1 ? '' : 's'}`) : row ? STMT_LABEL[row.status] : '';
  const dueTone = row ? (dueIn < 0 && row.status !== 'paid' ? 'bad' : dueIn <= 3 && row.status !== 'paid' ? 'bad' : row.status === 'paid' || row.status === 'clear' ? 'good' : 'warn') : 'warn';

  return (
    <div className="actv">
      {view === 'billed' && row && (
        <div className="bsum">
          <div className="bsum-top">
            <button className="bsum-nav" aria-label="Older statement" disabled={cyc >= history.length - 1} onClick={() => setCyc(cyc + 1)}><ChevronLeft size={16} /></button>
            <button className="bsum-t" onClick={() => open({ type: 'statement', accountId: acc.id, stmtDate: row.stmtDate, cycle: row.key })}>Billed · statement {fmtDate(row.stmtDate)}</button>
            <button className="bsum-nav" aria-label="Newer statement" disabled={cyc === 0} onClick={() => setCyc(cyc - 1)}><ChevronRight size={16} /></button>
            <span className={cx('due-pill', dueTone)}>{dueTxt}</span>
          </div>
          <div className="bsum-amt num"><Money v={row.closing} /></div>
          {people.length > 0 && <>
            <div className="bsum-bar" role="img" aria-label="Split by person">{people.map((p) => <i key={p.id} style={{ flex: Math.max(p.amount, peopleTotal * 0.02), background: p.color }} />)}</div>
            <div className="bsum-ppl">{people.slice(0, 4).map((p) => <div key={p.id}><span><i style={{ background: p.color }} />{p.name}</span><b className="num"><Money v={p.amount} /></b></div>)}</div>
          </>}
        </div>
      )}

      <div className="act-head">
        <h2>{isCreditCard ? 'Transactions' : 'Recent'}</h2>
        <span className="act-tools">
          <button className="ic-btn" aria-label="Search" onClick={() => setShowSearch(!showSearch)}><Search size={16} /></button>
          <button className="ic-btn" aria-label="Download PDF" onClick={pdf} disabled={!rows.length}><Download size={16} /></button>
          {desk && longList
            ? <button className="act-link" onClick={() => setLimit(5)}>Show less</button>
            : <button className="act-link" onClick={() => { onView('all'); setLimit(30); setCyc(0); }}>See all</button>}
        </span>
      </div>
      <div className="chips2" role="tablist">
        {views.map((v) => (
          <button key={v.v} role="tab" aria-selected={view === v.v} className={cx('chip2', view === v.v && 'on')} onClick={() => { onView(v.v); setCyc(0); setLimit(5); }}>
            {v.label}{view === v.v && rows.length > 0 && <em>{rows.length}</em>}
          </button>
        ))}
      </div>
      {showSearch && <input className="input" autoFocus placeholder="Search shop, category, person…" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 8 }} />}
      {view === 'unbilled' && st && <div className="act-note">Since {fmtDate(st.lastStmt)} · goes on your {fmtDate(st.nextStmt)} bill</div>}

      <div className="act-scroll">
        <div className="panel flush act-rows">
          {shown.map((t) => <TxnRow key={t.id} t={t} acc={acc} showDate tag={t.tagId ? d.tagMap.get(t.tagId) : undefined} onClick={() => open({ type: 'txn', id: t.id })} />)}
          {rows.length === 0 && (
            <Empty icon={q ? <SearchX size={22} /> : view === 'unbilled' ? <WalletCards size={22} /> : <Receipt size={22} />} title={q ? 'No matches' : view === 'unbilled' ? 'Nothing unbilled yet' : 'No transactions here'}>
              {q ? 'Try a different word.' : view === 'unbilled' ? 'Spends since your last statement show up here.' : 'Tap the + button to add one.'}
            </Empty>
          )}
          {!(desk && longList) && rows.length > limit && <button className="more-link" onClick={() => setLimit(limit + 30)}>Show all {rows.length} {viewWord} {isCreditCard ? 'spends' : 'entries'} <ChevronRight size={15} /></button>}
        </div>

      </div>
      {/* computer, list opened: the rows scroll in their own pane and this bar stays pinned under them (nothing pops over the heading or tabs) */}
      {desk && longList && (
        <div className="act-foot">
          <span className="act-count">Showing {Math.min(limit, rows.length)} of {rows.length}</span>
          <span className="act-foot-btns">
            {rows.length > limit && <button className="more-link" onClick={() => setLimit(limit + 30)}>Show more <ChevronRight size={15} /></button>}
            <button className="more-link" onClick={() => setLimit(5)}><ChevronUp size={15} /> Show fewer</button>
          </span>
        </div>
      )}
    </div>
  );
}
