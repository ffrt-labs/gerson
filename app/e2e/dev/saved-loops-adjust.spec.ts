import { expect, test, type Page } from '@playwright/test';
import { openSeededSong } from './seedSong.ts';

// Adjusting the Loop region after picking a Saved loop, in the real Player.
// The seeded Song is 1.5 s long, with a Loop region from 0.5 s to its end;
// each test starts with 0.5 s to 1 s saved as "Fill" and picked.

const panel = (page: Page) => page.getByRole('region', { name: 'Saved loops' });
const row = (page: Page, name: string) => panel(page).getByRole('button', { name: new RegExp(`^${name} `) });
const rows = (page: Page) => panel(page).getByRole('listitem');
const differs = (page: Page) => page.getByText(/^Loop region differs from/);
const updateButton = (page: Page) => page.getByRole('button', { name: 'Update' });
const saveAsNewButton = (page: Page) => page.getByRole('button', { name: 'Save as new' });
const loopStart = (page: Page) => page.getByLabel('Loop start in seconds');
const loopEnd = (page: Page) => page.getByLabel('Loop end in seconds');
const later = (page: Page) => page.getByRole('button', { name: 'Move the loop region later by 0.10 seconds' });

// Drags in the lane between two times. The A and B handles, at 0.5 s and 1 s
// before the drag, give the scale: the lane is wider than so short a Song.
async function dragLane(page: Page, fromSec: number, toSec: number) {
  await page.locator('.loop-lane').scrollIntoViewIfNeeded();
  const [a, b] = await Promise.all(['A', 'B'].map(async letter => {
    const box = (await page.locator('.loop-lane-handle', { hasText: letter }).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }));
  const xAt = (seconds: number) => a.x + (seconds - 0.5) * 2 * (b.x - a.x);
  await page.mouse.move(xAt(fromSec), a.y);
  await page.mouse.down();
  await page.mouse.move(xAt(toSec), a.y, { steps: 4 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await openSeededSong(page, true);
  await page.getByRole('button', { name: 'Precision' }).click();
  await loopEnd(page).fill('1');
  await page.getByRole('button', { name: 'Save loop' }).click();
  await page.keyboard.type('Fill');
  await page.keyboard.press('Enter');
  await expect(row(page, 'Fill')).toHaveAttribute('aria-pressed', 'true');
  await expect(differs(page)).toHaveCount(0);
});

const adjustments: [string, (page: Page) => Promise<void>][] = [
  ['resizing in the lane', page => dragLane(page, 0.5, 0.3)],
  ['moving in the lane', page => dragLane(page, 0.75, 0.9)],
  ['nudging', page => later(page).click()],
  ['pressing an arrow key', page => page.keyboard.press('ArrowRight')],
  ['typing an edge', page => loopStart(page).fill('0.25')],
  ['setting an edge from the playhead', page => page.keyboard.press('[')],
];

for (const [name, adjust] of adjustments) {
  test(`${name} changes only the Loop region, and picking again goes back`, async ({ page }) => {
    // Somewhere other than the loop start, for the playhead case.
    await page.getByLabel('Jump to, in seconds').fill('0.7');
    await page.getByRole('button', { name: 'Go', exact: true }).click();
    await expect(page.locator('.dock-timecode-now')).toHaveText('0:00.70');

    await adjust(page);
    await expect(differs(page)).toContainText('Fill');
    await expect(row(page, 'Fill')).toHaveAttribute('aria-pressed', 'true');
    await expect(row(page, 'Fill')).toContainText(/0:00\.50.*0:01\.00/);

    await row(page, 'Fill').click();
    await expect(differs(page)).toHaveCount(0);
    await expect(loopStart(page)).toHaveValue('0.50');
    await expect(loopEnd(page)).toHaveValue('1.00');
  });
}

test('the difference survives reopening, and ends when the edges are put back by hand', async ({ page }) => {
  await loopStart(page).fill('0.25');
  await page.getByRole('link', { name: 'Back to the library' }).click();
  await page.getByRole('button', { name: 'Open Song end' }).click();
  await expect(differs(page)).toContainText('Fill');
  await expect(row(page, 'Fill')).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Precision' }).click();
  await loopStart(page).fill('0.5');
  await expect(differs(page)).toHaveCount(0);
  await expect(row(page, 'Fill')).toHaveAttribute('aria-pressed', 'true');
});

test('Update moves the Saved loop to the Loop region and keeps its name and Note', async ({ page }) => {
  const note = page.getByRole('textbox', { name: 'Note on Fill' });
  await note.fill('e|--7--|');
  await loopStart(page).fill('0.25');
  await updateButton(page).click();
  await expect(differs(page)).toHaveCount(0);

  await page.reload();
  await expect(rows(page)).toHaveText([/Fill.*0:00\.25.*0:01\.00/]);
  await expect(note).toHaveValue('e|--7--|');
  await expect(row(page, 'Fill')).toHaveAttribute('aria-pressed', 'true');
  await expect(differs(page)).toHaveCount(0);
});

const waysToSaveAsNew: [string, (page: Page) => Promise<void>][] = [
  ['Save as new', page => saveAsNewButton(page).click()],
  ['S', page => page.keyboard.press('s')],
];

for (const [name, saveAsNew] of waysToSaveAsNew) {
  test(`${name} keeps the original and picks a new Saved loop`, async ({ page }) => {
    await later(page).click();
    await expect(differs(page)).toBeVisible();
    await saveAsNew(page);
    await expect(panel(page).getByRole('textbox')).toHaveValue('Loop 2');
    await page.keyboard.press('Enter');

    await expect(rows(page)).toHaveText([/Fill.*0:00\.50.*0:01\.00/, /Loop 2.*0:00\.60.*0:01\.10/]);
    await expect(row(page, 'Loop 2')).toHaveAttribute('aria-pressed', 'true');
    await expect(row(page, 'Fill')).toHaveAttribute('aria-pressed', 'false');
    await expect(differs(page)).toHaveCount(0);
  });
}

test('drawing on an empty part of the lane un-picks the Saved loop', async ({ page }) => {
  await dragLane(page, 0.1, 0.3);
  await expect(loopStart(page)).toHaveValue(/^0\.(09|10|11)$/);
  await expect(row(page, 'Fill')).toHaveAttribute('aria-pressed', 'false');
  await expect(differs(page)).toHaveCount(0);

  // Adjusting what was drawn does not count against the Saved loop either.
  await loopEnd(page).fill('0.4');
  await page.reload();
  await expect(row(page, 'Fill')).toHaveAttribute('aria-pressed', 'false');
  await expect(differs(page)).toHaveCount(0);
});

test('undoing a drawn Loop region brings back the adjusted one, still picked', async ({ page }) => {
  await later(page).click();
  await page.getByRole('button', { name: 'Hide' }).click();
  // Scaled by the handles, which are now at 0.6 s and 1.1 s.
  await dragLane(page, 0.1, 0.3);
  await expect(row(page, 'Fill')).toHaveAttribute('aria-pressed', 'false');
  await expect(differs(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(row(page, 'Fill')).toHaveAttribute('aria-pressed', 'true');
  await expect(differs(page)).toContainText('Fill');
});

test('clearing the loop un-picks the Saved loop', async ({ page }) => {
  await page.getByRole('button', { name: 'Clear the loop' }).click();
  await expect(row(page, 'Fill')).toHaveAttribute('aria-pressed', 'false');

  // A new region set from the playhead has nothing to do with it.
  await page.keyboard.press(']');
  await expect(loopStart(page)).toHaveValue('0.00');
  await expect(row(page, 'Fill')).toHaveAttribute('aria-pressed', 'false');
  await expect(differs(page)).toHaveCount(0);
});

test('the difference shows wherever the Loop region is being adjusted', async ({ page }) => {
  // The open Precision drawer covers the Saved loops, so it says it instead,
  // without moving the button being pressed.
  const before = await later(page).boundingBox();
  await later(page).click();
  await expect(page.getByRole('region', { name: 'Precision' }).getByText(/^Loop region differs from Fill/))
    .toBeInViewport({ ratio: 1 });
  expect(await later(page).boundingBox()).toEqual(before);

  await page.getByRole('button', { name: 'Hide' }).click();
  await expect(panel(page).getByText(/^Loop region differs from Fill/)).toBeInViewport();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('the Loop region can be adjusted, put back, updated and saved as new', async ({ page }) => {
    const precision = page.getByRole('button', { name: 'Precision' });
    const hide = page.getByRole('button', { name: 'Hide' });

    const before = await later(page).boundingBox();
    await later(page).tap();
    await expect(differs(page)).toContainText('Fill');
    await expect(updateButton(page)).toBeInViewport({ ratio: 1 });
    expect(await later(page).boundingBox()).toEqual(before);
    await hide.tap();
    await row(page, 'Fill').tap();
    await expect(differs(page)).toHaveCount(0);
    await expect(row(page, 'Fill')).toContainText(/0:00\.50.*0:01\.00/);

    await precision.tap();
    await later(page).tap();
    await updateButton(page).tap();
    await expect(differs(page)).toHaveCount(0);
    await expect(row(page, 'Fill')).toContainText(/0:00\.60.*0:01\.10/);

    // The new name is typed in the list, so the drawer gets out of its way.
    await later(page).tap();
    await saveAsNewButton(page).tap();
    await expect(hide).toHaveCount(0);
    await expect(panel(page).getByRole('textbox')).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Enter');
    await expect(rows(page)).toHaveText([/Fill.*0:00\.60/, /Loop 2.*0:00\.70/]);

    await precision.tap();
    await page.getByRole('button', { name: 'Clear the loop' }).tap();
    await expect(row(page, 'Loop 2')).toHaveAttribute('aria-pressed', 'false');
  });
});
