import { expect, test, type Page } from '@playwright/test';
import { openSeededSong } from './seedSong.ts';

// Notes on Saved loops in the real Player. The seeded Song has a Loop region
// from 0.5 s to its end (1.5 s) and no Saved loops.

const panel = (page: Page) => page.getByRole('region', { name: 'Saved loops' });
const row = (page: Page, name: string) => panel(page).getByRole('button', { name: new RegExp(`^${name} `) });
const note = (page: Page, name: string) => page.getByRole('textbox', { name: `Note on ${name}` });
const copyNotes = (page: Page) => page.getByRole('button', { name: 'Copy all notes' });

const TAB = '  e|--0--3--|\nB|--1-----|  \n\n\\tempo 90 . :4 0.1 3.1';

// Two Saved loops: "Loop 2" starts at 0.25 s and is the one picked.
async function openWithTwoLoops(page: Page) {
  await openSeededSong(page, true);
  await saveLoop(page);
  await page.getByRole('button', { name: 'Precision' }).click();
  await page.getByLabel('Loop start in seconds').fill('0.25');
  await saveLoop(page);
  await page.getByRole('button', { name: 'Precision' }).click();
  await expect(row(page, 'Loop 2')).toHaveAttribute('aria-pressed', 'true');
}

async function saveLoop(page: Page) {
  await page.getByRole('button', { name: 'Save loop' }).click();
  await page.keyboard.press('Escape');
}

test('each Saved loop opens its own Note, stored exactly as typed', async ({ page }) => {
  await openSeededSong(page, true);
  await expect(page.getByRole('textbox', { name: /^Note on/ })).toHaveCount(0);
  await openWithTwoLoops(page);
  await expect(note(page, 'Loop 2')).toHaveValue('');
  await expect(row(page, 'Loop 2')).not.toContainText('Note');

  await note(page, 'Loop 2').fill(TAB);
  await expect(row(page, 'Loop 2')).toContainText('Note');
  await expect(row(page, 'Loop 1')).not.toContainText('Note');

  await row(page, 'Loop 1').click();
  await expect(note(page, 'Loop 1')).toHaveValue('');
  await page.reload();
  await expect(note(page, 'Loop 1')).toHaveValue('');
  await row(page, 'Loop 2').click();
  await expect(note(page, 'Loop 2')).toHaveValue(TAB);
});

test('the Note stays open while the Loop region is adjusted', async ({ page }) => {
  await openSeededSong(page, true);
  await saveLoop(page);
  await note(page, 'Loop 1').fill('Am');
  await page.getByRole('button', { name: 'Precision' }).click();
  await page.getByLabel('Loop start in seconds').fill('0.25');
  await expect(note(page, 'Loop 1')).toHaveValue('Am');
});

test('tab lines keep their columns and scroll sideways instead of wrapping', async ({ page }) => {
  await openWithTwoLoops(page);
  await note(page, 'Loop 2').fill(`e|${'-'.repeat(400)}|`);

  const layout = await note(page, 'Loop 2').evaluate((el: HTMLTextAreaElement) => {
    const context = document.createElement('canvas').getContext('2d')!;
    const { fontSize, fontFamily } = getComputedStyle(el);
    context.font = `${fontSize} ${fontFamily}`;
    return {
      narrow: context.measureText('iiii').width,
      wide: context.measureText('MMMM').width,
      scrollsSideways: el.scrollWidth > el.clientWidth,
      wrapped: el.scrollHeight > el.clientHeight,
      pageScrolls: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
  });
  expect(layout.narrow).toBe(layout.wide);
  expect(layout).toMatchObject({ scrollsSideways: true, wrapped: false, pageScrolls: false });
});

test('Player shortcuts do nothing while a Note is typed', async ({ page }) => {
  await openWithTwoLoops(page);
  await note(page, 'Loop 2').click();
  await page.keyboard.type('sSlL[ ]1234');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('x');

  await expect(note(page, 'Loop 2')).toHaveValue('sSlL[ ]12x34');
  await expect(panel(page).getByRole('listitem')).toHaveCount(2);
  await expect(row(page, 'Loop 2')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /^Loop on$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  for (const mute of await page.getByRole('button', { name: 'Mute' }).all()) {
    await expect(mute).toHaveAttribute('aria-pressed', 'false');
  }
});

test.describe('text typed just before', () => {
  test('picking another Saved loop is kept', async ({ page }) => {
    await openWithTwoLoops(page);
    await note(page, 'Loop 2').click();
    await page.keyboard.type('first');
    await row(page, 'Loop 1').click();
    await note(page, 'Loop 1').click();
    await page.keyboard.type('second');
    await row(page, 'Loop 2').click();

    await expect(note(page, 'Loop 2')).toHaveValue('first');
    await page.reload();
    await expect(note(page, 'Loop 2')).toHaveValue('first');
    await row(page, 'Loop 1').click();
    await expect(note(page, 'Loop 1')).toHaveValue('second');
  });

  test('leaving the Song is kept, along with a tempo change', async ({ page }) => {
    await openWithTwoLoops(page);
    await page.getByRole('slider', { name: /tempo/i }).fill('0.7');
    await note(page, 'Loop 2').click();
    await page.keyboard.type('Dorian');
    await page.getByRole('link', { name: 'Back to the library' }).click();
    await page.getByRole('button', { name: 'Open Song end' }).click();

    await expect(note(page, 'Loop 2')).toHaveValue('Dorian');
    await expect(page.getByRole('slider', { name: /tempo/i })).toHaveValue('0.7');
  });

  test('closing the page is kept', async ({ page, context }) => {
    await openWithTwoLoops(page);
    const url = page.url();
    await note(page, 'Loop 2').click();
    await page.keyboard.type('pull-off');
    await page.close();

    const reopened = await context.newPage();
    await reopened.goto(url);
    await expect(note(reopened, 'Loop 2')).toHaveValue('pull-off');
  });

  test('closing the page is kept even when no write to the Song got through', async ({ page, context }) => {
    await openWithTwoLoops(page);
    const url = page.url();
    // From here on the page's own reads never answer, as if it closed first.
    await page.evaluate(() => {
      IDBObjectStore.prototype.get = () => ({}) as IDBRequest;
    });
    await note(page, 'Loop 2').click();
    await page.keyboard.type('pull-off');
    await page.close();

    const reopened = await context.newPage();
    await reopened.goto(url);
    await expect(note(reopened, 'Loop 2')).toHaveValue('pull-off');
  });
});

test.describe('copying all Notes', () => {
  test('puts every Saved loop on the clipboard and says so', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openSeededSong(page, true);
    await expect(copyNotes(page)).toBeDisabled();
    await openWithTwoLoops(page);
    await row(page, 'Loop 1').click();
    await note(page, 'Loop 1').fill(TAB);
    await copyNotes(page).click();

    await expect(page.getByRole('status').getByText('Notes copied')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      `Song end\n\nLoop 2 (0:00.25 to 0:01.50)\n\nLoop 1 (0:00.50 to 0:01.50)\n${TAB}\n`,
    );
  });

  test('says when the browser refuses', async ({ page }) => {
    await openWithTwoLoops(page);
    await page.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
    });
    await copyNotes(page).click();
    await expect(page.getByRole('status').getByText('Couldn’t copy')).toBeVisible();
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('a Note can be read and edited', async ({ page }) => {
    await openSeededSong(page, true);
    await page.getByRole('button', { name: 'Save loop' }).tap();
    await page.keyboard.press('Enter');
    await note(page, 'Loop 1').tap();
    await page.keyboard.type('Am\nG');
    await page.reload();

    await row(page, 'Loop 1').tap();
    await expect(note(page, 'Loop 1')).toHaveValue('Am\nG');
    await expect(copyNotes(page)).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});
