/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { StaleWhileRevalidate } from 'workbox-strategies';
import { isUrgentReminder } from './lib/pushTag';
import { asset } from './lib/edition';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<string | { url: string; revision: string | null }> };

self.skipWaiting();
// keep a copy of config.js from the very first install, so the first offline start still finds your Supabase settings
self.addEventListener('install', (e) => e.waitUntil(caches.open('neocard-config').then((c) => c.add(asset('config.js'))).catch(() => undefined)));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// single-page app: every navigation gets index.html (works offline)
registerRoute(new NavigationRoute(createHandlerBoundToURL(asset('index.html'))));
// config.js holds your Supabase URL/key: start from the saved copy at once (a slow network no longer holds the app back) and refresh it for next time
registerRoute(({ url }) => url.pathname === asset('config.js'), new StaleWhileRevalidate({ cacheName: 'neocard-config' }));

// ---- push notifications ----
interface PushPayload { title?: string; body?: string; url?: string; tag?: string; /** bills still to pay: shown as the number on the app icon */ count?: number }
type BadgeNav = { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };

self.addEventListener('push', (event) => {
  let d: PushPayload = {};
  try { d = event.data?.json() ?? {}; } catch { d = { body: event.data?.text() }; }
  // the number on the app icon works even when the app is closed (phones; Windows / Mac for apps installed from Chrome or Edge)
  const badge = async () => {
    try {
      const nav = self.navigator as unknown as BadgeNav;
      const n = Number(d.count);
      if (!Number.isFinite(n) || d.count == null) return;
      if (n > 0) await nav.setAppBadge?.(n); else await nav.clearAppBadge?.();
    } catch { /* not supported here */ }
  };
  event.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'Fynero', {
      body: d.body, tag: d.tag, icon: asset('icons/icon-192.png'), badge: asset('icons/badge-96.png'), data: { url: d.url || asset('') },
      // due soon / overdue: stay on screen (Windows) until you dismiss it, so it is still there when you sit down at the PC
      requireInteraction: isUrgentReminder(d.tag)
    } as NotificationOptions),
    badge()
  ]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url: string = event.notification.data?.url || asset('');
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if ('focus' in c) { await c.focus(); if ('navigate' in c) try { await (c as WindowClient).navigate(url); } catch { /* ignore */ } return; }
    }
    await self.clients.openWindow(url);
  })());
});
