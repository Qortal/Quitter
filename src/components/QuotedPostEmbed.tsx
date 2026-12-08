import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { Box, IconButton, Skeleton, Typography, useTheme } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
import PollOutlinedIcon from '@mui/icons-material/PollOutlined';
import RepeatRoundedIcon from '@mui/icons-material/RepeatRounded';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';
import { PostAttachments } from './PostAttachments';
import { QuotedPostMedia } from './QuotedPostMedia';
import { PostPoll } from './PostPoll';
import { appLinksAsNames } from '../utils/appMentions';
import { CardEmbed, cardEmbedUrls } from './CardEmbeds';
import { removeUrlFromText } from '../utils/qtubeLinks';
import { useGlobal } from 'qapp-core';
import { isValidPoll } from '../utils/polls';
import type { PostPoll as PostPollData } from '../utils/polls';
import {
  extraTextWithoutPostLinks,
  findTorqPostLinks,
  visiblePostText,
  type TorqPostLink,
} from '../utils/quitterCompat';
import { fetchPost, type Post } from '../utils/postQdn';
import {
  attachmentsFromPostSources,
  isVideoAttachment,
  type PostAttachment,
} from '../utils/qdnAttachments';
import { gifsFromPostSources, type PostLibraryGif } from '../utils/libraryGifs';
import { findQdnImageEmbeds } from '../utils/qdnImageEmbeds';
import { postImageDisplayUrls } from '../utils/postImageUrl';
import {
  backgroundVideoPostContext,
  type BackgroundVideoPost,
} from '../utils/backgroundVideos';
import { isPlainQortalLink } from '../utils/plainQortalLinks';
import { embedFill } from '../styles/theme/theme';

const SNIPPET_LENGTH = 180;

export interface QuotedPostPreview {
  text: string;
  hasImages?: boolean;
  hasVideos?: boolean;
  hasPoll?: boolean;
  /**
   * The quoted post's link cards (Q-Music and Q-Podcasts players, articles,
   * apps), shown as the post shows them, not as links in its text.
   */
  cards?: string[];
  plainLinks?: string[];
  /** The quoted post's poll, shown and voted on in place. */
  poll?: PostPollData;
  /** The quoted post's files (music, PDFs, …), played and opened in place. */
  attachments?: PostAttachment[];
  imageUrls?: string[];
  gifs?: PostLibraryGif[];
  videos?: Post['videos'];
  groupId?: number;
  /** Whose post a video plays from, for the background player. */
  videoPost?: BackgroundVideoPost;
}

export function previewFromQuotedPost(
  post: Post | null,
  link?: Pick<TorqPostLink, 'name' | 'identifier'>
): QuotedPostPreview | null {
  if (!post) return null;
  if (post.encryptedContent && !post.text) {
    return { text: 'Private post', hasPoll: isValidPoll(post.poll) };
  }
  const source = post.text || '';
  const attachments = attachmentsFromPostSources({
    attachments: post.attachments,
    text: source,
    richText: post.richText,
  });
  const gifs = gifsFromPostSources({ gifs: post.gifs, text: source });
  const embeddedImages = findQdnImageEmbeds(source);
  const imageUrls = Array.from(
    new Set(postImageDisplayUrls([...(post.images || []), ...embeddedImages]))
  );
  const cards = cardEmbedUrls(source, {
    plainLinks: post.plainLinks,
    withQshareShares: attachments.length === 0,
  });
  // The links behind the cards, files and pictures shown below are not text.
  const withoutCards = cards.reduce(
    (rest, url) => removeUrlFromText(rest, url),
    extraTextWithoutPostLinks(source)
  );
  const text = visiblePostText(withoutCards, {
    hasEmbeddedAttachment: attachments.length > 0,
    hasEmbeddedGif: gifs.length > 0,
    hasEmbeddedImage: embeddedImages.length > 0,
    hasEmbeddedVideo: Boolean(post.videos?.length),
  });
  return {
    text,
    hasImages: imageUrls.length > 0,
    hasVideos: Boolean(post.videos?.length),
    hasPoll: isValidPoll(post.poll),
    poll: isValidPoll(post.poll) ? post.poll : undefined,
    cards,
    plainLinks: post.plainLinks,
    attachments,
    imageUrls,
    gifs,
    videos: post.videos,
    groupId: post.groupId,
    videoPost: backgroundVideoPostContext({
      data: post,
      qortalMetadata: {
        name: link?.name || post.name,
        identifier: link?.identifier || '',
        service: 'DOCUMENT',
      },
    }),
  };
}

/** The quoted post's poll, voted on in place like on the post itself. */
function QuotedPoll({
  link,
  poll,
  groupId,
}: {
  link: TorqPostLink;
  poll: PostPollData;
  groupId?: number;
}) {
  const { auth } = useGlobal();
  return (
    <Box data-testid="quoted-poll" sx={{ mt: 0.75 }}>
      <PostPoll
        postId={link.identifier}
        poll={poll}
        isAuthor={auth?.name === link.name}
        groupId={groupId}
      />
    </Box>
  );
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
  const snippet = appLinksAsNames(preview?.text || '')
    .replace(/\s+/g, ' ')
    .trim();
  const clipped =
    snippet.length > SNIPPET_LENGTH
      ? `${snippet.slice(0, SNIPPET_LENGTH).trimEnd()}…`
      : snippet;

  const attachments = preview?.attachments || [];
  const fileAttachments = attachments.filter(
    (attachment) => !isVideoAttachment(attachment)
  );
  const videoAttachments = attachments.filter(isVideoAttachment);
  const shownPoll =
    preview?.poll && isValidPoll(preview.poll) ? preview.poll : null;
  const cards = preview?.cards || [];
  const hasShownMedia =
    attachments.length > 0 ||
    Boolean(preview?.imageUrls?.length) ||
    Boolean(preview?.gifs?.length) ||
    Boolean(preview?.videos?.length);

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
          ) : (preview?.hasPoll && !shownPoll) ||
            (!hasShownMedia && !shownPoll && !cards.length) ? (
            <Typography sx={{ color: 'text.secondary', fontSize: 13, mt: 0.4 }}>
              {preview?.hasPoll
                ? 'Poll'
                : preview?.hasImages
                  ? 'Photo'
                  : preview?.hasVideos
                    ? 'Video'
                    : 'Open post'}
            </Typography>
          ) : null}
          {!loading && cards.length > 0 && (
            <Box
              data-testid="quoted-cards"
              data-post-attachments
              onClick={(event) => event.stopPropagation()}
              onPointerDown={(event) => event.stopPropagation()}
              onMouseDown={(event) => event.stopPropagation()}
              onTouchStart={(event) => event.stopPropagation()}
              sx={{ mt: 0.75 }}
            >
              {cards.map((url) => (
                <CardEmbed
                  key={url}
                  url={url}
                  plainLinks={preview?.plainLinks}
                  withQshareShares={attachments.length === 0}
                />
              ))}
            </Box>
          )}
          {!loading && fileAttachments.length > 0 && (
            <PostAttachments attachments={fileAttachments} compact />
          )}
          {!loading && hasShownMedia && (
            <QuotedPostMedia
              imageUrls={preview?.imageUrls || []}
              gifs={preview?.gifs || []}
              videos={preview?.videos}
              attachmentVideos={videoAttachments}
              groupId={preview?.groupId}
              post={preview?.videoPost}
            />
          )}
          {!loading && shownPoll && (
            <QuotedPoll
              link={link}
              poll={shownPoll}
              groupId={preview?.groupId}
            />
          )}
          {!loading &&
            !hasShownMedia &&
            (preview?.hasImages ||
              preview?.hasVideos ||
              (preview?.hasPoll && !shownPoll)) && (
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
                {preview.hasPoll && !shownPoll && (
                  <PollOutlinedIcon sx={{ fontSize: 16 }} />
                )}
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
      setPreview(
        previewFromQuotedPost(post, {
          name: link.name,
          identifier: link.identifier,
        })
      );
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
