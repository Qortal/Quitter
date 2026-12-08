import { forwardRef, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Box, CircularProgress, Paper, Typography } from '@mui/material';
import { styled } from '@mui/system';
import AlternateEmailIcon from '@mui/icons-material/AlternateEmail';
import PersonIcon from '@mui/icons-material/Person';
import { nameHasCancelMark, splitNameHighlight } from '../utils/mentionSearch';
import { WithRevRing } from './WithRevRing';
import { QortalAvatar } from './QortalAvatar';
import AppsRoundedIcon from '@mui/icons-material/AppsRounded';
import LanguageRoundedIcon from '@mui/icons-material/LanguageRounded';
import WidgetsRoundedIcon from '@mui/icons-material/WidgetsRounded';
import PersonRoundedIcon from '@mui/icons-material/PersonRounded';
import {
  mentionServiceLabel,
  type AppMentionSuggestion,
  type MentionService,
} from '../utils/appMentions';

const KeyHint = styled('div')(({ theme }) => ({
  borderTop: `1px solid ${theme.palette.divider}`,
  color: theme.palette.text.secondary,
  flexShrink: 0,
  fontSize: 11,
  padding: '6px 12px',
  // Only for a keyboard; a phone picks by tapping.
  '@media (hover: none)': { display: 'none' },
}));

const ChoiceStrip = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 4,
  marginTop: 5,
});

const ChoiceLabel = styled('span')(({ theme }) => ({
  color: theme.palette.text.secondary,
  fontSize: 11,
  marginRight: 2,
}));

const Choice = styled('span', {
  shouldForwardProp: (prop) => prop !== '$active',
})<{ $active?: boolean }>(({ theme, $active }) => ({
  alignItems: 'center',
  border: `1px solid ${$active ? theme.palette.primary.main : theme.palette.divider}`,
  backgroundColor: $active
    ? theme.palette.primary.main
    : theme.palette.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.04)'
      : 'rgba(15, 20, 25, 0.03)',
  borderRadius: 999,
  color: $active
    ? theme.palette.primary.contrastText
    : theme.palette.text.primary,
  cursor: 'pointer',
  display: 'inline-flex',
  fontSize: 11.5,
  fontWeight: 650,
  gap: 3,
  lineHeight: 1.4,
  maxWidth: 150,
  overflow: 'hidden',
  padding: '1px 8px 1px 6px',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  '& svg': { fontSize: 13, flexShrink: 0 },
  '&:hover': {
    borderColor: theme.palette.primary.main,
  },
}));

const CHOICE_ICONS: Record<MentionService, typeof AppsRoundedIcon> = {
  APP: AppsRoundedIcon,
  WEBSITE: LanguageRoundedIcon,
  WIDGET: WidgetsRoundedIcon,
};

/** A widget's own title tells several apart; one is just "Widget". */
function choiceLabel(app: AppMentionSuggestion, all: AppMentionSuggestion[]) {
  if (app.service !== 'WIDGET') return mentionServiceLabel(app.service);
  const widgets = all.filter((item) => item.service === 'WIDGET');
  return widgets.length > 1 ? app.title : 'Widget';
}

const MentionPopover = styled(Paper)(({ theme }) => ({
  position: 'fixed',
  zIndex: 1400,
  width: 320,
  maxWidth: 'calc(100vw - 24px)',
  overflow: 'hidden',
  borderRadius: 10,
  border: `1px solid ${
    theme.palette.mode === 'dark'
      ? 'rgba(29, 155, 240, 0.28)'
      : 'rgba(29, 155, 240, 0.18)'
  }`,
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(25, 39, 52, 0.98)'
      : 'rgba(255, 255, 255, 0.98)',
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 16px 40px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.04)'
      : '0 16px 40px rgba(15, 20, 25, 0.16), 0 0 0 1px rgba(15, 20, 25, 0.04)',
  display: 'flex',
  flexDirection: 'column',
  maxHeight: 380,
}));

const MentionHeader = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1),
  padding: theme.spacing(1.25, 1.5),
  borderBottom: `1px solid ${theme.palette.divider}`,
  flexShrink: 0,
}));

const HeaderIcon = styled('div')(({ theme }) => ({
  width: 28,
  height: 28,
  borderRadius: 8,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(29, 155, 240, 0.16)'
      : 'rgba(29, 155, 240, 0.12)',
  color: theme.palette.primary.main,
  flexShrink: 0,
}));

const QueryChip = styled('span')(({ theme }) => ({
  marginLeft: 'auto',
  maxWidth: 150,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontSize: 12,
  fontWeight: 600,
  color: theme.palette.primary.main,
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(29, 155, 240, 0.12)'
      : 'rgba(29, 155, 240, 0.08)',
  borderRadius: 6,
  padding: '2px 8px',
}));

const ResultsList = styled('div')({
  overflowY: 'auto',
  flexGrow: 1,
  minHeight: 0,
  padding: 4,
});

// A div, not a button: a row with choices holds buttons of its own.
const MentionRow = styled('div', {
  shouldForwardProp: (prop) => prop !== '$selected',
})<{ $selected?: boolean }>(({ theme, $selected }) => ({
  width: '100%',
  boxSizing: 'border-box',
  font: 'inherit',
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  border: 'none',
  textAlign: 'left',
  cursor: 'pointer',
  borderRadius: 8,
  padding: '8px 10px',
  backgroundColor: $selected
    ? theme.palette.mode === 'dark'
      ? 'rgba(29, 155, 240, 0.18)'
      : 'rgba(29, 155, 240, 0.12)'
    : 'transparent',
  boxShadow: $selected ? `inset 3px 0 0 ${theme.palette.primary.main}` : 'none',
  color: theme.palette.text.primary,
  transition: 'background-color 0.15s ease, box-shadow 0.15s ease',
  '&:hover': {
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(29, 155, 240, 0.22)'
        : 'rgba(29, 155, 240, 0.14)',
  },
}));

const MentionAvatar = styled(QortalAvatar)(({ theme }) => ({
  width: 36,
  height: 36,
  fontSize: 15,
  fontWeight: 700,
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(120, 86, 255, 0.28)'
      : 'rgba(120, 86, 255, 0.16)',
  color: theme.palette.mode === 'dark' ? '#fff' : theme.palette.secondary.dark,
}));

const MatchMark = styled('span', {
  shouldForwardProp: (prop) => prop !== '$cancelled',
})<{ $cancelled?: boolean }>(({ theme, $cancelled }) => ({
  color: $cancelled ? theme.palette.error.main : theme.palette.primary.main,
  fontWeight: 700,
  backgroundColor: $cancelled
    ? theme.palette.mode === 'dark'
      ? 'rgba(249, 24, 128, 0.16)'
      : 'rgba(249, 24, 128, 0.12)'
    : theme.palette.mode === 'dark'
      ? 'rgba(29, 155, 240, 0.16)'
      : 'rgba(29, 155, 240, 0.12)',
  borderRadius: 3,
  padding: '0 1px',
}));

const CancelledName = styled('span')(({ theme }) => ({
  color: theme.palette.error.main,
  textDecoration: 'line-through',
  textDecorationColor: theme.palette.error.main,
  textDecorationThickness: '2px',
}));

const FollowingBadge = styled('span')(({ theme }) => ({
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: '0.02em',
  color: theme.palette.primary.main,
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(29, 155, 240, 0.12)'
      : 'rgba(29, 155, 240, 0.08)',
  borderRadius: 6,
  padding: '1px 6px',
  flexShrink: 0,
}));

const EmptyState = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  padding: theme.spacing(3, 2),
  color: theme.palette.text.secondary,
  textAlign: 'center',
}));

export interface MentionAutocompleteProps {
  query: string;
  suggestions: string[];
  followedNames: string[];
  selectedIndex: number;
  isSearching: boolean;
  top: number;
  left: number;
  width?: number;
  /**
   * The top of the box being typed in. A list with no room below the box
   * then opens just above it, not over it.
   */
  aboveTop?: number;
  onSelect: (name: string) => void;
  onHoverIndex: (index: number) => void;
  /**
   * What else each name can be mentioned as (keyed by lower-case name):
   * its Q-App, website and widgets, offered as choices on its row.
   */
  services?: Record<string, AppMentionSuggestion[]>;
  /** On the selected row: 0 the person, then its choices in order. */
  selectedChoice?: number;
  onSelectApp?: (app: AppMentionSuggestion) => void;
  title?: string;
  listLabel?: string;
  id?: string;
}

export const MentionAutocomplete = forwardRef<
  HTMLDivElement,
  MentionAutocompleteProps
>(function MentionAutocomplete(
  {
    query,
    suggestions,
    followedNames,
    selectedIndex,
    isSearching,
    top,
    left,
    width,
    aboveTop,
    onSelect,
    onHoverIndex,
    services,
    selectedChoice = 0,
    onSelectApp,
    title = 'Mention someone',
    listLabel = 'Mention suggestions',
    id,
  },
  ref
) {
  const selectedRef = useRef<HTMLDivElement | null>(null);
  const followedSet = new Set(followedNames.map((name) => name.toLowerCase()));
  const displayQuery = query.trim();
  const total = suggestions.length;
  const choicesFor = (name: string) =>
    (onSelectApp && services?.[name.toLowerCase()]) || [];

  useEffect(() => {
    selectedRef.current?.scrollIntoView?.({
      block: 'nearest',
    });
  }, [selectedIndex, suggestions]);

  const popoverWidth = Math.min(
    width && width > 0 ? width : 320,
    window.innerWidth - 24
  );
  const clampedLeft = Math.max(
    12,
    Math.min(left, window.innerWidth - popoverWidth - 12)
  );
  // A phone's keyboard covers the bottom of the window: only what is still
  // in view counts.
  const view = window.visualViewport;
  const viewBottom = view ? view.offsetTop + view.height : window.innerHeight;
  const spaceBelow = viewBottom - top;
  const openAbove = spaceBelow < 220 && (aboveTop ?? top) > 240;
  const clampedTop = openAbove
    ? Math.max(12, top - 388)
    : Math.min(top, viewBottom - 120);
  // Above a box, the list ends just over it, however many rows it has.
  // Below one, it ends where the view does.
  const placement =
    openAbove && aboveTop != null
      ? {
          top: 'auto',
          bottom: window.innerHeight - aboveTop + 6,
          maxHeight: Math.min(380, aboveTop - 18),
        }
      : {
          top: clampedTop,
          maxHeight: Math.min(380, viewBottom - clampedTop - 12),
        };

  const popover = (
    <MentionPopover
      ref={ref}
      id={id}
      role="listbox"
      aria-label={listLabel}
      sx={{
        ...placement,
        left: clampedLeft,
        width: popoverWidth,
      }}
    >
      <MentionHeader>
        <HeaderIcon>
          <AlternateEmailIcon sx={{ fontSize: 16 }} />
        </HeaderIcon>
        <Box sx={{ minWidth: 0 }}>
          <Typography
            variant="subtitle2"
            sx={{ fontWeight: 700, lineHeight: 1.2 }}
          >
            {title}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {isSearching
              ? 'Searching Qortal names…'
              : total === 1
                ? '1 match'
                : `${total} matches`}
          </Typography>
        </Box>
        {displayQuery ? <QueryChip>@{displayQuery}</QueryChip> : null}
        {isSearching ? <CircularProgress size={14} /> : null}
      </MentionHeader>

      <ResultsList>
        {isSearching && total === 0 ? (
          <EmptyState>
            <CircularProgress size={22} />
            <Typography variant="body2">Looking up names</Typography>
          </EmptyState>
        ) : total > 0 ? (
          suggestions.map((name, index) => {
            const selected = index === selectedIndex;
            const followed = followedSet.has(name.toLowerCase());
            const cancelled = nameHasCancelMark(name);
            const choices = choicesFor(name);
            const nameLabel = splitNameHighlight(name, displayQuery).map(
              (part, partIndex) =>
                part.match ? (
                  <MatchMark
                    key={`${name}-${partIndex}`}
                    $cancelled={cancelled}
                  >
                    {part.text}
                  </MatchMark>
                ) : (
                  <span key={`${name}-${partIndex}`}>{part.text}</span>
                )
            );
            return (
              <MentionRow
                key={name}
                ref={selected ? selectedRef : undefined}
                role="option"
                aria-selected={selected}
                $selected={selected}
                onMouseEnter={() => onHoverIndex(index)}
                onMouseDown={(event) => {
                  event.preventDefault();
                  onSelect(name);
                }}
              >
                <WithRevRing name={name} tap={false}>
                  <MentionAvatar
                    name={name}
                    revRing={false}
                    alt={`${name} avatar`}
                  >
                    {name[0]?.toUpperCase() || (
                      <PersonIcon sx={{ fontSize: 18 }} />
                    )}
                  </MentionAvatar>
                </WithRevRing>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography
                    variant="body2"
                    sx={{
                      fontWeight: 600,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      ...(cancelled
                        ? {
                            color: 'error.main',
                          }
                        : {}),
                    }}
                  >
                    {cancelled ? (
                      <CancelledName data-cancelled-name="true">
                        {nameLabel}
                      </CancelledName>
                    ) : (
                      nameLabel
                    )}
                  </Typography>
                  <Typography
                    variant="caption"
                    color={cancelled ? 'error.main' : 'text.secondary'}
                    sx={{
                      display: 'block',
                      ...(cancelled
                        ? {
                            textDecoration: 'line-through',
                            textDecorationColor: 'error.main',
                            textDecorationThickness: '2px',
                          }
                        : {}),
                    }}
                  >
                    @{name}
                  </Typography>
                  {choices.length > 0 ? (
                    <ChoiceStrip role="group" aria-label={`Mention ${name} as`}>
                      <ChoiceLabel>Mention as</ChoiceLabel>
                      <Choice
                        role="button"
                        aria-pressed={selected && selectedChoice === 0}
                        aria-label={`${name}, person`}
                        data-mention-choice="PERSON"
                        $active={selected && selectedChoice === 0}
                        onMouseDown={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          onSelect(name);
                        }}
                      >
                        <PersonRoundedIcon />
                        Person
                      </Choice>
                      {choices.map((app, choiceIndex) => {
                        const Icon = CHOICE_ICONS[app.service];
                        const label = choiceLabel(app, choices);
                        const active =
                          selected && selectedChoice === choiceIndex + 1;
                        return (
                          <Choice
                            key={`${app.service}:${app.identifier || ''}`}
                            role="button"
                            aria-pressed={active}
                            aria-label={`${name}, ${mentionServiceLabel(app.service)}: ${app.title}`}
                            title={app.title}
                            data-mention-choice={app.service}
                            $active={active}
                            onMouseDown={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              onSelectApp?.(app);
                            }}
                          >
                            <Icon />
                            {label}
                          </Choice>
                        );
                      })}
                    </ChoiceStrip>
                  ) : null}
                </Box>
                {followed ? <FollowingBadge>Following</FollowingBadge> : null}
              </MentionRow>
            );
          })
        ) : (
          <EmptyState>
            <PersonIcon sx={{ fontSize: 28, opacity: 0.45 }} />
            <Typography variant="body2" fontWeight={600}>
              {displayQuery ? 'No names match' : 'Start typing a name'}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {displayQuery
                ? `Nothing found for @${displayQuery}`
                : 'Followed accounts appear here first'}
            </Typography>
          </EmptyState>
        )}
      </ResultsList>
      {choicesFor(suggestions[selectedIndex] || '').length > 0 ? (
        <KeyHint>
          ← → choose Person, Q-App, Website or Widget · Enter to pick
        </KeyHint>
      ) : null}
    </MentionPopover>
  );

  return createPortal(popover, document.body);
});
