import { create } from 'zustand';
import { asset } from './edition';

/** Keeps an installed or long-open Fynero on the newest version, and lets the person ask for it. */
export const appVersion = () => {
  const b = typeof __BUILD__ !== 'undefined' ? __BUILD__ : { v: 'dev', t: '', sha: '' };
  const when = b.t ? new Date(b.t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  return { v: b.v, when, sha: b.sha };
};

/** Ask the browser for a newer version. The page reloads by itself when one arrives (see main.tsx). */
export async function getLatest(): Promise<'updating' | 'latest'> {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.update();
      if (reg.installing || reg.waiting) return 'updating';
    }
  } catch { /* offline: just reload below */ }
  return 'latest';
}

export function watchForUpdates(reg: ServiceWorkerRegistration) {
  const check = () => { reg.update().catch(() => undefined); void checkForUpdate(); };
  void checkForUpdate();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  window.addEventListener('online', check);
  setInterval(check, 30 * 60 * 1000);
}

/** Is a newer build on the server than the one running here? Drives the dot on Settings and the About screen. */
export const useUpdate = create<{ available: boolean; checking: boolean; checkedAt: number | null; latest: { v: string; t: string; sha: string } | null }>(() => ({
  available: false, checking: false, checkedAt: null, latest: null
}));

/** Reads /version.json (written at every build, never cached) and compares it with the build running now. */
export async function checkForUpdate(): Promise<'new' | 'same' | 'offline'> {
  useUpdate.setState({ checking: true });
  try {
    const r = await fetch(`${asset('version.json')}?_=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('no version file');
    const j = (await r.json()) as { v: string; t: string; sha: string };
    const cur = typeof __BUILD__ !== 'undefined' ? __BUILD__ : null;
    const isNew = !!cur && cur.v !== 'dev' && !!j.t && j.t !== cur.t;
    useUpdate.setState({ available: isNew, checking: false, checkedAt: Date.now(), latest: j });
    return isNew ? 'new' : 'same';
  } catch {
    useUpdate.setState({ checking: false });
    return 'offline';
  }
}

/** Install the newer build: fetch the new service worker (it takes over and the page reloads by itself), with a plain reload as the fallback. */
export async function applyUpdate() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) { await reg.update(); if (reg.installing || reg.waiting) { setTimeout(() => location.reload(), 4000); return; } }
  } catch { /* fall through to reload */ }
  location.reload();
}
