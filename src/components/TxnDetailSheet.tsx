import { useMemo, useState, type ReactNode } from 'react';
import { Copy, Pencil, Share2, Trash2 } from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { catOf } from '../lib/categories';
import { buildCycles, cycleIndexOf } from '../lib/cycle';
import { joinNames, sharesOf } from '../lib/shares';
import { addDays, fmtDate, weekday } from '../lib/dates';
import { haptic } from '../lib/device';
import { shareBlob } from '../lib/share';
import { CatIcon, Money, Pill, Sheet, cx, vars } from './ui';
import { PersonAvatar } from './ProfileAvatar';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="item nolead" style={{ minHeight: 44, alignItems: 'flex-start' }}>
      <div className="item-s" style={{ width: 96, flex: 'none', marginTop: 2 }}>{label}</div>
      <div className="item-main bold small" style={{ textAlign: 'right', wordBreak: 'break-word' }}>{children}</div>
    </div>
  );
}

/** Tap a transaction → this opens first. Look at everything, then choose Edit, Copy or Delete. */
export function TxnDetailSheet({ id }: { id: string }) {
  const close = useUI((s) => s.close);
  const open = useUI((s) => s.open);
  const { txns, accounts, tags, statements, today, removeTxn, addTxns, toast } = useStore();
  const t = txns.find((x) => x.id === id);
  const acc = t ? accounts.find((a) => a.id === t.accountId) : undefined;
  const tag = t?.tagId ? tags.find((x) => x.id === t.tagId) : undefined;
  // everyone this spend was for, with what each owes
  const people = t ? sharesOf(t).flatMap((s) => { const g = tags.find((x) => x.id === s.tagId); return g ? [{ tag: g, amount: s.amount }] : []; }) : [];
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const group = t?.groupId ? txns.filter((x) => x.groupId === t.groupId && x.id !== t.id) : [];
  const other = group[0] ? accounts.find((a) => a.id === group[0].accountId) : undefined;

  // which statement does this one belong to?
  const stmt = useMemo(() => {
    if (!t || !acc || acc.kind !== 'credit') return null;
    const from = t.billedOn && t.billedOn < t.date ? t.billedOn : t.date;
    const cycles = buildCycles(acc, statements, from, addDays(today, 62));
    const i = cycleIndexOf(t, cycles);
    if (t.type === 'payment') return i > 0 ? { c: cycles[i - 1], kind: 'paid' as const } : null;
    return cycles[i] ? { c: cycles[i], kind: 'billed' as const } : null;
  }, [t, acc, statements, today]);

  if (!t) return null;
  const cat = catOf(t.category);
  const plus = t.type !== 'expense';
  const isTransfer = t.category === 'Transfer';
  const typeLabel = t.type === 'payment' ? 'Bill payment' : t.type === 'refund' ? 'Refund' : isTransfer ? (plus ? 'Transfer in' : 'Transfer out') : plus ? (acc?.kind === 'savings' ? 'Credit' : 'Money in') : acc?.kind === 'savings' ? 'Debit' : 'Spend';
  const color = plus ? 'var(--good)' : 'var(--bad)';

  const copy = () => {
    if (group.length) { toast('Linked entries can’t be copied — add a new one instead.', 'info'); return; }
    addTxns([{ accountId: t.accountId, amount: t.amount, type: t.type, category: t.category, description: t.description, note: t.note, tagId: t.tagId, tagAmount: t.tagAmount, extraTags: t.extraTags ?? null, date: today }]);
    haptic(12);
    toast('Copied to today');
    close();
  };
  const del = () => {
    if (!confirm) { setConfirm(true); setTimeout(() => setConfirm(false), 3500); return; }
    removeTxn(t.id);
    toast(group.length ? 'Deleted both linked entries' : 'Deleted');
    close();
  };

  const share = async () => {
    if (!acc) return;
    setBusy(true);
    try {
      const { renderTxnImage } = await import('../lib/share');
      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      const blob = await renderTxnImage({
        txn: t, account: acc, tag, people, today, owner: useStore.getState().settings.displayName,
        statement: stmt ? { stmtDate: stmt.c.stmt, dueDate: stmt.c.due, kind: stmt.kind } : null
      }, dark);
      const r = await shareBlob(blob, `neocard-${t.date}-${t.id.slice(0, 6)}.png`, t.description || t.category);
      if (r === 'downloaded') toast('Image saved. Send it from your gallery or files.');
    } catch (e) { toast('Could not make the image: ' + (e as Error).message, 'err'); }
    setBusy(false);
  };

  return (
    <Sheet title="Transaction" onClose={close} right={<Pill color={color}>{typeLabel}</Pill>}>
      <div className="panel accent" style={vars({ '--c': color, padding: '14px 14px 12px' })}>
        <div className="row" style={{ gap: 12 }}>
          <CatIcon category={t.category} size={46} linked={group.length > 0} />
          <div className="grow">
            <div className="bold" style={{ fontSize: 16, lineHeight: 1.25, wordBreak: 'break-word' }}>{t.description || t.category}</div>
            <div className="tiny muted">{weekday(t.date)}, {fmtDate(t.date, true)}</div>
          </div>
        </div>
        <div className={cx('num bold', plus ? 'pos' : 'neg')} style={{ fontSize: 34, marginTop: 10 }}>{plus ? '+' : '−'}<Money v={t.amount} decimals={2} /></div>
        {t.type === 'expense' && people.map((p) => (
          <div key={p.tag.id} className="small row" style={{ color: 'var(--ink)', fontWeight: 650, gap: 6, marginTop: 6 }}><PersonAvatar tag={p.tag} size="sm" />{p.tag.name} owes <Money v={p.amount} decimals={2} />{people.length === 1 && p.amount < t.amount ? ' (their share)' : ''}</div>
        ))}
      </div>

      <div className="panel flush list plain">
        <Row label="Account">{acc ? <>{acc.bank}{acc.name ? ' ' + acc.name : ''} <span style={{ whiteSpace: 'nowrap' }}>••{acc.last4}</span></> : '—'}</Row>
        <Row label="Category">{t.category}</Row>
        {tag && <Row label="Spent for">{people.length > 1 ? joinNames(people.map((p) => p.tag.name)) : tag.name}</Row>}
        {stmt && (
          <Row label={stmt.kind === 'paid' ? 'Paid towards' : 'On statement'}>
            {fmtDate(stmt.c.stmt, true)}
            <div className="tiny muted" style={{ fontWeight: 600 }}>due {fmtDate(stmt.c.due, true)}{t.billedOn && t.type !== 'payment' ? ' · moved here by you' : ''}</div>
          </Row>
        )}
        {group.length > 0 && <Row label="Linked to">{other ? `${other.bank} ••${other.last4}` : 'another entry'}<div className="tiny muted" style={{ fontWeight: 600 }}>edit or delete one and both change</div></Row>}
        {t.note && <Row label="Details"><span className="td-note">{t.note}</span></Row>}
      </div>

      <div className="row" style={{ gap: 10 }}>
        <button className="btn danger" onClick={del} aria-label="Delete transaction"><Trash2 size={17} />{confirm ? (group.length ? 'Delete both?' : 'Tap again') : ''}</button>
        {!group.length && <button className="btn" onClick={copy} aria-label="Copy to today"><Copy size={17} /></button>}
        <button className="btn" onClick={share} disabled={busy} aria-label="Share as image"><Share2 size={17} /></button>
        <button className="btn primary grow" onClick={() => open({ type: 'txnEdit', id: t.id })}><Pencil size={17} /> Edit</button>
      </div>
    </Sheet>
  );
}
