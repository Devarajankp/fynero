/**
 * Computer-only header of Home: a band in the colour of the open card (the same look as the phone header), with the card's name,
 * what is available, and a pager. The left / right arrow keys also change card (see Home.tsx).
 */
import { useState, type ReactNode } from 'react';
import { AnimatePresence } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { CardPickerSheet, type Props as PickerProps } from './CardSwitch';
import { MiniCard } from './CreditCard';
import { haptic } from '../lib/device';
import { Money } from './ui';

export function DeskBand({ picker, available, badge }: { picker: PickerProps | null; available?: number; badge?: ReactNode }) {
  const [pick, setPick] = useState(false);
  if (!picker || !picker.list[picker.index]) return null;
  const acc = picker.list[picker.index];
  const n = picker.list.length;
  const pos = `${String(picker.index + 1).padStart(2, '0')}/${String(n).padStart(2, '0')}`;
  const step = (d: number) => { haptic(8); picker.onPick(Math.max(0, Math.min(n - 1, picker.index + d))); };
  return (
    <>
      <div className="band dband">
        <div className="dband-card"><MiniCard acc={acc} /></div>
        <div className="dband-name">
          <h1 className="ell">{acc.name || acc.bank}</h1>
          <div className="dband-sub"><span className="ell">{acc.bank} · {acc.kind === 'savings' ? 'A/C ' : ''}••{acc.last4}</span>{badge}</div>
        </div>
        {available != null && (
          <div className="dband-amt">
            <span>{acc.kind === 'savings' ? 'Balance' : 'Available'}</span>
            <b className="num"><Money v={available} /></b>
          </div>
        )}
        {n > 1 && (
          <div className="dband-pager" role="group" aria-label="Choose card">
            <button aria-label="Previous card" disabled={picker.index === 0} onClick={() => step(-1)}><ChevronLeft size={18} /></button>
            <button className="dband-pos" aria-label={`Card ${picker.index + 1} of ${n}. Choose another card`} aria-haspopup="dialog" onClick={() => setPick(true)}>{pos}</button>
            <button aria-label="Next card" disabled={picker.index === n - 1} onClick={() => step(1)}><ChevronRight size={18} /></button>
            <span className="dband-keys" aria-hidden="true"><kbd>←</kbd><kbd>→</kbd></span>
          </div>
        )}
      </div>
      <AnimatePresence>
        {pick && <CardPickerSheet key="picker" {...picker} onPick={(i) => { setPick(false); picker.onPick(i); }} onClose={() => setPick(false)} />}
      </AnimatePresence>
    </>
  );
}
