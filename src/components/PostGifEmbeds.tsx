import { Box } from '@mui/material';
import { GifImage } from './GifImage';
import { libraryGifKey, type PostLibraryGif } from '../utils/libraryGifs';

export function PostGifEmbeds({
  gifs,
  onOpen,
}: {
  gifs: PostLibraryGif[];
  onOpen?: (index: number) => void;
}) {
  if (gifs.length === 0) return null;

  return (
    <Box
      onClick={(event) => event.stopPropagation()}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        mt: 1.25,
        maxWidth: 'min(100%, 360px)',
      }}
    >
      {gifs.map((gif, index) => (
        <Box
          key={libraryGifKey(gif)}
          sx={{
            border: (theme) => `1px solid ${theme.palette.divider}`,
            borderRadius: '12px',
            cursor: onOpen ? 'zoom-in' : 'default',
            overflow: 'hidden',
            width: '100%',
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
            spinnerSize={20}
            sx={{
              backgroundColor: 'action.hover',
              maxHeight: 320,
            }}
          />
        </Box>
      ))}
    </Box>
  );
}
