/**
 * What can happen to a Song's Saved loops. Every function is a pure
 * `SavedLoops -> SavedLoops` change, so the Player can apply the same one to
 * what it shows and, through `updateSavedLoops`, to what is stored.
 */

import type { LoopRegion, SavedLoop, SavedLoops } from '../domain/types.ts';
import { normalizeTitle } from './title.ts';

/** What a Song has until its first Saved loop. */
export const NO_SAVED_LOOPS: SavedLoops = { loops: [], nextNumber: 1, pickedId: null };

/** Keeps `region` under an automatic name, and counts it as picked. */
export function addSavedLoop(saved: SavedLoops, region: LoopRegion, id: string): SavedLoops {
  const loop: SavedLoop = {
    id,
    name: `Loop ${saved.nextNumber}`,
    startSec: region.startSec,
    endSec: region.endSec,
  };
  return { loops: [...saved.loops, loop], nextNumber: saved.nextNumber + 1, pickedId: id };
}

/** Renames one Saved loop. A blank name keeps the one it has. */
export function renameSavedLoop(saved: SavedLoops, id: string, name: string): SavedLoops {
  const next = normalizeTitle(name);
  if (next === null) return saved;
  return { ...saved, loops: saved.loops.map(loop => (loop.id === id ? { ...loop, name: next } : loop)) };
}

export function pickSavedLoop(saved: SavedLoops, id: string): SavedLoops {
  return { ...saved, pickedId: id };
}

/**
 * The Saved loop the Loop region currently is, or null. The id alone is not
 * enough: the Loop region can be adjusted, redrawn or cleared after a pick,
 * and the Saved loop is then no longer what is repeating. The region alone
 * is not enough either, since two Saved loops may cover the same one.
 */
export function pickedSavedLoop(saved: SavedLoops, region: LoopRegion | null): SavedLoop | null {
  const picked = saved.loops.find(loop => loop.id === saved.pickedId);
  if (!picked || !region) return null;
  return picked.startSec === region.startSec && picked.endSec === region.endSec ? picked : null;
}

/** The order Saved loops are listed in: by start time, then by end time. */
export function sortSavedLoops(loops: SavedLoop[]): SavedLoop[] {
  return [...loops].sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec);
}
