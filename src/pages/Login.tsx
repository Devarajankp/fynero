import { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Fingerprint, PlugZap, ShieldCheck } from 'lucide-react';
import { useStore } from '../data/store';
import { CONFIG, cloudConfigured } from '../lib/supabase';
import { Captcha } from '../components/Captcha';
import { Field } from '../components/ui';
import { asset } from '../lib/edition';

const passkeyOk = () => typeof window !== 'undefined' && 'PublicKeyCredential' in window;

export function Login() {
  const signIn = useStore((s) => s.signIn);
  const signInPasskey = useStore((s) => s.signInPasskey);
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [reset, setReset] = useState(0);
  const needCaptcha = cloudConfigured && !!CONFIG.captchaSiteKey;
  // A passkey lives in your phone's password manager (Google Password Manager / Apple Passwords), not in this app,
  // so it is still there after a reinstall or a redeploy. That is why the button is always offered when the browser
  // can do passkeys: hiding it until "this device remembered one" made people add the same passkey again.
  const showPasskey = cloudConfigured && passkeyOk();

  const fail = (m: string) => { setErr(m); setToken(null); setReset((n) => n + 1); }; // a captcha token works once
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (needCaptcha && !token) { setErr('Please finish the security check first.'); return; }
    setBusy(true); setErr('');
    const m = await signIn(email, pw, token ?? undefined);
    if (m) fail(m);
    setBusy(false);
  };
  const passkey = async () => {
    if (needCaptcha && !token) { setErr('Please finish the security check first.'); return; }
    setBusy(true); setErr('');
    const m = await signInPasskey(token ?? undefined);
    if (m) fail(m);
    setBusy(false);
  };

  return (
    <div className="lg">
      <header className="lg-band">
        <motion.img src={asset('icons/icon-192.png')} alt="" className="lg-mark" initial={{ opacity: 0, scale: 0.85, rotate: -6 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ type: 'spring', damping: 18, stiffness: 200 }} />
        <h1 className="lg-title">Fynero</h1>
        <p className="lg-sub">Your cards, bills and dues in one calm place.</p>
      </header>
      <motion.form className="lg-card" onSubmit={submit} initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', damping: 26, stiffness: 220, delay: 0.05 }}>
        {cloudConfigured ? (
          <>
            {showPasskey && (
              <>
                <button type="button" className="btn primary block lg-big" disabled={busy} onClick={passkey}><Fingerprint size={19} /> Sign in with passkey</button>
                <p className="tiny muted" style={{ textAlign: 'center', marginTop: -4 }}>Saved passkeys follow your Google / Apple account, so there is nothing to set up again after a reinstall.</p>
                <div className="login-or"><span>or use your password</span></div>
              </>
            )}
            <Field label="Email"><input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
            <Field label="Password"><input className="input" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></Field>
            <Captcha onToken={(t) => { setToken(t); if (t) setErr(''); }} resetKey={reset} />
            {err && <div className="small" style={{ color: 'var(--bad)' }} role="alert">{err}</div>}
            <button className={showPasskey ? 'btn block lg-big' : 'btn primary block lg-big'} disabled={busy || !email || !pw || (needCaptcha && !token)}>{busy ? 'Signing in…' : <>Sign in <ArrowRight size={17} /></>}</button>
          </>
        ) : (
          <div className="hint"><span><PlugZap size={16} /></span><div>Supabase is not connected. Fill in <b>public/config.js</b> and deploy again (see <b>docs/SETUP.md</b>).</div></div>
        )}
      </motion.form>
      <p className="lg-foot tiny muted"><ShieldCheck size={13} /> Private app. Only the last 4 digits of a card are stored.</p>
    </div>
  );
}
