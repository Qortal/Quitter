import { QortalMetadata } from 'qapp-core';
import { ENTITY_REPOST } from '../constants/qdn';
import { invalidateQdnResource } from './qdnMemoryCache';
import {
  cachedSearchPrefix,
  invalidateQdnSearchesForIdentifier,
  searchQdnResources,
} from './qdnResourceSearch';

export interface RepostResourceRef {
  name: string;
  identifier: string;
}

/** Locate the viewer's repost of a post so it can be deleted. */
export async function findUserRepostResource(
  postIdentifier: string,
  identifierOperations: {
    buildSearchPrefix: (
      entityType: string,
      parentId: string
    ) => Promise<string | null | undefined>;
  },
  lists: {
    fetchResourcesResultsOnly: (
      search: Record<string, unknown>
    ) => Promise<unknown[]>;
  },
  userName: string
): Promise<RepostResourceRef | null> {
  if (!postIdentifier || !userName) return null;
  const prefix = await cachedSearchPrefix(
    identifierOperations,
    ENTITY_REPOST,
    postIdentifier
  );
  if (!prefix) return null;
  const response = await searchQdnResources(lists, {
    service: 'DOCUMENT',
    identifier: prefix,
    prefix: true,
    limit: 0,
    mode: 'LATEST',
  });
  if (!Array.isArray(response)) return null;
  for (const entry of response) {
    const resource = entry as {
      name?: string;
      identifier?: string;
      qortalMetadata?: { name?: string; identifier?: string };
    };
    const name = resource.name || resource.qortalMetadata?.name || '';
    const identifier =
      resource.identifier || resource.qortalMetadata?.identifier || '';
    if (name === userName && identifier) return { name, identifier };
  }
  return null;
}

/**
 * Delete the viewer's repost. `onFound` runs before the Hub delete request
 * so the feed row can disappear immediately.
 */
export async function deleteUserRepost(params: {
  postIdentifier: string;
  userName: string;
  identifierOperations: {
    buildSearchPrefix: (
      entityType: string,
      parentId: string
    ) => Promise<string | null | undefined>;
  };
  lists: {
    fetchResourcesResultsOnly: (
      search: Record<string, unknown>
    ) => Promise<unknown[]>;
  };
  deleteResourceFn: (resourcesToDelete: QortalMetadata[]) => Promise<boolean>;
  known?: RepostResourceRef | null;
  onFound?: (resource: RepostResourceRef) => void;
}): Promise<RepostResourceRef> {
  const resource =
    params.known?.name && params.known.identifier
      ? params.known
      : await findUserRepostResource(
          params.postIdentifier,
          params.identifierOperations,
          params.lists,
          params.userName
        );
  if (!resource?.identifier || !resource.name) {
    throw new Error('Could not find your repost.');
  }
  params.onFound?.(resource);
  await params.deleteResourceFn([
    {
      name: resource.name,
      service: 'DOCUMENT',
      identifier: resource.identifier,
    } as QortalMetadata,
  ]);
  invalidateQdnResource({
    name: resource.name,
    service: 'DOCUMENT',
    identifier: resource.identifier,
  });
  invalidateQdnSearchesForIdentifier(resource.identifier);
  return resource;
}
