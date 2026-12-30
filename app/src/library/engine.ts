/**
 * Song management: open, rename, delete, and saves of the practice state,
 * Saved loops and Notes. All of them re-fetch the Song from IndexedDB rather than trusting a
 * caller-supplied copy, matching the read-fresh convention the separation
 * engine uses for its own catalogue mutations.
 */

import type { PracticeState, SavedLoops, Song } from '../domain/types.ts';
import { getSong, putSong, deleteSong as deleteSongRow } from '../storage/db.ts';
import { deleteSongBytes } from '../storage/opfs.ts';
import { dropNoteDraft, keepNoteDraft, noteDrafts } from './noteDrafts.ts';
import { writeNote } from './notes.ts';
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

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = songQueue.then(task);
  // Keep the chain alive even if this call failed — a rejection must not
  // wedge every subsequent save.
  songQueue = result.catch(() => {});
  return result;
}

// `change` returning null means there is nothing to write.
function updateSong(id: string, change: (song: Song) => Song | null): Promise<Song | null> {
  return enqueue(async () => {
    const song = await getSong(id);
    const updated = song ? change(song) : null;
    if (updated) await putSong(updated);
    return updated;
  });
}

/**
 * Reads a Song to open it, once every change already made to it is stored,
 * and puts back any Note text that a closing page left unwritten.
 */
export function openSong(id: string, storage: Storage = localStorage): Promise<Song | undefined> {
  return enqueue(async () => {
    const song = await getSong(id);
    const drafts = noteDrafts(id, storage);
    if (!song || drafts.length === 0) return song;

    const savedLoops = drafts.reduce(
      (saved, { loopId, note }) => writeNote(saved, loopId, note),
      song.savedLoops ?? NO_SAVED_LOOPS,
    );
    const recovered: Song = { ...song, savedLoops };
    try {
      await putSong(recovered);
      for (const { loopId, draftId } of drafts) dropNoteDraft(id, loopId, draftId, storage);
    } catch (e) {
      // The drafts stay for the next time; the Song can still be opened.
      console.warn('[library] could not store recovered Notes', e);
    }
    return recovered;
  });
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
 * stored. Returns the updated Song, or null if the Song is unknown or the
 * change hands back the same Saved loops (a no-op, not a write).
 */
export function updateSavedLoops(
  id: string,
  change: (saved: SavedLoops) => SavedLoops,
): Promise<Song | null> {
  return updateSong(id, song => {
    const current = song.savedLoops ?? NO_SAVED_LOOPS;
    const next = change(current);
    return next === current ? null : { ...song, savedLoops: next };
  });
}

/**
 * Saves one Saved loop's Note as it now reads. Safe to call on every
 * keystroke, and the text survives the page closing straight after.
 */
export async function saveNote(
  id: string,
  loopId: string,
  note: string,
  storage: Storage = localStorage,
): Promise<Song | null> {
  const draftId = keepNoteDraft(id, loopId, note, storage);
  const updated = await updateSavedLoops(id, saved => writeNote(saved, loopId, note));
  dropNoteDraft(id, loopId, draftId, storage);
  return updated;
}

/**
 * Deletes a Song: the catalogue row, then every OPFS file it referenced —
 * the Recording and all four stems (and their peaks), and any Note text
 * still waiting to be stored on it. Leaves nothing orphaned.
 */
export async function deleteSong(id: string, storage: Storage = localStorage): Promise<void> {
  // Queued like every other change: a write already under way would put the
  // row back.
  const song = await enqueue(async () => {
    const found = await getSong(id);
    if (found) await deleteSongRow(id);
    for (const { loopId, draftId } of noteDrafts(id, storage)) dropNoteDraft(id, loopId, draftId, storage);
    return found;
  });
  if (song) await deleteSongBytes(song);
}
