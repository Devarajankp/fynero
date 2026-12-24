import { useEffect, useRef, useState, type ReactNode } from 'react';
import { animate, motion, useMotionValue, useSpring } from 'motion/react';
import type { Account, Network, Pattern } from '../data/types';
import { cardGlow, cardGradient } from '../lib/themes';
import { LOOK_BY_ID, lookOf } from '../lib/cardLooks';
import { CardArt } from './CardArt';
import { PatternLayer } from './PatternArt';
import { useStore } from '../data/store';
import { cx, vars } from './ui';

export { PatternLayer };

function Chip() {
  return (
    <svg className="cc-chip" viewBox="0 0 52 40" aria-hidden>
      <defs><linearGradient id="chipg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f7e3a8" /><stop offset=".5" stopColor="#d9b25e" /><stop offset="1" stopColor="#a8803a" /></linearGradient></defs>
      <rect x="1" y="1" width="50" height="38" rx="7" fill="url(#chipg)" stroke="rgba(0,0,0,.25)" />
      <path d="M1 14h14a6 6 0 0 1 6 6v0a6 6 0 0 1-6 6H1M51 14H37a6 6 0 0 0-6 6v0a6 6 0 0 0 6 6h14M21 1v38M31 1v38" fill="none" stroke="rgba(0,0,0,.28)" strokeWidth="1.2" />
    </svg>
  );
}

function Contactless() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ opacity: .85 }} aria-hidden>
      <path d="M8 6c3 3.5 3 8.5 0 12M12 4c4.5 5 4.5 11 0 16M16 2c6 6.5 6 13.5 0 20" />
    </svg>
  );
}

export function NetworkMark({ n }: { n: Network }) {
  if (n === 'mastercard') return <div className="cc-net mc" aria-label="Mastercard"><i /><i /></div>;
  const text: Record<Network, string> = { visa: 'Visa', rupay: 'RuPay', amex: 'AMEX', diners: 'Diners', mastercard: '', other: '' };
  return text[n] ? <div className="cc-net" aria-label={n}>{text[n]}</div> : <span />;
}

export interface CardBackInfo { rows: { label: string; value: ReactNode }[] }

export function CreditCardFace({ acc, flipped, onFlip, back, interactive = true, maskAmounts, lookOverride }: {
  acc: Account;
  badge?: ReactNode;
  lookOverride?: string | null;
  flipped?: boolean;
  onFlip?: () => void;
  back?: CardBackInfo;
  interactive?: boolean;
  maskAmounts?: boolean;
}) {
  const tilt = useStore((s) => s.settings.tilt3d);
  const reduce = useStore((s) => s.settings.reduceMotion);
  const ref = useRef<HTMLDivElement>(null);
  const rx = useSpring(useMotionValue(0), { stiffness: 160, damping: 16 });
  const ry = useSpring(useMotionValue(0), { stiffness: 160, damping: 16 });
  const gx = useMotionValue(30);
  const gy = useMotionValue(0);
  const rot = useMotionValue(0);
  const [showBack, setShowBack] = useState(!!flipped);
  const stored = useStore((st) => lookOf(acc, st.settings));
  // `lookOverride` lets the Card look screen preview a look before it is saved (null = the classic colour + pattern)
  const look = lookOverride === undefined ? stored : lookOverride ? LOOK_BY_ID[lookOverride] ?? null : null;
  const bg = look ? undefined : cardGradient(acc.theme);
  const glow = cardGlow(look ? look.hex : acc.theme, 0.55);
  const isSavings = acc.kind === 'savings';

  // Flip in two halves: turn to edge-on, swap the face, turn out of it. The face is never seen mirrored
  // (the old 3D "backface" trick showed the back reversed on some phones), and it works on every browser.
  const shown = useRef(!!flipped);
  useEffect(() => {
    const want = !!flipped;
    if (want === shown.current) return;
    shown.current = want;
    if (reduce) { setShowBack(want); return; }
    let live = true;
    const a1 = animate(rot, want ? 90 : -90, { duration: 0.2, ease: 'easeIn' });
    a1.then(() => {
      if (!live) return;
      setShowBack(want);
      rot.set(want ? -90 : 90);
      animate(rot, 0, { duration: 0.26, ease: [0.2, 0.8, 0.2, 1] });
    });
    return () => { live = false; };
  }, [flipped, reduce, rot]);

  const move = (e: React.PointerEvent) => {
    if (!tilt || !interactive || e.pointerType === 'touch') return;
    const r = ref.current!.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    ry.set((px - 0.5) * 16); rx.set((0.5 - py) * 12);
    gx.set(px * 100); gy.set(py * 100);
  };
  const leave = () => { rx.set(0); ry.set(0); gx.set(30); gy.set(0); };

  return (
    <div className="cc-wrap" ref={ref} onPointerMove={move} onPointerLeave={leave}>
      <div className="cc" role={onFlip ? 'button' : undefined} tabIndex={onFlip ? 0 : undefined}
        aria-label={`${acc.bank} ${acc.name} card ending ${acc.last4}${onFlip ? '. Tap to flip.' : ''}`}
        onKeyDown={(e) => { if (onFlip && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onFlip(); } }}>
        <motion.div className="cc-tilt" style={{ rotateX: rx, rotateY: ry, transformPerspective: 1000 }}>
          <motion.div className="cc-tilt" style={{ rotateY: rot, transformPerspective: 1000 }}>
            <div className={cx('cc-face', showBack && 'cc-back', look?.ink === 'dark' && 'ink-dark')} style={vars({ background: bg, '--glow': glow })}>
              {look ? <CardArt look={look.id} /> : <PatternLayer pattern={acc.pattern} />}
              <motion.div className="cc-sheen" style={vars({ '--gx': gx, '--gy': gy })} />
              {showBack ? (
                <>
                  <div className="cc-stripe" />
                  <div className="cc-stats" style={{ filter: maskAmounts ? 'blur(6px)' : undefined }}>
                    {(back?.rows ?? []).map((r) => <div key={r.label}><span>{r.label}</span><b>{r.value}</b></div>)}
                  </div>
                  <div className="cc-help"><span>{acc.helpline ? `Helpline ${acc.helpline}` : acc.bank}</span><span>{acc.network.toUpperCase()}</span></div>
                </>
              ) : (
                <>
                  <div className="cc-top">
                    <div className="cc-bank">{acc.bank}</div>
                    {isSavings ? <div className="cc-net">Savings</div> : <NetworkMark n={acc.network} />}
                  </div>
                  <div className="cc-mid"><Chip /><Contactless /></div>
                  <div className="cc-num"><span className="cc-dots">{isSavings ? 'A/C •••• •••• ••••' : '•••• •••• ••••'}</span> <b>{acc.last4}</b></div>
                  <div className="cc-foot">
                    <div style={{ minWidth: 0 }}>
                      <div className="cc-holder ell">{acc.holder || '—'}</div>
                    </div>
                    <div className="cc-var ell">{acc.name}</div>
                  </div>
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
        {onFlip && <button aria-hidden tabIndex={-1} onClick={onFlip} style={{ position: 'absolute', inset: 0, borderRadius: '6.2% / 9.8%', zIndex: 5 }} />}
      </div>
    </div>
  );
}

export function MiniCard({ acc }: { acc: Account }) {
  const look = useStore((st) => lookOf(acc, st.settings));
  return (
    <div className="mini-card" style={vars({ background: look ? undefined : cardGradient(acc.theme), '--glow': cardGlow(look ? look.hex : acc.theme, 0.6) })}>
      {look && <CardArt look={look.id} />}
      <b>{acc.last4}</b>
    </div>
  );
}
