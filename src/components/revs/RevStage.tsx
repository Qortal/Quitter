import {
  useContext,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
  type Ref,
  type VideoHTMLAttributes,
} from 'react';
import { styled } from '@mui/system';
import {
  REV_LAYER_MAX_WIDTH,
  REV_STAGE_HEIGHT,
  REV_STAGE_WIDTH,
} from '../../constants/revs';
import {
  REV_DEFAULT_BACKGROUND,
  type RevBaked,
  type RevFrame,
  type RevImageLayer,
  type RevLayer,
  type RevMediaType,
  type RevTextLayer,
} from '../../utils/revLayers';
import {
  containSize,
  revLayerTransform,
  revOutsideMediaClip,
} from '../../utils/revMedia';
import {
  REV_TEXT_FONTS,
  revTextPaint,
  splitRevText,
} from '../../utils/revText';
import { RevStageContext, type RevStageActions } from './revStageContext';
import {
  RevEmojiSticker,
  RevGifSticker,
  RevLinkSticker,
  RevMentionSticker,
  RevPhotoSticker,
  RevPollSticker,
} from './RevStickers';

export interface RevStageMedia {
  type: RevMediaType;
  /** The photo or video. Null while it is still on its way. */
  src: string | null;
  width: number;
  height: number;
}

interface RevStageProps {
  media: RevStageMedia;
  frame: RevFrame;
  layers: RevLayer[];
  /** Picture blurred behind the media: the poster, or the photo itself. */
  backdropSrc?: string | null;
  /**
   * The poster, shown sharp under everything while the photo or video is
   * still on its way, so the Rev never opens on a bare background colour.
   */
  placeholderSrc?: string | null;
  videoRef?: Ref<HTMLVideoElement>;
  videoProps?: VideoHTMLAttributes<HTMLVideoElement>;
  /** The photo has come in and shows. */
  onPhotoLoad?: () => void;
  /** The photo didn't come in, such as one the node was still unpacking. */
  onPhotoError?: () => void;
  /** Props for one layer's box, such as the editor's drag handlers. */
  layerProps?: (layer: RevLayer) => HTMLAttributes<HTMLDivElement> & {
    ref?: Ref<HTMLDivElement>;
  };
  /** Extra content inside one layer's box, such as the editor's handle. */
  layerExtra?: (layer: RevLayer) => ReactNode;
  /**
   * Where a photo layer's picture is: the node in the viewer, the picked
   * file in the editor.
   */
  photoSrc?: (layer: RevImageLayer) => string | null | undefined;
  /** Drawing over the media, under the stickers: the published PNG... */
  drawingSrc?: string | null;
  /** ...or the editor's live drawing canvas. */
  drawing?: ReactNode;
  /**
   * What is drawn into the photo itself: those layers, and the drawing,
   * show live only where they reach past the photo.
   */
  baked?: RevBaked;
  /** Makes links, mentions, tags, and polls tappable (the viewer). */
  actions?: RevStageActions;
  /** Drawn above the layers, in stage pixels. */
  children?: ReactNode;
  className?: string;
  'data-testid'?: string;
}

const STAGE = { width: REV_STAGE_WIDTH, height: REV_STAGE_HEIGHT };

// Fills its parent; the 9:16 stage sits in the middle at the largest size
// that fits, so any box from a grid tile to a full screen can hold a Rev.
const Frame = styled('div')({
  position: 'relative',
  width: '100%',
  height: '100%',
  overflow: 'hidden',
});

const Plane = styled('div')({
  position: 'absolute',
  left: '50%',
  top: '50%',
  width: REV_STAGE_WIDTH,
  height: REV_STAGE_HEIGHT,
  overflow: 'hidden',
  backgroundColor: '#111',
  transformOrigin: 'center center',
  transform: 'translate(-50%, -50%) scale(var(--rev-scale, 0))',
  userSelect: 'none',
  WebkitUserSelect: 'none',
});

const Backdrop = styled('img')({
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  filter: 'blur(64px) brightness(0.82)',
  transform: 'scale(1.25)',
  pointerEvents: 'none',
});

const Drawing = styled('img')({
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  pointerEvents: 'none',
});

// Covers the whole stage; its clip leaves out the photo.
const Outside = styled('div')({
  position: 'absolute',
  inset: 0,
  pointerEvents: 'none',
});

const Placeholder = styled('img')({
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  pointerEvents: 'none',
});

const MediaBox = styled('div')({
  position: 'absolute',
  pointerEvents: 'none',
  '& > img, & > video': {
    display: 'block',
    width: '100%',
    height: '100%',
    objectFit: 'fill',
  },
  // Phones draw a big play button over a video until it plays.
  '& > video::-webkit-media-controls, & > video::-webkit-media-controls-start-playback-button':
    { display: 'none', WebkitAppearance: 'none' },
});

// Sized to its content, up to most of the stage width. Without a width, a
// box placed by its centre may only grow to the stage's right edge.
const LayerBox = styled('div')({
  position: 'absolute',
  width: 'max-content',
  maxWidth: REV_LAYER_MAX_WIDTH,
  transformOrigin: 'center center',
  pointerEvents: 'none',
  '&[data-interactive="true"]': {
    pointerEvents: 'auto',
    touchAction: 'none',
    cursor: 'grab',
  },
});

const TextBlock = styled('div')({
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
});

const TextRun = styled('span')({
  WebkitBoxDecorationBreak: 'clone',
  boxDecorationBreak: 'clone',
  borderRadius: '0.24em',
});

const TextAction = styled('span')({
  pointerEvents: 'auto',
  cursor: 'pointer',
  textDecoration: 'underline',
  textDecorationThickness: '0.06em',
  textUnderlineOffset: '0.12em',
});

/**
 * A caption's words. A name with spaces is written @{Simon James}, and reads
 * @Simon James, as in posts, wherever the Rev shows. In the viewer, @names
 * and #tags can be tapped.
 */
function CaptionText({ text, raw }: { text: string; raw?: boolean }) {
  const { interactive, onMention, onTag } = useContext(RevStageContext);
  if (raw) return <>{text}</>;
  const segments = splitRevText(text);
  if (!interactive) {
    return (
      <>
        {segments
          .map((segment) =>
            segment.kind === 'mention' ? `@${segment.name}` : segment.value
          )
          .join('')}
      </>
    );
  }
  return (
    <>
      {segments.map((segment, index) => {
        if (segment.kind === 'mention') {
          const label = `@${segment.name}`;
          if (!onMention) return <span key={index}>{label}</span>;
          return (
            <TextAction
              key={index}
              data-rev-action=""
              role="button"
              tabIndex={0}
              onClick={(event) => {
                event.stopPropagation();
                onMention(segment.name);
              }}
            >
              {label}
            </TextAction>
          );
        }
        if (segment.kind === 'tag' && onTag) {
          return (
            <TextAction
              key={index}
              data-rev-action=""
              role="button"
              tabIndex={0}
              onClick={(event) => {
                event.stopPropagation();
                onTag(segment.tag);
              }}
            >
              {segment.value}
            </TextAction>
          );
        }
        return <span key={index}>{segment.value}</span>;
      })}
    </>
  );
}

/**
 * One caption as it shows on the Rev. `raw` draws the words exactly as
 * typed, for the text tool, which types in an invisible box over them.
 */
export function RevText({
  layer,
  raw,
}: {
  layer: RevTextLayer;
  raw?: boolean;
}) {
  const paint = revTextPaint(layer);
  const highlighted = Boolean(paint.backgroundColor);
  return (
    <TextBlock
      style={{
        ...REV_TEXT_FONTS[layer.style],
        fontSize: layer.size,
        lineHeight: highlighted ? 1.42 : 1.18,
        textAlign: layer.align,
      }}
    >
      <TextRun
        style={{
          ...paint,
          padding: highlighted ? '0.1em 0.36em' : undefined,
        }}
      >
        <CaptionText text={layer.text} raw={raw} />
      </TextRun>
    </TextBlock>
  );
}

function LayerContent({
  layer,
  photoSrc,
}: {
  layer: RevLayer;
  photoSrc?: RevStageProps['photoSrc'];
}) {
  switch (layer.type) {
    case 'text':
      return <RevText layer={layer} />;
    case 'mention':
      return <RevMentionSticker layer={layer} />;
    case 'link':
      return <RevLinkSticker layer={layer} />;
    case 'emoji':
      return <RevEmojiSticker layer={layer} />;
    case 'gif':
      return <RevGifSticker layer={layer} />;
    case 'poll':
      return <RevPollSticker layer={layer} />;
    case 'image':
      return <RevPhotoSticker layer={layer} src={photoSrc?.(layer)} />;
    default:
      return null;
  }
}

const STILL: RevStageActions = { interactive: false };

// A see-through pixel.
const BLANK_POSTER =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/**
 * Draws one Rev: background, photo or video, and its text, stickers, and
 * photos (any put behind go under the photo or video). The editor, the
 * viewer, and the profile grid all use this, so a Rev looks the same in each.
 */
export function RevStage({
  media,
  frame,
  layers,
  backdropSrc,
  placeholderSrc,
  videoRef,
  videoProps,
  onPhotoLoad,
  onPhotoError,
  layerProps,
  layerExtra,
  photoSrc,
  drawingSrc,
  drawing,
  baked,
  actions = STILL,
  children,
  className,
  'data-testid': testId,
}: RevStageProps) {
  const frameRef = useRef<HTMLDivElement>(null);

  // Written to the style directly so a resize never re-renders the layers.
  useLayoutEffect(() => {
    const node = frameRef.current;
    if (!node) return;
    const fit = () => {
      const scale = Math.min(
        node.clientWidth / REV_STAGE_WIDTH,
        node.clientHeight / REV_STAGE_HEIGHT
      );
      node.style.setProperty('--rev-scale', String(scale || 0));
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const fitted = containSize(media, STAGE);
  // What the photo holds itself: drawn live only past its edges.
  const inPhoto =
    baked && media.type === 'image'
      ? { layers: new Set(baked.layers), drawing: Boolean(baked.drawing) }
      : null;
  const blurred = frame.background === REV_DEFAULT_BACKGROUND;
  const backdrop =
    backdropSrc ?? (media.type === 'image' ? media.src : null) ?? null;
  // Photos put behind the main photo or video go under it, in their order.
  const behind = layers.filter(
    (layer) => layer.type === 'image' && layer.behind
  );
  const onTop = behind.length
    ? layers.filter((layer) => !behind.includes(layer))
    : layers;

  const renderLayer = (layer: RevLayer) => {
    const extra = layerProps?.(layer);
    return (
      <LayerBox
        key={layer.id}
        data-rev-layer={layer.id}
        data-interactive={extra ? 'true' : undefined}
        {...extra}
        style={
          {
            left: layer.x,
            top: layer.y,
            transform: revLayerTransform(layer),
            '--layer-scale': layer.scale,
            ...extra?.style,
          } as CSSProperties
        }
      >
        <LayerContent layer={layer} photoSrc={photoSrc} />
        {layerExtra?.(layer)}
      </LayerBox>
    );
  };

  return (
    <RevStageContext.Provider value={actions}>
      <Frame ref={frameRef} className={className} data-testid={testId}>
        <Plane
          data-rev-stage=""
          style={blurred ? undefined : { backgroundColor: frame.background }}
        >
          {placeholderSrc && (
            <Placeholder src={placeholderSrc} alt="" aria-hidden />
          )}
          {blurred && backdrop && (
            <Backdrop src={backdrop} alt="" aria-hidden />
          )}
          {behind.map(renderLayer)}
          <MediaBox
            data-rev-media=""
            style={{
              left: frame.media.x,
              top: frame.media.y,
              width: fitted.width,
              height: fitted.height,
              transform: revLayerTransform(frame.media),
              // In the editor, where it covers a photo behind it, a drag
              // moves the main photo, as it looks like it should.
              ...(layerProps && behind.length > 0 && { pointerEvents: 'auto' }),
            }}
          >
            {media.src &&
              (media.type === 'video' ? (
                <video
                  ref={videoRef}
                  src={media.src}
                  playsInline
                  preload="auto"
                  // Nothing, rather than the browser's own stretched icon,
                  // until the first frame is ready.
                  poster={BLANK_POSTER}
                  {...videoProps}
                />
              ) : (
                <img
                  src={media.src}
                  alt=""
                  draggable={false}
                  onLoad={onPhotoLoad}
                  onError={onPhotoError}
                />
              ))}
          </MediaBox>
          {inPhoto ? (
            <Outside
              data-rev-outside=""
              style={{ clipPath: revOutsideMediaClip(fitted, frame.media) }}
            >
              {inPhoto.drawing && drawingSrc && (
                <Drawing src={drawingSrc} alt="" aria-hidden />
              )}
              {onTop
                .filter((layer) => inPhoto.layers.has(layer.id))
                .map(renderLayer)}
            </Outside>
          ) : null}
          {drawingSrc && !inPhoto?.drawing && (
            <Drawing src={drawingSrc} alt="" aria-hidden />
          )}
          {drawing}
          {(inPhoto
            ? onTop.filter((layer) => !inPhoto.layers.has(layer.id))
            : onTop
          ).map(renderLayer)}
          {children}
        </Plane>
      </Frame>
    </RevStageContext.Provider>
  );
}
