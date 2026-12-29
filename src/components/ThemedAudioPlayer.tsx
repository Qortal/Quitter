import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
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
import VolumeOffIcon from '@mui/icons-material/VolumeOff';
import AddPhotoAlternateIcon from '@mui/icons-material/AddPhotoAlternate';
import {
  attachmentThumbnailUrl,
  defaultAttachmentTitle,
  fetchQdnBlob,
  playableAudioMime,
  qdnArbitraryUrl,
  rememberQdnBlob,
  typedQdnBlob,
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
import { withQuietBoundary } from './RenderBoundary';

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

function CoverEditBadge() {
  return (
    <Box
      aria-hidden
      sx={{
        position: 'absolute',
        right: 3,
        bottom: 3,
        width: 22,
        height: 22,
        borderRadius: '50%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        bgcolor: 'rgba(0, 0, 0, 0.6)',
        color: '#fff',
        pointerEvents: 'none',
      }}
    >
      <AddPhotoAlternateIcon sx={{ fontSize: 14 }} />
    </Box>
  );
}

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

export type AudioTrackPreview = {
  /** A file picked in the composer: plays from the device, not QDN. */
  src?: string;
  coverUrl?: string;
  /** Not on QDN yet: never ask the node for it. */
  local?: boolean;
};

function errorName(error: unknown): string {
  return error && typeof error === 'object' && 'name' in error
    ? String((error as { name?: unknown }).name)
    : '';
}

function ThemedAudioPlayerContent({
  attachment,
  compact = false,
  coverUrl,
  tracks,
  onSave,
  parkable = true,
  previews,
  onCoverClick,
  renderActions,
  startIndex = 0,
  listMaxHeight,
}: {
  attachment?: PostAttachment;
  compact?: boolean;
  coverUrl?: string;
  tracks?: PostAttachment[];
  onSave?: (attachment: PostAttachment) => void;
  /** Offer the side panel while fetching. Off inside the side panel itself. */
  parkable?: boolean;
  /** Per track, by index: local sources and covers shown before publishing. */
  previews?: Array<AudioTrackPreview | undefined>;
  /** Makes the cover a button that adds or changes the track's thumbnail. */
  onCoverClick?: (track: PostAttachment, index: number) => void;
  /** Controls shown in place of Save, on the player and on each track row. */
  renderActions?: (track: PostAttachment, index: number) => ReactNode;
  /** The track it opens at. */
  startIndex?: number;
  /** A long list scrolls inside this height instead of stretching the post. */
  listMaxHeight?: number;
}) {
  const park = useParkAttachment();
  // Bumped when a fetch is handed to the side panel, so it never plays here.
  const fetchRun = useRef(0);
  const list = tracks?.length ? tracks : attachment ? [attachment] : [];
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [index, setIndex] = useState(startIndex);
  const listRef = useRef<HTMLDivElement | null>(null);
  // A list opened at a later track shows it; the page itself stays put.
  useEffect(() => {
    const box = listRef.current;
    const row = box?.children[startIndex];
    if (!box || !row || startIndex <= 0) return;
    box.scrollTop +=
      row.getBoundingClientRect().top - box.getBoundingClientRect().top;
  }, [startIndex]);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  // Muting keeps the volume, so unmuting comes back to it.
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [ready, setReady] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [fetchPercent, setFetchPercent] = useState(0);
  const [fetchStatus, setFetchStatus] = useState('');
  const [coverOpen, setCoverOpen] = useState(false);
  const [blobSrc, setBlobSrc] = useState('');
  const [failed, setFailed] = useState(false);
  // The listener asked for sound; survives the wait for QDN and source swaps.
  const wantPlay = useRef(false);
  const playPending = useRef(false);
  // 0 streaming, 1 reloaded once, 2 playing a downloaded copy, 3 gave up.
  const recovery = useRef(0);
  const mediaError = useRef(false);
  const safeIndex = Math.min(index, Math.max(0, list.length - 1));
  const currentTrack = list[safeIndex];
  const preview = previews?.[safeIndex];
  const localSrc = preview?.src || '';
  const localOnly = Boolean(preview?.local);
  const qdnSrc = currentTrack
    ? qdnArbitraryUrl(
        currentTrack.name,
        currentTrack.service,
        currentTrack.identifier,
        { key: currentTrack.key }
      )
    : '';
  // No source until QDN has built the file: an early `async` request fails,
  // and the element never retries it on its own (silent 0:00 on phones).
  const mediaSrc =
    localSrc || blobSrc || (ready && !localOnly ? qdnSrc : '');
  const coverThumbnail = currentTrack?.thumbnail;
  const shownCoverUrl = preview?.coverUrl || coverUrl;
  const coverSrc = shownCoverUrl || attachmentThumbnailUrl(coverThumbnail);
  const coverEditable = Boolean(onCoverClick);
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
    audio.muted = muted;
  }, [muted]);

  const silent = muted || volume === 0;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = rate;
  }, [rate, mediaSrc]);

  useEffect(() => {
    if (!blobSrc) return;
    return () => URL.revokeObjectURL(blobSrc);
  }, [blobSrc]);

  useEffect(() => {
    if (!currentTrack) return;
    let cancelled = false;
    recovery.current = 0;
    mediaError.current = false;
    setBlobSrc('');
    setFailed(false);
    setBuffering(false);
    setCurrent(0);
    setDuration(0);
    if (localSrc || localOnly) {
      setReady(Boolean(localSrc));
      setFetchPercent(100);
      setFetchStatus('');
      return;
    }
    setReady(false);
    setFetchPercent(0);
    setFetchStatus('');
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
    localSrc,
    localOnly,
  ]);

  const giveUp = () => {
    recovery.current = 3;
    wantPlay.current = false;
    setPlaying(false);
    setFetching(false);
    setBuffering(false);
    setFailed(true);
  };

  // A failed stream is reloaded once, then downloaded whole and played from a
  // typed blob: some phone WebViews refuse `FILE` audio served as octet-stream.
  const recover = () => {
    const audio = audioRef.current;
    const track = currentTrack;
    if (!audio || !track) return;
    if (localSrc || localOnly || recovery.current >= 2) {
      giveUp();
      return;
    }
    if (recovery.current === 0) {
      recovery.current = 1;
      mediaError.current = false;
      audio.load();
      if (wantPlay.current) playAudio();
      return;
    }
    recovery.current = 2;
    setPlaying(false);
    setFetching(true);
    const run = ++fetchRun.current;
    const mimeType = playableAudioMime(track);
    void fetchQdnBlob(track.name, track.service, track.identifier, {
      key: track.key,
      iv: track.iv,
      mimeType,
    })
      .then((blob) => {
        rememberQdnBlob(track.name, track.service, track.identifier, blob);
        if (run !== fetchRun.current) return;
        mediaError.current = false;
        setBlobSrc(URL.createObjectURL(typedQdnBlob(blob, mimeType)));
        setFetching(false);
      })
      .catch(() => {
        if (run === fetchRun.current) giveUp();
      });
  };

  const playAudio = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = rate;
    setPlaying(true);
    setFetching(false);
    setFailed(false);
    playPending.current = true;
    let attempt: Promise<void> | undefined;
    try {
      attempt = audio.play();
    } catch (error) {
      attempt = Promise.reject(error);
    }
    void Promise.resolve(attempt)
      .then(() => {
        playPending.current = false;
      })
      .catch((error: unknown) => {
        playPending.current = false;
        const name = errorName(error);
        // A newer source or a pause replaced this attempt.
        if (name === 'AbortError') return;
        if (name === 'NotAllowedError') {
          wantPlay.current = false;
          setPlaying(false);
          return;
        }
        recover();
      });
  };

  useEffect(() => {
    if (!mediaSrc || !wantPlay.current) return;
    playAudio();
    // Only a new source starts playback; playAudio changes every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaSrc]);

  const startPlayback = () => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    wantPlay.current = true;
    setFailed(false);
    if (recovery.current >= 3) recovery.current = 0;
    if (mediaSrc) {
      if (mediaError.current) recover();
      else playAudio();
      return;
    }
    if (localOnly) return;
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
      if (ok) return; // the new source starts playing once it is attached
      wantPlay.current = false;
      setFetching(false);
      setFailed(true);
    });
  };

  const parkTrack = () => {
    if (!currentTrack) return;
    fetchRun.current += 1;
    wantPlay.current = false;
    setFetching(false);
    setPlaying(false);
    park(currentTrack);
  };

  const openCover = () => {
    if (onCoverClick && currentTrack) {
      onCoverClick(currentTrack, safeIndex);
      return;
    }
    if (coverSrc) setCoverOpen(true);
  };

  const selectTrack = (trackIndex: number) => {
    wantPlay.current = true;
    setIndex(trackIndex);
    setPlaying(true);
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
          src={mediaSrc || undefined}
          preload="metadata"
          onTimeUpdate={() => setCurrent(audioRef.current?.currentTime || 0)}
          onLoadedMetadata={() => setDuration(audioRef.current?.duration || 0)}
          onDurationChange={() => {
            const next = audioRef.current?.duration || 0;
            if (Number.isFinite(next) && next > 0) setDuration(next);
          }}
          onPlay={() => setPlaying(true)}
          onPlaying={() => {
            setPlaying(true);
            setBuffering(false);
          }}
          onWaiting={() => setBuffering(true)}
          onCanPlay={() => setBuffering(false)}
          onPause={() => {
            setBuffering(false);
            const audio = audioRef.current;
            if (audio?.ended || playPending.current) return;
            wantPlay.current = false;
            setPlaying(false);
          }}
          onError={() => {
            if (!mediaSrc) return;
            mediaError.current = true;
            setBuffering(false);
            // A pending play() rejects for the same failure and recovers.
            if (wantPlay.current && !playPending.current) recover();
          }}
          onEnded={() => {
            if (safeIndex + 1 < list.length) {
              selectTrack(safeIndex + 1);
              return;
            }
            wantPlay.current = false;
            setPlaying(false);
          }}
        />
        <Header $compact={compact}>
          <Cover
            $compact={compact}
            $clickable={coverEditable || Boolean(coverSrc)}
            role={coverEditable || coverSrc ? 'button' : undefined}
            tabIndex={coverEditable || coverSrc ? 0 : undefined}
            aria-label={
              coverEditable
                ? coverSrc
                  ? 'Change thumbnail'
                  : 'Add thumbnail'
                : coverSrc
                  ? 'View cover'
                  : undefined
            }
            onClick={(event) => {
              if (!coverEditable && !coverSrc) return;
              event.stopPropagation();
              openCover();
            }}
            onKeyDown={(event) => {
              if (!coverEditable && !coverSrc) return;
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                event.stopPropagation();
                openCover();
              }
            }}
            sx={{ position: 'relative' }}
          >
            {shownCoverUrl ? (
              <img
                src={shownCoverUrl}
                alt=""
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              <AttachmentCover thumbnail={coverThumbnail} fallback="♪" />
            )}
            {coverEditable ? <CoverEditBadge /> : null}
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
              onClick={() => selectTrack(safeIndex - 1)}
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
                wantPlay.current = false;
                fetchRun.current += 1;
                audio.pause();
                setPlaying(false);
                setFetching(false);
                return;
              }
              startPlayback();
            }}
          >
            {(fetching && !playing) || (playing && buffering) ? (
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
              onClick={() => selectTrack(safeIndex + 1)}
            >
              <SkipNextIcon />
            </IconButton>
          ) : null}
          <VolumeGroup data-testid="audio-volume">
            <IconButton
              size="small"
              aria-label={silent ? 'Unmute' : 'Mute'}
              aria-pressed={silent}
              onClick={() => {
                if (silent) {
                  setMuted(false);
                  // Dragged all the way down: unmuting needs some sound.
                  if (volume === 0) setVolume(0.9);
                } else {
                  setMuted(true);
                }
              }}
              sx={{ p: 0.25, flexShrink: 0, color: 'text.secondary' }}
            >
              {silent ? (
                <VolumeOffIcon sx={{ fontSize: 18 }} />
              ) : (
                <VolumeUpIcon sx={{ fontSize: 18 }} />
              )}
            </IconButton>
            <Slider
              size="small"
              value={muted ? 0 : volume}
              min={0}
              max={1}
              step={0.05}
              onChange={(_, value) => {
                setMuted(false);
                setVolume(Array.isArray(value) ? value[0] : value);
              }}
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
                  onClick: (event: ReactMouseEvent) => {
                    event.stopPropagation();
                    suppressPostNavigation();
                  },
                  onMouseDown: (event: ReactMouseEvent) => {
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
          {renderActions && list.length === 1 ? (
            <Box sx={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
              {renderActions(currentTrack, safeIndex)}
            </Box>
          ) : onSave ? (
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
        {failed && !fetching ? (
          <Typography variant="caption" color="error" data-testid="audio-error">
            Couldn't play this audio. Tap play to try again.
          </Typography>
        ) : null}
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
        <Box
          ref={listRef}
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: 0.5,
            ...(listMaxHeight
              ? {
                  maxHeight: listMaxHeight,
                  overflowY: 'auto',
                  overscrollBehavior: 'contain',
                }
              : {}),
          }}
        >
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
                  selectTrack(trackIndex);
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
              {renderActions ? (
                renderActions(track, trackIndex)
              ) : onSave ? (
                <Button size="small" onClick={() => onSave(track)}>
                  Save
                </Button>
              ) : null}
            </Box>
          ))}
        </Box>
      ) : null}
      <ImageViewer
        open={coverOpen && !coverEditable && Boolean(coverSrc)}
        images={coverSrc ? [coverSrc] : []}
        index={0}
        authorName={currentTrack?.name}
        onClose={() => setCoverOpen(false)}
        onIndexChange={() => undefined}
      />
    </Box>
  );
}

// One that breaks hides itself, not the post around it.
export const ThemedAudioPlayer = withQuietBoundary(
  ThemedAudioPlayerContent,
  'ThemedAudioPlayer'
);
