import { describe, it, expect } from 'vitest';
import { getVolumePreference, setVolumePreference, VOLUME_PREFERENCE_KEY } from '../volumePreference.ts';

function fakeStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
    clear: () => data.clear(),
    key: () => null,
    get length() { return data.size; },
  };
}

describe('volume preference', () => {
  it('defaults to full volume when nothing is stored', () => {
    expect(getVolumePreference(fakeStorage())).toBe(1);
  });

  it.each([0, 0.35, 1])('round-trips %s', (volume) => {
    const storage = fakeStorage();
    setVolumePreference(volume, storage);
    expect(getVolumePreference(storage)).toBe(volume);
  });

  it.each(['garbage', '', ' ', 'NaN', '-0.1', '1.5', 'Infinity'])('falls back to full volume for a stored %j', (stored) => {
    expect(getVolumePreference(fakeStorage({ [VOLUME_PREFERENCE_KEY]: stored }))).toBe(1);
  });
});
