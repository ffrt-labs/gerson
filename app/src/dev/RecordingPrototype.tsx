import { useEffect, useRef, useState } from 'react';
import { RecordingSession, SELF_TEST, type ClickPath, type OpenInput, type Run } from './recording/session.ts';
import { cells, COLUMNS, markdownReport, ms } from './recording/report.ts';

// Dev-only, throwaway (#127): answers the hardware questions in #116 before
// recording is built. Delete it, src/dev/recording/ and its spec once #128
// has its answers.

const TEMPOS = [0.5, 1, 2];
const CLICK_COUNTS = [8, 16, 32];

const message = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

export function RecordingPrototype() {
  const [session, setSession] = useState<RecordingSession | null>(null);
  const sessionRef = useRef<RecordingSession | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [input, setInput] = useState<OpenInput | null>(null);
  const [levels, setLevels] = useState<number[]>([]);
  const [channel, setChannel] = useState(0);
  const [clicks, setClicks] = useState(16);
  const [tempo, setTempo] = useState(1);
  const [path, setPath] = useState<ClickPath>('direct');
  const [withClick, setWithClick] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => () => void sessionRef.current?.dispose(), []);

  async function attempt(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const openInput = (id: string) =>
    attempt(async () => {
      setInput(null);
      const active = session ?? (await RecordingSession.create());
      active.onLevels = setLevels;
      sessionRef.current = active;
      setSession(active);
      setInput(await active.openInput(id));
      setDeviceId(id);
      setChannel(0);
      // Names are only visible once an input has been allowed.
      const all = (await navigator.mediaDevices?.enumerateDevices()) ?? [];
      setDevices(all.filter((d) => d.kind === 'audioinput' && d.deviceId !== ''));
    });

  const record = () =>
    attempt(async () => {
      if (!session) return;
      const run = await session.record({ channel, clicks, tempo, path });
      setRuns((previous) => [...previous, run]);
      setCopied(false);
    });

  const copy = () =>
    attempt(async () => {
      await navigator.clipboard.writeText(markdownReport(runs, navigator.userAgent, input?.settings ?? null));
      setCopied(true);
    });

  const canRecord = !!navigator.mediaDevices;

  return (
    <div style={{ padding: '2rem', maxWidth: '72rem', lineHeight: 1.5 }}>
      <h1>Recording prototype</h1>
      <p>Plays a click, records along to it, and shows how early or late the recording landed. Issues #127 and #128.</p>

      <h2>How to measure</h2>
      <p>
        <strong>With a cable (delay alone):</strong> turn Direct Monitor off, turn the interface&rsquo;s gain and output
        down, then connect one of its line outputs to a line input (INST off). Raise the levels until the click reads
        clearly below 100%. Direct Monitor must stay off, or the signal loops back on itself and can get very loud.
        &ldquo;Left over&rdquo; should be close to 0.
      </p>
      <p>
        <strong>By hand (delay plus your timing):</strong> plug in the instrument, listen on headphones, and play one
        short note on each click. Expect a wider spread.
      </p>
      <p>Record at least five times, and reload the page between some of them: a steady error matters more than a small one.</p>

      <h2>1. Input</h2>
      {!canRecord && (
        <p role="alert">
          This browser blocks recording here. Open the page on http://localhost or over https. The self-test still works.
        </p>
      )}
      <p style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <button onClick={() => openInput(deviceId === SELF_TEST ? '' : deviceId)} disabled={busy || !canRecord}>
          {devices.length ? 'Reopen input' : 'Allow input'}
        </button>
        <button onClick={() => openInput(SELF_TEST)} disabled={busy}>Use self-test (no hardware)</button>
        {devices.length > 0 && (
          <label>
            Input:{' '}
            <select
              value={deviceId === SELF_TEST ? '' : deviceId}
              onChange={(e) => openInput(e.target.value)}
              disabled={busy}
            >
              <option value="">Browser default</option>
              {devices.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}
            </select>
          </label>
        )}
      </p>
      {input && (
        <>
          <p data-testid="input">
            Using <strong>{input.label}</strong>
            {Array.from({ length: input.channels }, (_, c) => (
              <label key={c} style={{ marginLeft: '1rem' }}>
                <input type="radio" name="socket" checked={channel === c} onChange={() => setChannel(c)} disabled={busy} />
                {' '}Socket {c + 1}: {Math.round((levels[c] ?? 0) * 100)}%{(levels[c] ?? 0) >= 0.99 && ' too loud'}
              </label>
            ))}
          </p>
          {input.settings && (
            <details>
              <summary>
                Settings the browser applied (echo cancellation, noise suppression and automatic gain should be false)
              </summary>
              <pre data-testid="settings">{JSON.stringify(input.settings, null, 2)}</pre>
            </details>
          )}
        </>
      )}

      <h2>2. Record</h2>
      <p style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <label>
          Clicks:{' '}
          <select value={clicks} onChange={(e) => setClicks(Number(e.target.value))} disabled={busy}>
            {CLICK_COUNTS.map((n) => <option key={n}>{n}</option>)}
          </select>
        </label>
        <label>
          Tempo:{' '}
          <select value={tempo} onChange={(e) => setTempo(Number(e.target.value))} disabled={busy}>
            <option value={1}>1x</option>
            <option value={0.5}>0.5x</option>
          </select>
        </label>
        <label>
          Click plays:{' '}
          <select value={path} onChange={(e) => setPath(e.target.value as ClickPath)} disabled={busy}>
            <option value="direct">directly (sharpest measurement)</option>
            <option value="stretcher">through the stretcher (like a real Song)</option>
          </select>
        </label>
        <button onClick={record} disabled={busy || !input}>Record</button>
        {busy && <span>Working&hellip;</span>}
      </p>
      {error && <p role="alert" style={{ color: '#f66' }}>{error}</p>}

      {runs.length > 0 && (
        <>
          <h2>3. Results</h2>
          <p>All delays in milliseconds. + is late, - is early.</p>
          <div style={{ overflowX: 'auto' }}>
            <table data-testid="results" cellPadding={6} style={{ whiteSpace: 'nowrap' }}>
              <thead><tr>{COLUMNS.map((c) => <th key={c} align="left">{c}</th>)}</tr></thead>
              <tbody>
                {runs.map((run) => (
                  <tr key={run.id}>{cells(run).map((value, i) => <td key={COLUMNS[i]}>{value}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
          <button onClick={copy} disabled={busy}>{copied ? 'Copied' : 'Copy results for the issue'}</button>

          <h2>4. Listen back</h2>
          <label>
            <input type="checkbox" checked={withClick} onChange={(e) => setWithClick(e.target.checked)} /> Play the click too
          </label>
          {runs.map((run) => (
            <div key={run.id} style={{ marginTop: '0.75rem' }}>
              #{run.id}, recorded at {run.tempo}x. Hear it at:{' '}
              {TEMPOS.map((t) => (
                <button key={t} onClick={() => attempt(async () => session?.play(run, t, withClick))} disabled={busy}>
                  {t}x
                </button>
              ))}
              <details>
                <summary>Each hit, after correction</summary>
                {run.corrected.map(ms).join(', ')}
              </details>
            </div>
          ))}
          <p><button onClick={() => session?.stop()}>Stop</button></p>
        </>
      )}
    </div>
  );
}
