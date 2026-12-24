import { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import type { Account } from '../data/types';
import { haptic } from '../lib/device';
import { MiniCard } from './CreditCard';
import { cx } from './ui';

/** A card or account picker that works like a select box: one tile showing the choice, tap to open a tidy vertical list. No sideways sliding. */
export function AccountSelect({ accounts, value, onChange }: { accounts: Account[]; value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const cur = accounts.find((a) => a.id === value) ?? accounts[0];
  if (!cur) return null;
  const many = accounts.length > 1;
  const face = (a: Account) => (
    <>
      <MiniCard acc={a} />
      <span><b className="ell">{a.name || a.bank}</b><em className="ell">{a.bank}, {a.last4}</em></span>
    </>
  );
  return (
    <div className="qa-sel">
      <button type="button" className={cx('qa-sel-b', open && 'open')} aria-haspopup="listbox" aria-expanded={open} onClick={() => many && setOpen((o) => !o)}>
        {face(cur)}
        {many && <ChevronDown size={18} className={cx('qa-chev', open && 'up')} />}
      </button>
      {open && (
        <div className="qa-sel-l" role="listbox" aria-label="Choose">
          {accounts.map((a) => (
            <button key={a.id} type="button" role="option" aria-selected={a.id === cur.id} className={cx('qa-sel-r', a.id === cur.id && 'on')} onClick={() => { haptic(8); onChange(a.id); setOpen(false); }}>
              {face(a)}
              {a.id === cur.id && <Check size={17} strokeWidth={3} className="qa-tick" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
