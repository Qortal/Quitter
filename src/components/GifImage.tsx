import {
  createContext,
  useContext,
  useEffect,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react';
import { Box, CircularProgress } from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import {
  cancelLibraryGifRequest,
  rememberGifAspect,
  requestLibraryGifUrl,
} from '../utils/gifMediaCache';
import { libraryGifKey } from '../utils/libraryGifs';

export const GifViewportContext = createContext<Element | null>(null);

type GifImageProps = {
  alt?: string;
  eager?: boolean;
  fit?: 'contain' | 'cover';
  fill?: boolean;
  gif: { identifier: string; name: string };
  natural?: boolean;
  onAspect?: (ratio: number) => void;
  onClick?: (event: MouseEvent<HTMLDivElement>) => void;
  spinnerSize?: number;
  sx?: SxProps<Theme>;
};

function useInView(options: {
  root?: Element | null;
  rootMargin?: string;
  skip?: boolean;
}) {
  const [node, setNode] = useState<Element | null>(null);
  const [inView, setInView] = useState(Boolean(options.skip));

  useEffect(() => {
    if (options.skip) {
      setInView(true);
      return;
    }
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      {
        root: options.root ?? null,
        rootMargin: options.rootMargin,
        threshold: 0,
      }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [node, options.root, options.rootMargin, options.skip]);

  return { ref: setNode, inView };
}

export function GifImage({
  alt = '',
  eager = false,
  fit = 'cover',
  fill = false,
  gif,
  natural = false,
  onAspect,
  onClick,
  spinnerSize = 18,
  sx,
}: GifImageProps) {
  const viewportRoot = useContext(GifViewportContext);
  const key = libraryGifKey(gif);
  const [src, setSrc] = useState('');
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const { ref, inView } = useInView({
    root: viewportRoot,
    rootMargin: '180px 0px',
    skip: eager,
  });
  const shouldLoad = eager || inView;

  useEffect(() => {
    setSrc('');
    setReady(false);
    setFailed(false);
  }, [key]);

  useEffect(() => {
    if (!shouldLoad) {
      cancelLibraryGifRequest(key);
      return;
    }
    let cancelled = false;
    requestLibraryGifUrl(gif, eager ? 12 : 4)
      .then((url) => {
        if (!cancelled && url) setSrc(url);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      cancelLibraryGifRequest(key);
    };
    // Keyed on the GIF's name and identifier: a new object for the same GIF
    // must not ask for it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eager, gif.identifier, gif.name, key, shouldLoad]);

  const imageStyle: CSSProperties = natural
    ? {
        height: 'auto',
        maxWidth: '100%',
        objectFit: 'contain',
        position: 'relative',
        width: '100%',
      }
    : {
        height: fill ? '100%' : 'auto',
        maxHeight: fill ? '100%' : 'inherit',
        maxWidth: '100%',
        objectFit: fit,
        position: fill ? 'absolute' : 'relative',
        width: fill ? '100%' : 'auto',
      };

  return (
    <Box
      ref={ref}
      onClick={onClick}
      sx={{
        alignItems: 'center',
        backgroundColor: 'action.hover',
        display: 'flex',
        // The picture sits above its spinner. Keep that layering inside, or
        // the GIF covers the remove and move buttons laid over it.
        isolation: 'isolate',
        justifyContent: 'center',
        overflow: 'hidden',
        position: 'relative',
        ...(natural
          ? { minHeight: ready ? 0 : 72, width: '100%' }
          : fill
            ? { height: '100%', width: '100%' }
            : {
                minHeight: ready ? 0 : 72,
                minWidth: ready ? 0 : 72,
              }),
        ...sx,
      }}
    >
      {!ready && (
        <Box
          sx={{
            alignItems: 'center',
            display: 'flex',
            inset: 0,
            justifyContent: 'center',
            position: 'absolute',
            zIndex: 1,
          }}
        >
          {failed ? (
            <Box
              sx={{
                backgroundColor: 'action.selected',
                borderRadius: '6px',
                height: 18,
                opacity: 0.45,
                width: 28,
              }}
            />
          ) : (
            <CircularProgress size={spinnerSize} thickness={4} />
          )}
        </Box>
      )}
      {src ? (
        <Box
          alt={alt}
          component="img"
          decoding="async"
          onError={() => setFailed(true)}
          onLoad={(event) => {
            const img = event.currentTarget;
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              rememberGifAspect(gif, img.naturalWidth, img.naturalHeight);
              onAspect?.(img.naturalWidth / img.naturalHeight);
            }
            setReady(true);
          }}
          src={src}
          sx={{
            display: 'block',
            ...imageStyle,
            opacity: ready ? 1 : 0,
            transition: 'opacity 200ms ease',
            zIndex: 2,
          }}
        />
      ) : null}
    </Box>
  );
}
