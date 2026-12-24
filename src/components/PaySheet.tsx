import { useMemo, useState } from 'react';
import { AlertTriangle, Check, FileText, Landmark, Smartphone } from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { round2, statementHistory, statusColor } from '../lib/cycle';
import { addDays, daysLabel, diffDays, fmtDate } from '../lib/dates';
import { DateField } from './DatePanel';
import { fmtMoney, groupInput, parseAmount } from '../lib/format';
import { haptic } from '../lib/device';
import { Chip, Field, Money, Pill, Sheet, vars } from './ui';
import { STMT_LABEL } from './StatementSheet';

/** "Mark as paid": records the bill payment (and the money-out of your savings account, if you pick one). */
export function PaySheet({ accountId, cycle }: { accountId: string; cycle?: string }) {
  const close = useUI((s) => s.close);
  const open = useUI((s) => s.open);
  const { accounts, txns, statements, today, payBill, toast } = useStore();
  const acc = accounts.find((a) => a.id === accountId);
  const row = useMemo(() => {
    if (!acc) return undefined;
    const h = statementHistory(acc, txns, today, 36, statements);
    return cycle ? h.find((r) => r.key === cycle || r.stmtDate === cycle) : h.find((r) => r.isLatest) ?? h[0];
  }, [acc, txns, today, statements, cycle]);

  const remaining = row ? round2(Math.max(0, row.closing - row.paid)) : 0;
  const [amount, setAmount] = useState(() => (remaining > 0 ? groupInput(String(remaining)) : ''));
  const [date, setDate] = useState(() => {
    if (!row || row.isLatest) return today;
    const d = row.dueDate > addDays(row.stmtDate, 1) ? row.dueDate : addDays(row.stmtDate, 1);
    return d > today ? today : d;
  });
  const [from, setFrom] = useState<string>('other');
  const [note, setNote] = useState('');
  if (!acc) return null;
  const savings = accounts.filter((a) => a.kind === 'savings' && !a.archived);

  if (!row) {
    return (
      <Sheet title="Mark as paid" onClose={close}>
        <div className="empty"><div className="big"><FileText size={20} /></div><b>No statement yet</b><p className="small">Add a few spends on this card first — the statement is made for you on day {acc.billingDay} of each month.</p></div>
      </Sheet>
    );
  }

  const amt = parseAmount(amount);
  const c = statusColor(row.status);
  const early = date <= row.stmtDate;
  const over = amt > remaining + 0.005 && remaining > 0;
  const full = amt > 0 && amt >= remaining - 0.005;

  const save = () => {
    if (amt <= 0) return;
    payBill({ accountId: acc.id, amount: amt, date, fromId: from === 'other' ? null : from, note: note.trim() });
    haptic([12, 40, 18]);
    toast(full ? `Marked paid · ${fmtMoney(amt, { decimals: 2 })}` : `Part payment saved · ${fmtMoney(amt, { decimals: 2 })}`);
    close();
  };

  return (
    <Sheet title="Mark as paid" onClose={close} right={<Pill color={c}>{STMT_LABEL[row.status]}</Pill>}>
      <div className="panel accent" style={vars({ '--c': c })}>
        <div className="tiny muted bold">{acc.bank} {acc.name} ••{acc.last4}</div>
        <div className="small muted">Statement {fmtDate(row.stmtDate, true)} · due {fmtDate(row.dueDate, true)}</div>
        <div className="num bold" style={{ fontSize: 30 }}>{remaining > 0 ? <Money v={remaining} decimals={2} /> : <span className="row" style={{ gap: 6, display: 'inline-flex', color: 'var(--good)' }}><Check size={22} /> Paid</span>}</div>
        <div className="tiny muted">{remaining > 0 ? <>left to pay · statement total <Money v={row.closing} /></> : <>statement total <Money v={row.closing} /></>}</div>
        {remaining > 0 && row.isLatest && <div className="tiny" style={{ color: c, fontWeight: 700, marginTop: 4 }}>{daysLabel(diffDays(row.dueDate, today))}</div>}
      </div>

      <div className="center">
        <div className="tiny muted bold">Amount you paid</div>
        <div className="row" style={{ justifyContent: 'center', gap: 4 }}>
          <span className="num" style={{ fontSize: 28, color: 'var(--muted)' }}>{fmtMoney(0).replace(/[0-9.,]/g, '')}</span>
          <input className="amount-in" style={{ width: 'auto', maxWidth: '70%', minWidth: 80 }} inputMode="decimal" placeholder="0" value={amount}
            onChange={(e) => setAmount(groupInput(e.target.value))} aria-label="Amount paid" size={Math.max(2, amount.length)} />
        </div>
        {remaining > 0 && (
          <div className="row" style={{ justifyContent: 'center', gap: 6, marginTop: 2 }}>
            <Chip on={full && !over} onClick={() => setAmount(groupInput(String(remaining)))}>Full {fmtMoney(remaining, { decimals: 2 })}</Chip>
            <Chip onClick={() => setAmount(groupInput(String(Math.round(remaining / 2))))}>Half</Chip>
          </div>
        )}
        {over && <div className="tiny" style={{ color: 'var(--info)', marginTop: 6 }}>More than this bill — the extra stays as a credit on the card.</div>}
      </div>

      <Field label="Paid on">
        <DateField label="Paid on" value={date} today={today} onChange={setDate} />
        {early && <span className="tiny" style={{ color: 'var(--warn)', paddingLeft: 2 }}><AlertTriangle size={12} style={{ verticalAlign: '-2px' }} /> This date is on/before the statement date, so it would count towards the previous bill. Pick a later date.</span>}
      </Field>

      <Field label="Paid from">
        <div className="chips-wrap">
          <Chip on={from === 'other'} onClick={() => setFrom('other')}><Smartphone size={14} /> UPI / other app</Chip>
          {savings.map((a) => <Chip key={a.id} on={from === a.id} onClick={() => setFrom(a.id)}><Landmark size={14} /> {a.bank} {a.last4}</Chip>)}
        </div>
        {savings.length === 0 && <span className="tiny muted" style={{ paddingLeft: 2 }}>Add a savings account (Home → Savings) if you want the money to leave it automatically.</span>}
      </Field>

      <Field label="Note (optional)"><textarea className="input ta" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Paid via Mobikwik. You can write several lines." maxLength={300} /></Field>

      <button className="btn primary block" disabled={amt <= 0} onClick={save}>{full ? 'Mark as fully paid' : 'Save part payment'}{amt > 0 ? ` · ${fmtMoney(amt, { decimals: 2 })}` : ''}</button>
      <button className="btn ghost sm" style={{ alignSelf: 'center' }} onClick={() => open({ type: 'stmtEdit', accountId: acc.id, cycle: row.key })}>Wrong dates or amount? Edit this statement</button>
    </Sheet>
  );
}
