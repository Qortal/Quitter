import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import DownloadIcon from '@mui/icons-material/Download';
import PictureInPictureAltOutlinedIcon from '@mui/icons-material/PictureInPictureAltOutlined';
import StayCurrentLandscapeIcon from '@mui/icons-material/StayCurrentLandscape';
import { showSuccess, VideoPlayer, type Service } from 'qapp-core';
import type { BackgroundVideoEncryption } from '../utils/backgroundVideos';
import { saveQdnFile } from '../utils/saveQdnFile';
import { lockScreenOrientation } from '../utils/screenOrientation';
import {
  fillMobileFullscreenVideo,
  findFullscreenButton,
  hidePlayingControls,
  isCenterPlayButton,
  compactOptionMetrics,
  layoutVideoControls,
  pointerHoldsControls,
  revealPlayingControls,
  VIDEO_FULLSCREEN_IDLE_MS,
  VIDEO_CORNER_GAP,
  VIDEO_CORNER_INSET,
  VIDEO_CORNER_SIZE,
  videoCornerReserve,
} from '../utils/videoControlLayout';
import { useQortalFullScreen } from '../hooks/useQortalFullScreen';
import { TorqVideoLoading } from './TorqVideoLoading';
import { showFailure } from '../utils/showFailure';
import { withQuietBoundary } from './RenderBoundary';

/**
 * The player fullscreens its own frame. A save control outside that frame
 * disappears, so this returns the frame to portal into.
 */
export function fullscreenSaveHost(
  player: HTMLElement | null,
  fullscreen: Element | null
): HTMLElement | null {
  if (!player || !fullscreen || fullscreen === player) return null;
  if (!player.contains(fullscreen)) return null;
  return fullscreen as HTMLElement;
}

function currentFullscreenElement(): Element | null {
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
  };
  return document.fullscreenElement || doc.webkitFullscreenElement || null;
}

const cornerButtonStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: VIDEO_CORNER_SIZE,
  height: VIDEO_CORNER_SIZE,
  flexShrink: 0,
  padding: 0,
  border: 0,
  borderRadius: 999,
  background: 'rgba(0, 0, 0, 0.3)',
  color: '#fff',
  cursor: 'pointer',
  transition:
    'background-color 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease',
};

const cornerButtonHoverStyle: CSSProperties = {
  background: 'rgba(255, 255, 255, 0.24)',
  transform: 'scale(1.08)',
  boxShadow: '0 0 0 1px rgba(255, 255, 255, 0.4)',
};

function videoDownloadName(filename: string | undefined, identifier: string) {
  const trimmed = filename?.trim();
  if (trimmed) return trimmed;
  return `${identifier || 'video'}.mp4`;
}

/** The player's own control layer, present while the buttons are on screen. */
function playerControlsOpen(root: HTMLElement): boolean {
  for (const node of root.querySelectorAll('div')) {
    if (!(node instanceof HTMLElement)) continue;
    const style = getComputedStyle(node);
    if (
      style.position === 'absolute' &&
      style.zIndex === '1' &&
      style.top === '0px' &&
      style.left === '0px' &&
      style.right === '0px' &&
      style.bottom === '0px' &&
      style.display !== 'none' &&
      style.visibility !== 'hidden'
    ) {
      return true;
    }
  }
  return false;
}

/** Phones have no hover, and a narrow window uses the same control row. */
function tapPlayback(): boolean {
  if (typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(
    '(hover: none), (pointer: coarse), (max-width: 1000px)'
  ).matches;
}

/**
 * Starts the QDN fetch, then pauses as soon as the file is ready.
 * Playback begins after a pointer press, or immediately when playWhenReady is set.
 */
const EMBED_FETCH_CSS = `
[data-embed-player='true'] .MuiBox-root:has(> .MuiBox-root > .MuiBox-root > .MuiCircularProgress-root) {
  padding: 6px 8px !important;
  gap: 0 !important;
}
[data-embed-player='true'] .MuiBox-root:has(> .MuiBox-root > .MuiCircularProgress-root) {
  gap: 4px !important;
  max-width: 100% !important;
}
[data-embed-player='true'] .MuiCircularProgress-root {
  width: 28px !important;
  height: 28px !important;
}
[data-embed-player='true'] .MuiCircularProgress-root svg {
  width: 28px !important;
  height: 28px !important;
}
[data-embed-player='true'] .MuiBox-root:has(> .MuiCircularProgress-root) .MuiTypography-root {
  font-size: 10px !important;
  line-height: 1 !important;
}
[data-embed-player='true'] .MuiBox-root:has(> .MuiBox-root > .MuiCircularProgress-root) > .MuiTypography-root {
  font-size: 12px !important;
  line-height: 1.2 !important;
}
[data-embed-player='true'] .MuiLinearProgress-root {
  height: 4px !important;
}
[data-embed-player='true'] .MuiBox-root:has(> .MuiLinearProgress-root) > .MuiBox-root {
  margin-top: 2px !important;
  flex-wrap: nowrap !important;
  gap: 4px !important;
  min-width: 0 !important;
}
[data-embed-player='true'] .MuiBox-root:has(> .MuiLinearProgress-root) .MuiTypography-root {
  font-size: 11px !important;
  white-space: nowrap !important;
}
[data-embed-player='true'] .MuiBox-root:has(> .MuiLinearProgress-root) .MuiSvgIcon-root {
  font-size: 13px !important;
}
[data-embed-player='true'] .MuiChip-root {
  height: 18px !important;
  max-width: 100%;
  font-size: 10px !important;
}
[data-embed-player='true'] .MuiChip-label {
  padding: 0 5px !important;
  overflow: hidden;
  text-overflow: ellipsis;
}
[data-embed-player='true'] .MuiChip-icon {
  font-size: 12px !important;
  margin-left: 3px !important;
  margin-right: -2px !important;
}
`;

function TorqVideoPlayerContent({
  resource,
  poster,
  filename,
  encryption,
  videoRef,
  playWhenReady = false,
  onMinimize,
  embed = false,
  startAt,
}: {
  resource: { name: string; service: string; identifier: string };
  poster?: string;
  filename?: string;
  encryption?: BackgroundVideoEncryption;
  videoRef: RefObject<HTMLVideoElement | null>;
  /** Play once the file is ready. Used in the post and when a side-panel video is opened. */
  playWhenReady?: boolean;
  /** Park the clip on the side panel. Omitted in the side-panel dialog. */
  onMinimize?: () => void;
  /** The Subscreen card frame. The fetch status has to fit inside it. */
  embed?: boolean;
  /** Seconds to start at, as a link's `?t=` asks. Once per player. */
  startAt?: number;
}) {
  const gestureAt = useRef(0);
  const retries = useRef(0);
  const waiting = useRef(false);
  const [playerNode, setPlayerNode] = useState<HTMLDivElement | null>(null);
  const [saveHost, setSaveHost] = useState<HTMLElement | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [playerKey, setPlayerKey] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [mediaPlaying, setMediaPlaying] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(false);
  const [touchControlsOpen, setTouchControlsOpen] = useState(false);
  const [wideVideo, setWideVideo] = useState(false);
  const [portraitStage, setPortraitStage] = useState(false);
  const allowNativeFullscreen = useRef(false);
  const portraitStageRef = useRef(false);
  const [hoveredCorner, setHoveredCorner] = useState<
    'save' | 'minimize' | null
  >(null);
  const pointerOnVideo = useRef(false);
  const pointerAt = useRef<{ x: number; y: number } | null>(null);
  const pointerType = useRef('');
  const firstPaused = useRef(true);
  const touchPlayback = tapPlayback();
  portraitStageRef.current = portraitStage;
  // The picture fills the screen, either natively or as the upright stage.
  const fullscreenView = Boolean(saveHost) || portraitStage;
  const hasMinimize = Boolean(onMinimize);
  // The upright video stage fills a phone's screen in Qortal GO, and
  // Android Back steps out of it.
  useQortalFullScreen(portraitStage, () => setPortraitStage(false));

  useEffect(() => {
    const host = globalThis as { __torqPortraitFullscreen?: boolean };
    if (!touchPlayback) {
      host.__torqPortraitFullscreen = false;
      return;
    }
    host.__torqPortraitFullscreen = true;
    return () => {
      host.__torqPortraitFullscreen = false;
    };
  }, [touchPlayback]);

  useEffect(() => {
    const sync = () => {
      setSaveHost(fullscreenSaveHost(playerNode, currentFullscreenElement()));
    };
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
    };
  }, [playerNode]);

  useEffect(() => {
    if (!playerNode) return;
    let video: HTMLVideoElement | null = null;
    let timer = 0;

    const onError = () => {
      const code = video?.error?.code;
      // 2 network, 3 decode, 4 source rejected. A refresh loads the same file,
      // so retry instead of leaving the player on the failed source.
      if (code !== 2 && code !== 3 && code !== 4) return;
      if (waiting.current || retries.current >= 3) return;
      retries.current += 1;
      waiting.current = true;
      window.clearTimeout(timer);
      setRetrying(true);
      timer = window.setTimeout(() => {
        waiting.current = false;
        setPlayerKey((key) => key + 1);
        setRetrying(false);
      }, 600 * retries.current);
    };
    const onPlay = () => setMediaPlaying(true);
    const onPause = () => setMediaPlaying(false);

    const detach = () => {
      video?.removeEventListener('error', onError);
      video?.removeEventListener('play', onPlay);
      video?.removeEventListener('playing', onPlay);
      video?.removeEventListener('pause', onPause);
      video?.removeEventListener('ended', onPause);
    };

    const attach = () => {
      const next = playerNode.querySelector('video');
      if (!next || next === video) return;
      detach();
      video = next;
      video.addEventListener('error', onError);
      video.addEventListener('play', onPlay);
      video.addEventListener('playing', onPlay);
      video.addEventListener('pause', onPause);
      video.addEventListener('ended', onPause);
      setMediaPlaying(!video.paused && !video.ended);
    };

    attach();
    const observer = new MutationObserver(attach);
    observer.observe(playerNode, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      detach();
      window.clearTimeout(timer);
      setMediaPlaying(false);
    };
  }, [playerNode, playerKey]);

  // A link's moment: once the file says how long it is. The player then
  // puts back where this video was last left, so a start at 0 seeks again.
  const startDone = useRef(false);
  useEffect(() => {
    if (!playerNode || !startAt || startDone.current) return;
    let video: HTMLVideoElement | null = null;
    let seeked = false;
    const seek = () => {
      if (!video || startDone.current || video.readyState < 1) return;
      if (Number.isFinite(video.duration) && startAt >= video.duration) {
        startDone.current = true;
        return;
      }
      video.currentTime = startAt;
      seeked = true;
    };
    const onPlaying = () => {
      if (!video || !seeked) return;
      if (video.currentTime < 1) video.currentTime = startAt;
      startDone.current = true;
      detach();
    };
    const detach = () => {
      video?.removeEventListener('loadedmetadata', seek);
      video?.removeEventListener('playing', onPlaying);
    };
    const attach = () => {
      const next = playerNode.querySelector('video');
      if (!next || next === video) return;
      detach();
      video = next;
      video.addEventListener('loadedmetadata', seek);
      video.addEventListener('playing', onPlaying);
      seek();
    };
    attach();
    const observer = new MutationObserver(attach);
    observer.observe(playerNode, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      detach();
    };
  }, [playerNode, playerKey, startAt]);

  useEffect(() => {
    if (!playerNode || !touchPlayback) return;
    fillMobileFullscreenVideo(playerNode);
  }, [playerNode, playerKey, saveHost, touchPlayback]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const update = () => {
      setWideVideo(
        video.videoWidth > 0 && video.videoWidth > video.videoHeight
      );
    };
    update();
    video.addEventListener('loadedmetadata', update);
    return () => video.removeEventListener('loadedmetadata', update);
  }, [videoRef, playerNode, playerKey, retrying]);

  const viewHorizontal = () => {
    const host = globalThis as { __torqVideoOrientation?: string };
    host.__torqVideoOrientation = 'landscape';
    allowNativeFullscreen.current = true;
    const button = playerNode?.querySelector(
      '[data-torq-control-cluster="fullscreen"] button'
    );
    if (!currentFullscreenElement() && button instanceof HTMLElement) {
      button.click();
    }
    void lockScreenOrientation('landscape');
  };

  useEffect(() => {
    if (!playerNode || touchPlayback) return;
    const onClick = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      // The wide player keeps its fullscreen button in the bottom bar.
      const button = target.closest('button');
      if (!button || button !== findFullscreenButton(playerNode)) return;
      if (portraitStageRef.current) {
        event.preventDefault();
        event.stopPropagation();
        setPortraitStage(false);
        return;
      }
      if (currentFullscreenElement()) return;
      const onError = (errorEvent: Event) => {
        const failed = errorEvent.target;
        if (failed instanceof Node && !playerNode.contains(failed)) return;
        setPortraitStage(true);
      };
      document.addEventListener('fullscreenerror', onError, { once: true });
      window.setTimeout(() => {
        document.removeEventListener('fullscreenerror', onError);
      }, 700);
    };
    playerNode.addEventListener('click', onClick, true);
    return () => playerNode.removeEventListener('click', onClick, true);
  }, [playerNode, touchPlayback]);

  useEffect(() => {
    if (!playerNode || !touchPlayback) return;
    const onClick = (event: Event) => {
      if (allowNativeFullscreen.current) {
        allowNativeFullscreen.current = false;
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) return;
      const button = target.closest(
        '[data-torq-control-cluster="fullscreen"] button'
      );
      if (!button || !playerNode.contains(button)) return;
      if (currentFullscreenElement()) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const host = globalThis as { __torqVideoOrientation?: string };
      host.__torqVideoOrientation = 'portrait';
      setPortraitStage((open) => !open);
      void lockScreenOrientation('portrait');
    };
    playerNode.addEventListener('click', onClick, true);
    return () => playerNode.removeEventListener('click', onClick, true);
  }, [playerNode, touchPlayback]);

  useEffect(() => {
    if (!playerNode || !touchPlayback) return;
    const sync = () => setTouchControlsOpen(playerControlsOpen(playerNode));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(playerNode, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class'],
    });
    return () => observer.disconnect();
  }, [playerNode, playerKey, touchPlayback]);

  useEffect(() => {
    if (!playerNode) return;
    const mobileFullscreen = touchPlayback && Boolean(saveHost);
    const cornersShown = mobileFullscreen
      ? false
      : touchPlayback
        ? !mediaPlaying || touchControlsOpen
        : !mediaPlaying || controlsVisible;
    const compact = touchPlayback
      ? compactOptionMetrics(playerNode.clientWidth, Boolean(onMinimize))
      : null;
    const reserve = compact
      ? cornersShown
        ? compact.reserve
        : compact.inset
      : videoCornerReserve(cornersShown, Boolean(onMinimize));
    let frame = 0;
    const apply = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        layoutVideoControls(
          playerNode,
          reserve,
          playerNode.clientWidth,
          cornersShown,
          touchPlayback
        );
      });
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(playerNode, { childList: true, subtree: true });
    const resize =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply);
    resize?.observe(playerNode);
    return () => {
      observer.disconnect();
      resize?.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [
    playerNode,
    playerKey,
    mediaPlaying,
    controlsVisible,
    touchControlsOpen,
    onMinimize,
    saveHost,
    touchPlayback,
    wideVideo,
  ]);

  useEffect(() => {
    if (!playerNode || touchPlayback) return;
    let timer = 0;
    let idle = 0;
    // Far enough back that the first reveal is never throttled.
    let last = -Infinity;
    let held = false;
    const poke = () => {
      if (!pointerOnVideo.current || !mediaPlaying) return;
      const now = performance.now();
      if (now - last < 400) return;
      last = now;
      revealPlayingControls(playerNode);
      layoutVideoControls(
        playerNode,
        videoCornerReserve(true, hasMinimize),
        playerNode.clientWidth,
        true,
        false
      );
    };
    const hide = () => {
      last = -Infinity;
      setControlsVisible(false);
      setHoveredCorner(null);
      hidePlayingControls(playerNode);
    };
    const holdOpen = () => {
      window.clearInterval(timer);
      timer = window.setInterval(() => {
        last = -Infinity;
        poke();
      }, 1000);
    };
    // A fullscreen picture is always under the pointer, so the controls
    // follow its movement instead of its presence.
    const hideWhenStill = () => {
      window.clearTimeout(idle);
      idle = window.setTimeout(() => {
        if (held) {
          last = -Infinity;
          poke();
          hideWhenStill();
          return;
        }
        hide();
      }, VIDEO_FULLSCREEN_IDLE_MS);
    };
    // The browser repeats a move when the layout changes under a still pointer.
    const moved = (event: PointerEvent) => {
      const at = pointerAt.current;
      const next = { x: event.clientX, y: event.clientY };
      pointerAt.current = next;
      return !at || at.x !== next.x || at.y !== next.y;
    };
    const onFullscreenMove = (event: PointerEvent) => {
      pointerOnVideo.current = true;
      if (!moved(event) || !mediaPlaying) return;
      held = pointerHoldsControls(event.target, event.buttons);
      setControlsVisible(true);
      poke();
      hideWhenStill();
    };
    const onEnter = (event: PointerEvent) => {
      if (fullscreenView) {
        onFullscreenMove(event);
        return;
      }
      moved(event);
      pointerOnVideo.current = true;
      if (!mediaPlaying) return;
      setControlsVisible(true);
      last = -Infinity;
      poke();
      holdOpen();
    };
    const onMove = (event: PointerEvent) => {
      if (fullscreenView) {
        onFullscreenMove(event);
        return;
      }
      moved(event);
      if (!pointerOnVideo.current) {
        pointerOnVideo.current = true;
        if (mediaPlaying) {
          setControlsVisible(true);
          holdOpen();
        }
      }
      poke();
    };
    const onLeave = () => {
      pointerOnVideo.current = false;
      pointerAt.current = null;
      window.clearInterval(timer);
      window.clearTimeout(idle);
      if (!mediaPlaying) return;
      hide();
    };
    playerNode.addEventListener('pointerenter', onEnter);
    playerNode.addEventListener('pointerleave', onLeave);
    playerNode.addEventListener('pointermove', onMove);
    if (fullscreenView) {
      // Playback just started, or a playing video just filled the screen.
      if (mediaPlaying) hide();
    } else if (mediaPlaying && pointerOnVideo.current) {
      setControlsVisible(true);
      revealPlayingControls(playerNode);
    }
    if (!mediaPlaying) setControlsVisible(false);
    return () => {
      playerNode.removeEventListener('pointerenter', onEnter);
      playerNode.removeEventListener('pointerleave', onLeave);
      playerNode.removeEventListener('pointermove', onMove);
      window.clearInterval(timer);
      window.clearTimeout(idle);
    };
  }, [
    playerNode,
    playerKey,
    mediaPlaying,
    hasMinimize,
    touchPlayback,
    fullscreenView,
  ]);

  // A phone's controls stay up for a few seconds after the tap that starts
  // playback. Over a fullscreen picture they go at once.
  useEffect(() => {
    if (!playerNode || !touchPlayback) return;
    if (mediaPlaying && fullscreenView) hidePlayingControls(playerNode);
  }, [playerNode, touchPlayback, mediaPlaying, fullscreenView]);

  const toggleFullscreenView = () => {
    if (!playerNode) return;
    if (portraitStageRef.current) {
      setPortraitStage(false);
      return;
    }
    const fullscreen = currentFullscreenElement();
    if (fullscreen) {
      if (!playerNode.contains(fullscreen) && !fullscreen.contains(playerNode))
        return;
      const doc = document as Document & { webkitExitFullscreen?: () => void };
      if (document.exitFullscreen)
        void document.exitFullscreen().catch(() => undefined);
      else doc.webkitExitFullscreen?.();
      return;
    }
    // The button leaves the page with the controls, so bring them back first.
    const press = (tries: number) => {
      const button = findFullscreenButton(playerNode);
      if (button) {
        button.click();
        return;
      }
      if (tries <= 0) return;
      revealPlayingControls(playerNode);
      window.setTimeout(() => press(tries - 1), 50);
    };
    press(10);
  };

  const saveVideo = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      await saveQdnFile({
        name: resource.name,
        service: resource.service,
        identifier: resource.identifier,
        filename: videoDownloadName(filename, resource.identifier),
        mimeType: encryption?.mimeType || 'video/mp4',
        ...(encryption ? { key: encryption.key, iv: encryption.iv } : {}),
      });
      showSuccess('Saved');
    } catch (error) {
      showFailure(
        error,
        "Couldn't save the video. Try again.",
        'Save video',
        /abort/i
      );
    } finally {
      setIsSaving(false);
    }
  };

  const mobileFullscreen = touchPlayback && Boolean(saveHost);
  const compact = touchPlayback
    ? compactOptionMetrics(playerNode?.clientWidth || 0, Boolean(onMinimize))
    : null;
  const showLandscape =
    touchPlayback &&
    wideVideo &&
    (portraitStage || !mediaPlaying || touchControlsOpen);
  // Stay up while the file is still fetching, so the clip can be parked on the
  // side panel instead of waited on.
  const showCornerActions = mobileFullscreen
    ? false
    : touchPlayback
      ? !mediaPlaying || touchControlsOpen
      : !mediaPlaying || controlsVisible;
  const cornerActions = (
    <div
      data-testid="video-corner-actions"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      style={{
        position: 'absolute',
        top: compact ? compact.inset : VIDEO_CORNER_INSET,
        right: compact ? compact.inset : VIDEO_CORNER_INSET,
        zIndex: 700,
        display: 'flex',
        alignItems: 'center',
        gap: compact ? compact.gap : VIDEO_CORNER_GAP,
      }}
    >
      <button
        type="button"
        aria-label="Save video"
        disabled={isSaving}
        onMouseEnter={() => setHoveredCorner('save')}
        onMouseLeave={() => setHoveredCorner(null)}
        onClick={() => {
          void saveVideo();
        }}
        style={{
          ...cornerButtonStyle,
          ...(compact ? { width: compact.size, height: compact.size } : {}),
          ...(hoveredCorner === 'save' ? cornerButtonHoverStyle : {}),
          cursor: isSaving ? 'default' : 'pointer',
        }}
      >
        <DownloadIcon sx={{ fontSize: 22 }} />
      </button>
      {onMinimize ? (
        <button
          type="button"
          aria-label="Minimize video"
          onMouseEnter={() => setHoveredCorner('minimize')}
          onMouseLeave={() => setHoveredCorner(null)}
          onClick={onMinimize}
          style={{
            ...cornerButtonStyle,
            ...(compact ? { width: compact.size, height: compact.size } : {}),
            ...(hoveredCorner === 'minimize' ? cornerButtonHoverStyle : {}),
          }}
        >
          <PictureInPictureAltOutlinedIcon sx={{ fontSize: 22 }} />
        </button>
      ) : null}
    </div>
  );

  const player = (
    <div
      ref={setPlayerNode}
      data-embed-player={embed ? 'true' : 'false'}
      data-play-when-ready={playWhenReady ? 'true' : 'false'}
      data-player-key={playerKey}
      data-portrait-stage={portraitStage ? 'true' : 'false'}
      style={
        portraitStage
          ? {
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              width: '100%',
              height: '100%',
              zIndex: 1600,
              background: '#000',
            }
          : {
              position: 'relative',
              width: '100%',
              height: '100%',
              // The library's fetch overlay sits at z-index 500. Keep it inside
              // the player so it can't cover the post's like/repost lists.
              isolation: 'isolate',
            }
      }
      data-controls-idle={
        !touchPlayback && fullscreenView && mediaPlaying && !controlsVisible
          ? 'true'
          : 'false'
      }
      onPointerDown={(event) => {
        gestureAt.current = performance.now();
        pointerType.current = event.pointerType;
        event.stopPropagation();
      }}
      onMouseDown={(event) => {
        // The first press of a double click, before either click acts.
        if (event.detail > 1) return;
        firstPaused.current =
          playerNode?.querySelector('video')?.paused ?? true;
      }}
      onDoubleClick={(event) => {
        event.stopPropagation();
        // A double tap on a phone is two taps on the picture.
        if (pointerType.current === 'touch') return;
        const target = event.target;
        if (!(target instanceof Element)) return;
        const control = target.closest(
          'button, a, input, .MuiSlider-root, [role="slider"], [role="menu"], [data-testid="video-corner-actions"]'
        );
        // The small player puts play/pause over the middle of the picture,
        // where a double click usually lands. Its two presses cancel out.
        if (control && !isCenterPlayButton(control)) return;
        // The second click can land on a control the first one brought up.
        const video = playerNode?.querySelector('video');
        if (video && video.paused !== firstPaused.current) {
          if (firstPaused.current) video.pause();
          else void video.play().catch(() => undefined);
        }
        toggleFullscreenView();
      }}
      onClick={(event) => {
        event.stopPropagation();
        if (!touchPlayback) return;
        if (!(event.target instanceof HTMLVideoElement)) return;
        const video = event.target;
        if (video.paused || video.ended) {
          void video.play().catch(() => undefined);
        } else {
          video.pause();
        }
      }}
    >
      {embed ? <style>{EMBED_FETCH_CSS}</style> : null}
      {retrying ? (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '100%',
            height: '100%',
            color: '#fff',
            background: '#000',
            fontSize: 14,
            fontWeight: 700,
          }}
        >
          Loading video…
        </div>
      ) : (
        <VideoPlayer
          key={playerKey}
          poster={poster}
          videoRef={videoRef}
          qortalVideoResource={{
            name: resource.name,
            service: resource.service as Service,
            identifier: resource.identifier,
          }}
          autoPlay
          filename={filename}
          styling={{
            progressSlider: {
              thumbColor: 'white',
              railColor: '',
              trackColor: '#4285f4',
            },
          }}
          onPlay={() => {
            if (playWhenReady) return;
            // A press while the file is still downloading must not start playback
            // when the download finishes later.
            if (
              gestureAt.current > 0 &&
              performance.now() - gestureAt.current < 800
            ) {
              return;
            }
            videoRef.current?.pause();
            queueMicrotask(() => videoRef.current?.pause());
          }}
          {...(encryption ? { encryption } : {})}
        />
      )}
      {retrying ? null : (
        <TorqVideoLoading
          resource={resource}
          filename={filename}
          poster={poster}
        />
      )}
      {showCornerActions
        ? saveHost
          ? createPortal(cornerActions, saveHost)
          : cornerActions
        : null}
      {showLandscape ? (
        <button
          type="button"
          data-testid="video-landscape"
          aria-label="View video horizontally"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            viewHorizontal();
          }}
          style={{
            ...cornerButtonStyle,
            position: 'absolute',
            zIndex: 6,
          }}
        >
          <StayCurrentLandscapeIcon sx={{ fontSize: 22 }} />
        </button>
      ) : null}
    </div>
  );

  return player;
}

// One that breaks hides itself, not the post around it.
export const TorqVideoPlayer = withQuietBoundary(
  TorqVideoPlayerContent,
  'TorqVideoPlayer'
);
