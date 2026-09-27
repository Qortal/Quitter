import { useState, useEffect } from 'react';
import { useGlobal } from 'qapp-core';
import { PostData } from '../utils/postQdn';
import { useCachedFetchPublish } from './useCachedFetchPublish';

type ReplyLocation = {
  name?: string;
  identifier?: string;
  service?: string;
};

type NameSearch = {
  fetchResourcesResultsOnly?: (
    params: Record<string, unknown>
  ) => Promise<Array<{ name?: string }>>;
};

/** Publisher name for a reply target. Searches by identifier when the name was not stored. */
export async function resolveParentPublisherName(
  lists: NameSearch | undefined,
  location: ReplyLocation
): Promise<string> {
  const named = location.name?.trim() || '';
  if (named) return named;
  const identifier = location.identifier?.trim() || '';
  if (!identifier || !lists?.fetchResourcesResultsOnly) return '';
  const rows = await lists.fetchResourcesResultsOnly({
    service: location.service || 'DOCUMENT',
    identifier,
    limit: 1,
    mode: 'ALL',
    prefix: false,
  });
  const found = Array.isArray(rows) ? rows[0]?.name : '';
  return typeof found === 'string' ? found.trim() : '';
}

/**
 * Hook to fetch parent post data when viewing a reply
 * @param location - The location field from a reply post
 * @returns Parent post data, loading state, and resource availability
 */
export function useParentPost(location?: ReplyLocation, enabled = true) {
  const { lists } = useGlobal() as { lists?: NameSearch };
  const [parentPost, setParentPost] = useState<PostData | null>(null);
  const [parentName, setParentName] = useState(location?.name?.trim() || '');
  const [isLoadingParent, setIsLoadingParent] = useState(false);
  const fetchPublish = useCachedFetchPublish();
  const searchParents = lists?.fetchResourcesResultsOnly;

  useEffect(() => {
    let isMounted = true;

    const fetchParentPost = async () => {
      if (!enabled) return;
      const identifier = location?.identifier?.trim() || '';
      if (!identifier) {
        setParentPost(null);
        setParentName('');
        return;
      }

      try {
        setIsLoadingParent(true);
        const name = await resolveParentPublisherName(
          { fetchResourcesResultsOnly: searchParents },
          location || {}
        );
        if (!isMounted) return;
        setParentName(name);
        if (!name) {
          setParentPost(null);
          return;
        }

        const response = await fetchPublish({
          name,
          service: location?.service || 'DOCUMENT',
          identifier,
        });

        if (isMounted && response.hasResource && response?.resource?.data) {
          const parent: PostData = {
            qortalMetadata: {
              name: response.resource.qortalMetadata?.name || name,
              identifier,
              service: (location?.service ||
                'DOCUMENT') as PostData['qortalMetadata']['service'],
              created: response.resource.qortalMetadata?.created || Date.now(),
            },
            data: response.resource.data,
          };

          setParentPost(parent);
          setParentName(parent.qortalMetadata.name || name);
        } else if (isMounted) {
          setParentPost(null);
        }
      } catch (error) {
        console.error('Error fetching parent post data:', error);
      } finally {
        if (isMounted) {
          setIsLoadingParent(false);
        }
      }
    };

    fetchParentPost();

    return () => {
      isMounted = false;
    };
  }, [
    enabled,
    location?.name,
    location?.identifier,
    location?.service,
    fetchPublish,
    searchParents,
  ]);

  return {
    parentPost,
    parentName,
    isLoadingParent,
  };
}
