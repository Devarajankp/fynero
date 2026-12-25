import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import type { Plugin } from 'vite';
import pkg from './package.json';

/** The Fynero release number lives in package.json (and .fynero-version, kept equal by tests). */
const releaseVersion: string = pkg.version;

const build = { v: releaseVersion, t: new Date().toISOString(), sha: ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7) };

/** Writes version.json next to the app so a running copy can tell that a newer build is online. */
const versionFile = (): Plugin => ({
  name: 'neocard-version-file',
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(build) }); }
});

export default defineConfig({
  define: { __BUILD__: JSON.stringify(build) },
  plugins: [
    react(),
    versionFile(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false,
      registerType: 'autoUpdate',
      manifest: {
        id: '/',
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
        start_url: '/',
        scope: '/',
        categories: ['finance', 'productivity'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ],
        shortcuts: [
          { name: 'Add transaction', short_name: 'Add', url: '/?add=1', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Upcoming bills', short_name: 'Bills', url: '/#/bills', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Cards & dues', short_name: 'Home', url: '/#/home', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] }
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
