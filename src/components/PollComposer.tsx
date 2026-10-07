import { useRef, useState, type ChangeEvent } from 'react';
import {
  Box,
  ButtonBase,
  CircularProgress,
  IconButton,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import AddPhotoAlternateOutlinedIcon from '@mui/icons-material/AddPhotoAlternateOutlined';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import CloseIcon from '@mui/icons-material/Close';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import { showError } from 'qapp-core';
import {
  MAX_POLL_OPTION_LENGTH,
  MAX_POLL_OPTIONS,
  MIN_POLL_OPTIONS,
  POLL_IMAGE_MAX_SIDE,
  POLL_IMAGE_QUALITY,
} from '../constants/polls';
import {
  nextPollOptionId,
  pollOptionImageUrl,
  type PollDraftOption,
} from '../utils/polls';
import { compressImage, fileToBase64 } from '../utils/postQdn';
import { formatPollDuration, formatPollEnd } from '../utils/pollEnd';
import { PollEndPicker } from './PollEndPicker';

/** Shrink a picked photo to a choice tile, stored like a post photo. */
export async function pollImageFromFile(file: File | Blob) {
  const compressed = await compressImage(
    file,
    POLL_IMAGE_QUALITY,
    POLL_IMAGE_MAX_SIDE,
    POLL_IMAGE_MAX_SIDE
  );
  return { src: await fileToBase64(compressed) };
}

export function PollComposer({
  options,
  onChange,
  anonymous = false,
  anonymousLocked = false,
  onAnonymousChange,
  endsAt = null,
  onEndsAtChange,
}: {
  options: PollDraftOption[];
  onChange: (options: PollDraftOption[]) => void;
  anonymous?: boolean;
  anonymousLocked?: boolean;
  onAnonymousChange?: (anonymous: boolean) => void;
  /** When voting closes, or null for a poll that stays open. */
  endsAt?: number | null;
  onEndsAtChange?: (endsAt: number | null) => void;
}) {
  // A photo finishes shrinking after the user may have typed more.
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pickingFor = useRef<string | null>(null);
  const [loadingIds, setLoadingIds] = useState<Set<string>>(() => new Set());
  const [endPickerOpen, setEndPickerOpen] = useState(false);

  const setImage = (id: string, image: PollDraftOption['image']) => {
    onChange(
      optionsRef.current.map((option) => {
        if (option.id !== id) return option;
        if (image) return { ...option, image };
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { image: _removed, ...rest } = option;
        return rest;
      })
    );
  };

  const pickImage = (id: string) => {
    pickingFor.current = id;
    fileInputRef.current?.click();
  };

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const id = pickingFor.current;
    event.target.value = '';
    pickingFor.current = null;
    if (!file || !id) return;
    if (!file.type.startsWith('image/')) {
      showError('Choose a photo for this choice');
      return;
    }
    setLoadingIds((current) => new Set(current).add(id));
    try {
      setImage(id, await pollImageFromFile(file));
    } catch (error) {
      console.error('Could not prepare the choice photo:', error);
      showError('That photo could not be added. Try another one.');
    } finally {
      setLoadingIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  };

  const updateText = (index: number, text: string) => {
    onChange(
      options.map((option, optionIndex) =>
        optionIndex === index
          ? { ...option, text: text.slice(0, MAX_POLL_OPTION_LENGTH) }
          : option
      )
    );
  };

  const addOption = () => {
    if (options.length >= MAX_POLL_OPTIONS) return;
    onChange([...options, { id: nextPollOptionId(options), text: '' }]);
  };

  const removeOption = (index: number) => {
    if (options.length <= MIN_POLL_OPTIONS) return;
    onChange(options.filter((_, optionIndex) => optionIndex !== index));
  };

  return (
    <Box
      onClick={(event) => event.stopPropagation()}
      sx={{
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: '16px',
        minWidth: 0,
        mt: 1.5,
        overflow: 'hidden',
        width: '100%',
      }}
    >
      <Box
        sx={{
          borderBottom: '1px solid',
          borderColor: 'divider',
          px: { xs: 1.5, sm: 2 },
          py: 1.25,
        }}
      >
        <Typography sx={{ fontSize: 13, fontWeight: 700 }}>
          {anonymous ? 'Anon Poll' : 'Poll'}
        </Typography>
        <Typography sx={{ color: 'text.secondary', fontSize: 12, mt: 0.25 }}>
          {anonymous
            ? 'Votes are encrypted. People see anonymous votes, counts, and percentages.'
            : `Add ${MIN_POLL_OPTIONS}–${MAX_POLL_OPTIONS} choices, with a photo if you like. People can pick one.`}
        </Typography>
        <Box
          sx={{
            alignItems: 'center',
            display: 'flex',
            gap: 1,
            justifyContent: 'space-between',
            minHeight: 44,
            mt: 1,
          }}
        >
          <Box
            sx={{
              alignItems: 'center',
              display: 'flex',
              gap: 0.75,
              minWidth: 0,
            }}
          >
            <VisibilityOffOutlinedIcon
              sx={{ color: 'text.secondary', fontSize: 18 }}
            />
            <Typography sx={{ fontSize: 13, fontWeight: 650 }}>
              Anon Poll
            </Typography>
          </Box>
          <Switch
            checked={anonymous}
            disabled={anonymousLocked || !onAnonymousChange}
            inputProps={{ 'aria-label': 'Anon Poll' }}
            onChange={(event) => onAnonymousChange?.(event.target.checked)}
            size="small"
          />
        </Box>
        {anonymousLocked && (
          <Typography sx={{ color: 'text.secondary', fontSize: 12, mt: 0.5 }}>
            Poll type stays as it was published.
          </Typography>
        )}
      </Box>
      <Box sx={{ display: 'grid', gap: 1, p: 1.5 }}>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          hidden
          data-testid="poll-image-input"
          onChange={(event) => void handleFile(event)}
        />
        {options.map((option, index) => {
          const imageUrl = pollOptionImageUrl(option);
          const loading = loadingIds.has(option.id);
          return (
            <Box
              key={option.id}
              sx={{
                alignItems: 'center',
                display: 'flex',
                gap: 1,
                minWidth: 0,
              }}
            >
              <Box sx={{ flexShrink: 0, position: 'relative' }}>
                <ButtonBase
                  aria-label={
                    imageUrl
                      ? `Change the photo for choice ${index + 1}`
                      : `Add a photo to choice ${index + 1}`
                  }
                  data-testid={`poll-image-${option.id}`}
                  disabled={loading}
                  onClick={() => pickImage(option.id)}
                  sx={{
                    border: '1px solid',
                    borderColor: imageUrl ? 'transparent' : 'divider',
                    borderRadius: '12px',
                    color: 'text.secondary',
                    height: 44,
                    overflow: 'hidden',
                    transition: 'border-color 160ms ease, color 160ms ease',
                    width: 44,
                    '&:hover': {
                      borderColor: 'primary.main',
                      color: 'primary.main',
                    },
                  }}
                >
                  {loading ? (
                    <CircularProgress size={18} thickness={5} />
                  ) : imageUrl ? (
                    <Box
                      component="img"
                      src={imageUrl}
                      alt=""
                      sx={{ height: '100%', objectFit: 'cover', width: '100%' }}
                    />
                  ) : (
                    <AddPhotoAlternateOutlinedIcon sx={{ fontSize: 22 }} />
                  )}
                </ButtonBase>
                {imageUrl && !loading ? (
                  <IconButton
                    aria-label={`Remove the photo from choice ${index + 1}`}
                    data-close-x="solid"
                    onClick={() => setImage(option.id, undefined)}
                    size="small"
                    sx={{
                      bgcolor: 'rgba(0, 0, 0, 0.72)',
                      color: '#fff',
                      height: 20,
                      p: 0,
                      position: 'absolute',
                      right: -6,
                      top: -6,
                      width: 20,
                      '&:hover': { bgcolor: 'rgba(0, 0, 0, 0.86)' },
                    }}
                  >
                    <CloseIcon sx={{ fontSize: 13 }} />
                  </IconButton>
                ) : null}
              </Box>
              <TextField
                fullWidth
                inputProps={{
                  'aria-label': `Poll option ${index + 1}`,
                  maxLength: MAX_POLL_OPTION_LENGTH,
                }}
                onChange={(event) => updateText(index, event.target.value)}
                placeholder={`Choice ${index + 1}`}
                size="small"
                value={option.text}
                sx={{
                  minWidth: 0,
                  '& .MuiOutlinedInput-root': {
                    borderRadius: '12px',
                  },
                  '& .MuiOutlinedInput-input': {
                    fontSize: { xs: 16, sm: 14 },
                  },
                }}
              />
              {options.length > MIN_POLL_OPTIONS && (
                <IconButton
                  aria-label={`Remove choice ${index + 1}`}
                  data-close-x="plain"
                  onClick={() => removeOption(index)}
                  size="small"
                >
                  <CloseIcon fontSize="small" />
                </IconButton>
              )}
            </Box>
          );
        })}
        {options.length < MAX_POLL_OPTIONS && (
          <Box
            component="button"
            onClick={addOption}
            type="button"
            sx={{
              alignItems: 'center',
              bgcolor: 'transparent',
              border: '1px dashed',
              borderColor: 'divider',
              borderRadius: '12px',
              color: 'primary.main',
              cursor: 'pointer',
              display: 'flex',
              fontSize: 13,
              fontWeight: 650,
              gap: 0.75,
              justifyContent: 'center',
              minHeight: 40,
              px: 1.5,
            }}
          >
            <AddIcon fontSize="small" />
            Add choice
          </Box>
        )}
      </Box>
      {onEndsAtChange ? (
        <>
          <ButtonBase
            data-testid="poll-length"
            onClick={() => setEndPickerOpen(true)}
            sx={{
              alignItems: 'center',
              borderTop: '1px solid',
              borderColor: 'divider',
              display: 'flex',
              gap: 1.25,
              justifyContent: 'flex-start',
              px: { xs: 1.5, sm: 2 },
              py: 1.25,
              textAlign: 'left',
              width: '100%',
              '&:hover': { bgcolor: 'action.hover' },
            }}
          >
            <ScheduleRoundedIcon
              sx={{ color: 'text.secondary', fontSize: 20 }}
            />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography sx={{ color: 'text.secondary', fontSize: 12 }}>
                Poll length
              </Typography>
              <Typography
                sx={{
                  color: endsAt ? 'primary.main' : 'text.primary',
                  fontSize: 15,
                  fontWeight: 650,
                }}
              >
                {endsAt ? formatPollEnd(endsAt) : 'No end'}
                {endsAt && endsAt > Date.now() ? (
                  <Box
                    component="span"
                    sx={{
                      color: 'text.secondary',
                      fontSize: 13,
                      fontWeight: 500,
                    }}
                  >
                    {' · '}
                    {formatPollDuration(endsAt - Date.now())}
                  </Box>
                ) : null}
              </Typography>
            </Box>
            <ChevronRightRoundedIcon sx={{ color: 'text.secondary' }} />
          </ButtonBase>
          <PollEndPicker
            open={endPickerOpen}
            endsAt={endsAt}
            onClose={() => setEndPickerOpen(false)}
            onConfirm={(next) => {
              onEndsAtChange(next);
              setEndPickerOpen(false);
            }}
          />
        </>
      ) : null}
    </Box>
  );
}
