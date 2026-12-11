import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import PlayCircleIcon from '@mui/icons-material/PlayCircle';
import { useSetAtom } from 'jotai';
import { TorqVideoPlayer } from './TorqVideoPlayer';
import { usePostImageUrls } from '../hooks/usePostImageUrls';
import { backgroundVideosAtom } from '../state/global/backgroundVideos';
import {
  parkBackgroundVideo,
  type BackgroundVideoEncryption,
  type BackgroundVideoPost,
} from '../utils/backgroundVideos';
import {
  videoFrameLayout,
  videoOrientation,
  type VideoFrameSize,
  type VideoOrientation,
} from '../utils/videoFrame';

function useVideoShape(
  poster: string | undefined,
  playing: boolean,
  videoRef: RefObject<HTMLVideoElement | null>
) {
  const [ratio, setRatio] = useState<{ width: number; height: number } | null>(
    null
  );

  useEffect(() => {
    if (!poster) return;
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (cancelled || !image.naturalWidth || !image.naturalHeight) return;
      setRatio({ width: image.naturalWidth, height: image.naturalHeight });
    };
    image.src = poster;
    return () => {
      cancelled = true;
    };
  }, [poster]);

  useEffect(() => {
    if (!playing) return;
    const video = videoRef.current;
    if (!video) return;
    const read = () => {
      if (!video.videoWidth || !video.videoHeight) return;
      setRatio({ width: video.videoWidth, height: video.videoHeight });
    };
    video.addEventListener('loadedmetadata', read);
    read();
    return () => video.removeEventListener('loadedmetadata', read);
  }, [playing, videoRef]);

  const orientation: VideoOrientation = ratio
    ? videoOrientation(ratio.width, ratio.height)
    : 'horizontal';
  return { orientation, ratio };
}

export function InlinePostVideo({
  title,
  poster,
  filename,
  resource,
  encryption,
  post,
  size = 'post',
  hideCaption = false,
  playRequest = 0,
  badge,
  startAt,
}: {
  title: string;
  poster?: string;
  filename?: string;
  resource: { name: string; service: string; identifier: string };
  encryption?: BackgroundVideoEncryption;
  post?: BackgroundVideoPost;
  size?: VideoFrameSize;
  hideCaption?: boolean;
  /** Bump this to start playback from outside the frame. */
  playRequest?: number;
  /** Shown over the poster, bottom right, until the video plays. */
  badge?: ReactNode;
  /** Seconds to start at: a shared link's `?t=`. */
  startAt?: number;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (playRequest > 0) setPlaying(true);
  }, [playRequest]);
  const setBackgroundVideos = useSetAtom(backgroundVideosAtom);
  // A Q-Tube thumbnail is base64, often over a megabyte: shown through a
  // shared blob: URL while this frame is here. The background player is
  // handed the poster as it came, since it outlives the frame.
  const posterSources = useMemo(() => (poster ? [poster] : []), [poster]);
  const shownPoster = usePostImageUrls(posterSources)[0];
  const { orientation, ratio } = useVideoShape(shownPoster, playing, videoRef);
  const layout = videoFrameLayout(orientation, size, ratio);

  const minimize = () => {
    setBackgroundVideos((current) =>
      parkBackgroundVideo(current, {
        name: resource.name,
        service: resource.service,
        identifier: resource.identifier,
        title: title || filename || 'Video',
        poster,
        filename,
        ...(encryption ? { encryption } : {}),
        ...(post ? { post } : {}),
      })
    );
    setPlaying(false);
  };

  return (
    <div
      data-testid="inline-video"
      data-orientation={orientation}
      data-video-size={size}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      style={layout.root}
    >
      <div style={layout.shell}>
        <div
          style={{
            position: 'relative',
            width: '100%',
            overflow: 'hidden',
            background: '#000',
            // An embed card clips its own corners around a full-width frame.
            borderRadius: size === 'quote' ? 12 : size === 'embed' ? 0 : 16,
            ...layout.frame,
          }}
        >
          {playing ? (
            <div style={{ position: 'absolute', inset: 0 }}>
              <TorqVideoPlayer
                playWhenReady
                embed={size === 'embed'}
                poster={shownPoster}
                filename={filename}
                resource={resource}
                encryption={encryption}
                videoRef={videoRef}
                onMinimize={minimize}
                startAt={startAt}
              />
            </div>
          ) : (
            <button
              type="button"
              aria-label={`Play ${title}`}
              onClick={(event) => {
                event.stopPropagation();
                setPlaying(true);
              }}
              style={{
                position: 'absolute',
                inset: 0,
                display: 'block',
                padding: 0,
                border: 0,
                background: '#000',
                color: '#fff',
                cursor: 'pointer',
              }}
            >
              {shownPoster && size === 'embed' ? (
                // A blurred copy fills the bars beside a portrait or 4:3 poster.
                <img
                  src={shownPoster}
                  alt=""
                  aria-hidden
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    filter: 'blur(22px) brightness(0.6) saturate(1.2)',
                    transform: 'scale(1.2)',
                  }}
                />
              ) : null}
              {shownPoster ? (
                <img
                  src={shownPoster}
                  alt=""
                  style={{
                    position: 'relative',
                    width: '100%',
                    height: '100%',
                    objectFit: size === 'embed' ? 'contain' : 'cover',
                    display: 'block',
                  }}
                />
              ) : null}
              {badge ? (
                <span
                  style={{
                    position: 'absolute',
                    right: 10,
                    bottom: 10,
                    padding: '3px 7px',
                    borderRadius: 6,
                    background: 'rgba(0, 0, 0, 0.72)',
                    color: '#fff',
                    fontSize: 12,
                    fontWeight: 700,
                    lineHeight: 1.2,
                    letterSpacing: '0.01em',
                    pointerEvents: 'none',
                  }}
                >
                  {badge}
                </span>
              ) : null}
              <PlayCircleIcon
                sx={{
                  position: 'absolute',
                  top: '50%',
                  left: '50%',
                  transform: 'translate(-50%, -50%)',
                  fontSize: size === 'quote' ? 40 : size === 'embed' ? 52 : 64,
                  color: 'rgba(255, 255, 255, 0.92)',
                  pointerEvents: 'none',
                }}
              />
            </button>
          )}
        </div>
        {title && !hideCaption ? (
          <div
            style={{
              marginTop: 6,
              fontSize: size === 'quote' ? 12 : 14,
              fontWeight: 700,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {title}
          </div>
        ) : null}
      </div>
    </div>
  );
}
