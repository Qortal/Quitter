import { useEffect, useState, type ComponentProps } from 'react';
import { Box, Button, CircularProgress, Typography } from '@mui/material';
import { styled } from '@mui/system';
import type { EmojiClickData } from 'emoji-picker-react';
import type EmojiPicker from 'emoji-picker-react';

type Picker = typeof EmojiPicker;
type PickerProps = ComponentProps<Picker>;

let picker: Picker | null = null;
let loading: Promise<Picker> | null = null;
let failedUrl: string | null = null;

/** The address of the module file a failed import names, if it does. */
export function failedModuleUrl(error: unknown): string | null {
  const message = error instanceof Error ? error.message : String(error);
  const match = message.match(/https?:\/\/[^\s'"?#]+\.(?:m?js|tsx?)\b/);
  return match ? match[0] : null;
}

function importPicker(): Promise<typeof import('./EmojiPickerModule')> {
  if (!failedUrl) return import('./EmojiPickerModule');
  // The browser remembers a module file that failed and fails every later
  // import of it at once, so another try asks under a new address.
  return import(/* @vite-ignore */ `${failedUrl}?retry=${Date.now()}`);
}

/**
 * The emoji picker is about 270 KB, so it loads on its own, when first
 * needed. A failed download is forgotten, so the next try starts afresh.
 */
export function loadEmojiPicker(): Promise<Picker> {
  if (picker) return Promise.resolve(picker);
  loading ??= importPicker().then(
    (module) => (picker = module.default),
    (error: unknown) => {
      loading = null;
      failedUrl = failedModuleUrl(error) ?? failedUrl;
      throw error;
    }
  );
  return loading;
}

/** Starts the download early, so the picker opens at once later. */
export function preloadEmojiPicker(): void {
  loadEmojiPicker().catch(() => undefined);
}

/** Tests only: forget the loaded picker. */
export function resetEmojiPicker(): void {
  picker = null;
  loading = null;
  failedUrl = null;
}

/** Offered while the full list can't load, so nobody is left without any. */
export const FALLBACK_EMOJIS = [
  '😀', '😂', '😊', '😍', '🥰', '😎', '🤔', '😮', '😢', '😭',
  '😡', '🥳', '😴', '🤯', '👍', '👏', '🙌', '🙏', '💪', '👀',
  '🤝', '❤️', '🔥', '✨', '🎉', '💯', '✅', '🌟', '☀️', '🌙',
  '🍕', '☕', '🎵', '📸', '🚀', '💡',
]; // prettier-ignore

const Grid = styled('div')({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(44px, 1fr))',
  gap: 4,
  padding: '0 8px 8px',
});

const EmojiButton = styled('button')({
  height: 44,
  border: 0,
  borderRadius: 10,
  background: 'transparent',
  font: 'inherit',
  fontSize: 26,
  lineHeight: 1,
  cursor: 'pointer',
  '@media (hover: hover) and (pointer: fine)': {
    '&:hover': { backgroundColor: 'rgba(127, 127, 127, 0.16)' },
  },
  '&:active': { backgroundColor: 'rgba(127, 127, 127, 0.24)' },
});

/**
 * The emoji picker, loaded on first use. While it is on its way a spinner
 * shows; if it can't load, common emoji stay on offer with a way to try
 * again, and whatever is being written is never lost.
 */
export function EmojiPickerLoader(props: PickerProps) {
  const [Loaded, setLoaded] = useState<Picker | null>(() => picker);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (Loaded) return;
    let alive = true;
    setFailed(false);
    loadEmojiPicker().then(
      (next) => {
        if (alive) setLoaded(() => next);
      },
      () => {
        if (alive) setFailed(true);
      }
    );
    return () => {
      alive = false;
    };
  }, [Loaded, attempt]);

  if (Loaded) return <Loaded {...props} />;

  const box = {
    width: props.width,
    height: props.height,
    maxWidth: '100%',
    color: 'inherit',
    overflowY: 'auto',
  } as const;

  if (!failed) {
    return (
      <Box
        sx={{ ...box, display: 'flex', alignItems: 'center' }}
        data-testid="emoji-picker-loading"
      >
        <CircularProgress
          size={28}
          aria-label="Loading emoji"
          sx={{ color: 'inherit', mx: 'auto' }}
        />
      </Box>
    );
  }

  return (
    <Box sx={box} role="group" aria-label="Emoji">
      <Box sx={{ p: 2, pb: 1.5, textAlign: 'center' }} aria-live="polite">
        <Typography variant="body2" sx={{ color: 'inherit', opacity: 0.8 }}>
          The full emoji list couldn't load.
        </Typography>
        <Button
          size="small"
          onClick={() => setAttempt((count) => count + 1)}
          sx={{ mt: 0.5, color: 'inherit', textDecoration: 'underline' }}
        >
          Try again
        </Button>
      </Box>
      <Grid>
        {FALLBACK_EMOJIS.map((emoji) => (
          <EmojiButton
            key={emoji}
            type="button"
            aria-label={emoji}
            onClick={(event) =>
              props.onEmojiClick?.(
                { emoji } as EmojiClickData,
                event.nativeEvent as MouseEvent
              )
            }
          >
            {emoji}
          </EmojiButton>
        ))}
      </Grid>
    </Box>
  );
}
