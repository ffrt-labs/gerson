import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { decodeWav, encodeWav } from '../src/codec/wav.ts';
import { FIXTURE_SAMPLE_RATE, synthesizeClip, synthesizeStems } from '../src/dev/fixtures.ts';

// The committed fixtures under public/fixtures/ — small, generated, licence-free
// audio for tests and the /dev/playback harness (#100). Regenerate with
// `pnpm fixtures` (scripts/generate-fixtures.ts).
const fixturesDir = new URL('../public/fixtures/', import.meta.url);
const CLIP = new URL('clip.wav', fixturesDir);
const ROLES = ['vocals', 'drums', 'bass', 'other'] as const;
const stemUrl = (role: string) => new URL(`stems/${role}.wav`, fixturesDir);

function rms(samples: Float32Array): number {
  let sum = 0;
  for (const s of samples) sum += s * s;
  return Math.sqrt(sum / samples.length);
}

describe('committed audio fixtures', () => {
  it('clip.wav is a 3 s mono 44.1 kHz clip with audible content', () => {
    const { channels, sampleRate } = decodeWav(readFileSync(CLIP));
    expect(sampleRate).toBe(44100);
    expect(channels).toHaveLength(1);
    expect(channels[0].length).toBe(3 * 44100);
    expect(rms(channels[0])).toBeGreaterThan(0.05);
  });

  it('has four same-length, non-silent 44.1 kHz stems, one per role', () => {
    const lengths = ROLES.map((role) => {
      const { channels, sampleRate } = decodeWav(readFileSync(stemUrl(role)));
      expect(sampleRate, role).toBe(44100);
      expect(rms(channels[0]), role).toBeGreaterThan(0.02);
      return channels[0].length;
    });
    expect(new Set(lengths).size).toBe(1);
    expect(lengths[0]).toBeGreaterThanOrEqual(44100);
  });

  it('stays well under 1 MB in total', () => {
    const files = [CLIP, ...ROLES.map(stemUrl)];
    const total = files.reduce((n, f) => n + statSync(fileURLToPath(f)).size, 0);
    expect(total).toBeLessThan(900_000);
  });

  it('matches what the generator produces (regenerate with `pnpm fixtures`)', () => {
    // Buffer.equals rather than toEqual: a byte-by-byte diff of 260 KB is slow
    // and unreadable anyway.
    const same = (file: URL, channels: Float32Array[]) =>
      readFileSync(file).equals(encodeWav(channels, FIXTURE_SAMPLE_RATE));
    expect(same(CLIP, synthesizeClip()), 'clip.wav').toBe(true);
    const stems = synthesizeStems();
    for (const role of ROLES) expect(same(stemUrl(role), stems[role]), role).toBe(true);
  });
});
