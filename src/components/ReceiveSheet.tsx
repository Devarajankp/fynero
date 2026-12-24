/**
 * Receive payment: how did the person pay (cash in hand, received at bank, or both), where does the bank part land
 * (a credit in the savings account) and which bills it clears (billed first by default).
 */
import { AccountSelect } from './AccountSelect';
import { useMemo, useState } from 'react';
import { ArrowLeftRight, Banknote, CalendarDays, Check, ChevronRight, FileText, Landmark } from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { ledgerGroups, personLedger, round2, type LedgerGroup } from '../lib/cycle';
import { allocate, type Applies } from '../lib/allocate';
import { fmtDate } from '../lib/dates';
import { fmtMoney, groupInput, parseAmount } from '../lib/format';
import { haptic } from '../lib/device';
import { Money, Sheet, cx, vars } from './ui';
import { PersonAvatar } from './ProfileAvatar';
import { DatePanel } from './DatePanel';

type Mode = 'cash' | 'bank' | 'split';

const title = (g: LedgerGroup) => g.account.name || g.account.bank;

export function ReceiveSheet({ tagId, accountId, txnIds }: { tagId: string; accountId?: string; txnIds?: string[] }) {
  const close = useUI((s) => s.close);
  const { tags, txns, settlements, statements, accounts, today, addSettlement, addTxns, toast } = useStore();
  const tag = tags.find((t) => t.id === tagId);
  const accMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const ledger = useMemo(() => (tag ? personLedger(tag, txns, settlements, accMap, today, statements) : null), [tag, txns, settlements, accMap, today, statements]);
  const groups = useMemo(() => (ledger ? ledgerGroups(ledger, accMap).filter((g) => g.remaining > 0.005) : []), [ledger, accMap]);
  const banks = useMemo(() => accounts.filter((a) => a.kind === 'savings' && !a.archived), [accounts]);
  const owes = ledger?.outstanding ?? 0;
  // spends picked on the person's page: this payment is for exactly those
  const picked = useMemo(() => (txnIds?.length && ledger ? ledger.items.filter((i) => txnIds.includes(i.txn.id) && i.remaining > 0.005) : []), [txnIds, ledger]);
  const pickedTotal = round2(picked.reduce((n, i) => n + i.remaining, 0));

  const [mode, setMode] = useState<Mode>(banks.length ? 'bank' : 'cash');
  const [total, setTotal] = useState(() => (pickedTotal > 0 ? groupInput(String(pickedTotal)) : accountId ? '' : owes > 0 ? groupInput(String(owes)) : ''));
  const [bankIn, setBankIn] = useState('');
  const [cashIn, setCashIn] = useState('');
  const [bankId, setBankId] = useState<string | null>(banks[0]?.id ?? null);
  const [applies, setApplies] = useState<Applies>(accountId ?? 'billed');
  const [pickApplies, setPickApplies] = useState(false);
  const [date, setDate] = useState(today);
  const [dateOpen, setDateOpen] = useState(false);
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);

  if (!tag || !ledger) return null;
  const bankAcc = banks.find((b) => b.id === bankId) ?? null;
  const bankAmt = parseAmount(bankIn), cashAmt = parseAmount(cashIn), one = parseAmount(total);
  const received = mode === 'split' ? round2(bankAmt + cashAmt) : one;
  const bankPart = mode === 'bank' ? one : mode === 'split' ? bankAmt : 0;
  const cashPart = mode === 'cash' ? one : mode === 'split' ? cashAmt : 0;
  const stillOwes = Math.max(0, round2(owes - received));
  const plan = allocate(groups, received, applies);
  const extraOverPicked = picked.length ? Math.max(0, round2(received - pickedTotal)) : 0;

  const pickMode = (m: Mode) => {
    haptic(8);
    if (m === 'split' && mode !== 'split') { setBankIn(''); setCashIn(''); }
    if (m !== 'split' && mode === 'split' && received > 0) setTotal(groupInput(String(received)));
    setMode(m);
  };

  const save = () => {
    if (received <= 0) return;
    const how = mode === 'split' ? `Bank ${fmtMoney(bankPart)} + cash ${fmtMoney(cashPart)}` : '';
    const text = [how, note.trim()].filter(Boolean).join(' · ');
    const base = { tagId, date, note: text, method: mode };
    if (picked.length) {
      const cards = new Set(picked.map((i) => i.txn.accountId));
      addSettlement({ ...base, amount: received, txnIds: picked.map((i) => i.txn.id), accountId: cards.size === 1 ? [...cards][0] : null });
    } else if (plan.general) addSettlement({ ...base, amount: received, accountId: null });
    else {
      for (const r of plan.rows) addSettlement({ ...base, amount: r.take, accountId: r.g.account.id });
      if (plan.extra > 0.004) addSettlement({ ...base, amount: plan.extra, accountId: null });
    }
    if (bankPart > 0.004 && bankAcc) addTxns([{ accountId: bankAcc.id, type: 'income', amount: bankPart, date, category: 'Transfer', description: `Received from ${tag.name}`, note: note.trim() }]);
    haptic([12, 40, 18]);
    toast(`${fmtMoney(received)} received from ${tag.name}`);
    close();
  };

  const bankBalance = bankAcc ? txns.filter((t) => t.accountId === bankAcc.id && t.date <= today).reduce((n, t) => n + (t.type === 'expense' || t.type === 'payment' ? -t.amount : t.amount), bankAcc.openingBalance) : 0;
  const barBank = received > 0 ? (bankPart / received) * 100 : 0;

  return (
    <Sheet arc title="Receive payment" onClose={close} lead={<span className="rcv-av" style={vars({ '--c': tag.color })}><PersonAvatar tag={tag} /></span>} sub={<>From {tag.name}, owes <Money v={owes} decimals={2} /></>}>
      <div className="rcv-q">How did {tag.name} pay?</div>
      <div className="rcv-modes">
        {([['cash', 'Cash in hand', Banknote], ['bank', 'Received at bank', Landmark], ['split', 'Bank + cash', ArrowLeftRight]] as const).map(([m, label, Icon]) => (
          <button key={m} className={cx('rcv-mode', mode === m && 'on')} onClick={() => pickMode(m)} aria-pressed={mode === m}>
            {mode === m && <span className="rcv-tick"><Check size={11} strokeWidth={3} /></span>}
            <Icon size={20} /><span>{label}</span>
          </button>
        ))}
      </div>

      <div className="rcv-tot">
        <div>
          <span>Total received</span>
          {mode === 'split'
            ? <b className="num"><Money v={received} decimals={2} /></b>
            : <label className="rcv-amt"><i>₹</i><input inputMode="decimal" value={total} onChange={(e) => setTotal(groupInput(e.target.value))} placeholder="0" aria-label="Total received" autoFocus /></label>}
        </div>
        <div className="r"><span>{tag.name} will still owe</span><b className="num"><Money v={stillOwes} decimals={2} /></b></div>
      </div>
      {owes > 0 && mode !== 'split' && (picked.length
        ? <button className="rcv-all" onClick={() => setTotal(groupInput(String(pickedTotal)))}>{picked.length === 1 ? 'This spend' : `These ${picked.length} spends`} · {fmtMoney(pickedTotal)}</button>
        : <button className="rcv-all" onClick={() => setTotal(groupInput(String(owes)))}>Everything · {fmtMoney(owes)}</button>)}

      {mode === 'split' && (
        <>
          <div className="rcv-split">
            <label className="rcv-part bank"><span className="ic"><Landmark size={20} /></span><span className="t"><em>At bank</em><span><i>₹</i><input inputMode="decimal" value={bankIn} onChange={(e) => setBankIn(groupInput(e.target.value))} placeholder="0" aria-label="Amount at bank" /></span></span></label>
            <label className="rcv-part cash"><span className="ic"><Banknote size={20} /></span><span className="t"><em>Cash in hand</em><span><i>₹</i><input inputMode="decimal" value={cashIn} onChange={(e) => setCashIn(groupInput(e.target.value))} placeholder="0" aria-label="Cash in hand" /></span></span></label>
          </div>
          {received > 0 && (
            <>
              <div className="rcv-bar"><i className="b" style={{ width: `${barBank}%` }} /><i className="c" style={{ width: `${100 - barBank}%` }} /></div>
              <div className="rcv-sum"><Check size={14} strokeWidth={3} /> {fmtMoney(bankPart, { decimals: 2 })} + {fmtMoney(cashPart, { decimals: 2 })} = {fmtMoney(received, { decimals: 2 })}</div>
            </>
          )}
        </>
      )}

      {bankPart > 0.004 && (bankAcc ? (
        <div className="rcv-card">
          <div className="rcv-card-h"><span className="ic bank"><Landmark size={18} /></span><div><b>Bank part goes to {bankAcc.bank}, {bankAcc.last4}</b><span>Added as a credit in Savings, {date === today ? 'today' : fmtDate(date)}</span></div></div>
          <div className="rcv-bal">Balance <Money v={bankBalance} decimals={2} /> <ChevronRight size={14} /> <b><Money v={bankBalance + bankPart} decimals={2} /></b></div>
          {banks.length > 1 && <div style={{ marginTop: 10 }}><AccountSelect accounts={banks} value={bankAcc.id} onChange={setBankId} /></div>}
        </div>
      ) : (
        <div className="rcv-card"><div className="rcv-card-h"><span className="ic bank"><Landmark size={18} /></span><div><b>No savings account yet</b><span>Add one under Cards to see this money land there. For now it is only noted.</span></div></div></div>
      ))}

      {picked.length > 0 ? (
        <div className="rcv-card">
          <div className="rcv-card-h2"><b>Applies to {picked.length} chosen {picked.length === 1 ? 'spend' : 'spends'}</b></div>
          {picked.map((i) => <div key={i.txn.id} className="rcv-line"><b className="ell">{i.txn.description || i.txn.category}</b> {fmtDate(i.txn.date)} · <Money v={i.remaining} decimals={2} /></div>)}
          {received > 0 && received < pickedTotal - 0.005 && <div className="rcv-line muted">Less than these spends need. The oldest of them is cleared first.</div>}
          {extraOverPicked > 0.004 && <div className="rcv-line muted"><Money v={extraOverPicked} decimals={2} /> is more than these spends need. The rest goes to {tag.name}’s oldest spends.</div>}
        </div>
      ) : (
      <div className="rcv-card">
        <div className="rcv-card-h2"><b>Applies to</b><button onClick={() => setPickApplies(!pickApplies)}>{applies === 'billed' ? 'Billed first' : applies === 'oldest' ? 'Oldest first' : title(groups.find((g) => g.account.id === applies) ?? groups[0] ?? ({ account: { bank: 'Card', name: '' } } as LedgerGroup))}</button></div>
        {pickApplies && (
          <div className="rcv-banks">
            <button className={cx('bf-chip', applies === 'billed' && 'on')} onClick={() => { setApplies('billed'); setPickApplies(false); }}>Billed first</button>
            <button className={cx('bf-chip', applies === 'oldest' && 'on')} onClick={() => { setApplies('oldest'); setPickApplies(false); }}>Oldest first</button>
            {groups.length > 1 && groups.map((g) => <button key={g.account.id} className={cx('bf-chip', applies === g.account.id && 'on')} onClick={() => { setApplies(g.account.id); setPickApplies(false); }}>{title(g)}</button>)}
          </div>
        )}
        {received <= 0 ? <div className="rcv-line muted">Enter the amount to see which bills it clears.</div>
          : plan.general ? <div className="rcv-line">Matched to the oldest spends first.</div>
          : plan.rows.map((r) => (
            <div key={r.g.account.id} className="rcv-line"><b>{title(r.g)}</b> <Money v={r.take} decimals={2} /> {r.take >= r.g.remaining - 0.005 ? 'cleared' : <>of <Money v={r.g.remaining} decimals={2} /></>}</div>
          ))}
        {plan.extra > 0.004 && <div className="rcv-line muted"><Money v={plan.extra} decimals={2} /> is more than {tag.name} owes. It stays as extra paid.</div>}
      </div>
      )}

      <div className="rcv-meta">
        <button type="button" className="rcv-date" aria-expanded={dateOpen} onClick={() => { haptic(6); setDateOpen(!dateOpen); }}><CalendarDays size={16} /> <span>{date === today ? `Today, ${fmtDate(date, true)}` : fmtDate(date, true)}</span></button>
        <button className="rcv-note" onClick={() => setNoteOpen(!noteOpen)}><FileText size={16} /> {note ? note : 'Add a note'}</button>
      </div>
      {dateOpen && <DatePanel value={date} today={today} onPick={(v) => { setDate(v); setDateOpen(false); }} />}
      {noteOpen && <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="GPay, cash, bank transfer…" maxLength={60} autoFocus />}

      <button className="rcv-save" disabled={received <= 0} onClick={save}><Check size={20} /> Save payment</button>
      <p className="rcv-foot">{cashPart > 0 ? 'The cash part stays with you and is not added to any account.' : bankPart > 0 ? 'The bank part is added to your savings account as a credit.' : ''}</p>
    </Sheet>
  );
}
