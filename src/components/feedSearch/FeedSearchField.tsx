import { styled } from '@mui/system';
import { alpha } from '@mui/material/styles';
import { IconButton, InputBase } from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import CloseIcon from '@mui/icons-material/Close';
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';

/** The size of the closed search on a narrow screen: a round button. */
const CLOSED_PX = 40;
/** Typing searches by itself once this many characters are in. */
export const TYPE_SEARCH_MIN_CHARS = 3;
/** How long typing pauses before it searches. */
export const TYPE_SEARCH_PAUSE_MS = 400;

/** The search as the feed shows it: one space between words. */
function tidyQuery(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

/**
 * Words search as they are typed. A hashtag or a name waits for Enter,
 * since it opens another page.
 */
function searchesWhileTyping(query: string): boolean {
  if (/^[#@]/.test(query)) return false;
  return [...query.replace(/\s/g, '')].length >= TYPE_SEARCH_MIN_CHARS;
}
const OPEN_EASE = '240ms cubic-bezier(0.2, 0.9, 0.25, 1)';

const Field = styled('form', {
  shouldForwardProp: (prop) => prop !== '$open',
})<{ $open: boolean }>(({ theme, $open }) => {
  const dark = theme.palette.mode === 'dark';
  const rest = dark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.03)';
  const lit = dark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)';
  return {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    alignSelf: 'stretch',
    boxSizing: 'border-box',
    minWidth: CLOSED_PX,
    minHeight: CLOSED_PX,
    margin: 0,
    // Open, it takes the room the feed buttons leave; closed, a circle.
    flexGrow: $open ? 1 : 0,
    flexShrink: 1,
    flexBasis: $open ? '0%' : `${CLOSED_PX}px`,
    borderRadius: 9999,
    backgroundColor: rest,
    // The same pill as the feed buttons beside it; a ring while typing.
    boxShadow: 'inset 0 0 0 1px transparent',
    cursor: 'text',
    transition: [
      `flex-grow ${OPEN_EASE}`,
      `flex-basis ${OPEN_EASE}`,
      'background-color 160ms ease',
      'box-shadow 160ms ease',
    ].join(', '),
    '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
    '@media (hover: hover)': {
      '&:hover': { backgroundColor: lit },
    },
    '&:focus-within': {
      backgroundColor: lit,
      boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.primary.main, 0.55)}`,
    },
    '& .feed-search-icon': {
      flex: '0 0 auto',
      fontSize: 18,
      // Centred in the closed circle, and where the text starts when open.
      marginLeft: (CLOSED_PX - 18) / 2,
      color: theme.palette.text.secondary,
      pointerEvents: 'none',
      transition: 'color 160ms ease',
    },
    '&:focus-within .feed-search-icon': {
      color: theme.palette.primary.main,
    },
  };
});

const Input = styled(InputBase, {
  shouldForwardProp: (prop) => prop !== '$open',
})<{ $open: boolean }>(({ theme, $open }) => ({
  flex: '1 1 auto',
  minWidth: 0,
  fontSize: 13,
  fontWeight: 500,
  color: theme.palette.text.primary,
  opacity: $open ? 1 : 0,
  transition: 'opacity 160ms ease',
  '& .MuiInputBase-input': {
    padding: theme.spacing(0, 1),
    height: 'auto',
    '&::placeholder': {
      color: theme.palette.text.secondary,
      opacity: 1,
    },
  },
}));

const ClearButton = styled(IconButton)(({ theme }) => ({
  flex: '0 0 auto',
  width: 28,
  height: 28,
  marginRight: 6,
  color: theme.palette.text.secondary,
  '& .MuiSvgIcon-root': { fontSize: 16 },
}));

interface FeedSearchFieldProps {
  /** The search the feed shows below, or ''. */
  activeQuery: string;
  /**
   * Run a search. Returns what the field shows next: the query, or '' when
   * the search went somewhere else (a hashtag's page, the people search).
   */
  onSearch: (query: string) => string;
  onClear: () => void;
  /** A narrow row: the field is a round button until it is used. */
  compact: boolean;
  /** Open on a narrow row: the feed buttons beside it step aside. */
  onOpenChange?: (open: boolean) => void;
}

/**
 * The search box beside Everything and Following. Words search posts in
 * the feed below, as they are typed from three characters or on Enter;
 * `#tag` opens the hashtag, `@name` looks for the person.
 */
export function FeedSearchField({
  activeQuery,
  onSearch,
  onClear,
  compact,
  onOpenChange,
}: FeedSearchFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(activeQuery);
  const [focused, setFocused] = useState(false);
  // The search typing last ran: its results coming in must not change
  // what was typed since.
  const typedQueryRef = useRef(activeQuery);
  const pauseRef = useRef<number | undefined>(undefined);

  const stopWaiting = () => {
    window.clearTimeout(pauseRef.current);
    pauseRef.current = undefined;
  };
  useEffect(() => stopWaiting, []);

  // A search cleared or changed from outside shows in the field too.
  useEffect(() => {
    if (activeQuery !== typedQueryRef.current) setValue(activeQuery);
    typedQueryRef.current = activeQuery;
  }, [activeQuery]);

  const onType = (next: string) => {
    setValue(next);
    stopWaiting();
    const query = tidyQuery(next);
    if (!query) {
      // Rubbed out: back to the feed.
      typedQueryRef.current = '';
      if (activeQuery) onClear();
      return;
    }
    if (query === activeQuery || !searchesWhileTyping(query)) return;
    pauseRef.current = window.setTimeout(() => {
      pauseRef.current = undefined;
      typedQueryRef.current = query;
      onSearch(query);
    }, TYPE_SEARCH_PAUSE_MS);
  };

  const open = !compact || focused || value !== '' || activeQuery !== '';
  const narrowOpen = compact && open;
  useEffect(() => {
    onOpenChange?.(narrowOpen);
  }, [narrowOpen, onOpenChange]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    stopWaiting();
    const query = value.trim();
    if (!query) {
      if (activeQuery) onClear();
      return;
    }
    setValue(onSearch(query));
    // The phone keyboard goes away so the results get the screen.
    if (compact) inputRef.current?.blur();
  };

  const clear = () => {
    stopWaiting();
    setValue('');
    if (activeQuery) onClear();
    if (compact) inputRef.current?.blur();
    else inputRef.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    stopWaiting();
    setValue('');
    if (activeQuery) onClear();
    inputRef.current?.blur();
  };

  return (
    <Field
      role="search"
      $open={open}
      onSubmit={submit}
      // Anywhere on the pill types into it, the closed circle included.
      onMouseDown={(event) => {
        if (event.target === inputRef.current) return;
        if ((event.target as HTMLElement).closest('button')) return;
        event.preventDefault();
        inputRef.current?.focus();
      }}
      data-testid="feed-search"
      data-open={open ? 'true' : 'false'}
    >
      <SearchIcon className="feed-search-icon" aria-hidden />
      <Input
        $open={open}
        inputRef={inputRef}
        value={value}
        placeholder="Search posts"
        onChange={(event) => onType(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={onKeyDown}
        inputProps={{
          'aria-label': 'Search posts',
          enterKeyHint: 'search',
          autoComplete: 'off',
          autoCapitalize: 'off',
          spellCheck: false,
          maxLength: 120,
        }}
      />
      {open && (value || activeQuery) ? (
        <ClearButton
          aria-label="Clear search"
          // The app's × hover: it turns and its button tints red.
          data-close-x="plain"
          size="small"
          onClick={clear}
          // Keeps the field from losing focus before the click lands.
          onMouseDown={(event) => event.preventDefault()}
        >
          <CloseIcon />
        </ClearButton>
      ) : null}
    </Field>
  );
}
