/**
 * The two losses that offer an Undo, and what taking each back needs:
 * deleting a Saved loop, and replacing a Loop region that was never saved.
 * Clearing the loop also loses an unsaved Loop region, but offers no Undo;
 * whether it should is still to be decided (#117). The changes
 * themselves are in savedLoops.ts.
 */

import type { LoopRegion, SavedLoop, SavedLoops } from '../domain/types.ts';
import { sameRegion } from './savedLoops.ts';

/** What Undo puts back. */
export type LoopUndo =
  | { kind: 'replaced'; region: LoopRegion; loopEnabled: boolean; pickedId: string | null }
  // `regionWhenPicked` is the Loop region at the moment of deletion if this
  // was the picked Saved loop, and null if it was not.
  | { kind: 'deleted'; loop: SavedLoop; index: number; regionWhenPicked: LoopRegion | null };

/** Whether replacing `region` would lose it: no Saved loop has its start and end. */
export function isUnsavedRegion(savedLoops: SavedLoops, region: LoopRegion | null): region is LoopRegion {
  return region !== null && !savedLoops.loops.some(loop => sameRegion(loop, region));
}
