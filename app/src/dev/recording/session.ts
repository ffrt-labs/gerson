/**
 * Dev-only (#127): plays a click, records an input on the same AudioContext
 * clock, and plays the result back. Uses the player's own context and
 * stretcher so the numbers carry over to recording Takes.
 */

import SignalsmithStretch from 'signalsmith-stretch';
import { createPlaybackContext } from '../../playback/context.ts';
import { measureOffsets, summarise, type OffsetStats } from './measure.ts';
import { clickTimes, clickTrack, takeRate, takeTimeAt, type TakeTiming } from './timeline.ts';

/** Input id of the built-in check: the click itself, SELF_TEST_DELAY late. */
export const SELF_TEST = 'self-test';
export const SELF_TEST_DELAY = 0.025;

const RECORDER_NAME = 'gerson-take-recorder';
// Reports the level of every channel, and while recording also the samples of
// one, stamped with the context frame they arrived on.
const RECORDER_SOURCE = `
registerProcessor('${RECORDER_NAME}', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.channel = -1;
    this.peaks = [];
    this.blocks = 0;
    this.port.onmessage = (e) => { this.channel = e.data; };
  }
  process([input]) {
    input.forEach((samples, c) => {
      for (const s of samples) this.peaks[c] = Math.max(this.peaks[c] || 0, Math.abs(s));
    });
    if (this.channel >= 0) {
      const samples = (input[this.channel] || new Float32Array(128)).slice();
      this.port.postMessage({ frame: currentFrame, samples }, [samples.buffer]);
    }
    if (++this.blocks % 32 === 0) {
      this.port.postMessage({ peaks: this.peaks });
      this.peaks = [];
    }
    return true;
  }
});`;

type RecorderMessage = { frame: number; samples: Float32Array } | { peaks: number[] };

const LEAD_SECONDS = 0.5;
const TAIL_SECONDS = 0.6;
const HIT_WINDOW_SECONDS = 0.3;

export type ClickPath = 'direct' | 'stretcher';

export interface RunOptions {
  channel: number;
  clicks: number;
  tempo: number;
  path: ClickPath;
}

export interface Run extends RunOptions {
  id: number;
  input: string;
  /** Seconds, as reported by the browser. null: it doesn't say. */
  baseLatency: number;
  outputLatency: number;
  inputLatency: number | null;
  timing: TakeTiming;
  /** Late (+) or early (-) before any correction, per click. */
  raw: (number | null)[];
  /** The same after correction. */
  corrected: (number | null)[];
  stats: OffsetStats | null;
  samples: Float32Array;
}

export interface OpenInput {
  label: string;
  channels: number;
  /** What the browser actually applied; null for the self-test. */
  settings: MediaTrackSettings | null;
}

const wait = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

export class RecordingSession {
  onLevels: (peaks: number[]) => void = () => {};

  private readonly ctx: AudioContext;
  private readonly recorder: AudioWorkletNode;
  /** Everything the click plays through; the self-test taps it. */
  private readonly clickBus: GainNode;
  private stream: MediaStream | null = null;
  private source: AudioNode | null = null;
  private open: OpenInput | null = null;
  private blocks: { frame: number; samples: Float32Array }[] = [];
  private stopPlayback: (() => void) | null = null;
  private runs = 0;

  private constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.clickBus = ctx.createGain();
    this.clickBus.connect(ctx.destination);
    this.recorder = new AudioWorkletNode(ctx, RECORDER_NAME, { numberOfInputs: 1, numberOfOutputs: 1 });
    // Outputs silence; connected only so the browser keeps it running.
    this.recorder.connect(ctx.destination);
    this.recorder.port.onmessage = ({ data }: MessageEvent<RecorderMessage>) => {
      if ('peaks' in data) this.onLevels(data.peaks);
      else this.blocks.push(data);
    };
  }

  /** Call from a click handler, or the browser keeps the context suspended. */
  static async create(): Promise<RecordingSession> {
    const ctx = createPlaybackContext();
    await ctx.resume();
    const url = URL.createObjectURL(new Blob([RECORDER_SOURCE], { type: 'text/javascript' }));
    try {
      await ctx.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    return new RecordingSession(ctx);
  }

  async openInput(deviceId: string): Promise<OpenInput> {
    this.closeInput();
    if (deviceId === SELF_TEST) {
      const delay = this.ctx.createDelay(1);
      delay.delayTime.value = SELF_TEST_DELAY;
      this.clickBus.connect(delay);
      delay.connect(this.recorder);
      this.source = delay;
      this.open = { label: `Self-test (${SELF_TEST_DELAY * 1000} ms)`, channels: 1, settings: null };
      return this.open;
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        channelCount: { ideal: 2 },
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    const track = stream.getAudioTracks()[0];
    const settings = track.getSettings();
    this.stream = stream;
    this.source = this.ctx.createMediaStreamSource(stream);
    this.source.connect(this.recorder);
    this.open = { label: track.label, channels: settings.channelCount ?? 1, settings };
    return this.open;
  }

  private closeInput(): void {
    if (this.open && !this.stream && this.source) this.clickBus.disconnect(this.source);
    this.source?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.source = null;
    this.stream = null;
    this.open = null;
  }

  async record(options: RunOptions): Promise<Run> {
    const input = this.open;
    if (!input) throw new Error('Choose an input first.');
    this.stop();
    const { ctx } = this;
    const { channel, clicks, tempo, path } = options;

    const track = clickTrack(clicks, ctx.sampleRate);
    const duration = track.length / ctx.sampleRate / tempo;
    this.blocks = [];
    this.recorder.port.postMessage(channel);

    let release: () => void;
    let startAt: number;
    if (path === 'stretcher') {
      const node = await this.stretcher(track, this.clickBus);
      startAt = ctx.currentTime + LEAD_SECONDS;
      node.schedule({ output: startAt, outputTime: startAt, active: true, input: 0, rate: tempo, loopStart: 0, loopEnd: 0 });
      release = () => node.disconnect();
    } else {
      startAt = ctx.currentTime + LEAD_SECONDS;
      release = this.scheduleClicks(clicks, startAt, tempo);
    }

    // The browser only settles on an output delay once audio is flowing, and
    // it can wander, so average it over the recording.
    const latencies: number[] = [];
    const endAt = startAt + duration + TAIL_SECONDS;
    while (ctx.currentTime < endAt) {
      await wait(0.1);
      if (ctx.currentTime > startAt) latencies.push(ctx.outputLatency || 0);
    }
    this.recorder.port.postMessage(-1);
    await wait(0.1);
    release();

    const { samples, startTime } = this.joinBlocks();
    const outputLatency = latencies.reduce((a, b) => a + b, 0) / Math.max(1, latencies.length);
    // Not in TypeScript's MediaTrackSettings, but Chrome reports it.
    const inputLatency = (input.settings as { latency?: number } | null)?.latency ?? null;
    const timing: TakeTiming = {
      tempo,
      songStart: startAt - startTime,
      // The self-test never leaves the browser, so there is nothing to correct.
      correction: input.settings ? outputLatency + (inputLatency ?? 0) : 0,
    };
    const expected = clickTimes(clicks).map((t) => takeTimeAt(t, timing));
    const corrected = measureOffsets(samples, ctx.sampleRate, expected, HIT_WINDOW_SECONDS);

    return {
      ...options,
      id: ++this.runs,
      input: input.label,
      baseLatency: ctx.baseLatency,
      outputLatency,
      inputLatency,
      timing,
      corrected,
      raw: corrected.map((o) => (o === null ? null : o + timing.correction)),
      stats: summarise(corrected),
      samples,
    };
  }

  /** Plays a recording at a Song Tempo, optionally with the click it was played to. */
  async play(run: Run, songTempo: number, withClick: boolean): Promise<void> {
    this.stop();
    const { ctx } = this;
    const nodes = [await this.stretcher(run.samples.slice(), ctx.destination)];
    const inputs = [{ input: takeTimeAt(0, run.timing), rate: takeRate(songTempo, run.timing) }];
    if (withClick) {
      nodes.push(await this.stretcher(clickTrack(run.clicks, ctx.sampleRate), ctx.destination));
      inputs.push({ input: 0, rate: songTempo });
    }
    const at = ctx.currentTime + 0.2;
    nodes.forEach((node, i) =>
      node.schedule({ output: at, outputTime: at, active: true, loopStart: 0, loopEnd: 0, ...inputs[i] }),
    );
    this.stopPlayback = () => nodes.forEach((node) => node.disconnect());
  }

  stop(): void {
    this.stopPlayback?.();
    this.stopPlayback = null;
  }

  async dispose(): Promise<void> {
    this.stop();
    this.closeInput();
    await this.ctx.close();
  }

  private async stretcher(samples: Float32Array, destination: AudioNode) {
    const node = await SignalsmithStretch(this.ctx, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
    });
    await node.configure({ splitComputation: true });
    await node.addBuffers([samples], [samples.buffer as ArrayBuffer]);
    node.connect(destination);
    return node;
  }

  private scheduleClicks(count: number, startAt: number, tempo: number): () => void {
    const { ctx } = this;
    const one = clickTrack(1, ctx.sampleRate);
    const buffer = ctx.createBuffer(1, one.length, ctx.sampleRate);
    buffer.copyToChannel(one as Float32Array<ArrayBuffer>, 0);
    const first = clickTimes(1)[0];
    const sources = clickTimes(count).map((time) => {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(this.clickBus);
      source.start(startAt + time / tempo, first);
      return source;
    });
    return () => sources.forEach((s) => s.disconnect());
  }

  private joinBlocks(): { samples: Float32Array; startTime: number } {
    if (this.blocks.length === 0) throw new Error('Nothing was recorded.');
    const first = this.blocks[0].frame;
    const last = this.blocks[this.blocks.length - 1];
    const samples = new Float32Array(last.frame + last.samples.length - first);
    for (const block of this.blocks) samples.set(block.samples, block.frame - first);
    this.blocks = [];
    return { samples, startTime: first / this.ctx.sampleRate };
  }
}
