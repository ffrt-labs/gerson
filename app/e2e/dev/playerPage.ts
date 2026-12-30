import type { Page } from '@playwright/test';

// The parts of the Player that more than one spec reads or presses.

export const panel = (page: Page) => page.getByRole('region', { name: 'Saved loops' });
export const rows = (page: Page) => panel(page).getByRole('listitem');
/** The button that picks a Saved loop. `name` is a regular expression source. */
export const row = (page: Page, name: string) => panel(page).getByRole('button', { name: new RegExp(`^${name} `) });
export const nameField = (page: Page) => panel(page).getByRole('textbox');
export const saveButton = (page: Page) => page.getByRole('button', { name: 'Save loop' });
export const loopToggle = (page: Page) => page.getByRole('button', { name: /^Loop( on)?$/ });
export const loopStart = (page: Page) => page.getByLabel('Loop start in seconds');
export const loopEnd = (page: Page) => page.getByLabel('Loop end in seconds');
export const differs = (page: Page) => page.getByText(/^Loop region differs from/);
/** The Loop region's times, over the waveform. */
export const caption = (page: Page) => page.locator('.stage-caption-values');
export const timecode = (page: Page) => page.locator('.dock-timecode-now');

/** Saves the Loop region under `name`, or under its automatic name. */
export async function saveLoop(page: Page, name?: string) {
  await saveButton(page).click();
  if (name === undefined) {
    await page.keyboard.press('Escape');
  } else {
    await page.keyboard.type(name);
    await page.keyboard.press('Enter');
  }
}

// The view never zooms in past one peak (256 samples) per pixel, so a Song
// shorter than the lane at that scale leaves the rest of it empty.
const MAX_PX_PER_SEC = 44100 / 256;

/**
 * Drags in the loop lane between two times, in a view that has not been
 * zoomed. `songSec` is the seeded Song's length unless a spec changed it.
 */
export async function dragLane(
  page: Page,
  fromSec: number,
  toSec: number,
  { songSec = 1.5, release = true }: { songSec?: number; release?: boolean } = {},
) {
  const lane = page.locator('.loop-lane');
  await lane.scrollIntoViewIfNeeded();
  const { x, y, width, height } = (await lane.boundingBox())!;
  const pxPerSec = Math.min(MAX_PX_PER_SEC, width / songSec);
  await page.mouse.move(x + fromSec * pxPerSec, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + toSec * pxPerSec, y + height / 2, { steps: 8 });
  if (release) await page.mouse.up();
}
