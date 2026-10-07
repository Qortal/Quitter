import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { Box, IconButton, Skeleton, Typography, useTheme } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
import PollOutlinedIcon from '@mui/icons-material/PollOutlined';
import RepeatRoundedIcon from '@mui/icons-material/RepeatRounded';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';
import { isValidPoll } from '../utils/polls';
import {
  extraTextWithoutPostLinks,
  findTorqPostLinks,
  type TorqPostLink,
} from '../utils/quitterCompat';
import { fetchPost, type Post } from '../utils/postQdn';
import { isPlainQortalLink } from '../utils/plainQortalLinks';
import { embedFill } from '../styles/theme/theme';

const SNIPPET_LENGTH = 180;

export interface QuotedPostPreview {
  text: string;
  hasImages?: boolean;
  hasVideos?: boolean;
  hasPoll?: boolean;
}

export function previewFromQuotedPost(
  post: Post | null
): QuotedPostPreview | null {
  if (!post) return null;
  const text =
    post.encryptedContent && !post.text
      ? 'Private post'
      : extraTextWithoutPostLinks(post.text || '');
  return {
    text,
    hasImages: Boolean(post.images?.length),
    hasVideos: Boolean(post.videos?.length),
    hasPoll: isValidPoll(post.poll),
  };
}

export function QuotedPostCard({
  link,
  preview,
  loading = false,
  onRemove,
  onOpen,
}: {
  link: TorqPostLink;
  preview?: QuotedPostPreview | null;
  loading?: boolean;
  onRemove?: () => void;
  onOpen?: (identifier: string, name: string, focusId?: string) => void;
}) {
  const theme = useTheme();
  const snippet = (preview?.text || '').replace(/\s+/g, ' ').trim();
  const clipped =
    snippet.length > SNIPPET_LENGTH
      ? `${snippet.slice(0, SNIPPET_LENGTH).trimEnd()}…`
      : snippet;

  const handleOpen = (event: MouseEvent) => {
    event.stopPropagation();
    if (link.focusId) onOpen?.(link.identifier, link.name, link.focusId);
    else onOpen?.(link.identifier, link.name);
  };

  return (
    <Box
      data-testid="quoted-post-card"
      data-post-control=""
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
      onClick={handleOpen}
      sx={{
        bgcolor: 'background.paper',
        backgroundImage: embedFill(theme),
        border: '1px solid',
        borderColor: 'divider',
        borderLeft: `3px solid ${theme.palette.primary.main}`,
        borderRadius: '8px',
        boxShadow:
          theme.palette.mode === 'dark'
            ? '0 6px 15px rgba(0,0,0,0.18)'
            : '0 4px 12px rgba(0,0,0,0.08)',
        boxSizing: 'border-box',
        cursor: onOpen || !onRemove ? 'pointer' : 'default',
        mt: 1,
        overflow: 'hidden',
        position: 'relative',
        width: 'min(510px, 100%)',
      }}
    >
      <Box
        sx={{
          alignItems: 'center',
          borderBottom: '1px solid',
          borderColor: 'divider',
          color: 'text.secondary',
          display: 'flex',
          fontSize: 12,
          fontWeight: 700,
          height: 36,
          letterSpacing: '0.04em',
          px: 1.5,
        }}
      >
        <RepeatRoundedIcon
          sx={{ fontSize: 16, mr: 0.75, color: 'primary.main' }}
        />
        REPOST
      </Box>
      {onRemove && (
        <IconButton
          aria-label="Remove quoted post"
          data-close-x="plain"
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
          size="small"
          sx={{ position: 'absolute', right: 4, top: 2 }}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      )}
      <Box sx={{ display: 'flex', gap: 1.25, p: 1.5, pt: 1.25 }}>
        <QortalAvatar
          name={link.name}
          revRingTap
          sx={{ height: 40, width: 40 }}
        />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography
            sx={{ fontSize: 14, fontWeight: 700, lineHeight: 1.3 }}
            noWrap
          >
            <QortalDisplayName name={link.name} />
          </Typography>
          {loading ? (
            <>
              <Skeleton height={16} sx={{ mt: 0.75 }} />
              <Skeleton height={16} width="70%" />
            </>
          ) : clipped ? (
            <Typography
              sx={{
                color: 'text.secondary',
                fontSize: 14,
                lineHeight: 1.4,
                mt: 0.4,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {clipped}
            </Typography>
          ) : (
            <Typography sx={{ color: 'text.secondary', fontSize: 13, mt: 0.4 }}>
              {preview?.hasPoll
                ? 'Poll'
                : preview?.hasImages
                  ? 'Photo'
                  : preview?.hasVideos
                    ? 'Video'
                    : 'Open post'}
            </Typography>
          )}
          {!loading &&
            (preview?.hasImages || preview?.hasVideos || preview?.hasPoll) && (
              <Box
                sx={{
                  color: 'text.secondary',
                  display: 'flex',
                  gap: 1,
                  mt: 0.75,
                }}
              >
                {preview.hasImages && (
                  <ImageOutlinedIcon sx={{ fontSize: 16 }} />
                )}
                {preview.hasVideos && (
                  <VideocamOutlinedIcon sx={{ fontSize: 16 }} />
                )}
                {preview.hasPoll && <PollOutlinedIcon sx={{ fontSize: 16 }} />}
              </Box>
            )}
        </Box>
      </Box>
    </Box>
  );
}

function QuotedPostEmbed({
  link,
  onOpen,
}: {
  link: TorqPostLink;
  onOpen?: (identifier: string, name: string, focusId?: string) => void;
}) {
  const [preview, setPreview] = useState<QuotedPostPreview | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void fetchPost(link.name, link.identifier).then((post) => {
      if (cancelled) return;
      setPreview(previewFromQuotedPost(post));
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [link.identifier, link.name]);

  return (
    <QuotedPostCard
      link={link}
      preview={preview}
      loading={loading}
      onOpen={onOpen}
    />
  );
}

export function QuotedPostEmbeds({
  source,
  excludeName,
  excludeIdentifier,
  plainLinks,
  onOpen,
}: {
  source: string;
  excludeName?: string;
  excludeIdentifier?: string;
  plainLinks?: string[];
  onOpen?: (identifier: string, name: string, focusId?: string) => void;
}) {
  const links = useMemo(
    () =>
      findTorqPostLinks(source).filter(
        (link) =>
          !isPlainQortalLink(link.url, plainLinks) &&
          !(
            excludeName &&
            excludeIdentifier &&
            link.name === excludeName &&
            link.identifier === excludeIdentifier
          )
      ),
    [excludeIdentifier, excludeName, plainLinks, source]
  );

  if (!links.length) return null;

  return (
    <>
      {links.map((link) => (
        <QuotedPostEmbed
          key={`${link.name}:${link.identifier}`}
          link={link}
          onOpen={onOpen}
        />
      ))}
    </>
  );
}
