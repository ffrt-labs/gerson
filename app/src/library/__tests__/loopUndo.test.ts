import { describe, it, expect } from 'vitest';
import type { SavedLoops } from '../../domain/types.ts';
import { deleteSavedLoop, isUnsavedRegion, restoreSavedLoop } from '../loopUndo.ts';
import { addSavedLoop, pickedSavedLoop } from '../savedLoops.ts';

const verse = { startSec: 10, endSec: 14 };
const fill = { startSec: 4, endSec: 6 };

const verseLoop = { id: 'a', name: 'Verse', ...verse, note: 'e|--7--|' };
const fillLoop = { id: 'b', name: 'Fill', ...fill };
const saved: SavedLoops = { loops: [verseLoop, fillLoop], nextNumber: 3, pickedId: 'a' };

describe('an unsaved Loop region', () => {
  it('is one whose start and end match no Saved loop, picked or not', () => {
    expect(isUnsavedRegion(saved, verse)).toBe(false);
    expect(isUnsavedRegion(saved, fill)).toBe(false);
    expect(isUnsavedRegion(saved, { startSec: 10, endSec: 14.01 })).toBe(true);
    // One edge from each Saved loop is still neither of them.
    expect(isUnsavedRegion(saved, { startSec: 4, endSec: 14 })).toBe(true);
  });

  it('is not one that shows the same times as a Saved loop', () => {
    const dragged = { ...saved, loops: [{ ...verseLoop, startSec: 10.12345 }] };
    expect(isUnsavedRegion(dragged, { startSec: 10.12, endSec: 14 })).toBe(false);
    expect(isUnsavedRegion(dragged, { startSec: 10.13, endSec: 14 })).toBe(true);
  });

  it('needs a Loop region', () => {
    expect(isUnsavedRegion(saved, null)).toBe(false);
  });
});

describe('deleting a Saved loop', () => {
  it('takes only that one, and nothing is picked if it was', () => {
    expect(deleteSavedLoop(saved, 'a')).toEqual({ loops: [fillLoop], nextNumber: 3, pickedId: null });
  });

  it('leaves another one picked', () => {
    expect(deleteSavedLoop(saved, 'b').pickedId).toBe('a');
  });

  it('never gives its number to a later one', () => {
    expect(addSavedLoop(deleteSavedLoop(saved, 'b'), fill, 'c').loops[1].name).toBe('Loop 3');
  });
});

describe('undoing a deletion', () => {
  it('restores everything stored on it, in its old place', () => {
    expect(restoreSavedLoop(deleteSavedLoop(saved, 'a'), verseLoop, 0, true)).toEqual(saved);
  });

  it('keeps what was saved and picked since', () => {
    const since = addSavedLoop(deleteSavedLoop(saved, 'a'), { startSec: 1, endSec: 2 }, 'c');
    const restored = restoreSavedLoop(since, verseLoop, 0, false);

    expect(restored.loops.map(loop => loop.id)).toEqual(['a', 'b', 'c']);
    expect(pickedSavedLoop(restored, { startSec: 1, endSec: 2 })?.id).toBe('c');
  });
});
