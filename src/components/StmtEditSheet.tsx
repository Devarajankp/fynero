import { useMemo, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { buildCycles, statementHistory } from '../lib/cycle';
import { addDays, fmtDate } from '../lib/dates';
import { fmtMoney, groupInput, parseAmount } from '../lib/format';
import { Field, Sheet } from './ui';

/** Change ONE month's statement date, due date or the amount printed on the bank's statement. */
export function StmtEditSheet({ accountId, cycle }: { accountId: string; cycle: string }) {
  const close = useUI((s) => s.close);
  const open = useUI((s) => s.open);
  const { accounts, txns, statements, today, setStatement, toast } = useStore();
  const acc = accounts.find((a) => a.id === accountId);
  const c = useMemo(() => (acc ? buildCycles(acc, statements, cycle, addDays(today, 62)).find((x) => x.key === cycle) : undefined), [acc, statements, cycle, today]);
  const tracked = useMemo(() => (acc ? statementHistory(acc, txns, today, 48, statements).find((r) => r.key === cycle)?.tracked ?? null : null), [acc, txns, today, statements, cycle]);

  const [stmt, setStmt] = useState(c?.stmt ?? cycle);
  const [due, setDue] = useState(c?.due ?? addDays(cycle, acc?.dueDays ?? 20));
  const [dueTouched, setDueTouched] = useState(!!c?.edited && c.due !== addDays(c.stmt, acc?.dueDays ?? 20));
  const [billed, setBilled] = useState(c?.billed != null ? groupInput(String(c.billed)) : '');
  const [note, setNote] = useState(c?.note ?? '');
  if (!acc || !c) return null;

  const autoDue = addDays(stmt, acc.dueDays);
  const badOrder = due < stmt;
  const bank = parseAmount(billed);

  const save = () => {
    setStatement(acc.id, cycle, {
      stmtDate: stmt && stmt !== cycle ? stmt : null,
      dueDate: due && due !== autoDue ? due : null,
      billed: billed.trim() ? bank : null,
      note: note.trim()
    });
    toast('Statement updated');
    close();
  };
  const reset = () => {
    setStatement(acc.id, cycle, { stmtDate: null, dueDate: null, billed: null, note: '' });
    toast('Back to automatic');
    close();
  };

  return (
    <Sheet title="Edit this statement" onClose={close}>
      <div className="hint"><span><CalendarClock size={16} /></span><div>
        <b>{acc.bank} {acc.name} ••{acc.last4}</b> — Fynero makes a statement on day <b>{acc.billingDay}</b> of every month and sets the due date <b>{acc.dueDays} days</b> later. If the bank was different <i>this month</i>, fix it here.
      </div></div>

      <Field label="Statement date" hint={stmt !== cycle ? `Usually ${fmtDate(cycle, true)}` : 'Matches your billing day'}>
        <input type="date" className="input" value={stmt} onChange={(e) => { if (!e.target.value) return; setStmt(e.target.value); if (!dueTouched) setDue(addDays(e.target.value, acc.dueDays)); }} />
      </Field>
      <Field label="Due date" hint={due !== autoDue ? `Usually ${fmtDate(autoDue, true)} (${acc.dueDays} days after)` : `${acc.dueDays} days after the statement`}>
        <input type="date" className="input" value={due} onChange={(e) => { if (!e.target.value) return; setDue(e.target.value); setDueTouched(true); }} />
        {badOrder && <span className="tiny" style={{ color: 'var(--bad)' }}>The due date is before the statement date.</span>}
      </Field>
      <Field label="Amount on the bank's statement (optional)" hint={tracked != null ? `Fynero adds up ${fmtMoney(tracked, { decimals: 2 })} from your entries. Fill this only if the bank’s total is different.` : undefined}>
        <input className="input" inputMode="decimal" placeholder={tracked != null ? groupInput(String(tracked)) : 'Same as tracked'} value={billed} onChange={(e) => setBilled(groupInput(e.target.value))} />
      </Field>
      <Field label="Note (optional)"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} placeholder="e.g. bank moved the date for the holiday" /></Field>

      <div className="row" style={{ gap: 10 }}>
        {c.edited && <button className="btn" onClick={reset}>Back to automatic</button>}
        <button className="btn primary grow" disabled={badOrder} onClick={save}>Save</button>
      </div>
      <button className="btn ghost sm" style={{ alignSelf: 'center' }} onClick={() => open({ type: 'card', id: acc.id })}>Change the billing day for every month →</button>
    </Sheet>
  );
}
