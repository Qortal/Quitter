import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useAtomValue } from 'jotai';
import { MentionAutocomplete } from '../components/MentionAutocomplete';
import { followedUsersAtom } from '../state/global/follows';
import {
  appMentionLink,
  mentionRows,
  type AppMentionSuggestion,
} from '../utils/appMentions';
import {
  afterPickedMention,
  extractMentionQuery,
  mentionWordAfterCaret,
} from '../utils/mentionSearch';
import { mentionToken } from '../utils/revText';
import { useAppMentionSearch } from './useAppMentionSearch';
import { useMentionSearch } from './useMentionSearch';

type TextBox = HTMLInputElement | HTMLTextAreaElement;

type Anchor = { top: number; left: number; width: number; aboveTop: number };

/**
 * The composer's @ list, for a plain text box: people, and the Q-Apps,
 * websites and widgets published under their names. A person goes in as
 * `@name` (`@{name}` when the name has spaces or symbols), anything else as
 * its qortal:// link, the way posts write them.
 *
 * Give the box `fieldRef` as its ref, `inputProps` on the input itself, and
 * call `follow()` from its onChange. Render `menu` inside the dialog, so its
 * clicks stop where the dialog's do.
 */
export function useTextFieldMentions({
  onChange,
  maxLength,
  enabled = true,
  onTooLong,
}: {
  onChange: (next: string) => void;
  maxLength?: number;
  /** Off while the box can't be typed in, such as while sending. */
  enabled?: boolean;
  /** A pick that would make the text longer than `maxLength`. */
  onTooLong?: () => void;
}) {
  const fieldRef = useRef<TextBox | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const followedUsers = useAtomValue(followedUsersAtom);
  const followedNames = useMemo(
    () => followedUsers.map((user) => user.userName).filter(Boolean),
    [followedUsers]
  );
  const {
    suggestions,
    isSearching,
    search: searchNames,
    reset: resetNames,
  } = useMentionSearch(followedNames);
  const { apps, search: searchApps, reset: resetApps } = useAppMentionSearch();
  // One row per name; what else it is published as is chosen on its row.
  const rows = useMemo(
    () => mentionRows(suggestions, apps),
    [apps, suggestions]
  );
  const rowNames = useMemo(() => rows.map((row) => row.name), [rows]);
  const services = useMemo(() => {
    const byName: Record<string, AppMentionSuggestion[]> = {};
    for (const row of rows) {
      if (row.services.length) byName[row.name.toLowerCase()] = row.services;
    }
    return byName;
  }, [rows]);

  const [query, setQuery] = useState<string | null>(null);
  const queryRef = useRef<string | null>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  // New results start again at the top, on the person.
  const [selection, setSelection] = useState({ rows, index: 0, choice: 0 });
  const selected =
    selection.rows === rows ? selection : { rows, index: 0, choice: 0 };
  const caretAfterPick = useRef<number | null>(null);
  // Where Escape closed the list. It stays closed there, whatever a late
  // key or selection event says, until the text or the caret moves.
  const dismissedAt = useRef<{ value: string; caret: number } | null>(null);
  // Names put in from the list. Followed by a space, one is finished, so
  // the words typed after it aren't looked up as part of a name.
  const picked = useRef(new Set<string>());

  const close = useCallback(() => {
    if (queryRef.current === null) return;
    queryRef.current = null;
    setQuery(null);
    setAnchor(null);
    resetNames();
    resetApps();
  }, [resetApps, resetNames]);

  /** Opens, follows or closes the list for the "@name" before the caret. */
  const follow = useCallback(() => {
    const field = fieldRef.current;
    if (!field || !enabled) return;
    const caret = field.selectionStart ?? field.value.length;
    const dismissed = dismissedAt.current;
    if (dismissed) {
      if (dismissed.value === field.value && dismissed.caret === caret) return;
      dismissedAt.current = null;
    }
    const before = field.value.slice(0, caret);
    const typed =
      field.selectionEnd === caret ? extractMentionQuery(before) : null;
    // "@" put in front of a word already written looks up the whole word.
    const query =
      typed === null
        ? null
        : typed + mentionWordAfterCaret(typed, field.value.slice(caret));
    const next = afterPickedMention(before, picked.current) ? null : query;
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
    if (next === queryRef.current) return;
    queryRef.current = next;
    setQuery(next);
    searchNames(next);
    searchApps(next);
  }, [close, enabled, searchApps, searchNames]);

  const insert = (text: string) => {
    const field = fieldRef.current;
    if (!field) return;
    const value = field.value;
    const caret = field.selectionStart ?? value.length;
    const at = value.lastIndexOf('@', caret - 1);
    if (at < 0) {
      close();
      return;
    }
    // The rest of a word "@" was put in front of goes with the pick.
    const tail = mentionWordAfterCaret(
      value.slice(at + 1, caret),
      value.slice(caret)
    );
    const rest = value.slice(caret + tail.length);
    const gap = rest.startsWith(' ') ? '' : ' ';
    const next = `${value.slice(0, at)}${text}${gap}${rest}`;
    if (maxLength != null && next.length > maxLength) {
      onTooLong?.();
      return;
    }
    if (text.startsWith('@')) picked.current.add(text);
    caretAfterPick.current = at + text.length + 1;
    onChange(next);
    close();
  };
  const pickPerson = (name: string) => insert(mentionToken(name));
  const pickApp = (app: AppMentionSuggestion) => insert(appMentionLink(app));

  // After a pick, the caret goes after what went in, not to the end.
  useLayoutEffect(() => {
    const caret = caretAfterPick.current;
    const field = fieldRef.current;
    if (caret == null || !field) return;
    caretAfterPick.current = null;
    field.focus();
    field.setSelectionRange(caret, caret);
  });

  const open = enabled && query !== null && anchor !== null;

  useEffect(() => {
    if (!enabled) close();
  }, [close, enabled]);

  // A tap or click anywhere but the box and the list closes the list. Heard
  // on the way down, as a dialog stops its clicks from bubbling past it.
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (fieldRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      close();
    };
    document.addEventListener('mousedown', onDown, true);
    return () => document.removeEventListener('mousedown', onDown, true);
  }, [close, open]);

  /** The list's keys while it is open; any other key types as usual. */
  const onKeyDown = (event: KeyboardEvent) => {
    if (!open) return;
    const count = rows.length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!count) return;
      event.preventDefault();
      const index =
        event.key === 'ArrowDown'
          ? Math.min(selected.index + 1, count - 1)
          : Math.max(selected.index - 1, 0);
      setSelection({ rows, index, choice: 0 });
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      const choices = rows[selected.index]?.services.length ?? 0;
      const choice =
        event.key === 'ArrowRight'
          ? Math.min(selected.choice + 1, choices)
          : Math.max(selected.choice - 1, 0);
      if (!choices || choice === selected.choice) return;
      event.preventDefault();
      setSelection({ rows, index: selected.index, choice });
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      if (!count) {
        if (event.key === 'Tab') close();
        return;
      }
      event.preventDefault();
      const row = rows[Math.min(selected.index, count - 1)];
      const app =
        selected.choice > 0 ? row.services[selected.choice - 1] : undefined;
      if (app) pickApp(app);
      else pickPerson(row.name);
    } else if (event.key === 'Escape') {
      // Closes the list, and not the dialog around the box.
      event.preventDefault();
      event.stopPropagation();
      const field = fieldRef.current;
      if (field) {
        dismissedAt.current = {
          value: field.value,
          caret: field.selectionStart ?? field.value.length,
        };
      }
      close();
    }
  };

  const menu = open ? (
    <MentionAutocomplete
      ref={popoverRef}
      query={query}
      suggestions={rowNames}
      followedNames={followedNames}
      selectedIndex={selected.index}
      isSearching={isSearching}
      top={anchor.top}
      left={anchor.left}
      width={anchor.width}
      aboveTop={anchor.aboveTop}
      onSelect={pickPerson}
      onHoverIndex={(index) => setSelection({ rows, index, choice: 0 })}
      services={services}
      selectedChoice={selected.choice}
      onSelectApp={pickApp}
    />
  ) : null;

  return {
    fieldRef,
    follow,
    menu,
    open,
    inputProps: {
      onKeyDown,
      onSelect: follow,
      onClick: follow,
    },
  };
}
