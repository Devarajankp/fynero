import { useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { ArrowDownUp, Check, ChevronLeft, ChevronRight, ChevronsUpDown, Link2, Search } from 'lucide-react';
import type { Account } from '../data/types';
import type { CardState, GroupState } from '../lib/cycle';
import { countdown, phaseInfo, phaseOf } from '../lib/billstate';
import { SORT_LABEL, type SortKey } from '../lib/order';
import { fmtDate } from '../lib/dates';
import { fmtMoney } from '../lib/format';
import { haptic } from '../lib/device';
import { MiniCard } from './CreditCard';
import { PHASE_ICON } from './phase';
import { Empty, Money, Sheet, cx, vars } from './ui';
import { cardGlow } from '../lib/themes';

export interface Props {
  list: Account[];
  index: number;
  onPick: (i: number) => void;
  states: Map<string, CardState>;
  savings: Map<string, { balance: number }>;
  /** cards that share a limit (card id → group) */
  groups?: Map<string, GroupState>;
  sort: SortKey;
  onSort: (k: SortKey) => void;
}

const nameOf = (a: Account) => `${a.bank} ${a.name}`.trim();

/** Small chip that says where a card stands: "3d left", "Unbilled", "Paid"… */
function stateChip(a: Account, s?: CardState) {
  if (a.kind !== 'credit' || !s) return null;
  const p = phaseOf(s);
  const i = phaseInfo(p);
  const Icon = PHASE_ICON[p];
  const t = countdown(s) || i.label;
  return <span className="sw-chip" style={vars({ '--c': i.color })}><Icon strokeWidth={2.4} />{t}</span>;
}

/**
 * The card chooser under the card: previous / next buttons, a tap-to-open list with
 * status and sorting, and a position dots row. No swiping needed (it still works).
 */
export function CardSwitch({ list, index, onPick, states, savings, groups, sort, onSort }: Props) {
  const [open, setOpen] = useState(false);
  const a = list[index];
  if (!a) return null;
  const s = states.get(a.id);
  const phase = s && a.kind === 'credit' ? phaseInfo(phaseOf(s)) : null;
  const go = (i: number) => { if (i >= 0 && i < list.length) { haptic(8); onPick(i); } };
  return (
    <>
      <div className="sw" style={vars({ '--c': phase?.color ?? a.theme })}>
        <button className="sw-arrow" aria-label="Previous card" disabled={index === 0} onClick={() => go(index - 1)}><ChevronLeft size={20} /></button>
        <button className="sw-main" aria-haspopup="dialog" aria-label={`${nameOf(a)}, card ${index + 1} of ${list.length}. Choose another card`} onClick={() => { haptic(8); setOpen(true); }}
          style={vars({ '--glow': cardGlow(a.theme, 0.5) })}>
          <MiniCard acc={a} />
          <span className="sw-t ell"><b className="ell">{nameOf(a)}</b><small>{a.kind === 'credit' ? '••' : 'A/C ••'}{a.last4} · {index + 1} of {list.length}{groups?.has(a.id) && <> · <Link2 size={11} style={{ verticalAlign: '-1px' }} /> shared</>}</small></span>
          {stateChip(a, s)}
          <ChevronsUpDown size={17} className="muted" style={{ flex: 'none' }} />
        </button>
        <button className="sw-arrow" aria-label="Next card" disabled={index === list.length - 1} onClick={() => go(index + 1)}><ChevronRight size={20} /></button>
      </div>
      {list.length > 1 && list.length <= 10 && <div className="sw-dots" style={vars({ '--c': phase?.color ?? a.theme })}>{list.map((x, i) => <i key={x.id} className={cx(i === index && 'on')} />)}</div>}
      <AnimatePresence>
        {open && <CardPickerSheet key="picker" list={list} index={index} states={states} savings={savings} groups={groups} sort={sort} onSort={onSort}
          onPick={(i) => { setOpen(false); onPick(i); }} onClose={() => setOpen(false)} />}
      </AnimatePresence>
    </>
  );
}

export function CardPickerSheet({ list, index, onPick, onClose, states, savings, groups, sort, onSort }: Props & { onClose: () => void }) {
  const [q, setQ] = useState('');
  const credit = list[0]?.kind === 'credit';
  const current = list[index]?.id;
  const rows = useMemo(() => list.map((a, i) => ({ a, i })).filter(({ a }) => !q.trim() || `${nameOf(a)} ${a.last4}`.toLowerCase().includes(q.trim().toLowerCase())), [list, q]);
  const sorts: SortKey[] = credit ? ['due', 'stmt', 'name', 'manual'] : ['name', 'manual'];
  return (
    <Sheet title={credit ? 'Choose card' : 'Choose account'} onClose={onClose}>
      <div className="stack" style={{ gap: 8 }}>
        <div className="sortbar" role="group" aria-label="Sort">
          <span className="row tiny muted bold nowrap" style={{ gap: 4, paddingRight: 2 }}><ArrowDownUp size={13} /> Sort</span>
          {sorts.map((k) => <button key={k} className={cx('chip', sort === k && 'on')} aria-pressed={sort === k} onClick={() => { haptic(6); onSort(k); }}>{SORT_LABEL[k]}</button>)}
        </div>
        {list.length > 6 && (
          <label className="pick-search" style={{ background: 'var(--field)', borderRadius: 14 }}>
            <Search size={16} className="muted" /><input placeholder="Search card or last 4" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        )}
      </div>
      <div className="stack" style={{ gap: 4 }}>
        {rows.map(({ a, i }) => {
          const s = states.get(a.id);
          const ph = s && credit ? phaseInfo(phaseOf(s)) : null;
          const on = a.id === current;
          return (
            <button key={a.id} className={cx('cp-row', on && 'on')} style={vars({ '--c': ph?.color ?? a.theme, '--glow': cardGlow(a.theme, 0.6) })} onClick={() => { haptic(10); onPick(i); }} aria-current={on}>
              <MiniCard acc={a} />
              <div className="item-main">
                <div className="item-t ell">{nameOf(a)}</div>
                <div className="item-s ell">
                  {credit && s ? <>Statement {fmtDate(s.nextStmt)}{groups?.has(a.id) && <> · <Link2 size={11} style={{ verticalAlign: '-1px' }} /> {groups.get(a.id)!.name} shared</>}</> : <>A/C ••{a.last4}</>}
                </div>
              </div>
              <div className="cp-end">
                {credit && s ? (
                  <>
                    {stateChip(a, s)}
                    {Math.max(0, s.billedDue > 0 ? s.billedDue : s.outstanding) > 0.005 && <span className="tiny muted bold"><Money v={Math.max(0, s.billedDue > 0 ? s.billedDue : s.outstanding)} /></span>}
                  </>
                ) : <span className="bold small num">{fmtMoney(savings.get(a.id)?.balance ?? 0)}</span>}
              </div>
              {on && <span className="cp-check"><Check size={13} strokeWidth={3} /></span>}
            </button>
          );
        })}
        {rows.length === 0 && <Empty title="No match">Try the bank name or the last 4 digits.</Empty>}
      </div>
    </Sheet>
  );
}
