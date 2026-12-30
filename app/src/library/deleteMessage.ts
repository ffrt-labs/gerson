import type { Song } from '../domain/types.ts';

/** What the user is asked before a Song is deleted: all that goes with it. */
export function deleteSongMessage(song: Pick<Song, 'title' | 'savedLoops'>): string {
  const message = `Delete "${song.title}"? This removes it and its stems permanently.`;
  const count = song.savedLoops?.loops.length ?? 0;
  if (count === 0) return message;
  const lost = count === 1 ? '1 saved loop and its note' : `${count} saved loops and their notes`;
  return `${message} This also deletes ${lost}.`;
}
