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

/**
 * The tallest one picture gets in a post on a wide screen (Hub on a desktop):
 * a 9:16 phone screen. Photos, memes and phone screenshots show whole; only a
 * longer one (a scrolled screenshot of a thread) is cut, to its middle, the
 * whole of it a tap away in the viewer. The cap follows the shape alone,
 * never the screen. 178cqw, not 177.78: a 9:16 picture's rounding must not
 * cut it.
 */
export const SINGLE_PICTURE_MAX_HEIGHT = '178cqw';

/**
 * On a phone, where you scroll past a picture anyway, only an extreme one is
 * stopped: past 1:3, about one and a half phone screens. Anything shorter
 * shows whole.
 */
export const PHONE_SINGLE_PICTURE_MAX_HEIGHT = '300cqw';

/** Wider than the phone layout: where the 9:16 cap applies. */
export const WIDE_SCREEN_QUERY = '@media (min-width: 1001px)';

export const MediaGrid = styled('div')<{ count: number }>(({ count }) => {
  // One picture shows at its own shape: whole on a phone up to
  // PHONE_SINGLE_PICTURE_MAX_HEIGHT, and on a wide screen up to
  // SINGLE_PICTURE_MAX_HEIGHT. Past it, its middle shows. The cell and the picture follow the picture
  // instead of a box: a cell's min-height would crop a wide one, and LazyImage
  // holds the picture's shape while it loads.
  if (count === 1) {
    return {
      display: 'grid',
      gridTemplateColumns: '1fr',
      maxWidth: '100%',
      width: '100%',
      // cqw in the cap is the grid's width.
      containerType: 'inline-size',
      '& > div': {
        height: 'auto',
        minHeight: 0,
        maxHeight: PHONE_SINGLE_PICTURE_MAX_HEIGHT,
      },
      '& > div > img': {
        height: 'auto',
        maxHeight: PHONE_SINGLE_PICTURE_MAX_HEIGHT,
        objectPosition: 'center',
      },
      [WIDE_SCREEN_QUERY]: {
        '& > div': { maxHeight: SINGLE_PICTURE_MAX_HEIGHT },
        '& > div > img': {
          maxHeight: SINGLE_PICTURE_MAX_HEIGHT,
          objectPosition: 'center',
        },
      },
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
