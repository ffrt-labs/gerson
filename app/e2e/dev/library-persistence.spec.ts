import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

// Imports the committed fixture stems through the Library's own file picker
// and checks the Song survives a reload: its catalogue row (IndexedDB) and
// its stem audio (OPFS), which the Player needs before it offers Play.
//
// A stem set rather than the single clip: one file goes to separation, which
// stops at the model-download consent without the 80 MB model, so it never
// reaches the Library as a Song.

const TITLE = 'Fixture Song';
const ROLES = ['vocals', 'drums', 'bass', 'other'] as const;

const stems = ROLES.map((role) => ({
  name: `${TITLE} - ${role}.wav`,
  mimeType: 'audio/wav',
  buffer: readFileSync(
    fileURLToPath(new URL(`../../public/fixtures/stems/${role}.wav`, import.meta.url)),
  ),
}));

test('an imported song is still in the Library after a reload', async ({ page }) => {
  await page.goto('/');

  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add a song' }).click();
  await (await chooser).setFiles(stems);

  const mapping = page.getByRole('dialog', { name: 'Assign stem roles' });
  await mapping.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();

  await page.getByRole('link', { name: 'Back to the library' }).click();
  const openSong = page.getByRole('button', { name: `Open ${TITLE}` });
  await expect(openSong).toBeVisible();

  await page.reload();
  await expect(openSong).toBeVisible();

  await openSong.click();
  await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
});
