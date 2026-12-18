import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Box, CircularProgress, Paper, Typography } from '@mui/material';
import { styled } from '@mui/system';
import TagIcon from '@mui/icons-material/Tag';
import {
  formatMentionCount,
  type HashtagTrend,
} from '../../utils/hashtagTrends';

const Popover = styled(Paper)(({ theme }) => ({
  position: 'fixed',
  zIndex: 1400,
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
      ? '0 16px 40px rgba(0, 0, 0, 0.55)'
      : '0 16px 40px rgba(15, 20, 25, 0.16)',
  display: 'flex',
  flexDirection: 'column',
  maxHeight: 380,
}));

const Header = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1),
  padding: theme.spacing(1.25, 1.5),
  borderBottom: `1px solid ${theme.palette.divider}`,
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

const List = styled('div')({
  overflowY: 'auto',
  padding: 4,
});

const Row = styled('button', {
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
  '&:hover': {
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(29, 155, 240, 0.22)'
        : 'rgba(29, 155, 240, 0.14)',
  },
}));

const Match = styled('span')(({ theme }) => ({
  color: theme.palette.primary.main,
  fontWeight: 700,
}));

function highlightTag(topic: string, query: string) {
  const label = topic.startsWith('#') ? topic : `#${topic}`;
  const needle = query.replace(/^#+/, '').trim().toLowerCase();
  const body = label.slice(1);
  const index = needle ? body.toLowerCase().indexOf(needle) : -1;
  if (index < 0) return [{ text: label, match: false }];
  const parts: Array<{ text: string; match: boolean }> = [{ text: '#', match: false }];
  if (index > 0) parts.push({ text: body.slice(0, index), match: false });
  parts.push({
    text: body.slice(index, index + needle.length),
    match: true,
  });
  const rest = body.slice(index + needle.length);
  if (rest) parts.push({ text: rest, match: false });
  return parts;
}

export function HashtagSuggestions({
  id,
  query,
  suggestions,
  selectedIndex,
  isLoading,
  top,
  left,
  width,
  onSelect,
  onHoverIndex,
  aboveTop,
}: {
  id: string;
  query: string;
  suggestions: HashtagTrend[];
  selectedIndex: number;
  isLoading: boolean;
  top: number;
  left: number;
  width: number;
  onSelect: (topic: string) => void;
  onHoverIndex: (index: number) => void;
  /**
   * The top of the box being typed in. With no room below it (a reply box
   * at the foot of the screen), the list opens just above it instead.
   */
  aboveTop?: number;
}) {
  const selectedRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    selectedRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [selectedIndex, suggestions]);

  const popoverWidth = Math.min(
    width > 0 ? width : 320,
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
  const openAbove =
    aboveTop != null && viewBottom - top < 220 && aboveTop > 240;
  const placement = openAbove
    ? {
        top: 'auto',
        bottom: window.innerHeight - aboveTop + 6,
        maxHeight: Math.min(380, aboveTop - 18),
      }
    : { top };

  return createPortal(
    <Popover
      id={id}
      role="listbox"
      aria-label="Hashtag suggestions"
      sx={{ ...placement, left: clampedLeft, width: popoverWidth }}
    >
      <Header>
        <HeaderIcon>
          <TagIcon sx={{ fontSize: 16 }} />
        </HeaderIcon>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
            Hashtags
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {isLoading && suggestions.length === 0
              ? 'Finding popular tags…'
              : suggestions.length === 1
                ? '1 match'
                : `${suggestions.length} matches`}
          </Typography>
        </Box>
        {isLoading ? <CircularProgress size={14} sx={{ ml: 'auto' }} /> : null}
      </Header>
      <List>
        {isLoading && suggestions.length === 0 ? (
          <Box sx={{ py: 3, textAlign: 'center' }}>
            <CircularProgress size={22} />
          </Box>
        ) : suggestions.length > 0 ? (
          suggestions.map((trend, index) => {
            const selected = index === selectedIndex;
            return (
              <Row
                key={trend.topic}
                ref={selected ? selectedRef : undefined}
                type="button"
                role="option"
                aria-selected={selected}
                $selected={selected}
                onMouseEnter={() => onHoverIndex(index)}
                onMouseDown={(event) => {
                  event.preventDefault();
                  onSelect(trend.topic);
                }}
              >
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>
                    {highlightTag(trend.topic, query).map((part, partIndex) =>
                      part.match ? (
                        <Match key={`${trend.topic}-${partIndex}`}>{part.text}</Match>
                      ) : (
                        <span key={`${trend.topic}-${partIndex}`}>{part.text}</span>
                      )
                    )}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {formatMentionCount(trend.posts)}
                  </Typography>
                </Box>
              </Row>
            );
          })
        ) : (
          <Box sx={{ px: 1.5, py: 2 }}>
            <Typography variant="body2" fontWeight={600}>
              No hashtags match
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Try another spelling, or search this tag anyway.
            </Typography>
          </Box>
        )}
      </List>
    </Popover>,
    document.body
  );
}
