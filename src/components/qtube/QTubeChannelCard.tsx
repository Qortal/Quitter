import { useRef, useState } from 'react';
import { Box, Button, Skeleton, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import PersonAddAlt1RoundedIcon from '@mui/icons-material/PersonAddAlt1Rounded';
import { useAtomValue } from 'jotai';
import { EmbedDescription, MediaEmbedCard } from '../MediaEmbedCard';
import { QortalAvatar } from '../QortalAvatar';
import { QortalDisplayName } from '../QortalDisplayName';
import { useIsFollowingFromList } from '../../hooks/useFollows';
import { followActionsAtom } from '../../state/global/follows';
import { openQortalAppOrWebsite } from '../../utils/qortalAppMetadata';
import { qtubeAppOf } from '../../utils/qtubeApps';
import { buildQTubeAppLink } from '../../utils/qtubeLinks';
import { formatQort, formatVideoDuration } from '../../utils/qtubeStats';
import type { QTubeShareLink } from '../../utils/qtubeShareLinks';
import {
  loadChannelInfo,
  loadChannelPlaylists,
  loadChannelSuperLikes,
  loadChannelVideos,
  loadQTubePlaylist,
  loadQTubeVideoDoc,
  playlistCount,
  type ChannelInfo,
  type ChannelItems,
  type QTubePlaylistDoc,
  type QTubeVideoDoc,
} from '../../utils/qtubeShareData';
import { showFailure } from '../../utils/showFailure';
import { QTUBE_RED, SUPER_LIKE_GOLD } from './QTubeReactions';
import {
  FooterRow,
  MissingNote,
  OpenAppButton,
  VideoTile,
  VideoTileSkeleton,
  appBrand,
  useLoaded,
  useLoadedValue,
  useNearScreen,
} from './QTubeCardParts';

type ChannelLink = Extract<QTubeShareLink, { kind: 'channel' }>;

function openLink(url: string) {
  void openQortalAppOrWebsite(url).catch((error: unknown) => {
    showFailure(
      error,
      `Couldn't open ${qtubeAppOf(url)}. Try again.`,
      'Open app'
    );
  });
}

function NewestVideo({
  item,
  app,
  active,
}: {
  item: ChannelItems['newest'][number];
  /** Where it opens: the app of the channel's link. */
  app: ChannelLink['app'];
  active: boolean;
}) {
  const doc = useLoaded<QTubeVideoDoc>(
    `${item.name}\u0000${item.identifier}`,
    active,
    () => loadQTubeVideoDoc(item.name, item.identifier)
  );
  if (!doc) return <VideoTileSkeleton />;
  if (doc.status !== 'ok') return null;
  return (
    <VideoTile
      title={doc.data.title}
      poster={doc.data.poster}
      badge={formatVideoDuration(doc.data.duration) || undefined}
      onOpen={() =>
        openLink(
          buildQTubeAppLink(
            {
              name: item.name,
              identifier: item.identifier,
              service: 'DOCUMENT',
            },
            app
          )
        )
      }
    />
  );
}

function NewestPlaylist({
  item,
  app,
  active,
}: {
  item: ChannelItems['newest'][number];
  app: ChannelLink['app'];
  active: boolean;
}) {
  const playlist = useLoaded<QTubePlaylistDoc>(
    `${item.name}\u0000${item.identifier}`,
    active,
    () => loadQTubePlaylist(item.name, item.identifier)
  );
  if (!playlist) return <VideoTileSkeleton />;
  if (playlist.status !== 'ok') return null;
  return (
    <VideoTile
      title={playlist.data.title}
      poster={playlist.data.image}
      badge={playlistCount(playlist.data) || undefined}
      onOpen={() =>
        openLink(
          `qortal://APP/${app}/playlist/${encodeURIComponent(item.name)}/${encodeURIComponent(item.identifier)}`
        )
      }
    />
  );
}

/** One of the channel's numbers: the figure over what it counts. */
function Stat({
  value,
  label,
  accent,
}: {
  value: string | null;
  label: string;
  accent?: string;
}) {
  return (
    <Box
      data-testid="qtube-channel-stat"
      sx={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}
    >
      {value === null ? (
        <Skeleton height={22} width={36} />
      ) : (
        <Typography
          component="span"
          sx={{
            color: accent || 'text.primary',
            fontSize: 16,
            fontWeight: 800,
            lineHeight: 1.25,
          }}
        >
          {value}
        </Typography>
      )}
      <Typography
        component="span"
        sx={{ color: 'text.secondary', fontSize: 12, whiteSpace: 'nowrap' }}
      >
        {label}
      </Typography>
    </Box>
  );
}

function FollowButton({ name }: { name: string }) {
  const actions = useAtomValue(followActionsAtom);
  const following = useIsFollowingFromList(name);
  const [busy, setBusy] = useState(false);
  if (!actions || actions.viewer.toLowerCase() === name.toLowerCase()) {
    return null;
  }
  const toggle = async (event: React.MouseEvent) => {
    event.stopPropagation();
    if (busy) return;
    setBusy(true);
    try {
      await (following ? actions.unfollow(name) : actions.follow(name));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button
      data-testid="qtube-channel-follow"
      onClick={(event) => void toggle(event)}
      disabled={busy}
      variant={following ? 'outlined' : 'text'}
      startIcon={
        following ? (
          <CheckRoundedIcon sx={{ fontSize: '17px !important' }} />
        ) : (
          <PersonAddAlt1RoundedIcon sx={{ fontSize: '17px !important' }} />
        )
      }
      aria-label={
        following ? `Unfollow ${name} in Torq` : `Follow ${name} in Torq`
      }
      sx={{
        borderRadius: '10px',
        flexShrink: 0,
        fontSize: 13,
        fontWeight: 700,
        minHeight: 36,
        px: 1.5,
        textTransform: 'none',
        whiteSpace: 'nowrap',
      }}
    >
      {following ? 'Following' : 'Follow'}
    </Button>
  );
}

/**
 * A Q-Tube channel: its picture and name, since when it is on Qortal, its
 * description, its videos, playlists and SuperLikes, its three newest videos
 * (or playlists), and buttons to follow it here and open it on Q-Tube.
 */
export function QTubeChannelCard({
  link,
  onDismiss,
  preview = false,
}: {
  link: ChannelLink;
  onDismiss?: () => void;
  preview?: boolean;
}) {
  const theme = useTheme();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const near = useNearScreen(rootRef);
  const name = link.name;
  const key = name.toLowerCase();
  const info = useLoaded<ChannelInfo>(`info\u0000${key}`, near, () =>
    loadChannelInfo(name)
  );
  const gone = info?.status === 'missing';
  const videos = useLoadedValue(`videos\u0000${key}`, near && !gone, () =>
    loadChannelVideos(name)
  );
  const playlists = useLoadedValue(`playlists\u0000${key}`, near && !gone, () =>
    loadChannelPlaylists(name)
  );
  // The SuperLikes take a payment check each: asked for last.
  const superLikes = useLoadedValue(
    `superlikes\u0000${key}`,
    near && !gone && videos !== null && playlists !== null,
    () => loadChannelSuperLikes(name)
  );
  const brand = appBrand(link.app);
  const data = info?.status === 'ok' ? info.data : null;
  const since = data?.registered
    ? new Date(data.registered).getFullYear()
    : undefined;
  const showPlaylists = link.tab === 'playlists';
  const newest = showPlaylists ? playlists : videos;

  return (
    <Box ref={rootRef} sx={{ width: '100%' }} data-qtube-channel-embed="">
      <MediaEmbedCard
        testId="qtube-channel-card"
        brand={brand.brand}
        brandIcon={brand.icon}
        accent={brand.accent}
        kicker="Channel"
        onDismiss={onDismiss}
        footer={
          <FooterRow>
            {gone || preview ? null : <FollowButton name={name} />}
            <OpenAppButton
              url={link.url}
              app={link.app}
              label="Open channel on"
              disabled={preview}
            />
          </FooterRow>
        }
      >
        <Box sx={{ alignItems: 'center', display: 'flex', gap: 1.75 }}>
          <QortalAvatar
            name={name}
            alt={`${name} avatar`}
            preferOriginal
            sx={{
              bgcolor: 'action.hover',
              boxShadow: `0 0 0 3px ${theme.palette.background.paper}, 0 0 0 5px ${QTUBE_RED}`,
              flexShrink: 0,
              fontSize: 28,
              fontWeight: 800,
              height: 76,
              ml: 0.5,
              width: 76,
              '@container (max-width: 420px)': {
                fontSize: 24,
                height: 64,
                width: 64,
              },
            }}
          >
            {name[0]?.toUpperCase()}
          </QortalAvatar>
          <Box sx={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <Typography
              sx={{
                fontSize: 19,
                fontWeight: 800,
                lineHeight: 1.25,
                overflowWrap: 'anywhere',
              }}
            >
              <QortalDisplayName name={data?.name || name} />
            </Typography>
            {since ? (
              <Typography sx={{ color: 'text.secondary', fontSize: 13 }}>
                {`On Qortal since ${since}`}
              </Typography>
            ) : !info ? (
              <Skeleton height={18} width={130} />
            ) : null}
          </Box>
        </Box>
        {gone ? (
          <Box sx={{ mt: 1 }}>
            <MissingNote>
              This channel’s name isn’t registered on Qortal.
            </MissingNote>
          </Box>
        ) : (
          <>
            {data?.description ? (
              <EmbedDescription
                description={data.description}
                linkDescription={false}
                expandable
              />
            ) : null}
            <Box
              sx={{
                columnGap: 3,
                display: 'flex',
                flexWrap: 'wrap',
                mt: 1.25,
                rowGap: 1,
              }}
            >
              <Stat
                value={videos ? videos.count.toLocaleString() : null}
                label={videos?.count === 1 ? 'video' : 'videos'}
              />
              {playlists === null || playlists.count > 0 ? (
                <Stat
                  value={playlists ? playlists.count.toLocaleString() : null}
                  label={playlists?.count === 1 ? 'playlist' : 'playlists'}
                />
              ) : null}
              {superLikes === null ? (
                videos !== null && playlists !== null ? (
                  <Stat value={null} label="SuperLikes" />
                ) : null
              ) : superLikes.count > 0 ? (
                <Stat
                  value={superLikes.count.toLocaleString()}
                  label={`${superLikes.count === 1 ? 'SuperLike' : 'SuperLikes'} · ${formatQort(superLikes.qort)} QORT`}
                  accent={SUPER_LIKE_GOLD}
                />
              ) : null}
            </Box>
            {newest === null || newest.newest.length > 0 ? (
              <Box sx={{ mt: 1.5 }}>
                <Typography
                  sx={{
                    color: 'text.secondary',
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: '0.04em',
                    mb: 0.75,
                    textTransform: 'uppercase',
                  }}
                >
                  {showPlaylists ? 'Newest playlists' : 'Newest videos'}
                </Typography>
                <Box
                  sx={{
                    display: 'grid',
                    gap: 1,
                    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  }}
                >
                  {newest === null
                    ? [0, 1, 2].map((index) => (
                        <VideoTileSkeleton key={index} />
                      ))
                    : newest.newest.map((item) =>
                        showPlaylists ? (
                          <NewestPlaylist
                            key={item.identifier}
                            item={item}
                            app={link.app}
                            active={near}
                          />
                        ) : (
                          <NewestVideo
                            key={item.identifier}
                            item={item}
                            app={link.app}
                            active={near}
                          />
                        )
                      )}
                </Box>
              </Box>
            ) : null}
          </>
        )}
      </MediaEmbedCard>
    </Box>
  );
}
