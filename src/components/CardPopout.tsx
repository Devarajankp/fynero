/**
 * Tap a card on the Cards page and it pops to the front: a blurred backdrop, the card lifted and tilted, and a sheet with
 * what is available, statement day, due date, billed and unbilled, the primary-card switch and the four quick actions.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { Check, ChevronDown, ChevronLeft, ChevronRight, FileText, Palette, Plus, Settings2 } from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { useDerived } from '../data/derived';
import { txnsInStatement, usageOf } from '../lib/cycle';
import { sortCards } from '../lib/order';
import { dueTag, ordinal } from '../lib/dueTag';
import { fmtDate } from '../lib/dates';
import { fmtMoney } from '../lib/format';
import { CreditCardFace } from './CreditCard';
import { CardShine } from './Fx';
import { CardLookScreen } from './CardLook';
import { Money, Switch, cx } from './ui';
import { TxnRow } from './TxnRow';

export function CardPopout({ id, onClose }: { id: string; onClose: () => void }) {
  const accounts = useStore((s) => s.accounts);
  const hide = useStore((s) => s.settings.hideAmounts);
  const setOrder = useStore((s) => s.setAccountOrder);
  const setSelected = useStore((s) => s.setSelected);
  const open = useUI((s) => s.open);
  const d = useDerived();
  const txns = useStore((s) => s.txns);
  const statements = useStore((s) => s.statements);
  const today = useStore((s) => s.today);
  const tags = useStore((s) => s.tags);
  const list = useUI((s) => s.pop?.list ?? null);
  const setList = useUI((s) => s.setPopList);
  const riseRef = useRef<HTMLDivElement>(null);
  // where the card was tapped; used once, so coming back from a sheet does not replay it
  const [from] = useState(() => useUI.getState().pop?.from ?? null);
  useLayoutEffect(() => {
    const el = riseRef.current;
    if (!el || !from || typeof el.animate !== 'function' || document.documentElement.classList.contains('reduce') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = el.getBoundingClientRect();
    const dx = from.left - to.left, dy = from.top - to.top, k = from.width / to.width;
    el.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(${k}) rotateX(0deg)`, offset: 0 },
      { transform: `translate(${dx * 0.85}px, ${dy - 28}px) scale(${k * 1.03}) rotateX(14deg)`, offset: 0.22 },
      { transform: `translate(${dx * 0.12}px, -14px) scale(1.035) rotateX(-6deg)`, offset: 0.78 },
      { transform: 'none', offset: 1 }
    ], { duration: 640, easing: 'cubic-bezier(.3,.7,.25,1)' });
    const p = useUI.getState().pop;
    if (p) useUI.setState({ pop: { ...p, from: null } });
  }, []); // eslint-disable-line
  const [look, setLook] = useState(false);
  const [flip, setFlip] = useState(false);
  const acc = accounts.find((a) => a.id === id);
  const st = d.states.get(id);
  const g = d.groups.get(id);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key !== 'Escape' || look) return; if (useUI.getState().pop?.list) useUI.getState().setPopList(null); else onClose(); };
    window.addEventListener('keydown', k);
    document.body.classList.add('noscroll');
    return () => { window.removeEventListener('keydown', k); document.body.classList.remove('noscroll'); };
  }, [onClose, look]);

  // the card was deleted or archived from its own form: put it away
  const gone = !acc || !st || acc.archived;
  useEffect(() => { if (gone) onClose(); }, [gone, onClose]);

  if (!acc || !st) return null;
  const u = usageOf(acc, st, g);
  const tag = dueTag(st);
  const used = Math.round(u.utilization * 100);
  const pct = (n: number) => (u.limit > 0 ? Math.max(0, Math.min(100, Math.round((n / u.limit) * 100))) : 0);
  const billedPct = pct(Math.max(0, st.billedDue)), unbilledPct = pct(Math.max(0, st.unbilled));
  const o = ordinal(acc.billingDay);

  const manual = sortCards(accounts.filter((a) => a.kind === 'credit' && !a.archived), d.states, 'manual');
  const primary = manual[0]?.id === id;
  const setPrimary = (on: boolean) => {
    const ids = manual.map((a) => a.id).filter((x) => x !== id);
    if (on) { setOrder([id, ...ids]); setSelected(id); } else { ids.splice(1, 0, id); setOrder(ids); }
  };
  // the sheet opens over the card; closing it comes back here
  const act = (fn: () => void) => () => fn();
  const rows = list ? txnsInStatement(acc, txns, today, statements, list === 'billed' ? st.lastKey : st.nextKey).inBill
    .slice().sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)) : [];
  const tile = (k: 'billed' | 'unbilled', label: string, v: number) => v > 0.005
    ? <button type="button" className="pop-go" onClick={() => setList(k)} aria-label={`${label}, show transactions`}><span>{label}<ChevronRight size={14} /></span><b className="num"><Money v={v} /></b></button>
    : <div><span>{label}</span><b className="num"><Money v={v} /></b></div>;

  return createPortal(
    <div className="pop" role="dialog" aria-modal="true" aria-label={`${acc.bank} ${acc.name}`}>
      <motion.div className="pop-veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div className="pop-card"
        initial={from ? false : { opacity: 0, y: 90, scale: 0.86 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 70, scale: 0.84, transition: { duration: 0.22 } }}
        transition={{ type: 'spring', stiffness: 240, damping: 26 }}>
        <div ref={riseRef} className="pop-rise">
        <CreditCardFace acc={acc} interactive={false} maskAmounts={hide} flipped={flip} onFlip={() => setFlip((f) => !f)}
          back={{ rows: [{ label: 'Limit', value: fmtMoney(u.limit) }, { label: 'Billed', value: fmtMoney(Math.max(0, st.billedDue)) }, { label: 'Unbilled', value: fmtMoney(Math.max(0, st.unbilled)) }, { label: 'Due', value: fmtDate(st.dueDate ?? st.nextDue) }] }} />
        <CardShine />
        </div>
      </motion.div>
      <motion.button className="pop-hint" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><ChevronDown size={16} /> Tap the card to flip it. Tap outside to put it back.</motion.button>

      <motion.div className={cx('pop-sheet', list && 'listing')} initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 300, damping: 34 }}>
        <div className="pop-grab" />
        <div className="pop-head">
          <div className="pop-name"><b className="ell">{acc.name}</b><span className="ell">{acc.bank}, {acc.last4}</span></div>
          <span className={cx('wc-pill', tag.tone)}>{tag.text}</span>
        </div>
        {list ? (
          <>
            <div className="pop-list-head">
              <button type="button" className="pop-back" onClick={() => setList(null)}><ChevronLeft size={18} /> Back</button>
              <b>{list === 'billed' ? 'Billed' : 'Unbilled'} <span className="num"><Money v={list === 'billed' ? st.billedDue : st.unbilled} /></span></b>
            </div>
            <p className="pop-list-note">{list === 'billed'
              ? <>Statement {fmtDate(st.lastStmt)} · bill <Money v={st.billedTotal} />{st.billedPaid > 0.005 && <>, paid <Money v={st.billedPaid} /></>}</>
              : <>Since {fmtDate(st.lastStmt)} · goes on your {fmtDate(st.nextStmt)} bill</>}</p>
            <div className="panel flush act-rows pop-rows">
              {rows.map((t) => <TxnRow key={t.id} t={t} acc={acc} tag={tags.find((x) => x.id === t.tagId)} showDate onClick={() => open({ type: 'txn', id: t.id })} />)}
              {!rows.length && <p className="pop-list-note" style={{ padding: 14 }}>No entries here. The amount comes from an earlier balance or a bank figure you typed in.</p>}
            </div>
          </>
        ) : (<>
        <div className="usage2">
          <div className="u2-top">
            <div><div className="u2-l">{g ? 'Shared limit left' : 'Available'}</div><div className="num u2-amt"><Money v={Math.max(0, u.available)} /></div></div>
            <div className="u2-r"><div className="u2-l">{used}% used</div><div className="u2-lim">Limit <Money v={u.limit} /></div></div>
          </div>
          <div className="u2-bar"><i className="b" style={{ width: `${billedPct}%` }} /><i className="u" style={{ width: `${unbilledPct}%` }} /></div>
          <div className="u2-key">
            <span><i className="b" />Billed <b>{billedPct}%</b></span>
            <span><i className="u" />Unbilled <b>{unbilledPct}%</b></span>
            <span><i className="f" />Free <b>{Math.max(0, 100 - used)}%</b></span>
          </div>
        </div>
        <div className="pop-tiles">
          <div><span>Statement day</span><b>{o.n}{o.sfx} every month</b></div>
          <div><span>Due date</span><b className={cx('tone', tag.tone)}>{st.dueDate ? `${fmtDate(st.dueDate)}${st.daysToDue != null && st.daysToDue >= 0 ? `, ${st.daysToDue} day${st.daysToDue === 1 ? '' : 's'}` : ''}` : fmtDate(st.nextDue)}</b></div>
          {tile('billed', 'Billed', st.billedDue)}
          {tile('unbilled', 'Unbilled', st.unbilled)}
        </div>
        <div className="pop-prim">
          <div className="pop-prim-t"><b>Primary card</b><span>Shown first on Home</span></div>
          <button className="pop-look" aria-label="Card look" onClick={() => setLook(true)}><Palette size={18} /></button>
          <Switch on={primary} onChange={setPrimary} label="Primary card" />
        </div>
        <div className="acts2">
          <button className="a2 primary" onClick={act(() => open({ type: 'add', accountId: id }))}><span><Plus /></span>Add spend</button>
          <button className="a2" onClick={act(() => open({ type: 'payBill', accountId: id, cycle: st.lastKey }))}><span><Check /></span>Mark paid</button>
          <button className="a2" onClick={act(() => open({ type: 'statement', accountId: id, stmtDate: st.lastStmt, cycle: st.lastKey }))}><span><FileText /></span>Statement</button>
          <button className="a2" onClick={act(() => open({ type: 'card', id }))}><span><Settings2 /></span>Card</button>
        </div>
        </>)}
      </motion.div>
      {look && <CardLookScreen target={{ kind: 'account', id }} onClose={() => setLook(false)} />}
    </div>,
    document.body
  );
}
