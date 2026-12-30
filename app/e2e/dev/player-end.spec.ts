import { expect, test } from '@playwright/test';
import { openSeededSong } from './seedSong.ts';

// The real Player at the end of a Song.

test('playback stops at the end of the Song, and Play starts it over', async ({ page }) => {
  await openSeededSong(page);
  const play = page.getByRole('button', { name: 'Play', exact: true });
  const pause = page.getByRole('button', { name: 'Pause', exact: true });

  await play.click();
  await expect(pause).toBeVisible();
  await expect(play).toBeVisible({ timeout: 5000 });

  // Starts over rather than stopping again on the spot, then ends again.
  await play.click();
  await page.waitForTimeout(500);
  await expect(pause).toBeVisible();
  await expect(play).toBeVisible({ timeout: 5000 });
});

test('a loop reaching the end of the Song keeps playing', async ({ page }) => {
  await openSeededSong(page, true);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.waitForTimeout(3500);
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
});

test('playback stops at the end of the Song in a hidden tab', async ({ page }) => {
  // A hidden tab gets no animation frames. Playwright can't hide one, so this
  // withholds the frames instead.
  await page.addInitScript(() => {
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => request(time => {
      if (!('framesWithheld' in window)) callback(time);
    });
  });
  await openSeededSong(page);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.evaluate(() => Object.assign(window, { framesWithheld: true }));

  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible({ timeout: 5000 });
  await expect(page.locator('.dock-timecode-now')).toHaveText('0:01.50');
});
