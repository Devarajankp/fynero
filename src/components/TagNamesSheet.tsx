import { useMemo, useState } from 'react';
import { Check, Info, Undo2 } from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { statementHistory, txnsInStatement } from '../lib/cycle';
import { matchPerson } from '../lib/names';
import { addDays, fmtDate, todayISO } from '../lib/dates';
import { Money, Sheet, cx } from './ui';
import type { Tag, Txn } from '../data/types';

interface Hit { txn: Txn; tag: Tag; closed: boolean; card: string }

/**
 * "Tag past spends by name", made safe: you see exactly which spends would be tagged to whom,
 * spends in bills that are already paid are left out unless you ask for them, you tick what you want,
 * and one tap on Undo puts everything back.
 */
export function TagNamesSheet() {
  const close = useUI((s) => s.close);
  const { accounts, tags, txns, statements, retag, restoreTxns, toast } = useStore();
  const [showClosed, setShowClosed] = useState(false);
  const [off, setOff] = useState<Set<string>>(new Set());
  const today = todayISO();

  const hits = useMemo<Hit[]>(() => {
    const people = tags.filter((t) => !t.archived);
    const accMap = new Map(accounts.map((a) => [a.id, a]));
    // spends that sit in a statement that is already paid (or empty) count as closed
    const closed = new Set<string>();
    for (const a of accounts) {
      if (a.kind !== 'credit') continue;
      for (const r of statementHistory(a, txns, today, 36, statements)) {
        if (r.status === 'paid' || r.status === 'clear') txnsInStatement(a, txns, today, statements, r.key).inBill.forEach((t) => closed.add(t.id));
      }
    }
    const recent = addDays(today, -60);
    const out: Hit[] = [];
    for (const t of txns) {
      if (t.tagId || t.type !== 'expense' || !t.description) continue;
      const tag = matchPerson(t.description, people);
      if (!tag) continue;
      const a = accMap.get(t.accountId);
      const isClosed = closed.has(t.id) || (a?.kind === 'savings' && t.date < recent);
      out.push({ txn: t, tag, closed: isClosed, card: a ? (a.name || a.bank) : '' });
    }
    return out.sort((x, y) => (x.txn.date < y.txn.date ? 1 : -1));
  }, [accounts, tags, txns, statements, today]);

  const openHits = hits.filter((h) => !h.closed);
  const closedHits = hits.filter((h) => h.closed);
  const shown = showClosed ? hits : openHits;
  const chosen = shown.filter((h) => !off.has(h.txn.id));
  const total = chosen.reduce((s, h) => s + h.txn.amount, 0);
  const groups = useMemo(() => {
    const m = new Map<string, Hit[]>();
    for (const h of shown) (m.get(h.tag.id) ?? m.set(h.tag.id, []).get(h.tag.id)!).push(h);
    return [...m.values()];
  }, [shown]);

  const flip = (id: string) => setOff((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const apply = () => {
    const before = retag(chosen.map((h) => ({ id: h.txn.id, tagId: h.tag.id })));
    close();
    toast(`Tagged ${before.length} spend${before.length === 1 ? '' : 's'}`, 'ok', { label: 'Undo', run: () => { restoreTxns(before); toast('Put back as it was'); } });
  };

  return (
    <Sheet title="Tag past spends by name" onClose={close}>
      <div className="hint"><span><Info size={16} /></span><div>These spends have no person yet, but their description has a person’s name. <b>Nothing changes until you tap Tag.</b> You can undo it right after.</div></div>

      {shown.length === 0 && (
        <div className="muted small" style={{ padding: '14px 4px' }}>
          {hits.length === 0 ? 'No untagged spend mentions a person’s name.' : 'Every match is in a bill that is already paid. Turn on the switch below if you still want to see them.'}
        </div>
      )}

      {groups.map((g) => (
        <section key={g[0].tag.id} className="tn-grp">
          <div className="tn-h"><i style={{ background: g[0].tag.color || 'var(--a)' }}>{g[0].tag.name.slice(0, 1).toUpperCase()}</i><b>{g[0].tag.name}</b><span>{g.length} spend{g.length === 1 ? '' : 's'}</span></div>
          {g.map((h) => {
            const on = !off.has(h.txn.id);
            return (
              <button key={h.txn.id} type="button" role="checkbox" aria-checked={on} className={cx('tn-row', on && 'on')} onClick={() => flip(h.txn.id)}>
                <span className="tn-ck">{on && <Check size={14} strokeWidth={3} />}</span>
                <span className="tn-t"><b>{h.txn.description}</b><span>{fmtDate(h.txn.date)} · {h.card}{h.closed ? ' · paid bill' : ''}</span></span>
                <Money v={h.txn.amount} />
              </button>
            );
          })}
        </section>
      ))}

      {closedHits.length > 0 && (
        <label className="tn-old">
          <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} />
          <span>Also show {closedHits.length} older spend{closedHits.length === 1 ? '' : 's'} from bills that are already paid</span>
        </label>
      )}

      <button className="btn primary block" disabled={chosen.length === 0} onClick={apply}>
        <Check size={17} /> Tag {chosen.length} spend{chosen.length === 1 ? '' : 's'}{chosen.length ? <> · <Money v={total} /></> : null}
      </button>
      <p className="tiny muted center"><Undo2 size={12} style={{ verticalAlign: -2 }} /> Undo appears for a few seconds after tagging.</p>
    </Sheet>
  );
}
