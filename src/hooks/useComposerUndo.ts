import { useEffect, useRef, type RefObject } from 'react';
import {
  EditHistory,
  editKindOfInput,
  matchHistoryShortcut,
  type EditKind,
  type HistoryCaret,
  type HistoryPlace,
} from '../utils/composerHistory';
import {
  getPlainTextOffset,
  setPlainTextCaret,
} from '../utils/contentEditableText';

export interface ComposerUndoOptions<S, F> {
  /** The composer: every field it writes in is inside. */
  rootRef: RefObject<HTMLElement | null>;
  /** The field `node` is in, or null when it is in none. */
  fieldOf: (node: Node | null) => F | null;
  editorOf: (field: F) => HTMLElement | null;
  /** The writing as it is now, from the fields and the composer's state. */
  read: () => S;
  /** Puts `state` back in the fields and the composer's state. */
  apply: (state: S) => void;
  /** Two states with the same key hold the same writing. */
  keyOf: (state: S) => string;
  isComposing: () => boolean;
}

export interface ComposerUndo {
  undo: () => void;
  redo: () => void;
  /** Forgets every step, as when the post has gone out. */
  reset: () => void;
}

/** Keys that change what is written, rather than move about in it. */
const isEditingKey = (event: KeyboardEvent) =>
  event.key.length === 1 ||
  event.key === 'Enter' ||
  event.key === 'Backspace' ||
  event.key === 'Delete' ||
  event.key === 'Tab' ||
  event.ctrlKey ||
  event.metaKey;

/**
 * Undo and redo for a composer whose fields the app rewrites as people
 * type. Each edit is kept as it lands, from any field, whatever made it.
 * Ctrl+Z / Cmd+Z, Ctrl+Shift+Z / Cmd+Shift+Z, Ctrl+Y and the field's own
 * Undo and Redo menu items all go through it.
 */
export function useComposerUndo<S, F>(
  options: ComposerUndoOptions<S, F>
): ComposerUndo {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const historyRef = useRef<EditHistory<S, F> | null>(null);
  if (!historyRef.current) {
    historyRef.current = new EditHistory<S, F>((state) =>
      optionsRef.current.keyOf(state)
    );
  }
  const controlsRef = useRef<ComposerUndo | null>(null);

  useEffect(() => {
    const root = options.rootRef.current;
    const history = historyRef.current;
    if (!root || !history) return;

    let pending: ReturnType<typeof setTimeout> | null = null;
    /** Someone did something since the last step was kept. */
    let acted = false;
    let kind: EditKind | null = null;
    let observer: MutationObserver | null = null;

    const readCaret = (): HistoryCaret<F> | null => {
      const selection = window.getSelection();
      if (!selection?.rangeCount) return null;
      const range = selection.getRangeAt(0);
      const field = optionsRef.current.fieldOf(range.startContainer);
      if (field === null) return null;
      const editor = optionsRef.current.editorOf(field);
      if (!editor) return null;
      return { field, offset: getPlainTextOffset(editor, range) };
    };

    const begin = () => {
      if (!history.started)
        history.start(optionsRef.current.read(), readCaret());
    };

    const keep = () => {
      if (pending) {
        clearTimeout(pending);
        pending = null;
      }
      if (!history.started) return;
      if (optionsRef.current.isComposing()) return;
      history.record(
        optionsRef.current.read(),
        readCaret(),
        acted ? (kind ?? 'other') : 'settle'
      );
      acted = false;
      kind = null;
    };

    // After the change and everything it set off (React's render, effects).
    const keepSoon = () => {
      if (pending) return;
      pending = setTimeout(keep, 0);
    };

    /** An edit is about to happen: keep the last one, mark where it starts. */
    const beforeEdit = (nextKind: EditKind) => {
      if (pending) keep();
      begin();
      history.noteCaret(readCaret());
      acted = true;
      kind = nextKind;
    };

    const goTo = (place: HistoryPlace<S, F> | null) => {
      if (!place) return;
      optionsRef.current.apply(place.state);
      const editor = place.caret
        ? optionsRef.current.editorOf(place.caret.field)
        : null;
      if (editor && place.caret) {
        if (document.activeElement !== editor) {
          editor.focus({ preventScroll: true });
        }
        setPlainTextCaret(editor, place.caret.offset);
      }
      // Putting the step back changed the fields: that is not a new step.
      // Dropped here and now, so a key pressed straight after still counts.
      observer?.takeRecords();
      acted = false;
      kind = null;
    };

    const undo = () => {
      if (pending) keep();
      goTo(history.undo());
    };
    const redo = () => {
      if (pending) keep();
      goTo(history.redo());
    };
    controlsRef.current = {
      undo,
      redo,
      reset: () => {
        if (pending) clearTimeout(pending);
        pending = null;
        acted = false;
        kind = null;
        history.clear();
      },
    };

    const inField = (event: Event) =>
      optionsRef.current.fieldOf(event.target as Node | null) !== null;

    const onKeyDown = (event: KeyboardEvent) => {
      if (!inField(event)) return;
      const shortcut = matchHistoryShortcut(event);
      if (shortcut) {
        // Always ours: the browser's own undo would undo the wrong thing.
        event.preventDefault();
        event.stopPropagation();
        if (shortcut === 'undo') undo();
        else redo();
        return;
      }
      if (event.isComposing || !isEditingKey(event)) return;
      beforeEdit(event.key === 'Backspace' ? 'delete' : 'other');
    };

    const onBeforeInput = (event: Event) => {
      if (!inField(event)) return;
      const inputType = (event as InputEvent).inputType || '';
      if (inputType === 'historyUndo' || inputType === 'historyRedo') {
        // The field's menu, or a keyboard's own undo key.
        event.preventDefault();
        if (inputType === 'historyUndo') undo();
        else redo();
        return;
      }
      beforeEdit(editKindOfInput(inputType));
    };

    const onClipboard = (event: Event) => {
      if (inField(event)) beforeEdit('other');
    };

    const onCompositionEnd = (event: Event) => {
      if (!inField(event)) return;
      acted = true;
      kind = 'insert';
      keepSoon();
    };

    const onFocusIn = (event: Event) => {
      if (inField(event)) begin();
    };

    // Toolbar buttons, the emoji picker, the @ list and a card's close
    // button may be outside the fields or the composer: a click anywhere is
    // someone acting.
    const onPointerDown = () => {
      acted = true;
    };

    observer =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver((records) => {
            if (
              records.some(
                (record) => optionsRef.current.fieldOf(record.target) !== null
              )
            ) {
              keepSoon();
            }
          });
    observer?.observe(root, {
      childList: true,
      characterData: true,
      subtree: true,
    });

    root.addEventListener('keydown', onKeyDown, true);
    root.addEventListener('beforeinput', onBeforeInput, true);
    root.addEventListener('paste', onClipboard, true);
    root.addEventListener('cut', onClipboard, true);
    root.addEventListener('drop', onClipboard, true);
    root.addEventListener('compositionend', onCompositionEnd, true);
    root.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      observer?.disconnect();
      if (pending) clearTimeout(pending);
      root.removeEventListener('keydown', onKeyDown, true);
      root.removeEventListener('beforeinput', onBeforeInput, true);
      root.removeEventListener('paste', onClipboard, true);
      root.removeEventListener('cut', onClipboard, true);
      root.removeEventListener('drop', onClipboard, true);
      root.removeEventListener('compositionend', onCompositionEnd, true);
      root.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
    // The composer's root stays the same element while it is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stableRef = useRef<ComposerUndo>({
    undo: () => controlsRef.current?.undo(),
    redo: () => controlsRef.current?.redo(),
    reset: () => controlsRef.current?.reset(),
  });
  return stableRef.current;
}
