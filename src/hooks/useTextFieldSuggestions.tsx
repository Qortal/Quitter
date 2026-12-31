import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MutableRefObject,
} from 'react';
import {
  TEXT_FIELD_HASHTAG_MENU_ID as MENU_ID,
  TextFieldHashtagMenu as HashtagMenu,
  type TextFieldAnchor as Anchor,
} from '../components/TextFieldHashtagMenu';
import { useTextFieldMentions } from './useTextFieldMentions';
import type { HashtagTrend } from '../utils/hashtagTrends';

type TextBox = HTMLInputElement | HTMLTextAreaElement;

/** The tag being written just before the caret, without its "#". */
export function extractHashtagQuery(before: string): string | null {
  const match = before.match(/(?:^|\s)#(\w{0,40})$/);
  return match ? match[1] : null;
}

/** The # list for a plain text box, on the box `fieldRef` points at. */
function useTextFieldHashtags({
  fieldRef,
  onChange,
  maxLength,
}: {
  fieldRef: MutableRefObject<TextBox | null>;
  onChange: (next: string) => void;
  maxLength?: number;
}) {
  const [query, setQuery] = useState<string | null>(null);
  const queryRef = useRef<string | null>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [index, setIndex] = useState(0);
  const options = useRef<HashtagTrend[]>([]);
  const caretAfterPick = useRef<number | null>(null);
  // Where Escape closed the list: it stays closed until the text moves.
  const dismissedAt = useRef<string | null>(null);

  const close = useCallback(() => {
    queryRef.current = null;
    setQuery(null);
    setAnchor(null);
    setIndex(0);
    options.current = [];
  }, []);

  const follow = useCallback(() => {
    const field = fieldRef.current;
    if (!field) return;
    const caret = field.selectionStart ?? field.value.length;
    const next =
      field.selectionEnd === caret
        ? extractHashtagQuery(field.value.slice(0, caret))
        : null;
    if (dismissedAt.current !== null) {
      if (dismissedAt.current === field.value) return;
      dismissedAt.current = null;
    }
    if (next === null) {
      close();
      return;
    }
    const rect = field.getBoundingClientRect();
    setAnchor({
      top: rect.bottom + 6,
      left: rect.left,
      width: rect.width,
      aboveTop: rect.top,
    });
    if (queryRef.current === next) return;
    queryRef.current = next;
    setQuery(next);
    setIndex(0);
  }, [close, fieldRef]);

  const pick = (topic: string) => {
    const field = fieldRef.current;
    if (!field) return;
    const value = field.value;
    const caret = field.selectionStart ?? value.length;
    const at = value.lastIndexOf('#', caret - 1);
    if (at < 0) {
      close();
      return;
    }
    const tag = `#${topic.replace(/^#+/, '')}`;
    const rest = value.slice(caret);
    const gap = rest.startsWith(' ') ? '' : ' ';
    const next = `${value.slice(0, at)}${tag}${gap}${rest}`;
    if (maxLength != null && Array.from(next).length > maxLength) {
      close();
      return;
    }
    caretAfterPick.current = at + tag.length + 1;
    onChange(next);
    close();
  };

  // After a pick, the caret goes after the tag, not to the end.
  useLayoutEffect(() => {
    const caret = caretAfterPick.current;
    const field = fieldRef.current;
    if (caret == null || !field) return;
    caretAfterPick.current = null;
    field.focus();
    field.setSelectionRange(caret, caret);
  });

  const open = query !== null && anchor !== null;

  // A tap anywhere but the box and the list closes the list.
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (fieldRef.current?.contains(target)) return;
      if (document.getElementById(MENU_ID)?.contains(target)) return;
      close();
    };
    document.addEventListener('mousedown', onDown, true);
    return () => document.removeEventListener('mousedown', onDown, true);
  }, [close, fieldRef, open]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (!open) return;
    const count = options.current.length;
    if (event.key === 'Escape') {
      // Closes the list, and not the sheet or grid around the box.
      event.preventDefault();
      event.stopPropagation();
      dismissedAt.current = fieldRef.current?.value ?? null;
      close();
      return;
    }
    if (!count) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setIndex((current) =>
        event.key === 'ArrowDown'
          ? Math.min(current + 1, count - 1)
          : Math.max(current - 1, 0)
      );
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      pick(options.current[Math.min(index, count - 1)].topic);
    }
  };

  const setOptions = useCallback((next: HashtagTrend[]) => {
    options.current = next;
  }, []);

  const menu =
    open && anchor ? (
      <HashtagMenu
        query={query}
        anchor={anchor}
        selectedIndex={index}
        onOptions={setOptions}
        onHoverIndex={setIndex}
        onSelect={pick}
      />
    ) : null;

  return { follow, onKeyDown, menu, open };
}

/**
 * @ and # suggestions for a plain reply box: people and Q-Apps after "@"
 * (a person goes in as `@name`, or `@{name}` when the name has spaces), and
 * the tags people use after "#". Give the box `fieldRef` as its ref and
 * `inputProps` on the input, call `follow()` from its onChange, and run
 * `onKeyDown` first in the box's own key handler: when it took the key
 * (picking from a list), the event comes back with defaultPrevented set.
 */
export function useTextFieldSuggestions({
  onChange,
  maxLength,
  enabled = true,
}: {
  onChange: (next: string) => void;
  maxLength?: number;
  enabled?: boolean;
}) {
  const mentions = useTextFieldMentions({ onChange, maxLength, enabled });
  const hashtags = useTextFieldHashtags({
    fieldRef: mentions.fieldRef,
    onChange,
    maxLength,
  });
  const followMentions = mentions.follow;
  const followHashtags = hashtags.follow;
  const follow = useCallback(() => {
    followMentions();
    followHashtags();
  }, [followHashtags, followMentions]);

  const onKeyDown = (event: KeyboardEvent) => {
    mentions.inputProps.onKeyDown(event);
    if (!event.defaultPrevented) hashtags.onKeyDown(event);
  };

  return {
    fieldRef: mentions.fieldRef,
    follow,
    onKeyDown,
    /** Whether a list is showing (Enter then picks, not sends). */
    open: mentions.open || hashtags.open,
    menu: (
      <>
        {mentions.menu}
        {hashtags.menu}
      </>
    ),
    inputProps: { onSelect: follow, onClick: follow },
  };
}
