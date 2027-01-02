import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, animate, motion, useDragControls, useMotionValue } from 'motion/react';
import { ChevronLeft, Info, Repeat, X } from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { currencySymbol, fmtMoney, initials, type MoneyOpts } from '../lib/format';
import { usageColor } from '../lib/cycle';
import { haptic } from '../lib/device';
import { catOf } from '../lib/categories';
import { arcVars } from '../lib/arcTheme';

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');
export const vars = (o: Record<string, unknown>) => o as unknown as CSSProperties;

/** Amount text that respects the "hide amounts" privacy switch. */
export function Money({ v, className, ...o }: { v: number; className?: string } & MoneyOpts) {
  const hide = useStore((s) => s.settings.hideAmounts);
  return <span className={cx('num', className)}>{hide ? `${currencySymbol()}•••••` : <Amount text={fmtMoney(v, o)} />}</span>;
}

/** "−₹1,236.50" drawn with a small rupee sign and small paise, like the Arc 2 mocks. The text itself stays the same. */
export function Amount({ text }: { text: string }) {
  const m = /^([−+]?)(\D*?)([\d,]+)(\.\d+)?$/.exec(text);
  if (!m) return <>{text}</>;
  return <>{m[1]}<small className="cur">{m[2]}</small>{m[3]}{m[4] && <small className="dec">{m[4]}</small>}</>;
}

/** Big hero number that counts up when it changes. */
export function CountUp({ v, className, ...o }: { v: number; className?: string } & MoneyOpts) {
  const hide = useStore((s) => s.settings.hideAmounts);
  const reduce = useStore((s) => s.settings.reduceMotion);
  const mv = useMotionValue(reduce ? v : 0);
  const [txt, setTxt] = useState(() => fmtMoney(reduce ? v : 0, o));
  const optsKey = JSON.stringify(o);
  useEffect(() => {
    if (reduce) { setTxt(fmtMoney(v, o)); return; }
    const c = animate(mv, v, { duration: 0.9, ease: [0.2, 0.8, 0.2, 1] });
    const off = mv.on('change', (x) => setTxt(fmtMoney(x, o)));
    return () => { c.stop(); off(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, reduce, optsKey]);
  return <span className={cx('num', className)}>{hide ? `${currencySymbol()}•••••` : <Amount text={txt} />}</span>;
}

export function Seg<T extends string>({ value, onChange, options, className }: {
  value: T; onChange: (v: T) => void; options: { v: T; label: ReactNode }[]; className?: string;
}) {
  const id = useId();
  return (
    <div className={cx('seg', className)} role="tablist">
      {options.map((o) => (
        <button key={o.v} role="tab" aria-selected={o.v === value} className={cx('seg-i', o.v === value && 'on')} onClick={() => { haptic(6); onChange(o.v); }}>
          {o.v === value && <motion.span layoutId={id} className="seg-pill" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
          <span style={{ position: 'relative', display: 'inline-flex', gap: 6, alignItems: 'center' }}>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export const Chip = ({ on, onClick, children, color, className }: { on?: boolean; onClick?: () => void; children: ReactNode; color?: string; className?: string }) => (
  <button type="button" className={cx('chip', on && 'on', className)} style={color ? vars({ '--c': color }) : undefined} onClick={onClick} aria-pressed={on}>{children}</button>
);

export const Pill = ({ color, children, className }: { color: string; children: ReactNode; className?: string }) => (
  <span className={cx('pill', className)} style={vars({ '--c': color })}>{children}</span>
);

export function Ring({ size = 84, stroke = 8, progress, color = 'var(--ink)', children }: { size?: number; stroke?: number; progress: number; color?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, progress));
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - p) }}
          transition={{ duration: 1, ease: [0.2, 0.8, 0.2, 1] }}
        />
      </svg>
      <div className="ring-c">{children}</div>
    </div>
  );
}

/** Colour-coded usage bar. Green < 30% · amber < 60% · orange < 80% · red above. */
export function UsageBar({ used, thin }: { used: number; thin?: boolean }) {
  const pct = Math.max(0, Math.min(1, used));
  return (
    <div className={cx('bar', thin && 'thin')} role="progressbar" aria-valuenow={Math.round(used * 100)} aria-valuemin={0} aria-valuemax={100}>
      <motion.i initial={{ width: 0 }} animate={{ width: `${pct * 100}%` }} transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }} style={vars({ '--c': usageColor(used), minWidth: pct > 0 ? 8 : 0 })} />
      {!thin && [0.3, 0.6, 0.8].map((t) => <span key={t} className="tick" style={{ left: `${t * 100}%` }} />)}
    </div>
  );
}

/** One bar for a limit that several cards share: this card's part in the usage colour, the other cards' part in grey. */
export function SharedBar({ mine, others, limit }: { mine: number; others: number; limit: number }) {
  const a = limit > 0 ? Math.max(0, Math.min(1, mine / limit)) : 0;
  const b = limit > 0 ? Math.max(0, Math.min(1 - a, others / limit)) : 0;
  const total = a + b;
  return (
    <div className="bar thin shared" role="progressbar" aria-valuenow={Math.round(total * 100)} aria-valuemin={0} aria-valuemax={100}>
      <motion.i className="oth" initial={{ width: 0 }} animate={{ width: `${total * 100}%` }} transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }} style={vars({ '--c': usageColor(total) })} />
      <motion.i className="me" initial={{ width: 0 }} animate={{ width: `${a * 100}%` }} transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }} style={vars({ '--c': usageColor(total), minWidth: a > 0 ? 6 : 0 })} />
    </div>
  );
}

export function Empty({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      {icon && <div className="big">{icon}</div>}
      <b>{title}</b>
      {children && <p className="small" style={{ maxWidth: 300 }}>{children}</p>}
      {action}
    </div>
  );
}

export const Hint = ({ children, icon }: { children: ReactNode; icon?: ReactNode }) => (
  <div className="hint"><span>{icon ?? <Info size={16} />}</span><div>{children}</div></div>
);

/** Initials in a circle. With `color` it is a soft tint (for people); without it, solid ink (for you). */
export const Avatar = ({ name, size, color }: { name: string; size?: 'sm' | 'lg'; color?: string }) => (
  <div className={cx('avatar', size, color && 'tint')} style={color ? vars({ '--c': color }) : undefined} aria-hidden>{initials(name)}</div>
);

/** Category glyph on a soft tile. */
export function CatIcon({ category, size = 38, linked }: { category: string; size?: number; linked?: boolean }) {
  const c = catOf(category);
  const Icon = linked ? Repeat : c.icon;
  return <div className="item-ic" style={vars({ '--c': linked ? 'var(--muted)' : c.color, width: size, height: size, borderRadius: Math.round(size * 0.29) })}><Icon /></div>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="tiny muted" style={{ paddingLeft: 2 }}>{hint}</span>}
    </label>
  );
}

export function PageHead({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      <div className="row">{right}</div>
    </div>
  );
}

/**
 * Arc 2 page header. On a phone it is the coloured band at the top of the page (title, a headline amount, and optional tabs
 * that sit half on the band, half on the page). On a computer it becomes a rounded coloured banner at the top of the page.
 * `back` shows a round back button (used by Settings). Anything in `children` is the tab strip.
 */
export function PageBand({ title, sub, label, amount, aside, right, back, children, className }: {
  title: string; sub?: ReactNode; label?: ReactNode; amount?: ReactNode; aside?: ReactNode; right?: ReactNode; back?: () => void; children?: ReactNode; className?: string;
}) {
  return (
    <div className={cx('band', !!children && 'has-tabs', className)}>
      <div className="band-top">
        {back && <button className="band-back" aria-label="Back" onClick={back}><ChevronLeft size={20} /></button>}
        <div className="band-title"><h1>{title}</h1>{sub && <div className="band-sub">{sub}</div>}</div>
        {right && <div className="band-right">{right}</div>}
      </div>
      {(label || amount) && (
        <div className="band-sum">
          <div className="band-sum-l"><div className="band-l">{label}</div><div className="band-amt">{amount}</div></div>
          {aside && <div className="band-aside">{aside}</div>}
        </div>
      )}
      {children && <div className="band-tabs">{children}</div>}
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={cx('switch', on && 'on')} onClick={() => { haptic(8); onChange(!on); }} />;
}

/** Modal: bottom sheet on phones, dialog on desktop. Drag the handle down to close. */
export function Sheet({ title, onClose, children, right, lead, sub, arc, accent }: { title: string; onClose: () => void; children: ReactNode; right?: ReactNode; lead?: ReactNode; sub?: ReactNode; arc?: boolean; accent?: string }) {
  const controls = useDragControls();
  const desktop = typeof window !== 'undefined' && window.matchMedia('(min-width: 700px)').matches;
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    document.body.classList.add('noscroll');
    return () => { window.removeEventListener('keydown', k); document.body.classList.remove('noscroll'); };
  }, [onClose]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!ref.current?.contains(document.activeElement)) ref.current?.focus({ preventScroll: true }); }, []);
  const fromCard = useUI((s) => !!s.pop);
  // rendered straight into <body> so it always sits above the page, the nav bar and any sticky column
  return createPortal(
    <>
      <motion.div className="veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <div className="sheet-wrap">
        <motion.div
          ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={cx('sheet', arc && 'arc', accent && 'accented')} style={{ outline: 'none', ...(accent ? arcVars(accent) : {}) }}
          initial={desktop ? { opacity: 0, y: 24, scale: 0.97 } : { y: '100%' }}
          animate={desktop ? { opacity: 1, y: 0, scale: 1 } : { y: 0 }}
          exit={desktop ? { opacity: 0, y: 16, scale: 0.98 } : { y: '100%' }}
          transition={{ type: 'spring', damping: 32, stiffness: 340 }}
          drag={desktop ? false : 'y'} dragControls={controls} dragListener={false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.5 }}
          onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 700) onClose(); }}
        >
          <div onPointerDown={(e) => controls.start(e)} style={{ touchAction: 'none' }}>
            <div className="sheet-grab" />
            <div className="sheet-head">
              {lead ?? (fromCard && <button className="btn icon sm ghost" aria-label="Back to card" onClick={onClose}><ChevronLeft size={20} /></button>)}
              <div className="sheet-title"><h2>{title}</h2>{sub && <div className="sheet-sub">{sub}</div>}</div>
              <div className="row">{right}<button className="btn icon sm ghost" aria-label="Close" onClick={onClose}><X size={20} /></button></div>
            </div>
          </div>
          <div className="sheet-body">{children}</div>
        </motion.div>
      </div>
    </>,
    document.body
  );
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  return (
    <div className="toasts" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div key={t.id} layout className={cx('toast', t.kind)} initial={{ opacity: 0, y: -16, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} onClick={() => dismiss(t.id)}>
            <span className="dot" /><span className="grow">{t.msg}</span>
            {t.action && <button className="toast-act" onClick={(e) => { e.stopPropagation(); t.action!.run(); dismiss(t.id); }}>{t.action.label}</button>}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
