/**
 * Song management: rename, delete, and saves of the practice state and Saved
 * loops. All of them re-fetch the Song from IndexedDB rather than trusting a
 * caller-supplied copy, matching the read-fresh convention the separation
 * engine uses for its own catalogue mutations.
 */

import type { PracticeState, SavedLoops, Song } from '../domain/types.ts';
import { getSong, putSong, deleteSong as deleteSongRow } from '../storage/db.ts';
import { deleteSongBytes } from '../storage/opfs.ts';
import { NO_SAVED_LOOPS } from './savedLoops.ts';
import { normalizeTitle } from './title.ts';

// A dragged gain/tempo slider fires savePractice far faster than one
// read-modify-write round-trip completes. Chained onto this queue, each
// call's read only starts once the previous call's write has landed — so
// two overlapping calls can never resolve their reads out of call order and
// have the older one's write land last, clobbering a newer value. Every
// change to a Song goes through it, so changes to different parts of the
// Song (tempo, Saved loops, title) can't undo each other either.
let songQueue: Promise<unknown> = Promise.resolve();

// `change` returning null means there is nothing to write.
function updateSong(id: string, change: (song: Song) => Song | null): Promise<Song | null> {
  const result = songQueue.then(async () => {
    const song = await getSong(id);
    const updated = song ? change(song) : null;
    if (updated) await putSong(updated);
    return updated;
  });
  // Keep the chain alive even if this call failed — a rejection must not
  // wedge every subsequent save.
  songQueue = result.catch(() => {});
  return result;
}

/**
 * Renames a Song. Returns the updated Song, or null if the Song is unknown
 * or the new title is blank or unchanged (a no-op, not a write).
 */
export function renameSong(id: string, title: string): Promise<Song | null> {
  const next = normalizeTitle(title);
  return updateSong(id, song => (next === null || next === song.title ? null : { ...song, title: next }));
}

/**
 * Overwrites the Song's single Practice state — never creates a variant.
 * Returns the updated Song, or null if the Song is unknown.
 */
export function savePractice(id: string, practice: PracticeState): Promise<Song | null> {
  return updateSong(id, song => ({ ...song, practice }));
}

/**
 * Applies one change (see savedLoops.ts) to the Song's stored Saved loops.
 * Takes the change rather than the result, so it always builds on what is
 * stored. Returns the updated Song, or null if the Song is unknown.
 */
export function updateSavedLoops(
  id: string,
  change: (saved: SavedLoops) => SavedLoops,
): Promise<Song | null> {
  return updateSong(id, song => ({ ...song, savedLoops: change(song.savedLoops ?? NO_SAVED_LOOPS) }));
}

/**
 * Deletes a Song: the catalogue row, then every OPFS file it referenced —
 * the Recording and all four stems (and their peaks). Leaves nothing
 * orphaned.
 */
export async function deleteSong(id: string): Promise<void> {
  const song = await getSong(id);
  if (!song) return;

  await deleteSongRow(id);
  await deleteSongBytes(song);
}
