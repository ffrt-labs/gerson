import { useCallback, useRef, useState } from 'react';
import type { LoopRegion, SavedLoop, SavedLoops, Song } from '../domain/types.ts';
import { keepTypedLoopName, saveLoopName, saveNote, updateSavedLoops } from '../library/engine.ts';
import { isUnsavedRegion, type LoopUndo } from '../library/loopUndo.ts';
import { writeNote } from '../library/notes.ts';
import {
  NO_SAVED_LOOPS,
  addSavedLoop,
  deleteSavedLoop,
  pickSavedLoop,
  pickedSavedLoop,
  renameSavedLoop,
  restoreSavedLoop,
  sameRegion,
  unpickSavedLoop,
  updateSavedLoop,
} from '../library/savedLoops.ts';
import type { NoticeContent } from '../components/Notice.tsx';
import type { LoopDrag } from '../waveform/loop.ts';

interface UseSavedLoopsOptions {
  song: Song | null | undefined;
  // The Loop region and whether it repeats, which the Player owns: they are
  // Practice state, and Saved loops are not.
  region: LoopRegion | null;
  loopEnabled: boolean;
  onSetRegion: (region: LoopRegion, loopEnabled: boolean) => void;
  onSeek: (seconds: number) => void;
}

/**
 * The open Song's Saved loops: what is shown, what is stored, and the Undo
 * for a lost one. Here a `region` is the Loop region and a `loop` is always a
 * Saved loop.
 */
export function useSavedLoops({ song, region, loopEnabled, onSetRegion, onSeek }: UseSavedLoopsOptions) {
  const [savedLoops, setSavedLoops] = useState<SavedLoops>(NO_SAVED_LOOPS);
  // The Saved loop whose name field is open.
  const [renamingId, setRenamingId] = useState<string | null>(null);
  // The last deletion or replacement, while it can still be taken back.
  const [notice, setNotice] = useState<(NoticeContent & { undo: LoopUndo }) | null>(null);

  /** Starts over with what a Song that has just been opened has stored. */
  const show = useCallback((stored: SavedLoops | undefined) => {
    setSavedLoops(stored ?? NO_SAVED_LOOPS);
    setRenamingId(null);
    setNotice(null);
  }, []);

  // One change, applied to what is shown and to what is stored.
  const change = useCallback((apply: (current: SavedLoops) => SavedLoops) => {
    if (!song) return;
    setSavedLoops(apply);
    void updateSavedLoops(song.id, apply);
  }, [song]);

  // Saves at once under an automatic name, then leaves that name ready to
  // type over.
  const save = useCallback(() => {
    if (!region) return;
    const newId = crypto.randomUUID();
    change(current => addSavedLoop(current, region, newId));
    setRenamingId(newId);
  }, [region, change]);

  const offerUndo = useCallback((message: string, undo: LoopUndo) => {
    setNotice({ id: crypto.randomUUID(), message, undo });
  }, []);

  const dismissNotice = useCallback(() => setNotice(null), []);

  // What replacing the Loop region now would lose, or null: losing a saved
  // one is no loss. Only for a region that takes its place, never for one
  // that adjusts it.
  const lostByReplacing = useCallback((): LoopUndo | null => (
    isUnsavedRegion(savedLoops, region)
      ? { kind: 'replaced', region, loopEnabled, pickedId: savedLoops.pickedId }
      : null
  ), [savedLoops, region, loopEnabled]);

  const offerReplaced = useCallback((lost: LoopUndo | null) => {
    if (lost) offerUndo('Loop region replaced', lost);
  }, [offerUndo]);

  // What the drawing now under way has replaced, offered back once it ends.
  const drawnOverRef = useRef<LoopUndo | null>(null);

  // Every step of a drag in the loop lane lands here (§5.4). Force-enables
  // looping: dragging in the lane is a clear signal of intent to loop,
  // unlike typing an exact number into an already-set-up region. Drawing
  // starts a region of its own, so it also un-picks; resizing and moving
  // only adjust, and leave the Saved loop picked.
  const dragRegion = useCallback(({ region: dragged, gesture, step }: LoopDrag) => {
    const drawing = gesture === 'create';
    if (step === 'end') {
      if (drawing) offerReplaced(drawnOverRef.current);
      return;
    }
    if (drawing && step === 'start') drawnOverRef.current = lostByReplacing();
    onSetRegion(dragged, true);
    if (drawing) change(unpickSavedLoop);
  }, [offerReplaced, lostByReplacing, onSetRegion, change]);

  const unpick = useCallback(() => change(unpickSavedLoop), [change]);

  // Play and pause are left as they are: a playing Song carries on from the
  // loop's start, a paused one waits there.
  const pick = useCallback((loop: SavedLoop) => {
    offerReplaced(lostByReplacing());
    onSetRegion({ startSec: loop.startSec, endSec: loop.endSec }, true);
    onSeek(loop.startSec);
    change(current => pickSavedLoop(current, loop.id));
  }, [offerReplaced, lostByReplacing, onSetRegion, onSeek, change]);

  // The Loop region is left alone: if this was the picked Saved loop, its
  // region goes on looping, unsaved.
  const remove = useCallback((loop: SavedLoop) => {
    offerUndo(`Deleted “${loop.name}”`, {
      kind: 'deleted',
      loop,
      index: savedLoops.loops.indexOf(loop),
      regionWhenPicked: pickedSavedLoop(savedLoops, region)?.id === loop.id ? region : null,
    });
    change(current => deleteSavedLoop(current, loop.id));
  }, [savedLoops, region, offerUndo, change]);

  const undoLost = useCallback(() => {
    if (!notice) return;
    const { undo } = notice;
    if (undo.kind === 'replaced') {
      onSetRegion(undo.region, undo.loopEnabled);
      change(current => pickSavedLoop(current, undo.pickedId));
    } else {
      const { regionWhenPicked } = undo;
      const pickAgain = regionWhenPicked !== null && region !== null && sameRegion(regionWhenPicked, region);
      change(current => restoreSavedLoop(current, undo.loop, undo.index, pickAgain));
    }
    setNotice(null);
  }, [notice, region, onSetRegion, change]);

  const updateToRegion = useCallback((id: string) => {
    if (region) change(current => updateSavedLoop(current, id, region));
  }, [region, change]);

  const rename = useCallback((id: string, name: string) => {
    if (!song) return;
    setSavedLoops(current => renameSavedLoop(current, id, name));
    void saveLoopName(song.id, id, name);
  }, [song]);

  const typeName = useCallback((id: string, name: string | null) => {
    if (song) keepTypedLoopName(song.id, id, name);
  }, [song]);

  const changeNote = useCallback((id: string, note: string) => {
    if (!song) return;
    setSavedLoops(current => writeNote(current, id, note));
    void saveNote(song.id, id, note);
  }, [song]);

  return {
    savedLoops,
    // What the timeline and the panel highlight, and whose Note is open.
    picked: pickedSavedLoop(savedLoops, region),
    renamingId,
    setRenamingId,
    notice,
    dismissNotice,
    show,
    save,
    dragRegion,
    pick,
    unpick,
    remove,
    undoLost,
    updateToRegion,
    rename,
    typeName,
    changeNote,
  };
}
