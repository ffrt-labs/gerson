import { useCallback, useEffect, useRef, useState } from 'react';
import type { Role } from '../domain/types.ts';
import { createTransport, type StemBuffers, type Transport } from '../playback/transport.ts';
import { createPlaybackContext } from '../playback/context.ts';
import { resolveStemSource, stemUrl, toStereo, type StemSource } from './stemSource.ts';
import { installRmsProbe } from './rmsProbe.ts';
import { HARNESS_HANDLE_KEY, type PlaybackHarnessHandle } from './harnessHandle.ts';
import { parseTempo, TEMPO_MAX, TEMPO_MIN } from './harnessInputs.ts';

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

interface NumberFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  step?: number;
  min?: number;
  max?: number;
  width?: string;
}

/** A labelled number input for the harness's control rows. */
function NumberField({ label, value, onChange, step, min, max, width = '4rem' }: NumberFieldProps) {
  return (
    <label>
      {label}:{' '}
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        value={value}
        onChange={e => onChange(e.target.value)}
        style={{ width }}
      />
    </label>
  );
}

export function PlaybackHarness() {
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<StemSource | null>(null);
  const [playing, setPlaying] = useState(false);
  const [seekInput, setSeekInput] = useState('0');
  const [tempoInput, setTempoInput] = useState('1');
  const [loopStartInput, setLoopStartInput] = useState('0');
  const [loopEndInput, setLoopEndInput] = useState('1');
  const transportRef = useRef<Transport | null>(null);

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

  const applyTempo = useCallback(() => {
    const tempo = parseTempo(tempoInput);
    if (tempo === null) return;
    setTempoInput(String(tempo));
    transportRef.current?.setRate(tempo);
  }, [tempoInput]);

  const applyLoop = useCallback(() => {
    const startSec = Number(loopStartInput);
    const endSec = Number(loopEndInput);
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) return;
    transportRef.current?.setLoop({ startSec, endSec });
  }, [loopStartInput, loopEndInput]);

  const clearLoop = useCallback(() => {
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
          <NumberField label="Seek to (s)" value={seekInput} onChange={setSeekInput} width="5rem" />
          <button onClick={seek}>Seek</button>
        </div>
      )}

      {status === 'ready' && (
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginTop: '1rem' }}>
          <NumberField
            label="Tempo (×)"
            value={tempoInput}
            onChange={setTempoInput}
            step={0.05}
            min={TEMPO_MIN}
            max={TEMPO_MAX}
            width="5rem"
          />
          <button onClick={applyTempo}>Set tempo</button>
        </div>
      )}

      {status === 'ready' && (
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginTop: '1rem' }}>
          <NumberField label="Loop start (s)" value={loopStartInput} onChange={setLoopStartInput} step={0.1} />
          <NumberField label="Loop end (s)" value={loopEndInput} onChange={setLoopEndInput} step={0.1} />
          <button onClick={applyLoop}>Set loop</button>
          <button onClick={clearLoop}>Clear loop</button>
        </div>
      )}
    </div>
  );
}
