import { expect, test, type Page } from '@playwright/test';
import { openSeededSong } from './seedSong.ts';

// Saved loops in the real Player. The seeded Song predates them: it has a
// Loop region from 0.5 s to its end (1.5 s) and no Saved loops.

const panel = (page: Page) => page.getByRole('region', { name: 'Saved loops' });
const row = (page: Page, name: string) => panel(page).getByRole('button', { name: new RegExp(`^${name} `) });
const rows = (page: Page) => panel(page).getByRole('listitem');
const saveLoop = (page: Page) => page.getByRole('button', { name: 'Save loop' });
const nameField = (page: Page) => panel(page).getByRole('textbox');
const loopToggle = (page: Page) => page.getByRole('button', { name: /^Loop( on)?$/ });
const timecode = (page: Page) => page.locator('.dock-timecode-now');

async function setLoopStart(page: Page, seconds: string) {
  await page.getByLabel('Loop start in seconds').fill(seconds);
}

test('save the Loop region, reopen the Song and pick it', async ({ page }) => {
  await openSeededSong(page, true);
  await expect(saveLoop(page)).toBeEnabled();
  await expect(rows(page)).toHaveCount(0);

  // S saves at once, with the automatic name ready to type over. The name is
  // full of shortcut keys, and none of them fires.
  await page.keyboard.press('s');
  await expect(nameField(page)).toBeFocused();
  await expect(nameField(page)).toHaveValue('Loop 1');
  await page.keyboard.type('Slow [1] l');
  await page.keyboard.press('Enter');
  await expect(row(page, 'Slow \\[1\\] l')).toHaveAttribute('aria-pressed', 'true');
  await expect(rows(page)).toHaveCount(1);
  await expect(loopToggle(page)).toHaveText(/Loop on/);
  await expect(page.getByRole('button', { name: 'Mute' }).first()).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();

  // Adjusting the Loop region leaves the Saved loop as it was, and picked
  // (see saved-loops-adjust.spec.ts). The button saves the adjusted region.
  await page.getByRole('button', { name: 'Precision' }).click();
  await setLoopStart(page, '0.25');
  await expect(row(page, 'Slow \\[1\\] l')).toContainText('0:00.50');
  await expect(row(page, 'Slow \\[1\\] l')).toHaveAttribute('aria-pressed', 'true');
  await saveLoop(page).click();
  await page.keyboard.press('Escape');
  await expect(rows(page)).toHaveText([/Loop 2.*0:00\.25/, /Slow \[1\] l.*0:00\.50/]);

  // Closed and reopened: both are there, and so is which one is picked.
  await page.getByRole('link', { name: 'Back to the library' }).click();
  await page.getByRole('button', { name: 'Open Song end' }).click();
  await expect(rows(page)).toHaveCount(2);
  await expect(row(page, 'Loop 2')).toHaveAttribute('aria-pressed', 'true');

  // Picking turns looping on, moves the playhead and stays paused.
  await loopToggle(page).click();
  await expect(loopToggle(page)).toHaveText(/Loop$/);
  await row(page, 'Slow \\[1\\] l').click();
  await expect(row(page, 'Slow \\[1\\] l')).toHaveAttribute('aria-pressed', 'true');
  await expect(row(page, 'Loop 2')).toHaveAttribute('aria-pressed', 'false');
  await expect(loopToggle(page)).toHaveText(/Loop on/);
  await expect(timecode(page)).toHaveText('0:00.50');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();

  // And a pick while playing keeps playing.
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await row(page, 'Loop 2').click();
  await page.waitForTimeout(300);
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  // Clearing takes only the Loop region, and leaves nothing to save.
  await page.getByRole('button', { name: 'Precision' }).click();
  await page.getByRole('button', { name: 'Clear the loop' }).click();
  await expect(saveLoop(page)).toBeDisabled();
  await page.keyboard.press('s');
  await expect(nameField(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(2);
});

test('a Saved loop can be renamed later', async ({ page }) => {
  await openSeededSong(page, true);
  await saveLoop(page).click();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Rename Loop 1' }).click();
  await page.keyboard.type('Bridge fill');
  await page.keyboard.press('Enter');
  await expect(row(page, 'Bridge fill')).toBeFocused();

  await page.reload();
  await expect(row(page, 'Bridge fill')).toHaveAttribute('aria-pressed', 'true');
});

test('switching to Mono keeps the Saved loops and the Loop region as they are now', async ({ page }) => {
  await openSeededSong(page, true);
  await page.getByRole('button', { name: 'Precision' }).click();
  await setLoopStart(page, '0.25');
  await saveLoop(page).click();
  await page.keyboard.press('Escape');

  await page.getByRole('switch', { name: 'Mono' }).click();
  // The playhead moves to the loop start once the Song has reloaded.
  await expect(timecode(page)).toHaveText('0:00.25');
  await expect(row(page, 'Loop 1')).toHaveAttribute('aria-pressed', 'true');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('Saved loops can be saved and picked', async ({ page }) => {
    await openSeededSong(page, true);
    await saveLoop(page).tap();
    await nameField(page).fill('Fill');
    await nameField(page).press('Enter');
    await loopToggle(page).tap();

    await row(page, 'Fill').tap();
    await expect(loopToggle(page)).toHaveText(/Loop on/);
    await expect(timecode(page)).toHaveText('0:00.50');
  });
});
