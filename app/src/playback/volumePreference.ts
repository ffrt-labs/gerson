/**
 * The general volume is a device-level preference in `localStorage`, never
 * part of `PracticeState`: it answers "how loud is this room / these
 * headphones?", which belongs to the machine, not to the Song. For the same
 * reason it is never applied to an export.
 */

export const VOLUME_PREFERENCE_KEY = 'gerson:volume';

export const MIN_VOLUME = 0;
// Unity, unlike a Stem's 1.5: four Stems at their default level already sum
// to the full Recording, so boosting the total could only clip it.
export const MAX_VOLUME = 1;

export function getVolumePreference(storage: Storage = localStorage): number {
  const stored = storage.getItem(VOLUME_PREFERENCE_KEY);
  // Checked before Number(), which reads a blank string as 0 — silence.
  if (stored === null || stored.trim() === '') return MAX_VOLUME;
  const volume = Number(stored);
  return volume >= MIN_VOLUME && volume <= MAX_VOLUME ? volume : MAX_VOLUME;
}

export function setVolumePreference(volume: number, storage: Storage = localStorage): void {
  storage.setItem(VOLUME_PREFERENCE_KEY, String(volume));
}
