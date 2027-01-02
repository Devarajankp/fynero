import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import type { Plugin } from 'vite';
import pkg from './package.json';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
/** VITE_OFFLINE=1: no account, no server. FYNERO_BASE: sub-folder the app is served from, e.g. /fynero/ */
const offline = env.VITE_OFFLINE === '1';
const base = env.FYNERO_BASE || '/';

/** The offline build forbids the page from contacting any other site, so data cannot leave the device through it. */
const offlinePolicy = (): Plugin => ({
  name: 'fynero-offline-policy',
  transformIndexHtml: {
    order: 'post',
    async handler(html) {
      if (!offline) return html;
      const page = html.replace(/<script defer src="[^"]*config\.js"><\/script>/, '');
      const { createHash } = await import('node:crypto');
      const hashes = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
      const csp = `default-src 'self'; script-src 'self' ${hashes.join(' ')}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'`;
      return page.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`);
    }
  }
});

/** The Fynero release number lives in package.json (and .fynero-version, kept equal by tests). */
const releaseVersion: string = pkg.version;

const build = { v: releaseVersion, t: new Date().toISOString(), sha: ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7) };

/** Writes version.json next to the app so a running copy can tell that a newer build is online. */
const versionFile = (): Plugin => ({
  name: 'neocard-version-file',
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(build) }); }
});

export default defineConfig({
  base,
  define: { __BUILD__: JSON.stringify(build) },
  plugins: [
    react(),
    versionFile(),
    offlinePolicy(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false,
      registerType: 'autoUpdate',
      manifest: {
        id: base,
        name: 'Fynero — Credit Card Vault',
        short_name: 'Fynero',
        description: 'Track credit card bills, due dates, savings and money you spend for others.',
        theme_color: '#1D2FB4',
        background_color: '#EEF1F8',
        display: 'standalone',
        display_override: ['window-controls-overlay', 'standalone', 'minimal-ui'],
        orientation: 'any',
        launch_handler: { client_mode: 'focus-existing' },
        prefer_related_applications: false,
        dir: 'ltr',
        lang: 'en-IN',
        start_url: base,
        scope: base,
        categories: ['finance', 'productivity'],
        icons: [
          { src: base + 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: base + 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: base + 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ],
        shortcuts: [
          { name: 'Add transaction', short_name: 'Add', url: base + '?add=1', icons: [{ src: base + 'icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Upcoming bills', short_name: 'Bills', url: base + '#/bills', icons: [{ src: base + 'icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Cards & dues', short_name: 'Home', url: base + '#/home', icons: [{ src: base + 'icons/icon-192.png', sizes: '192x192' }] }
        ]
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest,ico}'],
        globIgnores: ['config.js', 'version.json', 'screenshots/**'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024
      }
    })
  ],
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  test: { include: ['tests/**/*.test.ts'] }
});
