import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { LoopRegion, SavedLoop, SavedLoops } from '../domain/types.ts';
import { sortSavedLoops } from '../library/savedLoops.ts';
import { hasNote } from '../library/notes.ts';
import { formatTimecode } from '../format/units.ts';

interface SavedLoopsPanelProps {
  savedLoops: SavedLoops;
  pickedId: string | null;
  region: LoopRegion | null; // the Loop region, which saving keeps
  // The Saved loop whose name is being typed. Owned by the Player, because
  // saving with S opens the new one's name field from outside this panel.
  renamingId: string | null;
  // The AdjustedLoopNotice, when it belongs here.
  adjustedNotice: ReactNode;
  // More for the header, beside the save button.
  actions?: ReactNode;
  onSave: () => void;
  onPick: (loop: SavedLoop) => void;
  onRename: (id: string, name: string) => void;
  // The name so far, on every change to it, and null once it is given up.
  onTypeName: (id: string, name: string | null) => void;
  onRenamingChange: (id: string | null) => void;
  onDelete: (loop: SavedLoop) => void;
}

function NameField({ loop, onType, onDone }: {
  loop: SavedLoop;
  onType: (name: string) => void;
  onDone: (name: string | null, byKeyboard: boolean) => void;
}) {
  const [draft, setDraft] = useState(loop.name);
  // Enter and Escape both leave through blur, so there is one way out.
  const exitRef = useRef<'Enter' | 'Escape' | null>(null);

  return (
    <input
      className="saved-loop-name-input"
      value={draft}
      autoFocus
      aria-label={`Name of ${loop.name}`}
      onFocus={e => e.target.select()}
      onChange={e => {
        setDraft(e.target.value);
        onType(e.target.value);
      }}
      onBlur={() => onDone(exitRef.current === 'Escape' ? null : draft, exitRef.current !== null)}
      onKeyDown={e => {
        if ((e.key !== 'Enter' && e.key !== 'Escape') || e.nativeEvent.isComposing) return;
        // Focus moves to the row's own button before the key is done, and
        // an Enter arriving there would pick the loop.
        e.preventDefault();
        exitRef.current = e.key;
        e.currentTarget.blur();
      }}
    />
  );
}

function SavedLoopRow({ loop, picked, renaming, onPick, onRename, onTypeName, onRenamingChange, onDelete }: {
  loop: SavedLoop;
  picked: boolean;
  renaming: boolean;
  onPick: (loop: SavedLoop) => void;
  onRename: (id: string, name: string) => void;
  onTypeName: (id: string, name: string | null) => void;
  onRenamingChange: (id: string | null) => void;
  onDelete: (loop: SavedLoop) => void;
}) {
  const pickRef = useRef<HTMLButtonElement>(null);
  const refocusRef = useRef(false);

  // Finishing a name from the keyboard leaves focus on its row; clicking
  // away from the field leaves focus where the click put it.
  useEffect(() => {
    if (renaming || !refocusRef.current) return;
    refocusRef.current = false;
    pickRef.current?.focus();
  }, [renaming]);

  const times = (
    <span className="saved-loop-times mono">
      {formatTimecode(loop.startSec)}
      <span className="icon saved-loop-arrow" role="img" aria-label="to">arrow_forward</span>
      {formatTimecode(loop.endSec)}
    </span>
  );

  return (
    <li className={`saved-loop${picked ? ' saved-loop--picked' : ''}`}>
      {renaming ? (
        <div className="saved-loop-text saved-loop-text--renaming">
          <NameField
            loop={loop}
            onType={name => onTypeName(loop.id, name)}
            onDone={(name, byKeyboard) => {
              if (name === null) onTypeName(loop.id, null);
              else onRename(loop.id, name);
              refocusRef.current = byKeyboard;
              onRenamingChange(null);
            }}
          />
          {times}
        </div>
      ) : (
        <>
          <button
            type="button"
            ref={pickRef}
            className="saved-loop-pick saved-loop-text"
            aria-pressed={picked}
            title={loop.name}
            onClick={() => onPick(loop)}
          >
            <span className="saved-loop-heading">
              {/* An icon, not a badge: a badge took the room the name needs.
                  aria-pressed says it to a screen reader. */}
              {picked && <span className="icon saved-loop-picked-icon" aria-hidden="true">check_circle</span>}
              <span className="saved-loop-name">{loop.name}</span>{' '}
              {hasNote(loop) && <span className="legend legend--sm">Note</span>}
            </span>{' '}
            {times}
          </button>
          <div className="saved-loop-actions">
            <button
              type="button"
              className="btn btn--ghost btn--icon saved-loop-rename"
              aria-label={`Rename ${loop.name}`}
              onClick={() => onRenamingChange(loop.id)}
            >
              <span className="icon" aria-hidden="true">edit</span>
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--danger btn--icon saved-loop-delete"
              aria-label={`Delete ${loop.name}`}
              onClick={() => onDelete(loop)}
            >
              <span className="icon" aria-hidden="true">delete</span>
            </button>
          </div>
        </>
      )}
    </li>
  );
}

/**
 * The Song's Saved loops: the button that keeps the current Loop region, and
 * every one kept so far. It sits directly under the waveform stage, whose
 * caption and lane show the region it saves.
 */
export function SavedLoopsPanel({
  savedLoops,
  pickedId,
  region,
  renamingId,
  adjustedNotice,
  actions,
  onSave,
  onPick,
  onRename,
  onTypeName,
  onRenamingChange,
  onDelete,
}: SavedLoopsPanelProps) {
  const panelRef = useRef<HTMLElement>(null);

  return (
    <section className="saved-loops" aria-label="Saved loops" ref={panelRef} tabIndex={-1}>
      <header className="saved-loops-header">
        <span className="legend">Saved loops</span>
        <div className="saved-loops-header-actions">
          {actions}
          <button
            type="button"
            className="btn btn--secondary btn--dense saved-loops-save"
            aria-keyshortcuts="S"
            disabled={!region}
            onClick={onSave}
          >
            <span className="icon" aria-hidden="true">add</span>
            Save loop
            <span className="mono saved-loops-key" aria-hidden="true">S</span>
          </button>
        </div>
      </header>

      {adjustedNotice}

      {savedLoops.loops.length === 0 ? (
        <p className="saved-loops-empty">
          {region ? 'Save the loop region to come back to it later.' : 'Set a loop region to save it here.'}
        </p>
      ) : (
        <ul className="saved-loops-list">
          {sortSavedLoops(savedLoops.loops).map(loop => (
            <SavedLoopRow
              key={loop.id}
              loop={loop}
              picked={loop.id === pickedId}
              renaming={loop.id === renamingId}
              onPick={onPick}
              onRename={onRename}
              onTypeName={onTypeName}
              onRenamingChange={onRenamingChange}
              onDelete={deleted => {
                onDelete(deleted);
                // The row takes its focus with it. The panel gets it rather
                // than the next row, where a held Enter would act again.
                panelRef.current?.focus({ preventScroll: true });
              }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
