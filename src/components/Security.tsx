import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { CreditCard as CardIcon, Delete, Fingerprint, KeyRound, Lock as LockOpenIcon, LockOpen, ScanFace } from 'lucide-react';
const LockIcon = LockOpenIcon;
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { checkPin, clearPin, getLockKind, haptic, isIOS, lockNoun, setLock, type LockKind } from '../lib/device';
import { clearBiometric, hasBiometric, verifyBiometric } from '../lib/biometric';
import { cx, Seg, Sheet, vars } from './ui';
import { useDerived } from '../data/derived';
import { sortCards } from '../lib/order';
import { accentOf, lookOf } from '../lib/cardLooks';
import { arcVars } from '../lib/arcTheme';
import { CardArt } from './CardArt';

type Phase = 'idle' | 'wrong' | 'ok' | 'wait';

function PinDots({ n, phase }: { n: number; phase: Phase }) {
  return (
    <div className={cx('pin-dots', phase === 'ok' && 'ok', phase === 'wrong' && 'bad')} aria-label={`${n} of 4 digits`}>
      {[0, 1, 2, 3].map((i) => (
        <motion.i key={i} className={cx(i < n && 'on')} animate={{ scale: phase === 'ok' ? [1, 1.35, 1] : i < n ? 1.12 : 1 }} transition={phase === 'ok' ? { delay: i * 0.06, duration: 0.4 } : { type: 'spring', stiffness: 500, damping: 22 }} />
      ))}
    </div>
  );
}

/** The 3×4 keypad. Keys rise in one after another; pressing one gives a small spring. */
function Keys({ onDigit, onBack, disabled, extra }: { onDigit: (d: string) => void; onBack: () => void; disabled?: boolean; extra?: React.ReactNode }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  const base = { initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, whileTap: { scale: 0.88 } };
  return (
    <div className="pin-pad" aria-disabled={disabled}>
      {keys.map((d, i) => <motion.button key={d} type="button" disabled={disabled} {...base} transition={{ delay: 0.05 + i * 0.03, type: 'spring', stiffness: 420, damping: 26 }} onClick={() => onDigit(d)}>{d}</motion.button>)}
      <motion.span className="bare" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.34 }} style={{ display: 'grid', placeItems: 'center' }}>{extra}</motion.span>
      <motion.button type="button" disabled={disabled} {...base} transition={{ delay: 0.32, type: 'spring', stiffness: 420, damping: 26 }} onClick={() => onDigit('0')}>0</motion.button>
      <motion.button type="button" className="bare" aria-label="Delete" {...base} transition={{ delay: 0.35, type: 'spring', stiffness: 420, damping: 26 }} onClick={onBack}><Delete size={22} style={{ margin: 'auto' }} /></motion.button>
    </div>
  );
}

/** Collects four digits. Calls onDone(pin) once and clears itself. */
function usePin(onDone: (pin: string) => void, disabled?: boolean) {
  const [pin, setP] = useState('');
  const done = useRef(onDone);
  done.current = onDone;
  const press = useCallback((d: string) => {
    if (disabled) return;
    setP((p) => {
      if (p.length >= 4) return p;
      haptic(8);
      const next = p + d;
      if (next.length === 4) setTimeout(() => { done.current(next); setP(''); }, 160);
      return next;
    });
  }, [disabled]);
  const back = useCallback(() => setP((p) => p.slice(0, -1)), []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (/^\d$/.test(e.key)) press(e.key); if (e.key === 'Backspace') back(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [press, back]);
  return { pin, press, back, clear: () => setP('') };
}

/** Banknote-style rosette: ring after ring of overlapping circles. Pure SVG, turns very slowly. */
function Rosette({ n, r, off, secs, reverse, op }: { n: number; r: number; off: number; secs: number; reverse?: boolean; op: number }) {
  const circles = useMemo(() => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return { x: 200 + Math.cos(a) * off, y: 200 + Math.sin(a) * off }; }), [n, off]);
  return (
    <g className="rosette" style={{ animationDuration: `${secs}s`, animationDirection: reverse ? 'reverse' : 'normal', opacity: op }}>
      {circles.map((c, i) => <circle key={i} cx={c.x} cy={c.y} r={r} />)}
    </g>
  );
}

export function LockBackdrop() {
  return (
    <div className="lock-bg" aria-hidden>
      <svg viewBox="0 0 400 400">
        <g fill="none" stroke="var(--brass)" strokeWidth="0.5" vectorEffect="non-scaling-stroke">
          <Rosette n={48} r={92} off={58} secs={220} op={0.5} />
          <Rosette n={36} r={64} off={34} secs={160} reverse op={0.55} />
          <Rosette n={60} r={150} off={46} secs={300} op={0.28} />
          <circle cx="200" cy="200" r="196" opacity=".5" />
        </g>
      </svg>
    </div>
  );
}

/** 3x3 pattern pad. Drag through at least four dots; the sequence comes back as "0-1-2-5". Draws in the colour of its parent text. */
export function PatternPad({ onDone, onShort, disabled, bad }: { onDone: (seq: string) => void; onShort?: () => void; disabled?: boolean; bad?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const pathRef = useRef<number[]>([]);
  const [path, setPath] = useState<number[]>([]);
  const [pt, setPt] = useState<{ x: number; y: number } | null>(null);
  const drawing = useRef(false);
  const at = (i: number) => ({ x: (i % 3) * 100 + 50, y: Math.floor(i / 3) * 100 + 50 });
  const local = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * 300, y: ((e.clientY - r.top) / r.height) * 300 }; };
  const hit = (p: { x: number; y: number }) => { for (let i = 0; i < 9; i++) { const c = at(i); if (Math.hypot(p.x - c.x, p.y - c.y) < 40) return i; } return -1; };
  const add = (i: number) => { if (i >= 0 && !pathRef.current.includes(i)) { pathRef.current = [...pathRef.current, i]; setPath(pathRef.current); haptic(6); } };
  const down = (e: React.PointerEvent) => { if (disabled) return; e.currentTarget.setPointerCapture(e.pointerId); drawing.current = true; pathRef.current = []; setPath([]); const p = local(e); setPt(p); add(hit(p)); };
  const move = (e: React.PointerEvent) => { if (!drawing.current) return; const p = local(e); setPt(p); add(hit(p)); };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false; setPt(null);
    const seq = pathRef.current;
    if (seq.length >= 4) onDone(seq.join('-')); else if (seq.length > 0) onShort?.();
    setTimeout(() => { pathRef.current = []; setPath([]); }, seq.length >= 4 ? 350 : 250);
  };
  const pts = path.map(at);
  return (
    <div ref={box} className={cx('pat', bad && 'bad', disabled && 'off')} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} role="group" aria-label="Pattern pad. Drag through at least four dots.">
      <svg viewBox="0 0 300 300" aria-hidden>
        {pts.length > 1 && <polyline points={pts.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" opacity=".85" />}
        {pts.length > 0 && pt && <line x1={pts[pts.length - 1].x} y1={pts[pts.length - 1].y} x2={pt.x} y2={pt.y} stroke="currentColor" strokeWidth="7" strokeLinecap="round" opacity=".5" />}
        {Array.from({ length: 9 }, (_, i) => { const c = at(i); const on = path.includes(i); return <g key={i}><circle cx={c.x} cy={c.y} r={on ? 20 : 11} fill="currentColor" opacity={on ? 0.95 : 0.55} /><circle cx={c.x} cy={c.y} r="34" fill="none" stroke="currentColor" strokeWidth="2" opacity={on ? 0.5 : 0} /></g>; })}
      </svg>
    </div>
  );
}

/** Password entry: a masked box and an Unlock / Save button. */
function PasswordBox({ onDone, disabled, label = 'Unlock', confirm }: { onDone: (pw: string) => void; disabled?: boolean; label?: string; confirm?: boolean }) {
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const ok = pw.length >= 4 && (!confirm || pw === again);
  return (
    <form className="pw-box" onSubmit={(e) => { e.preventDefault(); if (!ok || disabled) return; onDone(pw); setPw(''); setAgain(''); }}>
      <input className="input" type="password" autoFocus autoComplete={confirm ? 'new-password' : 'current-password'} placeholder={confirm ? 'New password (4 or more characters)' : 'Password'} value={pw} disabled={disabled} onChange={(e) => setPw(e.target.value)} />
      {confirm && <input className="input" type="password" autoComplete="new-password" placeholder="Type it again" value={again} onChange={(e) => setAgain(e.target.value)} />}
      <button type="submit" className="btn primary" disabled={!ok || disabled}>{label}</button>
    </form>
  );
}

const TRIES = 5;
const WAIT = 30;

export function LockScreen() {
  const setLocked = useStore((s) => s.setLocked);
  const [phase, setPhase] = useState<Phase>('idle');
  const [left, setLeft] = useState(TRIES);
  const [wait, setWait] = useState(0);
  const [shake, setShake] = useState(0);
  const [ask, setAsk] = useState(false);
  const bio = hasBiometric();
  const kind = getLockKind();
  const noun = lockNoun(kind);
  const [view, setView] = useState<'face' | 'pin'>(bio ? 'face' : 'pin');
  // the lock wears the colour and look of the first card on Home
  const accounts = useStore((st) => st.accounts);
  const settings = useStore((st) => st.settings);
  const derived = useDerived();
  const first = useMemo(() => sortCards(accounts.filter((a) => a.kind === 'credit' && !a.archived), derived.states, settings.deckSort)[0], [accounts, derived.states, settings.deckSort]);
  const hex = first ? accentOf(first, settings) : settings.accentOff;
  const look = first ? lookOf(first, settings) : null;
  const minutes = useStore((s) => s.settings.lock.minutes);
  const bioName = isIOS() ? 'Face ID' : 'fingerprint or face';

  const unlock = useCallback(() => {
    setPhase('ok');
    haptic([14, 40, 20]);
    setTimeout(() => setLocked(false), 620);
  }, [setLocked]);

  const verify = async (p: string) => {
    if (await checkPin(p)) { unlock(); return; }
    haptic([30, 40, 30]);
    setShake((n) => n + 1);
    const l = left - 1;
    if (l <= 0) { setPhase('wait'); setWait(WAIT); setLeft(TRIES); return; }
    setLeft(l); setPhase('wrong');
    setTimeout(() => setPhase((x) => (x === 'wrong' ? 'idle' : x)), 700);
  };
  const { pin, press, back } = usePin(verify, phase === 'ok' || phase === 'wait' || kind !== 'pin');

  useEffect(() => {
    if (phase !== 'wait') return;
    if (wait <= 0) { setPhase('idle'); return; }
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [phase, wait]);

  const tryBio = useCallback(async () => { if (await verifyBiometric()) unlock(); }, [unlock]);
  useEffect(() => { if (bio) { const t = setTimeout(() => void tryBio(), 450); return () => clearTimeout(t); } }, [bio, tryBio]);

  const forgot = async () => {
    const st = useStore.getState();
    if (st.mode === 'local') {
      // no account to prove who you are, so the only way past the lock is to erase this device's data
      if (!window.confirm('This erases everything Fynero saved on this device. You can restore from a backup file afterwards. Erase now?')) return;
      await st.wipeAll();
      clearPin(); clearBiometric();
      st.updateSettings({ lock: { ...st.settings.lock, enabled: false } });
      st.setLocked(false);
      return;
    }
    clearPin(); clearBiometric();
    st.updateSettings({ lock: { ...st.settings.lock, enabled: false } });
    st.setLocked(false);
    await st.signOut();
  };

  const msg = phase === 'ok' ? 'Welcome back' : phase === 'wait' ? `Too many tries. Wait ${wait}s` : phase === 'wrong' ? `Wrong ${noun}. ${left} ${left === 1 ? 'try' : 'tries'} left` : kind === 'pattern' ? 'Draw your pattern to open Fynero' : `Enter your ${noun} to open Fynero`;

  const away = minutes <= 0 ? 'Locks as soon as you leave' : `Locks again after ${minutes} minute${minutes === 1 ? '' : 's'} away`;

  return (
    <motion.div className="lock arc" style={vars({ ...arcVars(hex) })} role="dialog" aria-modal="true" aria-label="Fynero is locked" initial={{ opacity: 1 }} exit={{ opacity: 0, scale: 1.06 }} transition={{ duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}>
      {look && <div className={cx('lock-art', look.ink === 'dark' && 'ink-dark')} aria-hidden><CardArt look={look.id} /></div>}
      <div className="lock-carve one" aria-hidden /><div className="lock-carve two" aria-hidden />
      <div className="lock-top">
        <LockBackdrop />
        <motion.div className="lock-mark" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: phase === 'ok' ? [1, 1.12, 1] : 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }}>
          {phase === 'ok' && <motion.span className="lock-ripple" initial={{ scale: 1, opacity: 0.6 }} animate={{ scale: 2.4, opacity: 0 }} transition={{ duration: 0.8, ease: 'easeOut' }} />}
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={phase === 'ok' ? 'open' : 'closed'} initial={{ rotate: -20, opacity: 0, scale: 0.7 }} animate={{ rotate: 0, opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.7 }} transition={{ duration: 0.18 }} style={{ display: 'grid' }}>
              {phase === 'ok' ? <LockOpen size={30} strokeWidth={1.8} /> : <CardIcon size={32} strokeWidth={1.7} />}
            </motion.span>
          </AnimatePresence>
        </motion.div>
        <motion.div className="lock-title" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }}>Fynero</motion.div>
        <div className={cx('lock-msg', phase === 'wrong' && 'bad', phase === 'wait' && 'bad', phase === 'ok' && 'good')} aria-live="polite">
          {view === 'face' && phase === 'idle' ? 'Locked. Your cards stay private.' : msg}
        </div>
      </div>

      {view === 'face' ? (
        <>
          <button type="button" className="lock-face" aria-label={`Unlock with ${bioName}`} onClick={() => void tryBio()}>
            <span className="lf-r lf-r3" /><span className="lf-r lf-r2" />
            <span className="lf-btn"><ScanFace size={64} strokeWidth={1.25} /></span>
          </button>
          <div className="lock-ask"><b>Unlock with {bioName}</b><span>{isIOS() ? 'Look at your phone' : 'Touch the sensor or look at your phone'}</span></div>
          <button type="button" className="lock-pass" onClick={() => setView('pin')}><KeyRound size={17} /> Use passcode</button>
          <div className="lock-away">{away}</div>
        </>
      ) : (
        <>
          {kind === 'pin' && <>
            <div key={shake} className={cx(shake > 0 && phase !== 'ok' && 'shake')}><PinDots n={pin.length} phase={phase} /></div>
            <Keys onDigit={press} onBack={back} disabled={phase === 'ok' || phase === 'wait'}
              extra={bio ? <button type="button" className="bio" aria-label="Unlock with fingerprint or face" onClick={() => setView('face')}><Fingerprint size={26} strokeWidth={1.6} /></button> : null} />
          </>}
          {kind === 'pattern' && <div key={shake} className={cx('lock-pat', shake > 0 && phase !== 'ok' && 'shake')}>
            <PatternPad onDone={(q) => void verify(q)} onShort={() => haptic(10)} disabled={phase === 'ok' || phase === 'wait'} bad={phase === 'wrong'} />
            {bio && <button type="button" className="bio" aria-label="Unlock with fingerprint or face" onClick={() => setView('face')}><Fingerprint size={26} strokeWidth={1.6} /></button>}
          </div>}
          {kind === 'password' && <div key={shake} className={cx('lock-pw', shake > 0 && phase !== 'ok' && 'shake')}>
            <PasswordBox onDone={(q) => void verify(q)} disabled={phase === 'ok' || phase === 'wait'} />
            {bio && <button type="button" className="bio" aria-label="Unlock with fingerprint or face" onClick={() => setView('face')}><Fingerprint size={26} strokeWidth={1.6} /></button>}
          </div>}
          <div className="lock-foot">
            {ask
              ? <button className="btn sm danger" onClick={forgot}>{useStore.getState().mode === 'local' ? 'Erase this device and turn the lock off' : 'Sign out and turn the lock off'}</button>
              : <button className="tiny muted" style={{ textDecoration: 'underline' }} onClick={() => setAsk(true)}>Forgot {noun}?</button>}
          </div>
        </>
      )}
    </motion.div>
  );
}

export function PinSheet() {
  const close = useUI((s) => s.close);
  const { updateSettings, settings, toast } = useStore();
  const [kind, setKind] = useState<LockKind>(getLockKind());
  const [first, setFirst] = useState<string | null>(null);
  const [err, setErr] = useState(0);
  const noun = lockNoun(kind);
  const save = async (secret: string) => {
    await setLock(kind, secret);
    updateSettings({ lock: { ...settings.lock, enabled: true } });
    toast(`App lock is on (${noun})`); close();
  };
  const twice = async (p: string) => {
    if (!first) { setFirst(p); return; }
    if (p !== first) { setFirst(null); setErr((e) => e + 1); toast(`The ${noun}s did not match. Try again.`, 'err'); return; }
    await save(p);
  };
  const { pin, press, back } = usePin(twice, kind !== 'pin');
  const pick = (k: LockKind) => { setKind(k); setFirst(null); };
  return (
    <Sheet title="App lock" onClose={close}>
      <div className="stack center" style={{ alignItems: 'center', gap: 18, padding: '6px 0 10px' }}>
        <Seg className="sr-seg wide" value={kind} onChange={(v) => pick(v as LockKind)} options={[{ v: 'pin', label: 'PIN' }, { v: 'password', label: 'Password' }, { v: 'pattern', label: 'Pattern' }]} />
        {kind === 'pin' && <>
          <div>
            <div className="num bold" style={{ fontSize: 22 }}>{first ? 'Confirm your PIN' : 'Choose a 4-digit PIN'}</div>
            <div className="small muted" style={{ marginTop: 4 }}>{first ? 'Enter it once more' : 'Asked each time you open Fynero'}</div>
          </div>
          <div key={err} className={cx(err > 0 && 'shake')}><PinDots n={pin.length} phase="idle" /></div>
          <Keys onDigit={press} onBack={back} />
        </>}
        {kind === 'password' && <>
          <div>
            <div className="num bold" style={{ fontSize: 22 }}>Choose a password</div>
            <div className="small muted" style={{ marginTop: 4 }}>4 or more letters, numbers or symbols</div>
          </div>
          <PasswordBox confirm label="Turn on password lock" onDone={(pw) => void save(pw)} />
        </>}
        {kind === 'pattern' && <>
          <div>
            <div className="num bold" style={{ fontSize: 22 }}>{first ? 'Draw it again to confirm' : 'Draw a pattern'}</div>
            <div className="small muted" style={{ marginTop: 4 }}>Connect at least 4 dots, without lifting your finger</div>
          </div>
          <div key={err} className={cx('sheet-pat', err > 0 && 'shake')}>
            <PatternPad onDone={(q) => void twice(q)} onShort={() => toast('Connect at least 4 dots', 'err')} />
          </div>
        </>}
      </div>
      <p className="tiny muted center">It stays on this device only. It keeps casual eyes out. It is not bank-grade encryption.</p>
    </Sheet>
  );
}

export function removePin() { clearPin(); clearBiometric(); }
