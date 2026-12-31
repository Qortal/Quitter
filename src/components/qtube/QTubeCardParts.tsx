import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { Box, Button, Skeleton, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import StarRoundedIcon from '@mui/icons-material/StarRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import qtubeLogo from '../../assets/images/qtube.webp';
import { useIntersectionObserver } from '../../hooks/useIntersectionObserver';
import { usePostImageUrls } from '../../hooks/usePostImageUrls';
import { openQortalAppOrWebsite } from '../../utils/qortalAppMetadata';
import { showFailure } from '../../utils/showFailure';
import type { QTubeShareApp } from '../../utils/qtubeShareLinks';
import type { Loaded, TitleRating } from '../../utils/qtubeShareData';
import { SubscreenAvatar } from '../SubscreenAvatar';
import { QTUBE_RED, SUPER_LIKE_GOLD } from './QTubeReactions';

export const SUBSCREEN_ACCENT = '#C048FF';

/** The app a card is from: its name, mark and colour in the header. */
export function appBrand(app: QTubeShareApp): {
  brand: string;
  icon: ReactNode;
  accent: string;
} {
  return app === 'Subscreen'
    ? {
        brand: 'Subscreen',
        icon: <SubscreenAvatar size={22} />,
        accent: SUBSCREEN_ACCENT,
      }
    : {
        // The new Q-Tube, while it runs under another name.
        brand: app,
        icon: <QTubeLogo height={20} />,
        accent: QTUBE_RED,
      };
}

export function QTubeLogo({ height = 20 }: { height?: number }) {
  return (
    <Box
      component="img"
      src={qtubeLogo}
      alt=""
      aria-hidden
      sx={{ display: 'block', height, width: 'auto' }}
    />
  );
}

/** True once the card is near the screen; it loads nothing before. */
export function useNearScreen(ref: RefObject<HTMLElement | null>): boolean {
  return useIntersectionObserver(ref, {
    rootMargin: '300px',
    triggerOnce: true,
  });
}

/**
 * What a loader gives, once `enabled`: null while it loads. A loader that
 * throws counts as an error. `key` names what is loaded, so a new one starts
 * from null.
 */
export function useLoaded<T>(
  key: string,
  enabled: boolean,
  load: () => Promise<Loaded<T>>
): Loaded<T> | null {
  const [state, setState] = useState<{ key: string; value: Loaded<T> } | null>(
    null
  );
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    loadRef
      .current()
      .then(
        (value) => value,
        () => ({ status: 'error' }) as Loaded<T>
      )
      .then((value) => {
        if (alive) setState({ key, value });
      });
    return () => {
      alive = false;
    };
  }, [enabled, key]);
  return state?.key === key ? state.value : null;
}

/** Like useLoaded, for a loader that gives its value as it is (null on error). */
export function useLoadedValue<T>(
  key: string,
  enabled: boolean,
  load: () => Promise<T>
): T | null {
  const loaded = useLoaded<T>(key, enabled, async () => ({
    status: 'ok',
    data: await load(),
  }));
  return loaded?.status === 'ok' ? loaded.data : null;
}

const POSTER_FILL = (accent: string) =>
  `linear-gradient(160deg, ${alpha(accent, 0.55)} 0%, #1a1420 55%, #0d0b10 100%)`;

/**
 * A tall poster: the picture, a placeholder while it loads, or the app's mark
 * on its colour when there is none. With `onPlay` it is a play button.
 */
export function Poster({
  src,
  alt,
  accent = QTUBE_RED,
  loading = false,
  square = false,
  onPlay,
  playLabel,
  badge,
}: {
  src?: string;
  alt: string;
  accent?: string;
  loading?: boolean;
  /** A music playlist's cover. */
  square?: boolean;
  onPlay?: () => void;
  playLabel?: string;
  badge?: ReactNode;
}) {
  const sources = useMemo(() => (src ? [src] : []), [src]);
  const shown = usePostImageUrls(sources)[0];
  const [broken, setBroken] = useState(false);
  const picture = shown && !broken ? shown : '';
  const frame = {
    aspectRatio: square ? '1 / 1' : '2 / 3',
    borderRadius: '10px',
    display: 'block',
    flexShrink: 0,
    overflow: 'hidden',
    position: 'relative' as const,
    width: square ? 112 : 104,
    '@container (max-width: 420px)': { width: square ? 92 : 84 },
  };
  if (loading) {
    return (
      <Skeleton
        variant="rectangular"
        data-testid="qtube-poster"
        sx={{ ...frame, height: 'auto' }}
      />
    );
  }
  const inner = (
    <>
      {picture ? (
        <Box
          component="img"
          src={picture}
          alt={alt}
          onError={() => setBroken(true)}
          sx={{
            display: 'block',
            height: '100%',
            objectFit: 'cover',
            width: '100%',
          }}
        />
      ) : (
        <Box
          role="img"
          aria-label={alt}
          sx={{
            alignItems: 'center',
            background: POSTER_FILL(accent),
            display: 'flex',
            height: '100%',
            justifyContent: 'center',
            width: '100%',
          }}
        >
          <Box sx={{ opacity: 0.9 }}>
            {accent === SUBSCREEN_ACCENT ? (
              <SubscreenAvatar size={36} />
            ) : (
              <QTubeLogo height={22} />
            )}
          </Box>
        </Box>
      )}
      {onPlay ? (
        <Box
          aria-hidden
          sx={{
            alignItems: 'center',
            background: 'rgba(0, 0, 0, 0.55)',
            borderRadius: '50%',
            color: '#fff',
            display: 'flex',
            height: 40,
            justifyContent: 'center',
            left: '50%',
            position: 'absolute',
            top: '50%',
            transform: 'translate(-50%, -50%)',
            transition: 'transform 120ms ease, background-color 120ms ease',
            width: 40,
          }}
        >
          <PlayArrowRoundedIcon sx={{ fontSize: 28 }} />
        </Box>
      ) : null}
      {badge ? <CornerBadge>{badge}</CornerBadge> : null}
    </>
  );
  return onPlay ? (
    <Box
      component="button"
      type="button"
      data-testid="qtube-poster"
      aria-label={playLabel || `Play ${alt}`}
      onClick={(event: React.MouseEvent) => {
        event.stopPropagation();
        onPlay();
      }}
      sx={{
        ...frame,
        background: 'none',
        border: 0,
        cursor: 'pointer',
        p: 0,
        '&:hover > div[aria-hidden]': {
          background: alpha(accent, 0.85),
          transform: 'translate(-50%, -50%) scale(1.06)',
        },
        '&:focus-visible': {
          outline: '2px solid',
          outlineColor: 'primary.main',
          outlineOffset: 2,
        },
      }}
    >
      {inner}
    </Box>
  ) : (
    <Box data-testid="qtube-poster" sx={frame}>
      {inner}
    </Box>
  );
}

/** A short label over a picture's corner, such as a video's length. */
export function CornerBadge({ children }: { children: ReactNode }) {
  return (
    <Box
      component="span"
      sx={{
        background: 'rgba(0, 0, 0, 0.72)',
        borderRadius: '5px',
        bottom: 5,
        color: '#fff',
        fontSize: 11,
        fontWeight: 700,
        lineHeight: 1.2,
        pointerEvents: 'none',
        position: 'absolute',
        px: 0.6,
        py: 0.2,
        right: 5,
      }}
    >
      {children}
    </Box>
  );
}

/** Parts joined by dots; empty ones left out, and nothing when all are. */
/** The width of the dot between a line's parts, and around it. */
const META_DOT = 18;

export function MetaLine({
  parts,
  testId,
}: {
  parts: Array<ReactNode | null | undefined | false>;
  testId?: string;
}) {
  const shown = parts.filter(
    (part): part is ReactNode =>
      part !== null && part !== undefined && part !== false && part !== ''
  );
  if (!shown.length) return null;
  // Every part has its dot before it, and the row starts a dot's width to
  // the left, clipped: the first part of each line, wrapped or not, shows
  // no dot.
  return (
    <Typography
      component="div"
      data-testid={testId}
      sx={{
        clipPath: 'inset(-6px -6px -6px 0)',
        color: 'text.secondary',
        fontSize: 13,
        lineHeight: 1.4,
      }}
    >
      <Box
        sx={{
          alignItems: 'center',
          display: 'flex',
          flexWrap: 'wrap',
          ml: `-${META_DOT}px`,
          rowGap: 0.25,
        }}
      >
        {shown.map((part, index) => (
          <Box
            component="span"
            key={index}
            sx={{
              alignItems: 'center',
              display: 'inline-flex',
              gap: 0.75,
              '&::before': {
                content: '"·"',
                display: 'inline-block',
                mr: -0.75,
                textAlign: 'center',
                width: META_DOT,
              },
            }}
          >
            {part}
          </Box>
        ))}
      </Box>
    </Typography>
  );
}

/** Subscreen's rating: a gold star, one decimal, how many rated. */
export function RatingLine({ rating }: { rating: TitleRating | null }) {
  if (!rating || rating.count === 0) return null;
  const count = `${rating.count} ${rating.count === 1 ? 'rating' : 'ratings'}`;
  return (
    <Box
      data-testid="qtube-rating"
      aria-label={`Rated ${rating.average.toFixed(1)} out of 10 from ${count}`}
      sx={{ alignItems: 'center', display: 'flex', gap: 0.5 }}
    >
      <StarRoundedIcon sx={{ color: SUPER_LIKE_GOLD, fontSize: 18 }} />
      <Typography
        component="span"
        sx={{ fontSize: 14, fontWeight: 800, lineHeight: 1 }}
      >
        {rating.average.toFixed(1)}
      </Typography>
      <Typography
        component="span"
        sx={{ color: 'text.secondary', fontSize: 12.5, lineHeight: 1 }}
      >
        {`/ 10 · ${count}`}
      </Typography>
    </Box>
  );
}

/** The card's title: two lines at most. */
export function CardTitle({ children }: { children: string }) {
  return (
    <Typography
      title={children}
      sx={{
        WebkitBoxOrient: 'vertical',
        WebkitLineClamp: 2,
        display: '-webkit-box',
        fontSize: 17,
        fontWeight: 750,
        lineHeight: 1.3,
        overflow: 'hidden',
        overflowWrap: 'anywhere',
      }}
    >
      {children}
    </Typography>
  );
}

/** Lines of text standing in for the details while they load. */
export function DetailsSkeleton() {
  return (
    <>
      <Skeleton height={26} width="72%" />
      <Skeleton height={18} width="44%" />
      <Skeleton height={18} width="94%" />
      <Skeleton height={18} width="80%" />
    </>
  );
}

/** What a card says when what it links to is gone or can't be read. */
export function MissingNote({ children }: { children: string }) {
  return (
    <Typography
      data-testid="qtube-missing"
      sx={{ color: 'text.secondary', fontSize: 13.5, lineHeight: 1.45 }}
    >
      {children}
    </Typography>
  );
}

/**
 * The button that opens the link, exactly as it was posted. Q-Tube's shows
 * its logo for the name, as the header does.
 */
export function OpenAppButton({
  url,
  app,
  label,
  disabled = false,
}: {
  url: string;
  app: QTubeShareApp;
  /** The words before the logo, or the whole label for Subscreen. */
  label: string;
  disabled?: boolean;
}) {
  const open = (event: React.MouseEvent) => {
    event.stopPropagation();
    if (disabled) return;
    void openQortalAppOrWebsite(url).catch((error: unknown) => {
      showFailure(error, `Couldn't open ${app}. Try again.`, 'Open app');
    });
  };
  const subscreen = app === 'Subscreen';
  // The logo reads "Q-Tube"; the new one's name is written out.
  const named = app === 'NewPipe';
  return (
    <Button
      aria-label={subscreen ? label : `${label} ${app}`}
      data-testid="qtube-open"
      onClick={open}
      disabled={disabled}
      variant="contained"
      endIcon={<OpenInNewRoundedIcon sx={{ fontSize: '16px !important' }} />}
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
        '&.Mui-disabled img': { opacity: 0.5 },
        '@container (max-width: 420px)': {
          fontSize: 12.5,
          px: 0.9,
          '& .MuiButton-endIcon': { ml: 0.5 },
        },
      }}
    >
      {named ? `${label} ${app}` : label}
      {subscreen || named ? null : (
        <Box
          component="img"
          src={qtubeLogo}
          alt=""
          aria-hidden
          sx={{
            display: 'block',
            height: 18,
            ml: 0.75,
            width: 'auto',
            '@container (max-width: 420px)': { height: 16, ml: 0.4 },
          }}
        />
      )}
    </Button>
  );
}

/** The footer's left side: comments and reactions, giving way to the button. */
export function FooterStart({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        alignItems: 'center',
        display: 'flex',
        flex: '1 1 auto',
        gap: 0.75,
        minWidth: 0,
        '@container (max-width: 420px)': { gap: 0.5 },
      }}
    >
      {children}
    </Box>
  );
}

/** The whole footer row: one line, even on a phone. */
export function FooterRow({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        alignItems: 'center',
        display: 'flex',
        flex: '1 1 100%',
        gap: 1.5,
        minWidth: 0,
        '@container (max-width: 420px)': { gap: 0.75 },
      }}
    >
      {children}
    </Box>
  );
}

/** A small picture with a title: one of a channel's or playlist's videos. */
export function VideoTile({
  title,
  poster,
  badge,
  onOpen,
  testId = 'qtube-tile',
}: {
  title: string;
  poster?: string;
  badge?: string;
  onOpen?: () => void;
  testId?: string;
}) {
  const sources = useMemo(() => (poster ? [poster] : []), [poster]);
  const shown = usePostImageUrls(sources)[0];
  return (
    <Box
      component={onOpen ? 'button' : 'div'}
      type={onOpen ? 'button' : undefined}
      data-testid={testId}
      aria-label={onOpen ? `Open ${title}` : undefined}
      onClick={
        onOpen
          ? (event: React.MouseEvent) => {
              event.stopPropagation();
              onOpen();
            }
          : undefined
      }
      sx={{
        background: 'none',
        border: 0,
        color: 'inherit',
        cursor: onOpen ? 'pointer' : 'default',
        display: 'flex',
        flexDirection: 'column',
        font: 'inherit',
        gap: 0.5,
        minWidth: 0,
        p: 0,
        textAlign: 'left',
        '&:hover .qtube-tile-title': onOpen
          ? { textDecoration: 'underline' }
          : {},
        '&:focus-visible': {
          borderRadius: '8px',
          outline: '2px solid',
          outlineColor: 'primary.main',
          outlineOffset: 2,
        },
      }}
    >
      <Box
        sx={{
          aspectRatio: '16 / 9',
          background: shown ? '#000' : POSTER_FILL(QTUBE_RED),
          borderRadius: '8px',
          overflow: 'hidden',
          position: 'relative',
          width: '100%',
        }}
      >
        {shown ? (
          <Box
            component="img"
            src={shown}
            alt=""
            sx={{
              display: 'block',
              height: '100%',
              objectFit: 'cover',
              width: '100%',
            }}
          />
        ) : null}
        {badge ? <CornerBadge>{badge}</CornerBadge> : null}
      </Box>
      <Typography
        className="qtube-tile-title"
        title={title}
        sx={{
          WebkitBoxOrient: 'vertical',
          WebkitLineClamp: 2,
          display: '-webkit-box',
          fontSize: 12.5,
          fontWeight: 650,
          lineHeight: 1.3,
          overflow: 'hidden',
          overflowWrap: 'anywhere',
        }}
      >
        {title}
      </Typography>
    </Box>
  );
}

/** A tile's place while its video's details load. */
export function VideoTileSkeleton() {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
      <Skeleton
        variant="rectangular"
        sx={{ aspectRatio: '16 / 9', borderRadius: '8px', height: 'auto' }}
      />
      <Skeleton height={16} width="80%" />
    </Box>
  );
}

/** "1 video", "12 videos". */
export function countOf(count: number, one: string, many: string): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}
