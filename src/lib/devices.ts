// The devices that receive your bill reminders (one row per browser / phone in the push_subscriptions table).
import { sb } from './supabase';

export interface PushDevice { id: string; endpoint: string; ua: string; createdAt: string }
export interface DeviceInfo { name: string; kind: 'phone' | 'tablet' | 'computer'; detail: string }

/** Turns a browser's user-agent text into words a person understands, e.g. "iPhone · Home Screen app". */
export function describeDevice(ua: string, endpoint = ''): DeviceInfo {
  const u = ua || '';
  const browser = /Edg\//.test(u) ? 'Edge' : /OPR\//.test(u) ? 'Opera' : /SamsungBrowser\//.test(u) ? 'Samsung Internet' : /Firefox\//.test(u) ? 'Firefox' : /(Chrome|CriOS)\//.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : 'Browser';
  const service = /apple\.com/.test(endpoint) ? 'Apple' : /notify\.windows\.com/.test(endpoint) ? 'Windows (Edge)' : /fcm\.googleapis|android\.googleapis/.test(endpoint) ? 'Google' : /mozilla/.test(endpoint) ? 'Mozilla' : '';
  const via = service ? `via ${service}` : '';
  const ios = /iPhone|iPad|iPod/.test(u);
  if (ios) {
    const v = /OS (\d+)[_.](\d+)/.exec(u);
    const tablet = /iPad/.test(u);
    return { name: `${tablet ? 'iPad' : 'iPhone'} · Home Screen app`, kind: tablet ? 'tablet' : 'phone', detail: [v ? `iOS ${v[1]}.${v[2]}` : 'iOS', via].filter(Boolean).join(' · ') };
  }
  if (/Android/.test(u)) {
    const v = /Android (\d+)/.exec(u);
    const m = /Android [\d.]+; ([^;)]+)/.exec(u)?.[1]?.trim();
    const model = m && m !== 'K' && !/^Build/.test(m) ? m : '';
    const tablet = !/Mobile/.test(u);
    return { name: `${model || (tablet ? 'Android tablet' : 'Android phone')} · ${browser}`, kind: tablet ? 'tablet' : 'phone', detail: [v ? `Android ${v[1]}` : 'Android', via].filter(Boolean).join(' · ') };
  }
  const os = /Windows/.test(u) ? 'Windows PC' : /Macintosh|Mac OS X/.test(u) ? 'Mac' : /CrOS/.test(u) ? 'Chromebook' : /Linux/.test(u) ? 'Linux computer' : 'Computer';
  return { name: `${os} · ${browser}`, kind: 'computer', detail: via };
}

export async function listDevices(): Promise<PushDevice[]> {
  // test builds can show a pretend list (never present in the live app, where VITE_LOCAL_TEST is not set)
  if (import.meta.env.VITE_LOCAL_TEST === '1') {
    try { const raw = localStorage.getItem('neocard.fakeDevices'); if (raw) return JSON.parse(raw) as PushDevice[]; } catch { /* ignore */ }
  }
  if (!sb) return [];
  const { data, error } = await sb.from('push_subscriptions').select('id, endpoint, ua, created_at').order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => ({ id: r.id as string, endpoint: r.endpoint as string, ua: (r.ua as string) ?? '', createdAt: r.created_at as string }));
}

export async function currentEndpoint(): Promise<string | null> {
  try {
    if (!('serviceWorker' in navigator)) return null;
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise<undefined>((r) => setTimeout(() => r(undefined), 2500))]);
    return (await reg?.pushManager.getSubscription())?.endpoint ?? null;
  } catch { return null; }
}

export async function removeDevices(ids: string[]): Promise<void> {
  if (!ids.length) return;
  if (import.meta.env.VITE_LOCAL_TEST === '1' && !sb) {
    try { const raw = localStorage.getItem('neocard.fakeDevices'); if (raw) localStorage.setItem('neocard.fakeDevices', JSON.stringify((JSON.parse(raw) as PushDevice[]).filter((d) => !ids.includes(d.id)))); } catch { /* ignore */ }
    return;
  }
  if (!sb) return;
  const { error } = await sb.from('push_subscriptions').delete().in('id', ids);
  if (error) throw error;
}

/**
 * Old copies to clean up: when the same kind of device was registered several times (reinstalling the app or clearing site data
 * makes a NEW entry each time), only the newest one still works. This device is never listed here.
 */
export function staleDevices(devices: PushDevice[], current: string | null): PushDevice[] {
  const key = (d: PushDevice) => { const i = describeDevice(d.ua, d.endpoint); return `${i.name}|${i.detail}`; };
  const me = devices.find((d) => d.endpoint === current);
  const seen = new Set<string>(me ? [key(me)] : []); // this device is known to work, so other copies of the same kind are old
  const out: PushDevice[] = [];
  for (const d of [...devices].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    if (d.endpoint === current) continue;
    const k = key(d);
    if (seen.has(k)) out.push(d); else seen.add(k);
  }
  return out;
}
