import { existsSync, readdirSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

// Browser tests, split into one Playwright project per way of serving the app.
// Each project owns a directory: a new spec goes in the directory whose server
// it needs, and nothing here has to change.
//
//   e2e/dev/      `make dev-safe` (Vite dev server). Dev-only routes such as
//                 /dev/playback and the fixtures under public/ live here. No
//                 service worker: vite-plugin-pwa only builds it for production.
//   e2e/preview/  `pnpm build` + `vite preview`. The production bundle with the
//                 real service worker, for the PWA specs (offline reload,
//                 update prompt).
//
// Each project's server starts only when its directory holds a spec, so the
// suite skips the production build until the first preview spec exists. Both
// use their own ports (not 5173) so a running `make dev-safe` is never mistaken
// for the test server.
//
// Chromium only, autoplay allowed without a user gesture so Web Audio can run.
// Playwright gives every test a fresh browser context (clean IndexedDB, OPFS
// and service workers). Set PW_CHROMIUM_PATH to use a Chromium already on the
// machine instead of the one `playwright install` downloads.

const CI = !!process.env.CI;
const DEV_PORT = 5174;
const PREVIEW_PORT = 4174;

const hasSpecs = (dir: string) =>
  existsSync(dir) &&
  readdirSync(dir, { recursive: true }).some((f) => String(f).endsWith('.spec.ts'));

const servers = [
  {
    name: 'dev',
    dir: 'e2e/dev',
    port: DEV_PORT,
    command: `make -C .. dev-safe DEV_PORT=${DEV_PORT}`,
  },
  {
    name: 'preview',
    dir: 'e2e/preview',
    port: PREVIEW_PORT,
    command: `pnpm build && pnpm exec vite preview --port ${PREVIEW_PORT} --strictPort`,
  },
].filter((s) => hasSpecs(s.dir));

const chromium = devices['Desktop Chrome'];

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: CI,
  // No retries, in CI too: a flaky spec should fail where it can be seen,
  // with its trace (retain-on-failure), not pass quietly on a second go.
  retries: 0,
  reporter: CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: servers.map((s) => ({
    name: s.name,
    testDir: s.dir,
    use: {
      ...chromium,
      baseURL: `http://localhost:${s.port}`,
      launchOptions: {
        args: ['--autoplay-policy=no-user-gesture-required'],
        executablePath: process.env.PW_CHROMIUM_PATH || undefined,
      },
    },
  })),
  webServer: servers.map((s) => ({
    name: s.name,
    command: s.command,
    url: `http://localhost:${s.port}/`,
    reuseExistingServer: !CI,
    timeout: 120_000,
  })),
});
