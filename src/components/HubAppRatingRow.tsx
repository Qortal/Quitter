import { useEffect, useState } from 'react';
import { Box, Rating, Tooltip, Typography } from '@mui/material';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import { showError, showSuccess, useGlobal } from 'qapp-core';
import {
  fetchHubAppRating,
  rateHubAppOrWebsite,
  rememberOptimisticHubRating,
  viewerHasHubRating,
  viewerOwnsHubRatingPoll,
  type HubAppRating,
} from '../utils/hubAppRating';
import type { QortalPublishedService } from '../utils/qortalAppLinks';
import { showFailure } from '../utils/showFailure';

function formatRatingCount(count: number) {
  if (count <= 0) return 'No ratings yet';
  return `${count} ${count === 1 ? 'rating' : 'ratings'}`;
}

function alreadyRatedLabel(service: QortalPublishedService) {
  return service === 'WEBSITE'
    ? 'You already rated this website'
    : 'You already rated this app';
}

/** Hub's rating of an app or website, which the reader can add theirs to. */
export function HubAppRatingRow({
  service,
  name,
}: {
  service: QortalPublishedService;
  name: string;
}) {
  const { auth } = useGlobal();
  const [rating, setRating] = useState<HubAppRating>({
    average: 0,
    count: 0,
    pollExists: false,
    poll: null,
  });
  const [isRating, setIsRating] = useState(false);
  const [justRated, setJustRated] = useState(false);
  const userName = (auth as { name?: string } | null)?.name;
  const publicKey = (auth as { publicKey?: string | null } | null)?.publicKey;
  const address = (auth as { address?: string } | null)?.address || '';
  const ownerAddress = address || userName || '';
  const alreadyRated =
    justRated ||
    viewerHasHubRating(rating.votes, publicKey, address) ||
    viewerOwnsHubRatingPoll(rating.poll, address);

  useEffect(() => {
    let live = true;
    void fetchHubAppRating(service, name).then((found) => {
      if (live) setRating(found);
    });
    return () => {
      live = false;
    };
  }, [name, service]);

  const handleRate = async (
    _event: React.SyntheticEvent,
    value: number | null
  ) => {
    const nextValue = value || 0;
    if (!nextValue || isRating) return;
    if (!userName) {
      showError('Sign in with a Qortal name to rate.');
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
    rememberOptimisticHubRating(service, name, optimistic);
    let published = false;
    try {
      await rateHubAppOrWebsite({
        service: service,
        name: name,
        rating: nextValue,
        ownerAddress,
        poll: rating.poll,
        pollExists: rating.pollExists,
      });
      published = true;
      setJustRated(true);
      showSuccess('Rating published. Hub will show it after it confirms.');
      const refreshed = await fetchHubAppRating(service, name, true);
      setRating(refreshed.average > 0 ? refreshed : optimistic);
    } catch (error) {
      if (!published) {
        setJustRated(false);
        setRating(previous);
        rememberOptimisticHubRating(service, name, previous);
        showFailure(
          error,
          "Couldn't publish your rating. Try again.",
          'App rating'
        );
      }
    } finally {
      setIsRating(false);
    }
  };

  return (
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
        name={`hub-rating-${service}-${name}`}
        onChange={handleRate}
        precision={1}
        size="small"
        value={rating.average}
      />
      <Typography
        sx={{ color: 'text.secondary', fontSize: 12.5, fontWeight: 650 }}
      >
        {rating.average > 0
          ? `${rating.average.toFixed(1)} · ${formatRatingCount(rating.count)}`
          : formatRatingCount(rating.count)}
      </Typography>
      {alreadyRated ? (
        <Tooltip title={alreadyRatedLabel(service)}>
          <Box
            component="span"
            aria-label={alreadyRatedLabel(service)}
            data-testid="hub-rating-already"
            sx={{
              alignItems: 'center',
              color: 'success.main',
              display: 'inline-flex',
              opacity: 0.8,
            }}
          >
            <CheckRoundedIcon sx={{ fontSize: 15 }} />
          </Box>
        </Tooltip>
      ) : null}
    </Box>
  );
}
