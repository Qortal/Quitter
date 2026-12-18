import { useRef } from 'react';
import { styled } from '@mui/system';
import { useIntersectionObserver } from '../../hooks/useIntersectionObserver';
import { useQdnImageSrc } from '../../hooks/useQdnImageSrc';
import { useRevDocumentStatus } from '../../hooks/useUserRevArchive';
import { revPosterIdentifier, type RevRow } from '../../utils/revQdn';
import { RevPosterFace } from './RevPosterFace';

// A 9:16 box that covers its tile, as the poster would on its own: a round
// or square tile crops top and bottom.
const Face = styled('span')({
  position: 'absolute',
  left: 0,
  top: '50%',
  width: '100%',
  aspectRatio: '9 / 16',
  transform: 'translateY(-50%)',
  overflow: 'hidden',
  pointerEvents: 'none',
});

/**
 * A Rev as it was published, to fill a tile or a thumbnail: its poster with
 * the Rev's own text, stickers and drawing on top. The poster is the bare
 * photo, so it stays blurred until those are known; blank if it never loads.
 */
export function RevPoster({
  row,
}: {
  row: Pick<RevRow, 'name' | 'identifier'>;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const near = useIntersectionObserver(ref, { rootMargin: '200px' });
  const { document, missing } = useRevDocumentStatus(row, near);
  // A poster the node doesn't have yet is fetched once, then left blank.
  const poster = useQdnImageSrc(
    row.name,
    'IMAGE',
    revPosterIdentifier(row.identifier),
    { retries: 1 }
  );
  return (
    <Face ref={ref} data-testid="rev-poster" aria-hidden>
      {poster.failed ? null : (
        <RevPosterFace
          name={row.name}
          document={document}
          poster={poster}
          hidden={missing}
          play={false}
          length={false}
          testId="rev-poster"
        />
      )}
    </Face>
  );
}
