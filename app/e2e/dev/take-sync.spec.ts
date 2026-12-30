import { expect, test, type Page } from '@playwright/test';
import type { Heard } from '../../src/dev/takeSyncResult.ts';

// A Take alongside the Stems (#129), measured from the audio the transport
// really outputs. No screen uses Takes yet, so each test imports the scenarios
// (src/dev/takeSync.ts) into the page from the dev server.

/** The stretchers smear a click by a few ms. An offset this small is inaudible. */
const IN_SYNC_MS = 5;

type Scenarios = Record<'tempos' | 'changes' | 'partial' | 'swaps', () => Promise<Heard[]>>;

async function run(page: Page, name: keyof Scenarios): Promise<Heard[]> {
  await page.goto('/');
  const heard = await page.evaluate(async (scenario) => {
    const path = '/src/dev/takeSync.ts';
    const { scenarios } = (await import(path)) as { scenarios: Scenarios };
    return scenarios[scenario]();
  }, name);
  test.info().annotations.push({ type: 'heard', description: JSON.stringify(heard) });
  return heard;
}

function expectInSync(heard: Heard) {
  expect(heard.stems.length).toBeGreaterThan(2);
  expect(heard.take).toHaveLength(heard.stems.length);
  expect(Math.abs(heard.lagMs)).toBeLessThanOrEqual(IN_SYNC_MS);
}

test('a Take recorded at 0.5x stays in sync at 0.5x, 1x and 2x, with every note heard', async ({ page }) => {
  const heard = await run(page, 'tempos');
  heard.forEach(expectInSync);
});

test('it stays in sync through a seek, a Tempo change, a pause and loop wraps', async ({ page }) => {
  const heard = await run(page, 'changes');
  heard.forEach(expectInSync);
  // A 1.4 s loop holding three clicks, for four seconds.
  expect(heard[1].stems.length).toBeGreaterThanOrEqual(7);
});

test('a Take covering part of the Song is silent elsewhere, also when seeking or looping across its edges', async ({ page }) => {
  const [through, acrossEnd, acrossStart] = await run(page, 'partial');
  // The Stems' 3rd to 5th clicks, and nothing else.
  expect(through.stems.length).toBeGreaterThanOrEqual(7);
  expect(through.take).toHaveLength(3);
  through.take.forEach((at, i) => expect(Math.abs(at - through.stems[i + 2])).toBeLessThan(0.015));
  // Each loop holds two clicks, only one of them inside the Take.
  for (const looped of [acrossEnd, acrossStart]) {
    expect(looped.take.length).toBeGreaterThanOrEqual(3);
    expect(Math.abs(looped.take.length * 2 - looped.stems.length)).toBeLessThanOrEqual(1);
    expect(Math.abs(looped.lagMs)).toBeLessThanOrEqual(IN_SYNC_MS);
  }
});

test('a shift moves the Take, and Takes can be swapped, removed, muted and turned down while playing', async ({ page }) => {
  const [shifted, joined, removed, muted, volumeZero] = await run(page, 'swaps');
  expect(Math.abs(shifted.lagMs - 30)).toBeLessThanOrEqual(IN_SYNC_MS);
  expectInSync(joined);
  for (const silent of [removed, muted]) {
    expect(silent.take).toHaveLength(0);
    expect(silent.stems.length).toBeGreaterThan(0);
  }
  // The general Volume reaches the Take as well as the Stems.
  expect(volumeZero.take).toHaveLength(0);
  expect(volumeZero.stems).toHaveLength(0);
});
