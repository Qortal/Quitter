import { useState, useEffect, useRef } from 'react';
import { Skeleton } from '@mui/material';
import { styled } from '@mui/system';

// Cache for image aspect ratios
interface AspectRatioCacheEntry {
  aspectRatio: string;
  timestamp: number;
}

const aspectRatioCache = new Map<string, AspectRatioCacheEntry>();
const CACHE_DURATION = 10 * 60 * 1000; // 10 minutes in milliseconds

/**
 * Generate a cache key from base64 string
 * Uses first 100 chars + last 50 chars + length as a unique identifier
 */
function getCacheKey(base64: string): string {
  if (!base64 || base64.length < 150) {
    // For short strings, use the whole thing
    return base64.substring(0, 50);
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

/**
 * Cache aspect ratio for an image
 */
function cacheAspectRatio(base64: string, aspectRatio: string): void {
  const key = getCacheKey(base64);
  aspectRatioCache.set(key, {
    aspectRatio,
    timestamp: Date.now(),
  });
}

/**
 * Clean up expired cache entries (run periodically)
 */
function cleanupExpiredCache(): void {
  const now = Date.now();
  for (const [key, entry] of aspectRatioCache.entries()) {
    if (now - entry.timestamp > CACHE_DURATION) {
      aspectRatioCache.delete(key);
    }
  }
}

// Clean up cache every 5 minutes
if (typeof window !== 'undefined') {
  setInterval(cleanupExpiredCache, 5 * 60 * 1000);
}

const ImageWrapper = styled('div')<{ aspectRatio?: string }>(
  ({ aspectRatio = '16/9' }) => ({
    position: 'relative',
    width: '100%',
    height: '100%',
    overflow: 'hidden',
    backgroundColor: 'rgba(0, 0, 0, 0.05)',
  })
);

const StyledImage = styled('img')<{ isLoaded: boolean }>(({ isLoaded }) => ({
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  cursor: 'pointer',
  opacity: isLoaded ? 1 : 0,
  transition: 'opacity 0.3s ease-in-out',
  willChange: 'opacity',
  transform: 'translateZ(0)',
}));

const ImageSkeleton = styled(Skeleton)({
  position: 'absolute',
  top: 0,
  left: 0,
  width: '100%',
  height: '100%',
  transform: 'none',
});

interface LazyImageProps {
  src: string;
  alt: string;
  onClick?: (e: React.MouseEvent) => void;
  threshold?: number;
  rootMargin?: string;
  minHeight?: string;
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
 */
export function LazyImage({
  src,
  alt,
  onClick,
  threshold = 0.01,
  rootMargin = '150px', // Increased for smoother loading
  minHeight = '200px',
}: LazyImageProps) {
  const [isLoaded, setIsLoaded] = useState(false);
  const [isInView, setIsInView] = useState(false);
  const [error, setError] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<string>('16/9'); // Default aspect ratio
  const imgRef = useRef<HTMLImageElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  // Extract base64 and check cache on mount
  useEffect(() => {
    const base64 = extractBase64(src);
    if (base64) {
      const cached = getCachedAspectRatio(base64);
      if (cached) {
        setAspectRatio(cached);
      }
    }
  }, [src]);

  // Reset loading state when src changes
  useEffect(() => {
    setIsLoaded(false);
    setError(false);
  }, [src]);

  // Intersection Observer to detect when image enters viewport
  useEffect(() => {
    if (!wrapperRef.current) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setIsInView(true);
            observer.disconnect();
          }
        });
      },
      {
        threshold,
        rootMargin,
      }
    );

    observer.observe(wrapperRef.current);

    return () => {
      observer.disconnect();
    };
  }, [threshold, rootMargin]);

  // Handle image loading and cache aspect ratio
  useEffect(() => {
    if (!isInView || !imgRef.current || !src) return;

    const img = imgRef.current;
    const base64 = extractBase64(src);

    const handleLoad = () => {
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
      setError(true);
      setIsLoaded(true);
    };

    // Check if image is already loaded
    if (img.complete) {
      if (img.naturalWidth === 0 || img.naturalHeight === 0) {
        handleError();
      } else {
        handleLoad();
      }
    } else {
      img.addEventListener('load', handleLoad);
      img.addEventListener('error', handleError);

      return () => {
        img.removeEventListener('load', handleLoad);
        img.removeEventListener('error', handleError);
      };
    }
  }, [isInView, src]);

  return (
    <ImageWrapper
      ref={wrapperRef}
      aspectRatio={aspectRatio}
      sx={{ minHeight }}
    >
      {!isLoaded && !error && (
        <ImageSkeleton
          variant="rectangular"
          animation="wave"
          sx={{ minHeight }}
        />
      )}
      {isInView && src && (
        <StyledImage
          ref={imgRef}
          src={src}
          alt={alt}
          onClick={onClick}
          isLoaded={isLoaded}
          loading="lazy"
          decoding="async"
        />
      )}
      {error && (
        <ImageSkeleton
          variant="rectangular"
          animation={false}
          sx={{
            minHeight,
            bgcolor: 'rgba(255, 255, 255, 0.1)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            '&::after': {
              content: '"Failed to load"',
              color: 'text.secondary',
              fontSize: '12px',
            },
          }}
        />
      )}
    </ImageWrapper>
  );
}
