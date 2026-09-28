import { useEffect, useRef, useState } from 'react';
import {
  Box,
  Button,
  CircularProgress,
  IconButton,
  LinearProgress,
  MenuItem,
  Select,
  Slider,
  Typography,
} from '@mui/material';
import { styled } from '@mui/system';
import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import SkipNextIcon from '@mui/icons-material/SkipNext';
import SkipPreviousIcon from '@mui/icons-material/SkipPrevious';
import VolumeUpIcon from '@mui/icons-material/VolumeUp';
import {
  attachmentThumbnailUrl,
  defaultAttachmentTitle,
  qdnArbitraryUrl,
  waitForQdnResource,
  type PostAttachment,
  type QdnResourceProgress,
} from '../utils/qdnAttachments';
import {
  stopPostCardNavigation,
  suppressPostNavigation,
} from '../utils/textSelection';
import { AttachmentCover } from './AttachmentCover';
import { ImageViewer } from './ImageViewer';
import { ParkButton, useParkAttachment } from './ParkButton';

export const AUDIO_PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

const Player = styled('div', {
  shouldForwardProp: (prop) => prop !== '$compact',
})<{ $compact?: boolean }>(({ theme, $compact }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing($compact ? 0.5 : 1),
  width: '100%',
  minWidth: 0,
  padding: theme.spacing($compact ? 0.5 : 1.25, $compact ? 0.75 : 1.5),
  borderRadius: $compact ? 10 : 16,
  boxSizing: 'border-box',
  background:
    theme.palette.mode === 'dark'
      ? 'linear-gradient(135deg, rgba(132, 175, 240, 0.16), rgba(20, 28, 40, 0.92))'
      : 'linear-gradient(135deg, rgba(132, 175, 240, 0.18), rgba(255, 255, 255, 0.92))',
  border: `1px solid ${theme.palette.divider}`,
  [theme.breakpoints.down('sm')]: $compact
    ? {
        gap: theme.spacing(0.5),
        padding: theme.spacing(0.5, 0.75),
      }
    : {
        gap: theme.spacing(0.75),
        padding: theme.spacing(1, 1.15),
      },
}));

const Header = styled('div', {
  shouldForwardProp: (prop) => prop !== '$compact',
})<{ $compact?: boolean }>(({ theme, $compact }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing($compact ? 0.75 : 1.25),
  minWidth: 0,
  width: '100%',
}));

const Cover = styled('div', {
  shouldForwardProp: (prop) => prop !== '$clickable' && prop !== '$compact',
})<{ $clickable?: boolean; $compact?: boolean }>(({ theme, $clickable, $compact }) => ({
  width: $compact ? 36 : 72,
  height: $compact ? 36 : 72,
  borderRadius: $compact ? 8 : 14,
  overflow: 'hidden',
  flexShrink: 0,
  background: theme.palette.action.hover,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontWeight: 800,
  color: theme.palette.primary.main,
  cursor: $clickable ? 'pointer' : 'default',
  [theme.breakpoints.down('sm')]: $compact
    ? {
        width: 36,
        height: 36,
        borderRadius: 8,
      }
    : {
        width: 56,
        height: 56,
        borderRadius: 12,
      },
}));

const Controls = styled('div', {
  shouldForwardProp: (prop) => prop !== '$compact',
})<{ $compact?: boolean }>(({ theme, $compact }) => ({
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: theme.spacing($compact ? 0.5 : 0.75),
  minWidth: 0,
  width: '100%',
  '@media (max-width: 1000px)': {
    flexWrap: 'nowrap',
  },
  '[data-compact="true"] &': {
    flexWrap: 'wrap',
  },
}));

const VolumeGroup = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(0.75),
  flex: '1 1 120px',
  minWidth: 96,
  maxWidth: 200,
  '[data-compact="true"] &': {
    flex: '1 1 64px',
    order: 0,
    maxWidth: 'none',
    minWidth: 64,
    gap: theme.spacing(0.5),
    '@media (max-width: 1000px)': {
      flex: '1 1 64px',
      order: 0,
      maxWidth: 'none',
      minWidth: 64,
      paddingRight: 0,
    },
    '@container (max-width: 260px)': {
      flex: '1 1 100%',
      order: 2,
      minWidth: 0,
    },
  },
  '& .MuiSlider-root': {
    padding: '10px 0',
  },
  '& .MuiSlider-thumb': {
    width: 16,
    height: 16,
  },
  '[data-compact="true"] & .MuiSlider-root': {
    padding: '12px 0',
  },
  '[data-compact="true"] & .MuiSlider-thumb': {
    width: 14,
    height: 14,
  },
  // Phones keep the slider on the same row, between play and speed.
  '@media (max-width: 1000px)': {
    flex: '1 1 auto',
    order: 0,
    maxWidth: 'none',
    minWidth: 0,
    gap: theme.spacing(0.5),
    paddingRight: 0,
    '& .MuiSlider-root': {
      padding: '4px 0',
    },
    '& .MuiSlider-thumb': {
      width: 14,
      height: 14,
    },
  },
}));

const TrackButton = styled('button')<{ $active?: boolean }>(({ theme, $active }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1),
  width: '100%',
  border: 0,
  background: $active ? theme.palette.action.selected : 'transparent',
  color: 'inherit',
  textAlign: 'left',
  padding: theme.spacing(0.75, 1),
  borderRadius: 10,
  cursor: 'pointer',
  minWidth: 0,
}));

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function trackKey(attachment: PostAttachment, index: number) {
  return `${attachment.name}:${attachment.identifier}:${index}`;
}

const TITLE_CAROUSEL_GAP = 48;
const TITLE_STYLE = {
  fontWeight: 700,
  fontSize: 15,
  lineHeight: 1.2,
  whiteSpace: 'nowrap',
} as const;

function SlidingTitle({ text, size = 15 }: { text: string; size?: number }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const labelRef = useRef<HTMLSpanElement | null>(null);
  const [overflow, setOverflow] = useState(0);
  const [copyWidth, setCopyWidth] = useState(0);

  useEffect(() => {
    const measure = () => {
      const wrap = wrapRef.current;
      const label = labelRef.current;
      if (!wrap || !label) return;
      const width = Math.ceil(label.scrollWidth);
      setCopyWidth(width);
      setOverflow(Math.max(0, width - wrap.clientWidth));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    if (wrapRef.current) observer.observe(wrapRef.current);
    return () => observer.disconnect();
  }, [text]);

  const distance = copyWidth + TITLE_CAROUSEL_GAP;
  const travel = Math.max(6, distance / 40);
  const duration = 3.2 + travel + 1.2;
  const sliding = overflow > 0 && copyWidth > 0;

  return (
    <Box
      ref={wrapRef}
      data-testid="audio-title"
      data-title-carousel={sliding ? 'true' : undefined}
      sx={{ overflow: 'hidden', minWidth: 0, width: '100%' }}
    >
      <Box
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          columnGap: `${TITLE_CAROUSEL_GAP}px`,
          ...(sliding
            ? {
                animation: `audioTitleCarousel ${duration}s cubic-bezier(0.4, 0, 0.2, 1) infinite`,
                '@keyframes audioTitleCarousel': {
                  '0%, 16%': { transform: 'translateX(0)' },
                  '86%, 100%': { transform: `translateX(-${distance}px)` },
                },
              }
            : {}),
        }}
      >
        <Box ref={labelRef} component="span" sx={{ ...TITLE_STYLE, fontSize: size }}>
          {text}
        </Box>
        {sliding ? (
          <Box component="span" aria-hidden sx={{ ...TITLE_STYLE, fontSize: size }}>
            {text}
          </Box>
        ) : null}
      </Box>
    </Box>
  );
}

export function ThemedAudioPlayer({
  attachment,
  compact = false,
  coverUrl,
  tracks,
  onSave,
  parkable = true,
}: {
  attachment?: PostAttachment;
  compact?: boolean;
  coverUrl?: string;
  tracks?: PostAttachment[];
  onSave?: (attachment: PostAttachment) => void;
  /** Offer the side panel while fetching. Off inside the side panel itself. */
  parkable?: boolean;
}) {
  const park = useParkAttachment();
  // Bumped when a fetch is handed to the side panel, so it never plays here.
  const fetchRun = useRef(0);
  const list = tracks?.length ? tracks : attachment ? [attachment] : [];
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [rate, setRate] = useState(1);
  const [ready, setReady] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [fetchPercent, setFetchPercent] = useState(0);
  const [fetchStatus, setFetchStatus] = useState('');
  const [coverOpen, setCoverOpen] = useState(false);
  const safeIndex = Math.min(index, Math.max(0, list.length - 1));
  const currentTrack = list[safeIndex];
  const src = currentTrack
    ? qdnArbitraryUrl(
        currentTrack.name,
        currentTrack.service,
        currentTrack.identifier,
        { key: currentTrack.key }
      )
    : '';
  const coverThumbnail = currentTrack?.thumbnail;
  const coverSrc = coverUrl || attachmentThumbnailUrl(coverThumbnail);
  const rawTrackTitle = currentTrack?.title || currentTrack?.filename || '';
  const trackTitle = rawTrackTitle
    ? defaultAttachmentTitle(rawTrackTitle)
    : '';

  const applyProgress = (progress: QdnResourceProgress, cancelled?: boolean) => {
    if (cancelled) return;
    setReady(progress.ready);
    setFetchPercent(progress.percent);
    setFetchStatus(progress.status);
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
  }, [volume]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = rate;
  }, [rate, src]);

  useEffect(() => {
    if (!currentTrack) return;
    let cancelled = false;
    setReady(false);
    setFetchPercent(0);
    setFetchStatus('');
    setCurrent(0);
    setDuration(0);
    void waitForQdnResource(
      currentTrack.name,
      currentTrack.service,
      currentTrack.identifier,
      {
        onProgress: (progress) => applyProgress(progress, cancelled),
      }
    ).then((ok) => {
      if (!cancelled) setReady(ok);
    });
    return () => {
      cancelled = true;
    };
  }, [
    currentTrack?.identifier,
    currentTrack?.name,
    currentTrack?.service,
  ]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !src) return;
    audio.currentTime = 0;
    audio.playbackRate = rate;
    if (playing && ready) {
      void audio.play().catch(() => setPlaying(false));
    }
  }, [src, ready]);

  const startPlayback = () => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    const play = () => {
      audio.playbackRate = rate;
      void audio.play();
      setPlaying(true);
      setFetching(false);
    };
    if (ready) {
      play();
      return;
    }
    setFetching(true);
    const run = ++fetchRun.current;
    void waitForQdnResource(
      currentTrack.name,
      currentTrack.service,
      currentTrack.identifier,
      {
        onProgress: (progress) => applyProgress(progress),
      }
    ).then((ok) => {
      setReady(ok);
      if (run !== fetchRun.current) return;
      if (ok) {
        play();
        return;
      }
      setFetching(false);
    });
  };

  const parkTrack = () => {
    if (!currentTrack) return;
    fetchRun.current += 1;
    setFetching(false);
    setPlaying(false);
    park(currentTrack);
  };

  if (!currentTrack) return null;

  const showFetchProgress = fetching && !ready;

  return (
    <Box
      data-audio-player
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? 0.5 : 1,
        containerType: 'inline-size',
      }}
      onClick={(event) => stopPostCardNavigation(event)}
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
    >
      <Player $compact={compact} data-compact={compact ? 'true' : undefined}>
        <audio
          ref={audioRef}
          src={src}
          preload="metadata"
          onTimeUpdate={() => setCurrent(audioRef.current?.currentTime || 0)}
          onLoadedMetadata={() => setDuration(audioRef.current?.duration || 0)}
          onEnded={() => {
            if (safeIndex + 1 < list.length) {
              setIndex(safeIndex + 1);
              setPlaying(true);
              return;
            }
            setPlaying(false);
          }}
        />
        <Header $compact={compact}>
          <Cover
            $compact={compact}
            $clickable={Boolean(coverSrc)}
            role={coverSrc ? 'button' : undefined}
            tabIndex={coverSrc ? 0 : undefined}
            aria-label={coverSrc ? 'View cover' : undefined}
            onClick={(event) => {
              if (!coverSrc) return;
              event.stopPropagation();
              setCoverOpen(true);
            }}
            onKeyDown={(event) => {
              if (!coverSrc) return;
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                event.stopPropagation();
                setCoverOpen(true);
              }
            }}
          >
            {coverUrl ? (
              <img
                src={coverUrl}
                alt=""
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              <AttachmentCover thumbnail={coverThumbnail} fallback="♪" />
            )}
          </Cover>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <SlidingTitle text={trackTitle} size={compact ? 13 : 15} />
            {currentTrack.name ? (
              <Typography
                variant="caption"
                color="text.secondary"
                noWrap
                data-testid="audio-publisher"
                sx={compact ? { display: 'block', fontSize: 11, lineHeight: 1.15 } : undefined}
              >
                {currentTrack.name}
              </Typography>
            ) : null}
          </Box>
        </Header>
        <Controls $compact={compact}>
          {list.length > 1 ? (
            <IconButton
              size="small"
              aria-label="Previous track"
              disabled={safeIndex === 0}
              onClick={() => {
                setIndex(safeIndex - 1);
                setPlaying(true);
              }}
            >
              <SkipPreviousIcon />
            </IconButton>
          ) : null}
          <IconButton
            size="small"
            color="primary"
            sx={compact ? { p: 0.5 } : undefined}
            aria-label={
              fetching && !playing
                ? 'Fetching audio'
                : playing
                  ? 'Pause'
                  : 'Play'
            }
            onClick={() => {
              const audio = audioRef.current;
              if (!audio) return;
              if (playing) {
                audio.pause();
                setPlaying(false);
                return;
              }
              startPlayback();
            }}
          >
            {fetching && !playing ? (
              <CircularProgress size={20} />
            ) : playing ? (
              <PauseIcon />
            ) : (
              <PlayArrowIcon />
            )}
          </IconButton>
          {list.length > 1 ? (
            <IconButton
              size="small"
              aria-label="Next track"
              disabled={safeIndex >= list.length - 1}
              onClick={() => {
                setIndex(safeIndex + 1);
                setPlaying(true);
              }}
            >
              <SkipNextIcon />
            </IconButton>
          ) : null}
          <VolumeGroup data-testid="audio-volume">
            <VolumeUpIcon sx={{ fontSize: 18, color: 'text.secondary', flexShrink: 0 }} />
            <Slider
              size="small"
              value={volume}
              min={0}
              max={1}
              step={0.05}
              onChange={(_, value) =>
                setVolume(Array.isArray(value) ? value[0] : value)
              }
              aria-label="Volume"
              sx={{ flex: 1, minWidth: 0 }}
            />
          </VolumeGroup>
          <Select
            size="small"
            value={String(rate)}
            renderValue={(value) => `${value}×`}
            inputProps={{ 'aria-label': 'Playback speed' }}
            SelectDisplayProps={{ 'aria-label': 'Playback speed' }}
            onChange={(event) => {
              event.stopPropagation();
              suppressPostNavigation();
              const next = Number(event.target.value);
              if (AUDIO_PLAYBACK_RATES.includes(next)) setRate(next);
            }}
            onClick={(event) => {
              event.stopPropagation();
              suppressPostNavigation();
            }}
            onMouseDown={(event) => {
              event.stopPropagation();
              suppressPostNavigation();
            }}
            MenuProps={{
              disableScrollLock: true,
              disablePortal: false,
              onClick: (event) => {
                event.stopPropagation();
                suppressPostNavigation();
              },
              onMouseDown: (event) => {
                event.stopPropagation();
                suppressPostNavigation();
              },
              slotProps: {
                paper: {
                  onClick: (event) => {
                    event.stopPropagation();
                    suppressPostNavigation();
                  },
                  onMouseDown: (event) => {
                    event.stopPropagation();
                    suppressPostNavigation();
                  },
                  sx: { zIndex: 2000 },
                },
              },
              anchorOrigin: { vertical: 'bottom', horizontal: 'center' },
              transformOrigin: { vertical: 'top', horizontal: 'center' },
            }}
            sx={{
              width: 72,
              minWidth: 72,
              ml: 'auto',
              flexShrink: 0,
              '@media (max-width: 1000px)': {
                width: 64,
                minWidth: 64,
                ml: 0,
              },
              height: 28,
              fontWeight: 700,
              fontSize: compact ? 12 : 13,
              '& .MuiSelect-select': {
                py: 0.25,
                pl: compact ? 0.75 : 1,
                pr: compact ? '22px !important' : '26px !important',
                overflow: 'visible',
                textOverflow: 'clip',
                whiteSpace: 'nowrap',
              },
            }}
          >
            {AUDIO_PLAYBACK_RATES.map((option) => (
              <MenuItem
                key={option}
                value={String(option)}
                onMouseDown={(event) => {
                  event.stopPropagation();
                  suppressPostNavigation();
                }}
                onClick={(event) => stopPostCardNavigation(event)}
              >
                {option}×
              </MenuItem>
            ))}
          </Select>
          {onSave ? (
            <Button
              size="small"
              data-testid="audio-save"
              onClick={(event) => {
                stopPostCardNavigation(event);
                onSave(currentTrack);
              }}
              sx={{
                flexShrink: 0,
                minWidth: compact ? 44 : 52,
                ...(compact ? { minHeight: 28, px: 0.75, py: 0.25, lineHeight: 1.2 } : {}),
              }}
            >
              Save
            </Button>
          ) : null}
        </Controls>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: compact ? 0.75 : 1,
            width: '100%',
          }}
        >
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ minWidth: compact ? 28 : 32, fontSize: compact ? 11 : undefined }}
          >
            {formatTime(current)}
          </Typography>
          {showFetchProgress && fetchPercent <= 0 ? (
            <LinearProgress
              aria-label="Fetching audio from QDN"
              sx={{ flex: 1, height: 4, borderRadius: 2 }}
            />
          ) : (
            <Slider
              size="small"
              value={showFetchProgress ? fetchPercent : current}
              min={0}
              max={showFetchProgress ? 100 : duration || 1}
              disabled={showFetchProgress}
              onChange={(_, value) => {
                if (showFetchProgress) return;
                const next = Array.isArray(value) ? value[0] : value;
                if (audioRef.current) audioRef.current.currentTime = next;
                setCurrent(next);
              }}
              aria-label={
                showFetchProgress ? 'Fetching audio from QDN' : 'Seek'
              }
              sx={{
                flex: 1,
                minWidth: 0,
                ...(compact
                  ? {
                      py: '10px',
                      '& .MuiSlider-thumb': { width: 14, height: 14 },
                    }
                  : {}),
              }}
            />
          )}
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{
              minWidth: compact ? 28 : 32,
              textAlign: 'right',
              fontSize: compact ? 11 : undefined,
            }}
          >
            {showFetchProgress
              ? `${Math.round(fetchPercent)}%`
              : formatTime(duration)}
          </Typography>
        </Box>
        {showFetchProgress ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <Typography variant="caption" color="text.secondary" sx={{ flex: 1 }}>
              {`Fetching from QDN… ${Math.round(fetchPercent)}%`}
              {fetchStatus ? ` · ${fetchStatus.toLowerCase()}` : ''}
            </Typography>
            {parkable ? <ParkButton onClick={parkTrack} /> : null}
          </Box>
        ) : null}
      </Player>
      {list.length > 1 ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
          {list.map((track, trackIndex) => (
            <Box
              key={trackKey(track, trackIndex)}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.5,
                minWidth: 0,
                width: '100%',
              }}
            >
              <TrackButton
                type="button"
                $active={trackIndex === safeIndex}
                onClick={() => {
                  if (trackIndex === safeIndex) {
                    startPlayback();
                    return;
                  }
                  setIndex(trackIndex);
                  setPlaying(true);
                }}
              >
                <Typography variant="caption" color="text.secondary" sx={{ width: 18 }}>
                  {trackIndex + 1}
                </Typography>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography noWrap fontWeight={trackIndex === safeIndex ? 700 : 500}>
                    {defaultAttachmentTitle(track.title || track.filename)}
                  </Typography>
                </Box>
              </TrackButton>
              {onSave ? (
                <Button size="small" onClick={() => onSave(track)}>
                  Save
                </Button>
              ) : null}
            </Box>
          ))}
        </Box>
      ) : null}
      <ImageViewer
        open={coverOpen && Boolean(coverSrc)}
        images={coverSrc ? [coverSrc] : []}
        index={0}
        authorName={currentTrack?.name}
        onClose={() => setCoverOpen(false)}
        onIndexChange={() => undefined}
      />
    </Box>
  );
}
