import { describe, it, expect } from 'vitest';
import {
  NO_SAVED_LOOPS,
  addSavedLoop,
  pickSavedLoop,
  pickedSavedLoop,
  renameSavedLoop,
  sortSavedLoops,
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

  it('is none while the Loop region is cleared or somewhere else', () => {
    expect(pickedSavedLoop(saved, null)).toBeNull();
    expect(pickedSavedLoop(saved, { startSec: 4, endSec: 6.5 })).toBeNull();
  });
});
