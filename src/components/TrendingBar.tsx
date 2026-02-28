import { styled } from '@mui/system';
import { Typography, CircularProgress, Box, Chip } from '@mui/material';
import { useEffect, useState } from 'react';
import { useGlobal } from 'qapp-core';
import { ENTITY_POST, ENTITY_ROOT } from '../constants/qdn';
import TagIcon from '@mui/icons-material/Tag';

const TrendingBarContainer = styled('div')(({ theme }) => ({
  display: 'none',
  backgroundColor: theme.palette.background.paper,
  borderBottom: `1px solid ${theme.palette.divider}`,
  padding: theme.spacing(2, 2), // Increased top/bottom padding
  position: 'sticky',
  top: 0,
  zIndex: 9,
  backdropFilter: 'blur(20px)',
  background:
    theme.palette.mode === 'dark'
      ? 'rgba(21, 32, 43, 0.95)'
      : 'rgba(255, 255, 255, 0.95)',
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
    background:
      theme.palette.mode === 'dark'
        ? 'linear-gradient(to left, rgba(21, 32, 43, 0.95), transparent)'
        : 'linear-gradient(to left, rgba(255, 255, 255, 0.95), transparent)',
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

const TrendChip = styled(Chip)(({ theme }) => ({
  fontSize: '14px',
  fontWeight: 500,
  cursor: 'pointer',
  transition: 'all 0.2s ease',
  flexShrink: 0, // Prevent chips from shrinking
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(29, 155, 240, 0.15)'
      : 'rgba(29, 155, 240, 0.1)',
  color: theme.palette.primary.main,
  border: `1px solid ${theme.palette.primary.main}40`,
  '&:hover': {
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(29, 155, 240, 0.25)'
        : 'rgba(29, 155, 240, 0.2)',
    transform: 'scale(1.05)', // Scale instead of translateY to avoid clipping
    boxShadow: '0 2px 8px rgba(29, 155, 240, 0.3)',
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
}));

const LoadingState = styled(Box)({
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  flexShrink: 0,
});

interface Trend {
  topic: string;
  posts: number;
}

interface TrendingBarProps {
  onTrendClick?: (trend: string) => void;
}

export function TrendingBar({ onTrendClick = () => {} }: TrendingBarProps) {
  const { identifierOperations } = useGlobal();
  const [trends, setTrends] = useState<Trend[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;

    const fetchTrendingData = async () => {
      if (!identifierOperations?.buildSearchPrefix) {
        return;
      }

      try {
        setIsLoading(true);

        const prefix = await identifierOperations.buildSearchPrefix(
          ENTITY_POST,
          ENTITY_ROOT
        );
        const res = await fetch(
          `/arbitrary/resources/search?service=DOCUMENT&identifier=${prefix}&description=~%23&prefix=true&includemetadata=true&limit=100&reverse=true&mode=ALL`
        );
        if (!res?.ok) return;
        const response = await res.json();
        if (!isMounted) return;

        if (!response || !Array.isArray(response)) {
          setTrends([]);
          return;
        }

        const topicCounts = new Map<string, number>();

        for (const resource of response) {
          try {
            if (!resource.metadata?.description) continue;

            const description = resource.metadata.description;
            const hashtagRegex = /~#(\w+)~/g;
            let match;

            while ((match = hashtagRegex.exec(description)) !== null) {
              const hashtag = `#${match[1]}`;
              const normalizedTag = hashtag.toLowerCase();
              topicCounts.set(
                normalizedTag,
                (topicCounts.get(normalizedTag) || 0) + 1
              );
            }
          } catch (err) {
            // Continue processing other posts
          }
        }

        if (!isMounted) return;

        const sortedTrends = Array.from(topicCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5) // Show top 5 trends to match desktop view
          .map(([topic, count]) => ({
            topic,
            posts: count,
          }));

        setTrends(sortedTrends);
      } catch (err) {
        console.error('Error fetching trending data:', err);
        if (isMounted) {
          setTrends([]);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    fetchTrendingData();

    const interval = setInterval(
      () => {
        fetchTrendingData();
      },
      15 * 60 * 1000
    );

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [identifierOperations.buildSearchPrefix]);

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
            {trends.map((trend, index) => (
              <TrendChip
                key={index}
                label={trend.topic}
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

