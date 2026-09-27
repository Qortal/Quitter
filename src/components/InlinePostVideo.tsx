import { useEffect, useRef, useState, type RefObject } from 'react';
import PlayCircleIcon from '@mui/icons-material/PlayCircle';
import { useSetAtom } from 'jotai';
import { TorqVideoPlayer } from './TorqVideoPlayer';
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
}: {
  title: string;
  poster?: string;
  filename?: string;
  resource: { name: string; service: string; identifier: string };
  encryption?: BackgroundVideoEncryption;
  post?: BackgroundVideoPost;
  size?: VideoFrameSize;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const setBackgroundVideos = useSetAtom(backgroundVideosAtom);
  const { orientation, ratio } = useVideoShape(poster, playing, videoRef);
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
            borderRadius: size === 'quote' ? 12 : 16,
            ...layout.frame,
          }}
        >
          {playing ? (
            <div style={{ position: 'absolute', inset: 0 }}>
              <TorqVideoPlayer
                playWhenReady
                poster={poster}
                filename={filename}
                resource={resource}
                encryption={encryption}
                videoRef={videoRef}
                onMinimize={minimize}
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
              {poster ? (
                <img
                  src={poster}
                  alt=""
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    display: 'block',
                  }}
                />
              ) : null}
              <PlayCircleIcon
                sx={{
                  position: 'absolute',
                  top: '50%',
                  left: '50%',
                  transform: 'translate(-50%, -50%)',
                  fontSize: size === 'quote' ? 40 : 64,
                  color: 'rgba(255, 255, 255, 0.92)',
                  pointerEvents: 'none',
                }}
              />
            </button>
          )}
        </div>
        {title ? (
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
