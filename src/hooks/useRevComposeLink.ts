import { useEffect } from 'react';
import { useAtom, useSetAtom } from 'jotai';
import type { NavigateFunction } from 'react-router-dom';
import { showError } from 'qapp-core';
import { revEditorOpenAtom, revViewerAtom } from '../state/global/revs';
import {
  REV_COMPOSE_PATH,
  REV_COMPOSE_SIGN_IN_WAIT_MS,
  revComposeRequestAtom,
  revEditorSeedAtom,
} from '../state/global/revCompose';

/**
 * The Rev editor opened from outside Torq (state/global/revCompose):
 * qortal://APP/Torq/rev/new, and OPEN_REV_COMPOSER messages from GO.
 *
 * The link is replaced by Home at once, so Back never comes back to it. A
 * request opens the editor only for someone signed in with a name, as the
 * "New Rev" buttons; signed out it is dropped (after waiting out a sign-in in
 * progress). An editor already open stays as it is: a file sent along joins
 * the draft as a new Rev while the set has room (RevEditor).
 */
export function useRevComposeLink({
  pathname,
  navigate,
  authName,
  isLoadingUser,
}: {
  pathname: string;
  navigate: NavigateFunction;
  authName: string | null | undefined;
  isLoadingUser: boolean | undefined;
}) {
  const [request, setRequest] = useAtom(revComposeRequestAtom);
  const [editorOpen, setEditorOpen] = useAtom(revEditorOpenAtom);
  const [viewer, setViewer] = useAtom(revViewerAtom);
  const setSeed = useSetAtom(revEditorSeedAtom);

  // The router matches /rev/new/ too.
  const isComposePath = pathname.replace(/\/+$/, '') === REV_COMPOSE_PATH;
  useEffect(() => {
    if (!isComposePath) return;
    // A request that came with a file opens it already.
    setRequest((current) => current ?? { id: 'link', file: null });
    navigate('/', { replace: true });
  }, [isComposePath, navigate, setRequest]);

  useEffect(() => {
    if (!request) return;
    if (!authName) {
      if (isLoadingUser) return;
      // Home and nothing more, unless the sign-in lands in a moment.
      const timer = window.setTimeout(() => {
        setRequest(null);
        showError('Revs need a Qortal name. Sign in with one to post a Rev.');
      }, REV_COMPOSE_SIGN_IN_WAIT_MS);
      return () => window.clearTimeout(timer);
    }
    setRequest(null);
    // Revs being watched would carry on, sound and all, under the editor.
    if (viewer) {
      setViewer(null);
      if (viewer.fromLink) navigate('/', { replace: true });
    }
    if (request.file) setSeed(request.file);
    if (!editorOpen) setEditorOpen(true);
  }, [
    request,
    authName,
    isLoadingUser,
    editorOpen,
    viewer,
    navigate,
    setRequest,
    setEditorOpen,
    setViewer,
    setSeed,
  ]);
}
