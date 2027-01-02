import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useStore } from '../data/store';
import { fxAllowed, startShine } from '../lib/fx';
import { hasPin } from '../lib/device';
import { LockBackdrop } from './Security';
import { asset } from '../lib/edition';

const REDUCE = '(prefers-reduced-motion: reduce)';
const watchReduce = (cb: () => void) => { const m = matchMedia(REDUCE); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); };

/** are the extra effects on for this person, on this device, right now */
function useFx(): boolean {
  const fx = useStore((s) => s.settings.fx);
  const reduceMotion = useStore((s) => s.settings.reduceMotion);
  const system = useSyncExternalStore(watchReduce, () => matchMedia(REDUCE).matches, () => false);
  return fxAllowed({ fx, reduceMotion }, system);
}

/** one shining line across the card that has just popped out */
export function CardShine() {
  const on = useFx();
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!on || !ref.current) return;
    const stop = startShine(ref.current, 0.45);
    return () => stop?.();
  }, [on]);
  return on ? <span ref={ref} className="fx-shine" aria-hidden="true" /> : null;
}

let opened = false; // once per start of the app, not on every screen change

/** The opening: the lock screen's circle pattern unfolds behind the app icon. A tap skips it. */
export function Opening() {
  const on = useFx();
  const [show, setShow] = useState(() => {
    if (opened || !on) return false;
    // the lock screen is its own opening, and a "quick add" shortcut wants the form at once
    const locked = useStore.getState().settings.lock.enabled && hasPin();
    return !locked && !new URLSearchParams(location.search).has('add');
  });
  useEffect(() => {
    opened = true;
    if (!show) return;
    const t = setTimeout(() => setShow(false), 1500);
    return () => clearTimeout(t);
  }, [show]);
  return (
    <AnimatePresence>
      {show && on && (
        <motion.div className="fx-open" onClick={() => setShow(false)} initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.18 } }} exit={{ opacity: 0, scale: 1.06, pointerEvents: 'none' }} transition={{ duration: 0.4, ease: [0.4, 0, 0.2, 1] }}>
          <span className="fx-mark">
            <motion.span className="fx-ring" initial={{ scale: 0.4, rotate: -45, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ duration: 1.3, ease: [0.2, 0.7, 0.2, 1] }}>
              <LockBackdrop />
            </motion.span>
            <motion.img src={asset('icons/icon-192.png')} alt="" initial={{ scale: 0.6, rotate: -12, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 18, delay: 0.1 }} />
          </span>
          <motion.b initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.35 }}>Fynero</motion.b>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
