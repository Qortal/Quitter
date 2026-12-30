import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box,
  Button,
  Skeleton,
  Typography,
  useTheme,
} from '@mui/material';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import LanguageRoundedIcon from '@mui/icons-material/LanguageRounded';
import AppsRoundedIcon from '@mui/icons-material/AppsRounded';
import { showError } from 'qapp-core';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';
import { AppPageCard } from './AppPageCard';
import { HubAppRatingRow } from './HubAppRatingRow';
import {
  findQortalAppOrWebsiteLinks,
  parseAppPageLink,
  type QortalAppOrWebsiteLink,
  type QortalPublishedService,
} from '../utils/qortalAppLinks';
import { isEmbeddableVideoLink } from '../utils/quitterCompat';
import { findQTubeChannelLinks } from '../utils/qtubeLinks';
import {
  parseQTubeShareLink,
  type QTubeShareLink,
} from '../utils/qtubeShareLinks';
import { QTubeShareCard } from './qtube/QTubeShareCard';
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
import {
  loadEmbedCard,
  peekEmbedCard,
  type Tqe1EmbedCard,
} from '../utils/tqe1';

const SITE_ACCENT = '#12b886';

function serviceLabel(service: QortalPublishedService) {
  return service === 'WEBSITE' ? 'Website' : 'Q-App';
}

function AppCard({
  link,
  onDismiss,
}: {
  link: QortalAppOrWebsiteLink;
  onDismiss?: (url: string) => void;
}) {
  const theme = useTheme();
  const accent =
    link.service === 'WEBSITE' ? SITE_ACCENT : theme.palette.primary.main;
  const [metadata, setMetadata] = useState<QortalAppMetadata | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (force = false) => {
    setLoading(true);
    try {
      setMetadata(
        await fetchQortalAppMetadata(link.service, link.name, force)
      );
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

          <HubAppRatingRow service={link.service} name={link.name} />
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
      findQTubeChannelLinks(source)
        .filter((link) => !isPlainQortalLink(link.url, plainLinks))
        .map((link) => parseQTubeShareLink(link.url))
        .filter(
          (link): link is Extract<QTubeShareLink, { kind: 'channel' }> =>
            link?.kind === 'channel'
        ),
    [plainLinks, source]
  );
  if (links.length === 0 && channels.length === 0 && shares.length === 0) {
    return null;
  }
  return (
    <>
      {channels.map((link) => (
        <QTubeShareCard
          key={link.url}
          link={link}
          onDismiss={onDismiss ? () => onDismiss(link.url) : undefined}
        />
      ))}
      {shares.map((link) => (
        <RichQAppCard
          key={link.url}
          link={link}
          onDismiss={onDismiss ? () => onDismiss(link.url) : undefined}
        />
      ))}
      {links.map((link) => {
        // The page Hub's library has about an app, website or widget.
        const page = parseAppPageLink(link.url);
        if (page) {
          const dismiss = onDismiss ? () => onDismiss(link.url) : undefined;
          return page.identifier ? (
            <WidgetCard
              key={`page:${link.url}`}
              url={page.openUrl}
              name={page.name}
              identifier={page.identifier}
              onDismiss={dismiss}
            />
          ) : (
            <AppPageCard
              key={`page:${link.url}`}
              link={page}
              onDismiss={dismiss}
            />
          );
        }
        // The Torq Standard guide, which opens over the page.
        if (link.service === 'APP' && isTorqStandardLink(link.url)) {
          return (
            <TorqStandardCard
              key={`standard:${link.url}`}
              onDismiss={onDismiss ? () => onDismiss(link.url) : undefined}
            />
          );
        }
        // Q-Tube's films, series, playlists and people, and Subscreen's titles.
        const qtube =
          link.service === 'APP' ? parseQTubeShareLink(link.url) : null;
        if (qtube) {
          return (
            <QTubeShareCard
              key={`qtube:${link.url}`}
              link={qtube}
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
