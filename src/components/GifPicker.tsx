import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Box,
  ButtonBase,
  CircularProgress,
  IconButton,
  InputBase,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { useBottomSheetDrag } from '../hooks/useBottomSheetDrag';
import {
  persistLibraryGif,
  peekGifAspect,
  prefetchLibraryGifs,
} from '../utils/gifMediaCache';
import { mostUsedGifs, recordGifUse } from '../utils/gifUsage';
import {
  filterLibraryGifs,
  GIFS_APP_LINK,
  getLibraryGifCatalog,
  gifTagCounts,
  libraryGifKey,
  type LibraryGif,
} from '../utils/libraryGifs';
import { GifImage, GifViewportContext } from './GifImage';

declare const qortalRequest: (params: Record<string, unknown>) => Promise<unknown>;

type GifPickerProps = {
  open: boolean;
  onClose: () => void;
  onSelect: (gif: LibraryGif) => void;
};

const hideScrollbar = {
  msOverflowStyle: 'none',
  scrollbarWidth: 'none',
  '&::-webkit-scrollbar': { display: 'none' },
} as const;

function GifPickerBody({ onSelect }: { onSelect: (gif: LibraryGif) => void }) {
  const theme = useTheme();
  const isNarrow = useMediaQuery('(max-width: 1000px)');
  const columnsCount = isNarrow ? 2 : 3;
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [catalog, setCatalog] = useState<LibraryGif[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTag, setActiveTag] = useState('');
  const [usageTick, setUsageTick] = useState(0);
  const [scrollRoot, setScrollRoot] = useState<HTMLDivElement | null>(null);
  const [aspects, setAspects] = useState<Record<string, number>>({});

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    getLibraryGifCatalog()
      .then((rows) => {
        if (!cancelled) setCatalog(rows);
      })
      .catch((err) => {
        if (!cancelled) {
          setCatalog([]);
          setError(err?.message || 'Could not load GIFs');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const favorites = useMemo(() => mostUsedGifs(8), [usageTick]);
  const categories = useMemo(() => gifTagCounts(catalog, 16), [catalog]);
  const gifs = useMemo(
    () => filterLibraryGifs(catalog, debouncedQuery, activeTag),
    [activeTag, catalog, debouncedQuery]
  );
  const visibleFavorites = useMemo(
    () => (activeTag ? filterLibraryGifs(favorites, '', activeTag) : favorites),
    [activeTag, favorites]
  );
  const showFavorites = !debouncedQuery && visibleFavorites.length > 0;

  useEffect(() => {
    prefetchLibraryGifs(favorites, 14);
  }, [favorites]);

  useEffect(() => {
    const next: Record<string, number> = {};
    [...catalog, ...favorites].forEach((gif) => {
      const key = libraryGifKey(gif);
      const ratio = peekGifAspect(key);
      if (ratio) next[key] = ratio;
    });
    if (Object.keys(next).length === 0) return;
    setAspects((prev) => ({ ...next, ...prev }));
  }, [catalog, favorites]);

  const noteAspect = (key: string, ratio: number) => {
    setAspects((prev) => (prev[key] === ratio ? prev : { ...prev, [key]: ratio }));
  };

  const favoriteWidth = (gif: LibraryGif) => {
    const ratio = aspects[libraryGifKey(gif)] || 1;
    return Math.round(Math.min(132, Math.max(44, 64 * ratio)));
  };

  const columns = useMemo(() => {
    const next: LibraryGif[][] = Array.from({ length: columnsCount }, () => []);
    gifs.forEach((gif, index) => {
      next[index % columnsCount].push(gif);
    });
    return next;
  }, [columnsCount, gifs]);

  const handleSelect = (gif: LibraryGif) => {
    recordGifUse(gif);
    persistLibraryGif(gif);
    setUsageTick((value) => value + 1);
    onSelect(gif);
  };

  const emptyLabel = useMemo(() => {
    if (loading) return '';
    if (error) return error;
    if (debouncedQuery || activeTag) return 'No GIFs match those words';
    return 'No GIFs published yet';
  }, [activeTag, debouncedQuery, error, loading]);

  const chipSx = (active: boolean) => ({
    backgroundColor: active
      ? theme.torq?.primarySoft || 'action.selected'
      : theme.palette.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(0, 0, 0, 0.05)',
    borderRadius: '999px',
    color: active ? theme.palette.primary.main : theme.palette.text.secondary,
    flexShrink: 0,
    fontSize: 12,
    fontWeight: active ? 700 : 600,
    px: 1.25,
    py: 0.45,
  });

  return (
    <Box
      sx={{
        display: 'flex',
        flex: 1,
        flexDirection: 'column',
        minHeight: 0,
        width: '100%',
      }}
    >
      <Box sx={{ px: 1.5, pt: 0.5, pb: 0.75 }}>
        <InputBase
          fullWidth
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search GIFs"
          value={query}
          inputProps={{ 'aria-label': 'Search GIFs' }}
          sx={{
            backgroundColor:
              theme.palette.mode === 'dark'
                ? 'rgba(255, 255, 255, 0.06)'
                : 'rgba(0, 0, 0, 0.05)',
            borderRadius: '12px',
            fontSize: 14,
            px: 1.5,
            py: 0.85,
          }}
        />
      </Box>
      {showFavorites && (
        <Box sx={{ pb: 0.5, px: 1.5 }}>
          <Typography
            sx={{
              color: 'text.secondary',
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: 0.3,
              pb: 0.5,
              textTransform: 'uppercase',
            }}
          >
            Most used
          </Typography>
          <Box
            sx={{
              display: 'flex',
              gap: '6px',
              overflowX: 'auto',
              ...hideScrollbar,
            }}
          >
            {visibleFavorites.map((gif) => (
              <Box
                key={`fav-${libraryGifKey(gif)}`}
                aria-label={`GIF ${gif.description || gif.identifier}`}
                component="button"
                onClick={() => handleSelect(gif)}
                onMouseDown={(event) => event.preventDefault()}
                type="button"
                sx={{
                  backgroundColor:
                    theme.palette.mode === 'dark' ? '#0e1016' : '#e8ebf2',
                  border: 0,
                  borderRadius: '10px',
                  cursor: 'pointer',
                  flexShrink: 0,
                  height: 64,
                  overflow: 'hidden',
                  p: 0,
                  width: favoriteWidth(gif),
                }}
              >
                <GifImage
                  eager
                  fill
                  fit="contain"
                  gif={gif}
                  onAspect={(ratio) => noteAspect(libraryGifKey(gif), ratio)}
                  spinnerSize={14}
                />
              </Box>
            ))}
          </Box>
        </Box>
      )}
      {categories.length > 0 && (
        <Box
          sx={{
            display: 'flex',
            gap: '6px',
            overflowX: 'auto',
            pb: 0.75,
            px: 1.5,
            ...hideScrollbar,
          }}
        >
          {activeTag && (
            <ButtonBase
              onClick={() => setActiveTag('')}
              onMouseDown={(event) => event.preventDefault()}
              sx={chipSx(false)}
            >
              All
            </ButtonBase>
          )}
          {categories.map(({ tag, count }) => {
            const active = activeTag === tag;
            return (
              <ButtonBase
                key={tag}
                onClick={() => setActiveTag(active ? '' : tag)}
                onMouseDown={(event) => event.preventDefault()}
                sx={chipSx(active)}
              >
                {tag}
                <Box
                  component="span"
                  sx={{ color: 'text.disabled', fontWeight: 600, ml: 0.5 }}
                >
                  {count}
                </Box>
              </ButtonBase>
            );
          })}
        </Box>
      )}
      <GifViewportContext.Provider value={scrollRoot}>
        <Box
          ref={setScrollRoot}
          data-sheet-scroll
          sx={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            px: 1.25,
            pb: 1,
          }}
        >
          {loading ? (
            <Box
              sx={{
                alignItems: 'center',
                display: 'flex',
                height: '100%',
                justifyContent: 'center',
              }}
            >
              <CircularProgress size={22} />
            </Box>
          ) : gifs.length === 0 ? (
            <Typography
              sx={{
                color: 'text.secondary',
                fontSize: 13,
                px: 1,
                py: 3,
                textAlign: 'center',
              }}
            >
              {emptyLabel}
            </Typography>
          ) : (
            <Box
              sx={{
                '@keyframes torq-gif-grid-in': {
                  from: { opacity: 0, transform: 'translateY(8px)' },
                  to: { opacity: 1, transform: 'translateY(0)' },
                },
                alignItems: 'flex-start',
                animation: 'torq-gif-grid-in 220ms ease',
                display: 'flex',
                gap: '6px',
              }}
            >
              {columns.map((column, columnIndex) => (
                <Box
                  key={columnIndex}
                  sx={{
                    display: 'flex',
                    flex: '1 1 0',
                    flexDirection: 'column',
                    gap: '6px',
                    minWidth: 0,
                  }}
                >
                  {column.map((gif) => (
                    <Box
                      key={libraryGifKey(gif)}
                      aria-label={`GIF ${gif.description || gif.identifier}`}
                      component="button"
                      onClick={() => handleSelect(gif)}
                      onMouseDown={(event) => event.preventDefault()}
                      type="button"
                      sx={{
                        backgroundColor:
                          theme.palette.mode === 'dark' ? '#0e1016' : '#e8ebf2',
                        border: 0,
                        borderRadius: '10px',
                        cursor: 'pointer',
                        lineHeight: 0,
                        overflow: 'hidden',
                        p: 0,
                        width: '100%',
                      }}
                    >
                      <GifImage
                        gif={gif}
                        natural
                        onAspect={(ratio) =>
                          noteAspect(libraryGifKey(gif), ratio)
                        }
                        spinnerSize={16}
                      />
                    </Box>
                  ))}
                </Box>
              ))}
            </Box>
          )}
        </Box>
      </GifViewportContext.Provider>
    </Box>
  );
}

async function openGifsApp() {
  if (typeof qortalRequest !== 'function') return;
  try {
    await qortalRequest({
      action: 'OPEN_NEW_TAB',
      qortalLink: GIFS_APP_LINK,
    });
  } catch {
    /* Hub/GO may refuse if unauthenticated */
  }
}

function useViewportHeight() {
  const [height, setHeight] = useState(() =>
    typeof window === 'undefined' ? 800 : window.innerHeight
  );
  useEffect(() => {
    const onResize = () => setHeight(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return height;
}

export function GifPicker({ open, onClose, onSelect }: GifPickerProps) {
  const theme = useTheme();
  const isMobile = useMediaQuery('(max-width: 1000px)');
  const viewportHeight = useViewportHeight();
  const [expanded, setExpanded] = useState(false);
  const collapsedHeight = Math.min(560, Math.round(viewportHeight * 0.78));
  // This sheet unmounts as soon as it closes, so it slides away first.
  const sheetDrag = useBottomSheetDrag(onClose, {
    closeAfterSlide: true,
    expand: {
      expanded,
      collapsedHeight,
      expandedHeight: viewportHeight,
      onExpandedChange: setExpanded,
    },
  });

  useEffect(() => {
    if (!open) setExpanded(false);
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const panelHeight = isMobile
    ? expanded
      ? viewportHeight
      : collapsedHeight
    : Math.min(520, viewportHeight - 64);

  return createPortal(
    <>
      <Box
        onClick={onClose}
        sx={{
          backgroundColor: 'rgba(0, 0, 0, 0.5)',
          bottom: 0,
          left: 0,
          position: 'fixed',
          right: 0,
          top: 0,
          zIndex: 9998,
        }}
      />
      <Box
        ref={isMobile ? sheetDrag.paperRef : undefined}
        role="dialog"
        aria-label="GIF picker"
        sx={{
          backgroundColor: theme.palette.background.paper,
          border: `1px solid ${theme.palette.divider}`,
          boxShadow:
            theme.palette.mode === 'dark'
              ? '0 16px 48px rgba(0, 0, 0, 0.55)'
              : '0 16px 48px rgba(0, 0, 0, 0.18)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          position: 'fixed',
          zIndex: 9999,
          ...(isMobile
            ? {
                borderRadius: '20px 20px 0 0',
                bottom: 0,
                height: panelHeight,
                left: 0,
                right: 0,
                width: '100%',
              }
            : {
                borderRadius: '18px',
                height: panelHeight,
                left: '50%',
                top: '50%',
                transform: 'translate(-50%, -50%)',
                width: Math.min(420, window.innerWidth - 32),
              }),
        }}
      >
        {isMobile && (
          <Box
            sx={{
              backgroundColor: 'text.disabled',
              borderRadius: 99,
              height: 4,
              mx: 'auto',
              mt: 1,
              opacity: 0.45,
              width: 40,
            }}
          />
        )}
        <Box
          sx={{
            alignItems: 'center',
            display: 'flex',
            gap: 1,
            px: 1.5,
            py: 1,
          }}
        >
          <Typography sx={{ flex: 1, fontWeight: 700 }}>GIFs</Typography>
          <ButtonBase
            onClick={() => void openGifsApp()}
            onMouseDown={(event) => event.preventDefault()}
            sx={{
              borderRadius: '999px',
              color: 'text.secondary',
              fontSize: 12,
              fontWeight: 600,
              gap: 0.5,
              px: 1,
              py: 0.5,
            }}
          >
            Library
            <OpenInNewIcon sx={{ fontSize: 14 }} />
          </ButtonBase>
          <IconButton
            aria-label="Close GIF picker"
            onClick={onClose}
            size="small"
            data-close-x="plain"
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </Box>
        <GifPickerBody onSelect={onSelect} />
      </Box>
    </>,
    document.body
  );
}
