import { describe, it, expect } from 'vitest';
import { layoutSavedLoopBars, revealSavedLoop } from '../savedLoopBars.ts';
import type { SavedLoop } from '../../domain/types.ts';

const MIN_WIDTH_PX = 24;
const loop = (id: string, startSec: number, endSec: number): SavedLoop => ({ id, name: id, startSec, endSec });

// 100 s across 1000 px: 10 px per second.
const WHOLE = { startSec: 0, durationSec: 100 };
const layout = (loops: SavedLoop[], viewport = WHOLE) =>
  layoutSavedLoopBars(loops, viewport, 1000, 100, MIN_WIDTH_PX);
const lanes = (loops: SavedLoop[], viewport = WHOLE) =>
  Object.fromEntries(layout(loops, viewport).bars.map(b => [b.loop.id, b.lane]));

describe('layoutSavedLoopBars', () => {
  it('places a bar over the seconds its Saved loop covers', () => {
    const { bars, laneCount } = layout([loop('a', 20, 50)]);
    expect(bars).toMatchObject([{ leftPx: 200, widthPx: 300, lane: 0 }]);
    expect(laneCount).toBe(1);
  });

  it('follows the viewport', () => {
    const { bars } = layout([loop('a', 20, 40)], { startSec: 10, durationSec: 50 });
    expect(bars).toMatchObject([{ leftPx: 200, widthPx: 400 }]);
  });

  it('needs no lane when there is nothing saved', () => {
    expect(layout([])).toEqual({ bars: [], laneCount: 0 });
  });

  it('stacks bars that overlap, and reuses a lane once it is free', () => {
    const loops = [loop('later', 60, 70), loop('inner', 15, 20), loop('outer', 10, 40), loop('same', 15, 20)];
    expect(lanes(loops)).toEqual({ outer: 0, inner: 1, same: 2, later: 0 });
    expect(layout(loops).laneCount).toBe(3);
  });

  it('lists bars by start time, the order the panel uses', () => {
    expect(layout([loop('b', 60, 70), loop('a', 10, 20)]).bars.map(b => b.loop.id)).toEqual(['a', 'b']);
  });

  it('keeps back-to-back Saved loops side by side', () => {
    expect(lanes([loop('a', 10, 20.1), loop('b', 20.1, 30)])).toEqual({ a: 0, b: 0 });
  });

  it('widens a very short one to the minimum, and stacks what that covers', () => {
    const loops = [loop('a', 10, 10.1), loop('b', 11, 11.1)];
    const { bars } = layout(loops);
    expect(bars.map(b => b.widthPx)).toEqual([24, 24]);
    expect(bars.map(b => b.lane)).toEqual([0, 1]);
    // Zoomed in ten times they are 100 px apart and share a lane.
    expect(lanes(loops, { startSec: 5, durationSec: 10 })).toEqual({ a: 0, b: 0 });
  });

  it('keeps a widened bar inside the Song when it is right at the end', () => {
    expect(layout([loop('a', 99.9, 100)]).bars).toMatchObject([{ leftPx: 976, widthPx: 24 }]);
  });

  it('does not restack while scrolling', () => {
    const loops = [loop('a', 0, 60), loop('b', 30, 90), loop('c', 80, 95)];
    const before = lanes(loops, { startSec: 0, durationSec: 20 });
    expect(lanes(loops, { startSec: 80, durationSec: 20 })).toEqual(before);
  });

  // The name sits in the part on screen, so that part is what a bar spans.
  it('cuts a bar at the edges of the view', () => {
    const { bars } = layout([loop('a', 10, 90)], { startSec: 40, durationSec: 20 });
    expect(bars).toMatchObject([{ leftPx: 0, widthPx: 1000, cutLeft: true, cutRight: true }]);
  });

  it('keeps the ones outside the view, for the keyboard to reach', () => {
    const { bars } = layout([loop('a', 10, 20), loop('b', 80, 90)], { startSec: 40, durationSec: 20 });
    expect(bars[0].leftPx + bars[0].widthPx).toBeLessThanOrEqual(0);
    expect(bars[1].leftPx).toBeGreaterThanOrEqual(1000);
    expect(bars.map(b => b.widthPx)).toEqual([500, 500]);
  });
});

describe('revealSavedLoop', () => {
  it('leaves the view alone when the bar can be seen', () => {
    const view = { startSec: 40, durationSec: 20 };
    expect(revealSavedLoop(view, loop('a', 45, 46), 100, 1)).toBe(view);
    expect(revealSavedLoop(view, loop('a', 10, 90), 100, 1)).toBe(view);
  });

  it('scrolls to one outside the view, without zooming', () => {
    const next = revealSavedLoop({ startSec: 40, durationSec: 20 }, loop('a', 80, 82), 100, 1);
    expect(next).toEqual({ startSec: 71, durationSec: 20 });
  });

  it('shows the start of one longer than the view', () => {
    const next = revealSavedLoop({ startSec: 0, durationSec: 20 }, loop('a', 40, 90), 100, 1);
    expect(next.startSec).toBe(40);
  });
});
