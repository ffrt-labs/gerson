import type { Run } from './session.ts';

/** Seconds as signed milliseconds: "+12.3". */
export function ms(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return 'n/a';
  const value = (seconds * 1000).toFixed(1);
  return seconds > 0 ? `+${value}` : value;
}

export const COLUMNS = [
  '#', 'Input', 'Socket', 'Tempo', 'Click', 'Hits',
  'Uncorrected', 'Correction', 'Left over', 'Spread', 'Earliest / latest',
  'Browser: base / output / input',
];

/** One run as table cells, all delays in ms. Shared by the page and the copied report. */
export function cells(run: Run): string[] {
  const { stats, timing } = run;
  return [
    String(run.id),
    run.input,
    String(run.channel + 1),
    `${run.tempo}x`,
    run.path,
    `${stats?.hits ?? 0}/${run.clicks}`,
    ms(stats && stats.mean + timing.correction),
    ms(timing.correction),
    ms(stats?.mean),
    stats ? (stats.spread * 1000).toFixed(1) : 'n/a',
    stats ? `${ms(stats.min)} / ${ms(stats.max)}` : 'n/a',
    [run.baseLatency, run.outputLatency, run.inputLatency].map(ms).join(' / '),
  ];
}

/** Markdown for pasting into the issue. */
export function markdownReport(runs: readonly Run[], userAgent: string, settings: MediaTrackSettings | null): string {
  const row = (values: string[]) => `| ${values.map((v) => v.replaceAll('|', '/')).join(' | ')} |`;
  // Device ids identify this browser to sites; they have no place in an issue.
  const shown = Object.entries(settings ?? {}).filter(([key]) => key !== 'deviceId' && key !== 'groupId');
  return [
    `Browser: ${userAgent}`,
    `Input settings applied: \`${JSON.stringify(Object.fromEntries(shown))}\``,
    '',
    'Delays in ms. + is late, - is early.',
    '',
    row(COLUMNS),
    row(COLUMNS.map(() => '---')),
    ...runs.map((run) => row(cells(run))),
  ].join('\n');
}
