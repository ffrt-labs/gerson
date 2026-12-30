import { describe, it, expect } from 'vitest';
import type { SavedLoops } from '../../domain/types.ts';
import { isUnsavedRegion } from '../loopUndo.ts';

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
