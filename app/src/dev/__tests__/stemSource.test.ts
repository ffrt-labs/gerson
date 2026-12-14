import { describe, expect, it, vi } from 'vitest';
import { resolveStemSource, stemUrl, toStereo } from '../stemSource.ts';

describe('resolveStemSource', () => {
  it('uses the committed fixtures when ?stems=fixtures, without probing', async () => {
    const probe = vi.fn(async () => true);
    expect(await resolveStemSource('?stems=fixtures', probe)).toBe('fixtures');
    expect(probe).not.toHaveBeenCalled();
  });

  it('uses the full local stems when ?stems=full, without probing', async () => {
    const probe = vi.fn(async () => false);
    expect(await resolveStemSource('?stems=full', probe)).toBe('full');
    expect(probe).not.toHaveBeenCalled();
  });

  it('prefers the full local stems when they are there', async () => {
    expect(await resolveStemSource('', async () => true)).toBe('full');
  });

  it('falls back to the committed fixtures on a fresh clone', async () => {
    expect(await resolveStemSource('', async () => false)).toBe('fixtures');
  });
});

describe('stemUrl', () => {
  it('points each source at its own directory', () => {
    expect(stemUrl('full', 'bass')).toBe('/dev-stems/bass.wav');
    expect(stemUrl('fixtures', 'bass')).toBe('/fixtures/stems/bass.wav');
  });
});

describe('toStereo', () => {
  it('duplicates a mono channel into an independent copy', () => {
    const mono = new Float32Array([0.1, 0.2]);
    const [left, right] = toStereo([mono]);
    expect(Array.from(right)).toEqual(Array.from(left));
    expect(right.buffer).not.toBe(left.buffer);
  });

  it('leaves stereo alone', () => {
    const channels = [new Float32Array(1), new Float32Array(1)];
    expect(toStereo(channels)).toBe(channels);
  });
});
