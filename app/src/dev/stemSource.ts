import type { Role } from '../domain/types.ts';

/**
 * Where /dev/playback loads its four stems from:
 * - 'full': public/dev-stems/<role>.wav, the ~40 MB local-only stems
 *   (gitignored, see that folder's README);
 * - 'fixtures': public/fixtures/stems/<role>.wav, the small committed,
 *   generated stems (#100) that every clone has.
 */
export type StemSource = 'full' | 'fixtures';

export function stemUrl(source: StemSource, role: Role): string {
  return source === 'full' ? `/dev-stems/${role}.wav` : `/fixtures/stems/${role}.wav`;
}

/**
 * `?stems=fixtures` or `?stems=full` pins the source (e2e tests pin
 * 'fixtures' so they don't depend on local files). Otherwise the full stems
 * win when `fullStemsPresent` says they're there, and the committed
 * fixtures are the fallback.
 */
export async function resolveStemSource(
  search: string,
  fullStemsPresent: () => Promise<boolean>,
): Promise<StemSource> {
  const pinned = new URLSearchParams(search).get('stems');
  if (pinned === 'fixtures' || pinned === 'full') return pinned;
  return (await fullStemsPresent()) ? 'full' : 'fixtures';
}

/**
 * The transport's stretchers output stereo, and real stems always are. The
 * committed fixtures are mono to stay small, so they're upmixed here.
 */
export function toStereo(channels: Float32Array[]): Float32Array[] {
  if (channels.length !== 1) return channels;
  return [channels[0], Float32Array.from(channels[0])];
}
