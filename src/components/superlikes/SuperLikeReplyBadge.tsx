import { Box } from '@mui/material';
import { alpha } from '@mui/material/styles';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import {
  formatSuperLikeQort,
  type SuperLikeMark,
} from '../../utils/superLikes';
import { SUPER_GOLD, superGoldText } from './superLikeStyle';

/** Above a reply that is a SuperLike's message: the emoji and what it sent. */
export function SuperLikeReplyBadge({
  mark,
  recipient,
}: {
  mark: SuperLikeMark;
  /** Who the SuperLike was for. */
  recipient: string;
}) {
  const amount =
    mark.amount != null ? `${formatSuperLikeQort(mark.amount)} QORT` : '';
  return (
    <Box
      data-testid="superlike-reply-badge"
      aria-label={`SuperLike ${mark.emoji}${amount ? `, ${amount}` : ''}${
        recipient ? ` to ${recipient}` : ''
      }`}
      sx={{
        alignItems: 'center',
        alignSelf: 'flex-start',
        bgcolor: (theme) =>
          alpha(SUPER_GOLD, theme.palette.mode === 'dark' ? 0.16 : 0.13),
        border: `1px solid ${alpha(SUPER_GOLD, 0.45)}`,
        borderRadius: 999,
        color: superGoldText,
        display: 'inline-flex',
        fontSize: 13,
        fontWeight: 750,
        gap: 0.625,
        mb: 0.75,
        mt: 0.25,
        px: 1,
        py: 0.25,
        '@keyframes torqSuperLikeBadgeIn': {
          from: { opacity: 0, transform: 'scale(0.85)' },
          to: { opacity: 1, transform: 'none' },
        },
        animation: 'torqSuperLikeBadgeIn 260ms ease-out',
        '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
      }}
    >
      <Box component="span" aria-hidden sx={{ fontSize: 15, lineHeight: 1 }}>
        {mark.emoji}
      </Box>
      <AutoAwesomeRoundedIcon sx={{ fontSize: 14 }} />
      SuperLike
      {amount ? (
        <Box component="span" sx={{ fontVariantNumeric: 'tabular-nums' }}>
          · {mark.pending ? 'sending' : amount}
        </Box>
      ) : null}
    </Box>
  );
}
