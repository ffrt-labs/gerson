/**
 * Writes to one Song made close together: each has to build on the one
 * before it, whichever part of the Song it touches.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { defaultPracticeState, type Song } from '../../domain/types.ts';
import { deleteSong, renameSong, savePractice, updateSavedLoops } from '../engine.ts';
import { addSavedLoop, renameSavedLoop, unpickSavedLoop } from '../savedLoops.ts';

const songs = vi.hoisted(() => new Map<string, unknown>());

// Like IndexedDB, reads and writes resolve later and hand out copies.
vi.mock('../../storage/db.ts', () => ({
  getSong: async (id: string) => {
    await new Promise(resolve => setTimeout(resolve, 1));
    return structuredClone(songs.get(id));
  },
  putSong: async (song: { id: string }) => {
    await new Promise(resolve => setTimeout(resolve, 1));
    songs.set(song.id, structuredClone(song));
  },
  deleteSong: async (id: string) => {
    await new Promise(resolve => setTimeout(resolve, 1));
    songs.delete(id);
  },
}));
vi.mock('../../storage/opfs.ts', () => ({ deleteSongBytes: async () => {} }));

const region = { startSec: 1, endSec: 2 };
const stored = () => songs.get('s') as Song;

beforeEach(() => {
  songs.clear();
  // A Song from before Saved loops existed.
  songs.set('s', { id: 's', title: 'Song', practice: { ...defaultPracticeState(), loop: region } });
});

describe('writes made close together', () => {
  it('keeps both a Saved loop and a Practice state change, in either order', async () => {
    await Promise.all([
      savePractice('s', { ...defaultPracticeState(), tempo: 0.8 }),
      updateSavedLoops('s', saved => addSavedLoop(saved, region, 'a')),
      savePractice('s', { ...defaultPracticeState(), tempo: 0.7 }),
      updateSavedLoops('s', saved => renameSavedLoop(saved, 'a', 'Fill')),
    ]);

    expect(stored().practice.tempo).toBe(0.7);
    expect(stored().savedLoops?.loops).toEqual([{ id: 'a', name: 'Fill', ...region }]);
  });

  it('keeps a Saved loop when the Song is renamed at the same moment', async () => {
    await Promise.all([
      updateSavedLoops('s', saved => addSavedLoop(saved, region, 'a')),
      renameSong('s', 'New title'),
      updateSavedLoops('s', saved => addSavedLoop(saved, region, 'b')),
    ]);

    expect(stored().title).toBe('New title');
    expect(stored().savedLoops?.loops).toHaveLength(2);
  });

  it('does not bring back a Song deleted at the same moment', async () => {
    await Promise.all([
      savePractice('s', { ...defaultPracticeState(), tempo: 0.7 }),
      deleteSong('s', { length: 0 } as Storage),
      savePractice('s', { ...defaultPracticeState(), tempo: 0.8 }),
    ]);

    expect(songs.size).toBe(0);
  });

  it('writes nothing for a Song that is gone', async () => {
    songs.clear();

    expect(await updateSavedLoops('s', saved => addSavedLoop(saved, region, 'a'))).toBeNull();
    expect(songs.size).toBe(0);
  });

  // Drawing in the loop lane un-picks on every pointer move.
  it('writes nothing when the change leaves the Saved loops as they were', async () => {
    expect(await updateSavedLoops('s', unpickSavedLoop)).toBeNull();
    expect(stored()).not.toHaveProperty('savedLoops');
  });
});
