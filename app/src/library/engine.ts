/**
 * Song management: open, rename, delete, and saves of the practice state,
 * Saved loops and Notes. All of them re-fetch the Song from IndexedDB rather than trusting a
 * caller-supplied copy, matching the read-fresh convention the separation
 * engine uses for its own catalogue mutations.
 */

import type { PracticeState, SavedLoops, Song } from '../domain/types.ts';
import { getSong, putSong, deleteSong as deleteSongRow } from '../storage/db.ts';
import { deleteSongBytes } from '../storage/opfs.ts';
import { discardDraft, draftsFor, dropDraft, keepDraft, type DraftKind } from './drafts.ts';
import { writeNote } from './notes.ts';
import { NO_SAVED_LOOPS, renameSavedLoop } from './savedLoops.ts';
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
  waiting = null;
  const result = songQueue.then(task);
  // Keep the chain alive even if this call failed — a rejection must not
  // wedge every subsequent save.
  songQueue = result.catch(() => {});
  return result;
}

type SongChange = (song: Song) => Song | null;

// The changes last in the queue, while their write has not started.
let waiting: { id: string; changes: SongChange[]; written: Promise<(Song | null)[]> } | null = null;

// `change` returning null means there is nothing to write. Changes that wait
// together are stored in one write, so a page that closes can't keep half of
// one action: picking a Saved loop changes the Practice state too.
async function updateSong(id: string, change: SongChange): Promise<Song | null> {
  if (waiting?.id !== id) {
    const changes: SongChange[] = [];
    const written = enqueue(async () => {
      if (waiting?.changes === changes) waiting = null;
      let song = await getSong(id);
      let changed = false;
      const results = changes.map(apply => {
        const updated = song ? apply(song) : null;
        if (updated) {
          song = updated;
          changed = true;
        }
        return updated;
      });
      if (song && changed) await putSong(song);
      return results;
    });
    waiting = { id, changes, written };
  }
  const { changes, written } = waiting;
  const index = changes.push(change) - 1;
  return (await written)[index];
}

const WRITE_TEXT: Record<DraftKind, (savedLoops: SavedLoops, loopId: string, text: string) => SavedLoops> = {
  note: writeNote,
  name: renameSavedLoop,
};

/**
 * Reads a Song to open it, once every change already made to it is stored,
 * and puts back any Note or name that was typed but left unwritten when the
 * page closed or the user left the Song.
 */
export function openSong(id: string, storage: Storage = localStorage): Promise<Song | undefined> {
  return enqueue(async () => {
    const song = await getSong(id);
    const drafts = draftsFor(id, storage);
    if (!song || drafts.length === 0) return song;

    const savedLoops = drafts.reduce(
      (current, { kind, loopId, text }) => WRITE_TEXT[kind](current, loopId, text),
      song.savedLoops ?? NO_SAVED_LOOPS,
    );
    const recovered: Song = { ...song, savedLoops };
    try {
      await putSong(recovered);
      for (const { kind, loopId, draftId } of drafts) dropDraft(kind, id, loopId, draftId, storage);
    } catch (e) {
      // The drafts stay for the next time; the Song can still be opened.
      console.warn('[library] could not store recovered text', e);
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
  change: (savedLoops: SavedLoops) => SavedLoops,
): Promise<Song | null> {
  return updateSong(id, song => {
    const current = song.savedLoops ?? NO_SAVED_LOOPS;
    const next = change(current);
    return next === current ? null : { ...song, savedLoops: next };
  });
}

// The text survives the page closing straight after the call.
async function saveText(
  kind: DraftKind,
  id: string,
  loopId: string,
  text: string,
  storage: Storage,
): Promise<Song | null> {
  const draftId = keepDraft(kind, id, loopId, text, storage);
  const updated = await updateSavedLoops(id, savedLoops => WRITE_TEXT[kind](savedLoops, loopId, text));
  dropDraft(kind, id, loopId, draftId, storage);
  return updated;
}

/** Saves one Saved loop's Note as it now reads. Safe to call on every keystroke. */
export function saveNote(id: string, loopId: string, note: string, storage: Storage = localStorage): Promise<Song | null> {
  return saveText('note', id, loopId, note, storage);
}

/** Renames one Saved loop. A blank name keeps the one it has. */
export function saveLoopName(id: string, loopId: string, name: string, storage: Storage = localStorage): Promise<Song | null> {
  return saveText('name', id, loopId, name, storage);
}

/**
 * Keeps a name still being typed, so that it becomes the Saved loop's name if
 * the Song is left before `saveLoopName`. Null means the user gave it up.
 */
export function keepTypedLoopName(id: string, loopId: string, name: string | null, storage: Storage = localStorage): void {
  if (name === null) discardDraft('name', id, loopId, storage);
  else keepDraft('name', id, loopId, name, storage);
}

/**
 * Deletes a Song: the catalogue row, then every OPFS file it referenced —
 * the Recording and all four stems (and their peaks), and any Note or name
 * still waiting to be stored on it. Leaves nothing orphaned.
 */
export async function deleteSong(id: string, storage: Storage = localStorage): Promise<void> {
  // Queued like every other change: a write already under way would put the
  // row back.
  const song = await enqueue(async () => {
    const found = await getSong(id);
    if (found) await deleteSongRow(id);
    for (const { kind, loopId } of draftsFor(id, storage)) discardDraft(kind, id, loopId, storage);
    return found;
  });
  if (song) await deleteSongBytes(song);
}
