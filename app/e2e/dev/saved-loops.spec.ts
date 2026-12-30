import { expect, test, type Page } from '@playwright/test';
import { caption, differs, loopEnd, loopStart, loopToggle, nameField, row, rows, saveButton, saveLoop, timecode } from './playerPage.ts';
import { openSeededSong, storedSong } from './seedSong.ts';

// Saved loops in the real Player. The seeded Song predates them: it has a
// Loop region from 0.5 s to its end (1.5 s) and no Saved loops.

const storedNames = async (page: Page) => (await storedSong(page)).savedLoops?.loops.map(loop => loop.name);

test('save the Loop region, reopen the Song and pick it', async ({ page }) => {
  await openSeededSong(page, true);
  await expect(saveButton(page)).toBeEnabled();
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
  await loopStart(page).fill('0.25');
  await expect(row(page, 'Slow \\[1\\] l')).toContainText('0:00.50');
  await expect(row(page, 'Slow \\[1\\] l')).toHaveAttribute('aria-pressed', 'true');
  await saveLoop(page);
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
  await expect(saveButton(page)).toBeDisabled();
  await page.keyboard.press('s');
  await expect(nameField(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(2);
});

test('S is listed with the other shortcuts', async ({ page }) => {
  await openSeededSong(page, true);
  // Beside its own button, and in the one place that lists them all.
  await expect(saveButton(page)).toHaveText(/Save loop\s*S$/);
  await page.getByRole('button', { name: 'Precision' }).click();
  await expect(page.getByText(/^Space play/)).toHaveText(/ · L loop · S save loop · /);
});

test('the shortcuts work right after a slider is used, and the arrows still move it', async ({ page }) => {
  await openSeededSong(page, true);
  const sliders = page.getByRole('slider');
  await expect(sliders).toHaveCount(6); // four Stem levels, Tempo and Volume
  for (const [index, slider] of (await sliders.all()).entries()) {
    await slider.focus();
    const before = Number(await slider.inputValue());
    await page.keyboard.press('ArrowLeft');
    expect(Number(await slider.inputValue())).toBeLessThan(before);
    // The arrows moved the slider alone, not the Loop region with it.
    await expect(caption(page)).toHaveText(/0:00\.50.*0:01\.50/);
    await page.keyboard.press('l');
    await expect(loopToggle(page)).toHaveText(index % 2 === 0 ? /Loop$/ : /Loop on/);
  }

  await page.keyboard.press('s');
  await expect(rows(page)).toHaveCount(1);
  await expect(nameField(page)).toHaveValue('Loop 1');
});

test('the picked Saved loop shows as much of its name as the others', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 960 });
  await openSeededSong(page, true);
  await saveLoop(page, 'Bass walk-up');
  await page.getByRole('textbox', { name: /Note/ }).fill('Key: E minor');
  await expect(row(page, 'Bass walk-up')).toHaveAttribute('aria-pressed', 'true');
  await expect(row(page, 'Bass walk-up')).toContainText('Note');

  const name = page.locator('.saved-loop--picked .saved-loop-name');
  expect(await name.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  // Being picked is not shown by colour alone.
  await expect(page.locator('.saved-loop--picked .saved-loop-picked-icon')).toBeVisible();
});

test('a Saved loop can be renamed later', async ({ page }) => {
  await openSeededSong(page, true);
  await saveLoop(page);

  await page.getByRole('button', { name: 'Rename Loop 1' }).click();
  await page.keyboard.type('Bridge fill');
  await page.keyboard.press('Enter');
  await expect(row(page, 'Bridge fill')).toBeFocused();
  await expect.poll(() => storedNames(page)).toEqual(['Bridge fill']);

  await page.reload();
  await expect(row(page, 'Bridge fill')).toHaveAttribute('aria-pressed', 'true');
});

// The hit targets a design floor applies to, and the ring every control has.
async function expectNameField(page: Page, minHeightPx: number) {
  await saveLoop(page);
  const before = (await rows(page).boundingBox())!;
  await page.getByRole('button', { name: 'Rename Loop 1' }).click();
  expect((await nameField(page).boundingBox())!.height).toBeGreaterThanOrEqual(minHeightPx);
  await expect(nameField(page)).toHaveCSS('outline-style', 'solid');
  await expect(nameField(page)).toHaveCSS('outline-offset', '2px');
  // Opening it moves nothing below, and the list cuts nothing off the ring.
  expect(await rows(page).boundingBox()).toEqual(before);
  const field = (await nameField(page).boundingBox())!;
  expect(field.y - before.y).toBeGreaterThanOrEqual(4);
  expect(before.y + before.height - field.y - field.height).toBeGreaterThanOrEqual(4);
}

test('the name field is big enough to hit and shows its focus', async ({ page }) => {
  await openSeededSong(page, true);
  await expectNameField(page, 38);
  await page.keyboard.press('Enter');
  const note = page.getByRole('textbox', { name: 'Note on Loop 1' });
  await note.focus();
  await expect(note).toHaveCSS('outline-style', 'solid');
});

test.describe('a name typed without Enter', () => {
  const waysOut: [string, (page: Page) => Promise<unknown>][] = [
    ['reloading', page => page.reload()],
    ['going back in the browser', async page => {
      await page.goBack();
      await page.getByRole('button', { name: 'Open Song end' }).click();
    }],
    ['leaving for the library', async page => {
      await page.getByRole('link', { name: 'Back to the library' }).click();
      await page.getByRole('button', { name: 'Open Song end' }).click();
    }],
  ];

  // Opened from the Library, so that going back stays inside the app.
  async function openFromLibrary(page: Page) {
    await openSeededSong(page, true);
    await page.getByRole('link', { name: 'Back to the library' }).click();
    await page.getByRole('button', { name: 'Open Song end' }).click();
    await saveButton(page).click();
    await expect.poll(() => storedNames(page)).toEqual(['Loop 1']);
  }

  for (const [name, leaveAndReturn] of waysOut) {
    test(`survives ${name}`, async ({ page }) => {
      await openFromLibrary(page);
      await page.keyboard.type('Bridge fill');
      await leaveAndReturn(page);

      await expect(row(page, 'Bridge fill')).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => storedNames(page)).toEqual(['Bridge fill']);
    });
  }

  test('is gone for good after Escape', async ({ page }) => {
    await openFromLibrary(page);
    await page.keyboard.type('Bridge fill');
    await page.keyboard.press('Escape');
    await expect(row(page, 'Loop 1')).toBeFocused();

    await page.reload();
    await expect(row(page, 'Loop 1')).toHaveAttribute('aria-pressed', 'true');
    expect(await storedNames(page)).toEqual(['Loop 1']);
  });
});

test('switching to Mono keeps the Saved loops and the Loop region as they are now', async ({ page }) => {
  await openSeededSong(page, true);
  await page.getByRole('button', { name: 'Precision' }).click();
  await loopStart(page).fill('0.25');
  await saveLoop(page);

  await page.getByRole('switch', { name: 'Mono' }).click();
  // The playhead moves to the loop start once the Song has reloaded.
  await expect(timecode(page)).toHaveText('0:00.25');
  await expect(row(page, 'Loop 1')).toHaveAttribute('aria-pressed', 'true');
});

test.describe('while switching to Mono reloads the Song', () => {
  // Starts the reload and holds it at its first read of a Stem. The function
  // this returns lets it finish, and waits until it has.
  async function holdMonoReload(page: Page) {
    // A reload moves the playhead to the loop start: put it somewhere else.
    await page.getByLabel('Jump to, in seconds').fill('1.2');
    await page.getByRole('button', { name: 'Go', exact: true }).click();
    await expect(timecode(page)).toHaveText('0:01.20');
    await page.evaluate(() => {
      const getFile = FileSystemFileHandle.prototype.getFile;
      const released = new Promise<void>(resolve => {
        (globalThis as Record<string, unknown>).__releaseReload = resolve;
      });
      FileSystemFileHandle.prototype.getFile = async function () {
        await released;
        return getFile.call(this);
      };
    });
    await page.getByRole('switch', { name: 'Mono' }).click();
    return async () => {
      await expect(timecode(page)).toHaveText('0:01.20');
      await page.evaluate(() => (globalThis as unknown as { __releaseReload(): void }).__releaseReload());
      await expect(timecode(page)).not.toHaveText('0:01.20');
    };
  }

  test('a Saved loop picked meanwhile stays the Loop region', async ({ page }) => {
    await openSeededSong(page, true);
    await saveLoop(page);
    await page.getByRole('button', { name: 'Precision' }).click();
    await loopStart(page).fill('0.25');
    await saveLoop(page);

    const release = await holdMonoReload(page);
    await row(page, 'Loop 1').click();
    await release();

    await expect(timecode(page)).toHaveText('0:00.50');
    await expect(loopStart(page)).toHaveValue('0.50');
    await expect(row(page, 'Loop 1')).toHaveAttribute('aria-pressed', 'true');
    await expect(differs(page)).toHaveCount(0);
  });

  test('every other change made meanwhile stays, and is what plays', async ({ page }) => {
    await openSeededSong(page, true);
    await page.getByRole('button', { name: 'Precision' }).click();
    const tempo = page.getByRole('slider', { name: /tempo/i });
    const level = page.locator('.stem-card').first().getByRole('slider');
    const mute = page.getByRole('button', { name: 'Mute' }).last();
    await loopToggle(page).click();

    const release = await holdMonoReload(page);
    await loopToggle(page).click();
    await loopEnd(page).fill('0.75');
    await tempo.fill('0.7');
    await level.fill('0.4');
    await mute.click();
    await release();

    await expect(timecode(page)).toHaveText('0:00.50');
    await expect(loopToggle(page)).toHaveText(/Loop on/);
    await expect(loopEnd(page)).toHaveValue('0.75');
    await expect(tempo).toHaveValue('0.7');
    await expect(level).toHaveValue('0.4');
    await expect(mute).toHaveAttribute('aria-pressed', 'true');
    expect((await storedSong(page)).practice).toMatchObject({
      tempo: 0.7,
      loop: { startSec: 0.5, endSec: 0.75 },
      loopEnabled: true,
      stems: { vocals: { gain: 0.4 }, other: { muted: true } },
    });

    // Long enough to run past 0.75 s, had the reloaded Song not known of it.
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    const furthest = await page.evaluate(async () => {
      let max = 0;
      for (const end = performance.now() + 1500; performance.now() < end;) {
        await new Promise(requestAnimationFrame);
        max = Math.max(max, Number(document.querySelector('.dock-timecode-now')!.textContent!.split(':')[1]));
      }
      return max;
    });
    expect(furthest).toBeGreaterThan(0.6);
    expect(furthest).toBeLessThanOrEqual(0.76);
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('the name field is big enough for a finger', async ({ page }) => {
    await openSeededSong(page, true);
    await expectNameField(page, 44);
  });

  test('Saved loops can be saved and picked', async ({ page }) => {
    await openSeededSong(page, true);
    await saveButton(page).tap();
    await nameField(page).fill('Fill');
    await nameField(page).press('Enter');
    await loopToggle(page).tap();

    await row(page, 'Fill').tap();
    await expect(loopToggle(page)).toHaveText(/Loop on/);
    await expect(timecode(page)).toHaveText('0:00.50');
  });
});
