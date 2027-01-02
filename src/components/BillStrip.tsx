import { Check } from 'lucide-react';
import type { CardState } from '../lib/cycle';
import { Money, cx } from './ui';

/** The two facts every card tile answers at a glance: is the bill paid, and how much is waiting for the next bill. */
export function BillStrip({ st }: { st: CardState }) {
  const due = st.billedDue > 0.005;
  const paid = !due && st.billedTotal > 0.005;
  const un = st.unbilled > 0.005;
  return (
    <span className="bstrip">
      <span className={cx('bs', due ? 'due' : paid ? 'paid' : 'none')}>
        {due ? <><em>Billed, to pay</em><b className="num"><Money v={st.billedDue} /></b></> : paid ? <><em>Bill</em><b><Check size={13} strokeWidth={3} /> Paid</b></> : <><em>Bill</em><b>Nothing due</b></>}
      </span>
      <span className={cx('bs', un ? 'un' : 'none')}>
        <em>Unbilled</em><b className="num">{un ? <Money v={st.unbilled} /> : 'None'}</b>
      </span>
    </span>
  );
}
