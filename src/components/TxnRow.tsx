import { Pencil, Trash2 } from 'lucide-react';
import type { Account, Tag, Txn } from '../data/types';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { owedAmount } from '../lib/cycle';
import { fmtDate } from '../lib/dates';
import { sharesOf } from '../lib/shares';
import { CatIcon, Money, cx, vars } from './ui';
import { SwipeRow } from './SwipeRow';
import { PersonAvatar } from './ProfileAvatar';

/** Credits (money in, payments, refunds) show a green "+", debits (money out, spends) a red "−". */
export const isCredit = (t: Txn) => t.type !== 'expense';

export function TxnRow({ t, acc, tag, onClick, showAcc, swipe = true, showDate }: { t: Txn; acc?: Account; tag?: Tag; onClick?: () => void; showAcc?: boolean; swipe?: boolean; showDate?: boolean }) {
  const plus = isCredit(t);
  const linked = !!t.groupId;
  const bank = acc?.kind === 'savings';
  const allTags = useStore((s) => s.tags);
  // a spend for several people: the first person's chip, then "+2"
  const crowd = t.extraTags?.length ? sharesOf(t).map((x) => allTags.find((g) => g.id === x.tagId)?.name).filter(Boolean) as string[] : [];
  const more = Math.max(0, crowd.length - 1);
  const word = bank && !showDate ? (plus ? 'Credit' : 'Debit') : '';

  const del = () => {
    const st = useStore.getState();
    const rows = st.txns.filter((x) => x.id === t.id || (t.groupId && x.groupId === t.groupId));
    st.removeTxn(t.id);
    st.toast(rows.length > 1 ? 'Deleted both linked entries' : 'Deleted', 'info', { label: 'Undo', run: () => { st.addTxns(rows); } });
  };

  const row = (
    <button className="item" onClick={onClick}>
      <CatIcon category={t.category} linked={linked} />
      <div className="item-main">
        <div className="item-t ell">{t.description || t.category}</div>
        <div className="item-s ell row" style={{ gap: 6 }}>
          <span className="ell">{showDate && <>{fmtDate(t.date)} · </>}{word && <b className={plus ? 'amt-pos' : 'amt-neg'} style={{ fontWeight: 700 }}>{word} · </b>}{t.category}{showAcc && acc ? ` · ${acc.bank} ${acc.last4}` : ''}</span>
          {tag && (
            <span className="tag-chip" style={vars({ '--c': tag.color })} title={crowd.length > 1 ? crowd.join(', ') : undefined}>
              <PersonAvatar tag={tag} />{tag.name}{more ? ` +${more}` : t.tagAmount != null && t.tagAmount < t.amount ? ' · part' : ''}
            </span>
          )}
        </div>
        {t.note && <div className="item-n ell">{t.note.split('\n')[0]}</div>}
      </div>
      <div className="item-end">
        <div className={cx('bold', plus ? 'pos' : 'neg')}>{plus ? '+' : '−'}<Money v={t.amount} /></div>
        {tag && t.type === 'expense' && <div className="item-s">{more ? 'owe' : 'owes'} <Money v={owedAmount(t)} /></div>}
      </div>
    </button>
  );

  if (!swipe) return row;
  return (
    <SwipeRow actions={[
      { label: 'Edit', icon: <Pencil />, color: 'var(--info)', onClick: () => useUI.getState().open({ type: 'txnEdit', id: t.id }) },
      { label: 'Delete', icon: <Trash2 />, color: 'var(--bad)', onClick: del }
    ]}>{row}</SwipeRow>
  );
}
