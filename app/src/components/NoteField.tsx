import type { SavedLoop } from '../domain/types.ts';

/**
 * The picked Saved loop's Note, always open for typing. Every change is
 * saved as it is made, so there is nothing to confirm and nothing to lose by
 * picking another. It names its Saved loop because the row above may be
 * scrolled out of sight.
 */
export function NoteField({ loop, onChange }: {
  loop: SavedLoop;
  onChange: (loopId: string, note: string) => void;
}) {
  return (
    <div className="note">
      <p className="note-heading">
        <span className="legend">Note</span>
        <span className="note-loop-name">{loop.name}</span>
      </p>
      {/* Tab only lines up if nothing wraps and nothing is "corrected". */}
      <textarea
        className="note-text mono"
        aria-label={`Note on ${loop.name}`}
        rows={7}
        wrap="off"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        placeholder="Tab, key, harmony, reminders…"
        value={loop.note ?? ''}
        onChange={e => onChange(loop.id, e.target.value)}
      />
    </div>
  );
}
