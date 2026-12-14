import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Test hook for the PWA update e2e spec (e2e/preview/pwa.spec.ts): `vite
// preview` only, never the deployed site. A request for sw.js carrying the
// `e2e-sw-version` cookie gets the built worker plus a version comment: new
// bytes at the same URL, which is how a deploy looks to the browser. Cookies
// are per browser context, so other tests sharing the server still see v1.
function e2eServiceWorkerVersion(): Plugin {
  return {
    name: 'e2e-service-worker-version',
    configurePreviewServer(server) {
      const swPath = resolve(server.config.root, server.config.build.outDir, 'sw.js');
      server.middlewares.use((req, res, next) => {
        const version = /(?:^|;\s*)e2e-sw-version=(\w+)/.exec(req.headers.cookie ?? '')?.[1];
        if (req.url?.split('?')[0] !== '/sw.js' || !version) return next();
        res.setHeader('Content-Type', 'text/javascript');
        res.setHeader('Cache-Control', 'no-cache');
        res.end(`${readFileSync(swPath, 'utf8')}\n// e2e-sw-version: ${version}\n`);
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    e2eServiceWorkerVersion(),
    VitePWA({
      // Never skipWaiting/clientsClaim: a waiting worker only takes over once
      // the user explicitly reloads via UpdateBanner. Silently activating
      // would reload the page out from under a running Separation, killing
      // its Worker (spec §8).
      registerType: 'prompt',
      // Registered manually via the `virtual:pwa-register/react` hook in
      // UpdateBanner, so the plugin shouldn't also inject its own script.
      injectRegister: false,
      manifest: {
        id: '/',
        name: 'Gerson',
        short_name: 'Gerson',
        description:
          'Practise along to recorded music, fully offline: split a song into stems, then isolate, slow down, and loop them.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#080a0e',
        theme_color: '#080a0e',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // An explicit allowlist rather than the default glob, so a stray
        // large file landing under public/ (dev fixtures, the model weights
        // once #35 lands) can't silently balloon the precache — it has to be
        // added here on purpose. woff2 is on the list because the design's
        // two families are self-hosted (see src/fonts.css): a webfont that
        // only arrives online would break the offline promise on every
        // screen that renders a number.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,wasm,webmanifest,woff2}'],
        // dev-stems/** are local-only fixtures for the dev-only playback
        // harness (never referenced in a production build); model/** is
        // where #35 serves the pinned weights from — kept out of the
        // precache manifest on purpose (spec §8: an 80 MB artifact in there
        // is one careless change away from re-downloading on every deploy).
        // It also lives in OPFS, not Cache Storage, once fetched.
        globIgnores: ['**/dev-stems/**', '**/model/**'],
      },
    }),
  ],
  worker: {
    // Bundle worker files as ES modules so they can use import() and import.meta.url.
    format: 'es',
  },
});
