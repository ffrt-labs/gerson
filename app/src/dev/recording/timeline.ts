/**
 * Dev-only (#127): the click, and the conversion between Song time and a
 * Take's own time (docs/adr/0001-takes-are-stored-as-played.md).
 */

/** Seconds of Song time between clicks. */
export const CLICK_INTERVAL = 0.75;
/** Song time of the first click. */
export const FIRST_CLICK = 0.5;

const CLICK_SECONDS = 0.03;
const CLICK_HZ = 1500;
const TAIL_SECONDS = 0.5;

export function clickTimes(count: number): number[] {
  return Array.from({ length: count }, (_, i) => FIRST_CLICK + i * CLICK_INTERVAL);
}

/** A mono track of `count` clicks at 1x, each starting at full level. */
export function clickTrack(count: number, sampleRate: number): Float32Array {
  const times = clickTimes(count);
  const track = new Float32Array(Math.ceil((times[count - 1] + TAIL_SECONDS) * sampleRate));
  const length = Math.round(CLICK_SECONDS * sampleRate);
  for (const time of times) {
    const start = Math.round(time * sampleRate);
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      track[start + i] = 0.6 * Math.cos(2 * Math.PI * CLICK_HZ * t) * Math.exp(-t * 150);
    }
  }
  return track;
}

export interface TakeTiming {
  /** The Tempo the Take was played at. */
  tempo: number;
  /** Seconds into the Take's audio at which Song time 0 was scheduled to sound. */
  songStart: number;
  /** Delay correction, in real seconds. */
  correction: number;
}

/** Where in the Take's audio a point of the Song was played. */
export function takeTimeAt(songTime: number, take: TakeTiming): number {
  return take.songStart + take.correction + songTime / take.tempo;
}

/** The stretcher rate that makes a Take follow the Song's Tempo. */
export function takeRate(songTempo: number, take: TakeTiming): number {
  return songTempo / take.tempo;
}
