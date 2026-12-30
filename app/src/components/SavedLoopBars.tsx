import { memo } from 'react';
import type { SavedLoop } from '../domain/types.ts';
import { formatTimecode } from '../format/units.ts';
import { layoutSavedLoopBars } from '../waveform/savedLoopBars.ts';
import type { Viewport } from '../waveform/viewport.ts';

// The gap that keeps stacked bars apart, and the row off the lane below.
const LANE_GAP_PX = 2;

interface SavedLoopBarsProps {
  loops: SavedLoop[];
  pickedId: string | null;
  viewport: Viewport;
  widthPx: number;
  durationSec: number;
  // A bar's height and its least width: a square big enough to hit.
  barSizePx: number;
  onPick: (loop: SavedLoop) => void;
  // A bar took keyboard focus and may be outside the view.
  onReveal: (loop: SavedLoop) => void;
}

/**
 * The row above the loop lane: one bar per Saved loop, over its part of the
 * waveform. Bars are only ever clicked. The Loop region is still drawn,
 * resized and moved in the lane below, and nowhere else.
 */
export const SavedLoopBars = memo(function SavedLoopBars({
  loops,
  pickedId,
  viewport,
  widthPx,
  durationSec,
  barSizePx,
  onPick,
  onReveal,
}: SavedLoopBarsProps) {
  const { bars, laneCount } = layoutSavedLoopBars(loops, viewport, widthPx, durationSec, barSizePx);
  if (bars.length === 0) return null;

  const lanePitchPx = barSizePx + LANE_GAP_PX;

  return (
    <div
      className="saved-loop-bars"
      role="group"
      aria-label="Saved loops on the timeline"
      style={{ height: laneCount * lanePitchPx + LANE_GAP_PX }}
    >
      {bars.map(({ loop, leftPx, widthPx: barWidthPx, lane, cutLeft, cutRight }) => {
        const label = `${loop.name}, ${formatTimecode(loop.startSec)} to ${formatTimecode(loop.endSec)}`;
        const picked = loop.id === pickedId;
        return (
          <button
            key={loop.id}
            type="button"
            className={
              'saved-loop-bar' +
              (picked ? ' saved-loop-bar--picked' : '') +
              (cutLeft ? ' saved-loop-bar--cut-left' : '') +
              (cutRight ? ' saved-loop-bar--cut-right' : '')
            }
            style={{ left: leftPx, top: LANE_GAP_PX + lane * lanePitchPx, width: barWidthPx, height: barSizePx }}
            aria-pressed={picked}
            aria-label={label}
            title={label}
            onClick={() => onPick(loop)}
            onFocus={e => {
              // Not for a click: scrolling the bar away mid-press would lose it.
              if (e.currentTarget.matches(':focus-visible')) onReveal(loop);
            }}
          >
            <span className="saved-loop-bar-name">{loop.name}</span>
          </button>
        );
      })}
    </div>
  );
});
