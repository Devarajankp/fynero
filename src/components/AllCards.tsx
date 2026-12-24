import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { X } from 'lucide-react';
import type { Account } from '../data/types';
import { CreditCardFace } from './CreditCard';
import { haptic } from '../lib/device';

/** Press and hold the card on Home: every card in one dark stacked list. Tap a card to bring it to the front. */
export function AllCards({ accounts, index, onPick, onClose }: { accounts: Account[]; index: number; onPick: (i: number) => void; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    document.body.classList.add('noscroll');
    return () => { window.removeEventListener('keydown', k); document.body.classList.remove('noscroll'); };
  }, [onClose]);
  return createPortal(
    <motion.div className="allc" role="dialog" aria-modal="true" aria-label="All cards" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <header className="allc-h">
        <h2>ALL CARDS</h2>
        <button className="allc-x" aria-label="Close" onClick={onClose}><X size={20} /></button>
      </header>
      <div className="allc-list">
        {accounts.map((a, i) => (
          <motion.button
            key={a.id} type="button" className={`allc-card${i === index ? ' on' : ''}`} aria-label={`${a.name || a.bank} ${a.last4}`}
            initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: Math.min(i, 8) * 0.03, type: 'spring', stiffness: 320, damping: 30 }}
            onClick={() => { haptic(10); onPick(i); onClose(); }}
          >
            <CreditCardFace acc={a} interactive={false} />
          </motion.button>
        ))}
      </div>
    </motion.div>,
    document.body
  );
}
