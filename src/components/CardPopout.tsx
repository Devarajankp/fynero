/**
 * Tap a card on the Cards page and it pops to the front: a blurred backdrop, the card lifted and tilted, and a sheet with
 * what is available, statement day, due date, billed and unbilled, the primary-card switch and the four quick actions.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { Check, ChevronDown, FileText, Palette, Plus, Settings2 } from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { useDerived } from '../data/derived';
import { usageOf } from '../lib/cycle';
import { sortCards } from '../lib/order';
import { dueTag, ordinal } from '../lib/dueTag';
import { fmtDate } from '../lib/dates';
import { fmtMoney } from '../lib/format';
import { CreditCardFace } from './CreditCard';
import { CardLookScreen } from './CardLook';
import { Money, Switch, cx } from './ui';

export function CardPopout({ id, onClose }: { id: string; onClose: () => void }) {
  const accounts = useStore((s) => s.accounts);
  const hide = useStore((s) => s.settings.hideAmounts);
  const setOrder = useStore((s) => s.setAccountOrder);
  const setSelected = useStore((s) => s.setSelected);
  const open = useUI((s) => s.open);
  const d = useDerived();
  const [look, setLook] = useState(false);
  const [flip, setFlip] = useState(false);
  const acc = accounts.find((a) => a.id === id);
  const st = d.states.get(id);
  const g = d.groups.get(id);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !look && onClose();
    window.addEventListener('keydown', k);
    document.body.classList.add('noscroll');
    return () => { window.removeEventListener('keydown', k); document.body.classList.remove('noscroll'); };
  }, [onClose, look]);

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
  const act = (fn: () => void) => () => { onClose(); fn(); };

  return createPortal(
    <div className="pop" role="dialog" aria-modal="true" aria-label={`${acc.bank} ${acc.name}`}>
      <motion.div className="pop-veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div className="pop-card"
        initial={{ opacity: 0, y: 90, scale: 0.86 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 70, scale: 0.84, transition: { duration: 0.22 } }}
        transition={{ type: 'spring', stiffness: 240, damping: 26 }}>
        <CreditCardFace acc={acc} interactive={false} maskAmounts={hide} flipped={flip} onFlip={() => setFlip((f) => !f)}
          back={{ rows: [{ label: 'Limit', value: fmtMoney(u.limit) }, { label: 'Billed', value: fmtMoney(Math.max(0, st.billedDue)) }, { label: 'Unbilled', value: fmtMoney(Math.max(0, st.unbilled)) }, { label: 'Due', value: fmtDate(st.dueDate ?? st.nextDue) }] }} />
      </motion.div>
      <motion.button className="pop-hint" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><ChevronDown size={16} /> Tap the card to flip it. Tap outside to put it back.</motion.button>

      <motion.div className="pop-sheet" initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 300, damping: 34 }}>
        <div className="pop-grab" />
        <div className="pop-head">
          <div className="pop-name"><b className="ell">{acc.name}</b><span className="ell">{acc.bank}, {acc.last4}</span></div>
          <span className={cx('wc-pill', tag.tone)}>{tag.text}</span>
        </div>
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
          <div><span>Billed</span><b className="num"><Money v={st.billedDue} /></b></div>
          <div><span>Unbilled</span><b className="num"><Money v={st.unbilled} /></b></div>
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
      </motion.div>
      {look && <CardLookScreen target={{ kind: 'account', id }} onClose={() => setLook(false)} />}
    </div>,
    document.body
  );
}
