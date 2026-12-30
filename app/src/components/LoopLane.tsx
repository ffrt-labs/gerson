import { useEffect, useRef, type MouseEvent as ReactMouseEvent } from 'react';
import type { LoopRegion } from '../domain/types.ts';
import type { Viewport } from '../waveform/viewport.ts';
import { secondsAtX, playheadX } from '../waveform/geometry.ts';
import { sizeCanvas } from '../waveform/sizeCanvas.ts';
import { drawLoopLane } from '../waveform/lane.ts';
import {
  hitTestLoopLane,
  dragToRegion,
  resizeStart,
  resizeEnd,
  moveRegion,
  clampRegionToDuration,
  type LoopDragMode,
} from '../waveform/loop.ts';

export const LOOP_LANE_HEIGHT_PX = 30;

// The amber A/B markers. 16px wide, each containing its own letter as a
// flex-centred child — a letter positioned separately from the handle
// drifts off the amber as the region moves and becomes illegible against
// the waveform behind it.
const HANDLE_WIDTH_PX = 16;

// A grab within this many CSS pixels of an edge resizes it instead of
// starting a new region or moving the middle — a fixed screen-space
// tolerance (like the Stage's own drag threshold), not one that shrinks
// with zoom, so the edge stays just as grabbable at any span.
const EDGE_GRAB_PX = 8;

interface LoopLaneProps {
  loop: LoopRegion | null;
  loopEnabled: boolean;
  viewport: Viewport;
  widthPx: number;
  durationSec: number;
  dpr: number;
  // The gesture tells a region drawn from scratch ('create') from an adjusted one.
  onChangeLoop: (region: LoopRegion, gesture: LoopDragMode) => void;
  // A drag has drawn a new region, rather than resized or moved this one.
  // Called once, as the drag ends, on the handler from when it began: that
  // one still knows the loop the drag replaced.
  onLoopDrawn: () => void;
}

interface DragState {
  mode: LoopDragMode;
  anchorSec: number; // 'create': the fixed edge. 'move': the point grabbed, for a pure delta.
  startRegion: LoopRegion | null; // the region as of mousedown — the opposite edge never moves mid-drag
}

// The dedicated loop lane (§5.4): a drag here is the only way to create,
// resize, or move the loop region — the waveform underneath stays
// click-to-seek and drag-to-scrub, unambiguous, because it never sees this
// component's drag handlers. The canvas draws the region fill; the two
// handles are DOM children over it (see HANDLE_WIDTH_PX).
export function LoopLane({ loop, loopEnabled, viewport, widthPx, durationSec, dpr, onChangeLoop, onLoopDrawn }: LoopLaneProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const physicalWidth = Math.round(widthPx * dpr);
  const physicalHeight = Math.round(LOOP_LANE_HEIGHT_PX * dpr);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = sizeCanvas(canvas, physicalWidth, physicalHeight);
    if (!ctx) return;

    const region = loop
      ? {
          startXPx: playheadX(loop.startSec, viewport, physicalWidth),
          endXPx: playheadX(loop.endSec, viewport, physicalWidth),
        }
      : null;
    drawLoopLane(ctx, region, physicalWidth, physicalHeight, loopEnabled);
  }, [loop, loopEnabled, viewport, physicalWidth, physicalHeight]);

  const dragRef = useRef<DragState | null>(null);

  const handleMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;

    const downSec = secondsAtX(e.clientX - rect.left, viewport, rect.width);
    const edgeToleranceSec = (EDGE_GRAB_PX / rect.width) * viewport.durationSec;
    const mode = hitTestLoopLane(downSec, loop, edgeToleranceSec);

    const drag: DragState = { mode, anchorSec: downSec, startRegion: loop };
    dragRef.current = drag;

    // Nothing commits until the pointer actually moves — a plain click
    // (mousedown immediately followed by mouseup) never fires this, so it
    // stays a no-op rather than stamping a zero-length region.
    let moved = false;
    const handleMove = (moveEvent: MouseEvent) => {
      moved = true;
      const currentSec = secondsAtX(moveEvent.clientX - rect.left, viewport, rect.width);
      let next: LoopRegion | null = null;

      switch (drag.mode) {
        case 'create':
          next = dragToRegion(drag.anchorSec, currentSec);
          break;
        case 'resize-start':
          if (drag.startRegion) next = resizeStart(drag.startRegion, currentSec);
          break;
        case 'resize-end':
          if (drag.startRegion) next = resizeEnd(drag.startRegion, currentSec, durationSec);
          break;
        case 'move':
          if (drag.startRegion) next = moveRegion(drag.startRegion, currentSec - drag.anchorSec, durationSec);
          break;
      }

      if (next) onChangeLoop(clampRegionToDuration(next, durationSec), drag.mode);
    };

    const handleUp = () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      dragRef.current = null;
      if (moved && drag.mode === 'create') onLoopDrawn();
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
  };

  // In CSS pixels — the handles are DOM, not canvas, so they use the same
  // space the lane's own box does.
  const startX = loop ? playheadX(loop.startSec, viewport, widthPx) : 0;
  const endX = loop ? playheadX(loop.endSec, viewport, widthPx) : 0;
  const showHandle = (x: number) => loop !== null && x >= 0 && x <= widthPx;

  return (
    <div
      className="loop-lane"
      style={{ height: LOOP_LANE_HEIGHT_PX }}
      onMouseDown={handleMouseDown}
    >
      <canvas ref={canvasRef} className="loop-lane-canvas" style={{ width: widthPx, height: LOOP_LANE_HEIGHT_PX }} />
      {showHandle(startX) && (
        <div
          className="loop-lane-handle mono"
          style={{ left: startX - HANDLE_WIDTH_PX / 2, width: HANDLE_WIDTH_PX }}
          aria-hidden="true"
        >
          A
        </div>
      )}
      {showHandle(endX) && (
        <div
          className="loop-lane-handle mono"
          style={{ left: endX - HANDLE_WIDTH_PX / 2, width: HANDLE_WIDTH_PX }}
          aria-hidden="true"
        >
          B
        </div>
      )}
    </div>
  );
}
