/**
 * A kept Rev's edit, checked before it is restored. The drafts store and its
 * stand-in for component tests (src/test/revDraftsMock.ts) both restore
 * edits through this, so editor tests get back what the real store gives.
 */
import { REV_BRUSHES, type RevStroke } from './revDrawing';
import type { RevDraftEdit } from './revDrafts';
import { normalizeRevFrame, normalizeRevLayers } from './revLayers';

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function normalizeStroke(value: unknown): RevStroke | null {
  if (!value || typeof value !== 'object') return null;
  const { brush, color, size, points } = value as Partial<RevStroke>;
  if (!REV_BRUSHES.includes(brush as RevStroke['brush'])) return null;
  if (typeof color !== 'string' || !finiteNumber(size) || size <= 0) {
    return null;
  }
  if (
    !Array.isArray(points) ||
    points.length < 2 ||
    points.length % 2 !== 0 ||
    !points.every(finiteNumber)
  ) {
    return null;
  }
  return { brush: brush as RevStroke['brush'], color, size, points };
}

/**
 * The framing, the layers (sorted by z, with bad ones and extra polls
 * dropped) and the strokes that are well formed. Photo layers are the
 * editor's own: their files are kept beside the edit, by layer id.
 */
export function normalizeRevDraftEdit(value: unknown): RevDraftEdit {
  const edit = (
    value && typeof value === 'object' ? value : {}
  ) as Partial<RevDraftEdit>;
  return {
    frame: normalizeRevFrame(edit.frame),
    layers: normalizeRevLayers(edit.layers, 'local'),
    strokes: Array.isArray(edit.strokes)
      ? edit.strokes
          .map(normalizeStroke)
          .filter((stroke): stroke is RevStroke => Boolean(stroke))
      : [],
  };
}
