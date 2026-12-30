/**
 * Note text that has been typed but may not have reached the Song yet.
 * IndexedDB writes take a moment and a closing page doesn't wait for them,
 * while `localStorage` writes are done when the call returns. So each change
 * to a Note is copied here first, and the copy goes once the Song has it.
 * One key per Note, so two open tabs never rewrite each other's.
 *
 * Each draft is stored behind an id of its own, so that a finished write
 * drops only the draft it was for, even if a newer one reads the same.
 */

const PREFIX = 'gerson:note-draft:';

const draftKey = (songId: string, loopId: string) => `${PREFIX}${songId}:${loopId}`;

const DRAFT_ID_LENGTH = 36; // a UUID

/** Returns the draft's id, for `dropNoteDraft`. */
export function keepNoteDraft(songId: string, loopId: string, note: string, storage: Storage): string {
  const draftId = crypto.randomUUID();
  try {
    storage.setItem(draftKey(songId, loopId), draftId + note);
  } catch {
    // Out of room. The write to the Song is still on its way; only the
    // cover for a page closed in the next few milliseconds is missing. An
    // older draft must not stay, or it would replace this text later.
    storage.removeItem(draftKey(songId, loopId));
  }
  return draftId;
}

/** Forgets the draft, unless something newer has been typed since. */
export function dropNoteDraft(songId: string, loopId: string, draftId: string, storage: Storage): void {
  const key = draftKey(songId, loopId);
  if (storage.getItem(key)?.startsWith(draftId)) storage.removeItem(key);
}

export interface NoteDraft {
  draftId: string;
  loopId: string;
  note: string;
}

export function noteDrafts(songId: string, storage: Storage): NoteDraft[] {
  const prefix = draftKey(songId, '');
  const drafts: NoteDraft[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    const stored = storage.getItem(key) ?? '';
    drafts.push({
      draftId: stored.slice(0, DRAFT_ID_LENGTH),
      loopId: key.slice(prefix.length),
      note: stored.slice(DRAFT_ID_LENGTH),
    });
  }
  return drafts;
}
