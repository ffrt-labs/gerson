/**
 * What /dev/playback exposes on `globalThis` for e2e tests (#103), so a spec
 * can assert on the transport and the audio output rather than on DOM text.
 * Everything here is read from the transport or the AudioContext. Tempo and
 * the Loop region are not: the transport has no getters for them, so specs
 * check them through their effect on position and sound instead.
 * Type-only apart from the key, so e2e specs can import it without pulling
 * in browser code. Dev-only like the rest of src/dev/.
 */

export const HARNESS_HANDLE_KEY = '__gersonPlaybackHarness';

export interface HarnessSnapshot {
  /** The transport's own view: true between play() and pause(). */
  playing: boolean;
  /** Input-buffer position in seconds at the AudioContext's current time. */
  position: number;
  /** AudioContext.currentTime, in seconds. */
  contextTime: number;
  /** AudioContext.state: 'running' once audio can flow. */
  contextState: AudioContextState;
}

export interface PlaybackHarnessHandle {
  snapshot(): HarnessSnapshot;
  /** RMS of the latest block of audio sent to the speakers (0 = silence). */
  rms(): number;
}
