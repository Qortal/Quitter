import { Box } from '@mui/material';
import { GifImage } from './GifImage';
import { libraryGifKey, type PostLibraryGif } from '../utils/libraryGifs';

export function PostGifEmbeds({
  gifs,
  onOpen,
  compact = false,
}: {
  gifs: PostLibraryGif[];
  onOpen?: (index: number) => void;
  /** Smaller frame for a reply quote. */
  compact?: boolean;
}) {
  if (gifs.length === 0) return null;

  return (
    <Box
      data-testid={compact ? 'quoted-gif' : undefined}
      data-post-attachments
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? 0.75 : 1,
        mt: compact ? 0 : 1.25,
        maxWidth: compact ? '100%' : 'min(100%, 360px)',
      }}
    >
      {gifs.map((gif, index) => (
        <Box
          key={libraryGifKey(gif)}
          aria-label={gif.description || 'GIF'}
          sx={{
            border: (theme) => `1px solid ${theme.palette.divider}`,
            borderRadius: '12px',
            cursor: onOpen ? 'zoom-in' : 'default',
            overflow: 'hidden',
            width: '100%',
            maxHeight: compact ? 160 : undefined,
          }}
        >
          <GifImage
            alt={gif.description || 'GIF'}
            fit="contain"
            gif={gif}
            natural
            onClick={(event) => {
              event.stopPropagation();
              onOpen?.(index);
            }}
            spinnerSize={compact ? 16 : 20}
            sx={{
              backgroundColor: 'action.hover',
              maxHeight: compact ? 160 : 320,
            }}
          />
        </Box>
      ))}
    </Box>
  );
}
