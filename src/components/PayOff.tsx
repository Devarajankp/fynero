import { useState } from 'react';
import { Check } from 'lucide-react';
import { useStore } from '../data/store';
import type { LedgerGroup } from '../lib/cycle';
import { fmtMoney } from '../lib/format';
import { haptic } from '../lib/device';
import { Money, cx } from './ui';

type Part = 'billed' | 'unbilled' | 'both';

/**
 * "Paid off" for ONE card of one person. When the card has both a billed part and a not-billed-yet part,
 * the person picks what was paid: billed only, not billed yet only, or both. Every choice can be undone from the toast.
 */
export function PayOff({ tagId, g, label = 'Paid off', className }: { tagId: string; g: LedgerGroup; label?: string; className?: string }) {
  const { addSettlement, removeSettlement, toast, today, tags } = useStore();
  const [openOpts, setOpenOpts] = useState(false);
  const both = g.billedRemaining > 0.005 && g.unbilledRemaining > 0.005;
  const name = g.account.name || g.account.bank;
  const who = tags.find((t) => t.id === tagId)?.name ?? '';

  const pay = (part: Part) => {
    const amount = part === 'billed' ? g.billedRemaining : part === 'unbilled' ? g.unbilledRemaining : g.remaining;
    if (amount <= 0.005) return;
    const row = addSettlement({
      tagId, accountId: g.account.id, amount, date: today,
      part: both && part !== 'both' ? part : null,
      note: part === 'both' || !both ? 'Marked paid off' : part === 'billed' ? 'Billed part paid' : 'Not-billed part paid'
    });
    haptic([12, 40, 18]);
    setOpenOpts(false);
    const what = !both || part === 'both' ? 'paid off' : part === 'billed' ? 'billed part paid' : 'not-billed part paid';
    toast(`${name}${who ? ` for ${who}` : ''}: ${what}, ${fmtMoney(amount)}`, 'ok', { label: 'Undo', run: () => { removeSettlement(row.id); toast('Put back as it was'); } });
  };

  if (g.remaining <= 0.005) return null;
  return (
    <div className={cx('po', className, openOpts && 'open')}>
      <button className={cx('po-btn', openOpts && 'on')} aria-expanded={openOpts} onClick={() => { haptic(6); setOpenOpts(!openOpts); }}>
        <Check size={15} strokeWidth={2.6} /> {label}
      </button>
      {openOpts && (
        <div className="po-opts" role="group" aria-label={`What was paid on ${name}`}>
          {both && <button onClick={() => pay('billed')}><span>Billed only</span><b className="num"><Money v={g.billedRemaining} decimals={2} /></b></button>}
          {both && <button onClick={() => pay('unbilled')}><span>Not billed only</span><b className="num"><Money v={g.unbilledRemaining} decimals={2} /></b></button>}
          <button className="all" onClick={() => pay('both')}><span>{both ? 'Both' : g.billedRemaining > 0.005 ? 'Billed, all of it' : g.account.kind === 'savings' ? 'All of it' : 'Not billed, all of it'}</span><b className="num"><Money v={g.remaining} decimals={2} /></b></button>
        </div>
      )}
    </div>
  );
}
