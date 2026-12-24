import { useMemo } from 'react';
import { Download, FileText } from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { statementHistory, statusColor, txnsInStatement } from '../lib/cycle';
import { fmtDate } from '../lib/dates';
import { exportStatementPdf } from '../lib/pdf';
import { Empty, Money, Sheet } from './ui';
import { STMT_LABEL } from './StatementSheet';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The Statement button on Home: the current statement and the earlier ones, each to open or download as a PDF. */
export function StatementsListSheet({ accountId }: { accountId: string }) {
  const close = useUI((s) => s.close);
  const open = useUI((s) => s.open);
  const { accounts, txns, tags, statements, today, toast, settings } = useStore();
  const acc = accounts.find((a) => a.id === accountId);
  const history = useMemo(() => (acc ? statementHistory(acc, txns, today, 36, statements) : []), [acc, txns, today, statements]);
  if (!acc) return null;

  const pdf = async (h: (typeof history)[number]) => {
    try {
      const parts = txnsInStatement(acc, txns, today, statements, h.key);
      await exportStatementPdf({ account: acc, row: h, inBill: parts.inBill, paidAfter: parts.paidAfter, tags, today, owner: settings.displayName });
      toast('PDF downloaded');
    } catch (e) { toast('Could not create the PDF: ' + (e as Error).message, 'err'); }
  };
  const list = history.slice(0, 7);
  return (
    <Sheet title="Statements" sub={`${acc.name || acc.bank} ${acc.last4}`} onClose={close}>
      {list.length === 0 && <Empty icon={<FileText size={22} />} title="No statements yet">Statements appear automatically once you have spends.</Empty>}
      <div className="panel flush act-rows">
        {list.map((h, i) => {
          const c = statusColor(h.status);
          const unpaid = h.status === 'due' || h.status === 'overdue' || h.status === 'partial';
          return (
            <div key={h.key} className="item st-row">
              <button className="st-main" onClick={() => open({ type: 'statement', accountId: acc.id, stmtDate: h.stmtDate, cycle: h.key })}>
                <div className="item-ic st-ic"><FileText /></div>
                <div className="item-main">
                  <div className="item-t">{MONTHS[Number(h.stmtDate.slice(5, 7)) - 1]} {h.stmtDate.slice(0, 4)}{i === 0 ? ' · Current' : i === 1 ? ' · Previous' : ''}</div>
                  <div className="item-s">{unpaid ? `Due ${fmtDate(h.dueDate)}` : `Statement ${fmtDate(h.stmtDate)}`}</div>
                </div>
                <div className="item-end"><div className="bold"><Money v={h.closing} /></div><div className="st-state" style={{ color: c }}>{unpaid && h.status === 'due' ? 'Unpaid' : STMT_LABEL[h.status]}</div></div>
              </button>
              <button className="dl-btn" aria-label={`Download ${fmtDate(h.stmtDate)} statement`} onClick={() => pdf(h)}><Download size={16} /></button>
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}
