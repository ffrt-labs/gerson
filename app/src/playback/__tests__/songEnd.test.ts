import { describe, it, expect } from 'vitest';
import type { Role } from '../../domain/types.ts';
import { createTransportEngine, type GainLike, type StretchLike } from '../transport.ts';
import { playFromPlayhead, stopAtSongEnd } from '../songEnd.ts';

const DURATION = 10;

function setup() {
  const clock = { t: 0 };
  const node = (): StretchLike => ({ configure() {}, schedule() {}, addBuffers: () => 0 });
  const gain = (): GainLike => ({ gain: { value: 1 } });
  const four = <T>(make: () => T): Record<Role, T> => ({ vocals: make(), drums: make(), bass: make(), other: make() });
  return { clock, engine: createTransportEngine(four(node), four(gain), () => clock.t) };
}

describe('stopAtSongEnd', () => {
  it('leaves playback alone before the end', () => {
    const { clock, engine } = setup();
    engine.play();
    clock.t = 9;
    expect(stopAtSongEnd(engine, clock.t, DURATION)).toBe(false);
    expect(engine.isPlaying()).toBe(true);
  });

  it('pauses once, with the playhead exactly at the end', () => {
    const { clock, engine } = setup();
    engine.play();
    clock.t = 10.3;
    expect(stopAtSongEnd(engine, clock.t, DURATION)).toBe(true);
    expect(engine.isPlaying()).toBe(false);
    expect(engine.getPosition(clock.t)).toBe(DURATION);
    clock.t = 60;
    expect(engine.getPosition(clock.t)).toBe(DURATION);
    expect(stopAtSongEnd(engine, clock.t, DURATION)).toBe(false);
  });

  it('follows the tempo rather than wall time', () => {
    const { clock, engine } = setup();
    engine.setRate(0.5);
    engine.play();
    clock.t = 15;
    expect(stopAtSongEnd(engine, clock.t, DURATION)).toBe(false);
    clock.t = 20.2;
    expect(stopAtSongEnd(engine, clock.t, DURATION)).toBe(true);
  });

  it('never stops an engaged loop, even one ending at the end of the Song', () => {
    const { clock, engine } = setup();
    engine.setLoop({ startSec: 6, endSec: DURATION });
    engine.play();
    for (clock.t = 0.1; clock.t < 50; clock.t += 0.1) {
      expect(stopAtSongEnd(engine, clock.t, DURATION)).toBe(false);
    }
  });
});

describe('playFromPlayhead', () => {
  it('restarts from the beginning when parked at the end', () => {
    const { clock, engine } = setup();
    engine.seek(DURATION);
    clock.t = 1;
    playFromPlayhead(engine, clock.t, DURATION);
    expect(engine.isPlaying()).toBe(true);
    clock.t = 2.05;
    expect(engine.getPosition(clock.t)).toBeCloseTo(1, 9);
    expect(stopAtSongEnd(engine, clock.t, DURATION)).toBe(false);
  });

  it('resumes from where it was paused otherwise', () => {
    const { clock, engine } = setup();
    engine.seek(4);
    clock.t = 1;
    playFromPlayhead(engine, clock.t, DURATION);
    clock.t = 2.05;
    expect(engine.getPosition(clock.t)).toBeCloseTo(5, 9);
  });
});
