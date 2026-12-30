import { useEffect, useState } from 'react';
import type { SavedLoops } from '../domain/types.ts';
import { notesText } from '../library/notes.ts';

const RESULT_SHOWN_MS = 4000;

/**
 * Copies every Saved loop and its Note as text: the user's way to keep them
 * somewhere other than this browser. The result shows below the header.
 */
export function CopyNotesButton({ title, savedLoops }: { title: string; savedLoops: SavedLoops }) {
  // A new object per attempt, so a second one shows for its full time too.
  const [result, setResult] = useState<{ copied: boolean } | null>(null);

  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(null), RESULT_SHOWN_MS);
    return () => clearTimeout(timer);
  }, [result]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(notesText(title, savedLoops));
      setResult({ copied: true });
    } catch {
      setResult({ copied: false });
    }
  };

  return (
    <div className="copy-notes">
      <button
        type="button"
        className="btn btn--ghost btn--dense copy-notes-button"
        disabled={savedLoops.loops.length === 0}
        onClick={() => void copy()}
      >
        Copy all notes
      </button>
      <span role="status">
        {result && (
          <span className={`copy-notes-result${result.copied ? '' : ' copy-notes-result--failed'}`}>
            <span className="icon" aria-hidden="true">{result.copied ? 'check_circle' : 'error'}</span>
            {result.copied ? 'Notes copied' : 'Couldn’t copy the notes'}
          </span>
        )}
      </span>
    </div>
  );
}
