import { useId } from 'react';
import { keyframes, styled } from '@mui/system';
import { useResourceStatus, type Service } from 'qapp-core';
import torqMark from '../assets/images/torq-mark-small.webp';

type LoadingStatus = ReturnType<typeof useResourceStatus>['status'];

const TORQ_CYAN = '#22b8f0';
const TORQ_BLUE = '#1d9bf0';
const TORQ_VIOLET = '#7856ff';

const spin = keyframes({
  from: { transform: 'rotate(0deg)' },
  to: { transform: 'rotate(360deg)' },
});

const breathe = keyframes({
  '0%, 100%': { transform: 'scale(1)', opacity: 0.92 },
  '50%': { transform: 'scale(1.06)', opacity: 1 },
});

const shimmer = keyframes({
  from: { transform: 'translateX(-100%)' },
  to: { transform: 'translateX(100%)' },
});

const glow = keyframes({
  '0%, 100%': { opacity: 0.55 },
  '50%': { opacity: 0.9 },
});

const Root = styled('div')({
  position: 'absolute',
  inset: 0,
  // Over the library's own fetch overlay (500), under the corner actions (700).
  zIndex: 600,
  overflow: 'hidden',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: '#05080d',
  color: '#fff',
  containerType: 'size',
  fontFamily: 'inherit',
  userSelect: 'none',
});

const Backdrop = styled('div')({
  position: 'absolute',
  inset: -24,
  backgroundPosition: 'center',
  backgroundSize: 'cover',
  filter: 'blur(18px) saturate(1.2)',
  opacity: 0.55,
  transform: 'scale(1.08)',
});

const Shade = styled('div')({
  position: 'absolute',
  inset: 0,
  background: `radial-gradient(120% 90% at 50% 42%, rgba(29, 155, 240, 0.22) 0%, rgba(120, 86, 255, 0.10) 38%, rgba(5, 8, 13, 0.78) 72%, rgba(5, 8, 13, 0.92) 100%)`,
  animation: `${glow} 3.2s ease-in-out infinite`,
});

const Center = styled('div')({
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 10,
  padding: '0 16px',
  textAlign: 'center',
  maxWidth: '100%',
  '@container (max-height: 200px)': { gap: 4 },
});

const RingBox = styled('div')({
  position: 'relative',
  width: 76,
  height: 76,
  flexShrink: 0,
  '@container (max-width: 380px), (max-height: 240px)': {
    width: 56,
    height: 56,
  },
  '@container (max-height: 150px)': {
    width: 40,
    height: 40,
  },
});

const RingSvg = styled('svg', {
  shouldForwardProp: (prop) => prop !== '$spinning',
})<{ $spinning: boolean }>(({ $spinning }) => ({
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  transform: 'rotate(-90deg)',
  overflow: 'visible',
  '& [data-arc]': {
    transition: 'stroke-dashoffset 0.6s ease',
    transformBox: 'fill-box',
    transformOrigin: '50% 50%',
    animation: $spinning ? `${spin} 1.1s linear infinite` : 'none',
  },
}));

const Mark = styled('img')({
  position: 'absolute',
  inset: '22%',
  width: '56%',
  height: '56%',
  objectFit: 'contain',
  filter: `drop-shadow(0 0 10px rgba(34, 184, 240, 0.55))`,
  animation: `${breathe} 2.4s ease-in-out infinite`,
});

const Label = styled('div')({
  fontSize: 15,
  fontWeight: 700,
  letterSpacing: '-0.01em',
  lineHeight: 1.25,
  textShadow: '0 1px 8px rgba(0, 0, 0, 0.6)',
  '@container (max-width: 380px), (max-height: 240px)': { fontSize: 13 },
});

const Meta = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'center',
  alignItems: 'center',
  gap: 6,
  fontSize: 12,
  fontWeight: 600,
  color: 'rgba(255, 255, 255, 0.72)',
  fontVariantNumeric: 'tabular-nums',
  '@container (max-height: 150px)': { display: 'none' },
});

const Pill = styled('span', {
  shouldForwardProp: (prop) => prop !== '$warn',
})<{ $warn?: boolean }>(({ $warn }) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '3px 9px',
  borderRadius: 999,
  background: $warn ? 'rgba(255, 173, 31, 0.14)' : 'rgba(29, 155, 240, 0.16)',
  border: `1px solid ${$warn ? 'rgba(255, 173, 31, 0.35)' : 'rgba(29, 155, 240, 0.38)'}`,
  color: $warn ? '#ffc861' : '#8fd3ff',
  whiteSpace: 'nowrap',
  '&::before': {
    content: '""',
    width: 6,
    height: 6,
    borderRadius: '50%',
    background: 'currentColor',
    boxShadow: '0 0 6px currentColor',
  },
}));

const Retry = styled('button')({
  marginTop: 4,
  padding: '7px 18px',
  border: 0,
  borderRadius: 999,
  background: `linear-gradient(135deg, ${TORQ_BLUE}, ${TORQ_VIOLET})`,
  color: '#fff',
  font: 'inherit',
  fontSize: 13,
  fontWeight: 700,
  cursor: 'pointer',
  boxShadow: '0 4px 16px rgba(29, 155, 240, 0.35)',
  transition: 'transform 0.15s ease, box-shadow 0.15s ease',
  '&:hover': {
    transform: 'translateY(-1px)',
    boxShadow: '0 6px 20px rgba(29, 155, 240, 0.5)',
  },
});

const Track = styled('div')({
  position: 'absolute',
  left: 0,
  right: 0,
  bottom: 0,
  height: 3,
  background: 'rgba(255, 255, 255, 0.08)',
  overflow: 'hidden',
});

const Fill = styled('div')({
  position: 'relative',
  height: '100%',
  background: `linear-gradient(90deg, ${TORQ_CYAN}, ${TORQ_BLUE} 55%, ${TORQ_VIOLET})`,
  boxShadow: `0 0 12px ${TORQ_BLUE}`,
  transition: 'width 0.6s ease',
  overflow: 'hidden',
  '&::after': {
    content: '""',
    position: 'absolute',
    inset: 0,
    background:
      'linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.55), transparent)',
    animation: `${shimmer} 1.6s ease-in-out infinite`,
  },
});

/** Statuses the library's own fetch overlay covers the video for. */
function videoLoadingVisible(status: LoadingStatus): boolean {
  return status !== 'INITIAL' && status !== 'READY';
}

function videoLoadingLabel(status: LoadingStatus): string {
  switch (status) {
    case 'SEARCHING':
      return 'Finding peers on Qortal…';
    case 'DOWNLOADING':
    case 'MISSING_DATA':
      return 'Fetching from Qortal';
    case 'REFETCHING':
      return 'Reconnecting to peers…';
    case 'DOWNLOADED':
    case 'BUILDING':
      return 'Building video…';
    case 'FAILED_TO_DOWNLOAD':
      return 'Couldn’t reach peers for this video';
    case 'BUILD_FAILED':
      return 'This video couldn’t be built';
    case 'NOT_PUBLISHED':
      return 'This video file was never published';
    case 'BLOCKED':
      return 'This video is blocked on your node';
    case 'UNSUPPORTED':
      return 'This video can’t be played here';
    default:
      return 'Loading video…';
  }
}

function formatTimeLeft(seconds: number | undefined): string | null {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }
  if (seconds < 60) return `${Math.ceil(seconds)}s left`;
  if (seconds < 3600) {
    const minutes = Math.floor(seconds / 60);
    const secs = Math.ceil(seconds % 60);
    return secs > 0 ? `${minutes}m ${secs}s left` : `${minutes}m left`;
  }
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.ceil((seconds % 3600) / 60);
  return minutes > 0 ? `${hours}h ${minutes}m left` : `${hours}h left`;
}

const RING_RADIUS = 34;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/**
 * Torq's own face for a video still fetching from QDN. It reads the same
 * download the player started, and sits over the library's plain overlay.
 */
export function TorqVideoLoading({
  resource,
  filename,
  poster,
}: {
  resource: { name: string; service: string; identifier: string };
  filename?: string;
  poster?: string;
}) {
  const gradientId = useId();
  const {
    status,
    percentLoaded,
    numberOfPeers,
    estimatedTimeRemaining,
    downloadResource,
  } = useResourceStatus({
    resource: {
      name: resource.name,
      service: resource.service as Service,
      identifier: resource.identifier,
    },
    filename,
    isGlobal: true,
    disableAutoFetch: true,
  });

  if (!videoLoadingVisible(status)) return null;

  const percent = Number.isFinite(percentLoaded)
    ? Math.max(0, Math.min(100, percentLoaded))
    : 0;
  const failed =
    status === 'FAILED_TO_DOWNLOAD' ||
    status === 'BUILD_FAILED' ||
    status === 'NOT_PUBLISHED' ||
    status === 'BLOCKED' ||
    status === 'UNSUPPORTED';
  const fetching =
    status === 'DOWNLOADING' ||
    status === 'MISSING_DATA' ||
    status === 'REFETCHING';
  const determinate = fetching && percent > 0;
  const timeLeft = fetching ? formatTimeLeft(estimatedTimeRemaining) : null;
  const arc = determinate ? percent / 100 : 0.28;

  return (
    <Root
      data-testid="torq-video-loading"
      data-status={status}
      role="status"
      aria-live="polite"
    >
      {poster ? (
        <Backdrop
          aria-hidden
          style={{ backgroundImage: `url("${poster.replace(/"/g, '%22')}")` }}
        />
      ) : null}
      <Shade aria-hidden />
      <Center>
        {failed ? null : (
          <RingBox>
            <RingSvg viewBox="0 0 76 76" aria-hidden $spinning={!determinate}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor={TORQ_CYAN} />
                  <stop offset="60%" stopColor={TORQ_BLUE} />
                  <stop offset="100%" stopColor={TORQ_VIOLET} />
                </linearGradient>
              </defs>
              <circle
                cx="38"
                cy="38"
                r={RING_RADIUS}
                fill="rgba(5, 8, 13, 0.45)"
                stroke="rgba(255, 255, 255, 0.12)"
                strokeWidth="4"
              />
              <circle
                data-arc=""
                cx="38"
                cy="38"
                r={RING_RADIUS}
                fill="none"
                stroke={`url(#${gradientId})`}
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={RING_LENGTH}
                strokeDashoffset={RING_LENGTH * (1 - arc)}
              />
            </RingSvg>
            <Mark src={torqMark} alt="" draggable={false} />
          </RingBox>
        )}
        <Label>{videoLoadingLabel(status)}</Label>
        {failed ? null : (
          <Meta>
            {determinate ? <span>{percent.toFixed(0)}%</span> : null}
            {timeLeft ? <span>· {timeLeft}</span> : null}
            {numberOfPeers !== undefined &&
            status !== 'BUILDING' &&
            status !== 'DOWNLOADED' ? (
              <Pill $warn={numberOfPeers === 0}>
                {numberOfPeers === 1 ? '1 peer' : `${numberOfPeers} peers`}
              </Pill>
            ) : null}
          </Meta>
        )}
        {status === 'FAILED_TO_DOWNLOAD' ? (
          <Retry
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              downloadResource();
            }}
          >
            Try again
          </Retry>
        ) : null}
      </Center>
      {fetching ? (
        <Track aria-hidden>
          <Fill style={{ width: `${Math.max(percent, 2)}%` }} />
        </Track>
      ) : null}
    </Root>
  );
}
