import { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Button, Skeleton, Typography } from '@mui/material';
import StarRoundedIcon from '@mui/icons-material/StarRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import { showError, showSuccess, useGlobal, usePublish } from 'qapp-core';
import { InlinePostVideo } from './InlinePostVideo';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';
import { SubscreenAvatar } from './SubscreenAvatar';
import { MediaEmbedCard, MediaEmbedText } from './MediaEmbedCard';
import {
  Tqc1CommentsButton,
  type Tqc1CommentsTarget,
} from './tqc1/Tqc1CommentsButton';
import { tqc1Subjects } from '../utils/tqc1';
import { openQortalAppOrWebsite } from '../utils/qortalAppMetadata';
import {
  fetchSubscreenTitle,
  formatSubscreenRuntime,
  parseSubscreenLink,
  subscreenKindLabel,
  type SubscreenTitleDetails,
} from '../utils/subscreenLinks';
import {
  loadSubscreenRating,
  publishSubscreenRating,
  type SubscreenRatingSummary,
} from '../utils/subscreenRating';
import type {
  BackgroundVideoEncryption,
  BackgroundVideoPost,
} from '../utils/backgroundVideos';
import { showFailure } from '../utils/showFailure';

const ACCENT = '#C048FF';
const GOLD = '#E4B83F';

export interface SubscreenPlayback {
  resource?: { name: string; service: string; identifier: string };
  poster?: string;
  filename?: string;
  title?: string;
  description?: string;
  duration?: number;
  category?: number;
  subcategory?: number;
  encryption?: BackgroundVideoEncryption;
  post?: BackgroundVideoPost;
}

function scoreUnderPointer(row: HTMLElement, clientX: number): number | null {
  const buttons = [...row.querySelectorAll<HTMLElement>('[data-score]')];
  if (!buttons.length) return null;
  if (!buttons.some((button) => button.getBoundingClientRect().width > 0)) {
    return null;
  }
  for (const button of buttons) {
    const rect = button.getBoundingClientRect();
    if (clientX >= rect.left && clientX <= rect.right) {
      const score = Number(button.dataset.score);
      return score >= 1 && score <= 10 ? score : null;
    }
  }
  const first = buttons[0].getBoundingClientRect();
  const last = buttons[buttons.length - 1].getBoundingClientRect();
  if (clientX < first.left) return 1;
  if (clientX > last.right) return 10;
  return null;
}

function RatingButtons({
  value,
  disabled,
  onRate,
}: {
  value?: number;
  disabled?: boolean;
  onRate: (score: number) => void;
}) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const dragging = useRef(false);
  const committedByDrag = useRef(false);
  const previewRef = useRef<number | null>(null);
  const onRateRef = useRef(onRate);
  const [preview, setPreview] = useState<number | null>(null);
  const shown = preview ?? value;
  onRateRef.current = onRate;

  const remember = (score: number | null) => {
    previewRef.current = score;
    setPreview(score);
  };

  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const move = (event: PointerEvent) => {
      if (!dragging.current || disabled) return;
      const score = scoreUnderPointer(row, event.clientX);
      if (score) remember(score);
    };
    const finish = (event: PointerEvent) => {
      if (!dragging.current) return;
      dragging.current = false;
      const score = scoreUnderPointer(row, event.clientX) ?? previewRef.current;
      remember(null);
      if (!score || disabled) return;
      committedByDrag.current = true;
      onRateRef.current(score);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
    };
  }, [disabled]);

  const label = preview
    ? `${preview} / 10`
    : value
      ? `You rated ${value}`
      : 'Rate it';

  return (
    <Box sx={{ alignItems: 'center', display: 'flex', gap: 1, minWidth: 0 }}>
      <Box
        ref={rowRef}
        data-testid="subscreen-rating"
        onPointerLeave={() => {
          if (!dragging.current) remember(null);
        }}
        sx={{
          display: 'flex',
          touchAction: 'none',
          userSelect: 'none',
        }}
      >
        {Array.from({ length: 10 }, (_, index) => index + 1).map((score) => {
          const filled = Boolean(shown && score <= shown);
          return (
            <Box
              component="button"
              type="button"
              key={score}
              data-score={score}
              disabled={disabled}
              aria-label={`Rate ${score} out of 10`}
              aria-pressed={filled}
              onPointerEnter={() => {
                if (!disabled) remember(score);
              }}
              onPointerDown={(event: React.PointerEvent) => {
                if (disabled) return;
                event.stopPropagation();
                dragging.current = true;
                remember(score);
              }}
              onClick={(event: React.MouseEvent) => {
                event.stopPropagation();
                if (committedByDrag.current) {
                  committedByDrag.current = false;
                  return;
                }
                onRate(score);
              }}
              sx={{
                alignItems: 'center',
                background: 'none',
                border: 0,
                cursor: disabled ? 'default' : 'pointer',
                display: 'flex',
                height: 24,
                justifyContent: 'center',
                p: 0,
                width: 18,
                '&::after': {
                  content: '""',
                  width: 10,
                  height: 10,
                  borderRadius: '50%',
                  boxSizing: 'border-box',
                  border: filled ? 0 : '1.5px solid',
                  borderColor: 'text.disabled',
                  backgroundColor: filled ? GOLD : 'transparent',
                  boxShadow: filled ? `0 0 0 3px ${GOLD}26` : 'none',
                  transition:
                    'transform 120ms ease, background-color 120ms ease',
                },
                '&:hover::after': { transform: 'scale(1.25)' },
                '&:focus-visible': {
                  outline: '2px solid',
                  outlineColor: 'primary.main',
                  borderRadius: '6px',
                },
              }}
            />
          );
        })}
      </Box>
      <Typography
        component="span"
        sx={{
          color: preview ? GOLD : 'text.secondary',
          fontSize: 12,
          fontWeight: 650,
          minWidth: 64,
          whiteSpace: 'nowrap',
        }}
      >
        {label}
      </Typography>
    </Box>
  );
}

export function SubscreenEmbed({
  url,
  playback,
  onDismiss,
}: {
  url: string;
  playback?: SubscreenPlayback;
  onDismiss?: () => void;
}) {
  const titleRef = parseSubscreenLink(url);
  const service = titleRef?.service || '';
  const name = titleRef?.name || '';
  const identifier = titleRef?.identifier || '';
  const { auth, lists } = useGlobal();
  const { publishMultipleResources } = usePublish();
  const username = (auth as { name?: string } | null)?.name || '';
  const [details, setDetails] = useState<SubscreenTitleDetails | null>(null);
  const [rating, setRating] = useState<SubscreenRatingSummary>({
    average: 0,
    count: 0,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!service || !name || !identifier) return;
    const ref = { service, name, identifier };
    setLoading(true);
    try {
      const [nextDetails, nextRating] = await Promise.all([
        fetchSubscreenTitle(ref),
        loadSubscreenRating(lists, ref, username),
      ]);
      setDetails(nextDetails);
      setRating(nextRating);
    } finally {
      setLoading(false);
    }
  }, [identifier, lists, name, service, username]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!titleRef) return null;

  const title = details?.title || playback?.title || 'Subscreen';
  const description = details?.description || playback?.description || '';
  const poster = playback?.poster || details?.poster;
  const duration = details?.duration || playback?.duration;
  const category = details?.category || playback?.category;
  const subcategory = details?.subcategory ?? playback?.subcategory;
  const kind = subscreenKindLabel(category, subcategory);
  const runtime = formatSubscreenRuntime(duration);
  const episodes = details?.episodeCount
    ? `${details.episodeCount} ${details.episodeCount === 1 ? 'episode' : 'episodes'}`
    : '';
  const resource = playback?.resource || details?.video;
  // Its comment thread: the resource that holds the title's details.
  const source = details?.source;
  const commentsTarget: Tqc1CommentsTarget | null =
    source && name
      ? {
          subject: tqc1Subjects.qdn(source.service, name, source.identifier),
          subjectPublisher: name,
          title,
        }
      : null;
  const filename = playback?.filename || details?.video?.filename;

  const rate = async (score: number) => {
    if (saving) return;
    if (!username) {
      showError('Sign in with a Qortal name to rate titles.');
      return;
    }
    const previous = rating;
    const nextCount = previous.userScore ? previous.count : previous.count + 1;
    const nextAverage = previous.count
      ? (previous.average * previous.count -
          (previous.userScore || 0) +
          score) /
        nextCount
      : score;
    setRating({ average: nextAverage, count: nextCount, userScore: score });
    setSaving(true);
    try {
      const ref = { service, name, identifier };
      await publishSubscreenRating(
        publishMultipleResources,
        username,
        ref,
        score
      );
      showSuccess('Rating saved');
      const saved = await loadSubscreenRating(lists, ref, username, {
        fresh: true,
      });
      setRating((current) =>
        current.userScore && saved.userScore === undefined ? current : saved
      );
    } catch (error) {
      setRating(previous);
      showFailure(
        error,
        "Couldn't save your rating. Try again.",
        'Subscreen rating'
      );
    } finally {
      setSaving(false);
    }
  };

  const openSubscreen = (event: React.MouseEvent) => {
    event.stopPropagation();
    void openQortalAppOrWebsite(url).catch((error: unknown) => {
      showFailure(error, "Couldn't open Subscreen. Try again.", 'Open app');
    });
  };

  const media = resource ? (
    <InlinePostVideo
      hideCaption
      size="embed"
      title={title}
      poster={poster}
      filename={filename}
      resource={resource}
      encryption={playback?.encryption}
      post={playback?.post}
      badge={runtime || undefined}
    />
  ) : (
    <Box sx={{ aspectRatio: '16 / 9', position: 'relative', width: '100%' }}>
      {loading ? (
        <Skeleton
          variant="rectangular"
          sx={{ bgcolor: 'grey.900', height: '100%', width: '100%' }}
        />
      ) : poster ? (
        <Box
          alt=""
          component="img"
          src={poster}
          sx={{
            display: 'block',
            height: '100%',
            objectFit: 'cover',
            width: '100%',
          }}
        />
      ) : null}
    </Box>
  );

  return (
    <MediaEmbedCard
      testId="subscreen-embed"
      brand="Subscreen"
      brandIcon={<SubscreenAvatar size={22} />}
      accent={ACCENT}
      kicker={kind || undefined}
      onDismiss={onDismiss}
      media={media}
      footer={
        <>
          <Box
            sx={{
              display: 'flex',
              flex: '1 1 220px',
              flexDirection: 'column',
              gap: 0.25,
              minWidth: 0,
            }}
          >
            <Box sx={{ alignItems: 'center', display: 'flex', gap: 0.5 }}>
              <StarRoundedIcon
                sx={{
                  color: rating.count ? GOLD : 'text.disabled',
                  fontSize: 18,
                }}
              />
              {rating.count ? (
                <>
                  <Typography
                    component="span"
                    sx={{ fontSize: 14, fontWeight: 800, lineHeight: 1 }}
                  >
                    {rating.average.toFixed(1)}
                  </Typography>
                  <Typography
                    component="span"
                    sx={{ color: 'text.secondary', fontSize: 12.5 }}
                  >
                    {`/ 10 · ${rating.count} ${rating.count === 1 ? 'vote' : 'votes'}`}
                  </Typography>
                </>
              ) : (
                <Typography
                  component="span"
                  sx={{ color: 'text.secondary', fontSize: 12.5 }}
                >
                  No ratings yet
                </Typography>
              )}
            </Box>
            <RatingButtons
              disabled={saving}
              value={rating.userScore}
              onRate={(score) => void rate(score)}
            />
          </Box>
          {commentsTarget ? (
            <Tqc1CommentsButton target={commentsTarget} accent={ACCENT} />
          ) : null}
          <Button
            aria-label="Watch in Subscreen"
            onClick={openSubscreen}
            variant="contained"
            endIcon={
              <OpenInNewRoundedIcon sx={{ fontSize: '16px !important' }} />
            }
            sx={{
              borderRadius: '10px',
              flexShrink: 0,
              fontSize: 13,
              fontWeight: 700,
              minHeight: 36,
              ml: 'auto',
              px: 1.75,
              textTransform: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            Watch in Subscreen
          </Button>
        </>
      }
    >
      {loading && !playback?.title ? (
        <>
          <Skeleton height={26} width="70%" />
          <Skeleton height={18} width="40%" />
          <Skeleton height={18} width="92%" />
        </>
      ) : (
        <MediaEmbedText
          title={title}
          byline={
            <>
              <QortalAvatar
                name={titleRef.name}
                sx={{ width: 18, height: 18, fontSize: 10 }}
              />
              <Box
                component="span"
                sx={{ color: 'text.primary', fontWeight: 600 }}
              >
                <QortalDisplayName name={titleRef.name} />
              </Box>
              {[runtime, episodes].filter(Boolean).map((part) => (
                <Box
                  component="span"
                  key={part}
                  sx={{ '&::before': { content: '"·"', mr: 0.75 } }}
                >
                  {part}
                </Box>
              ))}
            </>
          }
          description={description}
          expandable
        />
      )}
    </MediaEmbedCard>
  );
}
