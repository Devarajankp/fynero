import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, Reorder, useDragControls } from 'motion/react';
import { GripVertical, Landmark, Link2, Plus, Star } from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { useDerived } from '../data/derived';
import { usageOf, type CardState, type GroupState } from '../lib/cycle';
import { sortCards } from '../lib/order';
import type { Account, SortKey } from '../data/types';
import { fmtDate } from '../lib/dates';
import { cardGradient } from '../lib/themes';
import { dueTag, ordinal } from '../lib/dueTag';
import { lookOf } from '../lib/cardLooks';
import { CardArt } from '../components/CardArt';
import { CardPopout } from '../components/CardPopout';
import { BillStrip } from '../components/BillStrip';
import { MiniCard } from '../components/CreditCard';
import { Empty, Money, PageBand, Seg, cx, vars } from '../components/ui';

type Tab = 'stmt' | 'due' | 'manual';
const HINT: Record<Tab, string> = {
  stmt: 'Sorted by statement day. Tap a card to pop it out.',
  due: 'Bills to pay first, closest due date on top. Tap a card to pop it out.',
  manual: 'Drag the handle to reorder. The top one is primary.'
};

export function Cards() {
  const { accounts, settings } = useStore();
  const open = useUI((s) => s.open);
  const d = useDerived();
  const setAccountOrder = useStore((s) => s.setAccountOrder);
  const [tab, setTabState] = useState<Tab>(() => { try { const v = localStorage.getItem('neocard.cardsSort'); return v === 'due' || v === 'manual' ? v : 'stmt'; } catch { return 'stmt'; } });
  const setTab = (k: Tab) => { setTabState(k); try { localStorage.setItem('neocard.cardsSort', k); } catch { /* ignore */ } };
  const pop = useUI((s) => s.pop?.id ?? null);
  const setPop = useUI((s) => s.setPop);
  const sheetOpen = useUI((s) => !!s.sheet);

  const credit = useMemo(() => sortCards(accounts.filter((a) => a.kind === 'credit' && !a.archived), d.states, tab as SortKey), [accounts, d.states, tab]);
  const savings = accounts.filter((a) => a.kind === 'savings' && !a.archived);
  const archived = accounts.filter((a) => a.archived);

  // what you owe across all cards, and what is due in the next 10 days (overdue bills included)
  const { outstanding, due10 } = useMemo(() => {
    let o = 0, due = 0;
    for (const a of credit) {
      const s = d.states.get(a.id);
      if (!s) continue;
      o += Math.max(0, s.billedDue) + Math.max(0, s.unbilled);
      if (s.billedDue > 0.005 && s.daysToDue != null && s.daysToDue <= 10) due += s.billedDue;
    }
    return { outstanding: o, due10: due };
  }, [credit, d.states]);

  const [order, setOrder] = useState<Account[]>(credit);
  const orderRef = useRef(order);
  orderRef.current = order;
  useEffect(() => { setOrder(credit); }, [credit]);
  const saveOrder = () => setAccountOrder(orderRef.current.map((a) => a.id));
  const nudge = (id: string, dir: -1 | 1) => {
    const ids = orderRef.current.map((a) => a.id);
    const i = ids.indexOf(id), j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setAccountOrder(ids);
  };

  const primaryId = useMemo(() => sortCards(accounts.filter((a) => a.kind === 'credit' && !a.archived), d.states, 'manual')[0]?.id, [accounts, d.states]);

  return (
    <div className="page cards-page">
      <PageBand
        title="Cards"
        label={`Outstanding on ${credit.length} card${credit.length === 1 ? '' : 's'}`}
        amount={<Money v={outstanding} />}
        aside={<>Due in 10 days<b><Money v={due10} /></b></>}
        right={<button className="band-pill" onClick={() => open({ type: 'card' })}><Plus size={16} /> Add card</button>}
      >
        {credit.length > 1 && <Seg<Tab> value={tab} onChange={setTab} options={[{ v: 'stmt', label: 'Statement day' }, { v: 'due', label: 'Due date' }, { v: 'manual', label: 'My order' }]} />}
      </PageBand>

      {accounts.length === 0 && <div className="panel"><Empty icon={<Landmark size={20} />} title="No cards yet" action={<button className="btn primary" onClick={() => open({ type: 'card' })}>Add a credit card</button>}>Only the last 4 digits are stored. Never the full number or CVV.</Empty></div>}

      {credit.length > 1 && <div className="cards-hint">{HINT[tab]}</div>}

      {credit.length > 0 && tab !== 'manual' && (
        <div className="wstack">
          {credit.map((a) => <WalletCard key={a.id} a={a} st={d.states.get(a.id)!} g={d.groups.get(a.id)} by={tab} out={pop === a.id && !sheetOpen} onOpen={(r) => setPop(a.id, r)} />)}
        </div>
      )}

      {credit.length > 0 && tab === 'manual' && (
        <Reorder.Group axis="y" values={order} onReorder={setOrder} className="olist" as="div">
          {order.map((a) => <OrderRow key={a.id} a={a} st={d.states.get(a.id)!} g={d.groups.get(a.id)} primary={a.id === primaryId} onOpen={() => setPop(a.id)} onDrop={saveOrder} nudge={nudge} />)}
        </Reorder.Group>
      )}

      {settings.features.savings && (
        <>
          <div className="act-head"><h2>Savings accounts</h2><button className="act-link" onClick={() => open({ type: 'card', kind: 'savings' })}>Add account</button></div>
          <div className="panel flush act-rows">
            {savings.map((a) => {
              const v = d.savings.get(a.id);
              return (
                <button key={a.id} className="item sv-item" onClick={() => open({ type: 'card', id: a.id })}>
                  <MiniCard acc={a} />
                  <div className="item-main"><div className="item-t">{a.bank} {a.name}</div><div className="item-s">A/C •••• {a.last4}</div></div>
                  <div className="item-end"><div className="bold"><Money v={v?.balance ?? 0} /></div><div className="item-s">balance</div></div>
                </button>
              );
            })}
            {savings.length === 0 && <Empty icon={<Landmark size={20} />} title="Track your savings account">Add it to see your balance move with every spend and every credit.</Empty>}
          </div>
        </>
      )}

      {archived.length > 0 && (
        <>
          <div className="act-head"><h2>Archived</h2><span className="tiny muted">hidden from Home</span></div>
          <div className="panel flush act-rows">
            {archived.map((a) => (
              <button key={a.id} className="item" onClick={() => open({ type: 'card', id: a.id })}>
                <MiniCard acc={a} /><div className="item-main"><div className="item-t">{a.bank} {a.name}</div><div className="item-s">•••• {a.last4} · tap to restore</div></div>
              </button>
            ))}
          </div>
        </>
      )}

      <AnimatePresence>{pop && !sheetOpen && <CardPopout key={pop} id={pop} onClose={() => setPop(null)} />}</AnimatePresence>
    </div>
  );
}

/** One card of the wallet stack: big statement day, name, what is outstanding, usage bar and what is left. */
function WalletCard({ a, st, g, by, out, onOpen }: { a: Account; st: CardState; g?: GroupState; by: 'stmt' | 'due'; out: boolean; onOpen: (from: DOMRect) => void }) {
  const look = useStore((s) => lookOf(a, s.settings));
  const u = usageOf(a, st, g);
  const tag = dueTag(st);
  const pct = Math.round(u.utilization * 100);
  const day = by === 'due' ? Number((st.dueDate ?? st.nextDue).slice(8, 10)) : a.billingDay;
  const o = ordinal(day);
  return (
    <button className={cx('wcard', look?.ink === 'dark' && 'ink-dark')} style={vars({ background: look ? undefined : cardGradient(a.theme), visibility: out ? 'hidden' : undefined })} onClick={(e) => onOpen(e.currentTarget.getBoundingClientRect())} aria-label={`${a.bank} ${a.name} ending ${a.last4}, ${tag.text}. Tap to open.`}>
      {look && <CardArt look={look.id} />}
      <span className="wc-row">
        <span className="wc-day"><b>{o.n}</b><sup>{o.sfx}</sup></span>
        <span className="wc-name"><b className="ell">{a.name}</b><span className="ell">{a.bank}, {a.last4}</span></span>
        <span className="wc-right">
          <b className="num"><Money v={u.used} /></b>
          <span className={cx('wc-pill', tag.tone)}>{tag.short || tag.text}{tag.tone === 'good' ? '' : ''}</span>
          {g && <span className="wc-pill shared"><Link2 size={11} /> Shared limit</span>}
        </span>
      </span>
      <span className="wc-bar-row">
        <span className="wc-bar"><i style={{ width: `${Math.min(100, Math.max(1, u.utilization * 100))}%` }} /></span>
        <span className="wc-pct">{pct}% of <Money v={u.limit} /></span>
        <span className="wc-left"><Money v={Math.max(0, u.available)} /> left</span>
      </span>
      <BillStrip st={st} />
    </button>
  );
}

/** "My order" row: drag the handle to move it; the top one is your primary card. */
function OrderRow({ a, st, g, primary, onOpen, onDrop, nudge }: { a: Account; st: CardState; g?: GroupState; primary: boolean; onOpen: () => void; onDrop: () => void; nudge: (id: string, dir: -1 | 1) => void }) {
  const controls = useDragControls();
  const u = usageOf(a, st, g);
  const tag = dueTag(st);
  const pct = Math.round(u.utilization * 100);
  return (
    <Reorder.Item as="div" value={a} dragListener={false} dragControls={controls} onDragEnd={onDrop} className="orow" whileDrag={{ scale: 1.02, zIndex: 5 }}>
      <div className="or-top">
        <button className="or-main" onClick={onOpen} aria-label={`${a.bank} ${a.name}, open details`}>
          <MiniCard acc={a} />
          <span className="or-name"><b className="ell">{a.name}{primary && <Star size={13} className="or-star" fill="currentColor" />}</b><span className="ell">{a.bank}, {a.last4}</span></span>
          <span className={cx('wc-pill', tag.tone)}>{tag.text}</span>
        </button>
        <button className="or-grip" aria-label={`Drag to move ${a.name}`} onPointerDown={(e) => { e.preventDefault(); controls.start(e); }}
          onKeyDown={(e) => { if (e.key === 'ArrowUp') { e.preventDefault(); nudge(a.id, -1); } if (e.key === 'ArrowDown') { e.preventDefault(); nudge(a.id, 1); } }}><GripVertical size={18} /></button>
      </div>
      <div className="or-bar"><i style={{ width: `${Math.min(100, Math.max(1, u.utilization * 100))}%`, background: 'var(--c)' }} /></div>
      <div className="or-foot">
        <span>{pct}% used · {g ? 'Shared limit' : <><Money v={Math.max(0, u.available)} /> left</>}</span>
        <b className={cx('or-due', tag.tone)}>{tag.short || ''}</b>
      </div>
      <BillStrip st={st} />
    </Reorder.Item>
  );
}
