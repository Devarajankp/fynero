import { useRef, useState, type ReactNode } from 'react';
import { motion, useAnimationControls } from 'motion/react';
import { haptic } from '../lib/device';
import { vars } from './ui';

export interface SwipeAction { label: string; icon: ReactNode; color: string; onClick: () => void }

const W = 76;

/**
 * Swipe a row to the left to reveal quick actions (like Mail or WhatsApp).
 * Tap the row again, or tap anywhere else on it, to close. Keyboard and mouse users still have the normal tap.
 */
export function SwipeRow({ actions, children, round }: { actions: SwipeAction[]; children: ReactNode; round?: boolean }) {
  const total = W * actions.length;
  const controls = useAnimationControls();
  const [open, setOpen] = useState(false);
  const moved = useRef(false);

  const snap = (to: boolean) => {
    setOpen(to);
    void controls.start({ x: to ? -total : 0, transition: { type: 'spring', stiffness: 460, damping: 40 } });
  };

  return (
    <div className={round ? 'swipe round' : 'swipe'}>
      <div className="swipe-acts" aria-hidden={!open}>
        {actions.map((a) => (
          <button key={a.label} tabIndex={open ? 0 : -1} className="swipe-act" style={vars({ '--c': a.color })} onClick={() => { haptic(12); snap(false); a.onClick(); }}>
            {a.icon}{a.label}
          </button>
        ))}
      </div>
      <motion.div
        className="swipe-front" style={round ? { borderRadius: 18, background: 'none' } : undefined} drag="x" dragDirectionLock dragConstraints={{ left: -total, right: 0 }} dragElastic={{ left: 0.06, right: 0.02 }} dragMomentum={false} animate={controls}
        onDragStart={() => { moved.current = true; }}
        onDragEnd={(_, i) => {
          const to = open ? !(i.offset.x > 28 || i.velocity.x > 350) : (i.offset.x < -34 || i.velocity.x < -380);
          if (to !== open) haptic(8);
          snap(to);
          setTimeout(() => { moved.current = false; }, 60);
        }}
        onClickCapture={(e) => {
          if (moved.current) { e.stopPropagation(); e.preventDefault(); return; }
          if (open) { e.stopPropagation(); e.preventDefault(); snap(false); }
        }}
      >
        {children}
      </motion.div>
    </div>
  );
}
