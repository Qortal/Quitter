import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box,
  Button,
  Rating,
  Skeleton,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import LanguageRoundedIcon from '@mui/icons-material/LanguageRounded';
import AppsRoundedIcon from '@mui/icons-material/AppsRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import { showError, showSuccess, useGlobal } from 'qapp-core';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';
import {
  fetchHubAppRating,
  rateHubAppOrWebsite,
  rememberOptimisticHubRating,
  viewerHasHubRating,
  viewerOwnsHubRatingPoll,
  type HubAppRating,
} from '../utils/hubAppRating';
import {
  findQortalAppOrWebsiteLinks,
  type QortalAppOrWebsiteLink,
  type QortalPublishedService,
} from '../utils/qortalAppLinks';
import { isEmbeddableVideoLink } from '../utils/quitterCompat';
import {
  findQTubeChannelLinks,
  type QTubeChannelLink,
} from '../utils/qtubeLinks';
import {
  fetchQortalAppMetadata,
  openQortalAppOrWebsite,
  type QortalAppMetadata,
} from '../utils/qortalAppMetadata';
import { isPlainQortalLink } from '../utils/plainQortalLinks';
import { EmbedDismissButton } from './EmbedDismissButton';
import { RichQAppCard } from './QAppRichCards';
import { QMintershipCard } from './qmintership/QMintershipCard';
import { parseQMintershipLink } from '../utils/qmintershipLinks';
import { RevShareCard } from './revs/RevShareCard';
import { StandardEmbedCard } from './StandardEmbedCard';
import { WidgetCard } from './WidgetEmbed';
import { inlineAppLink } from '../utils/appMentions';
import { parseRevShareLink } from '../utils/revShareLinks';
import { isTorqStandardLink } from '../utils/torqStandardLink';
import { TorqStandardCard } from './torqStandard/TorqStandardCard';
import {
  parseRichQAppLink,
  type RichQAppLink,
} from '../utils/qappRichLinks';
import { showFailure } from '../utils/showFailure';
import {
  loadEmbedCard,
  peekEmbedCard,
  type Tqe1EmbedCard,
} from '../utils/tqe1';

const SITE_ACCENT = '#12b886';

function serviceLabel(service: QortalPublishedService) {
  return service === 'WEBSITE' ? 'Website' : 'Q-App';
}

function formatRatingCount(count: number) {
  if (count <= 0) return 'No ratings yet';
  return `${count} ${count === 1 ? 'rating' : 'ratings'}`;
}

function alreadyRatedLabel(service: QortalPublishedService) {
  return service === 'WEBSITE'
    ? 'You already rated this website'
    : 'You already rated this app';
}

const CHANNEL_ACCENT = '#e23d3d';

function ChannelCard({
  link,
  onDismiss,
}: {
  link: QTubeChannelLink;
  onDismiss?: (url: string) => void;
}) {
  const theme = useTheme();

  const open = async (event: React.MouseEvent) => {
    event.stopPropagation();
    try {
      await openQortalAppOrWebsite(link.url);
    } catch (error) {
      console.error('Failed to open Q-Tube channel:', error);
      showError("Couldn't open this channel. Try again.");
    }
  };

  return (
    <Box
      data-post-control=""
      data-qtube-channel-embed=""
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onClick={(event) => void open(event)}
      sx={{
        cursor: 'pointer',
        position: 'relative',
        pr: onDismiss ? 4.5 : undefined,
        bgcolor: 'background.paper',
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: '16px',
        boxShadow:
          theme.palette.mode === 'dark'
            ? '0 6px 15px rgba(0,0,0,0.18)'
            : '0 4px 12px rgba(0,0,0,0.08)',
        mt: 1,
        overflow: 'hidden',
        width: 'min(520px, 100%)',
      }}
    >
      {onDismiss ? (
        <EmbedDismissButton onDismiss={() => onDismiss(link.url)} />
      ) : null}
      <Box
        sx={{
          alignItems: 'center',
          display: 'flex',
          gap: 1.5,
          px: { xs: 1.25, sm: 1.5 },
          py: 1.5,
        }}
      >
        <QortalAvatar
          name={link.name}
          alt={`${link.name} avatar`}
          preferOriginal
          sx={{
            bgcolor: 'action.hover',
            boxShadow: `0 0 0 3px ${theme.palette.background.paper}, 0 0 0 5px ${CHANNEL_ACCENT}`,
            flexShrink: 0,
            fontSize: 26,
            fontWeight: 800,
            height: 72,
            width: 72,
          }}
        >
          {link.name[0]?.toUpperCase()}
        </QortalAvatar>

        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography
            sx={{
              color: CHANNEL_ACCENT,
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: '0.08em',
              lineHeight: 1.2,
            }}
          >
            Q-TUBE
          </Typography>
          <Typography
            sx={{
              fontSize: 16,
              fontWeight: 650,
              lineHeight: 1.3,
              mt: 0.35,
              overflowWrap: 'anywhere',
            }}
          >
            Channel of{' '}
            <Box component="span" sx={{ fontWeight: 800 }}>
              <QortalDisplayName name={link.name} />
            </Box>
          </Typography>
        </Box>

        <Button
          onClick={(event) => void open(event)}
          variant="contained"
          sx={{
            bgcolor: CHANNEL_ACCENT,
            borderRadius: '999px',
            flexShrink: 0,
            fontSize: 13,
            fontWeight: 700,
            minHeight: 36,
            px: 1.75,
            textTransform: 'none',
            '&:hover': { bgcolor: '#c62828' },
          }}
        >
          Open
        </Button>
      </Box>
    </Box>
  );
}

function AppCard({
  link,
  onDismiss,
}: {
  link: QortalAppOrWebsiteLink;
  onDismiss?: (url: string) => void;
}) {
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
  const [justRated, setJustRated] = useState(false);
  const userName = (auth as { name?: string } | null)?.name;
  const publicKey = (auth as { publicKey?: string | null } | null)?.publicKey;
  const address = (auth as { address?: string } | null)?.address || '';
  const ownerAddress = address || userName || '';
  const alreadyRated =
    justRated ||
    viewerHasHubRating(rating.votes, publicKey, address) ||
    viewerOwnsHubRatingPoll(rating.poll, address);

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
      showError("Couldn't open this link. Try again.");
    }
  };

  const handleRate = async (_event: React.SyntheticEvent, value: number | null) => {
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
    rememberOptimisticHubRating(link.service, link.name, optimistic);
    let published = false;
    try {
      await rateHubAppOrWebsite({
        service: link.service,
        name: link.name,
        rating: nextValue,
        ownerAddress,
        poll: rating.poll,
        pollExists: rating.pollExists,
      });
      published = true;
      setJustRated(true);
      showSuccess('Rating published. Hub will show it after it confirms.');
      const refreshed = await fetchHubAppRating(link.service, link.name, true);
      setRating(refreshed.average > 0 ? refreshed : optimistic);
    } catch (error) {
      if (!published) {
        setJustRated(false);
        setRating(previous);
        rememberOptimisticHubRating(link.service, link.name, previous);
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

  const title = metadata?.title || link.name;
  const description = metadata?.description || '';

  return (
    <Box
      data-post-control=""
      data-qortal-app-embed=""
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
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
        position: 'relative',
        pr: onDismiss ? 4.5 : undefined,
        width: 'min(520px, 100%)',
      }}
    >
      {onDismiss ? (
        <EmbedDismissButton onDismiss={() => onDismiss(link.url)} />
      ) : null}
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
          alignItems: { xs: 'stretch', sm: 'center' },
          display: 'flex',
          flexDirection: { xs: 'column', sm: 'row' },
          gap: { xs: 1.25, sm: 1.5 },
          px: { xs: 1.25, sm: 1.5 },
          pb: 1.5,
        }}
      >
        <Box sx={{ alignItems: 'center', display: 'flex', gap: { xs: 1, sm: 1.5 }, minWidth: 0 }}>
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
              {rating.average > 0
                ? `${rating.average.toFixed(1)} · ${formatRatingCount(rating.count)}`
                : formatRatingCount(rating.count)}
            </Typography>
            {alreadyRated ? (
              <Tooltip title={alreadyRatedLabel(link.service)}>
                <Box
                  component="span"
                  aria-label={alreadyRatedLabel(link.service)}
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
        </Box>
        </Box>

        <Button
          onClick={(event) => void open(event)}
          variant="contained"
          sx={{
            alignSelf: { xs: 'stretch', sm: 'center' },
            borderRadius: '8px',
            flexShrink: 0,
            fontSize: { xs: 12, sm: 13 },
            fontWeight: 700,
            minHeight: 38,
            ml: { xs: 0, sm: 'auto' },
            px: { xs: 1.25, sm: 1.75 },
            textTransform: 'none',
            whiteSpace: 'nowrap',
            width: { xs: '100%', sm: 'auto' },
          }}
          startIcon={<OpenInNewRoundedIcon sx={{ fontSize: 16 }} />}
        >
          Open {serviceLabel(link.service)}
        </Button>
      </Box>
    </Box>
  );
}

/**
 * A link no card above knows: the plain app card, or the card the app's
 * Torq Standard embed manifest (tqe1) gives the link. The app card shows
 * while the manifest loads, and stays when it has no card for the link.
 */
function AppOrStandardCard({
  link,
  onDismiss,
}: {
  link: QortalAppOrWebsiteLink;
  onDismiss?: (url: string) => void;
}) {
  // Apps and websites both describe their links in a manifest.
  const isApp = link.service === 'APP' || link.service === 'WEBSITE';
  const [found, setFound] = useState<{
    url: string;
    embed: Tqe1EmbedCard | null;
  }>(() => ({
    url: link.url,
    embed: isApp ? (peekEmbedCard(link.url) ?? null) : null,
  }));
  useEffect(() => {
    if (!isApp) return undefined;
    let alive = true;
    void loadEmbedCard(link.url).then((embed) => {
      if (alive) setFound({ url: link.url, embed });
    });
    return () => {
      alive = false;
    };
  }, [isApp, link.url]);
  const embed = found.url === link.url ? found.embed : null;
  return embed ? (
    <StandardEmbedCard
      embed={embed}
      onDismiss={onDismiss ? () => onDismiss(link.url) : undefined}
    />
  ) : (
    <AppCard link={link} onDismiss={onDismiss} />
  );
}

export function QortalAppEmbeds({
  source,
  channelsOnly = false,
  plainLinks,
  onDismiss,
  withQshareShares = false,
}: {
  source: string;
  channelsOnly?: boolean;
  plainLinks?: string[];
  onDismiss?: (url: string) => void;
  /**
   * Show Q-Share share links as cards. Off in the composer, which attaches
   * their files instead, and on posts whose files are already attached.
   */
  withQshareShares?: boolean;
}) {
  const links = useMemo(
    () =>
      (channelsOnly ? [] : findQortalAppOrWebsiteLinks(source)).filter(
        (link) =>
          !isPlainQortalLink(link.url, plainLinks) &&
          !isEmbeddableVideoLink(link.url)
      ),
    [channelsOnly, plainLinks, source]
  );
  const shares = useMemo(
    () =>
      channelsOnly || !withQshareShares
        ? []
        : findQshareShareLinks(source).filter(
            (link) => !isPlainQortalLink(link.url, plainLinks)
          ),
    [channelsOnly, plainLinks, source, withQshareShares]
  );
  const channels = useMemo(
    () =>
      findQTubeChannelLinks(source).filter(
        (link) => !isPlainQortalLink(link.url, plainLinks)
      ),
    [plainLinks, source]
  );
  if (links.length === 0 && channels.length === 0 && shares.length === 0) {
    return null;
  }
  return (
    <>
      {channels.map((link) => (
        <ChannelCard key={link.url} link={link} onDismiss={onDismiss} />
      ))}
      {shares.map((link) => (
        <RichQAppCard
          key={link.url}
          link={link}
          onDismiss={onDismiss ? () => onDismiss(link.url) : undefined}
        />
      ))}
      {links.map((link) => {
        // The Torq Standard guide, which opens over the page.
        if (link.service === 'APP' && isTorqStandardLink(link.url)) {
          return (
            <TorqStandardCard
              key={`standard:${link.url}`}
              onDismiss={onDismiss ? () => onDismiss(link.url) : undefined}
            />
          );
        }
        // A shared Rev plays here, whatever the Revs setting.
        const rev = link.service === 'APP' ? parseRevShareLink(link.url) : null;
        if (rev) {
          return (
            <RevShareCard
              key={`rev:${link.url}`}
              link={rev}
              onDismiss={onDismiss ? () => onDismiss(link.url) : undefined}
            />
          );
        }
        // A Home widget: an APP under its own identifier, tagged go-widget.
        const widget = link.service === 'APP' ? inlineAppLink(link.url) : null;
        if (widget?.service === 'WIDGET' && widget.identifier) {
          return (
            <WidgetCard
              key={`widget:${link.url}`}
              url={widget.url}
              name={widget.name}
              identifier={widget.identifier}
              onDismiss={onDismiss}
            />
          );
        }
        // Q-Mintership: nominations, decisions and its Explorer.
        const mintership =
          link.service === 'APP' ? parseQMintershipLink(link.url) : null;
        if (mintership) {
          return (
            <QMintershipCard
              key={`qmp:${link.url}`}
              link={mintership}
              onDismiss={onDismiss ? () => onDismiss(link.url) : undefined}
            />
          );
        }
        // Deep links into apps Torq knows get that app's own card.
        const rich =
          link.service === 'APP' ? parseRichQAppLink(link.url) : null;
        return rich ? (
          <RichQAppCard
            key={`rich:${link.url}`}
            link={rich}
            onDismiss={onDismiss ? () => onDismiss(link.url) : undefined}
          />
        ) : (
          // Any other app may describe its links in a manifest.
          <AppOrStandardCard
            key={`${link.service}:${link.name}:${link.url}`}
            link={link}
            onDismiss={onDismiss}
          />
        );
      })}
    </>
  );
}

export function findQshareShareLinks(
  text: string
): Array<Extract<RichQAppLink, { kind: 'qshare-share' }>> {
  const found: Array<Extract<RichQAppLink, { kind: 'qshare-share' }>> = [];
  const seen = new Set<string>();
  const matches =
    text.match(/qortal:\/\/APP\/Q-?Share\/share\/[^\s<>"']+/gi) || [];
  for (const raw of matches) {
    const link = parseRichQAppLink(raw);
    if (link?.kind !== 'qshare-share') continue;
    const key = `${link.name}:${link.identifier}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    found.push(link);
  }
  return found;
}
