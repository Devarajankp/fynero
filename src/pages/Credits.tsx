import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownToLine, Check, ChevronDown, ChevronRight, MessageCircle, Plus, Users } from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { useDerived } from '../data/derived';
import { ledgerGroups, type LedgerGroup, type PersonLedger } from '../lib/cycle';
import { diffDays, fmtDate } from '../lib/dates';
import { fmtMoney } from '../lib/format';
import { haptic } from '../lib/device';
import { MiniCard } from '../components/CreditCard';
import { Empty, Money, PageBand, cx, vars } from '../components/ui';
import { PersonAvatar } from '../components/ProfileAvatar';
import { PayOff } from '../components/PayOff';
import { PersonBody } from '../components/PersonSheets';
import { useDesktopShell } from '../lib/useShell';

/** Short due text for one card line, with how urgent it is. */
function lineDue(g: LedgerGroup, today: string): { text: string; tone: 'bad' | 'warn' | 'calm' } {
  if (g.state === 'overdue') return { text: 'Overdue', tone: 'bad' };
  if (g.state === 'billed') {
    const n = diffDays(g.nextDue ?? today, today);
    return { text: `Due ${fmtDate(g.nextDue ?? today)}`, tone: n <= 3 ? 'bad' : 'warn' };
  }
  return { text: g.account.kind === 'savings' ? 'Pending' : g.nextStmt ? `Bill ${fmtDate(g.nextStmt)}` : 'Not billed', tone: 'calm' };
}

export function Credits() {
  const [paidOpen, setPaidOpen] = useState(false);
  const { today, settlements, addSettlement, removeSettlement, toast } = useStore();
  const open = useUI((s) => s.open);
  const { ledgers, accMap } = useDerived();
  // urgent first (overdue, or billed and due within 3 days), then the earliest due date
  const owing = useMemo(() => ledgers.filter((l) => l.outstanding > 0.005).sort((a, b) => ((a.urgent ? 0 : 1) - (b.urgent ? 0 : 1)) || ((a.overdue ? 0 : 1) - (b.overdue ? 0 : 1)) || ((a.nextDue ?? '9999') < (b.nextDue ?? '9999') ? -1 : 1)), [ledgers]);
  const desk = useDesktopShell();
  // on a computer the list is on the left and the chosen person's page on the right
  const [selId, setSelId] = useState('');
  const settled = ledgers.filter((l) => l.outstanding <= 0.005);
  const total = owing.reduce((s, l) => s + l.outstanding, 0);
  // everyone starts folded; a person opens only when tapped
  const [openId, setOpenId] = useState<string>('');
  const current = desk ? null : openId || null;
  const sel = desk ? (ledgers.some((l) => l.tag.id === selId) ? selId : owing[0]?.tag.id ?? ledgers[0]?.tag.id ?? '') : '';
  const [sure, setSure] = useState<string | null>(null);
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(null), 3500); return () => clearTimeout(t); }, [sure]);

  const lastPaid = (id: string) => settlements.filter((s) => s.tagId === id).sort((a, b) => (a.date < b.date ? 1 : -1))[0];

  const payOff = (l: PersonLedger) => {
    if (sure !== l.tag.id) { haptic(8); setSure(l.tag.id); return; }
    const groups = ledgerGroups(l, accMap).filter((g) => g.remaining > 0.005);
    const rows = groups.map((g) => addSettlement({ tagId: l.tag.id, amount: g.remaining, date: today, note: 'Paid off', accountId: g.account.id }));
    haptic([12, 40, 18]);
    setSure(null);
    toast(`${l.tag.name} is all paid`, 'ok', { label: 'Undo', run: () => { for (const r of rows) removeSettlement(r.id); toast('Put back as it was'); } });
  };

  return (
    <div className="page people">
      <PageBand
        title="People"
        label="Total to collect"
        amount={<Money v={total} />}
        aside={owing.length > 0 && <span className="band-chip">{owing.length} {owing.length === 1 ? 'owes' : 'owe'} you</span>}
        right={<button className="band-pill icon" aria-label="Add a person" onClick={() => open({ type: 'personForm' })}><Plus size={20} /></button>}
      />

      {ledgers.length === 0 && (
        <div className="panel"><Empty icon={<Users size={22} />} title="Track money you spend for others" action={<button className="btn primary" onClick={() => open({ type: 'add' })}>Add a spend for someone</button>}>
          When you add a transaction, switch on <b>“Split with people”</b> and pick a person. Their card, due date and what they owe appear here.</Empty></div>
      )}

      {(() => {
        const list = (
      <div className="pp-list">
        {owing.length > 0 && <div className="sec-title pp-sec"><span>Pending <small>{owing.length} {owing.length === 1 ? 'person' : 'people'} · <Money v={total} /> to collect</small></span></div>}
        {owing.length === 0 && settled.length > 0 && <div className="pp-none"><Check size={16} /> Nobody owes you anything right now.</div>}
        {owing.map((l) => {
          const groups = ledgerGroups(l, accMap).filter((g) => g.remaining > 0.005);
          const isOpen = current === l.tag.id;
          const openSpends = l.items.filter((i) => i.remaining > 0.005).length;
          const names = groups.map((g) => g.account.name || g.account.bank).join(', ');
          const billedW = l.outstanding > 0 ? (l.billedOutstanding / l.outstanding) * 100 : 0;
          return (
            <section key={l.tag.id} className={cx('pp', isOpen && 'open', l.overdue && 'late', desk && sel === l.tag.id && 'sel')} style={vars({ '--pc': l.tag.color })}>
              <button className="pp-head" onClick={() => { haptic(6); if (desk) setSelId(l.tag.id); else setOpenId(isOpen ? '' : l.tag.id); }} aria-expanded={desk ? sel === l.tag.id : isOpen}>
                <PersonAvatar tag={l.tag} />
                <span className="pp-who"><b>{l.tag.name}{l.urgent && <span className="urgent-pill" title={l.overdue ? 'Something is overdue' : 'Due within 3 days'}><AlertTriangle size={11} strokeWidth={2.6} /> Urgent</span>}</b><span className="ell">{isOpen ? `${openSpends} open spend${openSpends === 1 ? '' : 's'}` : l.billedOutstanding < 0.005 ? `${names}, not billed yet` : names}</span></span>
                <span className="pp-amt"><b className="num"><Money v={l.outstanding} /></b><span>to collect</span></span>
              </button>
              <div className="pp-bar" role="img" aria-label={`Billed ${fmtMoney(l.billedOutstanding)}, not billed yet ${fmtMoney(l.unbilledOutstanding)}`}>
                <i className="b" style={{ width: `${billedW}%` }} /><i className="u" />
              </div>
              <div className="pp-legend">
                <span><i className="sw b" />Billed <b className="num"><Money v={l.billedOutstanding} decimals={2} /></b></span>
                <span><i className="sw u" />Unbilled <b className="num"><Money v={l.unbilledOutstanding} decimals={2} /></b></span>
              </div>

              {isOpen && (
                <div className="pp-body">
                  {groups.map((g) => {
                    const due = lineDue(g, today);
                    return (
                      <div key={g.account.id} className="pp-card">
                        <div className="pp-card-top"><MiniCard acc={g.account} /><b className="ell">{g.account.name || g.account.bank}</b><span className={cx('wc-pill', due.tone)}>{due.text}</span></div>
                        <div className="ppl-chips">
                          {g.billedRemaining > 0.005 && <span className="ppl-chip b">Billed <Money v={g.billedRemaining} decimals={2} /></span>}
                          {g.unbilledRemaining > 0.005 && <span className="ppl-chip u">{g.account.kind === 'savings' ? 'Pending' : 'Unbilled'} <Money v={g.unbilledRemaining} decimals={2} /></span>}
                          <PayOff tagId={l.tag.id} g={g} className="ppl-po" />
                        </div>
                      </div>
                    );
                  })}
                  <div className="pp-acts">
                    <button className="pp-go" onClick={() => open({ type: 'settle', tagId: l.tag.id })}><ArrowDownToLine size={18} /> Receive payment</button>
                    <button className="pp-wa" aria-label={`Send to ${l.tag.name} on WhatsApp`} onClick={() => open({ type: 'whatsapp', tagId: l.tag.id })}><MessageCircle size={20} /></button>
                  </div>
                  {groups.length > 1 && <button className={cx('pp-all', sure === l.tag.id && 'sure')} onClick={() => payOff(l)}><Check size={15} /> {sure === l.tag.id ? `Tap again: all ${fmtMoney(l.outstanding)} paid` : 'All cards paid off'}</button>}
                  <button className="pp-more" onClick={() => open({ type: 'person', id: l.tag.id })}>All spends, payments and PDF <ChevronRight size={15} /></button>
                </div>
              )}
            </section>
          );
        })}

        {settled.length > 0 && (
          <button className="pp-pill" aria-expanded={paidOpen} onClick={() => setPaidOpen(!paidOpen)}>
            <Check size={14} strokeWidth={2.6} /> Paid off <b>{settled.length}</b>
            <ChevronDown size={15} className={cx('pp-chev', paidOpen && 'up')} />
          </button>
        )}
        {paidOpen && settled.map((l) => {
          const last = lastPaid(l.tag.id);
          return (
            <button key={l.tag.id} className={cx('pp pp-done', desk && sel === l.tag.id && 'sel')} style={vars({ '--pc': 'var(--good)' })} onClick={() => (desk ? setSelId(l.tag.id) : open({ type: 'person', id: l.tag.id }))}>
              <span className="pp-head static">
                <PersonAvatar tag={l.tag} />
                <span className="pp-who"><b>{l.tag.name}</b><span className="ell">{last ? <>Last settled {fmtMoney(last.amount, { decimals: 2 })} on {fmtDate(last.date)}</> : l.totalLent > 0 ? 'Everything is settled' : 'No spends yet'}</span></span>
                <span className="pp-ok"><Check size={15} strokeWidth={2.6} /> All paid</span>
              </span>
            </button>
          );
        })}
      </div>
        );
        return desk ? <div className="pp-split">{list}{sel && <aside className="pp-pane" aria-label="Person details"><PersonBody id={sel} pane /></aside>}</div> : list;
      })()}
    </div>
  );
}
