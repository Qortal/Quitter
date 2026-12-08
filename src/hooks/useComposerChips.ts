import { useEffect, type RefObject } from 'react';
import {
  decorateComposerChips,
  markSelectedChips,
  selectedPlainText,
} from '../utils/composerChips';

/**
 * Keeps the @name and app pieces in a post box looking and behaving as text:
 * their pictures and app titles are filled in whenever the box's content
 * changes, a selection shows them selected, and copying or cutting puts
 * their real text on the clipboard (the shown name is only drawn).
 */
export function useComposerChips(ref: RefObject<HTMLElement | null>) {
  const element = ref.current;
  useEffect(() => {
    const field = ref.current;
    if (!field) return;
    decorateComposerChips(field);

    const observer =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver(() => {
            decorateComposerChips(field);
            markSelectedChips(field);
          });
    observer?.observe(field, { childList: true, subtree: true });

    const onSelectionChange = () => markSelectedChips(field);
    document.addEventListener('selectionchange', onSelectionChange);

    const onCopy = (event: ClipboardEvent) => {
      const text = selectedPlainText(field);
      if (text === null || !event.clipboardData) return;
      event.preventDefault();
      event.clipboardData.setData('text/plain', text);
      if (event.type === 'cut') {
        const selection = window.getSelection();
        if (selection?.rangeCount) {
          // As typing would: the field's own input handler takes it from here.
          selection.getRangeAt(0).deleteContents();
          field.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
    };
    field.addEventListener('copy', onCopy);
    field.addEventListener('cut', onCopy);

    return () => {
      observer?.disconnect();
      document.removeEventListener('selectionchange', onSelectionChange);
      field.removeEventListener('copy', onCopy);
      field.removeEventListener('cut', onCopy);
    };
    // The element itself, so a field that mounts later is watched too.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [element]);
}
