import type { SavedLoop } from '../domain/types.ts';

interface AdjustedLoopNoticeProps {
  picked: SavedLoop;
  onUpdate: (id: string) => void;
  onSaveAsNew: () => void;
}

/**
 * Shown while the Loop region has been adjusted away from the picked Saved
 * loop. Going back is picking it again, so there is no third button.
 */
export function AdjustedLoopNotice({ picked, onUpdate, onSaveAsNew }: AdjustedLoopNoticeProps) {
  return (
    <div className="adjusted-loop">
      <p className="adjusted-loop-text" role="status" title={picked.name}>
        Loop region differs from <strong>{picked.name}</strong>
      </p>
      <div className="adjusted-loop-actions">
        <button type="button" className="btn btn--secondary btn--dense" onClick={() => onUpdate(picked.id)}>
          Update
        </button>
        <button
          type="button"
          className="btn btn--secondary btn--dense"
          aria-keyshortcuts="S"
          onClick={onSaveAsNew}
        >
          Save as new
        </button>
      </div>
    </div>
  );
}
