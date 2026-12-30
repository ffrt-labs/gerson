import { describe, it, expect } from 'vitest';
import type { SavedLoops } from '../../domain/types.ts';
import {
  NO_SAVED_LOOPS,
  addSavedLoop,
  deleteSavedLoop,
  differsFromSaved,
  pickSavedLoop,
  pickedSavedLoop,
  renameSavedLoop,
  restoreSavedLoop,
  sortSavedLoops,
  unpickSavedLoop,
  updateSavedLoop,
} from '../savedLoops.ts';

const verse = { startSec: 10, endSec: 14 };
const fill = { startSec: 4, endSec: 6 };

describe('saving a Loop region', () => {
  it('keeps the region under an automatic name and counts it as picked', () => {
    const saved = addSavedLoop(NO_SAVED_LOOPS, verse, 'a');

    expect(saved.loops).toEqual([{ id: 'a', name: 'Loop 1', startSec: 10, endSec: 14 }]);
    expect(pickedSavedLoop(saved, verse)?.id).toBe('a');
  });

  it('keeps overlapping and identical regions side by side', () => {
    const saved = [verse, { startSec: 12, endSec: 20 }, verse]
      .reduce((acc, region, i) => addSavedLoop(acc, region, String(i)), NO_SAVED_LOOPS);

    expect(saved.loops).toHaveLength(3);
    // Identical regions are told apart by which one was picked.
    expect(pickedSavedLoop(pickSavedLoop(saved, '0'), verse)?.id).toBe('0');
  });
});

describe('renaming', () => {
  const saved = addSavedLoop(NO_SAVED_LOOPS, verse, 'a');

  it('replaces the name, trimmed, and nothing else', () => {
    expect(renameSavedLoop(saved, 'a', '  Tom fill ').loops).toEqual([
      { id: 'a', name: 'Tom fill', startSec: 10, endSec: 14 },
    ]);
  });

  it('keeps the old name when the new one is blank', () => {
    expect(renameSavedLoop(saved, 'a', '   ').loops[0].name).toBe('Loop 1');
  });
});

describe('listing', () => {
  it('orders by start time, then end time', () => {
    const saved = [verse, { startSec: 4, endSec: 9 }, fill]
      .reduce((acc, region, i) => addSavedLoop(acc, region, String(i)), NO_SAVED_LOOPS);

    expect(sortSavedLoops(saved.loops).map(loop => loop.name)).toEqual(['Loop 3', 'Loop 2', 'Loop 1']);
  });
});

describe('which Saved loop is picked', () => {
  const saved = addSavedLoop(addSavedLoop(NO_SAVED_LOOPS, verse, 'a'), fill, 'b');

  it('is the one last picked', () => {
    expect(pickedSavedLoop(pickSavedLoop(saved, 'a'), verse)?.id).toBe('a');
  });

  it('is none while there is no Loop region', () => {
    expect(pickedSavedLoop(saved, null)).toBeNull();
  });

  it('stays the same one while the Loop region is adjusted', () => {
    expect(pickedSavedLoop(saved, { startSec: 4, endSec: 6.5 })?.id).toBe('b');
  });
});

describe('adjusting the Loop region after a pick', () => {
  const [saved] = addSavedLoop(NO_SAVED_LOOPS, { startSec: 10.12345, endSec: 14 }, 'a').loops;

  it('differs once either edge has moved by the smallest step', () => {
    expect(differsFromSaved(saved, { startSec: 10.12345, endSec: 14 })).toBe(false);
    expect(differsFromSaved(saved, { startSec: 10.13345, endSec: 14 })).toBe(true);
    expect(differsFromSaved(saved, { startSec: 10.12345, endSec: 13.99 })).toBe(true);
  });

  it('no longer differs once the saved times are typed back in as they are shown', () => {
    expect(differsFromSaved(saved, { startSec: 10.12, endSec: 14 })).toBe(false);
  });

  it('ignores the rounding error that nudging there and back leaves', () => {
    // Either side of a half, so the two would round to different hundredths.
    const [halfway] = addSavedLoop(NO_SAVED_LOOPS, { startSec: 1.125, endSec: 2 }, 'a').loops;

    expect(differsFromSaved(halfway, { startSec: 1.1249999999999, endSec: 2.0000000000001 })).toBe(false);
  });
});

describe('updating a Saved loop', () => {
  const saved = renameSavedLoop(
    addSavedLoop(addSavedLoop(NO_SAVED_LOOPS, verse, 'a'), fill, 'b'), 'a', 'Verse');

  it('replaces its start and end, and nothing else', () => {
    expect(updateSavedLoop(saved, 'a', { startSec: 11, endSec: 12 })).toEqual({
      loops: [
        { id: 'a', name: 'Verse', startSec: 11, endSec: 12 },
        { id: 'b', name: 'Loop 2', startSec: 4, endSec: 6 },
      ],
      nextNumber: 3,
      pickedId: 'b',
    });
  });
});

describe('un-picking', () => {
  const saved = addSavedLoop(NO_SAVED_LOOPS, verse, 'a');

  it('leaves no Saved loop picked, and keeps them all', () => {
    const unpicked = unpickSavedLoop(saved);

    expect(pickedSavedLoop(unpicked, verse)).toBeNull();
    expect(unpicked.loops).toEqual(saved.loops);
  });
});

describe('deleting, and undoing it', () => {
  const verseLoop = { id: 'a', name: 'Verse', ...verse, note: 'e|--7--|' };
  const fillLoop = { id: 'b', name: 'Fill', ...fill };
  const saved: SavedLoops = { loops: [verseLoop, fillLoop], nextNumber: 3, pickedId: 'a' };

  it('takes only that one, and nothing is picked if it was', () => {
    expect(deleteSavedLoop(saved, 'a')).toEqual({ loops: [fillLoop], nextNumber: 3, pickedId: null });
  });

  it('leaves another one picked', () => {
    expect(deleteSavedLoop(saved, 'b').pickedId).toBe('a');
  });

  it('never gives its number to a later one', () => {
    expect(addSavedLoop(deleteSavedLoop(saved, 'b'), fill, 'c').loops[1].name).toBe('Loop 3');
  });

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
