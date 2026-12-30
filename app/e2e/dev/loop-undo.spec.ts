import { expect, test, type Page } from '@playwright/test';
import { caption, dragLane, loopStart, loopToggle, panel, row, rows, saveLoop } from './playerPage.ts';
import { openSeededSong } from './seedSong.ts';

// Deleting a Saved loop, and the notice that takes back a lost one. The
// seeded Song lasts 1.5 s and has an unsaved Loop region from 0.5 s to its
// end.

const SEEDED = /0:00\.50.*0:01\.50/;

const deleteButton = (page: Page, name: string) => page.getByRole('button', { name: `Delete ${name}` });
const notice = (page: Page) => page.getByRole('status').filter({ hasText: 'Undo' });
const clearButton = (page: Page) => page.getByRole('button', { name: 'Clear the loop' });
const undo = (page: Page) => page.getByRole('button', { name: 'Undo' });

test('deleting the picked Saved loop keeps its region looping, and Undo picks it again', async ({ page }) => {
  await openSeededSong(page, true);
  await saveLoop(page, 'Fill');
  await saveLoop(page, 'Twin');
  await row(page, 'Fill').click();

  await deleteButton(page, 'Fill').click();
  await expect(rows(page)).toHaveText([/Twin/]);
  await expect(row(page, 'Twin')).toHaveAttribute('aria-pressed', 'false');
  await expect(notice(page)).toContainText('Deleted “Fill”');
  await expect(caption(page)).toHaveText(SEEDED);
  await expect(loopToggle(page)).toHaveText(/Loop on/);

  await undo(page).click();
  await expect(notice(page)).toHaveCount(0);
  await expect(rows(page)).toHaveText([/Fill/, /Twin/]);
  await expect(row(page, 'Fill')).toHaveAttribute('aria-pressed', 'true');

  // What is stored agrees, for the undo and then for a deletion let stand.
  await page.reload();
  await expect(row(page, 'Fill')).toHaveAttribute('aria-pressed', 'true');
  await deleteButton(page, 'Fill').click();
  await page.reload();
  await expect(rows(page)).toHaveText([/Twin/]);
});

test('Undo of a deletion leaves a Loop region changed since as it is', async ({ page }) => {
  await openSeededSong(page, true);
  await saveLoop(page, 'Fill');
  await deleteButton(page, 'Fill').click();
  await page.keyboard.press('ArrowLeft');
  await expect(caption(page)).toHaveText(/0:00\.49/);

  await undo(page).click();
  await expect(row(page, 'Fill')).toContainText('0:00.50');
  await expect(row(page, 'Fill')).toHaveAttribute('aria-pressed', 'false');
  await expect(caption(page)).toHaveText(/0:00\.49/);
});

test('drawing over an unsaved Loop region offers it back once the drag ends', async ({ page }) => {
  await openSeededSong(page, true);
  await loopToggle(page).click();
  await expect(loopToggle(page)).toHaveText(/Loop$/);

  await dragLane(page, 0.1, 0.4, { release: false });
  await expect(caption(page)).toHaveText(/0:00\.10.*0:00\.(39|40)/);
  await expect(notice(page)).toHaveCount(0);
  await page.mouse.up();
  await expect(notice(page)).toContainText('Loop replaced');

  // Back to how it was before the drag: looping was off. A change made
  // elsewhere in the meantime stays.
  await page.getByRole('button', { name: 'Mute' }).first().click();
  await undo(page).click();
  await expect(caption(page)).toHaveText(SEEDED);
  await expect(loopToggle(page)).toHaveText(/Loop$/);
  await expect(page.getByRole('button', { name: 'Mute' }).first()).toHaveAttribute('aria-pressed', 'true');

  await page.reload();
  await expect(caption(page)).toHaveText(SEEDED);
});

test('picking a Saved loop over an unsaved Loop region offers it back', async ({ page }) => {
  await openSeededSong(page, true);
  await saveLoop(page, 'Fill');
  await saveLoop(page, 'Twin');

  // Both are saved, so nothing is lost by picking or by drawing.
  await row(page, 'Fill').click();
  await dragLane(page, 0.1, 0.4);
  await expect(caption(page)).not.toHaveText(SEEDED);
  await expect(notice(page)).toHaveCount(0);
  const drawn = await caption(page).innerText();

  await row(page, 'Fill').click();
  await expect(caption(page)).toHaveText(SEEDED);
  await expect(notice(page)).toContainText('Loop replaced');
  await undo(page).click();
  await expect(caption(page)).toHaveText(drawn, { useInnerText: true });
  await expect(row(page, 'Fill')).toHaveAttribute('aria-pressed', 'false');
});

test('a saved Loop region typed back in as it is shown is not lost', async ({ page }) => {
  await openSeededSong(page, true);
  await saveLoop(page, 'Fill');
  await dragLane(page, 0.1234, 0.4);
  await saveLoop(page, 'Dragged');
  await page.getByRole('button', { name: 'Precision' }).click();
  const start = page.getByLabel('Loop start in seconds');
  const shown = await start.inputValue();
  await start.fill('0.2');
  await start.fill(shown);

  await row(page, 'Fill').click();
  await expect(caption(page)).toHaveText(SEEDED);
  await expect(notice(page)).toHaveCount(0);
});

test('clearing an unsaved Loop region offers it back', async ({ page }) => {
  await openSeededSong(page, true);
  await page.getByRole('button', { name: 'Precision' }).click();
  await clearButton(page).click();
  await expect(caption(page)).toHaveCount(0);
  await expect(notice(page)).toContainText('Loop cleared');

  await undo(page).click();
  await expect(caption(page)).toHaveText(SEEDED);
  await expect(loopToggle(page)).toHaveText(/Loop on/);
  await page.reload();
  await expect(caption(page)).toHaveText(SEEDED);
});

test('Undo of a cleared Loop region leaves looping off if it was off', async ({ page }) => {
  await openSeededSong(page, true);
  await loopToggle(page).click();
  await page.getByRole('button', { name: 'Precision' }).click();
  await clearButton(page).click();
  await undo(page).click();
  await expect(caption(page)).toHaveText(SEEDED);
  await expect(loopToggle(page)).toHaveText(/Loop$/);
});

test('clearing a Saved loop loses nothing, but clearing an adjusted one does', async ({ page }) => {
  await openSeededSong(page, true);
  await saveLoop(page, 'Fill');
  await page.getByRole('button', { name: 'Precision' }).click();
  await clearButton(page).click();
  await expect(caption(page)).toHaveCount(0);
  await expect(notice(page)).toHaveCount(0);

  await row(page, 'Fill').click();
  await loopStart(page).fill('0.7');
  await clearButton(page).click();
  await expect(notice(page)).toContainText('Loop cleared');
  // The Saved loop it was adjusted from is the picked one again.
  await undo(page).click();
  await expect(caption(page)).toHaveText(/0:00\.70/);
  await expect(row(page, 'Fill')).toHaveAttribute('aria-pressed', 'true');
  await expect(row(page, 'Fill')).toContainText('0:00.50');
});

test('resizing, moving and nudging an unsaved Loop region is no replacement', async ({ page }) => {
  await openSeededSong(page, true);
  await dragLane(page, 0.5, 0.8); // its start edge
  await expect(caption(page)).toHaveText(/0:00\.(79|80).*0:01\.50/);
  await dragLane(page, 1.1, 0.9); // its middle
  await expect(caption(page)).toHaveText(/0:00\.(59|60).*0:01\.(29|30)/);
  const moved = await caption(page).innerText();
  await page.keyboard.press('ArrowRight');
  await expect(caption(page)).not.toHaveText(moved, { useInnerText: true });
  await expect(notice(page)).toHaveCount(0);
});

test('a newer notice replaces an older one, and the last goes away by itself', async ({ page }) => {
  await openSeededSong(page, true);
  await saveLoop(page, 'Fill');
  await saveLoop(page, 'Twin');
  await deleteButton(page, 'Fill').click();
  await expect(notice(page)).toContainText('Deleted “Fill”');
  await deleteButton(page, 'Twin').click();
  await expect(notice(page)).toHaveCount(1);
  await expect(notice(page)).toContainText('Deleted “Twin”');

  await expect(notice(page)).toHaveCount(0, { timeout: 12_000 });
  await expect(rows(page)).toHaveCount(0);
});

test('delete and undo from the keyboard alone', async ({ page }) => {
  await openSeededSong(page, true);
  // The live region is there before the notice, or it would not be announced.
  await expect(page.locator('.notice-region')).toHaveAttribute('role', 'status');
  await saveLoop(page, 'Fill');
  await saveLoop(page, 'Twin');

  await deleteButton(page, 'Fill').focus();
  await page.keyboard.press('Enter');
  // The deleted row took its focus with it, so the panel gets it.
  await expect(panel(page)).toBeFocused();

  for (let i = 0; i < 40 && !(await undo(page).evaluate(el => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(undo(page)).toBeFocused();
  // It waits while Undo has focus.
  await page.waitForTimeout(9_000);
  await page.keyboard.press('Enter');
  await expect(rows(page)).toHaveCount(2);
  await expect(notice(page)).toHaveCount(0);
  // Focus goes back to the control before Undo, not to the top of the page.
  await expect(page.locator('.stem-card').last().getByRole('button').last()).toBeFocused();
});

test('deleting a Song warns about its Saved loops', async ({ page }) => {
  await openSeededSong(page, true);
  await saveLoop(page, 'Fill');
  await saveLoop(page, 'Twin');
  await page.getByRole('link', { name: 'Back to the library' }).click();

  let asked = '';
  page.once('dialog', dialog => {
    asked = dialog.message();
    void dialog.dismiss();
  });
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  expect(asked).toContain('This also deletes 2 saved loops and their notes');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('the notice sits clear of the transport controls', async ({ page }) => {
    await openSeededSong(page, true);
    await saveLoop(page, 'A rather long name for one small drum fill');
    await deleteButton(page, 'A rather long name for one small drum fill').tap();

    const clear = async (below: string) => {
      const box = (await page.locator('.notice').boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
      expect(box.y + box.height).toBeLessThanOrEqual((await page.locator(below).boundingBox())!.y);
    };
    await clear('.dock');
    await page.getByRole('button', { name: 'Precision' }).tap();
    await page.waitForTimeout(300); // the drawer slides in
    await clear('.precision');

    await undo(page).tap();
    await expect(rows(page)).toHaveCount(1);
  });

  test('the notice is on screen after clearing, however far down the drawer is scrolled', async ({ page }) => {
    await openSeededSong(page, true);
    await page.getByRole('button', { name: 'Precision' }).tap();
    await clearButton(page).scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await clearButton(page).tap();
    await expect(notice(page).locator('.notice')).toBeInViewport({ ratio: 1 });

    await undo(page).tap();
    await expect(loopStart(page)).toHaveValue(/^0\.50?$/);
  });
});
