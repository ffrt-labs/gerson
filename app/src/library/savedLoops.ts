/**
 * What can happen to a Song's Saved loops. Every function is a pure
 * `SavedLoops -> SavedLoops` change, so the Player can apply the same one to
 * what it shows and, through `updateSavedLoops`, to what is stored.
 */

import type { LoopRegion, SavedLoop, SavedLoops } from '../domain/types.ts';
import { normalizeTitle } from './title.ts';

/** What a Song has until its first Saved loop. */
export const NO_SAVED_LOOPS: SavedLoops = { loops: [], nextNumber: 1, pickedId: null };

/** Changes only what `patch` names on one Saved loop. All else on it stays. */
export function patchSavedLoop(savedLoops: SavedLoops, id: string, patch: Partial<SavedLoop>): SavedLoops {
  return { ...savedLoops, loops: savedLoops.loops.map(loop => (loop.id === id ? { ...loop, ...patch } : loop)) };
}

/** Keeps `region` under an automatic name, and counts it as picked. */
export function addSavedLoop(savedLoops: SavedLoops, region: LoopRegion, id: string): SavedLoops {
  const loop: SavedLoop = {
    id,
    name: `Loop ${savedLoops.nextNumber}`,
    startSec: region.startSec,
    endSec: region.endSec,
  };
  return { loops: [...savedLoops.loops, loop], nextNumber: savedLoops.nextNumber + 1, pickedId: id };
}

/** Renames one Saved loop. A blank name keeps the one it has. */
export function renameSavedLoop(savedLoops: SavedLoops, id: string, name: string): SavedLoops {
  const next = normalizeTitle(name);
  return next === null ? savedLoops : patchSavedLoop(savedLoops, id, { name: next });
}

/** Null picks none, for putting back how things were. */
export function pickSavedLoop(savedLoops: SavedLoops, id: string | null): SavedLoops {
  return { ...savedLoops, pickedId: id };
}

/** For a Loop region that has nothing to do with the picked one any more. */
export function unpickSavedLoop(savedLoops: SavedLoops): SavedLoops {
  return savedLoops.pickedId === null ? savedLoops : { ...savedLoops, pickedId: null };
}

/** Moves one Saved loop to `region`. */
export function updateSavedLoop(savedLoops: SavedLoops, id: string, region: LoopRegion): SavedLoops {
  return patchSavedLoop(savedLoops, id, { startSec: region.startSec, endSec: region.endSec });
}

export function deleteSavedLoop(savedLoops: SavedLoops, id: string): SavedLoops {
  return {
    ...savedLoops,
    loops: savedLoops.loops.filter(loop => loop.id !== id),
    pickedId: savedLoops.pickedId === id ? null : savedLoops.pickedId,
  };
}

/** Puts a deleted Saved loop back as it was, at `index`, and picks it again if `pick`. */
export function restoreSavedLoop(savedLoops: SavedLoops, loop: SavedLoop, index: number, pick: boolean): SavedLoops {
  return {
    ...savedLoops,
    loops: [...savedLoops.loops.slice(0, index), loop, ...savedLoops.loops.slice(index)],
    pickedId: pick ? loop.id : savedLoops.pickedId,
  };
}

/**
 * The Saved loop the user is working on, or null. It stays picked while the
 * Loop region is adjusted, so the two may cover different times: see
 * `differsFromSaved`.
 */
export function pickedSavedLoop(savedLoops: SavedLoops, region: LoopRegion | null): SavedLoop | null {
  if (!region) return null;
  return savedLoops.loops.find(loop => loop.id === savedLoops.pickedId) ?? null;
}

// Times are shown, and typed, in hundredths. Two that read the same count as
// the same, or typing a dragged edge's own time back in would never match it.
// The first check absorbs the rounding error that nudging leaves behind.
function sameTime(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-6 || Math.round(a * 100) === Math.round(b * 100);
}

/** Whether two regions have the same start and end. The one rule for it. */
export function sameRegion(a: LoopRegion, b: LoopRegion): boolean {
  return sameTime(a.startSec, b.startSec) && sameTime(a.endSec, b.endSec);
}

/** Whether the Loop region has been adjusted away from `loop`. */
export function differsFromSaved(loop: SavedLoop, region: LoopRegion): boolean {
  return !sameRegion(loop, region);
}

/** The order Saved loops are listed in: by start time, then by end time. */
export function sortSavedLoops(loops: SavedLoop[]): SavedLoop[] {
  return [...loops].sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec);
}
