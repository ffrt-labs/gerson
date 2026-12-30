import { describe, it, expect } from 'vitest';
import { deleteSongMessage } from '../deleteMessage.ts';
import { NO_SAVED_LOOPS, addSavedLoop } from '../savedLoops.ts';

const today = 'Delete "Blue"? This removes it and its stems permanently.';

function savedLoops(count: number) {
  let saved = NO_SAVED_LOOPS;
  for (let i = 0; i < count; i++) saved = addSavedLoop(saved, { startSec: i, endSec: i + 1 }, String(i));
  return saved;
}

describe('the warning before deleting a Song', () => {
  it('counts the Saved loops that go with it', () => {
    expect(deleteSongMessage({ title: 'Blue', savedLoops: savedLoops(4) }))
      .toBe(`${today} This also deletes 4 saved loops and their notes.`);
    expect(deleteSongMessage({ title: 'Blue', savedLoops: savedLoops(1) }))
      .toBe(`${today} This also deletes 1 saved loop and its note.`);
  });

  it('says nothing of them when there are none, or never were', () => {
    expect(deleteSongMessage({ title: 'Blue' })).toBe(today);
    expect(deleteSongMessage({ title: 'Blue', savedLoops: NO_SAVED_LOOPS })).toBe(today);
  });
});
