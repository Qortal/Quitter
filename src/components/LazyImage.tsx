import { useState, useEffect, useMemo, useRef } from 'react';
import type { MouseEvent, SyntheticEvent } from 'react';
import { useLongPress } from '../hooks/useLongPress';
import { ButtonBase, Skeleton } from '@mui/material';
import { styled } from '@mui/system';
import RefreshIcon from '@mui/icons-material/Refresh';
import OpenInFullIcon from '@mui/icons-material/OpenInFull';
import {
  QDN_IMAGE_WAIT_MS,
  qdnImageResource,
  waitForQdnImage,
} from '../utils/qdnImageWait';
import { postImageSourceOf } from '../utils/postImageObjectUrls';
import { useNearInFeedWindow } from '../hooks/useFeedWindowNear';

// Cache for image aspect ratios
interface AspectRatioCacheEntry {
  aspectRatio: string;
  timestamp: number;
}

const aspectRatioCache = new Map<string, AspectRatioCacheEntry>();
// An hour: a feed card far off screen is let go, and the shape is what keeps
// its picture's place the same size when it comes back.
const CACHE_DURATION = 60 * 60 * 1000;

/**
 * Generate a cache key from base64 string
 * Uses first 100 chars + last 50 chars + length as a unique identifier
 */
function getCacheKey(base64: string): string {
  if (!base64 || base64.length < 150) {
    // A short string (a QDN link) is its own key: two links can share a
    // long start.
    return base64;
  }
  // Use first 100 chars + last 50 chars + length for uniqueness
  const start = base64.substring(0, 100);
  const end = base64.substring(base64.length - 50);
  const length = base64.length;
  return `${start}:${end}:${length}`;
}

/**
 * Get cached aspect ratio if available and not expired
 */
function getCachedAspectRatio(base64: string): string | null {
  const key = getCacheKey(base64);
  const cached = aspectRatioCache.get(key);

  if (!cached) {
    return null;
  }

  // Check if cache is expired
  const now = Date.now();
  if (now - cached.timestamp > CACHE_DURATION) {
    aspectRatioCache.delete(key);
    return null;
  }

  return cached.aspectRatio;
}

const CLEANUP_EVERY_MS = 5 * 60 * 1000;
let lastCleanup = Date.now();

/**
 * Cache aspect ratio for an image
 */
function cacheAspectRatio(base64: string, aspectRatio: string): void {
  const key = getCacheKey(base64);
  const now = Date.now();
  aspectRatioCache.set(key, {
    aspectRatio,
    timestamp: now,
  });
  // Expired entries go as new ones arrive, at most every 5 minutes, rather
  // than on a timer that ran for as long as Torq was open.
  if (now - lastCleanup > CLEANUP_EVERY_MS) {
    lastCleanup = now;
    cleanupExpiredCache(now);
  }
}

/** Drops the cache entries older than CACHE_DURATION. */
function cleanupExpiredCache(now: number): void {
  for (const [key, entry] of aspectRatioCache.entries()) {
    if (now - entry.timestamp > CACHE_DURATION) {
      aspectRatioCache.delete(key);
    }
  }
}

/** The shape held for a picture not seen before, until it loads. */
const DEFAULT_ASPECT_RATIO = '16/9';

/**
 * What a picture's shape is remembered by: its base64, also behind a blob:
 * URL, which is new each time a picture is shown again after it was let go.
 */
function shapeKey(src: string): string {
  return extractBase64(postImageSourceOf(src));
}

/** The shape to hold for a picture while it loads: its own if seen lately. */
function reservedAspectRatio(src: string): string {
  return getCachedAspectRatio(shapeKey(src)) || DEFAULT_ASPECT_RATIO;
}

// In a box of its own height (a grid of pictures, a quote) the picture fills
// it. Where the height is left to the picture (one picture in a post), the
// aspect ratio holds its space while it loads.
const ImageWrapper = styled('div')<{ aspectRatio: string }>(
  ({ aspectRatio }) => ({
    position: 'relative',
    width: '100%',
    height: '100%',
    aspectRatio,
    overflow: 'hidden',
    backgroundColor: 'rgba(0, 0, 0, 0.05)',
  })
);

const StyledImage = styled('img')<{ isLoaded: boolean }>(({ isLoaded }) => ({
  // Not inline: a line's descender gap would add height under the picture.
  display: 'block',
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  cursor: 'pointer',
  opacity: isLoaded ? 1 : 0,
  transition: 'opacity 0.3s ease-in-out',
}));

const ImageSkeleton = styled(Skeleton)({
  position: 'absolute',
  top: 0,
  left: 0,
  width: '100%',
  height: '100%',
  transform: 'none',
});

// Our own placeholder: a failed img would show the browser's broken-image
// icon and its alt text.
const FailedImage = styled(ButtonBase)({
  position: 'absolute',
  inset: 0,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '4px',
  fontSize: '12px',
});

// A picture cut short by its box fades out at the bottom and says the rest is a
// tap away. Taps go through to the picture.
const CropHint = styled('div')({
  position: 'absolute',
  left: 0,
  right: 0,
  bottom: 0,
  height: '96px',
  display: 'flex',
  alignItems: 'flex-end',
  justifyContent: 'center',
  paddingBottom: '12px',
  background: 'linear-gradient(to bottom, transparent, rgba(0, 0, 0, 0.7))',
  pointerEvents: 'none',
});

const CropHintLabel = styled('span')({
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px',
  padding: '4px 12px',
  borderRadius: '999px',
  backgroundColor: 'rgba(0, 0, 0, 0.6)',
  color: '#fff',
  fontSize: '13px',
  fontWeight: 500,
});

/** Whether the img shows less of the picture's height than it has. */
function isCutShort(img: HTMLImageElement): boolean {
  const { clientWidth, clientHeight, naturalWidth, naturalHeight } = img;
  if (!clientWidth || !clientHeight || !naturalWidth || !naturalHeight) {
    return false;
  }
  const fullHeight = (naturalHeight * clientWidth) / naturalWidth;
  // A pixel or two is rounding, not a crop.
  return fullHeight - clientHeight > 2;
}

/** Tries that may still fail after the node says it has the file. */
const MAX_READY_RETRIES = 2;

type LoadState = {
  src: string;
  /**
   * showing: the img is up, loaded or loading. waiting: a QDN picture still
   * on its way to this node. failed: given up until the reader taps it.
   */
  phase: 'showing' | 'waiting' | 'failed';
  /** New tries at the picture so far; each asks with a fresh URL. */
  tries: number;
  /** Tries since the node said it had the file. */
  readyTries: number;
  /** When a QDN picture still on its way counts as failed; 0 before that. */
  giveUpAt: number;
};

function freshLoad(src: string, tries = 0): LoadState {
  return { src, phase: 'showing', tries, readyTries: 0, giveUpAt: 0 };
}

/** Another try gets its own URL, so a failed answer is never reused. */
function retryUrl(src: string, tries: number): string {
  return `${src}${src.includes('?') ? '&' : '?'}retry=${tries}`;
}

interface LazyImageProps {
  src: string;
  alt: string;
  onClick?: (e: React.MouseEvent) => void;
  /** A finger resting on the photo, for the photo's own menu. */
  onLongPress?: (image: HTMLImageElement) => void;
  threshold?: number;
  rootMargin?: string;
  minHeight?: string;
  /** Say so when the picture is taller than its box shows. */
  showCropHint?: boolean;
}

/**
 * Extract base64 from data URL
 */
function extractBase64(dataUrl: string): string {
  // Handle data URLs: data:image/webp;base64,<base64>
  if (dataUrl.startsWith('data:')) {
    const commaIndex = dataUrl.indexOf(',');
    if (commaIndex !== -1) {
      return dataUrl.substring(commaIndex + 1);
    }
  }
  // Assume it's already base64
  return dataUrl;
}

/**
 * Calculate aspect ratio from image dimensions
 */
function calculateAspectRatio(width: number, height: number): string {
  if (height === 0) return '16/9'; // Fallback
  return `${width}/${height}`;
}

/**
 * Optimized lazy-loading image component with:
 * - Intersection Observer for viewport-based loading
 * - Loading skeleton placeholder
 * - Smooth fade-in animation
 * - GPU-accelerated rendering
 * - Aspect ratio caching to prevent layout shift
 * - Support for data URLs
 * - QDN pictures the node is still fetching wait and load once it has them
 */
export function LazyImage({
  src,
  alt,
  onClick,
  onLongPress,
  threshold = 0.01,
  rootMargin = '150px', // Increased for smoother loading
  minHeight = '200px',
  showCropHint = false,
}: LazyImageProps) {
  const [isLoaded, setIsLoaded] = useState(false);
  const [seenInView, setIsInView] = useState(false);
  const [seenNear, setIsNear] = useState(false);
  // In a feed, the picture loads once the window brings its card near,
  // about a screen and a half ahead, so it is there when the card shows.
  const nearInFeed = useNearInFeedWindow();
  const isInView = seenInView || nearInFeed;
  const isNear = seenNear || nearInFeed;
  const [aspectRatio, setAspectRatio] = useState(() =>
    reservedAspectRatio(src)
  );
  const [load, setLoad] = useState(() => freshLoad(src));
  const [isCropped, setIsCropped] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const longPress = useLongPress<HTMLImageElement>(onLongPress);
  const resource = useMemo(() => qdnImageResource(src), [src]);

  // A new picture starts over. Reset while rendering, so no frame shows the
  // old picture's state.
  if (load.src !== src) {
    setLoad(freshLoad(src));
    setIsLoaded(false);
    setIsCropped(false);
    setAspectRatio(reservedAspectRatio(src));
  }

  // The box's height can change with the window, so look again on a resize.
  // The observer's first report comes after the browser lays the card out:
  // measuring here at once made it lay out the page in the middle of
  // mounting a page of cards.
  useEffect(() => {
    const wrapper = wrapperRef.current;
    const image = imageRef.current;
    if (!showCropHint || !isLoaded || !wrapper || !image) return;
    const check = () => setIsCropped(isCutShort(image));
    if (typeof ResizeObserver === 'undefined') {
      check();
      return;
    }
    const observer = new ResizeObserver(check);
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, [isLoaded, showCropHint]);

  // Watch the picture until it loads: it renders once near the screen, and
  // a wait for a QDN picture stops while it is scrolled away.
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper || isLoaded) return;
    if (typeof IntersectionObserver === 'undefined') {
      setIsInView(true);
      setIsNear(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const near = Boolean(entries[entries.length - 1]?.isIntersecting);
        setIsNear(near);
        if (near) setIsInView(true);
      },
      {
        threshold,
        rootMargin,
      }
    );

    observer.observe(wrapper);

    return () => {
      observer.disconnect();
    };
  }, [isLoaded, threshold, rootMargin]);

  // Right after a post is published, a picture it links is often not on this
  // node yet. Wait while the card is near the screen, then try again.
  const { phase, giveUpAt } = load;
  useEffect(() => {
    if (phase !== 'waiting' || !isNear || !resource) return;
    const controller = new AbortController();
    void waitForQdnImage(resource, {
      signal: controller.signal,
      timeoutMs: giveUpAt - Date.now(),
      graceFrom: giveUpAt - QDN_IMAGE_WAIT_MS,
    }).then((result) => {
      if (result === 'stopped') return;
      setLoad((current) => {
        if (current.phase !== 'waiting') return current;
        if (result === 'failed') return { ...current, phase: 'failed' };
        return {
          ...current,
          phase: 'showing',
          tries: current.tries + 1,
          readyTries: current.readyTries + 1,
        };
      });
    });
    return () => controller.abort();
  }, [giveUpAt, isNear, phase, resource]);

  const handleLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const img = event.currentTarget;
    const base64 = shapeKey(src);
    setIsLoaded(true);

    // Cache aspect ratio when image loads
    if (img.naturalWidth > 0 && img.naturalHeight > 0 && base64) {
      const calculatedAspectRatio = calculateAspectRatio(
        img.naturalWidth,
        img.naturalHeight
      );
      setAspectRatio(calculatedAspectRatio);
      cacheAspectRatio(base64, calculatedAspectRatio);
    }
  };

  const handleError = () => {
    setIsLoaded(false);
    setLoad((current) => {
      // Only a QDN picture can still be on its way; anything else failed.
      if (!resource || current.readyTries >= MAX_READY_RETRIES) {
        return { ...current, phase: 'failed' };
      }
      return {
        ...current,
        phase: 'waiting',
        giveUpAt: current.giveUpAt || Date.now() + QDN_IMAGE_WAIT_MS,
      };
    });
  };

  const handleRetry = (event: MouseEvent) => {
    // The tap is for the picture, not for opening the post under it.
    event.stopPropagation();
    event.preventDefault();
    setIsLoaded(false);
    setLoad((current) => freshLoad(src, current.tries + 1));
  };

  const imageSrc = resource && load.tries ? retryUrl(src, load.tries) : src;

  return (
    <ImageWrapper
      ref={wrapperRef}
      // Once loaded, the picture itself sets the height.
      aspectRatio={isLoaded ? 'auto' : aspectRatio}
      sx={{ minHeight }}
    >
      {phase !== 'failed' && !isLoaded && (
        <ImageSkeleton
          variant="rectangular"
          animation="wave"
          sx={{ minHeight }}
        />
      )}
      {isInView && src && phase === 'showing' && (
        <StyledImage
          ref={imageRef}
          src={imageSrc}
          alt={alt}
          onClick={onClick}
          onLoad={handleLoad}
          onError={handleError}
          {...longPress}
          sx={
            onLongPress
              ? { userSelect: 'none', WebkitTouchCallout: 'none' }
              : undefined
          }
          isLoaded={isLoaded}
          // Chrome looks ahead for a lazy picture, but not in Hub's frame,
          // where it loaded only on screen and grew there. The feed window
          // has already chosen to load this one.
          loading={nearInFeed ? 'eager' : 'lazy'}
          decoding="async"
        />
      )}
      {showCropHint && isLoaded && isCropped && (
        <CropHint data-testid="image-crop-hint">
          <CropHintLabel>
            <OpenInFullIcon sx={{ fontSize: 14 }} />
            Tap to see full image
          </CropHintLabel>
        </CropHint>
      )}
      {phase === 'failed' && (
        <FailedImage
          type="button"
          data-post-control=""
          onClick={handleRetry}
          sx={{ minHeight, bgcolor: 'action.hover', color: 'text.secondary' }}
        >
          <RefreshIcon fontSize="small" />
          <span>Failed to load</span>
          <span>Tap to retry</span>
        </FailedImage>
      )}
    </ImageWrapper>
  );
}
