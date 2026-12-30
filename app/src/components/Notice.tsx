import { useCallback, useEffect, useRef } from 'react';

const NOTICE_MS = 8000;

export interface NoticeContent {
  // Its own for every notice, so the same message twice is announced twice.
  id: string;
  message: string;
}

interface NoticeProps {
  notice: NoticeContent | null;
  onUndo: () => void;
  // Must be stable: a new function restarts the wait.
  onDismiss: () => void;
}

/**
 * A brief notice of something just lost, with one Undo. It takes no space
 * and floats over whatever is above it, so it goes directly before the
 * surface it must not cover: here, the precision drawer and the dock.
 *
 * The live region is there from the start, because one that appears together
 * with its text is often not announced.
 */
export function Notice({ notice, onUndo, onDismiss }: NoticeProps) {
  const regionRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const cameFromRef = useRef<HTMLElement | null>(null);

  const restartWait = useCallback(() => {
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      // Never taken away from under the keyboard; leaving it restarts the wait.
      if (!regionRef.current?.contains(document.activeElement)) onDismiss();
    }, NOTICE_MS);
  }, [onDismiss]);

  useEffect(() => {
    if (!notice) return;
    restartWait();
    // Someone tabbing may be on the way here, past every Stem's controls.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') restartWait();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(timerRef.current);
    };
  }, [notice, restartWait]);

  return (
    <div className="notice-region" role="status" ref={regionRef}>
      {notice && (
        <div className="notice">
          <span key={notice.id} className="notice-message">{notice.message}</span>
          <button
            type="button"
            className="btn btn--secondary btn--dense notice-undo"
            onFocus={e => { cameFromRef.current = e.relatedTarget as HTMLElement | null; }}
            onBlur={restartWait}
            onClick={() => {
              onUndo();
              // This button is about to go, and would take the focus with it.
              cameFromRef.current?.focus({ preventScroll: true });
            }}
          >
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
