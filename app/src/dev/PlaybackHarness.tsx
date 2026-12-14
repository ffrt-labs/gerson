import { useCallback, useEffect, useRef, useState } from 'react';
import type { LoopRegion, Role } from '../domain/types.ts';
import { createTransport, type StemBuffers, type Transport } from '../playback/transport.ts';
import { createPlaybackContext } from '../playback/context.ts';
import { resolveStemSource, stemUrl, toStereo, type StemSource } from './stemSource.ts';
import { installRmsProbe } from './rmsProbe.ts';
import { HARNESS_HANDLE_KEY, type PlaybackHarnessHandle } from './harnessHandle.ts';

// Dev-only route for issue #23: exercises the four-stretcher transport
// wrapper against the fixture stems, with no storage layer and no Song
// involved. Uses the full local stems at public/dev-stems/<role>.wav when
// present (not committed; copy them in from prototype/playback-harness),
// else the small committed ones at public/fixtures/stems/ (#100).
// `?stems=` pins either; see stemSource.ts.

// Vite answers a missing public file with the SPA's index.html, so a 200
// alone doesn't prove the file is there: check it's actually audio.
async function fullStemsPresent(): Promise<boolean> {
  try {
    const response = await fetch(stemUrl('full', 'vocals'), { method: 'HEAD' });
    return response.ok && (response.headers.get('content-type') ?? '').startsWith('audio/');
  } catch {
    return false;
  }
}

async function fetchStem(source: StemSource, role: Role): Promise<StemBuffers> {
  const response = await fetch(stemUrl(source, role));
  if (!response.ok) throw new Error(`${role}.wav: ${response.status} ${response.statusText}`);
  const bytes = await response.arrayBuffer();

  // decodeAudioData, not the FLAC codec — these fixtures are WAV, and this
  // harness is explicitly scoped away from the storage/codec ticket (§4.4).
  const probe = new OfflineAudioContext({ numberOfChannels: 1, length: 1, sampleRate: 44100 });
  const decoded = await probe.decodeAudioData(bytes);

  const channels: Float32Array[] = [];
  for (let c = 0; c < decoded.numberOfChannels; c++) {
    // A standalone copy, not a view into the AudioBuffer's own storage —
    // addBuffers transfers this array's buffer, and the AudioBuffer must
    // stay intact regardless.
    channels.push(Float32Array.from(decoded.getChannelData(c)));
  }
  return { channels: toStereo(channels) };
}

type Status = 'idle' | 'loading' | 'ready' | 'error';

export function PlaybackHarness() {
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<StemSource | null>(null);
  const [playing, setPlaying] = useState(false);
  const [seekInput, setSeekInput] = useState('0');
  const [rateInput, setRateInput] = useState('1');
  const [loopStartInput, setLoopStartInput] = useState('0');
  const [loopEndInput, setLoopEndInput] = useState('1');
  const transportRef = useRef<Transport | null>(null);
  // What the harness last sent to the transport, which has no getters for
  // rate or loop; read by the e2e handle below.
  const rateRef = useRef(1);
  const loopRef = useRef<LoopRegion | null>(null);

  // Drop the e2e handle when leaving the page.
  useEffect(() => () => {
    delete (globalThis as Record<string, unknown>)[HARNESS_HANDLE_KEY];
  }, []);

  const load = useCallback(async () => {
    setStatus('loading');
    setError(null);
    try {
      // Created synchronously in the click handler so it starts 'running'
      // under the browser's user-gesture autoplay policy. Pinned to the
      // pipeline's rate for the same reason the Player is (#89) — the
      // fixtures decode at 44100, and an unpinned context here would
      // reproduce the very bug this harness exists to catch.
      const audioContext = createPlaybackContext();
      // Before createTransport, which connects its gains to the destination.
      const probe = installRmsProbe(audioContext);

      const resolved = await resolveStemSource(window.location.search, fullStemsPresent);
      setSource(resolved);

      // fetchStem is handed straight to createTransport as the StemLoader —
      // it fetches and decodes one role at a time, only as each is needed,
      // keeping the load's memory spike one stem wide (§4.4).
      const transport = await createTransport(audioContext, (role) => fetchStem(resolved, role));
      transportRef.current = transport;

      const handle: PlaybackHarnessHandle = {
        snapshot: () => ({
          playing: transport.isPlaying(),
          rate: rateRef.current,
          loop: loopRef.current && { ...loopRef.current },
          position: transport.getPosition(audioContext.currentTime),
          contextTime: audioContext.currentTime,
          contextState: audioContext.state,
        }),
        rms: probe.rms,
      };
      (globalThis as Record<string, unknown>)[HARNESS_HANDLE_KEY] = handle;
      setStatus('ready');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus('error');
    }
  }, []);

  const play = useCallback(() => {
    transportRef.current?.play();
    setPlaying(true);
  }, []);

  const pause = useCallback(() => {
    transportRef.current?.pause();
    setPlaying(false);
  }, []);

  const seek = useCallback(() => {
    const seconds = Number(seekInput);
    if (Number.isFinite(seconds)) transportRef.current?.seek(seconds);
  }, [seekInput]);

  const applyRate = useCallback(() => {
    const rate = Number(rateInput);
    if (!Number.isFinite(rate) || rate <= 0) return;
    rateRef.current = rate;
    transportRef.current?.setRate(rate);
  }, [rateInput]);

  const applyLoop = useCallback(() => {
    const startSec = Number(loopStartInput);
    const endSec = Number(loopEndInput);
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) return;
    loopRef.current = { startSec, endSec };
    transportRef.current?.setLoop(loopRef.current);
  }, [loopStartInput, loopEndInput]);

  const clearLoop = useCallback(() => {
    loopRef.current = null;
    transportRef.current?.setLoop(null);
  }, []);

  return (
    <div style={{ padding: '2rem', maxWidth: '32rem' }}>
      <h1>Playback harness</h1>
      <p>Four-stretcher transport wrapper — fixture stems, no storage, no Song. Issue #23.</p>

      {status === 'idle' && <button onClick={load}>Load fixture stems</button>}
      {source && (
        <p data-testid="stem-source" data-source={source}>
          Stems: {source === 'full' ? 'full local (public/dev-stems)' : 'committed fixtures (public/fixtures/stems)'}
        </p>
      )}
      {status === 'loading' && <p>Loading…</p>}
      {status === 'error' && <p style={{ color: '#f66' }}>{error}</p>}

      {status === 'ready' && (
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginTop: '1rem' }}>
          <button onClick={play} disabled={playing}>Play</button>
          <button onClick={pause} disabled={!playing}>Pause</button>
          <label>
            Seek to (s):{' '}
            <input
              type="number"
              value={seekInput}
              onChange={e => setSeekInput(e.target.value)}
              style={{ width: '5rem' }}
            />
          </label>
          <button onClick={seek}>Seek</button>
        </div>
      )}

      {status === 'ready' && (
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginTop: '1rem' }}>
          <label>
            Tempo (×):{' '}
            <input
              type="number"
              step="0.05"
              min="0.25"
              value={rateInput}
              onChange={e => setRateInput(e.target.value)}
              style={{ width: '5rem' }}
            />
          </label>
          <button onClick={applyRate}>Set tempo</button>
        </div>
      )}

      {status === 'ready' && (
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginTop: '1rem' }}>
          <label>
            Loop start (s):{' '}
            <input
              type="number"
              step="0.1"
              value={loopStartInput}
              onChange={e => setLoopStartInput(e.target.value)}
              style={{ width: '4rem' }}
            />
          </label>
          <label>
            Loop end (s):{' '}
            <input
              type="number"
              step="0.1"
              value={loopEndInput}
              onChange={e => setLoopEndInput(e.target.value)}
              style={{ width: '4rem' }}
            />
          </label>
          <button onClick={applyLoop}>Set loop</button>
          <button onClick={clearLoop}>Clear loop</button>
        </div>
      )}
    </div>
  );
}
