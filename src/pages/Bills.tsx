import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Check, CheckCircle2, FileText, HandCoins, Plus, Receipt, SlidersHorizontal } from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { useDerived } from '../data/derived';
import type { Account } from '../data/types';
import { txnsInStatement, type CardState } from '../lib/cycle';
import { phaseInfo, phaseOf, remaining, type Phase } from '../lib/billstate';
import { diffDays, fmtDate } from '../lib/dates';
import { dueTag } from '../lib/dueTag';
import { splitByPerson } from '../lib/split';
import { MiniCard } from '../components/CreditCard';
import { SwipeRow } from '../components/SwipeRow';
import { Empty, Money, PageBand, cx, vars } from '../components/ui';

type Group = 'soon' | 'later' | 'paid';
type StatusFilter = 'all' | Group;
const GROUP_LABEL: Record<Group, string> = { soon: 'Due soon', later: 'Later', paid: 'Paid' };
const GROUP_COLOR: Record<Group, string> = { soon: 'var(--p-d7)', later: 'var(--muted)', paid: 'var(--good)' };

interface Row {
  a: Account; s: CardState; p: Phase; group: Group;
  people: { id: string; name: string; color: string; amount: number; count: number }[];
  self: number; spends: number;
}

export function Bills() {
  const { accounts, txns, today, statements, tags } = useStore();
  const open = useUI((s) => s.open);
  const d = useDerived();
  const cards = useMemo(() => accounts.filter((a) => a.kind === 'credit' && !a.archived), [accounts]);
  const [person, setPerson] = useState<string | null>(null);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [showFilter, setShowFilter] = useState(true);

  const rows: Row[] = useMemo(() => {
    const out: Row[] = [];
    for (const a of cards) {
      const s = d.states.get(a.id);
      if (!s) continue;
      const owing = s.billedDue > 0.005 && s.daysToDue != null;
      const group: Group = owing ? (s.daysToDue! <= 10 ? 'soon' : 'later') : s.billedTotal > 0.005 && s.unbilled <= 0.005 ? 'paid' : s.billedTotal > 0.005 ? 'paid' : 'later';
      const key = s.billedTotal > 0.005 ? s.lastKey : s.nextKey;
      const sp = splitByPerson(txnsInStatement(a, txns, today, statements, key).inBill, d.tagMap);
      out.push({ a, s, p: phaseOf(s), group, people: sp.people, self: sp.self, spends: sp.count });
    }
    // closest due date first, then the rest by the next statement
    return out.sort((x, y) => {
      const o = { soon: 0, later: 1, paid: 2 } as const;
      if (o[x.group] !== o[y.group]) return o[x.group] - o[y.group];
      return (x.s.dueDate ?? x.s.nextStmt).localeCompare(y.s.dueDate ?? y.s.nextStmt);
    });
  }, [cards, d.states, d.tagMap, txns, today, statements]);

  // people who appear on any bill, with how many spends they have there
  const peopleChips = useMemo(() => {
    const m = new Map<string, { id: string; name: string; color: string; count: number }>();
    for (const r of rows) for (const p of r.people) { const cur = m.get(p.id); m.set(p.id, { id: p.id, name: p.name, color: p.color, count: (cur?.count ?? 0) + p.count }); }
    return [...m.values()].sort((a, b) => b.count - a.count);
  }, [rows]);
  const allSpends = rows.reduce((n, r) => n + r.spends, 0);
  const activePerson = person && peopleChips.some((p) => p.id === person) ? person : null;

  const byPerson = activePerson ? rows.filter((r) => r.people.some((p) => p.id === activePerson)) : rows;
  const counts: Record<Group, number> = { soon: 0, later: 0, paid: 0 };
  for (const r of byPerson) counts[r.group]++;
  const shown = status === 'all' ? byPerson : byPerson.filter((r) => r.group === status);

  const soonRows = rows.filter((r) => r.group === 'soon');
  const toPay = soonRows.reduce((n, r) => n + r.s.billedDue, 0);
  const who = activePerson ? peopleChips.find((p) => p.id === activePerson) : null;
  const shareRows = who ? shown.filter((r) => r.s.billedDue > 0.005) : [];
  const share = who ? shareRows.reduce((n, r) => n + (r.people.find((p) => p.id === who.id)?.amount ?? 0), 0) : 0;

  if (!cards.length) {
    return <div className="page"><PageBand title="Bills" /><div className="panel"><Empty icon={<FileText size={20} />} title="No credit cards yet" action={<button className="btn primary" onClick={() => open({ type: 'card' })}>Add a card</button>}>Add a card with its billing day and we will track every statement and due date.</Empty></div></div>;
  }

  return (
    <div className="page bills">
      <PageBand
        title="Bills"
        label="To pay in the next 10 days"
        amount={<Money v={toPay} />}
        aside={<span className="band-chip">{soonRows.length} bill{soonRows.length === 1 ? '' : 's'}</span>}
        right={<button className="band-pill icon" aria-label="Filters" aria-pressed={showFilter} onClick={() => setShowFilter(!showFilter)}><SlidersHorizontal size={18} /></button>}
      />

      {showFilter && (
        <div className="bfilter">
          {peopleChips.length > 0 && (
            <>
              <div className="bf-head"><b>People on these bills</b>{activePerson && <button onClick={() => setPerson(null)}>Clear</button>}</div>
              <div className="bf-chips">
                <button className={cx('bf-chip', !activePerson && 'on')} onClick={() => setPerson(null)}>All <em>{allSpends}</em></button>
                {peopleChips.map((p) => (
                  <button key={p.id} className={cx('bf-chip', activePerson === p.id && 'on')} style={vars({ '--pc': p.color })} onClick={() => setPerson(activePerson === p.id ? null : p.id)}>
                    <i />{p.name} <em>{p.count}</em>
                  </button>
                ))}
              </div>
              <div className="bf-sep" />
            </>
          )}
          <div className="bf-head"><b>Status</b>{who && <span>{who.name}&rsquo;s bills</span>}</div>
          <div className="bf-chips">
            <button className={cx('bf-chip', status === 'all' && 'on')} onClick={() => setStatus('all')}>All</button>
            {(['soon', 'later', 'paid'] as Group[]).map((g) => (
              <button key={g} className={cx('bf-chip', status === g && 'on')} style={vars({ '--pc': GROUP_COLOR[g] })} onClick={() => setStatus(status === g ? 'all' : g)}>
                <i />{GROUP_LABEL[g]}{counts[g] > 0 && <em>{counts[g]}</em>}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="blist">
        {shown.map((r, i) => (
          <motion.div key={r.a.id} layout="position" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.035, duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}>
            <BillTile r={r} today={today} focus={activePerson} />
          </motion.div>
        ))}
        {shown.length === 0 && <div className="panel"><Empty icon={<CheckCircle2 size={20} />} title="Nothing here">No bill matches these filters right now.</Empty></div>}
      </div>

      {who && share > 0.005 && (
        <div className="bshare">
          <div><span>{who.name}&rsquo;s share on {shareRows.length === 1 ? 'this bill' : `these ${shareRows.length} bills`}</span><b className="num"><Money v={share} /></b></div>
          <button className="btn primary" onClick={() => open({ type: 'settle', tagId: who.id })}><HandCoins size={16} /> Receive</button>
        </div>
      )}
    </div>
  );
}

function BillTile({ r, today, focus }: { r: Row; today: string; focus: string | null }) {
  const { a, s, p } = r;
  const open = useUI((st) => st.open);
  const info = phaseInfo(p);
  const unpaid = s.billedDue > 0.005;
  const tag = dueTag(s);
  const amount = unpaid ? s.billedDue : s.billedTotal > 0.005 && r.group === 'paid' ? s.billedTotal : s.unbilled;
  const left = unpaid ? remaining(Math.max(0, s.daysToDue!), a.dueDays) : null;
  const daysLeft = unpaid ? diffDays(s.dueDate!, today) : null;
  const goHome = () => { useStore.getState().setSelected(a.id); useUI.getState().go('home'); };
  const acts = unpaid
    ? [
      { label: 'Mark paid', icon: <Check />, color: 'var(--good)', onClick: () => open({ type: 'payBill', accountId: a.id, cycle: s.lastKey }) },
      { label: 'Statement', icon: <Receipt />, color: 'var(--info)', onClick: () => open({ type: 'statement', accountId: a.id, stmtDate: s.lastStmt, cycle: s.lastKey }) }
    ]
    : [
      { label: 'Add spend', icon: <Plus />, color: 'var(--accent)', onClick: () => open({ type: 'add', accountId: a.id }) },
      { label: 'Statement', icon: <Receipt />, color: 'var(--info)', onClick: () => open({ type: 'statement', accountId: a.id, stmtDate: s.lastStmt, cycle: s.lastKey }) }
    ];
  const first = focus ? r.people.find((x) => x.id === focus) : r.people[0];
  const rest = r.people.filter((x) => x !== first);
  const restNames = [...rest.map((x) => x.name), ...(r.self > 0.005 ? ['Self'] : [])];

  return (
    <SwipeRow actions={acts} round>
      <div className="bt2" style={vars({ '--c': unpaid ? info.color : r.group === 'paid' ? 'var(--good)' : 'var(--line2)' })}>
        <button className="bt2-top" onClick={goHome} aria-label={`${a.bank} ${a.name}, ${tag.text}. Show on Home`}>
          <MiniCard acc={a} />
          <span className="bt2-name"><b className="ell">{a.name}</b><span className="ell">{a.bank}, {a.last4}</span></span>
          <span className="bt2-amt">
            {amount > 0.005 ? <b className="num"><Money v={amount} /></b> : <b className="num muted">–</b>}
            <span className={cx('wc-pill', tag.tone)}>{unpaid || tag.tone === 'good' ? tag.text : `Statement ${fmtDate(s.nextStmt)}`}</span>
          </span>
        </button>
        <div className="bt2-line">
          <span>{unpaid ? `Due ${fmtDate(s.dueDate!)}` : s.billedTotal > 0.005 ? `Statement ${fmtDate(s.lastStmt)}` : `Next statement in ${s.daysToNextStmt} day${s.daysToNextStmt === 1 ? '' : 's'}`}</span>
          {unpaid && <b className={cx('tone', tag.tone)}>{daysLeft! < 0 ? `${-daysLeft!} days late` : daysLeft === 0 ? 'today' : `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`}</b>}
          {!unpaid && r.group === 'paid' && <b className="tone good">Paid</b>}
        </div>
        {left != null && <div className="bt2-bar" role="progressbar" aria-label="Time left to pay" aria-valuenow={Math.round(left * 100)} aria-valuemin={0} aria-valuemax={100}><motion.i initial={{ width: '100%' }} animate={{ width: `${Math.max(4, left * 100)}%` }} transition={{ duration: 1, ease: [0.2, 0.8, 0.2, 1], delay: 0.2 }} /></div>}
        {(first || r.self > 0.005) && (
          <div className="bt2-ppl">
            {first && <span className="bt2-chip mine" style={vars({ '--pc': first.color })}>{first.name} <b><Money v={first.amount} /></b></span>}
            {!first && r.self > 0.005 && <span className="bt2-chip">Self <b><Money v={r.self} /></b></span>}
            {first && rest.length + (r.self > 0.005 ? 1 : 0) > 0 && (
              focus || rest.length > 1 || !r.self
                ? <span className="bt2-more">+ {restNames.join(', ')}</span>
                : <span className="bt2-chip">+ Self <b><Money v={r.self} /></b></span>
            )}
          </div>
        )}
      </div>
    </SwipeRow>
  );
}
