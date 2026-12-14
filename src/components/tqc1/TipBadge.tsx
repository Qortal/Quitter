import { Chip, Tooltip } from '@mui/material';
import { alpha } from '@mui/material/styles';
import VolunteerActivismIcon from '@mui/icons-material/VolunteerActivism';
import { TIP_CHIP_ALPHA, formatTipQort, tipTextColor } from './tipStyle';

export type TipBadgeState = 'ok' | 'checking' | 'own';

/**
 * A comment's tip, after its time. ok: the payment checks out. checking:
 * not known yet (never counted, never tinted). own: your own, just sent.
 */
export function TipBadge({
  amount,
  state,
  publisher,
}: {
  amount: number;
  state: TipBadgeState;
  /** Who it was paid to, for the tooltip. */
  publisher?: string | null;
}) {
  const qort = `${formatTipQort(amount)} QORT`;
  const label =
    state === 'checking'
      ? `Tip of ${qort}, checking the payment`
      : state === 'own'
        ? `Your tip of ${qort}`
        : `Tipped ${qort}`;
  const tooltip =
    state === 'checking'
      ? 'Checking the payment…'
      : state === 'own'
        ? `Your tip of ${qort}`
        : publisher
          ? `Tipped ${qort} to ${publisher}`
          : `Tipped ${qort}`;
  return (
    <Tooltip title={tooltip}>
      <Chip
        data-testid="tqc1-tip-badge"
        data-tip-state={state}
        aria-label={label}
        size="small"
        icon={<VolunteerActivismIcon />}
        label={qort}
        variant={state === 'checking' ? 'outlined' : 'filled'}
        sx={(theme) => ({
          alignSelf: 'center',
          flexShrink: 0,
          fontSize: 12,
          fontWeight: 750,
          height: 22,
          '& .MuiChip-icon': { fontSize: 14, ml: '6px', color: 'inherit' },
          '& .MuiChip-label': { px: '7px' },
          ...(state === 'ok'
            ? {
                backgroundColor: alpha(
                  theme.palette.primary.main,
                  TIP_CHIP_ALPHA[theme.palette.mode]
                ),
                color: tipTextColor(theme),
              }
            : state === 'own'
              ? {
                  backgroundColor: theme.palette.primary.main,
                  color: theme.palette.getContrastText(
                    theme.palette.primary.main
                  ),
                }
              : {
                  color: 'text.secondary',
                  borderColor: 'divider',
                }),
        })}
      />
    </Tooltip>
  );
}
