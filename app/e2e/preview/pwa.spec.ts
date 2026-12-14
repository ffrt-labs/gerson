import { expect, test, type Page } from '@playwright/test';

// The production service worker, served by `vite preview` (see
// playwright.config.ts). Each test gets a fresh browser context, so it starts
// with no service worker and an empty Cache Storage.
//
// The app never calls skipWaiting/clientsClaim (vite.config.ts), so the first
// visit is not controlled: the worker installs, precaches and activates in the
// background. A reload is the first navigation the worker serves.

// Page scripts are passed as strings: e2e/ typechecks without the DOM lib.
async function waitForActiveWorker(page: Page) {
  await page.waitForFunction('navigator.serviceWorker.ready.then((r) => !!r.active)');
}

async function reloadUnderWorker(page: Page) {
  await page.reload();
  await page.waitForFunction('navigator.serviceWorker.controller !== null');
}

const library = (page: Page) => page.getByRole('heading', { level: 1, name: 'Gerson' });
const updatePrompt = (page: Page) => page.getByText('An update is ready.');

test('the app reloads offline once the service worker is installed', async ({ page, context }) => {
  await page.goto('/');
  await expect(library(page)).toBeVisible();
  await waitForActiveWorker(page);

  await context.setOffline(true);
  await page.reload();

  await expect(library(page)).toBeVisible();
});

// How a "new version" is made: the preview server appends a version comment to
// sw.js when the request carries the `e2e-sw-version` cookie (see
// e2eServiceWorkerVersion in vite.config.ts). New bytes at the same URL is
// exactly what a deploy looks like to the browser, so the update goes through
// the real path: the navigation's update check installs the new worker, it
// waits (no skipWaiting), and workbox-window tells the app. The cookie lives
// in this test's browser context only, so parallel tests keep seeing v1.
test('a new service worker shows the update prompt', async ({ page, context, baseURL }) => {
  await page.goto('/');
  await waitForActiveWorker(page);
  await reloadUnderWorker(page);
  await expect(library(page)).toBeVisible();
  await expect(updatePrompt(page)).toBeHidden();

  await context.addCookies([{ name: 'e2e-sw-version', value: '2', url: baseURL! }]);
  await page.reload();

  await expect(updatePrompt(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reload to update' })).toBeVisible();
});
