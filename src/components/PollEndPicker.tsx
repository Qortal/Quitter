import {
  forwardRef,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type Ref,
} from 'react';
import {
  Box,
  Button,
  ButtonBase,
  Dialog,
  IconButton,
  Slide,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { alpha, type Theme } from '@mui/material/styles';
import type { TransitionProps } from '@mui/material/transitions';
import CloseIcon from '@mui/icons-material/Close';
import { POLL_MAX_DURATION_DAYS } from '../constants/polls';
import {
  POLL_END_MINUTES,
  POLL_END_PRESETS,
  clampPollEnd,
  formatPollDuration,
  formatPollEnd,
  pollEndDayLabel,
  pollEndFromParts,
  pollEndParts,
  snapUpToStep,
  usesTwelveHourClock,
} from '../utils/pollEnd';
import { WheelColumn, WheelPicker, type WheelItem } from './WheelPicker';

const DAY_MS = 24 * 60 * 60_000;

const SlideUp = forwardRef(function SlideUp(
  props: TransitionProps & { children: ReactElement },
  ref: Ref<unknown>
) {
  return <Slide direction="up" ref={ref} {...props} />;
});

function presetEnd(ms: number, now: number) {
  return clampPollEnd(snapUpToStep(now + ms), now);
}

/**
 * Pick when a poll closes: quick lengths, or day, hour, and minute on
 * turning wheels. A phone gets it as a sheet from the bottom.
 */
export function PollEndPicker({
  open,
  endsAt,
  onClose,
  onConfirm,
}: {
  open: boolean;
  endsAt: number | null;
  onClose: () => void;
  onConfirm: (endsAt: number | null) => void;
}) {
  const isPhone = useMediaQuery('(max-width: 1000px)');
  const twelveHour = useMemo(usesTwelveHourClock, []);
  const [now, setNow] = useState(() => Date.now());
  const [draft, setDraft] = useState(() => presetEnd(DAY_MS, Date.now()));

  // Each opening starts from the clock as it is now.
  useEffect(() => {
    if (!open) return;
    const current = Date.now();
    setNow(current);
    setDraft(
      endsAt && endsAt > current
        ? clampPollEnd(endsAt, current)
        : presetEnd(DAY_MS, current)
    );
  }, [endsAt, open]);

  const parts = pollEndParts(draft, now);
  const dayItems = useMemo<WheelItem[]>(
    () =>
      Array.from({ length: POLL_MAX_DURATION_DAYS + 1 }, (_, day) => ({
        key: `day-${day}`,
        label: pollEndDayLabel(day, now),
      })),
    [now]
  );
  const hourItems = useMemo<WheelItem[]>(
    () =>
      twelveHour
        ? Array.from({ length: 12 }, (_, index) => ({
            key: `h12-${index}`,
            label: String(index === 0 ? 12 : index),
          }))
        : Array.from({ length: 24 }, (_, hour) => ({
            key: `h-${hour}`,
            label: String(hour).padStart(2, '0'),
          })),
    [twelveHour]
  );
  const minuteItems = useMemo<WheelItem[]>(
    () =>
      POLL_END_MINUTES.map((minute) => ({
        key: `m-${minute}`,
        label: String(minute).padStart(2, '0'),
      })),
    []
  );
  const meridiemItems: WheelItem[] = [
    { key: 'am', label: 'AM' },
    { key: 'pm', label: 'PM' },
  ];

  const setParts = (next: Partial<typeof parts>) => {
    setDraft(clampPollEnd(pollEndFromParts({ ...parts, ...next }, now), now));
  };

  const pm = parts.hour >= 12;
  const activePreset = POLL_END_PRESETS.find(
    (preset) => presetEnd(preset.ms, now) === draft
  )?.label;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      TransitionComponent={isPhone ? SlideUp : undefined}
      aria-labelledby="poll-end-title"
      sx={{
        zIndex: 1400,
        ...(isPhone
          ? { '& .MuiDialog-container': { alignItems: 'flex-end' } }
          : {}),
      }}
      PaperProps={
        {
          'data-testid': 'poll-end-picker',
          sx: (theme: Theme) => ({
            backgroundImage: 'none',
            backgroundColor: theme.palette.background.paper,
            border: `1px solid ${theme.palette.divider}`,
            overflow: 'hidden',
            ...(isPhone
              ? {
                  borderRadius: '20px 20px 0 0',
                  margin: 0,
                  maxWidth: '100%',
                  paddingBottom: 'var(--torq-safe-bottom, 0px)',
                  width: '100%',
                }
              : { borderRadius: '20px', maxWidth: 420 }),
          }),
        } as object
      }
    >
      <Box
        sx={{ alignItems: 'center', display: 'flex', gap: 1, px: 2, pt: 1.5 }}
      >
        <Typography
          id="poll-end-title"
          sx={{ flex: 1, fontSize: 17, fontWeight: 750 }}
        >
          Poll length
        </Typography>
        <IconButton
          aria-label="Close"
          onClick={onClose}
          size="small"
          data-close-x="plain"
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      </Box>

      <Box sx={{ px: 2, pt: 0.5 }} aria-live="polite">
        <Typography
          data-testid="poll-end-summary"
          sx={{ color: 'primary.main', fontSize: 20, fontWeight: 750 }}
        >
          Ends {formatPollEnd(draft)}
        </Typography>
        <Typography sx={{ color: 'text.secondary', fontSize: 13, mt: 0.25 }}>
          Voting closes in {formatPollDuration(draft - now)}
        </Typography>
      </Box>

      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 1,
          px: 2,
          pt: 1.5,
        }}
      >
        {POLL_END_PRESETS.map((preset) => {
          const active = activePreset === preset.label;
          return (
            <ButtonBase
              key={preset.label}
              aria-pressed={active}
              onClick={() => setDraft(presetEnd(preset.ms, now))}
              sx={(theme) => ({
                border: `1px solid ${
                  active ? theme.palette.primary.main : theme.palette.divider
                }`,
                backgroundColor: active
                  ? alpha(theme.palette.primary.main, 0.14)
                  : 'transparent',
                borderRadius: 999,
                color: active ? 'primary.main' : 'text.primary',
                fontFamily: 'inherit',
                fontSize: 13,
                fontWeight: 650,
                px: 1.5,
                py: 0.75,
                transition:
                  'background-color 160ms ease, border-color 160ms ease',
              })}
            >
              {preset.label}
            </ButtonBase>
          );
        })}
      </Box>

      <Box sx={{ pt: 1.5, pb: 1 }}>
        <WheelPicker>
          <WheelColumn
            label="Day"
            flex={2.2}
            align="left"
            items={dayItems}
            index={parts.day}
            onChange={(day) => setParts({ day })}
          />
          <WheelColumn
            label="Hour"
            items={hourItems}
            index={twelveHour ? parts.hour % 12 : parts.hour}
            onChange={(index) =>
              setParts({ hour: twelveHour ? index + (pm ? 12 : 0) : index })
            }
          />
          <Box
            aria-hidden
            sx={{
              alignSelf: 'center',
              color: 'text.primary',
              fontSize: 18,
              fontWeight: 700,
              position: 'relative',
              zIndex: 1,
            }}
          >
            :
          </Box>
          <WheelColumn
            label="Minute"
            items={minuteItems}
            index={parts.minute}
            onChange={(minute) => setParts({ minute })}
          />
          {twelveHour ? (
            <WheelColumn
              label="AM or PM"
              items={meridiemItems}
              index={pm ? 1 : 0}
              onChange={(index) =>
                setParts({ hour: (parts.hour % 12) + (index === 1 ? 12 : 0) })
              }
            />
          ) : null}
        </WheelPicker>
      </Box>

      <Box
        sx={{
          alignItems: 'center',
          borderTop: '1px solid',
          borderColor: 'divider',
          display: 'flex',
          gap: 1,
          px: 2,
          py: 1.25,
        }}
      >
        <Button
          color="inherit"
          onClick={() => onConfirm(null)}
          sx={{ color: 'text.secondary', fontWeight: 650, mr: 'auto' }}
        >
          No end
        </Button>
        <Button onClick={onClose} sx={{ fontWeight: 650 }}>
          Cancel
        </Button>
        <Button
          variant="contained"
          disableElevation
          onClick={() => onConfirm(draft)}
          sx={{ borderRadius: 999, fontWeight: 700, px: 2.5 }}
        >
          Set
        </Button>
      </Box>
    </Dialog>
  );
}
