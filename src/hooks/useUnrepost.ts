import { useCallback, useRef } from 'react';
import { useSetAtom } from 'jotai';
import { showError, useGlobal } from 'qapp-core';
import {
  forgetRemoved,
  rememberRemoved,
  removedResourcesAtom,
  type RemovedResource,
} from '../state/global/removedContent';
import {
  optimisticRepostsAtom,
  repostBusyAtom,
  setOptimisticRepost,
  setRepostBusy,
} from '../state/global/reposts';
import { deleteUserRepost } from '../utils/unrepostQdn';

export function useUnrepost() {
  const { auth, identifierOperations, lists } = useGlobal();
  const setReposts = useSetAtom(optimisticRepostsAtom);
  const setBusy = useSetAtom(repostBusyAtom);
  const setRemoved = useSetAtom(removedResourcesAtom);
  const pending = useRef(new Set<string>());

  return useCallback(
    async (
      postId: string,
      known?: { name?: string; identifier?: string } | null
    ) => {
      const userName = auth?.name;
      if (!userName || !postId || pending.current.has(postId)) return;
      pending.current.add(postId);
      setReposts((current) =>
        setOptimisticRepost(current, { postId, userName, reposted: false })
      );
      setBusy((current) => setRepostBusy(current, postId, true));

      let hidden: RemovedResource | null =
        known?.name && known.identifier
          ? { name: known.name, identifier: known.identifier }
          : null;
      if (hidden) {
        const resource = hidden;
        setRemoved((current) => rememberRemoved(current, resource));
      }

      const hide = (resource: { name: string; identifier: string }) => {
        if (hidden?.identifier === resource.identifier && hidden.name === resource.name) {
          return;
        }
        hidden = { name: resource.name, identifier: resource.identifier };
        setRemoved((current) => rememberRemoved(current, hidden as RemovedResource));
      };

      try {
        await deleteUserRepost({
          postIdentifier: postId,
          userName,
          identifierOperations,
          lists,
          deleteResourceFn: lists.deleteResource,
          known: hidden,
          onFound: hide,
        });
      } catch (error) {
        setReposts((current) =>
          setOptimisticRepost(current, { postId, userName, reposted: true })
        );
        if (hidden) {
          const resource = hidden;
          setRemoved((current) =>
            forgetRemoved(current, resource.name, resource.identifier)
          );
        }
        showError(
          error instanceof Error
            ? error.message
            : 'Failed to unrepost. Please try again.'
        );
      } finally {
        pending.current.delete(postId);
        setBusy((current) => setRepostBusy(current, postId, false));
      }
    },
    [auth?.name, identifierOperations, lists, setBusy, setRemoved, setReposts]
  );
}
