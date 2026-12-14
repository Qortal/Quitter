import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Skeleton,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorder';
import FavoriteIcon from '@mui/icons-material/Favorite';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import { EnumCollisionStrength, showError, useGlobal } from 'qapp-core';
import { usePhoneLayout } from '../hooks/usePhoneLayout';
import { useDialogSwipeBack } from '../hooks/useSwipeBack';
import {
  fetchSubwireArticleBody,
  isSubwireTestCopy,
  openSubwireArticle,
  resolveSubwireArticleMedia,
  type SubwireArticleBody,
  type SubwireArticleMediaRef,
  type SubwireArticleRef,
  type SubwirePlayableVideo,
} from '../utils/subwireLinks';
import type { PostAttachment } from '../utils/qdnAttachments';
import { openContentLink } from '../utils/openContentLink';
import { tqc1Subjects } from '../utils/tqc1';
import {
  OpenInSubwireLabel,
  SUBWIRE_ACCENT,
  SubwireAvatar,
  SubwireTestLabel,
} from './SubwireAvatar';
import {
  Tqc1CommentsButton,
  type Tqc1CommentsTarget,
} from './tqc1/Tqc1CommentsButton';
import {
  ComposerConversationContext,
  PostThreadContext,
} from '../hooks/usePostThread';

const InlinePostVideo = lazy(() =>
  import('./InlinePostVideo').then((module) => ({
    default: module.InlinePostVideo,
  }))
);
const ThemedAudioPlayer = lazy(() =>
  import('./ThemedAudioPlayer').then((module) => ({
    default: module.ThemedAudioPlayer,
  }))
);
import {
  collectReactionUsers,
  type ReactionUser,
} from '../hooks/reactionUsers';
import { LikedBy } from './LikedBy';
import {
  publishSubwireLike,
  removeSubwireLike,
  subwireLikeIdentifier,
} from '../utils/subwireLikes';
import { useQortalFullScreen } from '../hooks/useQortalFullScreen';
import { showFailure } from '../utils/showFailure';

function ArticleHtml({ html }: { html: string }) {
  const { auth } = useGlobal();
  const address = (auth as { address?: string } | null)?.address;
  // Hub blocks a Q-App's own new windows, so every link goes through Torq.
  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const link = (event.target as Element).closest?.('a[href]');
    if (!link || !event.currentTarget.contains(link)) return;
    event.preventDefault();
    event.stopPropagation();
    void openContentLink(link.getAttribute('href') || '', address);
  };

  return (
    <Box
      className="torq-subwire-article"
      onClick={onClick}
      sx={{
        color: 'text.primary',
        fontSize: 17,
        lineHeight: 1.65,
        overflowWrap: 'anywhere',
        '& h1, & h2, & h3, & h4, & h5, & h6': {
          fontWeight: 750,
          lineHeight: 1.25,
          mt: 2.2,
          mb: 0.8,
        },
        '& h1': { fontSize: 28 },
        '& h2': { fontSize: 22 },
        '& h3': { fontSize: 18 },
        '& h4': { fontSize: 17 },
        '& h5': { fontSize: 15 },
        '& h6': { color: 'text.secondary', fontSize: 15 },
        '& p': { my: 1.1 },
        '& hr': {
          border: 0,
          borderTop: '1px solid',
          borderColor: 'divider',
          my: 2.4,
        },
        '& img': {
          borderRadius: '8px',
          display: 'block',
          height: 'auto',
          maxWidth: '100%',
          my: 1.4,
        },
        '& a': {
          color: 'primary.main',
          cursor: 'pointer',
          fontWeight: 600,
          textDecoration: 'underline',
          textDecorationThickness: '1px',
          textUnderlineOffset: '3px',
          overflowWrap: 'anywhere',
          '&:hover': { textDecorationThickness: '2px' },
          '&:focus-visible': {
            borderRadius: '2px',
            outline: '2px solid',
            outlineColor: 'primary.main',
            outlineOffset: '2px',
          },
        },
        '& blockquote': {
          borderLeft: '3px solid',
          borderColor: 'divider',
          color: 'text.secondary',
          m: 0,
          my: 1.4,
          pl: 1.5,
        },
        '& ul, & ol': { my: 1, pl: 2.4 },
        '& li ul, & li ol': { my: 0.4 },
        // A task item shows its box (☐ or ☑) in place of the bullet.
        '& li[data-task]': { listStyle: 'none' },
        '& pre': {
          bgcolor: 'action.hover',
          borderRadius: '8px',
          overflow: 'auto',
          p: 1.2,
        },
        '& code': { fontSize: '0.92em' },
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function ArticleMedia({
  media,
  groupId,
}: {
  media: SubwireArticleMediaRef[];
  groupId?: number;
}) {
  const [videos, setVideos] = useState<SubwirePlayableVideo[]>([]);
  const [audios, setAudios] = useState<PostAttachment[]>([]);
  const [loading, setLoading] = useState(media.length > 0);

  useEffect(() => {
    if (media.length === 0) {
      setVideos([]);
      setAudios([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void resolveSubwireArticleMedia(media, groupId).then((next) => {
      if (cancelled) return;
      setVideos(next.videos);
      setAudios(next.audios);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [groupId, media]);

  if (!loading && videos.length === 0 && audios.length === 0) return null;

  const openAudios = audios.filter((audio) => !audio.key || !audio.iv);
  const encryptedAudios = audios.filter((audio) => audio.key && audio.iv);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, mt: 2 }}>
      {loading ? (
        <Skeleton
          aria-label="Loading article media"
          height={180}
          sx={{ borderRadius: '10px' }}
          variant="rectangular"
        />
      ) : null}
      {videos.map((video) => (
        <Suspense
          key={`${video.resource.service}:${video.resource.identifier}`}
          fallback={null}
        >
          <InlinePostVideo
            title={video.title}
            poster={video.poster}
            filename={video.filename}
            resource={video.resource}
            encryption={video.encryption}
          />
        </Suspense>
      ))}
      {encryptedAudios.map((audio) => (
        <Suspense key={`${audio.service}:${audio.identifier}`} fallback={null}>
          <InlinePostVideo
            title={audio.title || audio.filename}
            filename={audio.filename}
            resource={{
              name: audio.name,
              service: audio.service,
              identifier: audio.identifier,
            }}
            encryption={{
              encryptionType: 'streamed-v1',
              key: audio.key || '',
              iv: audio.iv || '',
              mimeType: audio.mimeType,
            }}
          />
        </Suspense>
      ))}
      {openAudios.length > 0 ? (
        <Suspense fallback={null}>
          <ThemedAudioPlayer tracks={openAudios} />
        </Suspense>
      ) : null}
    </Box>
  );
}

type ArticleLikeRow = {
  name?: string;
  created?: number;
  updated?: number;
  qortalMetadata?: {
    name?: string;
    created?: number;
    updated?: number;
  };
};

function articleLikers(rows: unknown): ReactionUser[] {
  const list = Array.isArray(rows) ? (rows as ArticleLikeRow[]) : [];
  return collectReactionUsers(
    list.map((row) => ({
      name: row?.name || row?.qortalMetadata?.name || '',
      created: row?.created || row?.qortalMetadata?.created,
      updated: row?.updated || row?.qortalMetadata?.updated,
    }))
  );
}

function withLiker(likers: ReactionUser[], userName: string): ReactionUser[] {
  if (likers.some((liker) => liker.userName === userName)) return likers;
  return [{ userName, timestamp: Date.now() }, ...likers];
}

function withoutLiker(
  likers: ReactionUser[],
  userName: string
): ReactionUser[] {
  return likers.filter((liker) => liker.userName !== userName);
}

function ArticleLike({
  articleId,
  author,
  onUserClick,
}: {
  articleId: string;
  author: string;
  onUserClick?: (userName: string) => void;
}) {
  const { auth, identifierOperations, lists } = useGlobal();
  const hashString = identifierOperations?.hashString;
  const fetchLikes = lists?.fetchResourcesResultsOnly;
  const deleteResource = lists?.deleteResource;
  const [liked, setLiked] = useState(false);
  const [likers, setLikers] = useState<ReactionUser[]>([]);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const edited = useRef(false);
  const own = Boolean(auth?.name && auth.name === author);

  useEffect(() => {
    let cancelled = false;
    edited.current = false;
    setLiked(false);
    setLikers([]);
    setReady(false);
    if (!hashString || !fetchLikes) {
      setReady(true);
      return;
    }
    void (async () => {
      const identifier = await subwireLikeIdentifier(
        hashString,
        articleId,
        EnumCollisionStrength.HIGH
      );
      if (!identifier || cancelled) {
        if (!cancelled) setReady(true);
        return;
      }
      try {
        const rows = await fetchLikes({
          identifier,
          service: 'DOCUMENT',
          limit: 0,
        });
        if (cancelled || edited.current) return;
        const next = articleLikers(rows);
        setLikers(next);
        setLiked(
          Boolean(
            auth?.name && next.some((liker) => liker.userName === auth.name)
          )
        );
      } catch {
        /* The heart still works; the list stays empty until a retry. */
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [articleId, auth?.name, fetchLikes, hashString]);

  const toggle = async () => {
    if (!auth?.name) {
      showError('Sign in with a Qortal name to like an article.');
      return;
    }
    if (own) {
      showError("You can't like your own article");
      return;
    }
    if (!hashString || busy) return;
    const next = !liked;
    const previous = likers;
    edited.current = true;
    setLiked(next);
    setLikers(
      next ? withLiker(previous, auth.name) : withoutLiker(previous, auth.name)
    );
    setBusy(true);
    try {
      if (next) {
        await publishSubwireLike(
          articleId,
          auth.name,
          hashString,
          EnumCollisionStrength.HIGH
        );
      } else if (deleteResource) {
        await removeSubwireLike(
          articleId,
          auth.name,
          hashString,
          EnumCollisionStrength.HIGH,
          deleteResource
        );
      }
    } catch (error) {
      setLiked(!next);
      setLikers(previous);
      showFailure(error, "Couldn't save your like. Try again.", 'Article like');
    } finally {
      setBusy(false);
    }
  };

  return (
    <LikedBy
      count={likers.length}
      likers={likers}
      isLoading={!ready}
      accent={liked}
      inModal
      onUserClick={onUserClick}
    >
      <IconButton
        aria-label={liked ? 'Unlike article' : 'Like article'}
        aria-pressed={liked}
        disabled={own || !ready || busy}
        onClick={(event) => {
          event.stopPropagation();
          void toggle();
        }}
        sx={{
          color: liked ? 'error.main' : 'text.secondary',
          '[data-reaction-users]:hover &': {
            backgroundColor: 'transparent',
          },
        }}
      >
        {liked ? (
          <FavoriteIcon sx={{ color: 'error.main' }} />
        ) : (
          <FavoriteBorderIcon />
        )}
      </IconButton>
    </LikedBy>
  );
}

export function SubwireArticleReader({
  open,
  article,
  onClose,
  onUserClick,
}: {
  open: boolean;
  article: SubwireArticleRef | null;
  onClose: () => void;
  onUserClick?: (userName: string) => void;
}) {
  const phone = usePhoneLayout();
  // An article reads on the whole screen of a phone in Qortal GO, and
  // Android Back closes it.
  useQortalFullScreen(open, onClose);
  // On a phone, swipe it off to the right, or in from the right edge.
  const swipeRef = useDialogSwipeBack(open && phone, onClose);
  const [body, setBody] = useState<SubwireArticleBody | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>(
    'loading'
  );

  useEffect(() => {
    if (!open || !article) return;
    let cancelled = false;
    setState('loading');
    void fetchSubwireArticleBody(article).then((next) => {
      if (cancelled) return;
      setBody(next);
      setState(next ? 'ready' : 'missing');
    });
    return () => {
      cancelled = true;
    };
  }, [article, open]);

  // A public article's Torq Standard thread. A group article has none, even
  // when it unlocks here: comments are public.
  const isPublic = Boolean(body && !body.locked && body.groupId == null);
  const bodyName = body?.name ?? '';
  const bodyIdentifier = body?.identifier ?? '';
  const bodyTitle = body?.title ?? '';
  // Its author can be tipped from the comments, unless the viewer is them.
  const viewer = useGlobal()?.auth?.name ?? '';
  const author = body?.author || bodyName;
  const comments = useMemo<Tqc1CommentsTarget | null>(
    () =>
      isPublic
        ? {
            subject: tqc1Subjects.qdn('DOCUMENT', bodyName, bodyIdentifier),
            subjectPublisher: bodyName,
            title: bodyTitle,
            tip:
              author.toLowerCase() === viewer.toLowerCase()
                ? null
                : { app: 'subwire', article: bodyIdentifier, author },
          }
        : null,
    [author, bodyIdentifier, bodyName, bodyTitle, isPublic, viewer]
  );

  const openOutside = useCallback(() => {
    if (!article) return;
    void openSubwireArticle(article.url).catch((error) => {
      console.error('Failed to open SubWire article:', error);
    });
  }, [article]);

  return (
    <Dialog
      ref={swipeRef}
      open={open}
      onClose={onClose}
      fullScreen={phone}
      fullWidth
      maxWidth="md"
      scroll="paper"
      aria-label="Article"
      slotProps={{
        paper: {
          sx: {
            display: 'flex',
            flexDirection: 'column',
            maxHeight: phone ? '100%' : 'calc(100% - 32px)',
            overflow: 'hidden',
          },
        },
      }}
    >
      <DialogTitle
        sx={{
          alignItems: 'center',
          display: 'flex',
          flexShrink: 0,
          gap: 1,
          justifyContent: 'space-between',
        }}
      >
        <Box sx={{ alignItems: 'center', display: 'flex', gap: 1 }}>
          <SubwireAvatar />
          <Typography component="span" sx={{ fontSize: 16, fontWeight: 750 }}>
            SubWire
          </Typography>
          {article && isSubwireTestCopy(article.app) ? (
            <SubwireTestLabel app={article.app} />
          ) : null}
        </Box>
        <IconButton
          aria-label="Close article"
          onClick={onClose}
          data-close-x="plain"
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent
        sx={{
          flex: '1 1 auto',
          minHeight: 0,
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          // It scrolls up and down; a sideways swipe closes it on a phone.
          touchAction: 'pan-y pinch-zoom',
          px: { xs: 2, sm: 4 },
          pb: 4,
        }}
      >
        {state === 'loading' && (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
            <CircularProgress aria-label="Loading article" />
          </Box>
        )}
        {state === 'missing' && (
          <Typography sx={{ py: 4 }}>
            This article could not be loaded.
          </Typography>
        )}
        {state === 'ready' && body && (
          <Box sx={{ maxWidth: 720, mx: 'auto' }}>
            {body.coverImage ? (
              <Box
                alt=""
                component="img"
                src={body.coverImage}
                sx={{
                  borderRadius: '10px',
                  display: 'block',
                  maxHeight: 360,
                  objectFit: 'cover',
                  width: '100%',
                }}
              />
            ) : null}
            <Typography
              component="h1"
              sx={{
                fontSize: { xs: 26, sm: 32 },
                fontWeight: 800,
                lineHeight: 1.2,
                mt: 2,
              }}
            >
              {body.title}
            </Typography>
            <Typography sx={{ color: 'text.secondary', mt: 0.8 }}>
              {body.author}
            </Typography>
            {body.subtitle ? (
              <Typography sx={{ fontSize: 18, mt: 1.4 }}>
                {body.subtitle}
              </Typography>
            ) : null}
            <Box
              sx={{
                alignItems: 'center',
                display: 'flex',
                flexWrap: 'wrap',
                gap: 1,
                mt: 1,
              }}
            >
              <ArticleLike
                articleId={body.identifier}
                author={body.author}
                onUserClick={onUserClick}
              />
              {comments ? (
                // The reader stands on its own: its pill always opens the
                // comments, in the composer and in a post that carries them.
                <ComposerConversationContext.Provider value={null}>
                  <PostThreadContext.Provider value={null}>
                    <Tqc1CommentsButton
                      target={comments}
                      accent={SUBWIRE_ACCENT}
                      inModal
                    />
                  </PostThreadContext.Provider>
                </ComposerConversationContext.Provider>
              ) : null}
            </Box>
            {body.locked ? (
              <Box sx={{ mt: 2 }}>
                <Typography>
                  This article is for subscribers. Open it in Subwire to read
                  it.
                </Typography>
                <Button
                  aria-label="Open in Subwire"
                  endIcon={<OpenInNewRoundedIcon />}
                  onClick={openOutside}
                  sx={{ mt: 1.5, textTransform: 'none' }}
                  variant="outlined"
                >
                  <OpenInSubwireLabel />
                </Button>
              </Box>
            ) : (
              <Box sx={{ mt: 1 }}>
                <ArticleMedia media={body.media} groupId={body.groupId} />
                <ArticleHtml html={body.html} />
              </Box>
            )}
          </Box>
        )}
      </DialogContent>
    </Dialog>
  );
}
