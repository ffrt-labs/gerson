/**
 * Text typed on a Saved loop, its Note or its name, that may not have reached
 * the Song yet. IndexedDB writes take a moment and a closing page doesn't
 * wait for them, while `localStorage` writes are done when the call returns.
 * So each change is copied here first, and the copy goes once the Song has
 * it. A name only goes to the Song when the user finishes typing it, so until
 * then this copy is the only one.
 *
 * One key per text, so two open tabs never rewrite each other's. Each draft
 * is stored behind an id of its own, so that a finished write drops only the
 * draft it was for, even if a newer one reads the same.
 */

export type DraftKind = 'note' | 'name';

const KINDS: readonly DraftKind[] = ['note', 'name'];

const DRAFT_ID_LENGTH = 36; // a UUID

const draftKey = (kind: DraftKind, songId: string, loopId: string) => `gerson:${kind}-draft:${songId}:${loopId}`;

/** Returns the draft's id, for `dropDraft`. */
export function keepDraft(kind: DraftKind, songId: string, loopId: string, text: string, storage: Storage): string {
  const key = draftKey(kind, songId, loopId);
  const draftId = crypto.randomUUID();
  try {
    storage.setItem(key, draftId + text);
  } catch {
    // Out of room, so only the cover for a page that closes before the write
    // to the Song is missing. An older draft must not stay, or it would
    // replace this text later.
    storage.removeItem(key);
  }
  return draftId;
}

/** Forgets the draft, unless something newer has been typed since. */
export function dropDraft(kind: DraftKind, songId: string, loopId: string, draftId: string, storage: Storage): void {
  const key = draftKey(kind, songId, loopId);
  if (storage.getItem(key)?.startsWith(draftId)) storage.removeItem(key);
}

/** Forgets the draft, whatever it reads. */
export function discardDraft(kind: DraftKind, songId: string, loopId: string, storage: Storage): void {
  storage.removeItem(draftKey(kind, songId, loopId));
}

export interface Draft {
  kind: DraftKind;
  loopId: string;
  draftId: string;
  text: string;
}

/** Every draft for one Song. */
export function draftsFor(songId: string, storage: Storage): Draft[] {
  const drafts: Draft[] = [];
  for (const kind of KINDS) {
    const prefix = draftKey(kind, songId, '');
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const stored = storage.getItem(key) ?? '';
      drafts.push({
        kind,
        loopId: key.slice(prefix.length),
        draftId: stored.slice(0, DRAFT_ID_LENGTH),
        text: stored.slice(DRAFT_ID_LENGTH),
      });
    }
  }
  return drafts;
}
