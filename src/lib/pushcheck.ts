// "Why don't I get notifications?" checks, one by one, so the answer is a sentence and not a guess.
import { CONFIG, sb } from './supabase';
import { enablePush, isIOS, isStandalone, pushSupported } from './device';

export interface Check { label: string; ok: boolean; detail: string }

const b64ToU8 = (b: string) => {
  const p = '='.repeat((4 - (b.length % 4)) % 4);
  const raw = atob((b + p).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
};

/** Calls the `notify` Edge Function in test mode and turns whatever comes back into a readable sentence. */
export interface DeviceResult { id: string; ok: boolean; status?: number; removed?: boolean }
export async function callNotifyTest(): Promise<{ ok: boolean; message: string; results?: DeviceResult[] }> {
  if (!sb) return { ok: false, message: 'Supabase is not connected.' };
  const { data, error } = await sb.functions.invoke('notify', { body: { test: true } });
  if (error) {
    let msg = error.message || 'The function did not answer.';
    try {
      const res = (error as unknown as { context?: Response }).context;
      if (res && typeof res.json === 'function') { const j = await res.json(); msg = j.error || j.message || j.note || msg; }
    } catch { /* keep the generic message */ }
    if (/not found|404/i.test(msg)) msg = 'The notify function is not deployed in your Supabase project (Edge Functions).';
    else if (/Failed to send|fetch/i.test(msg)) msg = 'Could not reach the notify function. Deploy it (with "Verify JWT" off) and try again.';
    return { ok: false, message: msg };
  }
  const d = data as { sent?: number; note?: string; error?: string; results?: DeviceResult[] } | null;
  if (d?.error) return { ok: false, message: d.note || d.error };
  return { ok: !!d?.sent, message: d?.note ?? `Sent to ${d?.sent ?? 0} device(s)`, results: d?.results };
}

export async function diagnosePush(): Promise<Check[]> {
  const out: Check[] = [];
  const add = (label: string, ok: boolean, detail: string) => out.push({ label, ok, detail });

  const supported = pushSupported();
  add('This browser can receive push', supported, supported ? 'Yes' : isIOS() && !isStandalone() ? 'On iPhone, open Fynero from the Home Screen icon first.' : 'This browser does not support push notifications.');
  if (!supported) return out;

  const perm = typeof Notification !== 'undefined' ? Notification.permission : 'denied';
  add('Notifications allowed', perm === 'granted', perm === 'granted' ? 'Allowed' : perm === 'denied' ? 'Blocked. Allow them in the browser or phone settings for this site.' : 'Not asked yet. Tap Turn on.');

  let reg: ServiceWorkerRegistration | undefined;
  try { reg = await Promise.race([navigator.serviceWorker.ready, new Promise<undefined>((r) => setTimeout(() => r(undefined), 4000))]); } catch { /* none */ }
  add('App worker running', !!reg?.active, reg?.active ? 'Running' : 'The background worker is not active yet. Reload the app once.');

  const v = CONFIG.vapid || '';
  const vOk = v.length >= 80 && v.length <= 90;
  add('Push key in config.js', vOk, !v ? 'public/config.js has no vapidPublicKey.' : vOk ? 'Found' : 'The key looks the wrong length. It should be the PUBLIC key (about 87 characters).');
  if (!vOk || !reg || !sb) return out;

  const sub = await reg.pushManager.getSubscription();
  const keyOk = !!sub && sameKey(sub.options.applicationServerKey, b64ToU8(v));
  add('This device is subscribed', !!sub && keyOk, !sub ? 'Not subscribed yet. Tap Turn on.' : keyOk ? 'Yes' : 'Subscribed with an older key. Turn notifications off and on again.');

  if (sub) {
    const { data, error } = await sb.from('push_subscriptions').select('endpoint').eq('endpoint', sub.endpoint);
    add('Saved in your database', !error && !!data?.length, error ? `Could not read it: ${error.message}` : data?.length ? 'Yes' : 'This device is not saved. Turn notifications off and on again.');
  }

  const r = await callNotifyTest();
  add('Server can send to it', r.ok, r.message);
  return out;
}

/** Make sure this device is registered with the current key, then ask the server for a test push. */
export async function sendTestPush(): Promise<{ ok: boolean; message: string; results?: DeviceResult[] }> {
  const reg = await enablePush();
  if (!reg.ok) return reg;
  if (!CONFIG.vapid || !sb) return { ok: true, message: 'Local reminders only (no push key in config.js).' };
  return callNotifyTest();
}
