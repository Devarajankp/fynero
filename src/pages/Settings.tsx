import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell, BarChart3, Check, ChevronRight, Clock, CreditCard as CardIcon, Download, Eye, Fingerprint, KeyRound, Laptop, Lock, LogOut, Palette, Plus, Receipt, ScanFace, Smartphone,
  RefreshCw, ChevronLeft, Info, Database, PanelBottom, ToggleRight, Sparkles, Sun, Tablet, Target, Trash2, Upload, UserCog, Users, X, Landmark, Wand2, Cloud, Vibrate, Move3d, Zap, Ruler, ShieldCheck
} from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { DEFAULT_SETTINGS } from '../data/types';
import { cloudConfigured, CONFIG, sb } from '../lib/supabase';
import { appVersion, applyUpdate, checkForUpdate, getLatest, useUpdate } from '../lib/update';
import { canInstall, clearPin, getLockKind, lockNoun, disablePush, enablePush, hasPin, isIOS, isStandalone, localNotify, onInstallChange, promptInstall, pushSupported } from '../lib/device';
import { biometricSupported, clearBiometric, enrollBiometric, hasBiometric } from '../lib/biometric';
import { diagnosePush, sendTestPush, type Check as PushCheck, type DeviceResult } from '../lib/pushcheck';
import { currentEndpoint, describeDevice, listDevices, removeDevices, staleDevices, type PushDevice } from '../lib/devices';
import { exportCSV, saveCalendar } from '../lib/io';
import { OFFLINE } from '../lib/edition';
import { dueDatesICS } from '../lib/ics';
import { arcVars } from '../lib/arcTheme';
import { LOOK_BY_ID, accentOf, lookOf } from '../lib/cardLooks';
import { Chip, Field, PageBand, Seg, Switch, cx, vars } from '../components/ui';
import { CardLookScreen } from '../components/CardLook';
import { CardArt } from '../components/CardArt';
import { MiniCard } from '../components/CreditCard';
import { AVATAR_ICONS, ProfileAvatar } from '../components/ProfileAvatar';
import { AVATAR_COLORS, AVATAR_ICON_IDS, isIcon, isPhoto, photoToAvatar } from '../lib/avatar';
import { TIME_PRESETS, normTime, time12 } from '../lib/remindTime';
import { NATIVE } from '../lib/native';

/** A titled group of rows on one white panel (Appearance, Security, ...). */
const SectionCtx = createContext<string | null>(null);
/** Only the section picked from the list is shown (v8.2: Settings opens as a short list, each section on its own screen). */
const Group = ({ title, children, id }: { title: string; children: ReactNode; id?: string }) => {
  const cur = useContext(SectionCtx);
  if (cur !== title) return null;
  return <section className="sg" id={id}><h3 className="sr-only">{title}</h3><div className="sg-box">{children}</div></section>;
};

/** One settings row: icon tile, title and a line of help, then a switch, value or button on the right. */
function SRow({ icon, title, sub, right, onClick, tone, children, label }: { icon?: ReactNode; title: ReactNode; sub?: ReactNode; right?: ReactNode; onClick?: () => void; tone?: 'bad'; children?: ReactNode; label?: string }) {
  const inner = (
    <>
      {icon && <span className="sr-ic">{icon}</span>}
      <span className="sr-t"><b>{title}</b>{sub && <span>{sub}</span>}</span>
      {right != null && <span className="sr-r">{right}</span>}
    </>
  );
  return (
    <div className={cx('sr', tone && `tone-${tone}`)}>
      {onClick ? <button type="button" className="sr-main" aria-label={label} onClick={onClick}>{inner}{!right && <ChevronRight size={18} className="sr-go" />}</button> : <div className="sr-main">{inner}</div>}
      {children}
    </div>
  );
}
const Go = ({ children }: { children?: ReactNode }) => <span className="sr-val">{children}<ChevronRight size={17} /></span>;

const ACCENTS = ['#2F4BF2', '#5B3FD0', '#139D78', '#D93F78'];
const DAYS_ALL = [7, 5, 3, 2, 1, 0];
const NAV_MODES: { v: 'shown' | 'slide' | 'hidden'; label: string }[] = [{ v: 'shown', label: 'Shown' }, { v: 'slide', label: 'Slides on tap' }, { v: 'hidden', label: 'Hidden' }];

export function Settings() {
  const { settings: s, updateSettings: set, mode, user, accounts, tags, txns, signOut, toast, wipeAll, applyNames, selectedId, setSelected } = useStore();
  const open = useUI((st) => st.open);
  const go = useUI((st) => st.go);
  const [busy, setBusy] = useState(false);
  const [wipeText, setWipeText] = useState('');
  const installable = useSyncExternalStore(onInstallChange, canInstall);
  const permission = typeof Notification !== 'undefined' ? Notification.permission : 'denied';
  const pinSet = hasPin();
  const [bioOk, setBioOk] = useState(false);
  const [bioOn, setBioOn] = useState(hasBiometric());
  const [checks, setChecks] = useState<PushCheck[] | null>(null);
  const [testResults, setTestResults] = useState<Record<string, DeviceResult>>({});
  const [devKey, setDevKey] = useState(0);
  const [profileOpen, setProfileOpen] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  const [moreDays, setMoreDays] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const [lookCard, setLookCard] = useState<string | null>(null);
  const [wipeOpen, setWipeOpen] = useState(false);
  useEffect(() => { void biometricSupported().then(setBioOk); }, []);

  const photoRef = useRef<HTMLInputElement>(null);
  const onPhoto = async (file?: File | null) => {
    if (!file) return;
    try { set({ profilePic: { kind: 'photo', src: await photoToAvatar(file) } }); toast('Profile picture updated'); }
    catch (e) { toast((e as Error).message, 'err'); }
    if (photoRef.current) photoRef.current.value = '';
  };
  const pic = s.profilePic;
  const iconId = isIcon(pic) ? pic.id : '';
  const iconColor = isIcon(pic) ? pic.color : AVATAR_COLORS[0];
  const toggleDay = (n: number) => {
    const has = s.notify.dueDays.includes(n);
    set({ notify: { ...s.notify, dueDays: has ? s.notify.dueDays.filter((x) => x !== n) : [...s.notify.dueDays, n].sort((a, b) => b - a) } });
  };

  const turnOnNotifications = async () => {
    setBusy(true);
    const r = await enablePush();
    if (r.ok) set({ notify: { ...s.notify, enabled: true } });
    toast(r.message, r.ok ? 'ok' : 'err');
    setBusy(false);
  };
  const testPush = async () => {
    setBusy(true);
    if (sb && CONFIG.vapid && mode === 'cloud') {
      const r = await sendTestPush();
      if (r.results) setTestResults(Object.fromEntries(r.results.map((x) => [x.id, x])));
      setDevKey((k) => k + 1);
      const bad = (r.results ?? []).filter((x) => !x.ok).length;
      toast(bad ? `${r.message}. ${bad} saved device${bad > 1 ? 's' : ''} did not accept it: see the list below.` : r.message, r.ok ? 'ok' : 'err');
    } else {
      await localNotify('Fynero test', 'Notifications work on this device.', 'test');
      toast('Test notification sent');
    }
    setBusy(false);
  };
  const runChecks = async () => {
    setBusy(true); setChecks(null);
    try { setChecks(await diagnosePush()); } catch (e) { toast('Check failed: ' + (e as Error).message, 'err'); }
    setBusy(false);
  };
  const toggleBio = async (on: boolean) => {
    if (!on) { clearBiometric(); setBioOn(false); return; }
    const ok = await enrollBiometric(s.displayName);
    setBioOn(ok);
    toast(ok ? 'Fingerprint / face unlock is on' : 'Could not set it up on this device', ok ? 'ok' : 'err');
  };
  const wipeOkAt = useUI((x) => x.wipeOkAt);
  const armWipe = useUI((x) => x.armWipe);
  // the backup made for deleting stays valid for 15 minutes
  const wipeArmed = wipeOkAt > 0 && Date.now() - wipeOkAt < 15 * 60 * 1000;

  const notifOn = s.notify.enabled && permission === 'granted';
  const lockOn = s.lock.enabled && pinSet;
  const credit = accounts.filter((a) => a.kind === 'credit' && !a.archived);
  const savings = accounts.filter((a) => a.kind === 'savings' && !a.archived);
  const who = s.displayName?.trim() || 'You';
  const [section, setSection] = useState<string | null>(null);
  const defLook = s.defaultLook ? LOOK_BY_ID[s.defaultLook] : null;
  const selAcc = accounts.find((a) => a.id === selectedId) ?? credit[0];
  const previews = credit.slice(0, 3);
  const chosenDays = [...s.notify.dueDays].sort((a, b) => b - a);
  const dayName = (n: number) => (n === 0 ? 'On the day' : `${n} day${n > 1 ? 's' : ''}`);

  const upd = useUpdate();
  const MENU: { title: string; icon: ReactNode; sub: string; dot?: boolean }[] = [
    { title: 'Appearance', icon: <Palette size={19} />, sub: 'Theme, colours, size, motion' },
    { title: 'Card looks', icon: <CardIcon size={19} />, sub: `${credit.length} card${credit.length === 1 ? '' : 's'} · default look` },
    { title: 'Navigation bar', icon: <PanelBottom size={19} />, sub: 'How the bottom bar behaves' },
    { title: 'Security', icon: <ShieldCheck size={19} />, sub: lockOn ? `${lockNoun(getLockKind())[0].toUpperCase()}${lockNoun(getLockKind()).slice(1)} lock is on` : 'App lock is off' },
    { title: 'Reminders', icon: <Bell size={19} />, sub: notifOn ? 'Notifications are on' : 'Notifications are off' },
    { title: 'Devices', icon: <Smartphone size={19} />, sub: 'Install and passkeys' },
    { title: 'Features', icon: <ToggleRight size={19} />, sub: 'Show or hide parts of the app' },
    { title: 'Your data', icon: <Database size={19} />, sub: 'Backup, import, people' },
    { title: OFFLINE ? 'Reset' : 'Account', icon: <UserCog size={19} />, sub: OFFLINE ? 'Reset settings' : who === 'You' ? 'Sign out and more' : who },
    { title: 'About', icon: <Info size={19} />, sub: upd.available ? `New version ${upd.latest?.v ?? ''} is ready` : `Fynero ${appVersion().v} · up to date`, dot: upd.available }
  ];
  return (
    <div className="page settings">
      <PageBand title="Settings" back={() => go('home')} />

      {/* profile */}
      <section className="sg-prof">
        <button className="sg-prof-h" aria-expanded={profileOpen} onClick={() => setProfileOpen(!profileOpen)}>
          <ProfileAvatar size="lg" />
          <span className="sr-t"><b>{who}</b><span>Personal use, {credit.length} card{credit.length === 1 ? '' : 's'}, {savings.length} account{savings.length === 1 ? '' : 's'}</span></span>
          <ChevronRight size={20} className={cx('sr-go', profileOpen && 'open')} />
        </button>
        <AnimatePresence initial={false}>
          {profileOpen && (
            <motion.div className="sg-prof-b" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: s.reduceMotion ? 0 : 0.24, ease: [0.32, 0.72, 0, 1] }}>
              <div className="stack" style={{ padding: '4px 16px 16px', gap: 12 }}>
                <Field label="Your name"><input className="input" value={s.displayName} placeholder="What should we call you?" maxLength={30} onChange={(e) => set({ displayName: e.target.value })} /></Field>
                <div className="pic-set">
                  <div className="label">Profile picture</div>
                  <div className="row wrap" style={{ gap: 8 }}>
                    <button className="btn sm primary" onClick={() => photoRef.current?.click()}>{isPhoto(pic) ? 'Change photo' : 'Upload a photo'}</button>
                    {pic && <button className="btn sm" onClick={() => set({ profilePic: null })}>Use my initials</button>}
                    <input ref={photoRef} type="file" accept="image/*" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
                  </div>
                  <div className="tiny muted">Or pick an icon and a colour. A photo is shrunk to a small square on this device, then saved with your settings.</div>
                  <div className="pic-grid" role="group" aria-label="Profile icon">
                    {AVATAR_ICON_IDS.map((id) => { const { Icon, label } = AVATAR_ICONS[id]; return (
                      <button key={id} className={cx('pic-btn', iconId === id && 'on')} aria-label={label} aria-pressed={iconId === id} onClick={() => set({ profilePic: { kind: 'icon', id, color: iconColor } })}><Icon /></button>
                    ); })}
                  </div>
                  <div className="pic-colors" role="group" aria-label="Icon colour">
                    {AVATAR_COLORS.map((c) => <button key={c} className={cx('pic-dot', isIcon(pic) && pic.color === c && 'on')} style={vars({ '--c': c })} aria-label={`Colour ${c}`} onClick={() => set({ profilePic: { kind: 'icon', id: iconId || AVATAR_ICON_IDS[0], color: c } })} />)}
                  </div>
                </div>
                <Field label="Currency"><select className="input" value={s.currency} onChange={(e) => set({ currency: e.target.value })}>{['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'JPY'].map((c) => <option key={c}>{c}</option>)}</select></Field>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {section === null ? (
        <div className="sg"><div className="sg-box sg-menu">
          {MENU.map((m) => <SRow key={m.title} icon={m.icon} title={m.title} sub={m.sub} onClick={() => setSection(m.title)} right={<>{m.dot && <i className="upd-dot" aria-label="Update available" />}<ChevronRight size={18} className="muted" /></>} />)}
        </div></div>
      ) : (
        <button className="sg-back" onClick={() => { setSection(null); window.scrollTo({ top: 0 }); }}><ChevronLeft size={20} /> Settings <b>{section}</b></button>
      )}
      <SectionCtx.Provider value={section}>
      <div className="sg-cols">
        <Group title="Appearance">
          <SRow icon={<Sun size={19} />} title="Theme" right={<Seg className="sr-seg" value={s.theme} onChange={(v) => set({ theme: v })} options={[{ v: 'light', label: 'Light' }, { v: 'dark', label: 'Dark' }, { v: 'auto', label: 'Auto' }]} />} />
          <SRow icon={<Palette size={19} />} title="Colour follows card look" sub="The header, buttons and highlights take the colour of the card you are viewing" right={<Switch on={s.arcColor} onChange={(v) => set({ arcColor: v })} label="Colour follows card look" />}>
            <div className="sr-previews" role="group" aria-label="Preview of the colour">
              <button className={cx('sr-prev', !s.arcColor && 'on')} onClick={() => set({ arcColor: false })} aria-pressed={!s.arcColor}>
                <i style={vars({ '--g1': arcVars(s.accentOff)['--b1'], '--g2': arcVars(s.accentOff)['--b3'] })}><b /></i><em>Fixed</em>
              </button>
              {previews.map((a) => {
                const v = arcVars(accentOf(a, s));
                const on = s.arcColor && selAcc?.id === a.id;
                return (
                  <button key={a.id} className={cx('sr-prev', on && 'on')} onClick={() => { set({ arcColor: true }); setSelected(a.id); }} aria-pressed={on}>
                    <i style={vars({ '--g1': v['--b1'], '--g2': v['--b3'] })}><b /></i><em className="ell">{a.name || a.bank}</em>
                  </button>
                );
              })}
            </div>
          </SRow>
          <SRow icon={<Target size={19} />} title="Accent when it is off" right={
            <span className="sr-dots" role="group" aria-label="Accent colour">
              {ACCENTS.map((c) => <button key={c} className={cx(s.accentOff.toLowerCase() === c.toLowerCase() && 'on')} style={vars({ '--c': c })} aria-label={`Accent ${c}`} aria-pressed={s.accentOff.toLowerCase() === c.toLowerCase()} onClick={() => set({ accentOff: c })} />)}
            </span>} />
          <SRow icon={<Ruler size={19} />} title="Size" sub="How much fits on a screen" right={<Seg className="sr-seg" value={s.density} onChange={(v) => set({ density: v })} options={[{ v: 'compact', label: 'Compact' }, { v: 'cozy', label: 'Roomy' }]} />} />
          <SRow icon={<Move3d size={19} />} title="Card tilt" sub="Cards lean towards your mouse (desktop)" right={<Switch on={s.tilt3d} onChange={(v) => set({ tilt3d: v })} label="3D tilt" />} />
          <SRow icon={<Sparkles size={19} />} title="Light effects" sub={s.reduceMotion ? 'Off while Reduce motion is on' : 'Opening animation and the shine on a popped card'} right={<Switch on={s.fx} onChange={(v) => set({ fx: v })} label="Light effects" />} />
          <SRow icon={<Zap size={19} />} title="Reduce motion" sub="Calmer animations, saves battery" right={<Switch on={s.reduceMotion} onChange={(v) => set({ reduceMotion: v })} label="Reduce motion" />} />
          <SRow icon={<Vibrate size={19} />} title="Vibration feedback" sub="Tiny buzz on taps (Android)" right={<Switch on={s.haptics} onChange={(v) => set({ haptics: v })} label="Haptics" />} />
        </Group>

        <Group title="Card looks">
          <SRow icon={<CardIcon size={19} />} title="Default card look" sub="Only for cards that have no look of their own" onClick={() => setLookOpen(true)} right={
            <Go>{defLook && <span className="sr-thumb"><CardArt look={defLook.id} /></span>}<span className="ell">{defLook ? defLook.name : 'Classic'}</span></Go>} />
          {credit.map((a) => {
            const own = s.cardLooks?.[a.id] ? LOOK_BY_ID[s.cardLooks[a.id]] : null;
            const shown = own ?? lookOf(a, s);
            return (
              <SRow key={a.id} icon={<CardIcon size={19} />} title={a.name || a.bank} sub={`${a.bank} ${a.last4} · ${own ? 'its own look' : 'uses the default'}`} onClick={() => setLookCard(a.id)} right={
                <Go><span className="sr-mini"><MiniCard acc={a} /></span><span className="ell">{shown ? shown.name : 'Classic'}</span></Go>} />
            );
          })}
        </Group>

        <Group title="Navigation bar">
          <div className="sr-nav" role="radiogroup" aria-label="Navigation bar">
            {NAV_MODES.map((m) => (
              <button key={m.v} role="radio" aria-checked={s.navMode === m.v} className={cx('sr-np', s.navMode === m.v && 'on')} onClick={() => set({ navMode: m.v })}>
                <span className={cx('np', `np-${m.v}`)} aria-hidden><i /><i /><i className="cur" /><i /><b>+</b></span>
                <em>{m.label}</em>
              </button>
            ))}
          </div>
          <SRow icon={<Download size={19} style={{ transform: 'rotate(0deg)' }} />} title="Auto-hide while scrolling" sub="Comes back when you scroll up" right={<Switch on={s.navHide} onChange={(v) => set({ navHide: v })} label="Auto-hide while scrolling" />} />
          <SRow icon={<ChevronRight size={19} />} title="Side handle" sub="Tap the edge tab to hide or show it" right={<Switch on={s.navHandle} onChange={(v) => set({ navHandle: v })} label="Side handle" />} />
          <SRow icon={<Plus size={19} />} title="Add spend button" sub="The round + next to the bar" right={<Switch on={s.navFab} onChange={(v) => set({ navFab: v })} label="Add spend button" />} />
        </Group>

        <Group title="Security">
          <SRow icon={<ScanFace size={19} />} title="App lock" sub={lockOn ? (bioOn ? 'Face ID or fingerprint, asks every time you open' : `Asks for your ${lockNoun(getLockKind())} every time you open`) : 'Protect Fynero with a PIN, password or pattern on this device'}
            right={<Switch on={lockOn} onChange={(v) => { if (v) open({ type: 'pin' }); else { clearPin(); set({ lock: { ...s.lock, enabled: false } }); } }} label="App lock" />} />
          {lockOn && <SRow icon={<KeyRound size={19} />} title="Lock type" sub={`Now: ${lockNoun(getLockKind())}. Switch between PIN, password and pattern.`} right={<button className="sr-btn on" onClick={() => open({ type: 'pin' })}>Change</button>} />}
          {lockOn && <SRow icon={<Clock size={19} />} title="Lock again after" right={<Seg className="sr-seg wide" value={String(s.lock.minutes)} onChange={(v) => set({ lock: { ...s.lock, minutes: Number(v) } })} options={[{ v: '0', label: 'Now' }, { v: '1', label: '1 min' }, { v: '5', label: '5 min' }, { v: '15', label: '15' }]} />} />}
          {lockOn && bioOk && <SRow icon={<Fingerprint size={19} />} title="Fingerprint or face unlock" sub="Opens the lock with your phone’s own check. Your lock still works." right={<Switch on={bioOn} onChange={toggleBio} label="Fingerprint or face unlock" />} />}
          {mode === 'cloud' && <PasskeyRows />}
          <SRow icon={<Eye size={19} />} title="Hide amounts" sub="Show ••••• instead of numbers" right={<Switch on={s.hideAmounts} onChange={(v) => set({ hideAmounts: v })} label="Hide amounts" />} />
          <SRow icon={<ShieldCheck size={19} />} title="Only last 4 digits" sub="Fynero never asks for full card numbers, CVV or PIN" />
        </Group>

        <Group title="Reminders">
          {!NATIVE && <SRow icon={<Bell size={19} />} title="Notifications" sub={!pushSupported() ? (isIOS() && !isStandalone() ? 'On iPhone: Share, then Add to Home Screen first' : 'Not supported in this browser') : permission === 'denied' ? 'Blocked. Allow them in browser settings' : notifOn ? 'On for this device' : 'Get bill alerts on this device'}
            right={notifOn ? <button className="sr-btn" onClick={async () => { await disablePush(); set({ notify: { ...s.notify, enabled: false } }); }}>Turn off</button> : <button className="sr-btn on" disabled={busy || !pushSupported()} onClick={turnOnNotifications}>Turn on</button>} />}
          {OFFLINE && <SRow icon={<Clock size={19} />} title="Due dates in your phone calendar" sub="Reminds you even when Fynero is closed. Add it again after you add a card"
            right={<button className="sr-btn on" onClick={() => {
              const r = dueDatesICS(accounts, useStore.getState().statements, useStore.getState().today);
              if (!r.count) { toast('Add a credit card first', 'err'); return; }
              saveCalendar(r.text); toast('Calendar file saved. Open it to add the dates.');
            }}>Add</button>} />}
          {!OFFLINE && <SRow icon={<Clock size={19} />} title="Push time" onClick={() => setTimeOpen(!timeOpen)} right={<Go>{time12(s.notify.time)}</Go>} label="Push time">
            {timeOpen && (
              <div className="sr-pad">
                <div className="row between" style={{ gap: 10 }}>
                  <div className="grow"><b>Send my reminders at</b><div className="tiny muted">Every day, in your own time zone</div></div>
                  <input className="input time-in" type="time" step={900} aria-label="Reminder time" value={normTime(s.notify.time)} onChange={(e) => e.target.value && set({ notify: { ...s.notify, time: normTime(e.target.value) } })} />
                </div>
                <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>{TIME_PRESETS.map((p) => <Chip key={p.t} on={normTime(s.notify.time) === p.t} onClick={() => set({ notify: { ...s.notify, time: p.t } })}>{p.label}</Chip>)}</div>
              </div>
            )}
          </SRow>}
          <SRow icon={<Clock size={19} />} title="Remind me before the due date">
            <div className="sr-days">
              {(moreDays ? DAYS_ALL : chosenDays).map((n) => <button key={n} className={cx('sr-day', s.notify.dueDays.includes(n) && 'on')} aria-pressed={s.notify.dueDays.includes(n)} onClick={() => toggleDay(n)}>{dayName(n)}</button>)}
              <button className="sr-day plus" aria-label={moreDays ? 'Show fewer' : 'More options'} onClick={() => setMoreDays(!moreDays)}>{moreDays ? <X size={16} /> : <Plus size={16} />}</button>
            </div>
          </SRow>
          <SRow icon={<Receipt size={19} />} title="Statement generated" sub="Tell me when a new bill is made" right={<Switch on={s.notify.statement} onChange={(v) => set({ notify: { ...s.notify, statement: v } })} label="Statement alerts" />} />
          <SRow icon={<Bell size={19} />} title="Overdue bills" sub="Daily nudge until you pay" right={<Switch on={s.notify.overdue} onChange={(v) => set({ notify: { ...s.notify, overdue: v } })} label="Overdue alerts" />} />
          <SRow icon={<BarChart3 size={19} />} title="High usage alert" sub="When a card goes over this share of its limit" right={<Seg className="sr-seg wide" value={String(s.notify.utilization)} onChange={(v) => set({ notify: { ...s.notify, utilization: Number(v) } })} options={[{ v: '0', label: 'Off' }, { v: '70', label: '70%' }, { v: '80', label: '80%' }, { v: '90', label: '90%' }]} />} />
          {!NATIVE && <SRow icon={<Zap size={19} />} title="Send a test" sub={cloudConfigured && CONFIG.vapid ? 'Sends a real push from the server, right now' : 'Shows a notification on this device'} right={<button className="sr-btn" onClick={testPush} disabled={permission !== 'granted' || busy}>Test</button>} />}
          {!OFFLINE && <SRow icon={<Wand2 size={19} />} title="Not getting alerts?" sub="Checks each step and tells you what is missing" right={<button className="sr-btn" onClick={runChecks} disabled={busy}>Check</button>}>
            {checks && (
              <div className="sr-pad stack" style={{ gap: 8 }}>
                {checks.map((c) => (
                  <div key={c.label} className="row small" style={{ alignItems: 'flex-start', gap: 9 }}>
                    <span style={{ color: c.ok ? 'var(--good)' : 'var(--bad)', marginTop: 1, display: 'grid' }}>{c.ok ? <Check size={16} /> : <X size={16} />}</span>
                    <div className="grow"><div className="bold">{c.label}</div><div className={cx('tiny', c.ok ? 'muted' : '')} style={c.ok ? undefined : { color: 'var(--ink2)' }}>{c.detail}</div></div>
                  </div>
                ))}
              </div>
            )}
          </SRow>}
          {OFFLINE ? <div className="sr-pad sr-note"><b>When do reminders arrive?</b> {NATIVE ? 'Add your due dates to the phone calendar above and your phone reminds you, even when Fynero is closed.' : 'This offline edition has no server, so notifications show only while Fynero is open. For alerts when it is closed, add your due dates to the phone calendar.'}</div> :
          <div className="sr-pad sr-note"><b>When do reminders arrive?</b> Our server checks every 15 minutes and sends your reminders once a day, within 15 minutes after <b>{time12(s.notify.time)}</b>, so they reach you even when the app is closed. A Test above sends one straight away, which is why a test can look “early”. Bills due in 2 days or less stay on screen until you tap them. On Windows the red badge on the taskbar shows only while the app window is open, so minimise it instead of closing.</div>}
        </Group>

        <Group title="Devices">
          {((mode === 'cloud' && sb) || import.meta.env.VITE_LOCAL_TEST === '1') && <PushDevices results={testResults} reloadKey={devKey} />}
          {isStandalone() ? <SRow icon={<Smartphone size={19} />} title="Installed" sub="You are running Fynero as an app" />
            : installable ? <SRow icon={<Smartphone size={19} />} title="Install Fynero" sub="Add it to your home screen or desktop" right={<button className="sr-btn on" onClick={() => promptInstall()}>Install</button>} />
            : isIOS() ? <SRow icon={<Smartphone size={19} />} title="Add to Home Screen" sub="Tap Share in Safari, then “Add to Home Screen”" />
            : <SRow icon={<Smartphone size={19} />} title="Install from your browser" sub="Chrome / Edge: look for the install icon in the address bar, or menu → Install app" />}
        </Group>

        <Group title="Features">
          <SRow icon={<Users size={19} />} title="People tab" sub="Track money you spend for other people" right={<Switch on={s.features.people} onChange={(v) => set({ features: { ...s.features, people: v } })} label="People tab" />} />
          <SRow icon={<BarChart3 size={19} />} title="Analytics tab" sub="Monthly charts and the calendar" right={<Switch on={s.features.analytics} onChange={(v) => set({ features: { ...s.features, analytics: v } })} label="Analytics tab" />} />
          <SRow icon={<Receipt size={19} />} title="Bills tab" sub="Due dates by person and status" right={<Switch on={s.features.bills} onChange={(v) => set({ features: { ...s.features, bills: v } })} label="Bills tab" />} />
          <SRow icon={<Sparkles size={19} />} title="Name = spent for them" sub="Type a person’s name in a spend and it is tagged to them" right={<Switch on={s.autoTag} onChange={(v) => set({ autoTag: v })} label="Tag by name" />} />
          <SRow icon={<Landmark size={19} />} title="Savings accounts" sub="Show savings accounts on Home" right={<Switch on={s.features.savings} onChange={(v) => set({ features: { ...s.features, savings: v } })} label="Savings accounts" />} />
        </Group>

        <Group title="Your data">
          <SRow icon={<Download size={19} />} title="Restore or import" sub="From a Fynero backup (plain or locked) or your sheet data" onClick={() => open({ type: 'import' })} />
          <SRow icon={<Upload size={19} />} title="Backup" sub="Save a copy of your data: pick what to include, locked with a password or plain" onClick={() => open({ type: 'backup' })} />
          <SRow icon={<Receipt size={19} />} title="Download transactions" sub="Open in Excel or Google Sheets" right={<button className="sr-btn" onClick={() => exportCSV({ accounts, tags, txns })}>CSV</button>} />
          <SRow icon={<Wand2 size={19} />} title="Tag past spends by name" sub="Shows what it would tag first. Nothing changes until you confirm" right={<button className="sr-btn" onClick={() => open({ type: 'tagNames' })}>Preview</button>} />
          <SRow icon={<Trash2 size={19} />} title="Delete all my data" sub="Needs a backup first. Cannot be undone" tone="bad" onClick={() => setWipeOpen(!wipeOpen)}>
            {wipeOpen && (
              <div className="sr-pad" style={{ display: 'grid', gap: 8 }}>
                {!wipeArmed ? (
                  <>
                    <span className="sr-note" style={{ border: 0, padding: 0 }}>Step 1 of 2: save a backup of your data. The Delete button unlocks after the download.</span>
                    <button className="btn primary" onClick={() => open({ type: 'backup', forWipe: true })}><Upload size={16} /> Download a backup first</button>
                  </>
                ) : (
                  <>
                    <span className="sr-note" style={{ border: 0, padding: 0 }}>Step 2 of 2: backup saved. Type DELETE to erase everything.</span>
                    <div className="row" style={{ gap: 8 }}>
                      <input className="input" placeholder="Type DELETE to confirm" value={wipeText} onChange={(e) => setWipeText(e.target.value)} />
                      <button className="btn danger" disabled={wipeText !== 'DELETE'} onClick={async () => { await wipeAll(); armWipe(false); setWipeText(''); setWipeOpen(false); toast('All data deleted'); }}>Delete</button>
                    </div>
                  </>
                )}
              </div>
            )}
          </SRow>
        </Group>

        {OFFLINE ? (
        <Group title="Reset">
          <SRow icon={<Wand2 size={19} />} title="Reset settings" sub="Back to defaults (your data stays)" right={<button className="sr-btn" onClick={() => set({ ...DEFAULT_SETTINGS, displayName: s.displayName, avatar: s.avatar })}>Reset</button>} />
        </Group>
        ) : (
        <Group title="Account">
          <SRow icon={<UserCog size={19} />} title={user?.email ?? (cloudConfigured ? 'Signed in' : 'Not connected')} sub={mode === 'cloud' ? 'Synced to your private Supabase database' : 'Test build: data stays in this browser'}
            right={mode === 'cloud' ? <button className="sr-btn bad" onClick={() => signOut()}><LogOut size={15} /> Sign out</button> : null} />
          <SRow icon={<Wand2 size={19} />} title="Reset settings" sub="Back to defaults (your data stays)" right={<button className="sr-btn" onClick={() => set({ ...DEFAULT_SETTINGS, displayName: s.displayName, avatar: s.avatar })}>Reset</button>} />
        </Group>
        )}

        <Group title="About">
          <SRow icon={<Sparkles size={19} />} title={`Fynero ${appVersion().v}`} sub="Built for personal use. Your cards, your data." />
          <SRow icon={<Clock size={19} />} title="Built" sub={appVersion().when || 'Development build'} />
          {appVersion().sha && <SRow icon={<Database size={19} />} title="Build id" sub={appVersion().sha} />}
          <SRow icon={<Smartphone size={19} />} title="Running as" sub={isStandalone() ? 'Installed app' : 'Browser tab'} />
          <SRow icon={<Cloud size={19} />} title="Data" sub={mode === 'cloud' ? 'Synced to your private Supabase database' : 'Stored on this device only'} />
          {NATIVE ? <SRow icon={<RefreshCw size={19} />} title="Updates" sub="Download the newest app file and install it over this one. Your data stays." right={<button className="sr-btn on" onClick={() => window.open('https://github.com/Devarajankp/fynero/releases', '_blank')}>Open</button>} /> : <>
          <SRow icon={<RefreshCw size={19} />} title={upd.available ? `New version ${upd.latest?.v ?? ''} is ready` : 'Updates'}
            sub={upd.available ? `Built ${upd.latest?.t ? new Date(upd.latest.t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''}. Tap Update to get it.` : upd.checkedAt ? `You have the latest. Checked ${new Date(upd.checkedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}.` : 'Check if a newer version is online'}
            right={upd.available
              ? <button className="sr-btn on upd-hot" onClick={() => { toast('Updating…'); void applyUpdate(); }}>Update</button>
              : <button className="sr-btn on" disabled={upd.checking} onClick={async () => { const r = await checkForUpdate(); if (r === 'new') toast('A new version is ready. Tap Update.', 'ok'); else if (r === 'same') toast('You have the latest version.', 'ok'); else toast('Could not check. Are you offline?', 'err'); }}>{upd.checking ? 'Checking…' : 'Check'}</button>} />
          <SRow icon={<Wand2 size={19} />} title="Page looks old?" sub="Fetches the newest files and reloads" right={<button className="sr-btn" onClick={async () => { toast('Checking for a newer version…'); const r = await getLatest(); if (r === 'latest') { toast('Reloading…', 'ok'); setTimeout(() => location.reload(), 700); } }}>Refresh app</button>} />
          </>}
        </Group>
      </div>
      </SectionCtx.Provider>
      {lookOpen && <CardLookScreen target={{ kind: 'default' }} onClose={() => setLookOpen(false)} />}
      {lookCard && <CardLookScreen key={lookCard} target={{ kind: 'account', id: lookCard }} onClose={() => setLookCard(null)} />}
    </div>
  );
}


/** Passkeys: sign in with your fingerprint / face / screen lock instead of typing a password. */
function PasskeyRows() {
  const toast = useStore((st) => st.toast);
  const [list, setList] = useState<{ id: string; friendly_name?: string; created_at: string; last_used_at?: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState<string | null>(null);
  const supported = typeof window !== 'undefined' && 'PublicKeyCredential' in window;

  const load = useCallback(async () => {
    if (!sb) return;
    try { const { data } = await sb.auth.passkey.list(); setList(data ?? []); if (data?.length) { try { localStorage.setItem('neocard.passkey', '1'); } catch { /* ignore */ } } } catch { setList(null); }
  }, []);
  useEffect(() => { if (supported) void load(); }, [supported, load]);
  if (!sb || !supported) return null;

  const add = async () => {
    setBusy(true);
    try {
      const { error } = await sb!.auth.registerPasskey();
      if (error) throw error;
      try { localStorage.setItem('neocard.passkey', '1'); } catch { /* ignore */ }
      toast('Passkey added. Next time tap “Sign in with passkey”.');
      await load();
    } catch (e) {
      const m = (e as Error)?.message ?? '';
      toast(/not\s*allowed|cancel|abort/i.test(m) ? 'Passkey setup was cancelled.' : /disabled|not enabled|not\s*found|404|passkey/i.test(m) ? 'Passkeys are not switched on in Supabase yet: Authentication → Passkeys (see the guide).' : m || 'Could not add the passkey', 'err');
    }
    setBusy(false);
  };
  const del = async (id: string) => {
    if (sure !== id) { setSure(id); setTimeout(() => setSure(null), 3500); return; }
    const { error } = await sb!.auth.passkey.delete({ passkeyId: id });
    toast(error ? error.message : 'Passkey removed', error ? 'err' : 'ok');
    setSure(null);
    await load();
  };

  return (
    <>
      <SRow icon={<Fingerprint size={19} />} title="Passkeys" sub={list?.length ? `${list.length} on your account · they sync with your Google / Apple account, so no need to add one again after a reinstall` : 'Sign in with fingerprint, face or screen lock'} right={<button className="sr-btn on" disabled={busy} onClick={add}><Plus size={14} /> Add</button>} />
      {(list ?? []).map((p) => (
        <SRow key={p.id} icon={<KeyRound size={19} />} title={p.friendly_name || 'Passkey'} sub={`Added ${p.created_at.slice(0, 10)}${p.last_used_at ? ` · used ${p.last_used_at.slice(0, 10)}` : ''}`}
          right={<button className={cx('sr-btn bad', sure === p.id && 'on')} onClick={() => del(p.id)} aria-label="Remove passkey"><Trash2 size={14} />{sure === p.id ? ' Sure?' : ''}</button>} />
      ))}
    </>
  );
}


/** Every phone / computer that is signed up for reminders, with a way to remove the ones you do not use any more. */
function PushDevices({ results, reloadKey }: { results: Record<string, DeviceResult>; reloadKey: number }) {
  const toast = useStore((st) => st.toast);
  const [list, setList] = useState<PushDevice[] | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try { setErr(''); setList(await listDevices()); setMe(await currentEndpoint()); }
    catch (e) { setList(null); setErr((e as Error).message || 'Could not read the list'); }
  }, []);
  useEffect(() => { void load(); }, [load, reloadKey]);

  const remove = async (ids: string[], key: string, done: string) => {
    if (sure !== key) { setSure(key); setTimeout(() => setSure((v) => (v === key ? null : v)), 3500); return; }
    setSure(null);
    try { await removeDevices(ids); toast(done); } catch (e) { toast('Could not remove: ' + (e as Error).message, 'err'); }
    await load();
  };

  if (err) return <div className="sr-pad sr-note">Could not read your devices: {err}</div>;
  if (!list) return null;
  const others = list.filter((d) => d.endpoint !== me);
  const stale = staleDevices(list, me);
  const when = (iso: string) => { try { return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); } catch { return iso.slice(0, 10); } };

  return (
    <>
      <SRow icon={<Bell size={19} />} title="Devices that get reminders" sub={list.length ? `${list.length} saved. Remove any you do not use.` : 'None yet. Tap Turn on above.'} />
      {list.map((d) => {
        const info = describeDevice(d.ua, d.endpoint);
        const Icon = info.kind === 'phone' ? Smartphone : info.kind === 'tablet' ? Tablet : Laptop;
        const r = results[d.id];
        const mine = d.endpoint === me;
        return (
          <SRow key={d.id} icon={<span className={cx('sr-dev', mine && 'me')}><Icon size={19} /></span>}
            title={<>{info.name}{mine && <i className="sr-me">This device</i>}</>}
            sub={<>{[info.detail, `added ${when(d.createdAt)}`].filter(Boolean).join(' · ')}{r && <em className={cx('sr-res', r.ok ? 'ok' : 'no')}>{r.ok ? '✓ Test delivered' : r.removed ? '✗ No longer valid (removed)' : `✗ Refused${r.status ? ` (${r.status})` : ''}. Remove it and turn notifications on again if it is yours.`}</em>}</>}
            right={!mine || list.length > 1 ? (
              <button className={cx('sr-btn bad', sure === d.id && 'on')} onClick={() => remove([d.id], d.id, mine ? 'This device will stop getting reminders' : 'Device removed')} aria-label={`Remove ${info.name}`}>
                {sure === d.id ? 'Sure?' : 'Remove'}
              </button>
            ) : null} />
        );
      })}
      {(stale.length > 0 || others.length > 1) && (
        <div className="sr-pad sr-wrap">
          {stale.length > 0 && <button className={cx('sr-btn', sure === 'stale' && 'bad on')} onClick={() => remove(stale.map((d) => d.id), 'stale', `Removed ${stale.length} old copies`)}>{sure === 'stale' ? 'Sure? ' : ''}Remove {stale.length} old duplicate{stale.length > 1 ? 's' : ''}</button>}
          {others.length > 1 && me && <button className={cx('sr-btn', sure === 'others' && 'bad on')} onClick={() => remove(others.map((d) => d.id), 'others', 'Removed all other devices')}>{sure === 'others' ? 'Sure? ' : ''}Keep only this device</button>}
        </div>
      )}
      {list.length > 0 && !me && <div className="sr-pad sr-note">This browser is not signed up yet, so none of these is “this device”. Tap Turn on above if you want reminders here.</div>}
    </>
  );
}
