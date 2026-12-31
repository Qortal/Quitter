import { Box, CircularProgress } from '@mui/material';
import { keyframes, styled } from '@mui/system';
import { LoaderListStatus } from 'qapp-core';
import { memo, useEffect, type ReactNode } from 'react';
import { HiddenPostRow } from './HiddenPostRow';
import { FeedWindowSlot } from './FeedWindowSlot';
import { useNearInFeedWindow } from '../hooks/useFeedWindowNear';
import { requestFeedBody, type FeedBodyItem } from '../utils/feedBodies';

interface LoaderStateProps {
  status: LoaderListStatus;
  emptyIcon?: string;
  emptyTitle?: string;
  emptyMessage?: string;
  /** Shown under the message when there are no results, e.g. a button. */
  action?: ReactNode;
}

export function LoaderState({
  status,
  emptyIcon = '📭',
  emptyTitle = 'No results',
  emptyMessage = 'Check back later for new content.',
  action,
}: LoaderStateProps) {
  if (status === 'NO_RESULTS') {
    return (
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 8,
          gap: 2,
        }}
      >
        <Box
          sx={{
            width: 80,
            height: 80,
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            bgcolor: (theme) =>
              theme.palette.mode === 'dark'
                ? 'rgba(255, 255, 255, 0.05)'
                : 'rgba(0, 0, 0, 0.03)',
            fontSize: '40px',
          }}
        >
          {emptyIcon}
        </Box>
        <Box
          sx={{
            textAlign: 'center',
            maxWidth: 400,
          }}
        >
          <Box
            sx={{
              fontSize: '20px',
              fontWeight: 600,
              mb: 1,
              color: (theme) => theme.palette.text.primary,
            }}
          >
            {emptyTitle}
          </Box>
          <Box
            sx={{
              fontSize: '15px',
              color: (theme) => theme.palette.text.secondary,
              lineHeight: 1.5,
            }}
          >
            {emptyMessage}
          </Box>
        </Box>
        {action}
      </Box>
    );
  }

  return (
    <Box
      sx={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 4,
      }}
    >
      <CircularProgress />
    </Box>
  );
}

// A generated name, so another 'pulse' elsewhere cannot replace it.
const skeletonPulse = keyframes({
  '0%, 100%': { opacity: 1 },
  '50%': { opacity: 0.7 },
});

const SkeletonPostContainer = styled(Box)(({ theme }) => ({
  display: 'flex',
  padding: theme.spacing(2.5),
  gap: theme.spacing(1.5),
  borderBottom: `1px solid ${theme.palette.divider}`,
  width: '100%',
  minHeight: '140px', // Reduced from 180px for better performance
  // Performance optimizations
  contain: 'layout style paint', // Isolate rendering
  willChange: 'opacity', // Hint browser for animation optimization
  animation: `${skeletonPulse} 2s ease-in-out infinite`, // Slower animation for smoother performance
}));

// Optimized skeleton bar component - uses pure CSS instead of MUI Skeleton for better performance
const SkeletonBar = styled('div')<{ width?: string; height?: number }>(
  ({ theme, width = '100%', height = 16 }) => ({
    width,
    height,
    borderRadius: 4,
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.11)'
        : 'rgba(0, 0, 0, 0.11)',
    // Disable MUI Skeleton's built-in animation to reduce performance overhead
    animation: 'none',
  })
);

const SkeletonCircle = styled('div')<{ size: number }>(({ theme, size }) => ({
  width: size,
  height: size,
  borderRadius: '50%',
  flexShrink: 0,
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.11)'
      : 'rgba(0, 0, 0, 0.11)',
  animation: 'none',
}));

// Memoize to prevent unnecessary re-renders during scrolling
export const LoaderItem = memo(function LoaderItem({
  status,
  item,
}: {
  status?: string;
  /** The row's post, in a feed that fetches a body once its row is near. */
  item?: FeedBodyItem;
}) {
  const waiting = status !== 'ERROR';
  const near = useNearInFeedWindow();
  useEffect(() => {
    if (waiting && near) requestFeedBody(item);
  }, [item, near, waiting]);

  // qapp-core passes ERROR when the body was refused (often a blocked name).
  // A loading skeleton there never resolves.
  if (!waiting) return <HiddenPostRow />;

  return (
    <SkeletonPostContainer>
      {/* Avatar */}
      <SkeletonCircle size={48} />

      {/* Content */}
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 1,
        }}
      >
        {/* Header - Username and timestamp */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <SkeletonBar width="120px" height={20} />
          <SkeletonBar width="80px" height={16} />
        </Box>

        {/* Post content - Fixed 3 lines for consistency */}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
          <SkeletonBar width="100%" height={18} />
          <SkeletonBar width="95%" height={18} />
          <SkeletonBar width="85%" height={18} />
        </Box>

        {/* Action buttons - simplified */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 3, mt: 0.5 }}>
          <SkeletonCircle size={20} />
          <SkeletonCircle size={20} />
          <SkeletonCircle size={20} />
          <SkeletonCircle size={20} />
        </Box>
      </Box>
    </SkeletonPostContainer>
  );
});

/**
 * A feed row whose post is not in yet. In a feed window slot like the cards,
 * it asks for its post's body once it comes near the screen (feedBodies).
 * For a list in `fetchesBodiesWhenNear`, the rows' only way to get a body.
 */
export function renderFeedLoaderItem(status?: string, item?: FeedBodyItem) {
  return (
    <FeedWindowSlot>
      <LoaderItem status={status} item={item} />
    </FeedWindowSlot>
  );
}
