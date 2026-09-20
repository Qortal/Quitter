import { useLikes } from './useLikes';

/**
 * Hook to fetch and track like count for a specific post
 * @param postIdentifier - The identifier of the post
 * @param shouldFetch - Whether to fetch the count (for lazy loading)
 * @returns The count of likes for the post
 */
export function useLikeCount(
  postIdentifier: string,
  shouldFetch: boolean = true
): number {
  return useLikes(postIdentifier, shouldFetch).count;
}
