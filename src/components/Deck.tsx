import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import type { Account } from '../data/types';
import { CreditCardFace, type CardBackInfo } from './CreditCard';
import { haptic } from '../lib/device';
import { useStore } from '../data/store';

/** Card deck: the chosen card is in front and the others are stacked behind it like a wallet.
 *  Choose with the switcher under it (or swipe / arrow keys); tap the front card to flip it. */
export function Deck({ accounts, index, onIndex, badgeFor, backFor, onOpen, onHold }: {
  accounts: Account[];
  index: number;
  onIndex: (i: number) => void;
  badgeFor: (a: Account) => ReactNode;
  backFor: (a: Account) => CardBackInfo;
  /** tap the front card: pop it forward with its details (credit cards); without this the card just flips */
  onOpen?: (a: Account) => void;
  /** press and hold the front card: the list of all cards */
  onHold?: () => void;
}) {
  const hold = useRef<{ t?: ReturnType<typeof setTimeout>; x: number; y: number; fired: boolean }>({ x: 0, y: 0, fired: false });
  const stop = () => { clearTimeout(hold.current.t); };
  const [flipped, setFlipped] = useState<string | null>(null);
  const hide = useStore((s) => s.settings.hideAmounts);
  const n = accounts.length;
  useEffect(() => { setFlipped(null); }, [index]);

  const go = (i: number) => { const c = Math.max(0, Math.min(n - 1, i)); if (c !== index) { haptic(10); onIndex(c); } };

  return (
    <div className="deck" tabIndex={0} aria-roledescription="carousel" aria-label="Your cards"
      onKeyDown={(e) => { if (e.key === 'ArrowRight') go(index + 1); if (e.key === 'ArrowLeft') go(index - 1); }}>
      <motion.div
        className="deck-stage" drag="x" dragConstraints={{ left: 0, right: 0 }} dragElastic={0.18} dragMomentum={false}
        onDragEnd={(_, i) => { if (i.offset.x < -40 || i.velocity.x < -420) go(index + 1); else if (i.offset.x > 40 || i.velocity.x > 420) go(index - 1); }}
      >
        {accounts.map((a, i) => {
          const d = i - index;
          const ad = Math.abs(d);
          if (ad > 2) return null;
          // the chosen card is in front; the others sit stacked behind it like cards in a wallet
          return (
            <motion.div
              key={a.id} className="deck-card"
              initial={false}
              animate={{ x: 0, y: ad === 0 ? 0 : ad === 1 ? -11 : -20, scale: ad === 0 ? 1 : ad === 1 ? 0.94 : 0.88, opacity: ad === 0 ? 1 : ad === 1 ? 0.55 : 0.28 }}
              transition={{ type: 'spring', stiffness: 300, damping: 30, mass: 0.8 }}
              style={{ zIndex: 20 - ad, pointerEvents: ad === 0 ? 'auto' : 'none' }}
              onPointerDown={(e) => {
                if (d !== 0 || !onHold) return;
                hold.current = { x: e.clientX, y: e.clientY, fired: false, t: setTimeout(() => { hold.current.fired = true; haptic(24); onHold(); }, 480) };
              }}
              onPointerMove={(e) => { if (Math.abs(e.clientX - hold.current.x) > 8 || Math.abs(e.clientY - hold.current.y) > 8) stop(); }}
              onPointerUp={stop} onPointerCancel={stop} onPointerLeave={stop}
              onTap={() => {
                if (d !== 0) return;
                if (hold.current.fired) { hold.current.fired = false; return; }
                haptic(14);
                if (onOpen && a.kind === 'credit') onOpen(a); else setFlipped(flipped === a.id ? null : a.id);
              }}
            >
              <CreditCardFace acc={a} flipped={flipped === a.id} badge={badgeFor(a)} back={backFor(a)} interactive={d === 0} maskAmounts={hide} />
            </motion.div>
          );
        })}
      </motion.div>
    </div>
  );
}
