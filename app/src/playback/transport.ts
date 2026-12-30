/**
 * The four-stretcher transport (spec §4.1–§4.3). Owns one
 * `signalsmith-stretch` AudioWorkletNode per Role, each followed by a plain
 * GainNode for trivially-live per-stem gain and mute. No storage, no Song —
 * callers hand it already-decoded buffers. At most one Take plays alongside
 * them, on a fifth node that exists only once a Take has been set.
 */

import SignalsmithStretch from 'signalsmith-stretch';
import type { StretchNode } from 'signalsmith-stretch';
import type { LoopRegion, Role } from '../domain/types.ts';
import { ROLES } from '../domain/types.ts';
import {
  initialTransportState,
  inputAt,
  play as playState,
  pause as pauseState,
  seek as seekState,
  setRate as setRateState,
  setLoop as setLoopState,
  type ScheduleAnchor,
  type TransportState,
} from './anchor.ts';
import { toTakeAnchor, type TakeTiming } from './takeTimeline.ts';

/** One already-decoded stem: one Float32Array per channel, equal length. */
export interface StemBuffers {
  channels: Float32Array[];
}

/** One already-decoded Take: mono samples, and where they belong in the Song. */
export interface TakeAudio extends TakeTiming {
  samples: Float32Array;
}

// The minimal surface the engine needs from a stretcher node — matches
// StretchNode from 'signalsmith-stretch' structurally, narrowed so tests can
// supply fakes without a real AudioContext.
export interface StretchLike {
  configure(config: { splitComputation: boolean; blockMs?: number; intervalMs?: number }): Promise<void> | void;
  schedule(options: ScheduleAnchor): unknown;
  addBuffers(buffers: Float32Array[], transfer?: ArrayBuffer[]): Promise<number> | number;
}

export interface GainLike {
  gain: { value: number };
}

export interface Transport {
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  setRate(rate: number): void;
  /**
   * Sets the loop region playback repeats within. `null` disables looping —
   * sent to every node as an equal loopStart/loopEnd pair, matching
   * signalsmith-stretch's own disable rule (§5.4). The caller (Player) owns
   * whether a drawn region is currently enabled; this always reflects the
   * effective state, never the stored-but-inactive region.
   */
  setLoop(region: LoopRegion | null): void;
  setGain(role: Role, value: number): void;
  setMuted(role: Role, muted: boolean): void;
  /**
   * Soloing a Role silences the other three at the GainNode without
   * altering their own stored gain/mute (§ Practice state: solo is a
   * momentary gesture, never persisted). A soloed Role that is itself
   * muted stays silent — solo overrides other Roles, not its own mute.
   * A Take is silenced too: solo means hearing that Stem alone.
   */
  setSolo(role: Role, solo: boolean): void;
  /**
   * The general volume: scales the summed output of all four Stems, after
   * their own gain, mute and solo, and touches none of them.
   */
  setVolume(volume: number): void;
  /**
   * Plays `take` alongside the Stems, replacing any current one, or removes
   * it when null. Safe mid-playback: the Stems keep playing and the Take
   * joins in sync once loaded. Resolves when done; if called again before
   * that, the last call wins. Takes ownership of `take.samples`, whose
   * buffer is transferred away.
   */
  setTake(take: TakeAudio | null): Promise<void>;
  /** Moves the current Take against the Song (TakeTiming.shiftSec). Does nothing without a Take. */
  setTakeShift(shiftSec: number): void;
  /** The Take's own level and mute. Kept when the Take is replaced. */
  setTakeGain(value: number): void;
  setTakeMuted(muted: boolean): void;
  isPlaying(): boolean;
  /**
   * The input-buffer position at `atTime` (an absolute AudioContext time) —
   * pure main-thread arithmetic against the current anchor, never a worklet
   * round-trip. Callers wanting a playhead evaluate this at
   * `currentTime - outputLatency` (spec §4.6).
   */
  getPosition(atTime: number): number;
  dispose(): Promise<void>;
}

/** Loads one already-decoded Stem on demand — see createTransport. */
export type StemLoader = (role: Role) => Promise<StemBuffers>;

// 50ms of headroom — above spec §4.1's 30ms splitComputation latency cost —
// so a change lands cleanly rather than catching the node mid-quantum.
const SCHEDULE_LOOKAHEAD_SECONDS = 0.05;

/** The core plus the hooks createTransport uses to add and remove a Take's node. */
export interface TransportEngine extends Omit<Transport, 'dispose' | 'setVolume' | 'setTake'> {
  attachTake(node: StretchLike, gain: GainLike, timing: TakeTiming): void;
  detachTake(): void;
}

/**
 * The footgun-avoiding core (§4.2), decoupled from how the nodes and gains
 * were constructed so it's unit-testable without a real AudioContext. Every
 * transport operation builds exactly one anchor and sends it to all four
 * nodes — one absolute AudioContext time, one input position, never four
 * independently-derived ones. A Take's node gets that same anchor converted
 * to the Take's own time.
 */
export function createTransportEngine(
  nodes: Record<Role, StretchLike>,
  gains: Record<Role, GainLike>,
  now: () => number,
): TransportEngine {
  let state: TransportState = initialTransportState;
  const desiredGain: Record<Role, number> = { vocals: 1, drums: 1, bass: 1, other: 1 };
  const muted: Record<Role, boolean> = { vocals: false, drums: false, bass: false, other: false };
  const soloed: Record<Role, boolean> = { vocals: false, drums: false, bass: false, other: false };
  let take: { node: StretchLike; gain: GainLike; timing: TakeTiming } | null = null;
  let takeGain = 1;
  let takeMuted = false;

  function dispatch(next: TransportState): void {
    state = next;
    // Same anchor object to every node — never rebuilt per-node, so there is
    // no way for the four to receive subtly different values.
    for (const role of ROLES) nodes[role].schedule(next.anchor);
    if (take) take.node.schedule(toTakeAnchor(next.anchor, take.timing));
  }

  // Puts only the Take's node where the Stems already are. Unlike dispatch
  // this leaves `state` alone, so the Stems are never touched. Never earlier
  // than the current anchor: before it, `state` doesn't describe playback.
  function alignTake(): void {
    if (!take) return;
    const at = Math.max(now() + SCHEDULE_LOOKAHEAD_SECONDS, state.anchor.output);
    const anchor = { ...state.anchor, output: at, outputTime: at, input: inputAt(state, at) };
    take.node.schedule(toTakeAnchor(anchor, take.timing));
  }

  function applyTakeGain(): void {
    if (take) take.gain.gain.value = takeMuted || anySoloed() ? 0 : takeGain;
  }

  function anySoloed(): boolean {
    return ROLES.some(role => soloed[role]);
  }

  function appliedGain(role: Role): number {
    if (muted[role]) return 0;
    if (anySoloed() && !soloed[role]) return 0;
    return desiredGain[role];
  }

  return {
    play() {
      dispatch(playState(state, now() + SCHEDULE_LOOKAHEAD_SECONDS, state.anchor.rate));
    },
    pause() {
      dispatch(pauseState(state, now() + SCHEDULE_LOOKAHEAD_SECONDS));
    },
    seek(seconds) {
      dispatch(seekState(state, now() + SCHEDULE_LOOKAHEAD_SECONDS, seconds));
    },
    setRate(rate) {
      dispatch(setRateState(state, now() + SCHEDULE_LOOKAHEAD_SECONDS, rate));
    },
    setLoop(region) {
      const loopStart = region ? region.startSec : 0;
      const loopEnd = region ? region.endSec : 0;
      dispatch(setLoopState(state, now() + SCHEDULE_LOOKAHEAD_SECONDS, loopStart, loopEnd));
    },
    setGain(role, value) {
      desiredGain[role] = value;
      gains[role].gain.value = appliedGain(role);
    },
    setMuted(role, isMuted) {
      muted[role] = isMuted;
      gains[role].gain.value = appliedGain(role);
    },
    setSolo(role, isSolo) {
      soloed[role] = isSolo;
      // Unlike gain/mute, a solo change can affect every Role's applied
      // gain — the other three go silent (or come back) as a side effect —
      // so all four GainNodes are recomputed, not just the touched one.
      for (const r of ROLES) gains[r].gain.value = appliedGain(r);
      applyTakeGain();
    },
    attachTake(node, gain, timing) {
      take = { node, gain, timing };
      applyTakeGain();
      alignTake();
    },
    detachTake() {
      if (!take) return;
      const at = Math.max(now(), state.anchor.output);
      take.node.schedule({ output: at, outputTime: at, active: false, rate: 1, loopStart: 0, loopEnd: 0 });
      take = null;
    },
    setTakeShift(shiftSec) {
      if (!take) return;
      take.timing = { ...take.timing, shiftSec };
      alignTake();
    },
    setTakeGain(value) {
      takeGain = value;
      applyTakeGain();
    },
    setTakeMuted(isMuted) {
      takeMuted = isMuted;
      applyTakeGain();
    },
    isPlaying() {
      return state.anchor.active;
    },
    getPosition(atTime) {
      return inputAt(state, atTime);
    },
  };
}

export type CreateStretchNode = (
  audioContext: AudioContext,
  options: { numberOfInputs: number; numberOfOutputs: number; outputChannelCount: number[] },
) => Promise<StretchNode>;

// Stems are always stereo FLAC on disk (spec §3.5) — known before any stem
// is decoded, so node creation never has to wait on `loadStem`. The mono
// override (§4.5) is also known up front, from a localStorage preference
// rather than the disk format, so it's just as available before decode.
const STEM_CHANNEL_COUNT = 2;

// A Take recorded at 0.5x and heard at 2x plays at rate 4. The default 30 ms
// interval then steps 120 ms through the Take at a time, a whole block, and
// notes that fall between two blocks all but vanish. Half the interval keeps
// every note, for about 2% more of one core. Stems never exceed rate 2.
const TAKE_STRETCH_CONFIG = { blockMs: 120, intervalMs: 15, splitComputation: true };

/**
 * Creates the four real nodes, configures them, loads each stem via
 * `loadStem`, and wires up the engine above. Nodes are created up front
 * (cheap — no PCM involved); stems are then loaded and fed to the stretcher
 * one role at a time, each in exactly one `addBuffers` call transferring its
 * channel ArrayBuffers (§4.3), and each is decoded and dropped before the
 * next is requested — `loadStem` isn't called for a role until the previous
 * role's buffers have already been transferred away, so the load's memory
 * spike stays one stem wide rather than steady-state-plus-four (§4.4).
 * `createNode` defaults to the real signalsmith-stretch factory; tests
 * inject a fake to run without a browser. `mono` must match what `loadStem`
 * itself hands back (one channel vs two) — it only controls how the node's
 * output is configured, since the downmix happens upstream in `loadStem`.
 */
export async function createTransport(
  audioContext: AudioContext,
  loadStem: StemLoader,
  mono: boolean = false,
  createNode: CreateStretchNode = SignalsmithStretch,
): Promise<Transport> {
  const nodes = {} as Record<Role, StretchNode>;
  const gains = {} as Record<Role, GainNode>;
  const channelCount = mono ? 1 : STEM_CHANNEL_COUNT;

  // The four Stems meet here on their way out, so the general volume is one
  // value on one node rather than a factor in each Stem's gain.
  const master = audioContext.createGain();
  master.connect(audioContext.destination);

  for (const role of ROLES) {
    const node = await createNode(audioContext, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [channelCount],
    });
    await node.configure({ splitComputation: true });

    const gain = audioContext.createGain();
    node.connect(gain);
    gain.connect(master);

    nodes[role] = node;
    gains[role] = gain;
  }

  // Sequential, not parallel: a parallel load spikes memory to steady-state
  // plus four stems; sequential keeps the spike one stem wide (§4.4).
  for (const role of ROLES) {
    const { channels } = await loadStem(role);
    // Decoded PCM is always backed by a plain ArrayBuffer, never shared.
    await nodes[role].addBuffers(channels, channels.map(c => c.buffer as ArrayBuffer));
  }

  const { attachTake, detachTake, ...engine } =
    createTransportEngine(nodes, gains, () => audioContext.currentTime);

  // One node for every Take, created on first use and refilled from then on.
  // A stretcher's processor never ends, even once disconnected, so a node
  // per Take would leak its memory and CPU until the context closes.
  let takeNode: { node: StretchNode; gain: GainNode } | null = null;
  let takeRequest = 0;
  let disposed = false;
  // Take changes run one at a time: each needs the node empty before filling it.
  let takeChanges: Promise<void> = Promise.resolve();

  async function changeTake(take: TakeAudio | null, request: number): Promise<void> {
    if (disposed || request !== takeRequest) return;
    detachTake();
    await takeNode?.node.dropBuffers();
    if (!take || request !== takeRequest) return;

    if (!takeNode) {
      const node = await createNode(audioContext, {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      });
      await node.configure(TAKE_STRETCH_CONFIG);
      const gain = audioContext.createGain();
      node.connect(gain);
      gain.connect(master);
      takeNode = { node, gain };
    }
    const { samples, tempo, startSec, shiftSec } = take;
    await takeNode.node.addBuffers([samples], [samples.buffer as ArrayBuffer]);
    // Superseded while loading: the next change drops these buffers.
    if (request === takeRequest) attachTake(takeNode.node, takeNode.gain, { tempo, startSec, shiftSec });
  }

  return {
    ...engine,
    setTake(take) {
      const request = ++takeRequest;
      const change = takeChanges.then(() => changeTake(take, request));
      // A failed change is the caller's to handle, and must not block the next.
      takeChanges = change.catch(() => {});
      return change;
    },
    setVolume(volume) {
      master.gain.value = volume;
    },
    async dispose() {
      disposed = true;
      takeRequest++;
      // dropBuffers releases the stretcher's own copy of the transferred
      // audio before disconnecting — leaving the Player must not leak the
      // previous Song's buffers into the next one.
      await Promise.all([
        ...ROLES.map(async (role) => {
          await nodes[role].dropBuffers();
          nodes[role].disconnect();
          gains[role].disconnect();
        }),
        // Behind any change still running, so its buffers are dropped too.
        takeChanges.then(async () => {
          detachTake();
          await takeNode?.node.dropBuffers();
          takeNode?.node.disconnect();
          takeNode?.gain.disconnect();
        }),
      ]);
      master.disconnect();
    },
  };
}
