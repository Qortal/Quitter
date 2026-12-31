import { Box, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import EmojiEventsRoundedIcon from '@mui/icons-material/EmojiEventsRounded';
import { MediaEmbedCard, MediaEmbedText } from './MediaEmbedCard';
import { QortalDisplayName } from './QortalDisplayName';
import {
  AppIcon,
  Byline,
  LoadingBody,
  OpenButton,
  Unavailable,
  formatDate,
  useLoaded,
} from './qappCardParts';
import {
  loadQBounty,
  type QBountyDetails,
  type QBountyLink,
} from '../utils/qappQBounty';

const QBOUNTY_ACCENT = '#D97706';

const STATUS: Record<
  QBountyDetails['status'],
  { label: string; color: string }
> = {
  open: { label: 'Open', color: '#22c55e' },
  awarded: { label: 'Awarded', color: '#D97706' },
  closed: { label: 'Closed', color: '#64748b' },
};

function deadlineText(deadline: string): string {
  if (!deadline) return 'No deadline';
  const end = new Date(`${deadline}T23:59:59`).getTime();
  const days = Math.ceil((end - Date.now()) / 86_400_000);
  if (days < 0) return `Ended ${formatDate(end)}`;
  if (days <= 1) return 'Ends today';
  return `${days} days left`;
}

export function QBountyCard({
  link,
  onDismiss,
}: {
  link: QBountyLink;
  onDismiss?: () => void;
}) {
  const { loading, value } = useLoaded<QBountyDetails | null>(
    () => loadQBounty(link.bountyId),
    link.bountyId
  );
  const status = value ? STATUS[value.status] : null;
  return (
    <MediaEmbedCard
      testId="qbounty-card"
      brand="QBounty"
      brandIcon={<AppIcon name="QBounty" />}
      accent={QBOUNTY_ACCENT}
      kicker={value?.category || 'Bounty'}
      onDismiss={onDismiss}
      footer={
        <>
          {value ? (
            <Typography
              sx={{ color: 'text.secondary', fontSize: 13, fontWeight: 650 }}
            >
              {value.submissions}{' '}
              {value.submissions === 1 ? 'submission' : 'submissions'}
            </Typography>
          ) : null}
          <OpenButton url={link.url} label="Open bounty" />
        </>
      }
    >
      {loading ? (
        <LoadingBody />
      ) : !value || !status ? (
        <Unavailable text="This bounty could not be found." />
      ) : (
        <>
          <Box
            sx={{
              alignItems: 'center',
              bgcolor: (theme) =>
                alpha(
                  QBOUNTY_ACCENT,
                  theme.palette.mode === 'dark' ? 0.14 : 0.08
                ),
              borderRadius: '12px',
              display: 'flex',
              gap: 1.25,
              mb: 0.75,
              px: 1.5,
              py: 1,
            }}
          >
            <EmojiEventsRoundedIcon
              sx={{ color: QBOUNTY_ACCENT, fontSize: 28 }}
            />
            <Box sx={{ minWidth: 0 }}>
              <Typography
                sx={{
                  fontSize: 20,
                  fontVariantNumeric: 'tabular-nums',
                  fontWeight: 800,
                  lineHeight: 1.15,
                }}
              >
                {value.reward.toLocaleString(undefined, {
                  maximumFractionDigits: 8,
                })}{' '}
                {value.coin}
              </Typography>
              <Typography sx={{ color: 'text.secondary', fontSize: 12.5 }}>
                {value.status === 'awarded' && value.winner ? (
                  <>
                    Won by <QortalDisplayName name={value.winner} />
                  </>
                ) : (
                  deadlineText(value.deadline)
                )}
              </Typography>
            </Box>
            <Box
              component="span"
              sx={{
                bgcolor: alpha(status.color, 0.16),
                border: `1px solid ${alpha(status.color, 0.45)}`,
                borderRadius: '999px',
                fontSize: 11.5,
                fontWeight: 750,
                lineHeight: 1,
                ml: 'auto',
                px: 1,
                py: 0.45,
              }}
            >
              {status.label}
            </Box>
          </Box>
          <MediaEmbedText
            title={value.title}
            byline={
              <Byline
                name={value.owner}
                extra={value.newcomer ? ['Good for newcomers'] : undefined}
              />
            }
            description={value.description}
          />
        </>
      )}
    </MediaEmbedCard>
  );
}
