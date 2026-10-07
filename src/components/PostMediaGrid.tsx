import { styled } from '@mui/system';

// The post's picture grid. The composer uses it too, so pictures look the
// same before and after publishing.
export const MediaContainer = styled('div')(({ theme }) => ({
  marginTop: theme.spacing(1.5),
  marginBottom: theme.spacing(1),
  borderRadius: theme.spacing(2),
  overflow: 'hidden',
  border: `1px solid ${theme.palette.divider}`,
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 4px 12px rgba(0, 0, 0, 0.3)'
      : '0 4px 12px rgba(0, 0, 0, 0.08)',
  transition: 'transform 0.2s ease',
  maxWidth: '100%',
  width: '100%',
  '&:hover': {
    transform: 'scale(1.01)',
  },
  '@media (pointer: coarse)': {
    transition: 'none',
    '&:hover': {
      transform: 'none',
    },
  },
}));

export const MediaGrid = styled('div')<{ count: number }>(({ count }) => {
  // One picture shows whole, as tall as its own shape makes it, on a phone and
  // in Hub alike. The cell and the picture follow the picture instead of a
  // box: a cell's min-height would crop a wide one, and LazyImage holds the
  // picture's shape while it loads.
  if (count === 1) {
    return {
      display: 'grid',
      gridTemplateColumns: '1fr',
      maxWidth: '100%',
      width: '100%',
      '& > div': { height: 'auto', minHeight: 0 },
      '& > div > img': { height: 'auto' },
    };
  }
  const columns = count <= 4 ? 2 : 3;
  const compact = count > 4;
  return {
    display: 'grid',
    gridTemplateColumns: `repeat(${columns}, 1fr)`,
    gap: '2px',
    maxHeight: compact ? 'none' : count === 3 ? '450px' : '300px',
    minHeight: compact ? '140px' : '200px',
    gridAutoRows: compact ? '140px' : '200px',
    maxWidth: '100%',
    width: '100%',
    '@media (max-width: 1000px)': {
      gridTemplateColumns: 'repeat(2, 1fr)',
      maxHeight: compact
        ? 'none'
        : count === 2
          ? '400px'
          : count === 3
            ? '450px'
            : '300px',
      minHeight: compact ? '140px' : '180px',
      gridAutoRows: compact ? '140px' : '200px',
    },
  };
});

/**
 * A cell may not be taller than its row: with five or more pictures the rows
 * are 140px, and 200px cells drew each row over the bottom of the one above.
 */
export function mediaCellMinHeight(count: number): string {
  return count > 4 ? '140px' : '200px';
}
