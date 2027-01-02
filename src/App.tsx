import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useStore } from './data/store';
import { useUI } from './data/ui';
import { Ambient } from './components/Ambient';
import { Dock, Rail, TopBar } from './components/Nav';
import { Toasts } from './components/ui';
import { AddSheet } from './components/AddSheet';
import { CardForm } from './components/CardForm';
import { PersonForm, PersonSheet, WhatsAppSheet } from './components/PersonSheets';
import { ReceiveSheet } from './components/ReceiveSheet';
import { StatementSheet } from './components/StatementSheet';
import { SavingsStatementPage } from './components/SavingsStatements';
import { TxnDetailSheet } from './components/TxnDetailSheet';
import { PaySheet } from './components/PaySheet';
import { StmtEditSheet } from './components/StmtEditSheet';
import { StatementsListSheet } from './components/StatementsListSheet';
import { BackupSheet, ImportSheet } from './components/DataSheets';
import { TagNamesSheet } from './components/TagNamesSheet';
import { LockScreen, PinSheet } from './components/Security';
import { AlertsSheet } from './components/AlertsSheet';
import { CalendarSheet } from './components/CalendarSheet';
import { ShortcutsSheet } from './components/ShortcutsSheet';
import { BadgeSync, PullToRefresh, useShortcuts } from './components/NativeBits';
import { Home } from './pages/Home';
import { Cards } from './pages/Cards';
import { Bills } from './pages/Bills';
import { Credits } from './pages/Credits';
import { Analytics } from './pages/Analytics';
import { Settings } from './pages/Settings';
import { Login } from './pages/Login';
import { buildAlerts } from './lib/alerts';
import { CONFIG } from './lib/supabase';
import { enablePush, localNotify } from './lib/device';
import { accentOf } from './lib/cardLooks';
import { applyArc, arcVars } from './lib/arcTheme';
import { asset, OFFLINE } from './lib/edition';
import { BACKUP_AT } from './lib/io';

function SheetHost() {
  const sheet = useUI((s) => s.sheet);
  let el: React.ReactNode = null;
  if (sheet) {
    switch (sheet.type) {
      case 'add': el = <AddSheet accountId={sheet.accountId} kind={sheet.kind} tagId={sheet.tagId} />; break;
      case 'pay': el = <PaySheet accountId={sheet.accountId} />; break;
      case 'payBill': el = <PaySheet accountId={sheet.accountId} cycle={sheet.cycle} />; break;
      case 'statements': el = <StatementsListSheet accountId={sheet.accountId} />; break;
      case 'stmtEdit': el = <StmtEditSheet accountId={sheet.accountId} cycle={sheet.cycle} />; break;
      case 'import': el = <ImportSheet />; break;
      case 'backup': el = <BackupSheet />; break;
      case 'tagNames': el = <TagNamesSheet />; break;
      case 'txn': el = <TxnDetailSheet id={sheet.id} />; break;
      case 'txnEdit': el = <AddSheet editId={sheet.id} />; break;
      case 'card': el = <CardForm id={sheet.id} kind={sheet.kind} />; break;
      case 'person': el = <PersonSheet id={sheet.id} />; break;
      case 'whatsapp': el = <WhatsAppSheet tagId={sheet.tagId} view={sheet.view} />; break;
      case 'personForm': el = <PersonForm id={sheet.id} />; break;
      case 'settle': el = <ReceiveSheet tagId={sheet.tagId} accountId={sheet.accountId} txnIds={sheet.txnIds} />; break;
      case 'statement': el = <StatementSheet accountId={sheet.accountId} stmtDate={sheet.stmtDate} cycle={sheet.cycle} />; break;
      case 'savStatement': el = <SavingsStatementPage accountId={sheet.accountId} />; break;
      case 'pin': el = <PinSheet />; break;
      case 'alerts': el = <AlertsSheet />; break;
      case 'calendar': el = <CalendarSheet />; break;
      case 'shortcuts': el = <ShortcutsSheet />; break;
    }
  }
  return <AnimatePresence>{sheet && <div key={JSON.stringify(sheet)}>{el}</div>}</AnimatePresence>;
}

const PAGES = { home: Home, cards: Cards, bills: Bills, credits: Credits, analytics: Analytics, settings: Settings } as const;

export default function App() {
  const phase = useStore((s) => s.phase);
  const settings = useStore((s) => s.settings);
  const locked = useStore((s) => s.locked);
  const tab = useUI((s) => s.tab);
  const dir = useUI((s) => s.dir);
  const hiddenAt = useRef<number | null>(null);
  // With "Colour follows card look" on, every page (Settings included) wears the colour of the card selected on Home; otherwise the app's own accent
  const arcHex = useStore((s) => {
    const a = s.settings.arcColor ? s.accounts.find((x) => x.id === s.selectedId) ?? s.accounts.find((x) => x.kind === 'credit' && !x.archived) : undefined;
    return a ? accentOf(a, s.settings) : s.settings.accentOff;
  });

  useEffect(() => { void useStore.getState().boot(); }, []);
  useShortcuts(() => useUI.getState().open({ type: 'shortcuts' }));

  // theme, motion, effects
  useEffect(() => {
    const apply = () => {
      const dark = settings.theme === 'auto' ? matchMedia('(prefers-color-scheme: dark)').matches : settings.theme === 'dark';
      const r = document.documentElement;
      r.dataset.theme = dark ? 'dark' : 'light';
      r.dataset.density = settings.density;
      r.classList.toggle('reduce', settings.reduceMotion);
    };
    apply();
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [settings.theme, settings.reduceMotion, settings.density]);

  // Arc look: the header band, buttons and accents take the colour of the card you are looking at
  useEffect(() => {
    applyArc(arcHex);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', arcVars(arcHex)['--b2']);
  }, [arcHex]);

  // online/offline, midnight roll-over, refresh when coming back
  useEffect(() => {
    const on = () => { useStore.setState({ online: true }); void useStore.getState().refresh(); };
    const off = () => useStore.setState({ online: false });
    window.addEventListener('online', on); window.addEventListener('offline', off);
    const t = setInterval(() => useStore.getState().tick(), 60_000);
    const vis = () => {
      const st = useStore.getState();
      if (document.hidden) { hiddenAt.current = Date.now(); return; }
      st.tick();
      if (st.phase === 'ready' && st.mode === 'cloud' && hiddenAt.current && Date.now() - hiddenAt.current > 60_000) void st.refresh();
      const lock = st.settings.lock;
      if (lock.enabled && localStorage.getItem('neocard.pin') && hiddenAt.current && Date.now() - hiddenAt.current >= lock.minutes * 60_000) st.setLocked(true);
      hiddenAt.current = null;
    };
    document.addEventListener('visibilitychange', vis);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, []);

  // keyboard: N = add transaction
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === 'n' && useStore.getState().phase === 'ready' && !useUI.getState().sheet) { e.preventDefault(); useUI.getState().open({ type: 'add' }); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  // PWA shortcut /?add=1
  useEffect(() => {
    if (phase !== 'ready') return;
    const u = new URL(location.href);
    if (u.searchParams.get('add')) { useUI.getState().open({ type: 'add' }); history.replaceState(null, '', location.pathname + location.hash); }
  }, [phase]);

  // quietly re-register this device for push on every start (keeps the server's list of devices correct)
  useEffect(() => {
    if (phase !== 'ready' || !CONFIG.vapid || typeof Notification === 'undefined') return;
    const st = useStore.getState();
    if (st.mode !== 'cloud' || !st.settings.notify.enabled || Notification.permission !== 'granted') return;
    void enablePush();
  }, [phase]);

  // gentle in-app reminders when server push is not configured
  useEffect(() => {
    if (phase !== 'ready' || CONFIG.vapid || typeof Notification === 'undefined') return;
    const run = () => {
      const st = useStore.getState();
      if (!st.settings.notify.enabled || Notification.permission !== 'granted') return;
      let seen: Record<string, string> = {};
      try { seen = JSON.parse(localStorage.getItem('neocard.notified') ?? '{}'); } catch { /* ignore */ }
      for (const a of buildAlerts(st.accounts, st.txns, st.tags, st.settlements, st.settings, st.today, st.statements)) {
        if (a.level === 'good' || seen[a.id] === st.today) continue;
        seen[a.id] = st.today;
        void localNotify(a.title, a.body, a.id, a.tab ? asset(`#/${a.tab}`) : asset(''));
      }
      localStorage.setItem('neocard.notified', JSON.stringify(seen));
    };
    const t = setTimeout(run, 2500);
    const i = setInterval(run, 30 * 60_000);
    return () => { clearTimeout(t); clearInterval(i); };
  }, [phase]);

  // offline edition: the data lives only on this device, so keep the browser from clearing it and nudge for backups
  useEffect(() => {
    if (phase !== 'ready' || !OFFLINE) return;
    void navigator.storage?.persist?.();
    const t = setTimeout(() => {
      const st = useStore.getState();
      if (st.txns.length < 5) return;
      let last = 0;
      try { last = Number(localStorage.getItem(BACKUP_AT)) || 0; } catch { /* ignore */ }
      if (Date.now() - last < 14 * 86_400_000) return;
      st.toast('Your data is only on this device. Time for a backup.', 'info', { label: 'Back up', run: () => useUI.getState().open({ type: 'backup' }) });
    }, 4000);
    return () => clearTimeout(t);
  }, [phase]);

  if (phase === 'boot') {
    return <><div className="app"><div className="stage"><div className="skeleton" style={{ height: 48, marginBottom: 16 }} /><div className="skeleton" style={{ height: 210 }} /></div></div></>;
  }
  if (phase === 'login') return <><Login /><Toasts /></>;

  const Page = PAGES[tab] ?? Home;
  return (
    <>
      <div className="app">
        <div className="sbar" aria-hidden="true" />
        <Ambient />
        <Rail />
        <main className="stage">
          <TopBar />
          <AnimatePresence mode="wait" initial={false} custom={dir}>
            <motion.div key={tab} custom={dir}
              variants={settings.reduceMotion
                ? { enter: { opacity: 1 }, center: { opacity: 1 }, exit: { opacity: 1 } } // reduce motion: swap pages instantly, never fade through blank
                : { enter: (d: number) => ({ opacity: 0, x: d * 28, scale: 0.99 }), center: { opacity: 1, x: 0, scale: 1 }, exit: (d: number) => ({ opacity: 0, x: -d * 28, scale: 0.99 }) }}
              className="stage-body" initial="enter" animate="center" exit="exit" transition={{ duration: settings.reduceMotion ? 0 : 0.28, ease: [0.2, 0.8, 0.2, 1] }}>
              <Page />
            </motion.div>
          </AnimatePresence>
        </main>
        <Dock />
      </div>
      <SheetHost />
      <PullToRefresh />
      <BadgeSync />
      <Toasts />
      <AnimatePresence>{locked && <LockScreen key="lock" />}</AnimatePresence>
    </>
  );
}
