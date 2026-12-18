import { useCallback, useMemo } from 'react';
import { styled } from '@mui/system';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import {
  REV_POSTER_HEIGHT,
  REV_POSTER_WIDTH,
  REV_STAGE_HEIGHT,
  REV_STAGE_WIDTH,
} from '../../constants/revs';
import { qdnArbitraryUrl } from '../../utils/qdnAttachments';
import type {
  RevDocument,
  RevFrame,
  RevImageLayer,
} from '../../utils/revLayers';
import { formatRevDuration } from '../../utils/revMedia';
import { RevStage } from './RevStage';
import { REV_POSTER_VEIL } from './revPosterVeil';
import type { RevStageActions } from './revStageContext';

/** Soft gold with one glint, as on the Rev ring. */
export const REV_GOLD_FRAME =
  'conic-gradient(from 0deg, #f7e3a1, #e2c06a 14%, #cfa752 30%, #c39a48 46%, #dcbb6b 62%, #f1d993 76%, #d6b25c 90%, #f7e3a1)';

// The poster already holds the background and the framed photo or video, so
// it fills the stage and the Rev's own text and stickers go on top.
const POSTER_FRAME: RevFrame = {
  background: '#000',
  media: {
    x: REV_STAGE_WIDTH / 2,
    y: REV_STAGE_HEIGHT / 2,
    scale: 1,
    rotation: 0,
  },
};

// Small, like a grid tile: link stickers show what the link says.
const FACE_ACTIONS: RevStageActions = { interactive: false, lite: true };

const PosterImage = styled('img')({
  position: 'absolute',
  inset: 0,
  display: 'block',
  width: '100%',
  height: '100%',
  objectFit: 'cover',
});

const Layers = styled('div')({
  position: 'absolute',
  inset: 0,
  pointerEvents: 'none',
});

const PlayBadge = styled('span')({
  position: 'absolute',
  left: '50%',
  top: '50%',
  width: 52,
  height: 52,
  borderRadius: '50%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: '#fff',
  backgroundColor: 'rgba(0, 0, 0, 0.38)',
  border: '1.5px solid rgba(255, 255, 255, 0.7)',
  backdropFilter: 'blur(6px)',
  WebkitBackdropFilter: 'blur(6px)',
  transform: 'translate(-50%, -50%)',
  transition: 'transform 220ms ease',
  boxShadow: '0 4px 14px rgba(0, 0, 0, 0.35)',
  pointerEvents: 'none',
  '& svg': { fontSize: 32 },
  '&[data-small]': {
    width: 40,
    height: 40,
    '& svg': { fontSize: 26 },
  },
});

const Length = styled('span')({
  position: 'absolute',
  right: 6,
  bottom: 6,
  height: 20,
  padding: '0 7px',
  borderRadius: 999,
  display: 'inline-flex',
  alignItems: 'center',
  backgroundColor: 'rgba(0, 0, 0, 0.62)',
  color: '#fff',
  fontSize: 11.5,
  fontWeight: 700,
  lineHeight: 1,
  fontVariantNumeric: 'tabular-nums',
  pointerEvents: 'none',
});

/**
 * What a Rev looks like on a card or tile: its poster, with the Rev's own
 * captions, stickers and drawing on top, and a video's play badge and
 * length. A photo Rev gets no play badge: it opens full screen, nothing plays.
 * Goes inside a positioned 9:16 box.
 */
export function RevPosterFace({
  name,
  document,
  poster,
  hidden,
  play = true,
  small,
  length = true,
  testId = 'rev-share',
}: {
  name: string;
  document: RevDocument | null;
  poster: { src: string; onError: () => void; failed: boolean };
  /** The Rev can't be found: only the frame shows. */
  hidden?: boolean;
  /** A play badge in the middle, on a video Rev. */
  play?: boolean;
  /** A smaller play badge, for a tile in a set. */
  small?: boolean;
  /** A video's length in the corner. */
  length?: boolean;
  testId?: string;
}) {
  const layers = useMemo(() => {
    if (!document) return [];
    // Photo layers are in the poster already; only one over a drawing or a
    // caption needs drawing again, as on a grid tile.
    let live = Boolean(document.drawing);
    return document.layers.filter((layer) => {
      if (layer.type === 'image') return live && !layer.behind;
      live = true;
      return true;
    });
  }, [document]);
  const drawn = document && (layers.length > 0 || document.drawing);
  const photoSrc = useCallback(
    (layer: RevImageLayer) => qdnArbitraryUrl(name, 'IMAGE', layer.identifier),
    [name]
  );

  return (
    <>
      <PosterImage
        src={poster.src}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={poster.onError}
        data-veiled={document ? undefined : ''}
        style={
          poster.failed || hidden
            ? { visibility: 'hidden' }
            : document
              ? undefined
              : REV_POSTER_VEIL
        }
      />
      {document && drawn && !hidden ? (
        <Layers aria-hidden data-testid={`${testId}-layers`}>
          <RevStage
            media={{
              type: 'image',
              src: poster.src,
              width: REV_POSTER_WIDTH,
              height: REV_POSTER_HEIGHT,
            }}
            frame={POSTER_FRAME}
            layers={layers}
            baked={document.baked}
            photoSrc={photoSrc}
            drawingSrc={
              document.drawing
                ? qdnArbitraryUrl(name, 'IMAGE', document.drawing.identifier)
                : null
            }
            actions={FACE_ACTIONS}
          />
        </Layers>
      ) : null}
      {play && !hidden && document?.media.type === 'video' ? (
        <PlayBadge
          aria-hidden
          data-rev-share-play=""
          data-small={small ? '' : undefined}
        >
          <PlayArrowRoundedIcon />
        </PlayBadge>
      ) : null}
      {length &&
      !hidden &&
      document?.media.type === 'video' &&
      document.durationMs ? (
        <Length aria-hidden data-testid={`${testId}-length`}>
          {formatRevDuration(document.durationMs)}
        </Length>
      ) : null}
    </>
  );
}
