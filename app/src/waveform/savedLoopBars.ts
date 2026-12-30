/**
 * Where each Saved loop's bar goes in the row above the loop lane. Pure
 * viewport arithmetic in CSS pixels, like ruler.ts: SavedLoopBars renders
 * the result, WaveformStage sets the bars' size and index.css their colours.
 */

import { sortSavedLoops } from '../library/savedLoops.ts';
import type { SavedLoop } from '../domain/types.ts';
import { panViewport, type Viewport } from './viewport.ts';

// Bars closer than this count as side by side rather than overlapping, so
// two back-to-back Saved loops never stack over a rounding error.
const LANE_TOLERANCE_PX = 1;

export interface SavedLoopBar {
  readonly loop: SavedLoop;
  readonly leftPx: number;
  readonly widthPx: number;
  readonly lane: number; // 0 is the top one
  // Whether the bar carries on past that edge of the view.
  readonly cutLeft: boolean;
  readonly cutRight: boolean;
}

/**
 * Lays the bars out in start order, each in the first lane that is free.
 * Lanes come from the whole Song at the current zoom, not from what is in
 * view, so scrolling never moves a bar up or down. They are assigned after
 * short bars are widened, so no bar ever covers another at any zoom.
 */
export function layoutSavedLoopBars(
  loops: SavedLoop[],
  viewport: Viewport,
  widthPx: number,
  songDurationSec: number,
  minWidthPx: number,
): { bars: SavedLoopBar[]; laneCount: number } {
  if (widthPx <= 0 || !(viewport.durationSec > 0)) return { bars: [], laneCount: 0 };

  const pxPerSec = widthPx / viewport.durationSec;
  const viewLeftPx = viewport.startSec * pxPerSec;
  const latestLeftPx = Math.max(0, songDurationSec * pxPerSec - minWidthPx);
  const laneEndsPx: number[] = [];

  const bars = sortSavedLoops(loops).map(loop => {
    // From the start of the Song; only the last step below is relative to
    // the view.
    const songLeftPx = Math.min(loop.startSec * pxPerSec, latestLeftPx);
    const songRightPx = Math.max(loop.endSec * pxPerSec, songLeftPx + minWidthPx);

    let lane = laneEndsPx.findIndex(endPx => endPx <= songLeftPx + LANE_TOLERANCE_PX);
    if (lane === -1) lane = laneEndsPx.length;
    laneEndsPx[lane] = songRightPx;

    const leftPx = songLeftPx - viewLeftPx;
    const rightPx = songRightPx - viewLeftPx;
    if (rightPx <= 0 || leftPx >= widthPx) {
      return { loop, lane, leftPx, widthPx: rightPx - leftPx, cutLeft: false, cutRight: false };
    }
    const shownLeftPx = Math.max(0, leftPx);
    return {
      loop,
      lane,
      leftPx: shownLeftPx,
      widthPx: Math.min(widthPx, rightPx) - shownLeftPx,
      cutLeft: leftPx < 0,
      cutRight: rightPx > widthPx,
    };
  });

  return { bars, laneCount: laneEndsPx.length };
}

/**
 * The view scrolled so that `loop`'s bar can be seen, centred when it fits
 * and from its start when it does not. Returns the same view when enough of
 * it is already showing. `minBarSec` is how long the narrowest bar is at
 * this zoom.
 */
export function revealSavedLoop(
  viewport: Viewport,
  loop: SavedLoop,
  songDurationSec: number,
  minBarSec: number,
): Viewport {
  const barSec = Math.max(loop.endSec - loop.startSec, minBarSec);
  const shownSec =
    Math.min(loop.startSec + barSec, viewport.startSec + viewport.durationSec, songDurationSec) -
    Math.max(loop.startSec, viewport.startSec);
  // A bar at the very end of the Song has less than minBarSec after its start.
  const enoughSec = Math.min(minBarSec, songDurationSec - loop.startSec);
  if (shownSec >= enoughSec) return viewport;

  const startSec = loop.startSec - Math.max(0, (viewport.durationSec - barSec) / 2);
  return panViewport(viewport, startSec - viewport.startSec, songDurationSec, viewport.durationSec);
}
