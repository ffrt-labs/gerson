/**
 * Note text that has been typed but may not have reached the Song yet.
 * IndexedDB writes take a moment and a closing page doesn't wait for them,
 * while `localStorage` writes are done when the call returns. So each change
 * to a Note is copied here first, and the copy goes once the Song has it.
 * One key per Note, so two open tabs never rewrite each other's.
 */

const PREFIX = 'gerson:note-draft:';

const draftKey = (songId: string, loopId: string) => `${PREFIX}${songId}:${loopId}`;

export function keepNoteDraft(songId: string, loopId: string, note: string, storage: Storage): void {
  try {
    storage.setItem(draftKey(songId, loopId), note);
  } catch {
    // Out of room. The write to the Song is still on its way; only the
    // cover for a page closed in the next few milliseconds is missing. An
    // older draft must not stay, or it would replace this text later.
    storage.removeItem(draftKey(songId, loopId));
  }
}

/** Forgets the draft, unless something newer has been typed since. */
export function dropNoteDraft(songId: string, loopId: string, note: string, storage: Storage): void {
  if (storage.getItem(draftKey(songId, loopId)) === note) storage.removeItem(draftKey(songId, loopId));
}

export interface NoteDraft {
  loopId: string;
  note: string;
}

export function noteDrafts(songId: string, storage: Storage): NoteDraft[] {
  const prefix = draftKey(songId, '');
  const drafts: NoteDraft[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    drafts.push({ loopId: key.slice(prefix.length), note: storage.getItem(key) ?? '' });
  }
  return drafts;
}
