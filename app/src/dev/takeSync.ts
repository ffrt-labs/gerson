/**
 * Dev-only (#129): plays generated Stems and a generated Take through the
 * real transport and reports how far apart they actually sound. Used by
 * e2e/dev/take-sync.spec.ts, which imports it into the page.
 *
 * Both hold the same clicks in Song time. The Stems play on the left channel
 * only and the mono Take on both, so right is the Take and left minus right
 * is the Stems.
 */

import { createPlaybackContext } from '../playback/context.ts';
import { createTransport, type TakeAudio, type Transport } from '../playback/transport.ts';
import { SAMPLE_RATE } from '../codec/flac.ts';
import type { Heard } from './takeSyncResult.ts';

const SONG_SECONDS = 12;
// Irregular, so a Take that is a whole click off can't look aligned.
const CLICKS = [0.3, 0.75, 1.3, 1.7, 2.3, 2.65, 3.2, 3.8, 4.2, 4.75, 5.3, 5.7, 6.3, 6.65, 7.2, 7.8];
const CLICK_SECONDS = 0.04;
const MAX_LAG_MS = 60;

/** Clicks at `times`, in seconds of the returned audio. */
function clicks(times: number[], seconds: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * SAMPLE_RATE));
  for (const time of times) {
    const start = Math.round(time * SAMPLE_RATE);
    for (let i = 0; i < CLICK_SECONDS * SAMPLE_RATE; i++) {
      const t = i / SAMPLE_RATE;
      if (start + i >= 0 && start + i < out.length) {
        out[start + i] = 0.5 * Math.cos(2 * Math.PI * 1500 * t) * Math.exp(-t * 100);
      }
    }
  }
  return out;
}

/** A Take of the clicks between two points of the Song, as if recorded at `tempo`. */
function clickTake(tempo: number, startSec = 0, endSec = SONG_SECONDS, shiftSec = 0.02): TakeAudio {
  const toTake = (songSec: number) => shiftSec + (songSec - startSec) / tempo;
  const inside = CLICKS.filter((c) => c >= startSec && c < endSec);
  return { samples: clicks(inside.map(toTake), toTake(endSec)), tempo, startSec, shiftSec };
}

/** Peak level per millisecond. */
function envelope(samples: Float32Array): Float32Array {
  const step = SAMPLE_RATE / 1000;
  return Float32Array.from({ length: Math.floor(samples.length / step) }, (_, ms) => {
    let peak = 0;
    for (let i = Math.floor(ms * step); i < (ms + 1) * step; i++) peak = Math.max(peak, Math.abs(samples[i] ?? 0));
    return peak;
  });
}

function onsets(levels: Float32Array): number[] {
  const found: number[] = [];
  for (let ms = 0; ms < levels.length; ms++) {
    if (levels[ms] > 0.05) {
      found.push(ms / 1000);
      ms += 100;
    }
  }
  return found;
}

/** The shift, in ms, at which the two envelopes match best. */
function lag(reference: Float32Array, other: Float32Array): number {
  let best = 0;
  let at = NaN;
  for (let shift = -MAX_LAG_MS; shift <= MAX_LAG_MS; shift++) {
    let sum = 0;
    for (let i = Math.max(0, -shift); i < Math.min(reference.length, other.length - shift); i++) {
      sum += reference[i] * other[i + shift];
    }
    if (sum > best) {
      best = sum;
      at = shift;
    }
  }
  return at;
}

interface Stage {
  transport: Transport;
  wait(seconds: number): Promise<void>;
  /** Everything heard from now until `during` finishes. */
  capture(during: () => Promise<void>): Promise<Heard>;
}

/** Sets up the transport with the generated Stems, runs `scenario`, cleans up. */
async function withStage(scenario: (stage: Stage) => Promise<Heard[]>): Promise<Heard[]> {
  const ctx = createPlaybackContext();
  await ctx.resume();
  const url = URL.createObjectURL(new Blob([`
    registerProcessor('take-sync-capture', class extends AudioWorkletProcessor {
      process([input]) {
        if (input.length === 2) this.port.postMessage(input.map((c) => c.slice()));
        return true;
      }
    });`], { type: 'text/javascript' }));
  await ctx.audioWorklet.addModule(url);
  URL.revokeObjectURL(url);

  // Stands in for the speakers, like rmsProbe.ts.
  const recorder = new AudioWorkletNode(ctx, 'take-sync-capture', {
    outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit',
  });
  recorder.connect(ctx.destination);
  Object.defineProperty(ctx, 'destination', { value: recorder });
  let blocks: Float32Array[][] = [];
  recorder.port.onmessage = ({ data }) => blocks.push(data);

  const silent = () => new Float32Array(SONG_SECONDS * SAMPLE_RATE);
  const transport = await createTransport(ctx, async (role) => ({
    channels: [role === 'drums' ? clicks(CLICKS, SONG_SECONDS) : silent(), silent()],
  }));
  const wait = (seconds: number) => new Promise<void>((resolve) => setTimeout(resolve, seconds * 1000));

  try {
    return await scenario({
      transport,
      wait,
      async capture(during) {
        blocks = [];
        await during();
        const heard = blocks;
        const length = heard.reduce((n, [left]) => n + left.length, 0);
        const stems = new Float32Array(length);
        const take = new Float32Array(length);
        let offset = 0;
        for (const [left, right] of heard) {
          take.set(right, offset);
          stems.set(left.map((v, i) => v - right[i]), offset);
          offset += left.length;
        }
        const [stemLevels, takeLevels] = [envelope(stems), envelope(take)];
        return { stems: onsets(stemLevels), take: onsets(takeLevels), lagMs: lag(stemLevels, takeLevels) };
      },
    });
  } finally {
    await transport.dispose();
    await ctx.close();
  }
}

/** Each plays its steps in real time and returns what was heard along the way. */
export const scenarios = {
  tempos: () => withStage(async ({ transport, wait, capture }) => {
    await transport.setTake(clickTake(0.5));
    const heard: Heard[] = [];
    for (const tempo of [0.5, 1, 2]) {
      transport.setRate(tempo);
      transport.seek(0);
      heard.push(await capture(async () => {
        transport.play();
        await wait(3);
        transport.pause();
        await wait(0.3);
      }));
    }
    return heard;
  }),

  changes: () => withStage(async ({ transport, wait, capture }) => {
    await transport.setTake(clickTake(0.5));
    transport.play();
    await wait(0.5);
    transport.seek(2);
    transport.setRate(0.7);
    await wait(0.5);
    transport.pause();
    await wait(0.3);
    transport.setRate(1);
    transport.play();
    const changed = await capture(() => wait(2));
    // Three clicks here. The same numbers in the Take's own time hold one, so
    // loop points that were not converted can't pass for these.
    transport.seek(3.1);
    transport.setLoop({ startSec: 3.1, endSec: 4.5 });
    await wait(0.3);
    return [changed, await capture(() => wait(4))];
  }),

  partial: () => withStage(async ({ transport, wait, capture }) => {
    // Holds the clicks at 1.3, 1.7 and 2.3 only.
    await transport.setTake(clickTake(0.5, 1, 2.5));
    const through = await capture(async () => {
      transport.play();
      await wait(4);
    });
    transport.seek(2);
    transport.setLoop({ startSec: 2, endSec: 3 });
    await wait(0.3);
    const acrossEnd = await capture(() => wait(4));
    // From inside the Take back to before it starts.
    transport.seek(0.5);
    transport.setLoop({ startSec: 0.5, endSec: 1.5 });
    await wait(0.3);
    return [through, acrossEnd, await capture(() => wait(4))];
  }),

  swaps: () => withStage(async ({ transport, wait, capture }) => {
    await transport.setTake(clickTake(1));
    transport.play();
    // The Take really starts 20 ms in. Saying it starts 10 ms before its
    // audio does makes it sound 30 ms late.
    transport.setTakeShift(-0.01);
    await wait(0.2);
    const shifted = await capture(() => wait(1.5));
    await transport.setTake(clickTake(0.5));
    await wait(0.3);
    const joined = await capture(() => wait(2));
    await transport.setTake(null);
    await wait(0.2);
    const removed = await capture(() => wait(1));
    await transport.setTake(clickTake(0.5));
    transport.setTakeMuted(true);
    await wait(0.2);
    const muted = await capture(() => wait(1));
    transport.setTakeMuted(false);
    transport.setVolume(0);
    await wait(0.2);
    return [shifted, joined, removed, muted, await capture(() => wait(1))];
  }),
};
