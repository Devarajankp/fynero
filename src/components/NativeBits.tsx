import { useEffect, useState, useSyncExternalStore } from 'react';
import { Download, RefreshCw, Share, Smartphone } from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { useDerived } from '../data/derived';
import { canInstall, haptic, isIOS, isStandalone, onInstallChange, promptInstall } from '../lib/device';

const DISMISS_KEY = 'neocard.installDismissed';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Pull down from the top of any page (on a touch screen) to refresh — like a native app. */
export function PullToRefresh() {
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!matchMedia('(pointer: coarse)').matches) return;
    let y0 = 0, active = false, dist = 0;
    const start = (e: TouchEvent) => {
      const t = e.target as Element | null;
      if (window.scrollY > 0 || e.touches.length !== 1 || document.body.classList.contains('noscroll') || t?.closest('.sheet-wrap,.pin,.hscroll,.jump,.deck')) return;
      y0 = e.touches[0].clientY; active = true; dist = 0;
    };
    const move = (e: TouchEvent) => {
      if (!active) return;
      const d = e.touches[0].clientY - y0;
      if (d <= 0 || window.scrollY > 0) { active = false; setPull(0); return; }
      dist = Math.min(110, d * 0.5); setPull(dist);
    };
    const end = async () => {
      if (!active) return;
      active = false;
      if (dist >= 62) {
        haptic(14); setBusy(true); setPull(52);
        try { await useStore.getState().refresh(); } catch { /* ignore */ }
        await sleep(450);
        setBusy(false);
      }
      setPull(0);
    };
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
    return () => { window.removeEventListener('touchstart', start); window.removeEventListener('touchmove', move); window.removeEventListener('touchend', end); window.removeEventListener('touchcancel', end); };
  }, []);
  return (
    <div className="ptr" aria-hidden style={{ transform: `translate(-50%, ${pull - 46}px)`, opacity: Math.min(1, pull / 50), transition: pull === 0 || busy ? 'transform .28s var(--ease), opacity .28s' : 'none' }}>
      <RefreshCw size={18} className={busy ? 'spin' : ''} style={busy ? undefined : { transform: `rotate(${pull * 4}deg)` }} />
    </div>
  );
}

/**
 * Puts the number of unpaid bills (generated and not paid yet) on the app icon: installed app on Android, iPhone 16.4+, Windows, Mac.
 * It is set again whenever the app is hidden or closed so the number stays; the server updates it with every reminder it sends.
 */
export function BadgeSync() {
  const d = useDerived();
  const n = [...d.states.values()].filter((s) => s.billedDue > 0.005).length;
  useEffect(() => {
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    const apply = () => { try { if (n > 0) void nav.setAppBadge?.(n).catch(() => {}); else void nav.clearAppBadge?.().catch(() => {}); } catch { /* not supported */ } };
    apply();
    const onHide = () => { if (document.visibilityState === 'hidden') apply(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', apply);
    return () => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', apply); };
  }, [n]);
  return null;
}

/** "Install Fynero" nudge — only when the browser says it can, never inside the installed app, and easy to dismiss. */
export function InstallBanner() {
  const can = useSyncExternalStore(onInstallChange, canInstall);
  const [hide, setHide] = useState(() => { try { return Date.now() - Number(localStorage.getItem(DISMISS_KEY) || 0) < 14 * 86_400_000; } catch { return false; } });
  if (hide || isStandalone() || (!can && !isIOS())) return null;
  const dismiss = () => { try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* ignore */ } setHide(true); };
  return (
    <div className="banner" style={{ flexWrap: 'wrap' }}>
      <span style={{ display: 'grid', color: 'var(--accent)' }}><Smartphone size={18} /></span>
      <div className="grow" style={{ minWidth: 150 }}>
        <b>Install Fynero</b> <span className="muted">{can ? '— opens like a real app, works offline.' : '— tap Share, then “Add to Home Screen”.'}</span>
      </div>
      <div className="row" style={{ gap: 6, flex: 'none' }}>
        {can ? <button className="btn sm primary" onClick={async () => { if (await promptInstall()) haptic(12); }}><Download size={14} /> Install</button> : <span className="pill"><Share size={12} /> Share → Add</span>}
        <button className="btn sm ghost" onClick={dismiss} aria-label="Not now">Not now</button>
      </div>
    </div>
  );
}

/** Number keys jump between pages, ? shows the shortcuts. Desktop only (needs a keyboard). */
export function useShortcuts(onHelp: () => void) {
  useEffect(() => {
    const keys = ['home', 'cards', 'bills', 'credits', 'analytics', 'settings'] as const;
    const k = (e: KeyboardEvent) => {
      const st = useStore.getState(), ui = useUI.getState();
      const live = st.accounts.filter((a) => !a.archived);
      const ready = st.phase === 'ready' && !st.locked && !ui.sheet;
      const swap = () => {
        if (!st.settings.features.savings || !live.some((a) => a.kind === 'savings')) return;
        ui.setPop(null);
        ui.go('home');
        ui.setHomeKind(ui.tab === 'home' && ui.homeKind === 'savings' ? 'credit' : ui.tab === 'home' ? 'savings' : ui.homeKind);
      };
      // Ctrl+Tab and Ctrl+Shift+Tab. Only the installed app receives these; in a normal browser tab the browser keeps them.
      if (e.key === 'Tab' && e.ctrlKey && !e.altKey && !e.metaKey) { if (ready) { e.preventDefault(); swap(); } return; }
      const el = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!ready) return;
      if (e.key.toLowerCase() === 's') { swap(); return; }
      // "-" money out (spend / debit), "+" money in (payment on a card, credit on savings), for the card or account you are looking at
      if (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_') {
        const acc = live.find((a) => a.id === (ui.pop?.id ?? st.selectedId)) ?? live[0];
        if (!acc) return;
        e.preventDefault();
        const out = e.key === '-' || e.key === '_';
        ui.open({ type: 'add', accountId: acc.id, kind: out ? 'expense' : acc.kind === 'credit' ? 'payment' : 'income' });
        return;
      }
      const n = Number(e.key);
      if (n >= 1 && n <= keys.length) { useUI.getState().go(keys[n - 1]); return; }
      if (e.key === '?') onHelp();
      if (e.key.toLowerCase() === 'b') useUI.getState().open({ type: 'backup' });
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onHelp]);
}
