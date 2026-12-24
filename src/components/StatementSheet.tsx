import { useMemo, useState } from 'react';
import { Check, Download, Pencil, StickyNote } from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { round2, statementHistory, statusColor, txnsInStatement } from '../lib/cycle';
import { daysLabel, diffDays, fmtDate } from '../lib/dates';
import { fmtMoney } from '../lib/format';
import { exportStatementPdf } from '../lib/pdf';
import { Money, Pill, Sheet, vars } from './ui';
import { TxnRow } from './TxnRow';

export const STMT_LABEL: Record<string, string> = { clear: 'No dues', paid: 'Paid', partial: 'Part paid', due: 'Due', overdue: 'Overdue', carried: 'Carried over' };

export function StatementSheet({ accountId, stmtDate, cycle }: { accountId: string; stmtDate: string; cycle?: string }) {
  const close = useUI((s) => s.close);
  const open = useUI((s) => s.open);
  const { accounts, txns, tags, statements, today, toast } = useStore();
  const acc = accounts.find((a) => a.id === accountId);
  const [busy, setBusy] = useState(false);
  const k = cycle ?? stmtDate;
  const row = useMemo(() => (acc ? statementHistory(acc, txns, today, 48, statements).find((r) => r.key === k || r.stmtDate === k) : undefined), [acc, txns, today, statements, k]);
  const parts = useMemo(() => (acc && row ? txnsInStatement(acc, txns, today, statements, row.key) : { inBill: [], paidAfter: [] }), [acc, txns, today, statements, row]);
  if (!acc || !row) return null;
  const tagMap = new Map(tags.map((t) => [t.id, t]));
  const c = statusColor(row.status);
  const remaining = round2(Math.max(0, row.closing - row.paid));
  const diff = row.bankAmount != null ? round2(row.bankAmount - row.tracked) : 0;

  const pdf = async () => {
    setBusy(true);
    try {
      await exportStatementPdf({ account: acc, row, inBill: parts.inBill, paidAfter: parts.paidAfter, tags, today, owner: useStore.getState().settings.displayName });
      toast('Statement PDF downloaded');
    } catch (e) { toast('Could not create the PDF: ' + (e as Error).message, 'err'); }
    setBusy(false);
  };

  return (
    <Sheet title={`${acc.bank} statement`} onClose={close} right={<Pill color={c}>{STMT_LABEL[row.status]}</Pill>}>
      <div className="panel accent" style={vars({ '--c': c })}>
        <div className="row between">
          <div className="tiny muted bold">Statement dated {fmtDate(row.stmtDate, true)}{row.edited ? ' · edited' : ''}</div>
          <div className="tiny muted">••{acc.last4}</div>
        </div>
        <div className="num bold" style={{ fontSize: 32 }}><Money v={row.closing} decimals={2} /></div>
        <div className="small muted">Due by <b style={{ color: 'var(--ink)' }}>{fmtDate(row.dueDate, true)}</b>{remaining > 0 && row.isLatest ? ` · ${daysLabel(diffDays(row.dueDate, today))}` : ''}</div>
        <div className="tiny muted">covers {fmtDate(row.periodStart)} – {fmtDate(row.periodEnd)}</div>
        <div className="row" style={{ gap: 8, marginTop: 10 }}>
          <div className="tile grow"><div className="kpi-l">Purchases</div><div className="kpi-v"><Money v={row.spends} /></div></div>
          <div className="tile grow"><div className="kpi-l">Paid</div><div className="kpi-v"><Money v={row.paid} /></div></div>
          <div className="tile grow"><div className="kpi-l">Left</div><div className="kpi-v" style={{ color: remaining > 0 ? c : 'var(--good)' }}>{remaining > 0 ? <Money v={remaining} /> : <Check size={18} />}</div></div>
        </div>
        {row.bankAmount != null && Math.abs(diff) >= 0.01 && <div className="tiny" style={{ marginTop: 8, color: 'var(--warn)' }}>Bank says {fmtMoney(row.bankAmount, { decimals: 2 })}; your entries add up to {fmtMoney(row.tracked, { decimals: 2 })} ({diff > 0 ? '+' : '−'}{fmtMoney(Math.abs(diff), { decimals: 2 })} — fees, interest or a missing entry?).</div>}
        {row.note && <div className="tiny muted row" style={{ marginTop: 6, gap: 6, alignItems: 'flex-start' }}><StickyNote size={13} style={{ flex: 'none', marginTop: 1 }} /> {row.note}</div>}
      </div>

      <div className="row" style={{ gap: 8 }}>
        {remaining > 0 && <button className="btn primary grow" onClick={() => open({ type: 'payBill', accountId: acc.id, cycle: row.key })}>Mark as paid</button>}
        <button className="btn grow" onClick={() => open({ type: 'stmtEdit', accountId: acc.id, cycle: row.key })}><Pencil size={16} /> Edit dates</button>
        <button className="btn icon" aria-label="Download PDF" onClick={pdf} disabled={busy}><Download size={17} /></button>
      </div>

      <div className="sec-title">In this bill <small>{parts.inBill.length}</small></div>
      <div className="panel flush list">
        {parts.inBill.length === 0 && <div className="empty" style={{ padding: 18 }}>No transactions on this statement.</div>}
        {parts.inBill.map((t) => <TxnRow key={t.id} swipe={false} t={t} acc={acc} tag={t.tagId ? tagMap.get(t.tagId) : undefined} onClick={() => open({ type: 'txn', id: t.id })} />)}
      </div>
      {parts.paidAfter.length > 0 && (
        <>
          <div className="sec-title">Paid towards it <small>{parts.paidAfter.length}</small></div>
          <div className="panel flush list">
            {parts.paidAfter.map((t) => <TxnRow key={t.id} swipe={false} t={t} acc={acc} onClick={() => open({ type: 'txn', id: t.id })} />)}
          </div>
        </>
      )}
    </Sheet>
  );
}
