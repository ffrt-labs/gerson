/**
 * The two ways a loop is lost, and what taking each back needs: deleting a
 * Saved loop, and replacing a Loop region that was never saved. The changes
 * are pure `SavedLoops -> SavedLoops`, like those in savedLoops.ts.
 */

import type { LoopRegion, SavedLoop, SavedLoops } from '../domain/types.ts';

/** What Undo puts back. */
export type LoopUndo =
  | { kind: 'replaced'; loop: LoopRegion; loopEnabled: boolean; pickedId: string | null }
  // `regionWhenPicked` is the Loop region at the moment of deletion if this
  // was the picked Saved loop, and null if it was not.
  | { kind: 'deleted'; saved: SavedLoop; index: number; regionWhenPicked: LoopRegion | null };

export function sameRegion(a: LoopRegion | null, b: LoopRegion | null): boolean {
  return a !== null && b !== null && a.startSec === b.startSec && a.endSec === b.endSec;
}

/** Whether replacing `region` would lose it: no Saved loop has its start and end. */
export function isUnsavedRegion(saved: SavedLoops, region: LoopRegion | null): region is LoopRegion {
  return region !== null && !saved.loops.some(loop => sameRegion(loop, region));
}

export function deleteSavedLoop(saved: SavedLoops, id: string): SavedLoops {
  return {
    ...saved,
    loops: saved.loops.filter(loop => loop.id !== id),
    pickedId: saved.pickedId === id ? null : saved.pickedId,
  };
}

/** Puts a deleted Saved loop back as it was, at `index`, and picks it again if `pick`. */
export function restoreSavedLoop(saved: SavedLoops, loop: SavedLoop, index: number, pick: boolean): SavedLoops {
  return {
    ...saved,
    loops: [...saved.loops.slice(0, index), loop, ...saved.loops.slice(index)],
    pickedId: pick ? loop.id : saved.pickedId,
  };
}
