import { describe, expect, it } from 'vitest';
import { installRmsProbe, rms } from '../rmsProbe.ts';

describe('rms', () => {
  it('is 0 for digital silence', () => {
    expect(rms(new Float32Array(128))).toBe(0);
  });

  it('is the amplitude of a constant (DC) signal', () => {
    expect(rms(new Float32Array(64).fill(-0.5))).toBeCloseTo(0.5, 6);
  });

  it('is amplitude / sqrt(2) for a whole number of sine cycles', () => {
    const n = 1000;
    const sine = Float32Array.from({ length: n }, (_, i) => 0.8 * Math.sin((2 * Math.PI * 5 * i) / n));
    expect(rms(sine)).toBeCloseTo(0.5657, 3);
  });

  it('is 0 for an empty block', () => {
    expect(rms(new Float32Array(0))).toBe(0);
  });
});

// A minimal stand-in for the slice of BaseAudioContext the probe touches.
// Nodes record what they connect to, so a test can ask whether audio sent
// to a node reaches another: the same question the real graph answers.
class FakeNode {
  readonly outputs: FakeNode[] = [];
  connect(target: FakeNode) {
    this.outputs.push(target);
    return target;
  }
  reaches(target: FakeNode): boolean {
    return this.outputs.some((n) => n === target || n.reaches(target));
  }
}

class FakeAnalyser extends FakeNode {
  fftSize = 2048;
  block = new Float32Array(0);
  getFloatTimeDomainData(out: Float32Array) {
    out.fill(0);
    out.set(this.block.subarray(0, out.length));
  }
}

function fakeContext() {
  const speakers = new FakeNode();
  const analysers: FakeAnalyser[] = [];
  const ctx = {
    destination: speakers,
    createGain: () => new FakeNode(),
    createAnalyser: () => {
      const a = new FakeAnalyser();
      analysers.push(a);
      return a;
    },
  };
  return { ctx, speakers, analysers };
}

describe('installRmsProbe', () => {
  it('still delivers whatever connects to destination to the speakers', () => {
    const { ctx, speakers } = fakeContext();
    installRmsProbe(ctx as unknown as BaseAudioContext);

    const source = new FakeNode();
    source.connect(ctx.destination);
    expect(ctx.destination).not.toBe(speakers);
    expect(source.reaches(speakers)).toBe(true);
  });

  it('hears whatever connects to destination', () => {
    const { ctx, analysers } = fakeContext();
    installRmsProbe(ctx as unknown as BaseAudioContext);

    const source = new FakeNode();
    source.connect(ctx.destination);
    expect(analysers).toHaveLength(1);
    expect(source.reaches(analysers[0])).toBe(true);
  });

  it('reports the RMS of the block the analyser currently holds', () => {
    const { ctx, analysers } = fakeContext();
    const probe = installRmsProbe(ctx as unknown as BaseAudioContext);

    analysers[0].block = new Float32Array(analysers[0].fftSize).fill(0.25);
    expect(probe.rms()).toBeCloseTo(0.25, 6);

    analysers[0].block = new Float32Array(analysers[0].fftSize);
    expect(probe.rms()).toBe(0);
  });
});
