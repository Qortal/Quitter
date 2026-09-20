import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box,
  Button,
  Rating,
  Skeleton,
  Typography,
  useTheme,
} from '@mui/material';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import LanguageRoundedIcon from '@mui/icons-material/LanguageRounded';
import AppsRoundedIcon from '@mui/icons-material/AppsRounded';
import { showError, showSuccess, useGlobal } from 'qapp-core';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';
import {
  fetchHubAppRating,
  rateHubAppOrWebsite,
  rememberOptimisticHubRating,
  type HubAppRating,
} from '../utils/hubAppRating';
import {
  findQortalAppOrWebsiteLinks,
  type QortalAppOrWebsiteLink,
  type QortalPublishedService,
} from '../utils/qortalAppLinks';
import {
  fetchQortalAppMetadata,
  openQortalAppOrWebsite,
  type QortalAppMetadata,
} from '../utils/qortalAppMetadata';

const SITE_ACCENT = '#12b886';

function serviceLabel(service: QortalPublishedService) {
  return service === 'WEBSITE' ? 'Website' : 'Q-App';
}

function formatRatingCount(count: number) {
  if (count <= 0) return 'No ratings yet';
  return `${count} ${count === 1 ? 'rating' : 'ratings'}`;
}

function AppCard({ link }: { link: QortalAppOrWebsiteLink }) {
  const theme = useTheme();
  const { auth } = useGlobal();
  const accent =
    link.service === 'WEBSITE' ? SITE_ACCENT : theme.palette.primary.main;
  const [metadata, setMetadata] = useState<QortalAppMetadata | null>(null);
  const [rating, setRating] = useState<HubAppRating>({
    average: 0,
    count: 0,
    pollExists: false,
    poll: null,
  });
  const [loading, setLoading] = useState(true);
  const [isRating, setIsRating] = useState(false);
  const userName = (auth as { name?: string } | null)?.name;
  const ownerAddress =
    (auth as { address?: string; name?: string } | null)?.address ||
    userName ||
    '';

  const load = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const [nextMetadata, nextRating] = await Promise.all([
        fetchQortalAppMetadata(link.service, link.name, force),
        fetchHubAppRating(link.service, link.name, force),
      ]);
      setMetadata(nextMetadata);
      setRating(nextRating);
    } finally {
      setLoading(false);
    }
  }, [link.name, link.service]);

  useEffect(() => {
    void load();
  }, [load]);

  const open = async (event: React.MouseEvent) => {
    event.stopPropagation();
    try {
      await openQortalAppOrWebsite(link.url);
    } catch (error) {
      console.error('Failed to open Qortal app or website:', error);
      showError('Could not open this link');
    }
  };

  const handleRate = async (_event: React.SyntheticEvent, value: number | null) => {
    const nextValue = value || 0;
    if (!nextValue || isRating) return;
    if (!userName) {
      showError('You must be logged in with a name to rate');
      return;
    }
    setIsRating(true);
    const previous = rating;
    const optimistic: HubAppRating = {
      ...rating,
      average:
        rating.count > 0
          ? (rating.average * rating.count + nextValue) / (rating.count + 1)
          : nextValue,
      count: rating.pollExists ? Math.max(rating.count, 1) : rating.count + 1,
    };
    setRating(optimistic);
    rememberOptimisticHubRating(link.service, link.name, optimistic);
    try {
      await rateHubAppOrWebsite({
        service: link.service,
        name: link.name,
        rating: nextValue,
        ownerAddress,
        poll: rating.poll,
        pollExists: rating.pollExists,
      });
      showSuccess('Rating published. Hub will show it after it confirms.');
      const refreshed = await fetchHubAppRating(link.service, link.name, true);
      setRating(refreshed.average > 0 ? refreshed : optimistic);
    } catch (error) {
      setRating(previous);
      rememberOptimisticHubRating(link.service, link.name, previous);
      showError(
        error instanceof Error ? error.message : 'Could not publish your rating'
      );
    } finally {
      setIsRating(false);
    }
  };

  const title = metadata?.title || link.name;
  const description = metadata?.description || '';

  return (
    <Box
      onClick={(event) => event.stopPropagation()}
      sx={{
        bgcolor: 'background.paper',
        border: '1px solid',
        borderColor: 'divider',
        borderLeft: `3px solid ${accent}`,
        borderRadius: '12px',
        boxShadow:
          theme.palette.mode === 'dark'
            ? '0 6px 15px rgba(0,0,0,0.18)'
            : '0 4px 12px rgba(0,0,0,0.08)',
        mt: 1,
        overflow: 'hidden',
        width: 'min(520px, 100%)',
      }}
    >
      <Box
        sx={{
          alignItems: 'center',
          color: 'text.secondary',
          display: 'flex',
          fontSize: 11,
          fontWeight: 800,
          gap: 0.75,
          letterSpacing: '0.08em',
          px: { xs: 1.25, sm: 1.5 },
          py: 1,
          textTransform: 'uppercase',
        }}
      >
        {link.service === 'WEBSITE' ? (
          <LanguageRoundedIcon sx={{ color: accent, fontSize: 15 }} />
        ) : (
          <AppsRoundedIcon sx={{ color: accent, fontSize: 15 }} />
        )}
        {serviceLabel(link.service)}
      </Box>

      <Box
        sx={{
          alignItems: 'center',
          display: 'flex',
          gap: { xs: 1, sm: 1.5 },
          px: { xs: 1.25, sm: 1.5 },
          pb: 1.5,
        }}
      >
        <QortalAvatar
          name={link.name}
          alt={`${title} avatar`}
          variant="rounded"
          sx={{
            bgcolor: 'action.hover',
            borderRadius: '14px',
            flexShrink: 0,
            fontSize: 22,
            fontWeight: 800,
            height: { xs: 56, sm: 72 },
            width: { xs: 56, sm: 72 },
          }}
        >
          {link.name[0]?.toUpperCase()}
        </QortalAvatar>

        <Box sx={{ flex: 1, minWidth: 0 }}>
          {loading && !metadata ? (
            <>
              <Skeleton width="60%" />
              <Skeleton width="40%" />
              <Skeleton width="90%" />
            </>
          ) : (
            <>
              <Typography
                sx={{
                  fontSize: 16,
                  fontWeight: 750,
                  lineHeight: 1.25,
                  overflowWrap: 'anywhere',
                }}
              >
                {title}
              </Typography>
              <Typography
                noWrap
                sx={{ color: 'text.secondary', fontSize: 13, mt: 0.15 }}
              >
                <QortalDisplayName name={link.name} />
                {metadata?.category ? ` · ${metadata.category}` : ''}
              </Typography>
              {description ? (
                <Typography
                  sx={{
                    color: 'text.secondary',
                    display: '-webkit-box',
                    fontSize: 13,
                    lineHeight: 1.4,
                    mt: 0.75,
                    overflow: 'hidden',
                    WebkitBoxOrient: 'vertical',
                    WebkitLineClamp: 2,
                  }}
                >
                  {description}
                </Typography>
              ) : null}
            </>
          )}

          <Box
            sx={{
              alignItems: 'center',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 1,
              mt: 1,
            }}
          >
            <Rating
              disabled={isRating}
              name={`hub-rating-${link.service}-${link.name}`}
              onChange={handleRate}
              precision={1}
              size="small"
              value={rating.average}
            />
            <Typography sx={{ color: 'text.secondary', fontSize: 12.5, fontWeight: 650 }}>
              {rating.average > 0 ? rating.average.toFixed(1) : '—'}
              {' · '}
              {formatRatingCount(rating.count)}
            </Typography>
          </Box>
        </Box>

        <Button
          onClick={(event) => void open(event)}
          variant="contained"
          sx={{
            alignSelf: 'center',
            borderRadius: '8px',
            flexShrink: 0,
            fontSize: { xs: 12, sm: 13 },
            fontWeight: 700,
            minHeight: 38,
            ml: 'auto',
            px: { xs: 1.25, sm: 1.75 },
            textTransform: 'none',
            whiteSpace: 'nowrap',
          }}
          startIcon={<OpenInNewRoundedIcon sx={{ fontSize: 16 }} />}
        >
          Open {serviceLabel(link.service)}
        </Button>
      </Box>
    </Box>
  );
}

export function QortalAppEmbeds({ source }: { source: string }) {
  const links = useMemo(() => findQortalAppOrWebsiteLinks(source), [source]);
  if (links.length === 0) return null;
  return (
    <>
      {links.map((link) => (
        <AppCard
          key={`${link.service}:${link.name}:${link.url}`}
          link={link}
        />
      ))}
    </>
  );
}
