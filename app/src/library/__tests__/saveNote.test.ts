/**
 * Saving Notes and names as they are typed. The page can close before a write
 * reaches the Song, and opening the Song again has to bring the text back.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { defaultPracticeState, type Song } from '../../domain/types.ts';
import { deleteSong, keepTypedLoopName, openSong, saveLoopName, saveNote, savePractice, updateSavedLoops } from '../engine.ts';
import { NO_SAVED_LOOPS, addSavedLoop, renameSavedLoop } from '../savedLoops.ts';

const db = vi.hoisted(() => ({ songs: new Map<string, unknown>(), failWrites: false }));

// Like IndexedDB, reads and writes resolve later and hand out copies.
vi.mock('../../storage/db.ts', () => ({
  getSong: async (id: string) => {
    await new Promise(resolve => setTimeout(resolve, 1));
    return structuredClone(db.songs.get(id));
  },
  putSong: async (song: { id: string }) => {
    await new Promise(resolve => setTimeout(resolve, 1));
    if (db.failWrites) throw new DOMException('full', 'QuotaExceededError');
    db.songs.set(song.id, structuredClone(song));
  },
  deleteSong: async (id: string) => { db.songs.delete(id); },
}));
vi.mock('../../storage/opfs.ts', () => ({ deleteSongBytes: async () => {} }));

function fakeStorage(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
    removeItem: key => { data.delete(key); },
    clear: () => data.clear(),
    key: index => [...data.keys()][index] ?? null,
    get length() { return data.size; },
  };
}

const notes = (song: Song | null | undefined) => song?.savedLoops?.loops.map(loop => loop.note);
const stored = () => db.songs.get('s') as Song;

let storage: Storage;

beforeEach(() => {
  storage = fakeStorage();
  db.failWrites = false;
  const one = addSavedLoop(NO_SAVED_LOOPS, { startSec: 1, endSec: 2 }, 'a');
  db.songs.clear();
  db.songs.set('s', {
    id: 's',
    practice: defaultPracticeState(),
    savedLoops: addSavedLoop(one, { startSec: 3, endSec: 4 }, 'b'),
  });
});

describe('saving a Note', () => {
  it('keeps every change made close together, on both Saved loops and the Practice state', async () => {
    await Promise.all([
      saveNote('s', 'a', 'A', storage),
      savePractice('s', { ...defaultPracticeState(), tempo: 0.7 }),
      saveNote('s', 'a', 'Am', storage),
      updateSavedLoops('s', saved => renameSavedLoop(saved, 'a', 'Fill')),
      saveNote('s', 'b', 'G', storage),
    ]);

    expect(notes(stored())).toEqual(['Am', 'G']);
    expect(stored().savedLoops?.loops[0].name).toBe('Fill');
    expect(stored().practice.tempo).toBe(0.7);
    expect(storage.length).toBe(0);
  });

  it('shows the last typed text when the Song is opened while it is still being written', async () => {
    void saveNote('s', 'a', 'A', storage);
    void saveNote('s', 'a', 'Am', storage);

    expect(notes(await openSong('s', storage))).toEqual(['Am', undefined]);
  });

  it('brings back text whose write never landed', async () => {
    db.failWrites = true;
    await expect(saveNote('s', 'a', 'Am7', storage)).rejects.toThrow();
    expect(notes(stored())).toEqual([undefined, undefined]);
    // Still readable while the browser goes on refusing the write.
    expect(notes(await openSong('s', storage))).toEqual(['Am7', undefined]);

    db.failWrites = false;
    expect(notes(await openSong('s', storage))).toEqual(['Am7', undefined]);
    expect(notes(stored())).toEqual(['Am7', undefined]);
    expect(storage.length).toBe(0);
  });

  it('brings back the last text even when an earlier change read the same', async () => {
    const first = saveNote('s', 'a', 'Am', storage);
    const second = saveNote('s', 'a', 'Am7', storage);
    // A change to another Song keeps the third out of the write above.
    void savePractice('gone', defaultPracticeState());
    const third = saveNote('s', 'a', 'Am', storage);
    await first;
    await second;
    db.failWrites = true;
    await expect(third).rejects.toThrow();
    expect(notes(stored())).toEqual(['Am7', undefined]);

    expect(notes(await openSong('s', storage))).toEqual(['Am', undefined]);
  });

  it('does not bring back text for another Song, or for a Saved loop that is gone', async () => {
    db.songs.set('s2', { id: 's2', savedLoops: stored().savedLoops });
    db.failWrites = true;
    await expect(saveNote('s', 'a', 'Am7', storage)).rejects.toThrow();
    db.failWrites = false;

    expect(notes(await openSong('s2', storage))).toEqual([undefined, undefined]);
    await updateSavedLoops('s', saved => ({ ...saved, loops: saved.loops.slice(1) }));
    expect(notes(await openSong('s', storage))).toEqual([undefined]);
    expect(storage.length).toBe(0);
  });

  it('leaves no text behind when its Song is deleted, and keeps that of others', async () => {
    db.songs.set('s2', { ...stored(), id: 's2' });
    db.failWrites = true;
    await expect(saveNote('s', 'a', 'Am7', storage)).rejects.toThrow();
    await expect(saveNote('s', 'b', 'G', storage)).rejects.toThrow();
    await expect(saveNote('s2', 'a', 'C', storage)).rejects.toThrow();
    db.failWrites = false;

    await deleteSong('s', storage);
    expect(storage.length).toBe(1);
    expect(notes(await openSong('s2', storage))).toEqual(['C', undefined]);
  });

  it('still saves when the browser has no room for the copy', async () => {
    storage.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };

    await saveNote('s', 'a', 'Am', storage);
    expect(notes(stored())).toEqual(['Am', undefined]);
  });
});

describe('typing a name', () => {
  const names = (song: Song | null | undefined) => song?.savedLoops?.loops.map(loop => loop.name);

  it('is finished by opening the Song again, along with an unwritten Note', async () => {
    keepTypedLoopName('s', 'a', 'Fi', storage);
    keepTypedLoopName('s', 'a', 'Fill', storage);
    keepTypedLoopName('s', 'b', '  ', storage);
    db.failWrites = true;
    await expect(saveNote('s', 'a', 'Am', storage)).rejects.toThrow();
    db.failWrites = false;

    await openSong('s', storage);
    expect(names(stored())).toEqual(['Fill', 'Loop 2']);
    expect(notes(stored())).toEqual(['Am', undefined]);
    expect(storage.length).toBe(0);
  });

  it('leaves nothing behind once it is saved or given up', async () => {
    keepTypedLoopName('s', 'a', 'Fill', storage);
    await saveLoopName('s', 'a', 'Fill', storage);
    keepTypedLoopName('s', 'b', 'Bri', storage);
    keepTypedLoopName('s', 'b', null, storage);

    expect(storage.length).toBe(0);
    expect(names(await openSong('s', storage))).toEqual(['Fill', 'Loop 2']);
  });
});
