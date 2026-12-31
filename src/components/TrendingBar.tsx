import { styled } from '@mui/system';
import { fadeEdge, pinnedHeaderFill } from '../styles/theme/theme';
import { PHONE_LAYOUT_MEDIA } from '../styles/scrollAway';
import { Typography, CircularProgress, Box, Chip } from '@mui/material';
import TagIcon from '@mui/icons-material/Tag';
import { useHashtagTrends } from '../hooks/useHashtagTrends';
import { HOVER_MEDIA } from '../styles/pressable';

const TrendingBarContainer = styled('div')(({ theme }) => ({
  display: 'none',
  borderBottom: `1px solid ${theme.palette.divider}`,
  padding: theme.spacing(2, 2), // Increased top/bottom padding
  position: 'sticky',
  top: 0,
  zIndex: 9,
  backdropFilter: 'blur(20px)',
  ...pinnedHeaderFill(theme, 'chromeStrong'),
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 1px 0 rgba(255, 255, 255, 0.05), 0 2px 8px rgba(0, 0, 0, 0.3)'
      : '0 1px 0 rgba(0, 0, 0, 0.05), 0 2px 8px rgba(0, 0, 0, 0.08)',
  '@media (max-width: 1300px)': {
    display: 'block',
  },
  '@media (min-width: 1301px)': {
    display: 'none',
  },
  // On a phone it scrolls with the posts. Pinned, it stayed on screen after
  // the Home header above it had slipped away.
  [PHONE_LAYOUT_MEDIA]: {
    position: 'relative',
  },
}));

const TrendingContent = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: '12px',
  overflowX: 'auto',
  overflowY: 'visible', // Allow vertical overflow for hover effects
  scrollbarWidth: 'none',
  paddingTop: '4px', // Extra space for hover animation
  paddingBottom: '4px',
  // Smooth momentum scrolling on mobile
  WebkitOverflowScrolling: 'touch',
  scrollBehavior: 'smooth',
  // Hide scrollbar
  '&::-webkit-scrollbar': {
    display: 'none',
  },
  // Add subtle gradient fade on edges to indicate more content
  position: 'relative',
  '&::after': {
    content: '""',
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: '40px',
    background: fadeEdge(theme),
    pointerEvents: 'none',
    '@media (max-width: 1000px)': {
      width: '20px',
    },
  },
}));

const TrendingLabel = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(0.5),
  flexShrink: 0,
  fontSize: '15px',
  fontWeight: 600,
  color: theme.palette.text.primary,
  '& svg': {
    fontSize: '18px',
    color: theme.palette.primary.main,
  },
}));

const TrendChip = styled(Chip)(({ theme }) => {
  const fill =
    theme.palette.mode === 'dark'
      ? 'rgba(29, 155, 240, 0.15)'
      : 'rgba(29, 155, 240, 0.1)';
  return {
    fontSize: '14px',
    fontWeight: 500,
    cursor: 'pointer',
    transition:
      'background-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease',
    flexShrink: 0, // Prevent chips from shrinking
    backgroundColor: fill,
    color: theme.palette.primary.main,
    border: `1px solid ${theme.palette.primary.main}40`,
    // Beats MUI's grey chip hover, which a tap leaves stuck on touch.
    '&:hover': {
      backgroundColor: fill,
    },
    [HOVER_MEDIA]: {
      '&:hover': {
        backgroundColor:
          theme.palette.mode === 'dark'
            ? 'rgba(29, 155, 240, 0.25)'
            : 'rgba(29, 155, 240, 0.2)',
        transform: 'scale(1.05)', // Scale instead of translateY to avoid clipping
        boxShadow: '0 2px 8px rgba(29, 155, 240, 0.3)',
      },
    },
    '& .MuiChip-label': {
      padding: '6px 12px',
    },
    // Slightly smaller on mobile
    '@media (max-width: 1000px)': {
      fontSize: '13px',
      '& .MuiChip-label': {
        padding: '5px 10px',
      },
    },
  };
});

const LoadingState = styled(Box)({
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  flexShrink: 0,
});

interface TrendingBarProps {
  onTrendClick?: (trend: string) => void;
}

export function TrendingBar({ onTrendClick = () => {} }: TrendingBarProps) {
  const { trends, isLoading } = useHashtagTrends();

  return (
    <TrendingBarContainer>
      <TrendingContent>
        <TrendingLabel>
          <TagIcon />
          Trending
        </TrendingLabel>

        {isLoading ? (
          <LoadingState>
            <CircularProgress size={16} />
            <Typography variant="caption" color="text.secondary">
              Loading...
            </Typography>
          </LoadingState>
        ) : trends.length === 0 ? (
          <Typography variant="caption" color="text.secondary">
            No trending topics yet
          </Typography>
        ) : (
          <>
            {trends.map((trend) => (
              <TrendChip
                key={trend.topic}
                label={`${trend.topic} · ${trend.posts}`}
                size="small"
                onClick={() => onTrendClick(trend.topic)}
              />
            ))}
            {/* Spacer to ensure last chip is visible behind fade gradient */}
            <div style={{ minWidth: '40px', flexShrink: 0 }} />
          </>
        )}
      </TrendingContent>
    </TrendingBarContainer>
  );
}

