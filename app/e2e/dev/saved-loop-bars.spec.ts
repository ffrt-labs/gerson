import { expect, test, type Locator, type Page } from '@playwright/test';
import type { SavedLoop } from '../../src/domain/types.ts';
import { openSeededSong } from './seedSong.ts';

// The Saved loops as bars above the loop lane. The seeded Song is too short to
// zoom, so these tests store it as a 60 s one: long enough to zoom and scroll,
// and nothing here listens to it.

const SONG_SEC = 60;

const bars = (page: Page) => page.getByRole('group', { name: 'Saved loops on the timeline' });
const bar = (page: Page, name: string) => bars(page).getByRole('button', { name: new RegExp(`^${name},`) });
const nameOn = (page: Page, name: string) => bars(page).getByText(name, { exact: true });
const panel = (page: Page) => page.getByRole('region', { name: 'Saved loops' });
const row = (page: Page, name: string) => panel(page).getByRole('button', { name: new RegExp(`^${name} `) });
const lane = (page: Page) => page.locator('.loop-lane');
const caption = (page: Page) => page.locator('.stage-caption-values');
const timecode = (page: Page) => page.locator('.dock-timecode-now');

type Saved = [name: string, startSec: number, endSec: number];

async function openWithSavedLoops(page: Page, saved: Saved[]) {
  await openSeededSong(page);
  await page.evaluate(async ({ saved, durationSec }) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { getSong, putSong } = await load('/src/storage/db.ts');
    const song = await getSong(location.pathname.split('/').pop());
    const loops: SavedLoop[] = saved.map(([name, startSec, endSec]) => ({ id: name, name, startSec, endSec }));
    await putSong({ ...song, durationSec, savedLoops: { loops, nextNumber: loops.length + 1, pickedId: null } });
  }, { saved, durationSec: SONG_SEC });
  await page.reload();
  await expect(lane(page)).toBeVisible();
}

async function box(locator: Locator) {
  const found = await locator.boundingBox();
  if (!found) throw new Error('not on the page');
  return found;
}

// Drags across the loop lane, between two fractions of its width.
async function dragLane(page: Page, from: number, to: number) {
  const { x, y, width, height } = await box(lane(page));
  await page.mouse.move(x + from * width, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + to * width, y + height / 2, { steps: 5 });
  await page.mouse.up();
}

async function zoomInOn(page: Page, name: string) {
  const { x, y } = await box(bar(page, name));
  await page.mouse.move(x + 10, y + 10);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -600);
  await page.keyboard.up('Control');
}

test('clicking a bar picks its Saved loop, in the row and in the panel', async ({ page }) => {
  await openWithSavedLoops(page, [['Intro', 6, 18], ['Bridge', 30, 45]]);
  const well = await box(lane(page));
  const intro = await box(bar(page, 'Intro'));
  expect(intro.x - well.x).toBeCloseTo(well.width * 0.1, 0);
  expect(intro.width).toBeCloseTo(well.width * 0.2, 0);
  expect(intro.y + intro.height).toBeLessThanOrEqual(well.y);

  await bar(page, 'Bridge').click();
  await expect(bar(page, 'Bridge')).toHaveAttribute('aria-pressed', 'true');
  await expect(bar(page, 'Intro')).toHaveAttribute('aria-pressed', 'false');
  await expect(row(page, 'Bridge')).toHaveAttribute('aria-pressed', 'true');
  await expect(caption(page)).toContainText('0:30.00');
  await expect(page.getByRole('button', { name: 'Loop on' })).toBeVisible();
  await expect(timecode(page)).toHaveText('0:30.00');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();

  await row(page, 'Intro').click();
  await expect(bar(page, 'Intro')).toHaveAttribute('aria-pressed', 'true');
  await expect(bar(page, 'Bridge')).toHaveAttribute('aria-pressed', 'false');
});

test('bars cannot be dragged, and the loop lane still draws, resizes and moves', async ({ page }) => {
  await openWithSavedLoops(page, [['Intro', 6, 18]]);
  const before = await box(bar(page, 'Intro'));
  await page.mouse.move(before.x + 100, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + 400, before.y + before.height / 2, { steps: 5 });
  await page.mouse.up();
  expect(await box(bar(page, 'Intro'))).toEqual(before);
  await expect(caption(page)).toHaveCount(0);
  await expect(timecode(page)).toHaveText('0:00.00');

  await dragLane(page, 0.5, 0.75);
  await expect(caption(page)).toHaveText(/0:(29\.9|30\.0)\d.*0:(44\.9|45\.0)\d/);
  await dragLane(page, 0.75, 0.8);
  await expect(caption(page)).toHaveText(/0:(29\.9|30\.0)\d.*0:(47\.9|48\.0)\d/);
  await dragLane(page, 0.6, 0.5);
  await expect(caption(page)).toHaveText(/0:(23\.9|24\.0)\d.*0:(41\.9|42\.0)\d/);
  expect(await box(bar(page, 'Intro'))).toEqual(before);
});

test('overlapping and very short ones each stay visible and clickable', async ({ page }) => {
  await openWithSavedLoops(page, [
    ['Verse', 5, 40], ['Lick', 10, 20], ['Twin', 10, 20], ['Blip', 12, 12.05], ['Blop', 12.1, 12.15], ['End', 59.9, 60],
  ]);
  const well = await box(lane(page));
  for (const name of ['Verse', 'Lick', 'Twin', 'Blip', 'Blop', 'End']) {
    await expect(bar(page, name)).toBeInViewport({ ratio: 1 });
    const { x, width } = await box(bar(page, name));
    expect(width).toBeGreaterThanOrEqual(23.9);
    expect(x + width).toBeLessThanOrEqual(well.x + well.width + 0.5);
    // Playwright refuses this click if another bar covers the middle.
    await bar(page, name).click();
    await expect(row(page, name)).toHaveAttribute('aria-pressed', 'true');
  }
});

test('bars stay over their part of the waveform while zooming and scrolling', async ({ page }) => {
  await openWithSavedLoops(page, [['Intro', 6, 18], ['Bridge', 30, 45]]);
  // The Loop region's handles are the reference: they mark the same times.
  await bar(page, 'Bridge').click();
  const handles = page.locator('.loop-lane-handle');
  const expectAligned = async () => {
    const { x, width } = await box(bar(page, 'Bridge'));
    const start = await box(handles.first());
    const end = await box(handles.last());
    expect(x).toBeCloseTo(start.x + start.width / 2, 0);
    expect(x + width).toBeCloseTo(end.x + end.width / 2, 0);
  };
  await expectAligned();

  const atFit = await box(bar(page, 'Bridge'));
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(async () => (await box(bar(page, 'Bridge'))).width).toBeGreaterThan(atFit.width * 1.5);
  await expectAligned();

  // Scrolling over the bars themselves works like over the waveform.
  const zoomed = await box(bar(page, 'Bridge'));
  await page.mouse.move(zoomed.x + 40, zoomed.y + 10);
  await page.mouse.wheel(60, 0);
  await expect.poll(async () => (await box(bar(page, 'Bridge'))).x).toBeCloseTo(zoomed.x - 60, 0);
  await expectAligned();
});

test('a name shows on its bar only when it fits', async ({ page }) => {
  await openWithSavedLoops(page, [['Descending run', 10, 13], ['Verse', 20, 40]]);
  await expect(nameOn(page, 'Verse')).toBeInViewport({ ratio: 1 });
  await expect(nameOn(page, 'Descending run')).not.toBeInViewport();
  await expect(bar(page, 'Descending run')).toHaveAttribute('title', 'Descending run, 0:10.00 to 0:13.00');
  await expect(bar(page, 'Descending run')).toHaveAccessibleName('Descending run, 0:10.00 to 0:13.00');

  // Zoomed in on it, there is room.
  await zoomInOn(page, 'Descending run');
  await expect(nameOn(page, 'Descending run')).toBeInViewport({ ratio: 1 });
});

test('the keyboard reaches every bar, scrolling to one outside the view', async ({ page }) => {
  await openWithSavedLoops(page, [['Intro', 2, 4], ['Outro', 55, 58]]);
  await zoomInOn(page, 'Intro');
  await expect(bar(page, 'Outro')).not.toBeInViewport();

  await page.getByRole('button', { name: 'Zoom in' }).focus();
  await page.keyboard.press('Tab');
  await expect(bar(page, 'Intro')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(bar(page, 'Outro')).toBeFocused();
  await expect(bar(page, 'Outro')).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Enter');
  await expect(row(page, 'Outro')).toHaveAttribute('aria-pressed', 'true');

  // The whole view scrolled, not just the row: the handles are at its ends.
  const outro = await box(bar(page, 'Outro'));
  const start = await box(page.locator('.loop-lane-handle').first());
  expect(outro.x).toBeCloseTo(start.x + start.width / 2, 0);
});

test('the row appears with the first Saved loop and keeps up with changes', async ({ page }) => {
  await openWithSavedLoops(page, []);
  await expect(bars(page)).toHaveCount(0);
  const wellTop = (await box(page.locator('.stage-well'))).y;
  expect((await box(lane(page))).y - wellTop).toBeLessThanOrEqual(1);

  await dragLane(page, 0.2, 0.6);
  await page.keyboard.press('s');
  await expect(bar(page, 'Loop 1')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.type('Solo');
  await page.keyboard.press('Enter');
  await expect(nameOn(page, 'Solo')).toBeInViewport({ ratio: 1 });
  await expect(bar(page, 'Loop 1')).toHaveCount(0);

  await page.getByRole('button', { name: 'Delete Solo' }).click();
  await expect(bars(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(bar(page, 'Solo')).toHaveAttribute('aria-pressed', 'true');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('bars can be tapped', async ({ page }) => {
    await openWithSavedLoops(page, [['Verse', 5, 40], ['Fill', 12, 12.5]]);
    await bar(page, 'Fill').tap();
    await expect(row(page, 'Fill')).toHaveAttribute('aria-pressed', 'true');
    await expect(timecode(page)).toHaveText('0:12.00');
  });
});
