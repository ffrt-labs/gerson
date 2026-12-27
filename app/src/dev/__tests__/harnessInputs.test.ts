import { describe, expect, it } from 'vitest';
import { parseTempo } from '../harnessInputs.ts';

// CONTEXT.md: Tempo runs from 0.5x to 2x.
describe('parseTempo', () => {
  it('passes a Tempo inside the range through', () => {
    expect(parseTempo('0.75')).toBe(0.75);
  });

  it('clamps a Tempo below 0.5x up to 0.5x', () => {
    expect(parseTempo('0.25')).toBe(0.5);
  });

  it('clamps a Tempo above 2x down to 2x', () => {
    expect(parseTempo('3')).toBe(2);
  });

  it('rejects input that is not a number', () => {
    expect(parseTempo('')).toBeNull();
    expect(parseTempo('abc')).toBeNull();
  });
});
