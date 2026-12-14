import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Button,
  Skeleton,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import { useGlobal } from 'qapp-core';
import {
  fetchSubwireArticle,
  findSubwireArticleLinks,
  isSubwireTestCopy,
  openSubwireArticle,
  type SubwireArticlePreview,
  type SubwireArticleRef,
} from '../utils/subwireLinks';
import { tqc1Subjects } from '../utils/tqc1';
import { SubwireArticleReader } from './SubwireArticleReader';
import {
  OpenInSubwireLabel,
  SUBWIRE_ACCENT,
  SubwireAvatar,
  SubwireTestLabel,
} from './SubwireAvatar';
import { isPlainQortalLink } from '../utils/plainQortalLinks';
import { EmbedDismissButton } from './EmbedDismissButton';
import { embedFill } from '../styles/theme/theme';
import { useNearScreen } from './qtube/QTubeCardParts';
import {
  Tqc1CommentsButton,
  type Tqc1CommentsTarget,
} from './tqc1/Tqc1CommentsButton';

function formatPreviewDate(timestamp: number | null) {
  if (!timestamp) {
    return '';
  }
  try {
    return new Intl.DateTimeFormat(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(timestamp);
  } catch {
    return '';
  }
}

async function openArticle(url: string) {
  try {
    await openSubwireArticle(url);
  } catch (error) {
    console.error('Failed to open SubWire article:', error);
  }
}

function ArticleShell({
  children,
  minHeight = 220,
  onDismiss,
  rootRef,
}: {
  children: React.ReactNode;
  minHeight?: number;
  onDismiss?: () => void;
  rootRef?: React.Ref<HTMLDivElement>;
}) {
  const theme = useTheme();
  return (
    <Box
      ref={rootRef}
      data-post-control=""
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
      sx={{
        bgcolor: 'background.paper',
        backgroundImage: embedFill(theme),
        border: '1px solid',
        borderColor: 'divider',
        borderLeft: `3px solid ${SUBWIRE_ACCENT}`,
        borderRadius: '8px',
        boxShadow:
          theme.palette.mode === 'dark'
            ? '0 6px 15px rgba(0,0,0,0.18)'
            : '0 4px 12px rgba(0,0,0,0.08)',
        boxSizing: 'border-box',
        // A narrow card gets the comment pill's compact look, as other
        // apps' cards do.
        containerType: 'inline-size',
        minHeight,
        mt: 1,
        overflow: 'hidden',
        position: 'relative',
        width: 'min(600px, 100%)',
      }}
    >
      {onDismiss ? <EmbedDismissButton onDismiss={onDismiss} /> : null}
      {children}
    </Box>
  );
}

function SubWireHeader({ app }: { app: string }) {
  return (
    <Box
      sx={{
        alignItems: 'center',
        display: 'flex',
        gap: 0.8,
        minHeight: 28,
      }}
    >
      <SubwireAvatar />
      <Typography
        sx={{ color: 'text.secondary', fontSize: 11.5, fontWeight: 650 }}
      >
        SubWire
      </Typography>
      {isSubwireTestCopy(app) ? <SubwireTestLabel app={app} /> : null}
    </Box>
  );
}

function ArticleCard({
  article,
  onDismiss,
  onUserClick,
}: {
  article: SubwireArticleRef;
  onDismiss?: () => void;
  onUserClick?: (userName: string) => void;
}) {
  const [preview, setPreview] = useState<SubwireArticlePreview | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>(
    'loading'
  );
  const [coverFailed, setCoverFailed] = useState(false);
  const [reading, setReading] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const near = useNearScreen(rootRef);

  // A public article's Torq Standard thread. A group article has none, even
  // when it unlocks here: comments are public.
  const title = preview?.title ?? '';
  const isPublic = state === 'ready' && preview?.groupId === null;
  // Its author can be tipped from the comments, unless the viewer is them.
  const viewer = useGlobal()?.auth?.name ?? '';
  const author = preview?.author || article.name;
  const comments = useMemo<Tqc1CommentsTarget | null>(
    () =>
      isPublic
        ? {
            subject: tqc1Subjects.qdn(
              'DOCUMENT',
              article.name,
              article.identifier
            ),
            subjectPublisher: article.name,
            title,
            tip:
              author.toLowerCase() === viewer.toLowerCase()
                ? null
                : { app: 'subwire', article: article.identifier, author },
          }
        : null,
    [article.identifier, article.name, author, isPublic, title, viewer]
  );

  const load = useCallback(
    async (force = false) => {
      setState('loading');
      const next = await fetchSubwireArticle(article, force);
      if (!next) {
        setPreview(null);
        setState('missing');
        return;
      }
      setPreview(next);
      setCoverFailed(false);
      setState('ready');
    },
    [article]
  );

  useEffect(() => {
    void load();
  }, [load]);

  const open = useCallback((event?: React.MouseEvent) => {
    event?.stopPropagation();
    event?.preventDefault();
    setReading(true);
  }, []);

  if (state === 'loading') {
    return (
      <ArticleShell onDismiss={onDismiss} rootRef={rootRef}>
        <Box sx={{ p: 1.6 }}>
          <Skeleton height={26} width={92} />
          <Box
            sx={{
              display: 'grid',
              gap: 1.5,
              gridTemplateColumns: {
                xs: 'minmax(0, 1fr)',
                sm: 'minmax(0, 260px) minmax(0, 1fr)',
              },
              mt: 1.15,
            }}
          >
            <Skeleton
              height={146}
              sx={{ borderRadius: 1 }}
              variant="rectangular"
            />
            <Box>
              <Skeleton height={26} width="72%" />
              <Skeleton height={18} width="48%" />
              <Skeleton height={18} width="94%" />
              <Skeleton height={18} width="80%" />
              <Skeleton height={34} width={140} sx={{ mt: 1 }} />
            </Box>
          </Box>
        </Box>
      </ArticleShell>
    );
  }

  if (state !== 'ready' || !preview) {
    return (
      <ArticleShell minHeight={180} onDismiss={onDismiss} rootRef={rootRef}>
        <Box sx={{ p: 1.6 }}>
          <SubWireHeader app={article.app} />
          <Typography sx={{ fontSize: 14, fontWeight: 750, mt: 1.4 }}>
            {state === 'missing' ? 'Article not found' : 'Preview unavailable'}
          </Typography>
          <Typography
            sx={{
              color: 'text.secondary',
              fontSize: 12.5,
              lineHeight: 1.45,
              mt: 0.45,
            }}
          >
            {state === 'missing'
              ? 'No SubWire article was found for this link.'
              : 'Could not load this SubWire article preview.'}
          </Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1.6 }}>
            <Button
              onClick={() => void load(true)}
              size="small"
              startIcon={<RefreshRoundedIcon />}
              sx={{ borderRadius: '6px', minHeight: 32, textTransform: 'none' }}
              variant="contained"
            >
              {state === 'missing' ? 'Check again' : 'Retry'}
            </Button>
            {state !== 'missing' && (
              <Button
                aria-label="Open in Subwire"
                endIcon={<OpenInNewRoundedIcon />}
                onClick={(event) => {
                  event.stopPropagation();
                  void openArticle(article.url);
                }}
                size="small"
                sx={{
                  borderColor: 'divider',
                  borderRadius: '6px',
                  color: 'text.primary',
                  minHeight: 32,
                  textTransform: 'none',
                  whiteSpace: 'nowrap',
                }}
                variant="outlined"
              >
                <OpenInSubwireLabel />
              </Button>
            )}
          </Box>
        </Box>
      </ArticleShell>
    );
  }

  const date = formatPreviewDate(preview.createdAt);
  const hasCover = Boolean(preview.coverImage && !coverFailed);

  return (
    <ArticleShell onDismiss={onDismiss} rootRef={rootRef}>
      <Box sx={{ p: 1.6 }}>
        <SubWireHeader app={article.app} />
        <Box
          sx={{
            display: 'grid',
            gap: 1.5,
            gridTemplateColumns: {
              xs: 'minmax(0, 1fr)',
              sm: hasCover
                ? 'minmax(0, 260px) minmax(0, 1fr)'
                : 'minmax(0, 1fr)',
            },
            mt: 1.15,
          }}
        >
          {hasCover && (
            <Box
              aria-label={`Read ${preview.title}`}
              onClick={open}
              role="button"
              sx={{
                aspectRatio: '16 / 9',
                bgcolor: 'action.hover',
                borderRadius: '6px',
                cursor: 'pointer',
                overflow: 'hidden',
                width: '100%',
              }}
            >
              <Box
                alt=""
                component="img"
                onError={() => setCoverFailed(true)}
                src={preview.coverImage}
                sx={{
                  display: 'block',
                  height: '100%',
                  objectFit: 'cover',
                  width: '100%',
                }}
              />
            </Box>
          )}
          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              minWidth: 0,
            }}
          >
            <Tooltip arrow placement="top" title={preview.title}>
              <Typography
                onClick={open}
                sx={{
                  WebkitBoxOrient: 'vertical',
                  WebkitLineClamp: { xs: 2, sm: 'unset' },
                  cursor: 'pointer',
                  display: { xs: '-webkit-box', sm: 'block' },
                  fontSize: { xs: 15, sm: 16 },
                  fontWeight: 750,
                  lineHeight: 1.35,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: { xs: 'normal', sm: 'nowrap' },
                }}
              >
                {preview.title}
              </Typography>
            </Tooltip>
            <Typography sx={{ color: 'text.secondary', fontSize: 12, mt: 0.4 }}>
              {preview.author}
              {date ? ` · ${date}` : ''}
            </Typography>
            {preview.excerpt && (
              <Typography
                sx={{
                  WebkitBoxOrient: 'vertical',
                  WebkitLineClamp: 3,
                  color: 'text.secondary',
                  display: '-webkit-box',
                  fontSize: 13,
                  lineHeight: 1.45,
                  mt: 0.85,
                  overflow: 'hidden',
                }}
              >
                {preview.excerpt}
              </Typography>
            )}
            <Box
              sx={{
                alignItems: 'center',
                display: 'flex',
                // On a phone the three fit on one line. Beside a cover, or
                // with the composer's longer pill, Open goes under rather
                // than out of sight.
                flexWrap: 'wrap',
                gap: 0.75,
                mt: 'auto',
                pt: 1.8,
              }}
            >
              {comments ? (
                <Tqc1CommentsButton
                  target={comments}
                  accent={SUBWIRE_ACCENT}
                  active={near}
                />
              ) : null}
              <Button
                onClick={open}
                size="small"
                sx={{
                  borderColor: 'divider',
                  borderRadius: '6px',
                  color: 'text.primary',
                  flexShrink: 0,
                  fontSize: 12,
                  fontWeight: 650,
                  minHeight: 32,
                  px: 1.1,
                  textTransform: 'none',
                  whiteSpace: 'nowrap',
                  '&:hover': {
                    borderColor: 'text.secondary',
                    bgcolor: 'action.hover',
                  },
                }}
                variant="outlined"
              >
                Read article
              </Button>
              <Button
                aria-label="Open in Subwire"
                onClick={(event) => {
                  event.stopPropagation();
                  void openArticle(article.url);
                }}
                size="small"
                sx={{
                  borderColor: 'divider',
                  borderRadius: '6px',
                  color: 'text.primary',
                  flexShrink: 0,
                  fontSize: 12,
                  fontWeight: 650,
                  minHeight: 32,
                  px: 1.1,
                  textTransform: 'none',
                  whiteSpace: 'nowrap',
                  '&:hover': {
                    borderColor: 'text.secondary',
                    bgcolor: 'action.hover',
                  },
                }}
                variant="outlined"
              >
                <OpenInSubwireLabel />
              </Button>
            </Box>
          </Box>
        </Box>
      </Box>
      <SubwireArticleReader
        article={article}
        open={reading}
        onClose={() => setReading(false)}
        onUserClick={
          onUserClick
            ? (userName) => {
                setReading(false);
                onUserClick(userName);
              }
            : undefined
        }
      />
    </ArticleShell>
  );
}

export function SubwireArticleEmbeds({
  source,
  plainLinks,
  onDismiss,
  onUserClick,
}: {
  source: string;
  plainLinks?: string[];
  onDismiss?: (url: string) => void;
  onUserClick?: (userName: string) => void;
}) {
  const articles = useMemo(
    () =>
      findSubwireArticleLinks(source).filter(
        (article) => !isPlainQortalLink(article.url, plainLinks)
      ),
    [plainLinks, source]
  );
  if (articles.length === 0) return null;
  return (
    <>
      {articles.map((article) => (
        <ArticleCard
          article={article}
          key={article.url}
          onDismiss={onDismiss ? () => onDismiss(article.url) : undefined}
          onUserClick={onUserClick}
        />
      ))}
    </>
  );
}
