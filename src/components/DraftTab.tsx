import { keyframes, styled } from '@mui/system';
import { REV_SPRING } from '../utils/revMotion';

const popIn = keyframes({
  from: { opacity: 0, transform: 'scale(0.6)' },
  to: { opacity: 1, transform: 'none' },
});

/**
 * A small orange "Draft" tab on the corner of a button, the same as the one
 * on your Rev bubble, saying a post or reply you closed is kept to finish.
 * Its button needs `position: relative`.
 */
export const DraftTab = styled('span')(({ theme }) => ({
  position: 'absolute',
  zIndex: 2,
  top: -6,
  right: -9,
  display: 'inline-flex',
  alignItems: 'center',
  height: 14,
  padding: '0 4px',
  borderRadius: 999,
  fontSize: 8,
  fontWeight: 800,
  letterSpacing: '0.06em',
  lineHeight: 1,
  textTransform: 'uppercase',
  // The Revs draft orange, with dark words on it on every theme.
  backgroundColor: '#ff9500',
  color: '#231200',
  border: `1.5px solid ${theme.palette.background.default}`,
  boxShadow: '0 1px 4px rgba(0, 0, 0, 0.35)',
  pointerEvents: 'none',
  animation: `${popIn} 0.3s ${REV_SPRING}`,
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
}));
