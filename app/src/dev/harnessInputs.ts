// Parsing for the /dev/playback harness's text inputs. Dev-only.

/** CONTEXT.md: Tempo runs from 0.5x to 2x. */
export const TEMPO_MIN = 0.5;
export const TEMPO_MAX = 2;

/** A Tempo typed into the harness, clamped to 0.5x–2x; null if not a number. */
export function parseTempo(input: string): number | null {
  if (input.trim() === '') return null;
  const tempo = Number(input);
  if (!Number.isFinite(tempo)) return null;
  return Math.min(TEMPO_MAX, Math.max(TEMPO_MIN, tempo));
}
