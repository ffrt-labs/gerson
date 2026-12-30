/**
 * The Note on a Saved loop: writing it, and reading them all out as text.
 * Gerson stores and copies the text as it was typed, and never reads
 * anything into it.
 */

import type { SavedLoop, SavedLoops } from '../domain/types.ts';
import { formatTimecode } from '../format/units.ts';
import { patchSavedLoop, sortSavedLoops } from './savedLoops.ts';

export function writeNote(savedLoops: SavedLoops, id: string, note: string): SavedLoops {
  return patchSavedLoop(savedLoops, id, { note });
}

/** Whether there is a Note to read: blank space alone doesn't count. */
export function hasNote(loop: SavedLoop): boolean {
  return (loop.note ?? '').trim() !== '';
}

/** Every Saved loop's name, times and Note, in listed order, under the Song's title. */
export function notesText(title: string, savedLoops: SavedLoops): string {
  const entries = sortSavedLoops(savedLoops.loops).map(loop => {
    const heading = `${loop.name} (${formatTimecode(loop.startSec)} to ${formatTimecode(loop.endSec)})`;
    return hasNote(loop) ? `${heading}\n${loop.note}` : heading;
  });
  return `${[title, ...entries].join('\n\n')}\n`;
}
