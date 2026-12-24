import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, CalendarClock, Check, CreditCard, FileUp, Lock, Receipt, ShieldCheck, SlidersHorizontal, Users } from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import type { Snapshot } from '../data/types';
import { WrongPassphrase, passphraseStrength } from '../lib/crypto';
import { exportJSON, looksEncrypted, parseBackup, unlockBackup, type ParsedBackup } from '../lib/io';
import {
  PART_LABEL, PERIOD_LABEL, describeBackup, everything, isComplete, missingParents, periodStart, pickBackup, scopeOf, selectionWarnings,
  type PartKey, type Period, type Selection
} from '../lib/backupSelect';
import { fmtDate, todayISO } from '../lib/dates';
import { Chip, Field, Seg, Sheet, Switch } from './ui';

/** Pick a backup file (plain or password-protected), see what is in it, then replace or add. */
export function ImportSheet() {
  const close = useUI((s) => s.close);
  const go = useUI((s) => s.go);
  const { accounts, tags, txns, importSnapshot, toast } = useStore();
  const file = useRef<HTMLInputElement>(null);
  const [raw, setRaw] = useState('');
  const [name, setName] = useState('');
  const [pass, setPass] = useState('');
  const [snap, setSnap] = useState<ParsedBackup | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [how, setHow] = useState<'replace' | 'add' | ''>('');
  const [withSettings, setWithSettings] = useState(true);
  const locked = !!raw && !snap && looksEncrypted(raw);
  const haveData = accounts.length > 0 || txns.length > 0;
  const complete = isComplete(snap?.scope);
  // a backup that holds only some parts can be added to your data, but never replaces everything
  const replace = !haveData || (complete && how === 'replace');
  const problems = snap ? missingParents(snap, { accountIds: replace ? [] : accounts.map((a) => a.id), tagIds: replace ? [] : tags.map((t) => t.id) }) : [];

  const read = (text: string) => {
    try { setSnap(parseBackup(text)); setErr(''); } catch (e) { setSnap(null); setErr((e as Error).message); }
  };
  const choose = async (f: File) => {
    setName(f.name); setSnap(null); setErr(''); setPass(''); setHow('');
    const text = await f.text();
    setRaw(text);
    if (!looksEncrypted(text)) read(text);
  };
  const unlock = async () => {
    setBusy(true); setErr('');
    try { read(await unlockBackup(raw, pass)); }
    catch (e) { setErr(e instanceof WrongPassphrase ? 'Wrong passphrase. Check capital letters and spaces.' : (e as Error).message); }
    setBusy(false);
  };
  const run = async () => {
    if (!snap) return;
    setBusy(true);
    try {
      const n = await importSnapshot(snap as Partial<Snapshot>, replace, { settings: withSettings });
      toast(`Imported ${n} records`);
      close(); go('home');
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  const dates = (snap?.txns ?? []).map((t) => t.date).sort();
  const cc = (snap?.accounts ?? []).filter((a) => a.kind === 'credit').length;
  const sv = (snap?.accounts ?? []).filter((a) => a.kind === 'savings').length;
  const inside = snap?.scope?.parts;

  return (
    <Sheet title="Import backup" onClose={close}>
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void choose(f); e.target.value = ''; }} />
      <button className="btn block" onClick={() => file.current?.click()}><FileUp size={18} /> {name ? `Chosen: ${name}` : 'Choose backup file (.json)'}</button>
      {!raw && <p className="tiny muted center">Works with a Fynero backup — plain or password-protected — and with the file made from your Google Sheet.</p>}

      {locked && (
        <>
          <div className="hint"><span><Lock size={16} /></span><div>This backup is password-protected. Type the passphrase you set when you made it.</div></div>
          <Field label="Passphrase"><input className="input" type="password" autoComplete="off" value={pass} onChange={(e) => setPass(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && pass && void unlock()} autoFocus /></Field>
          <button className="btn primary block" disabled={!pass || busy} onClick={unlock}>{busy ? 'Unlocking…' : 'Unlock'}</button>
        </>
      )}

      {err && <div className="tiny" role="alert" style={{ color: 'var(--bad)' }}>{err}</div>}

      {snap && (
        <>
          <div className="panel">
            <div className="bold" style={{ marginBottom: 8 }}>Inside this file</div>
            <div className="stack small" style={{ gap: 7 }}>
              {(!inside || inside.includes('accounts')) && <div className="row" style={{ gap: 9 }}><CreditCard size={16} className="muted" /><span><b>{cc}</b> credit card{cc === 1 ? '' : 's'}{sv ? <>, <b>{sv}</b> savings</> : null}</span></div>}
              {(!inside || inside.includes('txns')) && <div className="row" style={{ gap: 9, alignItems: 'flex-start' }}><Receipt size={16} className="muted" style={{ marginTop: 2 }} /><span><b>{snap.txns?.length ?? 0}</b> transactions{dates.length ? <span className="muted"> ({fmtDate(dates[0], true)} to {fmtDate(dates[dates.length - 1], true)})</span> : null}</span></div>}
              {(!inside || inside.includes('statements')) && <div className="row" style={{ gap: 9 }}><CalendarClock size={16} className="muted" /><span><b>{snap.statements?.length ?? 0}</b> edited statement dates</span></div>}
              {(!inside || inside.includes('people')) && <div className="row" style={{ gap: 9 }}><Users size={16} className="muted" /><span><b>{snap.tags?.length ?? 0}</b> people, <b>{snap.settlements?.length ?? 0}</b> payments received</span></div>}
              {snap.settings && <div className="row" style={{ gap: 9 }}><SlidersHorizontal size={16} className="muted" /><span>App settings</span></div>}
            </div>
          </div>

          {!complete && <div className="hint"><span><AlertTriangle size={16} /></span><div>This backup holds <b>only some parts</b> ({(inside ?? []).map((k) => PART_LABEL[k].toLowerCase()).join(', ')}{snap.scope?.cards !== 'all' && snap.scope ? `, ${snap.scope.cards} card${snap.scope.cards === 1 ? '' : 's'} only` : ''}{snap.scope?.from ? `, from ${fmtDate(snap.scope.from, true)}` : ''}). It is <b>added</b> to what you have and never deletes anything.</div></div>}

          {snap.settings && (
            <label className="row bk-line">
              <span className="grow small">Also restore the app settings in this file</span>
              <Switch on={withSettings} onChange={setWithSettings} label="Restore app settings" />
            </label>
          )}

          {haveData && complete ? (
            <>
              <div className="hint"><span><AlertTriangle size={16} /></span><div>You already have <b>{accounts.length}</b> card{accounts.length === 1 ? '' : 's'} and <b>{txns.length}</b> transactions here. Choose what to do:</div></div>
              <Seg value={how} onChange={setHow} options={[{ v: 'replace', label: 'Replace all' }, { v: 'add', label: 'Add to mine' }]} />
              {how === 'replace' && <p className="tiny" style={{ color: 'var(--warn)' }}>Everything you have now is deleted first, then this file is loaded. Download a backup before you do this.</p>}
              {how === 'add' && <p className="tiny muted">Same entries are updated, new ones are added. If this is a fresh export of cards you already have, you may get doubles — use “Replace all” then.</p>}
            </>
          ) : null}

          {problems.length > 0 && (
            <div className="hint" role="alert"><span><AlertTriangle size={16} /></span><div>{problems.map((m) => <div key={m}>{m}</div>)}</div></div>
          )}

          <button className="btn primary block" disabled={busy || problems.length > 0 || (haveData && complete && !how)} onClick={run}><ShieldCheck size={18} /> {busy ? 'Importing…' : replace ? 'Import and replace' : 'Import and add'}</button>
        </>
      )}
    </Sheet>
  );
}

const STRENGTH = ['Too weak', 'Weak', 'OK', 'Good', 'Strong'];
const S_COLOR = ['var(--bad)', 'var(--serious)', 'var(--warn)', 'var(--good)', 'var(--good)'];
const PERIODS: Period[] = ['all', '3m', '12m', 'fy', 'date'];
const ICONS: Record<PartKey, typeof CreditCard> = { accounts: CreditCard, txns: Receipt, people: Users, statements: CalendarClock, settings: SlidersHorizontal };

/** Download a backup — choose what goes in, optionally locked with a passphrase. */
export function BackupSheet() {
  const close = useUI((s) => s.close);
  const forWipe = useUI((s) => s.sheet?.type === 'backup' && !!s.sheet.forWipe);
  const armWipe = useUI((s) => s.armWipe);
  const { accounts, tags, txns, settlements, statements, settings, toast } = useStore();
  const [sel, setSel] = useState<Selection>(everything());
  const [period, setPeriod] = useState<Period>('all');
  const [custom, setCustom] = useState('');
  const [locked, setLocked] = useState<'yes' | 'no'>('yes');
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const score = passphraseStrength(p1);

  const today = todayISO();
  const effective: Selection = useMemo(() => ({ ...sel, from: sel.parts.txns || sel.parts.statements ? periodStart(period, today, custom) : null }), [sel, period, custom, today]);
  const src = useMemo(() => ({ accounts, tags, txns, settlements, statements, settings }), [accounts, tags, txns, settlements, statements, settings]);
  // what each part would hold (even when it is not ticked), and what the file will hold
  const ifOn = useMemo(() => describeBackup(pickBackup(src, { ...effective, parts: { accounts: true, txns: true, people: true, statements: true, settings: true } })), [src, effective]);
  const picked = useMemo(() => pickBackup(src, effective), [src, effective]);
  const will = describeBackup(picked);
  const warns = selectionWarnings(effective);
  const anyPart = Object.values(sel.parts).some(Boolean);
  const wholeCards = !sel.cardIds;
  const cardSet = new Set(sel.cardIds ?? accounts.map((a) => a.id));
  const passOk = locked === 'no' || (p1.length >= 8 && p1 === p2 && ack);
  const ok = anyPart && passOk;

  const toggle = (k: PartKey) => setSel((s) => ({ ...s, parts: { ...s.parts, [k]: !s.parts[k] } }));
  const toggleCard = (id: string) => setSel((s) => {
    const next = new Set(s.cardIds ?? accounts.map((a) => a.id));
    if (next.has(id)) next.delete(id); else next.add(id);
    return { ...s, cardIds: next.size === accounts.length ? null : [...next] };
  });
  const sub: Record<PartKey, string> = {
    accounts: `${ifOn.credit} credit card${ifOn.credit === 1 ? '' : 's'}${ifOn.savings ? `, ${ifOn.savings} savings` : ''}`,
    txns: `${ifOn.txns} transaction${ifOn.txns === 1 ? '' : 's'}${effective.from ? ` since ${fmtDate(effective.from, true)}` : ''}`,
    people: `${ifOn.tags} ${ifOn.tags === 1 ? 'person' : 'people'}, ${ifOn.settlements} payment${ifOn.settlements === 1 ? '' : 's'} received`,
    statements: `${ifOn.statements} edited date${ifOn.statements === 1 ? '' : 's'}`,
    settings: 'Look, reminders, shared limits, profile'
  };

  const go = async () => {
    setBusy(true);
    try {
      await exportJSON(picked, locked === 'yes' ? p1 : undefined, scopeOf(effective, src));
      toast(forWipe ? 'Backup saved. You can delete now.' : locked === 'yes' ? 'Encrypted backup downloaded' : 'Backup downloaded');
      if (forWipe) armWipe(true);
      close();
    } catch (e) { toast('Could not make the backup: ' + (e as Error).message, 'err'); }
    setBusy(false);
  };

  return (
    <Sheet title={forWipe ? 'Back up before deleting' : 'Backup'} onClose={close}>
      {forWipe && <div className="hint"><span><AlertTriangle size={16} /></span><div><b>Deleting cannot be undone.</b> Save a backup first. After this download finishes, the Delete button unlocks. Keep the file safe: it will be your only copy.</div></div>}
      <div className="bk-head">
        <b>What goes in the backup?</b>
        <span className="row" style={{ gap: 6 }}>
          <button className="bk-link" onClick={() => setSel(everything())}>Everything</button>
          <span className="muted">·</span>
          <button className="bk-link" onClick={() => setSel((s) => ({ ...s, parts: { accounts: false, txns: false, people: false, statements: false, settings: false } }))}>None</button>
        </span>
      </div>
      <div className="bk-list" role="group" aria-label="Parts of the backup">
        {(Object.keys(PART_LABEL) as PartKey[]).map((k) => {
          const Icon = ICONS[k];
          const on = sel.parts[k];
          return (
            <button key={k} type="button" role="checkbox" aria-checked={on} className={`bk-row ${on ? 'on' : ''}`} onClick={() => toggle(k)}>
              <span className="bk-ico"><Icon size={18} /></span>
              <span className="bk-txt"><b>{PART_LABEL[k]}</b><span>{sub[k]}</span></span>
              <span className="bk-check" aria-hidden="true">{on && <Check size={15} strokeWidth={3} />}</span>
            </button>
          );
        })}
      </div>

      {accounts.length > 1 && (sel.parts.accounts || sel.parts.txns || sel.parts.statements) && (
        <div className="bk-box">
          <div className="bk-head"><b>Which cards?</b><span className="tiny muted">{wholeCards ? 'All' : `${cardSet.size} of ${accounts.length}`}</span></div>
          <div className="chips-wrap">
            {accounts.map((a) => <Chip key={a.id} on={cardSet.has(a.id)} onClick={() => toggleCard(a.id)}>{a.bank} {a.last4}</Chip>)}
          </div>
        </div>
      )}

      {(sel.parts.txns || sel.parts.statements) && (
        <div className="bk-box">
          <div className="bk-head"><b>How far back?</b><span className="tiny muted">Transactions and edited dates</span></div>
          <div className="chips-wrap">
            {PERIODS.map((p) => <Chip key={p} on={period === p} onClick={() => setPeriod(p)}>{PERIOD_LABEL[p]}</Chip>)}
          </div>
          {period === 'date' && <Field label="Keep everything from this day on"><input className="input" type="date" max={today} value={custom} onChange={(e) => setCustom(e.target.value)} /></Field>}
        </div>
      )}

      {warns.length > 0 && <div className="hint"><span><AlertTriangle size={16} /></span><div>{warns.map((w) => <div key={w}>{w}</div>)}</div></div>}

      <Seg value={locked} onChange={setLocked} options={[{ v: 'yes', label: 'Password-protected' }, { v: 'no', label: 'Plain file' }]} />
      {locked === 'yes' ? (
        <>
          <div className="hint"><span><ShieldCheck size={16} /></span><div>Your passphrase locks the file on this device (AES-256). It is <b>never saved or sent anywhere</b>, so if you forget it <b>nobody can open the backup</b>.</div></div>
          <Field label="Passphrase (8+ characters)"><input className="input" type="password" autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} /></Field>
          {p1 && (
            <div className="row" style={{ gap: 8 }}>
              <div className="bar thin grow"><i style={{ ['--c' as string]: S_COLOR[score], width: `${(score + (p1.length >= 8 ? 1 : 0)) * 20}%` }} /></div>
              <span className="tiny bold" style={{ color: S_COLOR[score] }}>{STRENGTH[score]}</span>
            </div>
          )}
          <Field label="Type it again"><input className="input" type="password" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} /></Field>
          {p2 && p1 !== p2 && <span className="tiny" style={{ color: 'var(--bad)' }}>The two don’t match yet.</span>}
          <label className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} style={{ width: 20, height: 20, marginTop: 2, accentColor: 'var(--violet)' }} />
            <span className="small">I saved my passphrase somewhere safe (a password manager is perfect).</span>
          </label>
        </>
      ) : (
        <div className="hint"><span><AlertTriangle size={16} /></span><div>A plain file can be read by anyone who gets it — it has your shop names and amounts. Fine for a quick copy; keep it private.</div></div>
      )}
      <button className="btn primary block" disabled={!ok || busy} onClick={go}><Lock size={17} /> {busy ? 'Saving…' : forWipe ? 'Download backup and continue' : locked === 'yes' ? 'Download encrypted backup' : 'Download plain backup'}</button>
      <p className="tiny muted center">
        {[
          will.accounts ? `${will.accounts} card${will.accounts === 1 ? '' : 's'}` : '',
          sel.parts.txns ? `${will.txns} transaction${will.txns === 1 ? '' : 's'}` : '',
          sel.parts.people ? `${will.tags} ${will.tags === 1 ? 'person' : 'people'}` : '',
          sel.parts.statements ? `${will.statements} edited statement${will.statements === 1 ? '' : 's'}` : '',
          will.settings ? 'settings' : ''
        ].filter(Boolean).join(' · ') || 'Nothing selected'}
      </p>
    </Sheet>
  );
}
