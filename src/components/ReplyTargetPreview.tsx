import { useEffect, useMemo, useRef, useState } from 'react';
import { appLinksAsNames } from '../utils/appMentions';
import { useAtomValue } from 'jotai';
import { Box, ButtonBase, Skeleton, Typography } from '@mui/material';
import { styled } from '@mui/material/styles';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PollOutlinedIcon from '@mui/icons-material/PollOutlined';
import { formatTimestamp } from 'qapp-core';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';
import { PostAttachments } from './PostAttachments';
import { QuotedPostMedia } from './QuotedPostMedia';
import { useParentPost } from '../hooks/useParentPost';
import {
  applyOptimisticEdit,
  optimisticEditsAtom,
} from '../utils/optimisticEdit';
import {
  attachmentsFromPostSources,
  isVideoAttachment,
} from '../utils/qdnAttachments';
import { gifsFromPostSources } from '../utils/libraryGifs';
import { findQdnImageEmbeds } from '../utils/qdnImageEmbeds';
import { postImageDisplayUrls } from '../utils/postImageUrl';
import { visiblePostText } from '../utils/quitterCompat';
import { isValidPoll, pollOptionLabel } from '../utils/polls';
import { backgroundVideoPostContext } from '../utils/backgroundVideos';
import type { PostData } from './Post';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<string>;

type ReplyTargetContent = PostData['data'];

const Root = styled('div')(({ theme }) => ({
  display: 'flex',
  gap: theme.spacing(1.5),
  // Line the avatar up with the composer avatar underneath.
  padding: theme.spacing(2, 1.5, 0, 4.125),
  '@media (max-width: 1000px)': {
    gap: theme.spacing(1.25),
    padding: '10px 8px 0 13px',
  },
}));

const AvatarColumn = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  flexShrink: 0,
  width: 40,
  '@media (max-width: 1000px)': {
    width: 36,
  },
});

/** Runs from the parent avatar down to the composer, the way a thread does. */
const ThreadLine = styled('div')(({ theme }) => ({
  flex: 1,
  width: 2,
  minHeight: 12,
  marginTop: 6,
  borderRadius: 1,
  backgroundColor: theme.palette.divider,
}));

const Body = styled('div')({
  flex: 1,
  minWidth: 0,
  paddingBottom: 4,
});

/**
 * Collapsed, the parent fills the space above the composer and no more, so
 * the composer stays put above the keyboard. Expanded, it shows everything.
 */
const Clip = styled('div', {
  shouldForwardProp: (prop) => prop !== '$expanded' && prop !== '$faded',
})<{ $expanded: boolean; $faded: boolean }>(({ $expanded, $faded }) => ({
  position: 'relative',
  overflow: 'hidden',
  maxHeight: $expanded ? 'none' : 'min(280px, 34vh)',
  ...($faded
    ? {
        maskImage:
          'linear-gradient(to bottom, #000 calc(100% - 48px), transparent)',
        WebkitMaskImage:
          'linear-gradient(to bottom, #000 calc(100% - 48px), transparent)',
      }
    : {}),
  '@media (max-width: 1000px)': {
    maxHeight: $expanded ? 'none' : 'min(240px, 32vh)',
  },
}));

const PostText = styled('div')(({ theme }) => ({
  color: theme.palette.text.primary,
  fontSize: 15,
  lineHeight: 1.45,
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
  overflowWrap: 'anywhere',
  marginTop: 2,
}));

const PollOptions = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  marginTop: theme.spacing(0.75),
  maxWidth: 360,
}));

const PollOption = styled('div')(({ theme }) => ({
  border: `1px solid ${theme.palette.divider}`,
  borderRadius: 8,
  padding: '4px 10px',
  fontSize: 13,
  color: theme.palette.text.secondary,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}));

const Toggle = styled(ButtonBase)(({ theme }) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 2,
  marginTop: theme.spacing(0.5),
  padding: '4px 8px 4px 0',
  borderRadius: 8,
  color: theme.palette.primary.main,
  fontFamily: 'inherit',
  fontSize: 13,
  fontWeight: 650,
}));

function useDecryptedContent(data: ReplyTargetContent | undefined) {
  const encrypted = data?.encryptedContent;
  const groupId = data?.groupId;
  const [decrypted, setDecrypted] = useState<{
    source: string;
    content: Partial<ReplyTargetContent> | null;
  } | null>(null);

  useEffect(() => {
    if (!encrypted || !groupId) return;
    let cancelled = false;
    void (async () => {
      try {
        const result = await qortalRequest({
          action: 'DECRYPT_QORTAL_GROUP_DATA',
          groupId,
          base64: encrypted,
        });
        const parsed = JSON.parse(decodeURIComponent(escape(atob(result))));
        if (!cancelled) setDecrypted({ source: encrypted, content: parsed });
      } catch (error) {
        console.error('Failed to decrypt the post being replied to:', error);
        if (!cancelled) setDecrypted({ source: encrypted, content: null });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [encrypted, groupId]);

  return useMemo(() => {
    if (!encrypted || !groupId) return { content: data, locked: false };
    if (decrypted?.source !== encrypted) {
      return { content: null, locked: false };
    }
    if (!decrypted.content) return { content: data, locked: true };
    return {
      content: { ...data, ...decrypted.content } as ReplyTargetContent,
      locked: false,
    };
  }, [data, decrypted, encrypted, groupId]);
}

/** The post a reply answers, shown above the reply composer. */
export function ReplyTargetPreview({
  name,
  identifier,
}: {
  name: string;
  identifier: string;
}) {
  const { parentPost: loaded, isLoadingParent } = useParentPost({
    name,
    identifier,
    service: 'DOCUMENT',
  });
  const optimisticEdits = useAtomValue(optimisticEditsAtom);
  const post = useMemo(
    () => (loaded ? applyOptimisticEdit(loaded, optimisticEdits) : null),
    [loaded, optimisticEdits]
  );
  const { content, locked } = useDecryptedContent(post?.data);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const clipRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  const attachments = useMemo(
    () =>
      attachmentsFromPostSources({
        attachments: content?.attachments,
        text: content?.text,
        richText: content?.richText,
      }),
    [content]
  );
  const gifs = useMemo(
    () => gifsFromPostSources({ gifs: content?.gifs, text: content?.text }),
    [content]
  );
  const embeddedImages = useMemo(
    () => findQdnImageEmbeds(content?.text || ''),
    [content]
  );
  const imageUrls = useMemo(
    () =>
      Array.from(
        new Set(
          postImageDisplayUrls([
            ...(Array.isArray(content?.images) ? content.images : []),
            ...embeddedImages,
          ])
        )
      ),
    [content, embeddedImages]
  );
  const text = useMemo(() => {
    const visible = visiblePostText(appLinksAsNames(content?.text || ''), {
      hasEmbeddedAttachment: attachments.length > 0,
      hasEmbeddedGif: gifs.length > 0,
      hasEmbeddedImage: embeddedImages.length > 0,
      hasEmbeddedVideo: Boolean(content?.videos?.length),
    });
    return visible
      .replace(/qortal:\/\/use-embed\/ATTACHMENT\?[^\s]*/gi, '')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/@\{([^}]+)\}/g, '@$1')
      .trim();
  }, [attachments.length, content, embeddedImages.length, gifs.length]);
  const rawPoll = content?.poll;
  const poll = isValidPoll(rawPoll) ? rawPoll : null;

  // Images and videos settle after the first paint, so keep measuring.
  useEffect(() => {
    const clip = clipRef.current;
    const inner = innerRef.current;
    if (!clip || !inner) return;
    const measure = () =>
      setOverflowing(inner.scrollHeight > clip.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(inner);
    observer.observe(clip);
    return () => observer.disconnect();
  }, [content, expanded]);

  if (!post) {
    if (!isLoadingParent) return null;
    return (
      <Root data-testid="reply-target-loading" aria-hidden>
        <AvatarColumn>
          <Skeleton variant="circular" width={36} height={36} />
        </AvatarColumn>
        <Body>
          <Skeleton width="35%" height={20} />
          <Skeleton width="90%" height={18} />
          <Skeleton width="70%" height={18} />
        </Body>
      </Root>
    );
  }

  const author = post.qortalMetadata.name;
  const fileAttachments = attachments.filter(
    (attachment) => !isVideoAttachment(attachment)
  );
  const videoAttachments = attachments.filter(isVideoAttachment);
  const canExpand = overflowing || expanded;

  return (
    <Root
      data-testid="reply-target"
      data-expanded={expanded ? 'true' : 'false'}
    >
      <AvatarColumn>
        <QortalAvatar
          name={author}
          alt=""
          revRingTap
          sx={{
            width: 40,
            height: 40,
            '@media (max-width: 1000px)': { width: 36, height: 36 },
          }}
        />
        <ThreadLine aria-hidden />
      </AvatarColumn>
      <Body>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'baseline',
            gap: 0.5,
            minWidth: 0,
          }}
        >
          <Typography
            variant="body2"
            fontWeight={700}
            noWrap
            sx={{ minWidth: 0 }}
          >
            <QortalDisplayName name={author} />
          </Typography>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ flexShrink: 0 }}
          >
            · {formatTimestamp(post.qortalMetadata.created)}
          </Typography>
        </Box>
        <Clip
          ref={clipRef}
          $expanded={expanded}
          $faded={!expanded && overflowing}
          data-testid="reply-target-content"
          onClick={() => {
            if (!expanded && overflowing) setExpanded(true);
          }}
        >
          <div ref={innerRef}>
            {content === null ? (
              <>
                <Skeleton width="90%" height={18} />
                <Skeleton width="60%" height={18} />
              </>
            ) : locked ? (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.5,
                  mt: 0.5,
                }}
              >
                <LockOutlinedIcon sx={{ fontSize: 16 }} />
                Encrypted post
              </Typography>
            ) : (
              <>
                {text ? <PostText>{text}</PostText> : null}
                {poll ? (
                  <PollOptions data-testid="reply-target-poll">
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}
                    >
                      <PollOutlinedIcon sx={{ fontSize: 15 }} />
                      Poll
                    </Typography>
                    {poll.options.map((option) => (
                      <PollOption key={option.id}>
                        {pollOptionLabel(option, poll.options)}
                      </PollOption>
                    ))}
                  </PollOptions>
                ) : null}
                {fileAttachments.length > 0 ? (
                  <Box onClick={(event) => event.stopPropagation()}>
                    <PostAttachments attachments={fileAttachments} compact />
                  </Box>
                ) : null}
                <QuotedPostMedia
                  imageUrls={imageUrls}
                  gifs={gifs}
                  videos={content?.videos}
                  attachmentVideos={videoAttachments}
                  groupId={content?.groupId}
                  post={backgroundVideoPostContext(post)}
                />
              </>
            )}
          </div>
        </Clip>
        {canExpand ? (
          <Toggle
            type="button"
            data-testid="reply-target-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((open) => !open)}
          >
            {expanded ? 'Show less' : 'Show full post'}
            {expanded ? (
              <ExpandLessIcon sx={{ fontSize: 18 }} />
            ) : (
              <ExpandMoreIcon sx={{ fontSize: 18 }} />
            )}
          </Toggle>
        ) : null}
      </Body>
    </Root>
  );
}
