import { forwardRef, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Avatar,
  Box,
  CircularProgress,
  Paper,
  Typography,
} from '@mui/material';
import { styled } from '@mui/system';
import AlternateEmailIcon from '@mui/icons-material/AlternateEmail';
import PersonIcon from '@mui/icons-material/Person';
import {
  nameHasCancelMark,
  qortalAvatarUrl,
  splitNameHighlight,
} from '../utils/mentionSearch';
import { WithRevRing } from './WithRevRing';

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

const MentionRow = styled('button', {
  shouldForwardProp: (prop) => prop !== '$selected',
})<{ $selected?: boolean }>(({ theme, $selected }) => ({
  width: '100%',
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

const MentionAvatar = styled(Avatar)(({ theme }) => ({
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
  onSelect: (name: string) => void;
  onHoverIndex: (index: number) => void;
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
    onSelect,
    onHoverIndex,
    title = 'Mention someone',
    listLabel = 'Mention suggestions',
    id,
  },
  ref
) {
  const selectedRef = useRef<HTMLButtonElement | null>(null);
  const followedSet = new Set(
    followedNames.map((name) => name.toLowerCase())
  );
  const displayQuery = query.trim();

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
  const spaceBelow = window.innerHeight - top;
  const openAbove = spaceBelow < 220 && top > 240;
  const clampedTop = openAbove
    ? Math.max(12, top - 388)
    : Math.min(top, window.innerHeight - 120);

  const popover = (
    <MentionPopover
      ref={ref}
      id={id}
      role="listbox"
      aria-label={listLabel}
      sx={{
        top: clampedTop,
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
              : suggestions.length === 1
                ? '1 match'
                : `${suggestions.length} matches`}
          </Typography>
        </Box>
        {displayQuery ? <QueryChip>@{displayQuery}</QueryChip> : null}
        {isSearching ? <CircularProgress size={14} /> : null}
      </MentionHeader>

      <ResultsList>
        {isSearching && suggestions.length === 0 ? (
          <EmptyState>
            <CircularProgress size={22} />
            <Typography variant="body2">Looking up names</Typography>
          </EmptyState>
        ) : suggestions.length > 0 ? (
          suggestions.map((name, index) => {
            const selected = index === selectedIndex;
            const followed = followedSet.has(name.toLowerCase());
            const cancelled = nameHasCancelMark(name);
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
                type="button"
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
                    src={qortalAvatarUrl(name)}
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
    </MentionPopover>
  );

  return createPortal(popover, document.body);
});
