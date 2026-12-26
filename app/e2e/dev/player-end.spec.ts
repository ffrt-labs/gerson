import { expect, test, type Page } from '@playwright/test';
import type { Role, Song } from '../../src/domain/types.ts';

// The real Player at the end of a Song. Seeds the Library with the committed
// 1.5 s fixture stems through the app's own storage modules (the dev server
// serves them as ES modules), so it needs no separation model.

const SONG_ID = 'song-end-fixture';

async function openSeededSong(page: Page, loopEnabled = false) {
  await page.goto('/');
  await page.evaluate(async ({ id, loopEnabled }) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { putSong } = await load('/src/storage/db.ts');
    const { writeStem, stemPath, peaksPath } = await load('/src/storage/opfs.ts');
    const { encodePcm } = await load('/src/codec/flac.ts');
    const { defaultPracticeState, ROLES } = await load('/src/domain/types.ts');

    const ctx = new OfflineAudioContext(2, 1, 44100);
    const stems: Partial<Song['stems']> = {};
    let durationSec = 0;
    for (const role of ROLES as Role[]) {
      const bytes = await (await fetch(`/fixtures/stems/${role}.wav`)).arrayBuffer();
      const audio = await ctx.decodeAudioData(bytes);
      durationSec = audio.duration;
      const left = audio.getChannelData(0);
      const right = audio.getChannelData(audio.numberOfChannels - 1);
      await writeStem(id, role, await encodePcm([left, right]));
      stems[role] = { path: stemPath(id, role), peaksPath: peaksPath(id, role) } as Song['stems'][Role];
    }
    await putSong({
      id,
      title: 'Song end',
      durationSec,
      sampleRate: 44100,
      createdAt: Date.now(),
      recording: {} as Song['recording'],
      stems: stems as Song['stems'],
      practice: { ...defaultPracticeState(), loop: loopEnabled ? { startSec: 0.5, endSec: durationSec } : null, loopEnabled },
    });
  }, { id: SONG_ID, loopEnabled });
  await page.goto(`/player/${SONG_ID}`);
}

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
