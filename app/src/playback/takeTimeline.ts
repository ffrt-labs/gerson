/**
 * Converts between Song time and a Take's own time. A Take is stored as
 * played (docs/adr/0001-takes-are-stored-as-played.md), so one recorded at
 * 0.5x holds two seconds of audio per second of Song. Pure arithmetic: the
 * transport works in Song time and only the Take's node sees these values.
 */

import type { ScheduleAnchor } from './anchor.ts';

export interface TakeTiming {
  /** The Tempo the Take was played at. */
  readonly tempo: number;
  /** Where in the Song the Take starts, in seconds. */
  readonly startSec: number;
  /**
   * How far into the Take's audio that start is, in real seconds. A Take
   * that was recorded late by the audio interface has a positive shift.
   */
  readonly shiftSec: number;
}

/** The position in the Take's audio that belongs at `songSec`. Outside the audio (including below 0) there is nothing to hear. */
export function takeTimeAt(songSec: number, timing: TakeTiming): number {
  return timing.shiftSec + (songSec - timing.startSec) / timing.tempo;
}

/**
 * The Stems' anchor as the Take's node needs it: the same instant, with
 * position, rate and loop points in the Take's own time. A disabled loop
 * (equal points) stays disabled, and an absent `input` stays absent, so a
 * change that isn't a seek doesn't become one (anchor.ts, footgun 2).
 */
export function toTakeAnchor(anchor: ScheduleAnchor, timing: TakeTiming): ScheduleAnchor {
  return {
    ...anchor,
    rate: anchor.rate / timing.tempo,
    loopStart: takeTimeAt(anchor.loopStart, timing),
    loopEnd: takeTimeAt(anchor.loopEnd, timing),
    ...(anchor.input !== undefined ? { input: takeTimeAt(anchor.input, timing) } : {}),
  };
}
