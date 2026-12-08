import { lazy, Suspense, useEffect } from 'react';
import { useAtom, useAtomValue } from 'jotai';
import { useNavigate } from 'react-router-dom';
import { CircularProgress } from '@mui/material';
import { keyframes, styled } from '@mui/system';
import { RenderBoundary } from './RenderBoundary';
import {
  revEditorOpenAtom,
  revEditTargetAtom,
  revViewerAtom,
} from '../state/global/revs';
import { revPendingSummaryAtom } from '../state/global/revPending';
import { revShareOfferAtom } from '../state/global/revShareOffer';
import { revsHiddenAtom } from '../state/global/settings';
import { isStaleChunkError } from '../utils/staleChunks';
import {
  loadedRevEditor,
  loadedRevViewer,
  loadRevEditor,
  loadRevViewer,
  preloadRevEditor,
  preloadRevViewer,
} from './revs/revChunks';
import { showError } from 'qapp-core';
import { revDraftsSupported } from '../utils/revDrafts';

/**
 * Hands lazy() a file that is already here at once. Even a settled promise
 * makes the first open show its fallback, and React then holds that
 * fallback for 300ms.
 */
function ready<T>(value: T): Promise<T> {
  return {
    then: (resolve: (value: T) => void) => resolve(value),
  } as unknown as Promise<T>;
}

const RevEditor = lazy(() => {
  const loaded = loadedRevEditor();
  return loaded
    ? ready({ default: loaded.RevEditor })
    : loadRevEditor().then((module) => ({ default: module.RevEditor }));
});
const RevViewer = lazy(() => {
  const loaded = loadedRevViewer();
  return loaded
    ? ready({ default: loaded.RevViewer })
    : loadRevViewer().then((module) => ({ default: module.RevViewer }));
});
const RevShareOffer = lazy(() =>
  import('./revs/RevShareOffer').then((module) => ({
    default: module.RevShareOffer,
  }))
);
const RevPendingSummary = lazy(() =>
  import('./revs/RevPendingSummary').then((module) => ({
    default: module.RevPendingSummary,
  }))
);

/** Torq settles after it opens before the Rev files load in the background. */
const PRELOAD_AFTER_MS = 3000;

const fadeIn = keyframes({ from: { opacity: 0 } });

// Covers the screen while a Rev file is still loading. It fades in after
// React's 300ms hold on a fallback, so a file that arrives in that time,
// such as one a finger on a Rev started, never flashes it.
const Waiting = styled('div')({
  position: 'fixed',
  inset: 0,
  zIndex: 1300,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: '#fff',
  animation: `${fadeIn} 200ms ease-out 350ms backwards`,
});

/** The Rev editor's own background, so it opens out of the same colour. */
const EDITOR_BACKGROUND =
  'radial-gradient(120% 80% at 50% 0%, rgba(132, 175, 240, 0.22), transparent 60%), #0b0c10';

/** Loads the viewer and editor once Torq is idle, ahead of the first tap. */
function usePreloadWhenIdle(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let idle = 0;
    const preload = () => {
      preloadRevViewer();
      preloadRevEditor();
    };
    const timer = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') {
        idle = window.requestIdleCallback(preload, { timeout: 4000 });
      } else {
        preload();
      }
    }, PRELOAD_AFTER_MS);
    return () => {
      window.clearTimeout(timer);
      if (idle) window.cancelIdleCallback(idle);
    };
  }, [enabled]);
}

/**
 * The Rev editor, viewer and pending-likes summary, over the whole app. A
 * part that breaks closes, so the next tap can open it again; one that is
 * missing because Torq was published again stays to say so.
 */
export function RevLayers({ name }: { name?: string | null }) {
  const navigate = useNavigate();
  const [editorOpen, setEditorOpen] = useAtom(revEditorOpenAtom);
  const [editTarget, setEditTarget] = useAtom(revEditTargetAtom);
  const [viewerRequest, setViewerRequest] = useAtom(revViewerAtom);
  const [pendingSummary, setPendingSummary] = useAtom(revPendingSummaryAtom);
  const [shareOffer, setShareOffer] = useAtom(revShareOfferAtom);
  const revsHidden = useAtomValue(revsHiddenAtom);
  // Revs need a name. Turned off, they load only when a Rev is opened.
  usePreloadWhenIdle(Boolean(name) && !revsHidden);

  const closeEditor = () => setEditorOpen(false);
  const closeEdit = () => setEditTarget(null);
  const closeViewer = () => {
    setViewerRequest(null);
    if (viewerRequest?.fromLink) navigate('/', { replace: true });
  };
  const closeSummary = () => setPendingSummary(null);
  const closeOffer = () => setShareOffer(null);
  // Says what happened, except for the small parts.
  const closeUnlessStale =
    (close: () => void, message?: string) => (error: Error) => {
      if (isStaleChunkError(error)) return;
      if (message) showError(message);
      close();
    };

  return (
    <>
      {editorOpen && (
        <RenderBoundary
          quiet
          onError={closeUnlessStale(
            closeEditor,
            revDraftsSupported()
              ? 'Something went wrong. Your draft is kept.'
              : 'Something went wrong. Try again.'
          )}
          onDismiss={closeEditor}
        >
          <Suspense
            fallback={
              <Waiting
                data-testid="rev-editor-loading"
                style={{ background: EDITOR_BACKGROUND }}
              >
                <CircularProgress color="inherit" aria-label="Opening editor" />
              </Waiting>
            }
          >
            <RevEditor open onClose={closeEditor} />
          </Suspense>
        </RenderBoundary>
      )}

      {/* One of your Revs, changed in place. A new Rev being made comes first. */}
      {editTarget && !editorOpen && (
        <RenderBoundary
          quiet
          onError={closeUnlessStale(
            closeEdit,
            'Something went wrong. Try again.'
          )}
          onDismiss={closeEdit}
        >
          <Suspense
            fallback={
              <Waiting
                data-testid="rev-editor-loading"
                style={{ background: EDITOR_BACKGROUND }}
              >
                <CircularProgress color="inherit" aria-label="Opening editor" />
              </Waiting>
            }
          >
            <RevEditor
              key={editTarget.row.identifier}
              open
              onClose={closeEdit}
              editing={editTarget}
            />
          </Suspense>
        </RenderBoundary>
      )}

      {viewerRequest && (
        <RenderBoundary
          quiet
          onError={closeUnlessStale(
            closeViewer,
            'Something went wrong. Try opening the Rev again.'
          )}
          onDismiss={closeViewer}
        >
          <Suspense
            fallback={
              <Waiting
                data-testid="rev-viewer-loading"
                style={{ background: '#000' }}
              >
                <CircularProgress color="inherit" aria-label="Opening Revs" />
              </Waiting>
            }
          >
            <RevViewer />
          </Suspense>
        </RenderBoundary>
      )}

      {/* Your Revs are posted: share them to the feed too? */}
      {shareOffer && (
        <RenderBoundary
          quiet
          onError={closeUnlessStale(closeOffer)}
          onDismiss={closeOffer}
        >
          <Suspense fallback={null}>
            <RevShareOffer />
          </Suspense>
        </RenderBoundary>
      )}

      {pendingSummary && (
        <RenderBoundary
          quiet
          onError={closeUnlessStale(closeSummary)}
          onDismiss={closeSummary}
        >
          <Suspense fallback={null}>
            <RevPendingSummary />
          </Suspense>
        </RenderBoundary>
      )}
    </>
  );
}
