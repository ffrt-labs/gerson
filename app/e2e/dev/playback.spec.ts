import { expect, test, type Page } from '@playwright/test';
import {
  HARNESS_HANDLE_KEY,
  type HarnessSnapshot,
  type PlaybackHarnessHandle,
} from '../../src/dev/harnessHandle.ts';

// /dev/playback against the committed 1.5 s fixture stems (#100). Every
// fixture stem holds a tone for its whole length, so the output is audible
// for exactly as long as the transport is inside the 1.5 s of input: that's
// what lets the RMS probe tell "playing", "paused" and "ran off the end"
// apart. State comes from the dev-only handle the harness puts on
// globalThis (src/dev/harnessHandle.ts), not from DOM text.

const STEM_SECONDS = 1.5;
// The fixtures peak around 0.3 to 0.5 per stem; anything this loud is sound.
const AUDIBLE = 0.01;
// Pause lets the stretchers' last block drain; well below any fixture tone.
const SILENT = 0.001;

type Handles = Record<string, PlaybackHarnessHandle>;

function handle(page: Page) {
  return {
    snapshot: (): Promise<HarnessSnapshot> =>
      page.evaluate((key) => (globalThis as unknown as Handles)[key].snapshot(), HARNESS_HANDLE_KEY),
    rms: (): Promise<number> =>
      page.evaluate((key) => (globalThis as unknown as Handles)[key].rms(), HARNESS_HANDLE_KEY),
  };
}

async function loadFixtures(page: Page) {
  await page.goto('/dev/playback?stems=fixtures');
  await page.getByRole('button', { name: 'Load fixture stems' }).click();
  await expect(page.getByTestId('stem-source')).toHaveAttribute('data-source', 'fixtures');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled();
  return handle(page);
}

/** Waits until the AudioContext clock is `seconds` past `from`. */
async function waitForContextTime(h: ReturnType<typeof handle>, from: number, seconds: number) {
  await expect
    .poll(async () => (await h.snapshot()).contextTime - from, { timeout: (seconds + 5) * 1000 })
    .toBeGreaterThanOrEqual(seconds);
}

test('Play makes sound and Pause silences it', async ({ page }) => {
  const h = await loadFixtures(page);

  expect(await h.rms()).toBe(0);
  expect((await h.snapshot()).playing).toBe(false);

  await page.getByRole('button', { name: 'Play' }).click();

  const playing = await h.snapshot();
  expect(playing.playing).toBe(true);
  expect(playing.contextState).toBe('running');
  await expect.poll(() => h.rms(), { intervals: [25], timeout: 1000 }).toBeGreaterThan(AUDIBLE);
  expect((await h.snapshot()).position).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Pause' }).click();

  const paused = await h.snapshot();
  expect(paused.playing).toBe(false);
  await expect.poll(() => h.rms(), { timeout: 2000 }).toBeLessThan(SILENT);
  // Position holds still while paused.
  await waitForContextTime(h, paused.contextTime, 0.3);
  expect((await h.snapshot()).position).toBeCloseTo(paused.position, 2);
});

test('Tempo 0.5 plays the stems at half speed', async ({ page }) => {
  const h = await loadFixtures(page);

  await page.getByLabel('Tempo').fill('0.5');
  await page.getByRole('button', { name: 'Set tempo' }).click();
  expect((await h.snapshot()).rate).toBe(0.5);

  await page.getByRole('button', { name: 'Play' }).click();
  const start = await h.snapshot();

  // Two seconds in: at 1x the 1.5 s stems would have run out (silence), at
  // 0.5x the transport is a second into them and still sounding.
  await waitForContextTime(h, start.contextTime, 2);
  const later = await h.snapshot();
  const speed = (later.position - start.position) / (later.contextTime - start.contextTime);
  expect(speed).toBeGreaterThan(0.4);
  expect(speed).toBeLessThan(0.6);
  expect(later.position).toBeLessThan(STEM_SECONDS);
  expect(await h.rms()).toBeGreaterThan(AUDIBLE);
});

test('A loop region keeps playback inside it', async ({ page }) => {
  const h = await loadFixtures(page);

  await page.getByLabel('Loop start').fill('0.2');
  await page.getByLabel('Loop end').fill('0.8');
  await page.getByRole('button', { name: 'Set loop' }).click();
  expect((await h.snapshot()).loop).toEqual({ startSec: 0.2, endSec: 0.8 });

  await page.getByRole('button', { name: 'Play' }).click();
  const start = await h.snapshot();

  // Well past the stems' end: without the loop this would be silence.
  await waitForContextTime(h, start.contextTime, 2.5);
  const later = await h.snapshot();
  expect(later.playing).toBe(true);
  expect(later.position).toBeGreaterThanOrEqual(0.2);
  expect(later.position).toBeLessThan(0.8);
  expect(await h.rms()).toBeGreaterThan(AUDIBLE);
});
