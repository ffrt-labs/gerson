/**
 * Dev-only output probe for /dev/playback (#103): lets an e2e test ask
 * "is anything actually coming out of the speakers?" without listening.
 *
 * Lives under src/dev/, which the app reaches only through App.tsx's
 * `import.meta.env.DEV` dynamic import, so none of it ships in `pnpm build`.
 */

/** Root-mean-square level of one block of samples; 0 for an empty block. */
export function rms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (const s of samples) sum += s * s;
  return Math.sqrt(sum / samples.length);
}

export interface RmsProbe {
  /** RMS of the most recent block the context sent to its speakers. */
  rms(): number;
}

/**
 * Puts an AnalyserNode between `ctx` and its speakers. From here on
 * `ctx.destination` is a pass-through tap (an own property shadowing the
 * prototype getter) wired tap -> analyser -> real destination, so code that
 * connects to `ctx.destination`, like createTransport, is heard by the probe
 * and still plays out loud, without knowing the probe exists. Install it
 * before anything connects to the destination.
 */
export function installRmsProbe(ctx: BaseAudioContext): RmsProbe {
  const speakers = ctx.destination;
  const tap = ctx.createGain();
  const analyser = ctx.createAnalyser();
  tap.connect(analyser);
  analyser.connect(speakers);
  Object.defineProperty(ctx, 'destination', { value: tap, configurable: true });

  const block = new Float32Array(analyser.fftSize);
  return {
    rms() {
      analyser.getFloatTimeDomainData(block);
      return rms(block);
    },
  };
}
