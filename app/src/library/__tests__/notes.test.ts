import { describe, it, expect } from 'vitest';
import { NO_SAVED_LOOPS, addSavedLoop, renameSavedLoop } from '../savedLoops.ts';
import { hasNote, notesText, writeNote } from '../notes.ts';

const verse = { startSec: 70, endSec: 74.5 };
const fill = { startSec: 4, endSec: 6 };
const saved = addSavedLoop(addSavedLoop(NO_SAVED_LOOPS, verse, 'verse'), fill, 'fill');

const TAB = '\n  e|--0--3--|\n  B|--1-----|  \n\n\\tempo 90 . :4 0.1 3.1 \n';

describe('writing a Note', () => {
  it('keeps the text exactly as typed, on that Saved loop only', () => {
    expect(writeNote(saved, 'verse', TAB).loops).toEqual([
      { id: 'verse', name: 'Loop 1', ...verse, note: TAB },
      { id: 'fill', name: 'Loop 2', ...fill },
    ]);
  });

  it('survives a rename', () => {
    expect(renameSavedLoop(writeNote(saved, 'verse', TAB), 'verse', 'Verse').loops[0].note).toBe(TAB);
  });

  it('counts as having a Note only while there is something to read', () => {
    const [loop] = saved.loops;
    expect(hasNote(loop)).toBe(false);
    expect(hasNote({ ...loop, note: ' \n' })).toBe(false);
    expect(hasNote({ ...loop, note: 'Am' })).toBe(true);
  });
});

describe('copying all Notes', () => {
  it('lists every Saved loop by start time under the title, with its Note untouched', () => {
    expect(notesText('Blue Bossa', writeNote(saved, 'verse', TAB))).toBe(
      'Blue Bossa\n' +
      '\n' +
      'Loop 2 (0:04.00 to 0:06.00)\n' +
      '\n' +
      'Loop 1 (1:10.00 to 1:14.50)\n' +
      '\n  e|--0--3--|\n  B|--1-----|  \n\n\\tempo 90 . :4 0.1 3.1 \n' +
      '\n',
    );
  });
});
