import { useEffect, useState, type ReactNode } from 'react';
import {
  Box,
  Button,
  Chip,
  LinearProgress,
  Skeleton,
  Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined';
import AudiotrackOutlinedIcon from '@mui/icons-material/AudiotrackOutlined';
import MovieOutlinedIcon from '@mui/icons-material/MovieOutlined';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import FolderZipOutlinedIcon from '@mui/icons-material/FolderZipOutlined';
import MailOutlineRoundedIcon from '@mui/icons-material/MailOutlineRounded';
import { showError } from 'qapp-core';
import { MediaEmbedCard, MediaEmbedText } from './MediaEmbedCard';
import { ThemedAudioPlayer } from './ThemedAudioPlayer';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';
import { openQortalAppOrWebsite } from '../utils/qortalAppMetadata';
import { formatFileSize, type PostAttachment } from '../utils/qdnAttachments';
import {
  loadMusicPlaylist,
  loadMusicSong,
  loadQAsset,
  loadQBlogBlog,
  loadQBlogPost,
  loadQBlogUser,
  loadQFund,
  loadQPodcast,
  loadQShareChannel,
  loadQShareShare,
  loadQShopProduct,
  loadQShopStore,
  loadQortalName,
  type AudioRef,
  type MusicPlaylistDetails,
  type MusicSongDetails,
  type QAssetDetails,
  type QBlogBlogDetails,
  type QBlogPostDetails,
  type QFundDetails,
  type QPodcastDetails,
  type QShareDetails,
  type QShopProductDetails,
  type QortalNameDetails,
  type RichQAppLink,
} from '../utils/qappRichLinks';

const APPS = {
  share: { brand: 'Q-Share', accent: '#3B82F6' },
  blog: { brand: 'Q-Blog', accent: '#F97316' },
  mail: { brand: 'Q-Mail', accent: '#10B981' },
  fund: { brand: 'Q-Fund', accent: '#8B5CF6' },
  assets: { brand: 'Q-Assets', accent: '#EAB308' },
  podcasts: { brand: 'Q-Podcasts', accent: '#EC4899' },
  shop: { brand: 'Q-Shop', accent: '#14B8A6' },
  music: { brand: 'Q-Music', accent: '#06B6D4' },
  earbump: { brand: 'Ear-Bump', accent: '#6366F1' },
} as const;

function useLoaded<T>(load: () => Promise<T>, key: string) {
  const [state, setState] = useState<{
    key: string;
    value?: T;
    failed?: boolean;
  }>({ key });
  useEffect(() => {
    let cancelled = false;
    load().then(
      (value) => {
        if (!cancelled) setState({ key, value });
      },
      () => {
        if (!cancelled) setState({ key, failed: true });
      }
    );
    return () => {
      cancelled = true;
    };
    // `key` names everything `load` reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const current = state.key === key ? state : { key };
  return {
    loading: !('value' in current) && !current.failed,
    value: current.value,
  };
}

function formatDate(ms: number): string {
  if (!ms) return '';
  return new Date(ms).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function AppIcon({ name }: { name: string }) {
  return (
    <QortalAvatar
      name={name}
      variant="rounded"
      sx={{ width: 22, height: 22, borderRadius: '6px', fontSize: 11 }}
    />
  );
}

function OpenButton({ url, label }: { url: string; label: string }) {
  return (
    <Button
      variant="contained"
      endIcon={<OpenInNewRoundedIcon sx={{ fontSize: '16px !important' }} />}
      onClick={(event) => {
        event.stopPropagation();
        void openQortalAppOrWebsite(url).catch(() =>
          showError('Could not open the app')
        );
      }}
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
      {label}
    </Button>
  );
}

function Byline({ name, extra }: { name: string; extra?: ReactNode[] }) {
  return (
    <>
      <QortalAvatar name={name} sx={{ width: 18, height: 18, fontSize: 10 }} />
      <Box component="span" sx={{ color: 'text.primary', fontWeight: 600 }}>
        <QortalDisplayName name={name} />
      </Box>
      {(extra || []).filter(Boolean).map((part, index) => (
        <Box
          component="span"
          key={index}
          sx={{ '&::before': { content: '"·"', mr: 0.75 } }}
        >
          {part}
        </Box>
      ))}
    </>
  );
}

function LoadingBody() {
  return (
    <>
      <Skeleton height={26} width="70%" />
      <Skeleton height={18} width="45%" />
      <Skeleton height={18} width="90%" />
    </>
  );
}

function Unavailable({ text }: { text: string }) {
  return (
    <Typography sx={{ color: 'text.secondary', fontSize: 13.5 }}>
      {text}
    </Typography>
  );
}

function fileIcon(file: { filename: string; mimeType: string }) {
  const mime = file.mimeType.toLowerCase();
  const name = file.filename.toLowerCase();
  const sx = { fontSize: 18 };
  if (mime === 'application/pdf' || name.endsWith('.pdf'))
    return <PictureAsPdfOutlinedIcon sx={sx} />;
  if (mime.startsWith('audio/')) return <AudiotrackOutlinedIcon sx={sx} />;
  if (mime.startsWith('video/')) return <MovieOutlinedIcon sx={sx} />;
  if (mime.startsWith('image/')) return <ImageOutlinedIcon sx={sx} />;
  if (/zip|rar|7z|tar|gzip/.test(mime) || /\.(zip|rar|7z|tar|gz)$/.test(name))
    return <FolderZipOutlinedIcon sx={sx} />;
  return <InsertDriveFileOutlinedIcon sx={sx} />;
}

function QShareShareCard({
  link,
  onDismiss,
}: {
  link: Extract<RichQAppLink, { kind: 'qshare-share' }>;
  onDismiss?: () => void;
}) {
  const { loading, value } = useLoaded<QShareDetails | null>(
    () => loadQShareShare(link.name, link.identifier),
    `${link.name}:${link.identifier}`
  );
  const shown = value?.files.slice(0, 3) || [];
  const more = (value?.files.length || 0) - shown.length;
  return (
    <MediaEmbedCard
      testId="qshare-card"
      brand={APPS.share.brand}
      brandIcon={<AppIcon name="Q-Share" />}
      accent={APPS.share.accent}
      kicker={value?.category || undefined}
      onDismiss={onDismiss}
      footer={
        <>
          {value && !value.deleted && value.files.length ? (
            <Typography
              sx={{ color: 'text.secondary', fontSize: 13, fontWeight: 650 }}
            >
              {value.files.length} {value.files.length === 1 ? 'file' : 'files'}
              {value.totalSize ? ` · ${formatFileSize(value.totalSize)}` : ''}
            </Typography>
          ) : null}
          <OpenButton url={link.url} label="Open in Q-Share" />
        </>
      }
    >
      {loading ? (
        <LoadingBody />
      ) : !value || value.deleted ? (
        <Unavailable
          text={
            value?.deleted
              ? 'This share was removed.'
              : 'This share could not be loaded right now.'
          }
        />
      ) : (
        <Box sx={{ display: 'flex', gap: 1.5, minWidth: 0 }}>
          {value.thumbnail ? (
            <Box
              component="img"
              src={value.thumbnail}
              alt=""
              sx={{
                borderRadius: '10px',
                flexShrink: 0,
                height: 72,
                objectFit: 'cover',
                width: 72,
              }}
            />
          ) : null}
          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              gap: 0.5,
              minWidth: 0,
            }}
          >
            <MediaEmbedText
              title={value.title}
              byline={
                <Byline name={link.name} extra={[formatDate(value.date)]} />
              }
              description={value.description}
            />
            {shown.length ? (
              <Box
                sx={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 0.5,
                  mt: 0.75,
                }}
              >
                {shown.map((file, index) => (
                  <Box
                    key={`${file.filename}-${index}`}
                    sx={{
                      alignItems: 'center',
                      bgcolor: 'action.hover',
                      borderRadius: '8px',
                      color: 'text.secondary',
                      display: 'flex',
                      gap: 1,
                      px: 1,
                      py: 0.6,
                    }}
                  >
                    {fileIcon(file)}
                    <Typography
                      noWrap
                      sx={{
                        color: 'text.primary',
                        flex: 1,
                        fontSize: 13,
                        fontWeight: 600,
                        minWidth: 0,
                      }}
                    >
                      {file.filename}
                    </Typography>
                    <Typography sx={{ fontSize: 12, flexShrink: 0 }}>
                      {formatFileSize(file.size)}
                    </Typography>
                  </Box>
                ))}
                {more > 0 ? (
                  <Typography
                    sx={{ color: 'text.secondary', fontSize: 12.5, pl: 0.5 }}
                  >
                    +{more} more {more === 1 ? 'file' : 'files'}
                  </Typography>
                ) : null}
              </Box>
            ) : null}
          </Box>
        </Box>
      )}
    </MediaEmbedCard>
  );
}

function ProfileRow({ name, lines }: { name: string; lines: ReactNode[] }) {
  return (
    <Box sx={{ alignItems: 'center', display: 'flex', gap: 1.5, minWidth: 0 }}>
      <QortalAvatar name={name} sx={{ width: 52, height: 52 }} />
      <Box sx={{ minWidth: 0 }}>
        <Typography noWrap sx={{ fontSize: 17, fontWeight: 750 }}>
          <QortalDisplayName name={name} />
        </Typography>
        {lines.filter(Boolean).map((line, index) => (
          <Typography
            key={index}
            noWrap
            sx={{ color: 'text.secondary', fontSize: 13 }}
          >
            {line}
          </Typography>
        ))}
      </Box>
    </Box>
  );
}

function QShareChannelCard({
  link,
  onDismiss,
}: {
  link: Extract<RichQAppLink, { kind: 'qshare-channel' }>;
  onDismiss?: () => void;
}) {
  const { value } = useLoaded(() => loadQShareChannel(link.name), link.name);
  return (
    <MediaEmbedCard
      testId="qshare-channel-card"
      brand={APPS.share.brand}
      brandIcon={<AppIcon name="Q-Share" />}
      accent={APPS.share.accent}
      kicker="Channel"
      onDismiss={onDismiss}
      footer={<OpenButton url={link.url} label="Open channel" />}
    >
      <ProfileRow
        name={link.name}
        lines={[
          value
            ? `${value.shares} ${value.shares === 1 ? 'share' : 'shares'} on Q-Share`
            : 'Files shared on Q-Share',
        ]}
      />
    </MediaEmbedCard>
  );
}

function MediaFlags({ media }: { media: QBlogPostDetails['media'] }) {
  const flags = [
    media.image && {
      icon: <ImageOutlinedIcon sx={{ fontSize: 16 }} />,
      label: 'Images',
    },
    media.video && {
      icon: <MovieOutlinedIcon sx={{ fontSize: 16 }} />,
      label: 'Video',
    },
    media.audio && {
      icon: <AudiotrackOutlinedIcon sx={{ fontSize: 16 }} />,
      label: 'Audio',
    },
  ].filter(Boolean) as Array<{ icon: ReactNode; label: string }>;
  if (!flags.length) return null;
  return (
    <Box sx={{ color: 'text.secondary', display: 'flex', gap: 1 }}>
      {flags.map((flag) => (
        <Box
          key={flag.label}
          title={flag.label}
          sx={{
            alignItems: 'center',
            display: 'inline-flex',
            gap: 0.4,
            fontSize: 12.5,
          }}
        >
          {flag.icon}
          {flag.label}
        </Box>
      ))}
    </Box>
  );
}

function QBlogPostCard({
  link,
  onDismiss,
}: {
  link: Extract<RichQAppLink, { kind: 'qblog-post' }>;
  onDismiss?: () => void;
}) {
  const { loading, value } = useLoaded<QBlogPostDetails | null>(
    () => loadQBlogPost(link.user, link.blog, link.postId),
    `${link.user}:${link.blog}:${link.postId}`
  );
  return (
    <MediaEmbedCard
      testId="qblog-post-card"
      brand={APPS.blog.brand}
      brandIcon={<AppIcon name="Q-Blog" />}
      accent={APPS.blog.accent}
      kicker={value?.blogTitle || link.blog}
      onDismiss={onDismiss}
      media={
        value?.cover ? (
          <Box
            component="img"
            src={value.cover}
            alt=""
            sx={{
              display: 'block',
              maxHeight: 260,
              objectFit: 'cover',
              width: '100%',
            }}
          />
        ) : undefined
      }
      footer={
        <>
          {value ? <MediaFlags media={value.media} /> : null}
          {value?.category ? (
            <Chip
              label={value.category}
              size="small"
              sx={{ fontWeight: 650 }}
            />
          ) : null}
          <OpenButton url={link.url} label="Read on Q-Blog" />
        </>
      }
    >
      {loading ? (
        <LoadingBody />
      ) : !value ? (
        <Unavailable text="This blog post could not be loaded right now." />
      ) : (
        <MediaEmbedText
          title={value.title}
          byline={<Byline name={link.user} extra={[formatDate(value.date)]} />}
          description={value.description}
          linkDescription
        />
      )}
    </MediaEmbedCard>
  );
}

function QBlogBlogCard({
  link,
  onDismiss,
}: {
  link: Extract<RichQAppLink, { kind: 'qblog-blog' }>;
  onDismiss?: () => void;
}) {
  const { loading, value } = useLoaded<QBlogBlogDetails | null>(
    () => loadQBlogBlog(link.user, link.blog),
    `${link.user}:${link.blog}`
  );
  return (
    <MediaEmbedCard
      testId="qblog-blog-card"
      brand={APPS.blog.brand}
      brandIcon={<AppIcon name="Q-Blog" />}
      accent={APPS.blog.accent}
      kicker={value?.category || 'Blog'}
      onDismiss={onDismiss}
      footer={
        <>
          {value ? (
            <Typography
              sx={{ color: 'text.secondary', fontSize: 13, fontWeight: 650 }}
            >
              {value.posts} {value.posts === 1 ? 'post' : 'posts'}
            </Typography>
          ) : null}
          <OpenButton url={link.url} label="Open blog" />
        </>
      }
    >
      {loading ? (
        <LoadingBody />
      ) : !value ? (
        <Unavailable text="This blog could not be loaded right now." />
      ) : (
        <MediaEmbedText
          title={value.title}
          byline={<Byline name={link.user} />}
          description={value.description}
          linkDescription
        />
      )}
    </MediaEmbedCard>
  );
}

function QBlogUserCard({
  link,
  onDismiss,
}: {
  link: Extract<RichQAppLink, { kind: 'qblog-user' }>;
  onDismiss?: () => void;
}) {
  const { value } = useLoaded(() => loadQBlogUser(link.user), link.user);
  const blogs = value?.blogs || [];
  return (
    <MediaEmbedCard
      testId="qblog-user-card"
      brand={APPS.blog.brand}
      brandIcon={<AppIcon name="Q-Blog" />}
      accent={APPS.blog.accent}
      kicker="Author"
      onDismiss={onDismiss}
      footer={<OpenButton url={link.url} label="Open on Q-Blog" />}
    >
      <ProfileRow
        name={link.user}
        lines={[
          value
            ? blogs.length === 1
              ? blogs[0].title
              : `${blogs.length} ${blogs.length === 1 ? 'blog' : 'blogs'}`
            : 'Blogs on Q-Blog',
        ]}
      />
    </MediaEmbedCard>
  );
}

function QMailCard({
  link,
  onDismiss,
}: {
  link: Extract<RichQAppLink, { kind: 'qmail-to' }>;
  onDismiss?: () => void;
}) {
  const { loading, value } = useLoaded<QortalNameDetails | null>(
    () => loadQortalName(link.name),
    link.name.toLowerCase()
  );
  const name = value?.name || link.name;
  const registered = value?.registered
    ? `Registered ${new Date(value.registered).toLocaleDateString(undefined, {
        month: 'long',
        year: 'numeric',
      })}`
    : '';
  return (
    <MediaEmbedCard
      testId="qmail-card"
      brand={APPS.mail.brand}
      brandIcon={<AppIcon name="Q-Mail" />}
      accent={APPS.mail.accent}
      kicker="Private message"
      onDismiss={onDismiss}
      footer={
        <>
          <Typography
            sx={{
              alignItems: 'center',
              color: 'text.secondary',
              display: 'inline-flex',
              fontSize: 12.5,
              gap: 0.6,
            }}
          >
            <MailOutlineRoundedIcon sx={{ fontSize: 16 }} />
            Encrypted, only {name} can read it
          </Typography>
          {value !== null || loading ? (
            <OpenButton url={link.url} label={`Write to ${name}`} />
          ) : null}
        </>
      }
    >
      {!loading && value === null ? (
        <Unavailable text={`${link.name} is not a registered Qortal name.`} />
      ) : (
        <ProfileRow
          name={name}
          lines={[
            [registered, value?.level != null ? `Level ${value.level}` : '']
              .filter(Boolean)
              .join(' · ') || (loading ? 'Loading…' : ''),
          ]}
        />
      )}
    </MediaEmbedCard>
  );
}

function formatAmount(value: number, max = 2): string {
  return value.toLocaleString(undefined, {
    maximumFractionDigits: max,
  });
}

function timeLeft(seconds: number | null): string {
  if (seconds == null) return '';
  const days = Math.floor(seconds / 86_400);
  if (days >= 2) return `about ${days} days left`;
  const hours = Math.max(1, Math.round(seconds / 3600));
  return `about ${hours} ${hours === 1 ? 'hour' : 'hours'} left`;
}

function QFundCard({
  link,
  onDismiss,
}: {
  link: Extract<RichQAppLink, { kind: 'qfund' }>;
  onDismiss?: () => void;
}) {
  const { loading, value } = useLoaded<QFundDetails | null>(
    () => loadQFund(link.name, link.identifier),
    `${link.name}:${link.identifier}`
  );
  const percent =
    value && value.goal > 0
      ? Math.min(100, (value.raised / value.goal) * 100)
      : 0;
  const status = value
    ? value.status === 'active'
      ? timeLeft(value.secondsLeft) || 'Open'
      : value.status === 'ended'
        ? 'Ended'
        : 'Starting soon'
    : '';
  return (
    <MediaEmbedCard
      testId="qfund-card"
      brand={APPS.fund.brand}
      brandIcon={<AppIcon name="Q-Fund" />}
      accent={APPS.fund.accent}
      kicker="Crowdfund"
      onDismiss={onDismiss}
      media={
        value?.cover ? (
          <Box
            component="img"
            src={value.cover}
            alt=""
            sx={{
              display: 'block',
              maxHeight: 240,
              objectFit: 'cover',
              width: '100%',
            }}
          />
        ) : undefined
      }
      footer={
        <>
          {value ? (
            <Box sx={{ flex: '1 1 240px', minWidth: 0 }}>
              <Box
                sx={{
                  alignItems: 'baseline',
                  display: 'flex',
                  gap: 0.75,
                  mb: 0.75,
                }}
              >
                <Typography sx={{ fontSize: 16, fontWeight: 800 }}>
                  {formatAmount(value.raised)} QORT
                </Typography>
                <Typography sx={{ color: 'text.secondary', fontSize: 12.5 }}>
                  of {formatAmount(value.goal, 0)} goal
                </Typography>
              </Box>
              <LinearProgress
                variant="determinate"
                value={percent}
                aria-label={`${Math.round(percent)}% funded`}
                sx={{
                  bgcolor: (theme) =>
                    alpha(
                      APPS.fund.accent,
                      theme.palette.mode === 'dark' ? 0.2 : 0.14
                    ),
                  borderRadius: 999,
                  height: 8,
                  '& .MuiLinearProgress-bar': {
                    background: `linear-gradient(90deg, ${APPS.fund.accent}, #C084FC)`,
                    borderRadius: 999,
                  },
                }}
              />
              <Box
                sx={{
                  color: 'text.secondary',
                  display: 'flex',
                  flexWrap: 'wrap',
                  fontSize: 12.5,
                  gap: 1.5,
                  mt: 0.75,
                }}
              >
                <Box
                  component="span"
                  sx={{
                    alignItems: 'center',
                    display: 'inline-flex',
                    gap: 0.5,
                  }}
                >
                  <GroupsRoundedIcon sx={{ fontSize: 16 }} />
                  {value.donors} {value.donors === 1 ? 'backer' : 'backers'}
                </Box>
                <Box
                  component="span"
                  sx={{
                    alignItems: 'center',
                    display: 'inline-flex',
                    gap: 0.5,
                  }}
                >
                  <ScheduleRoundedIcon sx={{ fontSize: 16 }} />
                  {status}
                </Box>
              </Box>
            </Box>
          ) : null}
          <OpenButton url={link.url} label="Open in Q-Fund" />
        </>
      }
    >
      {loading ? (
        <LoadingBody />
      ) : !value ? (
        <Unavailable text="This crowdfund could not be loaded right now." />
      ) : (
        <MediaEmbedText
          title={value.title}
          byline={
            <Byline name={value.creator} extra={[formatDate(value.created)]} />
          }
          description={value.description}
        />
      )}
    </MediaEmbedCard>
  );
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <Box
      sx={{
        bgcolor: 'action.hover',
        borderRadius: '10px',
        minWidth: 0,
        px: 1.25,
        py: 0.9,
      }}
    >
      <Typography
        sx={{ color: 'text.secondary', fontSize: 11.5, fontWeight: 650 }}
      >
        {label}
      </Typography>
      <Typography noWrap sx={{ fontSize: 14.5, fontWeight: 800 }}>
        {value}
      </Typography>
    </Box>
  );
}

function AssetAvatar({ asset }: { asset: QAssetDetails }) {
  const [failed, setFailed] = useState(false);
  if (asset.avatar && !failed) {
    return (
      <Box
        component="img"
        src={asset.avatar}
        alt=""
        onError={() => setFailed(true)}
        sx={{
          borderRadius: '14px',
          flexShrink: 0,
          height: 56,
          objectFit: 'cover',
          width: 56,
        }}
      />
    );
  }
  return (
    <Box
      aria-hidden
      sx={{
        alignItems: 'center',
        background: `linear-gradient(135deg, ${APPS.assets.accent}, #F59E0B)`,
        borderRadius: '14px',
        color: '#1A1406',
        display: 'flex',
        flexShrink: 0,
        fontSize: 22,
        fontWeight: 900,
        height: 56,
        justifyContent: 'center',
        width: 56,
      }}
    >
      {asset.name.slice(0, 1).toUpperCase()}
    </Box>
  );
}

function QAssetCard({
  link,
  onDismiss,
}: {
  link: Extract<RichQAppLink, { kind: 'qasset' }>;
  onDismiss?: () => void;
}) {
  const { loading, value } = useLoaded<QAssetDetails | null>(
    () => loadQAsset(link.assetId),
    String(link.assetId)
  );
  const price = (amount: number | null) =>
    amount == null ? '—' : `${formatAmount(amount, amount < 1 ? 4 : 2)} QORT`;
  return (
    <MediaEmbedCard
      testId="qasset-card"
      brand={APPS.assets.brand}
      brandIcon={<AppIcon name="Q-Assets" />}
      accent={APPS.assets.accent}
      kicker={`Asset #${link.assetId}`}
      onDismiss={onDismiss}
      footer={
        <>
          {value?.issued ? (
            <Typography sx={{ color: 'text.secondary', fontSize: 12.5 }}>
              Issued {formatDate(value.issued)}
            </Typography>
          ) : null}
          <Box sx={{ display: 'flex', gap: 1, ml: 'auto' }}>
            <Button
              variant="outlined"
              onClick={(event) => {
                event.stopPropagation();
                void openQortalAppOrWebsite(
                  `qortal://APP/Q-Assets/trade/${link.assetId}`
                ).catch(() => showError('Could not open Q-Assets'));
              }}
              sx={{
                borderRadius: '10px',
                fontSize: 13,
                fontWeight: 700,
                minHeight: 36,
                textTransform: 'none',
              }}
            >
              Trade
            </Button>
            <OpenButton
              url={`qortal://APP/Q-Assets/assetexplorer/${link.assetId}`}
              label="Open in Q-Assets"
            />
          </Box>
        </>
      }
    >
      {loading ? (
        <LoadingBody />
      ) : !value ? (
        <Unavailable text={`Asset #${link.assetId} could not be found.`} />
      ) : (
        <>
          <Box
            sx={{
              alignItems: 'center',
              display: 'flex',
              gap: 1.5,
              minWidth: 0,
            }}
          >
            <AssetAvatar asset={value} />
            <Box sx={{ minWidth: 0 }}>
              <Typography noWrap sx={{ fontSize: 18, fontWeight: 800 }}>
                {value.name}
              </Typography>
              {value.issuer ? (
                <Typography
                  component="div"
                  sx={{
                    alignItems: 'center',
                    color: 'text.secondary',
                    display: 'flex',
                    fontSize: 13,
                    gap: 0.75,
                  }}
                >
                  <Byline name={value.issuer} />
                </Typography>
              ) : null}
            </Box>
          </Box>
          {value.description ? (
            <Typography
              sx={{
                WebkitBoxOrient: 'vertical',
                WebkitLineClamp: 3,
                color: 'text.secondary',
                display: '-webkit-box',
                fontSize: 13.5,
                lineHeight: 1.5,
                mt: 0.75,
                overflow: 'hidden',
              }}
            >
              {value.description}
            </Typography>
          ) : null}
          <Box
            sx={{
              display: 'grid',
              gap: 1,
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              mt: 1.25,
              '@container (min-width: 480px)': {
                gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              },
            }}
          >
            <StatTile
              label="Supply"
              value={formatAmount(value.supply, value.divisible ? 8 : 0)}
            />
            <StatTile
              label="Holders"
              value={
                value.holders == null ? '—' : formatAmount(value.holders, 0)
              }
            />
            <StatTile label="Last price" value={price(value.lastPrice)} />
            <StatTile label="Lowest ask" value={price(value.lowestAsk)} />
          </Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 1 }}>
            <Chip
              size="small"
              label={value.divisible ? 'Divisible' : 'Whole units'}
            />
            {value.unspendable ? (
              <Chip size="small" color="warning" label="Unspendable" />
            ) : null}
          </Box>
        </>
      )}
    </MediaEmbedCard>
  );
}

function audioTrack(ref: AudioRef, title: string): PostAttachment {
  return {
    name: ref.name,
    service: ref.service || 'AUDIO',
    identifier: ref.identifier,
    filename: ref.filename || `${title}.mp3`,
    mimeType: 'audio/mpeg',
    title,
  };
}

function Cover({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;
  return (
    <Box
      component="img"
      src={src}
      alt=""
      onError={() => setFailed(true)}
      sx={{
        borderRadius: '12px',
        flexShrink: 0,
        height: 84,
        objectFit: 'cover',
        width: 84,
      }}
    />
  );
}

function QPodcastCard({
  link,
  onDismiss,
}: {
  link: Extract<RichQAppLink, { kind: 'qpodcast' }>;
  onDismiss?: () => void;
}) {
  const { loading, value } = useLoaded<QPodcastDetails | null>(
    () => loadQPodcast(link.name, link.episodeId),
    `${link.name}:${link.episodeId}`
  );
  return (
    <MediaEmbedCard
      testId="qpodcast-card"
      brand={APPS.podcasts.brand}
      brandIcon={<AppIcon name="Q-Podcasts" />}
      accent={APPS.podcasts.accent}
      kicker={value?.category || 'Episode'}
      onDismiss={onDismiss}
      footer={<OpenButton url={link.url} label="Open in Q-Podcasts" />}
    >
      {loading ? (
        <LoadingBody />
      ) : !value ? (
        <Unavailable text="This episode could not be loaded right now." />
      ) : (
        <>
          <Box sx={{ display: 'flex', gap: 1.5, minWidth: 0 }}>
            <Cover src={value.thumbnail} />
            <Box
              sx={{
                display: 'flex',
                flexDirection: 'column',
                gap: 0.5,
                minWidth: 0,
              }}
            >
              <MediaEmbedText
                title={value.title}
                byline={
                  <Byline name={link.name} extra={[formatDate(value.date)]} />
                }
                description={value.description}
              />
            </Box>
          </Box>
          {value.audio ? (
            <Box sx={{ mt: 1 }}>
              <ThemedAudioPlayer
                compact
                coverUrl={value.thumbnail}
                tracks={[audioTrack(value.audio, value.title)]}
              />
            </Box>
          ) : null}
        </>
      )}
    </MediaEmbedCard>
  );
}

function MusicSongCard({
  link,
  onDismiss,
}: {
  link: Extract<RichQAppLink, { kind: 'music-song' }>;
  onDismiss?: () => void;
}) {
  const { loading, value } = useLoaded<MusicSongDetails | null>(
    () => loadMusicSong(link.name, link.identifier),
    `${link.name}:${link.identifier}`
  );
  return (
    <MediaEmbedCard
      testId="music-song-card"
      brand={APPS.music.brand}
      brandIcon={<AppIcon name="Q-Music" />}
      accent={APPS.music.accent}
      kicker="Song"
      onDismiss={onDismiss}
      footer={<OpenButton url={link.url} label="Open in Q-Music" />}
    >
      {loading ? (
        <LoadingBody />
      ) : !value ? (
        <Unavailable text="This song could not be loaded right now." />
      ) : (
        <>
          <Box
            sx={{
              alignItems: 'center',
              display: 'flex',
              gap: 1.5,
              minWidth: 0,
            }}
          >
            <Cover src={value.cover} />
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontSize: 17, fontWeight: 800 }}>
                {value.title}
              </Typography>
              <Typography sx={{ color: 'text.secondary', fontSize: 13.5 }}>
                {value.author}
              </Typography>
            </Box>
          </Box>
          <Box sx={{ mt: 1 }}>
            <ThemedAudioPlayer
              compact
              coverUrl={value.cover}
              tracks={[audioTrack(value.audio, value.title)]}
            />
          </Box>
        </>
      )}
    </MediaEmbedCard>
  );
}

function MusicPlaylistCard({
  link,
  onDismiss,
}: {
  link: Extract<RichQAppLink, { kind: 'music-playlist' }>;
  onDismiss?: () => void;
}) {
  const { loading, value } = useLoaded<MusicPlaylistDetails | null>(
    () => loadMusicPlaylist(link.name, link.identifier),
    `${link.name}:${link.identifier}`
  );
  const earBump = /APP\/(ear-bump|earbump)\//i.test(link.url);
  const app = earBump ? APPS.earbump : APPS.music;
  return (
    <MediaEmbedCard
      testId="music-playlist-card"
      brand={app.brand}
      brandIcon={<AppIcon name={earBump ? 'Ear-Bump' : 'Q-Music'} />}
      accent={app.accent}
      kicker="Playlist"
      onDismiss={onDismiss}
      footer={<OpenButton url={link.url} label={`Open in ${app.brand}`} />}
    >
      {loading ? (
        <LoadingBody />
      ) : !value ? (
        <Unavailable text="This playlist could not be loaded right now." />
      ) : (
        <>
          <Box sx={{ display: 'flex', gap: 1.5, minWidth: 0 }}>
            <Cover src={value.image} />
            <Box
              sx={{
                display: 'flex',
                flexDirection: 'column',
                gap: 0.5,
                minWidth: 0,
              }}
            >
              <MediaEmbedText
                title={value.title}
                byline={
                  <Byline
                    name={link.name}
                    extra={[
                      `${value.songs.length} ${value.songs.length === 1 ? 'song' : 'songs'}`,
                    ]}
                  />
                }
                description={value.description}
              />
            </Box>
          </Box>
          {value.songs.length ? (
            <Box sx={{ mt: 1 }}>
              <ThemedAudioPlayer
                compact
                coverUrl={value.image}
                tracks={value.songs
                  .slice(0, 50)
                  .map((song) =>
                    audioTrack(
                      song,
                      song.author
                        ? `${song.title} · ${song.author}`
                        : song.title
                    )
                  )}
              />
            </Box>
          ) : null}
        </>
      )}
    </MediaEmbedCard>
  );
}

function QShopProductCard({
  link,
  onDismiss,
}: {
  link: Extract<RichQAppLink, { kind: 'qshop-product' }>;
  onDismiss?: () => void;
}) {
  const { loading, value } = useLoaded<QShopProductDetails | null>(
    () =>
      loadQShopProduct(
        link.user,
        link.storeId,
        link.productId,
        link.catalogueId
      ),
    `${link.user}:${link.catalogueId}:${link.productId}`
  );
  return (
    <MediaEmbedCard
      testId="qshop-product-card"
      brand={APPS.shop.brand}
      brandIcon={<AppIcon name="Q-Shop" />}
      accent={APPS.shop.accent}
      kicker={value?.storeTitle || 'Product'}
      onDismiss={onDismiss}
      media={
        value?.image ? (
          <Box
            sx={(theme) => ({
              bgcolor: theme.palette.mode === 'dark' ? '#0f1115' : '#f4f4f5',
              display: 'flex',
              justifyContent: 'center',
            })}
          >
            <Box
              component="img"
              src={value.image}
              alt=""
              sx={{
                display: 'block',
                maxHeight: 280,
                maxWidth: '100%',
                objectFit: 'contain',
              }}
            />
          </Box>
        ) : undefined
      }
      footer={
        <>
          {value ? (
            <Box
              sx={{
                alignItems: 'center',
                display: 'flex',
                flexWrap: 'wrap',
                gap: 0.75,
              }}
            >
              {value.price.map((item) => (
                <Chip
                  key={item.currency}
                  label={`${formatAmount(item.value, 8)} ${item.currency}`}
                  sx={{
                    bgcolor: alpha(APPS.shop.accent, 0.14),
                    fontWeight: 800,
                  }}
                />
              ))}
              <Chip
                size="small"
                variant="outlined"
                color={value.available ? 'success' : 'default'}
                label={value.available ? 'Available' : 'Unavailable'}
              />
            </Box>
          ) : null}
          <OpenButton url={link.url} label="View in Q-Shop" />
        </>
      }
    >
      {loading ? (
        <LoadingBody />
      ) : !value ? (
        <Unavailable text="This product could not be loaded right now." />
      ) : (
        <MediaEmbedText
          title={value.title}
          byline={<Byline name={link.user} extra={[value.storeTitle]} />}
          description={value.description}
        />
      )}
    </MediaEmbedCard>
  );
}

function QShopStoreCard({
  link,
  onDismiss,
}: {
  link: Extract<RichQAppLink, { kind: 'qshop-store' }>;
  onDismiss?: () => void;
}) {
  const { loading, value } = useLoaded(
    () => loadQShopStore(link.user, link.storeId),
    `${link.user}:${link.storeId}`
  );
  return (
    <MediaEmbedCard
      testId="qshop-store-card"
      brand={APPS.shop.brand}
      brandIcon={<AppIcon name="Q-Shop" />}
      accent={APPS.shop.accent}
      kicker="Store"
      onDismiss={onDismiss}
      footer={
        <>
          {value?.shipsTo ? (
            <Typography sx={{ color: 'text.secondary', fontSize: 12.5 }}>
              Ships to {value.shipsTo}
            </Typography>
          ) : null}
          <OpenButton url={link.url} label="Visit store" />
        </>
      }
    >
      {loading ? (
        <LoadingBody />
      ) : !value ? (
        <Unavailable text="This store could not be loaded right now." />
      ) : (
        <Box sx={{ display: 'flex', gap: 1.5, minWidth: 0 }}>
          <Cover src={value.logo} />
          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              gap: 0.5,
              minWidth: 0,
            }}
          >
            <MediaEmbedText
              title={value.title || link.storeId}
              byline={<Byline name={link.user} />}
              description={value.description}
            />
          </Box>
        </Box>
      )}
    </MediaEmbedCard>
  );
}

/** The card for a supported Q-App deep link. */
export function RichQAppCard({
  link,
  onDismiss,
}: {
  link: RichQAppLink;
  onDismiss?: () => void;
}) {
  switch (link.kind) {
    case 'qshare-share':
      return <QShareShareCard link={link} onDismiss={onDismiss} />;
    case 'qshare-channel':
      return <QShareChannelCard link={link} onDismiss={onDismiss} />;
    case 'qblog-post':
      return <QBlogPostCard link={link} onDismiss={onDismiss} />;
    case 'qblog-blog':
      return <QBlogBlogCard link={link} onDismiss={onDismiss} />;
    case 'qblog-user':
      return <QBlogUserCard link={link} onDismiss={onDismiss} />;
    case 'qmail-to':
      return <QMailCard link={link} onDismiss={onDismiss} />;
    case 'qfund':
      return <QFundCard link={link} onDismiss={onDismiss} />;
    case 'qasset':
      return <QAssetCard link={link} onDismiss={onDismiss} />;
    case 'qpodcast':
      return <QPodcastCard link={link} onDismiss={onDismiss} />;
    case 'music-song':
      return <MusicSongCard link={link} onDismiss={onDismiss} />;
    case 'music-playlist':
      return <MusicPlaylistCard link={link} onDismiss={onDismiss} />;
    case 'qshop-product':
      return <QShopProductCard link={link} onDismiss={onDismiss} />;
    case 'qshop-store':
      return <QShopStoreCard link={link} onDismiss={onDismiss} />;
    default:
      return null;
  }
}
