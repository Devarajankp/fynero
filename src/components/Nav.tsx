import { useUpdate } from '../lib/update';
import { Bell, BarChart3, ChevronLeft, ChevronRight, CreditCard, Landmark, CalendarDays, Home, Moon, Plus, Receipt, Settings as Cog, Sun, Users, WifiOff, RefreshCw, Keyboard } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../data/store';
import { useUI, type Tab } from '../data/ui';
import { buildAlerts } from '../lib/alerts';
import { haptic } from '../lib/device';
import { ProfileAvatar } from './ProfileAvatar';
import { useDerived } from '../data/derived';
import { phaseInfo, phaseOf, type Phase } from '../lib/billstate';
import { useHomeKind } from '../data/homeKind';
import { cx, Seg, vars } from './ui';
import { useDesktopShell } from '../lib/useShell';
import { asset, OFFLINE } from '../lib/edition';

interface TabDef { id: Tab; label: string; icon: typeof Home }
const ALL: TabDef[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'cards', label: 'Cards', icon: CreditCard },
  { id: 'bills', label: 'Bills', icon: Receipt },
  { id: 'credits', label: 'People', icon: Users },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Cog }
];

export function useTabs(): TabDef[] {
  const f = useStore((s) => s.settings.features);
  return ALL.filter((t) => (t.id === 'credits' ? f.people : t.id === 'analytics' ? f.analytics : t.id === 'bills' ? f.bills : true));
}

function TabButton({ t, on, go, dot }: { t: TabDef; on: boolean; go: (t: Tab) => void; dot?: string }) {
  const Icon = t.icon;
  return (
    <button className={cx('dock-i', on && 'on')} onClick={() => { haptic(8); go(t.id); }} aria-current={on ? 'page' : undefined} aria-label={t.label}>
      {on && <motion.span layoutId="dock-lens" className="dock-lens" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
      <Icon strokeWidth={on ? 2.3 : 1.9} />
      {on && <span className="dock-l">{t.label}</span>}
      {dot && <i className="dock-dot" style={vars({ '--c': dot })} aria-label="Bill needs attention" />}
    </button>
  );
}

/** Colour of the hottest bill that is overdue or due within 3 days (shown as a dot on the Bills tab), if any. */
function useUrgentColor(): string | undefined {
  const d = useDerived();
  return useMemo(() => {
    let best: Phase | null = null;
    for (const s of d.states.values()) {
      const p = phaseOf(s);
      if (['overdue', 'today', 'd1', 'd3'].includes(p) && (!best || phaseInfo(p).rank < phaseInfo(best).rank)) best = p;
    }
    return best ? phaseInfo(best).color : undefined;
  }, [d.states]);
}

/** Slides the bottom bar away while you scroll down and brings it back when you scroll up (or tap the little tab on the left edge). */
function useAutoHide(enabled: boolean, tab: Tab, startHidden = false) {
  const [hidden, setHidden] = useState(startHidden);
  useEffect(() => { setHidden(startHidden); }, [tab, enabled, startHidden]);
  useEffect(() => {
    if (!enabled) return;
    let last = window.scrollY, busy = false;
    const on = () => {
      if (busy) return;
      busy = true;
      requestAnimationFrame(() => {
        const y = window.scrollY, dy = y - last;
        if (y < 60) setHidden(false);
        else if (Math.abs(dy) > 10) { setHidden(dy > 0); last = y; }
        busy = false;
      });
    };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [enabled]);
  return [hidden, setHidden] as const;
}

/** Phone bottom bar: a floating pill (the open page shows its name), a round "+" and a small tab on the left edge to tuck the pill away. */
export function Dock() {
  const tab = useUI((s) => s.tab);
  const go = useUI((s) => s.go);
  const open = useUI((s) => s.open);
  const sheet = useUI((s) => s.sheet);
  const { navHide, navMode, navHandle, navFab } = useStore((s) => s.settings);
  const tabs = useTabs().filter((t) => t.id !== 'settings');
  const adding = sheet?.type === 'add';
  const urgent = useUrgentColor();
  // 'shown': always there. 'slide': tucks away with the left-edge tab (and while scrolling, if that is on). 'hidden': starts tucked away.
  const [hidden, setHidden] = useAutoHide(navHide && navMode === 'slide', tab, navMode === 'hidden');
  const handle = navMode === 'hidden' || (navMode === 'slide' && navHandle);
  return (
    <nav className={cx('dock', hidden && 'away', !navFab && 'no-fab')} aria-label="Main">
      {handle && (
        <button className="dock-handle" aria-label={hidden ? 'Show the menu bar' : 'Hide the menu bar'} aria-expanded={!hidden} onClick={() => { haptic(8); setHidden((h) => !h); }}>
          {hidden ? <ChevronRight size={14} strokeWidth={2.6} /> : <ChevronLeft size={14} strokeWidth={2.6} />}
        </button>
      )}
      <div className="dock-pill">
        {tabs.map((t) => <TabButton key={t.id} t={t} on={tab === t.id} go={go} dot={t.id === 'bills' ? urgent : undefined} />)}
      </div>
      {navFab && <button className={cx('fab', adding && 'open')} aria-label={adding ? 'Close add transaction' : 'Add transaction'} aria-expanded={adding}
        onClick={() => { haptic(14); adding ? useUI.getState().close() : open({ type: 'add' }); }}>
        <Plus size={24} strokeWidth={2.4} />
      </button>}
    </nav>
  );
}

export function Rail() {
  const tab = useUI((s) => s.tab);
  const go = useUI((s) => s.go);
  const open = useUI((s) => s.open);
  const tabs = useTabs();
  const upd = useUpdate((u) => u.available);
  // Up / Down arrow keys walk through the pages (computer layout only). Left alone while typing, in lists / tabs, or with a pop-up open.
  const desk = useDesktopShell();
  useEffect(() => {
    if (!desk) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const ui = useUI.getState(), st = useStore.getState();
      if (ui.sheet || st.locked || st.phase !== 'ready' || document.querySelector('[role="dialog"]')) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.closest('[role="tablist"], [role="slider"], [role="radiogroup"], [role="listbox"], [role="menu"]'))) return;
      const ids = tabs.map((t) => t.id);
      const at = ids.indexOf(ui.tab);
      const to = Math.max(0, Math.min(ids.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)));
      e.preventDefault();
      if (to !== at) { haptic(6); ui.go(ids[to]); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [desk, tabs]);
  return (
    <aside className="rail" aria-label="Main">
      <div className="rail-brand"><img src={asset('icons/icon-192.png')} alt="Fynero" /></div>
      <button className="rail-add" aria-label="Add transaction" title="Add transaction (N)" onClick={() => open({ type: 'add' })}><Plus size={22} strokeWidth={2.5} /></button>
      {tabs.map((t) => {
        const on = tab === t.id;
        const Icon = t.icon;
        return (
          <button key={t.id} className={cx('rail-i', on && 'on')} onClick={() => go(t.id)} aria-current={on ? 'page' : undefined}>
            {on && <motion.span layoutId="rail-lens" className="dock-lens" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
            <Icon strokeWidth={on ? 2.3 : 1.9} /><span>{t.label}</span>
            {t.id === 'settings' && upd && <i className="upd-dot rail" aria-label="Update available" />}
          </button>
        );
      })}
      <div className="grow" />
      <button className="rail-help" onClick={() => open({ type: 'shortcuts' })} title="Keyboard shortcuts (?)"><Keyboard size={19} /><span>Keys</span></button>
    </aside>
  );
}

export function TopBar() {
  const settings = useStore((s) => s.settings);
  const update = useStore((s) => s.updateSettings);
  const { accounts, txns, tags, settlements, statements, today, online, syncing } = useStore();
  const dark = settings.theme === 'dark' || (settings.theme === 'auto' && typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches);
  const go = useUI((s) => s.go);
  const open = useUI((s) => s.open);
  const tab = useUI((s) => s.tab);
  const hk = useHomeKind();
  const alerts = useMemo(() => buildAlerts(accounts, txns, tags, settlements, settings, today, statements), [accounts, txns, tags, settlements, settings, today, statements]);
  const hr = new Date().getHours();
  const greet = hr < 5 ? 'Late night' : hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const urgent = alerts.filter((a) => a.level === 'bad' || a.level === 'serious').length;
  const name = settings.displayName || 'Welcome';
  const updAvail = useUpdate((u) => u.available);
  return (
    <div className="topbar">
      {!online && !OFFLINE && <div className="banner" style={{ marginBottom: 10 }}><WifiOff size={16} /> You are offline. Showing your last saved data.</div>}
      <header className="row between" style={{ gap: 8 }}>
        <button className="row grow" onClick={() => go('settings')} aria-label="Open settings" style={{ textAlign: 'left', gap: 11 }}>
          <span className="upd-wrap"><ProfileAvatar size="sm" />{updAvail && <i className="upd-dot corner" aria-label="Update available" />}</span>
          <div className="grow">
            <div className="hello">{greet}</div>
            <div className="who ell">{name}</div>
          </div>
        </button>
        {tab === 'home' && hk.enabled && (hk.credit > 0 || hk.savings > 0) && (
          <div className="kind-top">
            <Seg className="kt-seg" value={hk.kind} onChange={hk.set} options={[
              { v: 'credit', label: <><CreditCard size={15} /> Credit cards <span className="tiny muted">{hk.credit}</span></> },
              { v: 'savings', label: <><Landmark size={15} /> Savings <span className="tiny muted">{hk.savings}</span></> }
            ]} />
          </div>
        )}
        <div className="row" style={{ gap: 8 }}>
          {syncing && <RefreshCw size={15} className="spin muted" aria-label="Syncing" />}
          <button className="iconbtn" aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => update({ theme: dark ? 'light' : 'dark' })}>
            {dark ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <button className="iconbtn" aria-label="Open calendar" title="Calendar" onClick={() => open({ type: 'calendar' })}>
            <CalendarDays size={17} />
          </button>
          <button className="iconbtn bell" aria-label={`Alerts (${alerts.length})`} onClick={() => open({ type: 'alerts' })}>
            <Bell size={17} />{alerts.length > 0 && <b style={{ background: urgent ? 'var(--bad)' : 'var(--warn)' }}>{alerts.length}</b>}
          </button>
        </div>
      </header>
    </div>
  );
}
