import { Box, IconButton, Switch, TextField, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import {
  MAX_POLL_OPTION_LENGTH,
  MAX_POLL_OPTIONS,
  MIN_POLL_OPTIONS,
} from '../constants/polls';
import {
  nextPollOptionId,
  type PollDraftOption,
} from '../utils/polls';

export function PollComposer({
  options,
  onChange,
  anonymous = false,
  anonymousLocked = false,
  onAnonymousChange,
}: {
  options: PollDraftOption[];
  onChange: (options: PollDraftOption[]) => void;
  anonymous?: boolean;
  anonymousLocked?: boolean;
  onAnonymousChange?: (anonymous: boolean) => void;
}) {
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
    onChange([
      ...options,
      { id: nextPollOptionId(options), text: '' },
    ]);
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
            : `Add ${MIN_POLL_OPTIONS}–${MAX_POLL_OPTIONS} choices. People can pick one.`}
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
          <Box sx={{ alignItems: 'center', display: 'flex', gap: 0.75, minWidth: 0 }}>
            <VisibilityOffOutlinedIcon sx={{ color: 'text.secondary', fontSize: 18 }} />
            <Typography sx={{ fontSize: 13, fontWeight: 650 }}>Anon Poll</Typography>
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
        {options.map((option, index) => (
          <Box
            key={option.id}
            sx={{ alignItems: 'center', display: 'flex', gap: 1, minWidth: 0 }}
          >
            <Box
              sx={{
                alignItems: 'center',
                bgcolor: 'action.hover',
                borderRadius: '999px',
                color: 'text.secondary',
                display: 'flex',
                flexShrink: 0,
                fontSize: 12,
                fontWeight: 700,
                height: 28,
                justifyContent: 'center',
                width: 28,
              }}
            >
              {index + 1}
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
                onClick={() => removeOption(index)}
                size="small"
              >
                <CloseIcon fontSize="small" />
              </IconButton>
            )}
          </Box>
        ))}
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
    </Box>
  );
}
