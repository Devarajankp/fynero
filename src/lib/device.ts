// small device helpers: haptics, PIN lock, install prompt, push
import { CONFIG, sb } from './supabase';
import { asset } from './edition';
import { NATIVE } from './native';

export function haptic(ms: number | number[] = 12) {
  try {
    const raw = localStorage.getItem('neocard.settings');
    if (raw && JSON.parse(raw).haptics === false) return;
    navigator.vibrate?.(ms);
  } catch { /* ignore */ }
}

// ---------- PIN (convenience lock, stored as a salted hash on this device only) ----------
const PIN_KEY = 'neocard.pin';
async function sha(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export const hasPin = () => !!localStorage.getItem(PIN_KEY);
export async function setPin(pin: string) {
  const salt = crypto.getRandomValues(new Uint8Array(8)).reduce((s, b) => s + b.toString(16).padStart(2, '0'), '');
  localStorage.setItem(PIN_KEY, `${salt}:${await sha(salt + pin)}`);
}
/** What the lock asks for: a 4-digit PIN, a password, or a pattern on a 3x3 grid. Kept on this device with the hash. */
export type LockKind = 'pin' | 'password' | 'pattern';
const KIND_KEY = 'neocard.lock.kind';
export const getLockKind = (): LockKind => { const k = localStorage.getItem(KIND_KEY); return k === 'password' || k === 'pattern' ? k : 'pin'; };
export async function setLock(kind: LockKind, secret: string) { await setPin(secret); localStorage.setItem(KIND_KEY, kind); }
export const lockNoun = (k: LockKind) => (k === 'pin' ? 'PIN' : k === 'password' ? 'password' : 'pattern');
export function clearPin() { localStorage.removeItem(PIN_KEY); localStorage.removeItem(KIND_KEY); }
export async function checkPin(pin: string): Promise<boolean> {
  const v = localStorage.getItem(PIN_KEY);
  if (!v) return true;
  const [salt, hash] = v.split(':');
  return (await sha(salt + pin)) === hash;
}

// ---------- install prompt ----------
interface BIPEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }
let deferred: BIPEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as BIPEvent; listeners.forEach((f) => f()); });
  window.addEventListener('appinstalled', () => { deferred = null; listeners.forEach((f) => f()); });
}
export const canInstall = () => !!deferred;
export const onInstallChange = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export async function promptInstall() {
  if (!deferred) return false;
  await deferred.prompt();
  const r = await deferred.userChoice;
  deferred = null;
  listeners.forEach((f) => f());
  return r.outcome === 'accepted';
}
export const isStandalone = () =>
  NATIVE ||
  window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

// ---------- push ----------
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function b64ToU8(b64: string) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function enablePush(): Promise<{ ok: boolean; message: string }> {
  if (!pushSupported()) return { ok: false, message: isIOS() ? 'On iPhone, first add Fynero to your Home Screen, then open it from there.' : 'This browser does not support notifications.' };
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, message: 'Notifications are blocked. Allow them in your browser or phone settings.' };
  const reg = await navigator.serviceWorker.ready;
  if (!CONFIG.vapid || !sb) return { ok: true, message: 'Reminders on while the app is open. Add the VAPID key to get alerts when it is closed.' };
  try {
    const key = b64ToU8(CONFIG.vapid);
    let sub = await reg.pushManager.getSubscription();
    // a subscription made with an older / different key can never receive anything: replace it
    if (sub) {
      const cur = sub.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
      if (!cur || cur.length !== key.length || cur.some((v, i) => v !== key[i])) {
        const old = sub.endpoint;
        await sub.unsubscribe(); sub = null;
        try { await sb.from('push_subscriptions').delete().eq('endpoint', old); } catch { /* ignore */ }
      }
    }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key as BufferSource });
    const j = sub.toJSON();
    const { error } = await sb.from('push_subscriptions').upsert(
      { endpoint: j.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth, ua: navigator.userAgent.slice(0, 180) },
      { onConflict: 'endpoint' }
    );
    if (error) throw error;
    return { ok: true, message: 'Push notifications are on for this device.' };
  } catch (e) {
    return { ok: false, message: 'Could not subscribe: ' + (e as Error).message };
  }
}

export async function disablePush() {
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      if (sb) await sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
      await sub.unsubscribe();
    }
  } catch { /* ignore */ }
}

export async function localNotify(title: string, body: string, tag: string, url = asset('#/bills')) {
  try {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification(title, { body, tag, icon: asset('icons/icon-192.png'), badge: asset('icons/badge-96.png'), data: { url } });
  } catch { /* ignore */ }
}
