import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { MODEL_FILENAME } from '../../src/separation/modelFile.ts';

// Separation end to end (#104): add the committed 3 s fixture clip in the
// Library, consent to the model download, let the real demucs WASM worker
// split it, and check the four stems it wrote to OPFS are not silent.
//
// The ~80 MB model is gitignored. Without it at public/model/ this skips; CI
// downloads it, checks its SHA-256 and caches it (see the e2e job).

const MODEL_PATH = fileURLToPath(new URL(`../../public/model/${MODEL_FILENAME}`, import.meta.url));
const CLIP_PATH = fileURLToPath(new URL('../../public/fixtures/clip.wav', import.meta.url));

// -80 dBFS. The stems are 16-bit FLAC, so a silent one decodes to exact zeros.
const SILENCE_RMS = 1e-4;

// File-level, so it skips before a browser is launched.
test.skip(
  !existsSync(MODEL_PATH),
  `Separation model absent: put ${MODEL_FILENAME} in app/public/model/ (see scripts/check-model.mjs)`,
);

test('separating the fixture clip yields four non-silent stems', async ({ page }) => {
  // CPU inference in WASM, plus an 80 MB download and SHA-256 in the page.
  test.setTimeout(10 * 60_000);

  page.on('pageerror', (err) => console.log(`[pageerror] ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log(`[console.error] ${msg.text()}`);
  });

  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles(CLIP_PATH);

  const modal = page.getByRole('dialog', { name: 'Separation model download' });
  await modal.getByRole('button', { name: 'Download' }).click();
  // Closes once the download is verified and the clip is queued.
  await expect(modal).toBeHidden({ timeout: 3 * 60_000 });

  const started = Date.now();
  await expect(page.getByRole('button', { name: 'Open clip' })).toBeVisible({ timeout: 8 * 60_000 });
  const seconds = (Date.now() - started) / 1000;
  console.log(`separation wall time: ${seconds.toFixed(1)} s`);
  test.info().annotations.push({ type: 'separation wall time', description: `${seconds.toFixed(1)} s` });

  const rms = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const stems = await root.getDirectoryHandle('stems');
    const songs: FileSystemDirectoryHandle[] = [];
    for await (const handle of stems.values()) {
      if (handle.kind === 'directory') songs.push(handle);
    }
    if (songs.length !== 1) throw new Error(`expected one song's stems in OPFS, found ${songs.length}`);

    const out: Record<string, number> = {};
    for await (const handle of songs[0].values()) {
      if (handle.kind !== 'file' || !handle.name.endsWith('.flac')) continue;
      const bytes = await (await handle.getFile()).arrayBuffer();
      const audio = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(bytes);
      let loudest = 0;
      for (let c = 0; c < audio.numberOfChannels; c++) {
        const samples = audio.getChannelData(c);
        let sum = 0;
        for (const s of samples) sum += s * s;
        loudest = Math.max(loudest, Math.sqrt(sum / samples.length));
      }
      out[handle.name.replace(/\.flac$/, '')] = loudest;
    }
    return out;
  });

  console.log(`stem RMS: ${JSON.stringify(rms)}`);
  expect(Object.keys(rms).sort()).toEqual(['bass', 'drums', 'other', 'vocals']);
  for (const [role, value] of Object.entries(rms)) {
    expect(value, `${role} RMS`).toBeGreaterThan(SILENCE_RMS);
  }
});
