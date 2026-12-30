import { describe, expect, it } from 'vitest';
import type { ScheduleAnchor } from '../anchor.ts';
import { takeTimeAt, toTakeAnchor } from '../takeTimeline.ts';

const half = { tempo: 0.5, startSec: 10, shiftSec: 0.03 };
const anchor: ScheduleAnchor = { output: 3, outputTime: 3, active: true, rate: 1, loopStart: 0, loopEnd: 0 };

describe('takeTimeAt', () => {
  it('puts the start of the Take at its shift, whatever its Tempo', () => {
    expect(takeTimeAt(10, half)).toBeCloseTo(0.03);
    expect(takeTimeAt(10, { ...half, tempo: 2 })).toBeCloseTo(0.03);
  });

  it('spends more of the Take per second of Song the slower it was played', () => {
    expect(takeTimeAt(13, half)).toBeCloseTo(6.03);
    expect(takeTimeAt(13, { ...half, tempo: 2 })).toBeCloseTo(1.53);
  });

  it('is negative before the Take begins', () => {
    expect(takeTimeAt(0, half)).toBeLessThan(0);
  });
});

describe('toTakeAnchor', () => {
  it.each([[0.5, 1], [1, 2], [2, 4]])('at Song Tempo %d plays a 0.5x Take at rate %d', (rate, expected) => {
    expect(toTakeAnchor({ ...anchor, rate }, half).rate).toBe(expected);
  });

  it('keeps the instant and converts loop points', () => {
    const result = toTakeAnchor({ ...anchor, loopStart: 11, loopEnd: 12 }, half);
    expect(result).toMatchObject({ output: 3, outputTime: 3, active: true });
    expect(result.loopStart).toBeCloseTo(2.03);
    expect(result.loopEnd).toBeCloseTo(4.03);
  });

  it('keeps a disabled loop disabled', () => {
    const result = toTakeAnchor({ ...anchor, loopStart: 0, loopEnd: 0 }, half);
    expect(result.loopStart).toBe(result.loopEnd);
  });

  it('has an input only when the Stems\' anchor is a seek', () => {
    expect('input' in toTakeAnchor(anchor, half)).toBe(false);
    expect(toTakeAnchor({ ...anchor, input: 0 }, half).input).toBeCloseTo(-19.97);
  });
});
