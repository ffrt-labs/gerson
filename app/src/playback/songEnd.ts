/**
 * What happens at the end of a Song. The transport's clock has no notion of
 * a Song's length — past the last sample the stretchers just output silence
 * while the position keeps growing — so whoever knows the duration has to
 * stop it. With a loop engaged the position wraps before it ever gets here.
 */

import type { Transport } from './transport.ts';

type EndableTransport = Pick<Transport, 'isPlaying' | 'getPosition' | 'pause' | 'play' | 'seek'>;

/**
 * Pauses playback once the position at `atTime` has reached the end, parking
 * the playhead exactly on it rather than a frame past. Returns whether it
 * stopped, so the caller can update its own playing flag.
 */
export function stopAtSongEnd(transport: EndableTransport, atTime: number, durationSec: number): boolean {
  if (!transport.isPlaying() || !(transport.getPosition(atTime) >= durationSec)) return false;
  transport.pause();
  transport.seek(durationSec);
  return true;
}

/** Play, starting over from the beginning when the playhead sits at the end. */
export function playFromPlayhead(transport: EndableTransport, atTime: number, durationSec: number): void {
  if (transport.getPosition(atTime) >= durationSec) transport.seek(0);
  transport.play();
}
