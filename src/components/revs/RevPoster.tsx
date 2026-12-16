import { useQdnImageSrc } from '../../hooks/useQdnImageSrc';
import { revPosterIdentifier, type RevRow } from '../../utils/revQdn';

/** A Rev's poster, to fill a tile or a thumbnail; blank until it loads. */
export function RevPoster({ row }: { row: RevRow }) {
  // A poster the node doesn't have yet is fetched once, then left blank.
  const poster = useQdnImageSrc(
    row.name,
    'IMAGE',
    revPosterIdentifier(row.identifier),
    { retries: 1 }
  );
  if (poster.failed) return null;
  return (
    <img
      src={poster.src}
      alt=""
      loading="lazy"
      draggable={false}
      onError={poster.onError}
    />
  );
}
