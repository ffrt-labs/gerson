import type { Page } from '@playwright/test';
import type { Role, Song } from '../../src/domain/types.ts';

// Seeds the Library with the committed 1.5 s fixture stems through the app's
// own storage modules (the dev server serves them as ES modules) and opens
// the Player on it, so it needs no separation model.

const SONG_ID = 'song-end-fixture';

export async function openSeededSong(page: Page, loopEnabled = false) {
  await page.goto('/');
  await page.evaluate(async ({ id, loopEnabled }) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { putSong } = await load('/src/storage/db.ts');
    const { writeRecording, writeStem, stemPath, peaksPath } = await load('/src/storage/opfs.ts');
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
    // The Library drops a Song whose Recording is missing, so it needs a real
    // file; any audio will do.
    const recordingBytes = new Uint8Array(await (await fetch('/fixtures/stems/other.wav')).arrayBuffer());
    await putSong({
      id,
      title: 'Song end',
      durationSec,
      sampleRate: 44100,
      createdAt: Date.now(),
      recording: {
        path: await writeRecording(id, recordingBytes),
        bytes: recordingBytes.byteLength,
        mimeType: 'audio/wav',
        origin: 'uploaded',
      } satisfies Song['recording'],
      stems: stems as Song['stems'],
      practice: { ...defaultPracticeState(), loop: loopEnabled ? { startSec: 0.5, endSec: durationSec } : null, loopEnabled },
    });
  }, { id: SONG_ID, loopEnabled });
  await page.goto(`/player/${SONG_ID}`);
}

/** The seeded Song as it is stored now. */
export function storedSong(page: Page): Promise<Song> {
  return page.evaluate(async id => {
    const path = '/src/storage/db.ts';
    const { getSong } = await import(/* @vite-ignore */ path);
    return getSong(id);
  }, SONG_ID);
}
