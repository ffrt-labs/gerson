import { describe, expect, it } from 'vitest';
import { measureOffsets, peakHold, summarise } from '../measure.ts';
import { clickTimes, clickTrack, takeTimeAt } from '../timeline.ts';

const RATE = 44100;
const WINDOW = 0.3;

/** Repeatable noise, so a failure is reproducible. */
function noise(length: number, level: number): Float32Array {
  let seed = 1;
  return Float32Array.from({ length }, () => {
    seed = (seed * 16807) % 2147483647;
    return level * ((seed / 2147483647) * 2 - 1);
  });
}

/** Ringing low notes, one per time: each still sounds when the next starts. */
function bassNotes(times: number[], seconds: number, hz = 41.2): Float32Array {
  const out = noise(Math.round(seconds * RATE), 0.002);
  times.forEach((time, n) => {
    const start = Math.round(time * RATE);
    const end = n + 1 < times.length ? Math.round(times[n + 1] * RATE) : out.length;
    for (let i = start; i < end; i++) {
      const t = (i - start) / RATE;
      out[i] += 0.5 * Math.cos(2 * Math.PI * hz * t) * Math.exp(-t * 1.5);
    }
  });
  return out;
}

describe('peakHold', () => {
  it('holds each peak for exactly the given width', () => {
    expect([...peakHold(Float32Array.from([0, -3, 1, 0, 2, 0]), 3)]).toEqual([0, 3, 3, 3, 2, 2]);
  });
});

describe('measureOffsets', () => {
  const times = clickTimes(6);

  it.each([0, 0.0123, 0.08, -0.03])('finds a known delay of %f s in a noisy click', (delay) => {
    const track = clickTrack(6, RATE);
    const recorded = noise(track.length + RATE, 0.005);
    const shift = Math.round(delay * RATE);
    track.forEach((s, i) => {
      if (i + shift >= 0) recorded[i + shift] += 0.3 * s;
    });

    const offsets = measureOffsets(recorded, RATE, times, WINDOW);
    for (const offset of offsets) expect(Math.abs(offset! - delay)).toBeLessThan(0.0005);
  });

  it('finds each new note while the previous one still rings', () => {
    const played = times.map((t, i) => t + [0.02, -0.015, 0.04, 0, -0.03, 0.01][i]);
    const offsets = measureOffsets(bassNotes(played, 6), RATE, times, WINDOW);
    offsets.forEach((offset, i) => expect(Math.abs(offset! - (played[i] - times[i]))).toBeLessThan(0.002));
  });

  it('reports a missed click as null and still measures the others', () => {
    const played = times.filter((_, i) => i !== 2);
    const track = new Float32Array(6 * RATE);
    const one = clickTrack(1, RATE).subarray(Math.round(0.5 * RATE));
    for (const t of played) track.set(one.subarray(0, 2000), Math.round(t * RATE));

    const offsets = measureOffsets(track, RATE, times, WINDOW);
    expect(offsets[2]).toBeNull();
    expect(offsets.filter((o) => o !== null)).toHaveLength(5);
  });

  it('hears nothing in silence or a quiet input', () => {
    expect(measureOffsets(new Float32Array(RATE), RATE, [0.5], WINDOW)).toEqual([null]);
    expect(measureOffsets(noise(RATE, 0.002), RATE, [0.5], WINDOW)).toEqual([null]);
  });
});

describe('summarise', () => {
  it('skips missed hits', () => {
    const stats = summarise([0.01, null, 0.03])!;
    expect(stats.hits).toBe(2);
    expect(stats.mean).toBeCloseTo(0.02);
    expect(stats.spread).toBeCloseTo(0.01);
    expect([stats.min, stats.max]).toEqual([0.01, 0.03]);
  });

  it('is null when nothing was hit', () => {
    expect(summarise([null, null])).toBeNull();
  });
});

describe('takeTimeAt', () => {
  it('stretches Song time by the Tempo but never the delay, which is real time', () => {
    const take = { tempo: 0.5, songStart: 1, correction: 0.02 };
    expect(takeTimeAt(0, take)).toBeCloseTo(1.02);
    expect(takeTimeAt(3, take)).toBeCloseTo(7.02);
  });
});
