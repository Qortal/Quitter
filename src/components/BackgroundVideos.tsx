import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Box,
  Button,
  Dialog,
  IconButton,
  LinearProgress,
  TextField,
  Typography,
} from '@mui/material';
import { styled } from '@mui/system';
import CloseIcon from '@mui/icons-material/Close';
import { LikeHeart } from './LikeHeart';
import PlayCircleOutlineIcon from '@mui/icons-material/PlayCircleOutline';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import AudioFileIcon from '@mui/icons-material/AudioFile';
import FolderZipIcon from '@mui/icons-material/FolderZip';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import RepeatIcon from '@mui/icons-material/Repeat';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import {
  dismissToast,
  formatTimestamp,
  showError,
  showLoading,
  showSuccess,
  useGlobal,
  usePublish,
  useResourceStatus,
  type Service,
} from 'qapp-core';
import { TorqVideoPlayer } from './TorqVideoPlayer';
import { PdfPreviewDialog } from './PdfPreviewDialog';
import { TextPreviewDialog } from './TextPreviewDialog';
import { ImageViewer } from './ImageViewer';
import { ThemedAudioPlayer } from './ThemedAudioPlayer';
import { saveQdnFile } from '../utils/saveQdnFile';
import { qdnArbitraryUrl } from '../utils/qdnAttachments';
import { visiblePostText } from '../utils/quitterCompat';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';
import type { PostData } from './Post';
import {
  backgroundVideosAtom,
  openBackgroundVideoIdAtom,
} from '../state/global/backgroundVideos';
import {
  bumpLikeBurst,
  commitLikeAfterAccept,
  likeBurstAtom,
  optimisticLikesAtom,
  setOptimisticLike,
} from '../state/global/likes';
import {
  addOptimisticReply,
  confirmOptimisticReply,
  createOptimisticReply,
  optimisticRepliesAtom,
  removeOptimisticReply,
} from '../state/global/optimisticReplies';
import { useHasLiked } from '../hooks/useHasLiked';
import { useHasReposted } from '../hooks/useHasReposted';
import { useLikes } from '../hooks/useLikes';
import { useReposts } from '../hooks/useReposts';
import { useUnrepost } from '../hooks/useUnrepost';
import { useDidTurnOff } from './Vanish';
import {
  repostBusyAtom,
  setOptimisticRepost,
  optimisticRepostsAtom,
} from '../state/global/reposts';
import {
  likePost,
  publishReply,
  publishRepost,
  unlikePost,
} from '../utils/postQdn';
import {
  backgroundVideoStatusLabel,
  patchBackgroundVideo,
  type BackgroundVideo,
  type BackgroundVideoPost,
  type ParkedKind,
} from '../utils/backgroundVideos';

function parkedKind(entry: BackgroundVideo): ParkedKind {
  return entry.kind || 'video';
}

/** Archives and other files have no viewer; opening one saves it. */
function savesOnOpen(kind: ParkedKind): boolean {
  return kind === 'archive' || kind === 'other';
}

function ParkedKindIcon({ kind }: { kind: ParkedKind }) {
  const sx = { fontSize: 40, color: 'rgba(255, 255, 255, 0.82)' };
  if (kind === 'pdf') return <PictureAsPdfIcon sx={sx} />;
  if (kind === 'audio') return <AudioFileIcon sx={sx} />;
  if (kind === 'archive') return <FolderZipIcon sx={sx} />;
  if (kind === 'image') return <ImageOutlinedIcon sx={sx} />;
  if (kind === 'text') return <DescriptionOutlinedIcon sx={sx} />;
  return <InsertDriveFileOutlinedIcon sx={sx} />;
}

const Stack = styled('div', {
  shouldForwardProp: (prop) => prop !== '$compact',
})<{ $compact?: boolean }>(({ theme, $compact }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing($compact ? 0.75 : 1),
  marginBottom: $compact ? 0 : theme.spacing(2),
  maxHeight: $compact
    ? 'none'
    : 'min(320px, calc(var(--torq-app-height) - 240px))',
  overflowY: $compact ? 'visible' : 'auto',
  flexShrink: 0,
  ...($compact
    ? {
        '@media (max-width: 1000px)': {
          minWidth: 0,
          maxWidth: '100%',
        },
      }
    : {}),
}));

const Rail = styled('div', {
  shouldForwardProp: (prop) => prop !== '$compact',
})<{ $compact?: boolean }>(({ theme, $compact }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing($compact ? 0.75 : 1),
  minWidth: 0,
  ...($compact
    ? {
        '@media (max-width: 1000px)': {
          flexDirection: 'row',
          alignItems: 'stretch',
          width: 'max-content',
          maxWidth: '100%',
          overflowX: 'auto',
          overflowY: 'hidden',
          overscrollBehaviorX: 'contain',
          WebkitOverflowScrolling: 'touch',
          scrollSnapType: 'x mandatory',
          touchAction: 'pan-x',
        },
      }
    : {}),
}));

const Card = styled('div', {
  shouldForwardProp: (prop) => prop !== '$dock',
})<{ $dock?: boolean }>(({ theme, $dock }) => ({
  position: 'relative',
  borderRadius: theme.spacing(2),
  border: `1px solid ${theme.palette.divider}`,
  backgroundColor: theme.palette.background.paper,
  overflow: 'hidden',
  ...($dock
    ? {
        '@media (max-width: 1000px)': {
          flex: '0 0 160px',
          width: 160,
          scrollSnapAlign: 'start',
        },
      }
    : {}),
}));

const OpenButton = styled('button')({
  appearance: 'none',
  display: 'block',
  width: '100%',
  padding: 0,
  border: 0,
  background: 'transparent',
  color: 'inherit',
  textAlign: 'left',
  cursor: 'pointer',
});

const Poster = styled('div')({
  position: 'relative',
  width: '100%',
  aspectRatio: '16 / 9',
  background: '#111',
});

const NarrowDock = styled('div', {
  shouldForwardProp: (prop) => prop !== '$chromeVisible',
})<{ $chromeVisible?: boolean }>(({ theme, $chromeVisible = true }) => ({
  display: 'none',
  '@media (max-width: 1300px)': {
    display: 'flex',
    flexDirection: 'column',
    position: 'fixed',
    right: 12,
    bottom: 16,
    width: 220,
    maxHeight: '42vh',
    overflowY: 'auto',
    zIndex: 30,
    padding: theme.spacing(1),
    borderRadius: theme.spacing(2),
    backgroundColor: theme.palette.background.paper,
    border: `1px solid ${theme.palette.divider}`,
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.28)',
  },
  '@media (max-width: 1000px)': {
    left: 12,
    right: 'auto',
    width: 'max-content',
    maxWidth: 'calc(100vw - 24px)',
    maxHeight: 'none',
    overflow: 'hidden',
    bottom: 'calc(72px + var(--torq-safe-bottom))',
    zIndex: 40,
    transform: $chromeVisible
      ? 'translateY(0)'
      : 'translateY(calc(var(--torq-mobile-nav-height) + 12px))',
    transition: 'transform 0.28s cubic-bezier(0.4, 0, 0.2, 1)',
    padding: theme.spacing(0.75),
    // A second parked clip stretches the tray across the screen so the row
    // can scroll sideways instead of stacking off the bottom.
    '&:has([data-testid="background-video-rail"] > :nth-of-type(2))': {
      // Stay clear of the 56px post button (16px from the right edge).
      right: 'calc(16px + 56px + 12px)',
      width: 'auto',
      '[data-testid="background-video-rail"]': {
        width: '100%',
        minWidth: 0,
      },
    },
  },
}));

function VideoFetchJob({ video }: { video: BackgroundVideo }) {
  const setVideos = useSetAtom(backgroundVideosAtom);
  const resource = useResourceStatus({
    resource: {
      name: video.name,
      service: video.service as Service,
      identifier: video.identifier,
    },
    filename: video.filename,
    isGlobal: true,
  });

  useEffect(() => {
    setVideos((current) => {
      const existing = current.find((entry) => entry.id === video.id);
      if (
        !existing ||
        (existing.status === resource.status &&
          existing.percent === resource.percentLoaded)
      ) {
        return current;
      }
      return patchBackgroundVideo(current, video.id, {
        status: resource.status,
        percent: resource.percentLoaded,
      });
    });
  }, [resource.percentLoaded, resource.status, setVideos, video.id]);

  return null;
}

export function BackgroundVideoFetcher() {
  const videos = useAtomValue(backgroundVideosAtom);
  return (
    <>
      {videos.map((video) => (
        <VideoFetchJob key={video.id} video={video} />
      ))}
    </>
  );
}

export function BackgroundVideoStack({
  compact = false,
}: {
  compact?: boolean;
}) {
  const videos = useAtomValue(backgroundVideosAtom);
  const setVideos = useSetAtom(backgroundVideosAtom);
  const setOpenId = useSetAtom(openBackgroundVideoIdAtom);

  if (videos.length === 0) return null;

  return (
    <Stack
      $compact={compact}
      data-compact={compact ? 'true' : 'false'}
      data-testid="background-video-stack"
    >
      {compact ? null : (
        <Typography fontWeight={750} sx={{ fontSize: 15, px: 0.5 }}>
          {videos.every((entry) => parkedKind(entry) === 'video')
            ? 'Videos'
            : 'Media'}
        </Typography>
      )}
      <Rail $compact={compact} data-testid="background-video-rail">
        {videos.map((video) => {
          const ready = video.status === 'READY';
          const percent = Number.isFinite(video.percent)
            ? Math.max(0, Math.min(100, video.percent))
            : 0;
          const failed =
            video.status === 'FAILED_TO_DOWNLOAD' ||
            video.status === 'NOT_PUBLISHED';
          const fetching = !ready && !failed;
          const kind = parkedKind(video);
          const label = backgroundVideoStatusLabel(video.status, percent, kind);
          const open = () => {
            if (!savesOnOpen(kind) || !video.attachment) {
              setOpenId(video.id);
              return;
            }
            const attachment = video.attachment;
            void saveQdnFile(attachment)
              .then(() => {
                showSuccess('Saved');
                setVideos((current) =>
                  current.filter((entry) => entry.id !== video.id)
                );
              })
              .catch((error) => {
                showError(
                  error instanceof Error ? error.message : 'Could not save file'
                );
              });
          };
          return (
            <Card
              key={video.id}
              $dock={compact}
              data-testid={`background-video-${video.id}`}
            >
              <IconButton
                aria-label={`Dismiss ${video.title}`}
                size="small"
                onClick={() => {
                  setVideos((current) =>
                    current.filter((entry) => entry.id !== video.id)
                  );
                  setOpenId((openId) => (openId === video.id ? null : openId));
                }}
                sx={{
                  position: 'absolute',
                  top: 4,
                  right: 4,
                  zIndex: 1,
                  color: '#fff',
                  backgroundColor: 'rgba(0, 0, 0, 0.45)',
                }}
              >
                <CloseIcon fontSize="small" />
              </IconButton>
              <OpenButton
                type="button"
                aria-label={
                  ready
                    ? `${kind === 'video' || kind === 'audio' ? 'Play' : savesOnOpen(kind) ? 'Save' : 'Open'} ${video.title}`
                    : label
                }
                onClick={open}
              >
                <Poster>
                  {!video.poster &&
                  kind !== 'video' &&
                  !(ready && kind === 'audio') ? (
                    <Box
                      sx={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <ParkedKindIcon kind={kind} />
                    </Box>
                  ) : null}
                  {video.poster ? (
                    <Box
                      component="img"
                      alt=""
                      src={video.poster}
                      sx={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        display: 'block',
                      }}
                    />
                  ) : null}
                  {ready && (kind === 'video' || kind === 'audio') ? (
                    <PlayCircleOutlineIcon
                      sx={{
                        position: 'absolute',
                        top: '50%',
                        left: '50%',
                        transform: 'translate(-50%, -50%)',
                        fontSize: 42,
                        color: 'rgba(255, 255, 255, 0.92)',
                      }}
                    />
                  ) : null}
                  {fetching ? (
                    <Box
                      sx={{
                        position: 'absolute',
                        left: 0,
                        right: 0,
                        bottom: 0,
                        px: 1.25,
                        pt: 3,
                        pb: 1,
                        background:
                          'linear-gradient(transparent, rgba(0, 0, 0, 0.78))',
                      }}
                    >
                      <Typography
                        sx={{
                          color: '#fff',
                          fontSize: 12,
                          fontWeight: 700,
                          mb: 0.5,
                        }}
                      >
                        {label}
                      </Typography>
                      <LinearProgress
                        aria-label={label}
                        variant={percent > 0 ? 'determinate' : 'indeterminate'}
                        value={percent > 0 ? percent : undefined}
                        sx={{
                          height: 6,
                          borderRadius: 99,
                          backgroundColor: 'rgba(255, 255, 255, 0.28)',
                          '& .MuiLinearProgress-bar': { borderRadius: 99 },
                        }}
                      />
                    </Box>
                  ) : null}
                </Poster>
                <Box sx={{ px: 1.25, py: 1 }}>
                  <Typography
                    sx={{
                      fontSize: 13,
                      fontWeight: 700,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {video.title}
                  </Typography>
                  {!fetching ? (
                    <Typography
                      sx={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: ready ? 'primary.main' : 'text.secondary',
                      }}
                    >
                      {label}
                    </Typography>
                  ) : null}
                </Box>
              </OpenButton>
            </Card>
          );
        })}
      </Rail>
    </Stack>
  );
}

function postDataFromContext(post: BackgroundVideoPost): PostData {
  return {
    data: {
      text: post.text,
      timestamp: post.created || Date.now(),
      name: post.authorName,
      ...(post.images
        ? { images: post.images as PostData['data']['images'] }
        : {}),
      ...(post.videos
        ? { videos: post.videos as PostData['data']['videos'] }
        : {}),
      ...(post.repostMetadata ? { repostMetadata: post.repostMetadata } : {}),
      ...(post.groupId ? { groupId: post.groupId } : {}),
    },
    qortalMetadata: {
      name: post.replyToName,
      identifier: post.replyToIdentifier,
      service: post.service as PostData['qortalMetadata']['service'],
      created: post.created || Date.now(),
    },
    ...(post.reposterName ? { reposterName: post.reposterName } : {}),
  };
}

function VideoPostActions({ post }: { post: BackgroundVideoPost }) {
  const { auth, identifierOperations, lists } = useGlobal();
  const { publishMultipleResources } = usePublish();
  const setOptimisticLikes = useSetAtom(optimisticLikesAtom);
  const setLikeBursts = useSetAtom(likeBurstAtom);
  const setOptimisticReplies = useSetAtom(optimisticRepliesAtom);
  const setOptimisticReposts = useSetAtom(optimisticRepostsAtom);
  const unrepost = useUnrepost();
  const repostBusy = useAtomValue(repostBusyAtom)[post.replyToIdentifier];
  const likeGeneration = useRef(new Map<string, number>());
  const likeQueue = useRef(new Map<string, Promise<void>>());
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmRepost, setConfirmRepost] = useState(false);
  const { hasLiked } = useHasLiked(post.likeIdentifier, true);
  const likeBurst = useAtomValue(likeBurstAtom)[post.likeIdentifier] ?? 0;
  const { count: likeCount } = useLikes(post.likeIdentifier, true);
  const { hasReposted, repostResource } = useHasReposted(
    post.replyToIdentifier,
    post.authorName,
    true
  );
  const repostRelease = useDidTurnOff(hasReposted);
  const { count: repostCount } = useReposts(
    post.replyToIdentifier,
    post.authorName,
    true
  );
  const signedIn = Boolean(auth?.name);
  const ownContent =
    auth?.name === post.authorName || auth?.name === post.replyToName;
  const cannotLike = !signedIn || auth?.name === post.authorName;
  const cannotRepost =
    !signedIn || ownContent || hasReposted || Boolean(post.groupId);
  const canUnrepost = signedIn && hasReposted && !post.groupId && !repostBusy;

  const toggleLike = () => {
    if (!auth?.name || cannotLike) {
      if (!auth?.name) showError('You must be logged in to like a post');
      return;
    }
    const postId = post.likeIdentifier;
    const userName = auth.name;
    const wantLiked = !hasLiked;
    const generation = (likeGeneration.current.get(postId) ?? 0) + 1;
    likeGeneration.current.set(postId, generation);
    const previous = likeQueue.current.get(postId) ?? Promise.resolve();
    const run = previous
      .catch(() => undefined)
      .then(async () => {
        try {
          await commitLikeAfterAccept({
            wantLiked,
            publishLike: () =>
              likePost(
                postId,
                identifierOperations,
                userName,
                lists.addNewResources
              ),
            publishUnlike: () =>
              unlikePost(
                postId,
                identifierOperations,
                userName,
                lists.deleteResource
              ),
            commit: (liked) => {
              if (likeGeneration.current.get(postId) !== generation) return;
              setOptimisticLikes((current) =>
                setOptimisticLike(current, { postId, userName, liked })
              );
              if (liked) {
                setLikeBursts((current) => bumpLikeBurst(current, postId));
              }
            },
          });
        } catch (error) {
          if (likeGeneration.current.get(postId) !== generation) return;
          showError(
            error instanceof Error
              ? error.message
              : 'Failed to like/unlike post. Please try again.'
          );
        }
      });
    likeQueue.current.set(
      postId,
      run.then(
        () => undefined,
        () => undefined
      )
    );
  };

  const repost = async () => {
    if (!auth?.name || cannotRepost) {
      if (!auth?.name) showError('A Qortal name is required to repost');
      return;
    }
    setConfirmRepost(false);
    let loadId: string | undefined;
    try {
      loadId = showLoading('Reposting...');
      const publishedRepostId = await publishRepost({
        identifierOperations,
        addNewResources: lists.addNewResources,
        userName: auth.name,
        originalPost: postDataFromContext(post),
      });
      setOptimisticReposts((current) =>
        setOptimisticRepost(current, {
          postId: post.replyToIdentifier,
          userName: auth.name,
          reposted: true,
          resource: { name: auth.name, identifier: publishedRepostId },
        })
      );
      showSuccess('Reposted successfully!');
    } catch (error) {
      showError(
        error instanceof Error
          ? error.message
          : 'Failed to repost. Please try again.'
      );
    } finally {
      if (loadId) dismissToast(loadId);
    }
  };

  const sendReply = async (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    if (!auth?.name) {
      showError('A Qortal name is required to publish');
      return;
    }
    setSending(true);
    let loadId: string | undefined;
    const optimistic = createOptimisticReply({
      parentId: post.replyToIdentifier,
      parentName: post.replyToName,
      userName: auth.name,
      text,
    });
    setOptimisticReplies((list) => addOptimisticReply(list, optimistic));
    try {
      loadId = showLoading('Publishing your reply...');
      const identifier = await publishReply({
        text,
        media: [],
        identifierOperations,
        addNewResources: lists.addNewResources,
        userName: auth.name,
        replyToPostIdentifier: post.replyToIdentifier,
        replyToPostName: post.replyToName,
        publishMultipleResources,
        groupId: post.groupId,
      });
      setOptimisticReplies((list) =>
        confirmOptimisticReply(list, optimistic.id, identifier)
      );
      setDraft('');
      showSuccess('Reply published successfully!');
    } catch (error) {
      setOptimisticReplies((list) =>
        removeOptimisticReply(list, optimistic.id)
      );
      showError(
        error instanceof Error
          ? error.message
          : 'Failed to publish reply. Please try again.'
      );
    } finally {
      if (loadId) dismissToast(loadId);
      setSending(false);
    }
  };

  return (
    <Box
      data-testid="background-video-actions"
      sx={{
        flexShrink: 0,
        borderTop: 1,
        borderColor: 'divider',
        px: 2,
        pt: 1,
        pb: 1.5,
        bgcolor: 'background.paper',
      }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 1 }}>
        <IconButton
          aria-label={hasLiked ? 'Unlike' : 'Like'}
          aria-pressed={hasLiked}
          disabled={cannotLike}
          onClick={toggleLike}
          color={hasLiked ? 'error' : 'default'}
          size="small"
        >
          <LikeHeart liked={hasLiked} burst={likeBurst} />
        </IconButton>
        {likeCount > 0 ? (
          <Typography variant="body2" color="text.secondary">
            {likeCount}
          </Typography>
        ) : null}
        {post.groupId ? null : (
          <>
            <IconButton
              aria-label={hasReposted ? 'Unrepost' : 'Repost'}
              aria-pressed={hasReposted}
              disabled={!canUnrepost && cannotRepost}
              onClick={() => {
                if (canUnrepost) {
                  void unrepost(post.replyToIdentifier, repostResource);
                  return;
                }
                setConfirmRepost(true);
              }}
              color={hasReposted ? 'primary' : 'default'}
              size="small"
              sx={{ ml: 1 }}
            >
              <RepeatIcon
                fontSize="small"
                sx={
                  repostRelease
                    ? {
                        '@keyframes torqRepostRelease': {
                          '0%': { opacity: 1, transform: 'scale(1)' },
                          '100%': { opacity: 0.35, transform: 'scale(0.82)' },
                        },
                        animation: 'torqRepostRelease 280ms ease',
                      }
                    : undefined
                }
              />
            </IconButton>
            {repostCount > 0 ? (
              <Typography variant="body2" color="text.secondary">
                {repostCount}
              </Typography>
            ) : null}
          </>
        )}
      </Box>
      {confirmRepost ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
          <Typography variant="body2" sx={{ flex: 1 }}>
            Repost this post?
          </Typography>
          <Button size="small" onClick={() => setConfirmRepost(false)}>
            Cancel
          </Button>
          <Button size="small" variant="contained" onClick={repost}>
            Confirm repost
          </Button>
        </Box>
      ) : null}
      <Box
        component="form"
        onSubmit={sendReply}
        sx={{ display: 'flex', gap: 1, alignItems: 'flex-end' }}
      >
        <TextField
          placeholder={signedIn ? 'Write a reply' : 'Sign in to reply'}
          inputProps={{ 'aria-label': 'Write a reply' }}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          disabled={!signedIn || sending}
          multiline
          minRows={2}
          maxRows={4}
          fullWidth
          size="small"
        />
        <Button
          type="submit"
          variant="contained"
          disabled={!signedIn || sending || !draft.trim()}
          sx={{ flexShrink: 0, mb: 0.25 }}
        >
          Reply
        </Button>
      </Box>
    </Box>
  );
}

export function BackgroundVideoDialog() {
  const videos = useAtomValue(backgroundVideosAtom);
  const setVideos = useSetAtom(backgroundVideosAtom);
  const [openId, setOpenId] = useAtom(openBackgroundVideoIdAtom);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const opened = videos.find((entry) => entry.id === openId) || null;
  const file = opened && parkedKind(opened) !== 'video' ? opened : null;
  const video = file ? null : opened;
  const post = video?.post;
  const caption = visiblePostText(post?.text || '', {
    hasEmbeddedVideo: true,
    hasEmbeddedAttachment: true,
    hasEmbeddedGif: true,
  })
    .replace(/@\{([^}]+)\}/g, '@$1')
    .trim();
  const closeVideo = () => {
    const closingId = openId;
    setOpenId(null);
    if (!closingId) return;
    setVideos((current) => current.filter((entry) => entry.id !== closingId));
  };

  if (file) return <ParkedFileViewer entry={file} onClose={closeVideo} />;

  return (
    <Dialog
      open={Boolean(video)}
      onClose={closeVideo}
      maxWidth={false}
      slotProps={{
        paper: {
          sx: {
            width: 'min(720px, calc(100% - 16px))',
            maxHeight: 'calc(100% - 16px)',
            m: 1,
            bgcolor: 'background.paper',
            display: 'flex',
            flexDirection: 'column',
          },
        },
      }}
    >
      {video ? (
        <>
          <Box sx={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 1.25,
                px: 2,
                pt: 1.5,
                pb: 1,
              }}
            >
              {post ? (
                <>
                  <QortalAvatar
                    name={post.authorName}
                    sx={{ width: 40, height: 40 }}
                  />
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography
                      fontWeight={700}
                      sx={{ wordBreak: 'break-word' }}
                    >
                      <QortalDisplayName name={post.authorName} />
                    </Typography>
                    {post.created ? (
                      <Typography variant="caption" color="text.secondary">
                        {formatTimestamp(post.created)}
                      </Typography>
                    ) : null}
                  </Box>
                </>
              ) : (
                <Box sx={{ flex: 1 }} />
              )}
              <IconButton
                aria-label="Close video"
                onClick={closeVideo}
                size="small"
              >
                <CloseIcon />
              </IconButton>
            </Box>
            {post ? (
              <Typography
                data-testid="background-video-post"
                sx={{
                  px: 2,
                  pb: 1.5,
                  whiteSpace: 'pre-wrap',
                  overflowWrap: 'anywhere',
                }}
              >
                {caption || video.title}
              </Typography>
            ) : null}
            <Box
              sx={{
                width: '100%',
                height: 'min(46vh, 420px)',
                bgcolor: '#000',
                flexShrink: 0,
              }}
            >
              <TorqVideoPlayer
                playWhenReady
                resource={video}
                poster={video.poster}
                filename={video.filename}
                encryption={video.encryption}
                videoRef={videoRef}
              />
            </Box>
            {post ? null : (
              <Typography sx={{ fontWeight: 700, px: 2, py: 1.5 }}>
                {video.title}
              </Typography>
            )}
          </Box>
          {post ? <VideoPostActions post={post} /> : null}
        </>
      ) : null}
    </Dialog>
  );
}

/** Opens a parked file in the viewer it would have had in the post. */
function ParkedFileViewer({
  entry,
  onClose,
}: {
  entry: BackgroundVideo;
  onClose: () => void;
}) {
  const attachment = entry.attachment;
  const kind = parkedKind(entry);
  if (!attachment) return null;
  if (kind === 'pdf') {
    return (
      <PdfPreviewDialog
        open
        parkable={false}
        attachment={attachment}
        onClose={onClose}
      />
    );
  }
  if (kind === 'text') {
    return (
      <TextPreviewDialog
        open
        parkable={false}
        attachment={attachment}
        onClose={onClose}
      />
    );
  }
  if (kind === 'image') {
    return (
      <ImageViewer
        open
        images={[
          qdnArbitraryUrl(
            attachment.name,
            attachment.service,
            attachment.identifier,
            { key: attachment.key }
          ),
        ]}
        index={0}
        authorName={attachment.name}
        onClose={onClose}
        onIndexChange={() => undefined}
      />
    );
  }
  if (kind === 'audio') {
    return (
      <Dialog open onClose={onClose} fullWidth maxWidth="sm">
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
            px: 2,
            pt: 1.5,
          }}
        >
          <Typography fontWeight={700} noWrap>
            {entry.title}
          </Typography>
          <IconButton aria-label="Close audio" onClick={onClose} size="small">
            <CloseIcon />
          </IconButton>
        </Box>
        <Box sx={{ p: 2 }}>
          <ThemedAudioPlayer
            parkable={false}
            tracks={[attachment]}
            onSave={(track) => {
              void saveQdnFile(track)
                .then(() => showSuccess('Saved'))
                .catch((error) => {
                  showError(
                    error instanceof Error
                      ? error.message
                      : 'Could not save file'
                  );
                });
            }}
          />
        </Box>
      </Dialog>
    );
  }
  return null;
}

export function BackgroundVideoHost({
  chromeVisible = true,
}: {
  chromeVisible?: boolean;
}) {
  const videos = useAtomValue(backgroundVideosAtom);
  return (
    <>
      <BackgroundVideoFetcher />
      {videos.length > 0 ? (
        <NarrowDock
          $chromeVisible={chromeVisible}
          data-testid="background-video-dock"
        >
          <BackgroundVideoStack compact />
        </NarrowDock>
      ) : null}
      <BackgroundVideoDialog />
    </>
  );
}
