import { describe, it, expect } from 'vitest';
import {
  NO_SAVED_LOOPS,
  addSavedLoop,
  differsFromSaved,
  pickSavedLoop,
  pickedSavedLoop,
  renameSavedLoop,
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

  it('never reuses a number, even once a Saved loop is gone', () => {
    const two = addSavedLoop(addSavedLoop(NO_SAVED_LOOPS, verse, 'a'), fill, 'b');
    const afterDeletion = { ...two, loops: two.loops.filter(loop => loop.id !== 'b') };

    expect(addSavedLoop(afterDeletion, fill, 'c').loops.map(loop => loop.name)).toEqual(['Loop 1', 'Loop 3']);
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
