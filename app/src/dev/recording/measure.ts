/**
 * Dev-only (#127): how early or late a recording landed against a click.
 * Pure arithmetic on samples, so it is testable against a known delay.
 */

// Longer than half a cycle of a bass's low B (31 Hz), so a ringing note reads
// as one smooth decay and only a new attack makes the envelope rise.
const HOLD_SECONDS = 0.025;
const RISE_SECONDS = 0.005;
const ATTACK_FRACTION = 0.25;
const MIN_LEVEL = 0.003;
const RELATIVE_LEVEL = 0.1;

/** For each sample, the loudest |sample| in the `width` samples ending there. */
export function peakHold(samples: Float32Array, width: number): Float32Array {
  const out = new Float32Array(samples.length);
  // Indices of candidate peaks, loudest first.
  const queue = new Int32Array(samples.length);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < samples.length; i++) {
    const level = Math.abs(samples[i]);
    while (tail > head && Math.abs(samples[queue[tail - 1]]) <= level) tail--;
    queue[tail++] = i;
    if (queue[head] <= i - width) head++;
    out[i] = Math.abs(samples[queue[head]]);
  }
  return out;
}

/**
 * The offset of the attack nearest to each expected time, in seconds:
 * positive is late, null means nothing was played there. `expected` is in
 * seconds from the start of `samples`; attacks further than `windowSec` from
 * it are ignored.
 */
export function measureOffsets(
  samples: Float32Array,
  sampleRate: number,
  expected: readonly number[],
  windowSec: number,
): (number | null)[] {
  const envelope = peakHold(samples, Math.round(HOLD_SECONDS * sampleRate));
  const lag = Math.round(RISE_SECONDS * sampleRate);
  const loudest = envelope.reduce((max, v) => Math.max(max, v), 0);
  const floor = Math.max(MIN_LEVEL, loudest * RELATIVE_LEVEL);
  const before = (i: number) => (i >= lag ? envelope[i - lag] : 0);

  return expected.map((time) => {
    const from = Math.max(0, Math.round((time - windowSec) * sampleRate));
    const to = Math.min(samples.length, Math.round((time + windowSec) * sampleRate));
    let steepest = -1;
    let rise = floor;
    for (let i = from; i < to; i++) {
      const r = envelope[i] - before(i);
      if (r > rise) {
        rise = r;
        steepest = i;
      }
    }
    if (steepest < 0) return null;

    const threshold = before(steepest) + ATTACK_FRACTION * rise;
    let onset = Math.max(0, steepest - lag);
    while (envelope[onset] < threshold) onset++;
    return onset / sampleRate - time;
  });
}

export interface OffsetStats {
  hits: number;
  mean: number;
  /** Standard deviation. */
  spread: number;
  min: number;
  max: number;
}

export function summarise(offsets: readonly (number | null)[]): OffsetStats | null {
  const found = offsets.filter((o) => o !== null);
  if (found.length === 0) return null;
  const mean = found.reduce((a, b) => a + b, 0) / found.length;
  const variance = found.reduce((a, b) => a + (b - mean) ** 2, 0) / found.length;
  return {
    hits: found.length,
    mean,
    spread: Math.sqrt(variance),
    min: Math.min(...found),
    max: Math.max(...found),
  };
}
