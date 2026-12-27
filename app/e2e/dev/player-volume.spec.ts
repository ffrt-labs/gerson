import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { openSeededSong } from './seedSong.ts';

// The general volume in the real Player: what reaches the speakers, and that
// it outlives a reload. Every connection to an AudioContext's destination is
// also fed to an analyser, so the test measures sound rather than UI state.

test('the volume slider scales the whole Song and is remembered', async ({ page }) => {
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...args: unknown[]) => unknown;
    let analyser: AnalyserNode | null = null;
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      if (args[0] instanceof AudioDestinationNode && this.context instanceof AudioContext) {
        if (analyser?.context !== this.context) {
          analyser = this.context.createAnalyser();
          analyser.fftSize = 32768;
        }
        connect.call(this, analyser);
      }
      return connect.apply(this, args);
    } as typeof AudioNode.prototype.connect;
    (globalThis as Record<string, unknown>).__rms = () => {
      if (!analyser) return 0;
      const block = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(block);
      return Math.sqrt(block.reduce((sum, s) => sum + s * s, 0) / block.length);
    };
  });
  const loudness = async () => {
    // Longer than the analyser's 0.74 s window, so it holds only sound made
    // at the current volume.
    await page.waitForTimeout(1000);
    return page.evaluate(() => (globalThis as unknown as { __rms(): number }).__rms());
  };

  // Looping, so playback lasts as long as the test needs.
  await openSeededSong(page, true);
  const volume = page.getByRole('slider', { name: 'Volume', exact: true });
  await expect(volume).toHaveValue('1');
  await page.getByRole('button', { name: 'Play', exact: true }).click();

  const full = await loudness();
  expect(full).toBeGreaterThan(0.001);

  await volume.fill('0.25');
  const quiet = await loudness();
  expect(quiet / full).toBeGreaterThan(0.15);
  expect(quiet / full).toBeLessThan(0.35);

  await volume.fill('0');
  expect(await loudness()).toBe(0);

  await volume.fill('0.25');
  await page.reload();
  await expect(volume).toHaveValue('0.25');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const reloaded = await loudness();
  expect(reloaded / full).toBeGreaterThan(0.15);
  expect(reloaded / full).toBeLessThan(0.35);

  // Mono rebuilds the whole audio graph; the volume has to come with it.
  await page.getByRole('button', { name: 'Precision' }).click();
  await page.getByRole('switch', { name: 'Mono' }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const mono = await loudness();
  expect(mono / full).toBeGreaterThan(0.1);
  expect(mono / full).toBeLessThan(0.35);
});

test('the volume never reaches an exported mix', async ({ page }) => {
  // No save picker: the export arrives as a plain download.
  await page.addInitScript(() => {
    delete (window as unknown as Record<string, unknown>).showSaveFilePicker;
  });
  await openSeededSong(page);
  const exportMix = async () => {
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await page.getByRole('group', { name: 'Mix format' }).getByRole('button', { name: 'WAV' }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export mix' }).click();
    const bytes = await readFile(await (await download).path());
    await page.getByRole('button', { name: 'Close export' }).click();
    return bytes;
  };

  const full = await exportMix();
  // A real mix, not two identical empty files.
  expect(full.subarray(44).some(byte => byte !== 0)).toBe(true);
  await page.getByRole('slider', { name: 'Volume', exact: true }).fill('0');
  expect((await exportMix()).equals(full)).toBe(true);
});
